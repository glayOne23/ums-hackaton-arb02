<?php

namespace App\Modules\Subscription\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One price component of a plan (doc 13 §5.3):
 * - flat: amount per month (or per year when paid yearly)
 * - per_unit: (metric − included_qty) × amount
 * - percent: metric × rate_bp / 10.000 (metric in rupiah, e.g. omzet)
 * - one_time: amount, once, in the first paid month
 * - annual: amount, in the first paid month and every 12 months after
 *
 * @property string $id
 * @property string $plan_id
 * @property int $position
 * @property string $type
 * @property string $label
 * @property string|null $metric
 * @property int $amount
 * @property int $rate_bp
 * @property int $included_qty
 */
#[Fillable(['plan_id', 'position', 'type', 'label', 'metric', 'amount', 'rate_bp', 'included_qty'])]
class PlanComponent extends Model
{
    use HasUlids;

    /** @var array<string, string> type => UI label */
    public const TYPES = [
        'flat' => 'Biaya tetap per bulan',
        'per_unit' => 'Per unit di atas kuota',
        'percent' => 'Persen dari nilai',
        'one_time' => 'Biaya sekali',
        'annual' => 'Biaya per tahun',
    ];

    protected $table = 'sub_plan_components';

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'amount' => 'integer',
            'rate_bp' => 'integer',
            'included_qty' => 'integer',
        ];
    }

    /** @return BelongsTo<Plan, $this> */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
