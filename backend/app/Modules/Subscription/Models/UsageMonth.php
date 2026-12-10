<?php

namespace App\Modules\Subscription\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * One month's usage, locked when the month is over (the basis of its bill).
 *
 * @property string $id
 * @property string $month "2027-05"
 * @property int $nota_count
 * @property int $unit_count
 * @property string|null $basis
 * @property int $base_fee
 * @property int $included_qty
 * @property int $overage_price
 * @property int $billed_qty
 * @property int $overage_qty
 * @property int $amount
 * @property Carbon $closed_at
 * @property int|null $closed_by
 */
#[Fillable([
    'month', 'nota_count', 'unit_count', 'basis', 'base_fee', 'included_qty', 'overage_price',
    'billed_qty', 'overage_qty', 'amount', 'closed_at', 'closed_by',
])]
class UsageMonth extends Model
{
    use HasUlids;

    protected $table = 'sub_usage_months';

    protected function casts(): array
    {
        return [
            'nota_count' => 'integer',
            'unit_count' => 'integer',
            'base_fee' => 'integer',
            'included_qty' => 'integer',
            'overage_price' => 'integer',
            'billed_qty' => 'integer',
            'overage_qty' => 'integer',
            'amount' => 'integer',
            'closed_at' => 'datetime',
        ];
    }
}
