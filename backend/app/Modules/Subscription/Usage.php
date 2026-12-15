<?php

namespace App\Modules\Subscription;

use App\Modules\Sales\Models\Transaction;
use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\UsageLine;
use App\Modules\Subscription\Models\UsageMonth;
use App\Modules\Subscription\Rating\RatingEngine;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * Usage of the app per month and its bill (doc 13, ADR 0004–0006).
 *
 * A month still running is measured and billed live by the contract in
 * force; a month over is locked on the 1st (CloseUsageMonth) and read from
 * what was locked, so later corrections, plans, or contracts never change it.
 *
 * @phpstan-import-type Line from RatingEngine
 *
 * @phpstan-type Plan array{id: string|null, code: string|null, version: int|null, name: string}|null
 * @phpstan-type MonthUsage array{month: string, closed: bool, closed_at: string|null, metrics: array<string, int>, nota_count: int, unit_count: int, plan: Plan, contract_id: string|null, trial: bool, lines: list<Line>, amount: int}
 */
final class Usage
{
    public function __construct(
        private readonly Metrics $metrics,
        private readonly RatingEngine $engine,
    ) {}

    public static function currentMonth(): string
    {
        return now()->format('Y-m');
    }

    /** The first month that is not locked yet. */
    public static function firstOpenMonth(): string
    {
        $lastClosed = UsageMonth::query()->max('month');

        return $lastClosed === null
            ? self::currentMonth()
            : Carbon::createFromFormat('!Y-m', (string) $lastClosed)->addMonthNoOverflow()->format('Y-m');
    }

    /**
     * The month a new nota is billed in: the month it happened, unless that
     * month is already locked; then the first month after the last locked one.
     */
    public static function monthFor(CarbonInterface|string $at): string
    {
        $month = Carbon::parse($at)->setTimezone(config('app.timezone'))->format('Y-m');
        $lastClosed = UsageMonth::query()->max('month');

        return $lastClosed === null || $month > $lastClosed ? $month : self::firstOpenMonth();
    }

    /**
     * Every nota billed in the month, whatever its status now (for the
     * breakdown sheet).
     *
     * @return Builder<Transaction>
     */
    public function notasOf(string $month): Builder
    {
        return Transaction::query()->where('usage_month', $month)->whereNull('import_batch_id');
    }

    /**
     * Today's numbers and bill of a month not locked yet.
     *
     * @return array{metrics: array<string, int>, contract: Contract|null, lines: list<Line>, amount: int}
     */
    public function live(string $month): array
    {
        $metrics = $this->metrics->measure($month);
        $contract = Contract::for($month);
        $bill = $contract === null ? ['lines' => [], 'total' => 0] : $this->engine->bill($contract, $metrics, $month);

        return ['metrics' => $metrics, 'contract' => $contract, 'lines' => $bill['lines'], 'amount' => $bill['total']];
    }

    /**
     * The locked numbers of a closed month, or today's numbers for an open one.
     *
     * @return MonthUsage
     */
    public function month(string $month): array
    {
        $closed = UsageMonth::query()->with('lines')->where('month', $month)->first();
        if ($closed !== null) {
            $metrics = $closed->metrics ?? ['nota' => $closed->nota_count, 'unit_laku' => $closed->unit_count];

            return [
                'month' => $month,
                'closed' => true,
                'closed_at' => $closed->closed_at->toIso8601String(),
                'metrics' => $metrics,
                'nota_count' => $closed->nota_count,
                'unit_count' => $closed->unit_count,
                'plan' => $closed->plan_name === null ? null : [
                    'id' => $closed->plan_id, 'code' => null, 'version' => null, 'name' => $closed->plan_name,
                ],
                'contract_id' => $closed->contract_id,
                'trial' => $closed->lines->contains('type', 'credit'),
                'lines' => $closed->lines->map(fn (UsageLine $line) => $line->only([
                    'type', 'label', 'metric', 'measured_qty', 'included_qty', 'billed_qty', 'rate', 'amount',
                ]))->values()->all(),
                'amount' => $closed->amount,
            ];
        }

        $live = $this->live($month);
        $plan = $live['contract']?->plan;

        return [
            'month' => $month,
            'closed' => false,
            'closed_at' => null,
            'metrics' => $live['metrics'],
            'nota_count' => $live['metrics']['nota'],
            'unit_count' => $live['metrics']['unit_laku'],
            'plan' => $plan === null ? null : ['id' => $plan->id, 'code' => $plan->code, 'version' => $plan->version, 'name' => $plan->name],
            'contract_id' => $live['contract']?->id,
            'trial' => $live['contract']?->isTrial($month) ?? false,
            'lines' => $live['lines'],
            'amount' => $live['amount'],
        ];
    }
}
