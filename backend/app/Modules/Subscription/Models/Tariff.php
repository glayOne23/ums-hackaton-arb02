<?php

namespace App\Modules\Subscription\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Subscription tariff, from effective_month until the next one. Set by the
 * developer team only.
 *
 * @property string $id
 * @property string $effective_month "2027-05"
 * @property string $basis nota | unit
 * @property int $base_fee
 * @property int $included_qty
 * @property int $overage_price
 * @property string|null $note
 * @property int|null $updated_by
 * @property-read User|null $updater
 */
#[Fillable(['effective_month', 'basis', 'base_fee', 'included_qty', 'overage_price', 'note', 'updated_by'])]
class Tariff extends Model
{
    use HasUlids;

    protected $table = 'sub_tariffs';

    protected function casts(): array
    {
        return [
            'base_fee' => 'integer',
            'included_qty' => 'integer',
            'overage_price' => 'integer',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
