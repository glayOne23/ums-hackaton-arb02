<?php

namespace App\Modules\Subscription\Actions;

use App\Models\User;
use App\Modules\Subscription\Models\UsageMonth;
use App\Modules\Subscription\Usage;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Locks a finished month's metrics and bill, line by line. Run on the 1st
 * for the month before (scheduler); a month already locked stays as it is.
 */
final class CloseUsageMonth
{
    public function __construct(private readonly Usage $usage) {}

    public function handle(string $month, ?User $actor = null): UsageMonth
    {
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) || $month >= Usage::currentMonth()) {
            throw ValidationException::withMessages(['month' => 'Hanya bulan yang sudah lewat yang bisa ditutup.']);
        }

        $existing = UsageMonth::query()->where('month', $month)->first();
        if ($existing !== null) {
            return $existing;
        }

        $live = $this->usage->live($month);
        $plan = $live['contract']?->plan;

        $row = DB::transaction(function () use ($month, $live, $plan, $actor) {
            $row = UsageMonth::query()->create([
                'month' => $month,
                'contract_id' => $live['contract']?->id,
                'plan_id' => $plan?->id,
                'plan_name' => $plan?->name,
                'nota_count' => $live['metrics']['nota'],
                'unit_count' => $live['metrics']['unit_laku'],
                'metrics' => $live['metrics'],
                'min_charge' => $plan?->min_charge,
                'max_charge' => $plan?->max_charge,
                'amount' => $live['amount'],
                'closed_at' => now(),
                'closed_by' => $actor?->id,
            ]);
            foreach ($live['lines'] as $position => $line) {
                $row->lines()->create([...$line, 'position' => $position]);
            }

            return $row;
        });

        activity('subscription')
            ->causedBy($actor)
            ->event('closed')
            ->withProperties(['month' => $month, 'plan' => $plan?->name, 'metrics' => $live['metrics'], 'amount' => $row->amount])
            ->log("Pemakaian {$month} ditutup");

        return $row;
    }
}
