<?php

namespace App\Modules\Subscription\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * The partner's subscription from starts_month: one plan version, locked for
 * the contract, with negotiated prices (doc 13 §5.4). In force until the next
 * contract starts, or until ends_month.
 *
 * @property string $id
 * @property string $plan_id
 * @property string $starts_month
 * @property string|null $ends_month
 * @property string|null $trial_until_month
 * @property string $billing_cycle monthly | annual
 * @property int $min_term_months
 * @property array<string, array{amount?: int, rate_bp?: int}>|null $overrides by component id
 * @property string|null $note
 * @property int|null $created_by
 * @property-read Plan $plan
 * @property-read User|null $creator
 */
#[Fillable(['plan_id', 'starts_month', 'ends_month', 'trial_until_month', 'billing_cycle', 'min_term_months', 'overrides', 'note', 'created_by'])]
class Contract extends Model
{
    use HasUlids;

    /** @var array<string, string> */
    public const CYCLES = [
        'monthly' => 'Bulanan',
        'annual' => 'Tahunan (bayar di muka)',
    ];

    protected $table = 'sub_contracts';

    protected function casts(): array
    {
        return [
            'min_term_months' => 'integer',
            'overrides' => 'array',
        ];
    }

    /** @return BelongsTo<Plan, $this> */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** The contract in force in the month, if any. */
    public static function for(string $month): ?self
    {
        return self::query()
            ->with('plan.components')
            ->where('starts_month', '<=', $month)
            ->orderByDesc('starts_month')
            ->first()
            ?->inForce($month);
    }

    private function inForce(string $month): ?self
    {
        return $this->ends_month === null || $month <= $this->ends_month ? $this : null;
    }

    public function isTrial(string $month): bool
    {
        return $this->trial_until_month !== null && $month <= $this->trial_until_month;
    }

    /** The first month that is paid: the month after the trial, or the start. */
    public function firstPaidMonth(): string
    {
        if ($this->trial_until_month === null || $this->trial_until_month < $this->starts_month) {
            return $this->starts_month;
        }

        return Carbon::createFromFormat('!Y-m', $this->trial_until_month)->addMonthNoOverflow()->format('Y-m');
    }

    /** Months since the first paid month (negative during the trial). */
    public function paidMonthIndex(string $month): int
    {
        $first = Carbon::createFromFormat('!Y-m', $this->firstPaidMonth());
        $current = Carbon::createFromFormat('!Y-m', $month);

        return ((int) $current->format('Y') - (int) $first->format('Y')) * 12 + (int) $current->format('n') - (int) $first->format('n');
    }
}
