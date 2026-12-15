<?php

namespace App\Modules\Subscription\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A business model of the subscription: a list of price components (doc 13
 * §5.3). Versioned by code; a saved version never changes, a change is a new
 * version. Set by the developer team only.
 *
 * @property string $id
 * @property string $code
 * @property int $version
 * @property string $name
 * @property string|null $description
 * @property int $annual_months_charged
 * @property int|null $min_charge
 * @property int|null $max_charge
 * @property array{limits?: array<string, int|null>, modules?: list<string>}|null $entitlements
 * @property bool $is_public
 * @property int|null $created_by
 * @property-read Collection<int, PlanComponent> $components
 */
#[Fillable(['code', 'version', 'name', 'description', 'annual_months_charged', 'min_charge', 'max_charge', 'entitlements', 'is_public', 'created_by'])]
class Plan extends Model
{
    use HasUlids;

    protected $table = 'sub_plans';

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'annual_months_charged' => 'integer',
            'min_charge' => 'integer',
            'max_charge' => 'integer',
            'entitlements' => 'array',
            'is_public' => 'boolean',
        ];
    }

    /** @return HasMany<PlanComponent, $this> */
    public function components(): HasMany
    {
        return $this->hasMany(PlanComponent::class)->orderBy('position');
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * The newest version of every plan code.
     *
     * @return Collection<int, Plan>
     */
    public static function latestVersions(bool $publicOnly = false): Collection
    {
        return self::query()
            ->with('components')
            ->when($publicOnly, fn ($query) => $query->where('is_public', true))
            ->whereRaw('version = (select max(p2.version) from sub_plans p2 where p2.code = sub_plans.code)')
            ->orderBy('code')
            ->get();
    }
}
