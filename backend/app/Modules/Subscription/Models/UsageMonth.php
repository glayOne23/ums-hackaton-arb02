<?php

namespace App\Modules\Subscription\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * One month's usage and bill, locked when the month is over. The bill is
 * in its lines; the basis..overage columns are kept for months billed by the
 * old tariff menu (before ADR 0006).
 *
 * @property string $id
 * @property string $month "2027-05"
 * @property string|null $contract_id
 * @property string|null $plan_id
 * @property string|null $plan_name
 * @property array<string, int>|null $metrics every metric of the month
 * @property int|null $min_charge
 * @property int $nota_count
 * @property int $unit_count
 * @property string|null $basis
 * @property int $base_fee
 * @property int $included_qty
 * @property int $overage_price
 * @property int|null $max_charge
 * @property int $billed_qty
 * @property int $overage_qty
 * @property int $amount
 * @property Carbon $closed_at
 * @property int|null $closed_by
 */
#[Fillable([
    'month', 'contract_id', 'plan_id', 'plan_name', 'metrics', 'min_charge', 'nota_count', 'unit_count', 'basis', 'base_fee', 'included_qty', 'overage_price', 'max_charge',
    'billed_qty', 'overage_qty', 'amount', 'closed_at', 'closed_by',
])]
class UsageMonth extends Model
{
    use HasUlids;

    protected $table = 'sub_usage_months';

    protected function casts(): array
    {
        return [
            'metrics' => 'array',
            'min_charge' => 'integer',
            'nota_count' => 'integer',
            'unit_count' => 'integer',
            'base_fee' => 'integer',
            'included_qty' => 'integer',
            'overage_price' => 'integer',
            'max_charge' => 'integer',
            'billed_qty' => 'integer',
            'overage_qty' => 'integer',
            'amount' => 'integer',
            'closed_at' => 'datetime',
        ];
    }

    /** @return HasMany<UsageLine, $this> */
    public function lines(): HasMany
    {
        return $this->hasMany(UsageLine::class)->orderBy('position');
    }
}
