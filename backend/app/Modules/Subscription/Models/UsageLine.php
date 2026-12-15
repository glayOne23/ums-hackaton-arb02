<?php

namespace App\Modules\Subscription\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/**
 * One line of a locked month's bill. Types: the plan's component types, and
 * minimum (raised to the plan's minimum), cap (lowered to its ceiling),
 * credit (free trial month).
 *
 * @property string $id
 * @property string $usage_month_id
 * @property int $position
 * @property string $type
 * @property string $label
 * @property string|null $metric
 * @property int|null $measured_qty
 * @property int|null $included_qty
 * @property int|null $billed_qty
 * @property int|null $rate
 * @property int $amount
 */
#[Fillable(['usage_month_id', 'position', 'type', 'label', 'metric', 'measured_qty', 'included_qty', 'billed_qty', 'rate', 'amount'])]
class UsageLine extends Model
{
    use HasUlids;

    protected $table = 'sub_usage_lines';

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'measured_qty' => 'integer',
            'included_qty' => 'integer',
            'billed_qty' => 'integer',
            'rate' => 'integer',
            'amount' => 'integer',
        ];
    }
}
