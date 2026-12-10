<?php

namespace App\Modules\Subscription\Actions;

use App\Models\User;
use App\Modules\Subscription\Models\UsageMonth;
use App\Modules\Subscription\Usage;
use Illuminate\Validation\ValidationException;

/**
 * Locks a finished month's usage and bill. Run on the 1st for the month
 * before (scheduler); a month already locked stays as it is.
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

        $counts = $this->usage->counts($month);
        $row = UsageMonth::query()->create([
            'month' => $month,
            'nota_count' => $counts['nota'],
            'unit_count' => $counts['unit'],
            ...Usage::bill($counts, $this->usage->tariffFor($month)),
            'closed_at' => now(),
            'closed_by' => $actor?->id,
        ]);

        activity('subscription')
            ->causedBy($actor)
            ->event('closed')
            ->withProperties(['month' => $month, 'nota' => $row->nota_count, 'unit' => $row->unit_count, 'amount' => $row->amount])
            ->log("Pemakaian {$month} ditutup");

        return $row;
    }
}
