<?php

namespace App\Modules\Subscription;

use App\Modules\Sales\Enums\TransactionStatus;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Sales\Models\TransactionItem;
use App\Modules\Subscription\Models\Tariff;
use App\Modules\Subscription\Models\UsageMonth;
use Illuminate\Support\Carbon;

/**
 * Usage of the app per month, counted two ways so the business model can
 * switch without losing history:
 * - nota: notas in force (a corrected nota counts once, through its
 *   replacement; a voided one not at all), "nothing sold" visits included
 * - unit: pieces sold on those notas
 *
 * Bill = base fee + (usage above the included quantity) × overage price.
 *
 * @phpstan-type Bill array{basis: string|null, base_fee: int, included_qty: int, overage_price: int, billed_qty: int, overage_qty: int, amount: int}
 * @phpstan-type MonthUsage array{month: string, nota_count: int, unit_count: int, closed: bool, closed_at: string|null, basis: string|null, base_fee: int, included_qty: int, overage_price: int, billed_qty: int, overage_qty: int, amount: int}
 */
final class Usage
{
    /** @var array<string, string> basis => UI label */
    public const BASES = [
        'nota' => 'Jumlah nota',
        'unit' => 'Unit produk terjual',
    ];

    public static function currentMonth(): string
    {
        return now()->format('Y-m');
    }

    /** @return array{nota: int, unit: int} */
    public function counts(string $month): array
    {
        $start = Carbon::createFromFormat('!Y-m', $month)->startOfMonth();
        $notas = Transaction::query()
            ->where('status', TransactionStatus::Active)
            ->where('transacted_at', '>=', $start)
            ->where('transacted_at', '<', $start->copy()->addMonth());

        return [
            'nota' => (clone $notas)->count(),
            'unit' => (int) TransactionItem::query()->whereIn('transaction_id', $notas->select('id'))->sum('sold_qty'),
        ];
    }

    /** The tariff in force in the month: the latest one starting on or before it. */
    public function tariffFor(string $month): ?Tariff
    {
        return Tariff::query()->where('effective_month', '<=', $month)->orderByDesc('effective_month')->first();
    }

    /**
     * @param  array{nota: int, unit: int}  $counts
     * @return Bill
     */
    public static function bill(array $counts, ?Tariff $tariff): array
    {
        if ($tariff === null) {
            return [
                'basis' => null, 'base_fee' => 0, 'included_qty' => 0, 'overage_price' => 0,
                'billed_qty' => 0, 'overage_qty' => 0, 'amount' => 0,
            ];
        }

        $billed = $counts[$tariff->basis] ?? 0;
        $overage = max(0, $billed - $tariff->included_qty);

        return [
            'basis' => $tariff->basis,
            'base_fee' => $tariff->base_fee,
            'included_qty' => $tariff->included_qty,
            'overage_price' => $tariff->overage_price,
            'billed_qty' => $billed,
            'overage_qty' => $overage,
            'amount' => $tariff->base_fee + $overage * $tariff->overage_price,
        ];
    }

    /**
     * The locked numbers of a closed month, or today's numbers for an open one.
     *
     * @return MonthUsage
     */
    public function month(string $month): array
    {
        $closed = UsageMonth::query()->where('month', $month)->first();
        if ($closed !== null) {
            return [
                'month' => $month,
                'nota_count' => $closed->nota_count,
                'unit_count' => $closed->unit_count,
                'closed' => true,
                'closed_at' => $closed->closed_at->toIso8601String(),
                'basis' => $closed->basis,
                'base_fee' => $closed->base_fee,
                'included_qty' => $closed->included_qty,
                'overage_price' => $closed->overage_price,
                'billed_qty' => $closed->billed_qty,
                'overage_qty' => $closed->overage_qty,
                'amount' => $closed->amount,
            ];
        }

        $counts = $this->counts($month);

        return [
            'month' => $month,
            'nota_count' => $counts['nota'],
            'unit_count' => $counts['unit'],
            'closed' => false,
            'closed_at' => null,
            ...self::bill($counts, $this->tariffFor($month)),
        ];
    }
}
