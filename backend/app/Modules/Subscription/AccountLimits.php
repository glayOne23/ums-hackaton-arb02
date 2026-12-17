<?php

namespace App\Modules\Subscription;

use App\Models\User;
use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\PlanComponent;
use Illuminate\Validation\ValidationException;

/**
 * Accounts under the plan of the contract in force (doc 13 §5.5): how many
 * active accounts each area has, the plan's limit, and what one more costs.
 *
 * Adding or reactivating an account is never hidden: past the limit it is
 * refused with a clear message, under it the cost is shown first. Notas from
 * the phone are never refused for a limit. The developer team never counts.
 *
 * Areas: "field" (an account with a field role, e.g. Sales) and "office"
 * (every other active account). "total" is all of them.
 *
 * @phpstan-type Area array{label: string, used: int, limit: int|null, price: int, included: int}
 * @phpstan-type Summary array{plan: string|null, trial: bool, areas: array{field: Area, office: Area}, total: array{used: int, limit: int|null}}
 */
final class AccountLimits
{
    /** Area => [plan limit key, billing metric, label] */
    private const AREAS = [
        'field' => ['sales_aktif', 'sales_aktif', 'akun lapangan (sales)'],
        'office' => ['kantor_aktif', 'kantor_aktif', 'akun kantor'],
    ];

    /** @return Summary */
    public function summary(): array
    {
        $contract = Contract::for(Usage::currentMonth());
        $plan = $contract?->plan;
        $limits = $plan?->entitlements['limits'] ?? [];
        $counts = $this->counts();

        $areas = [];
        foreach (self::AREAS as $area => [$limitKey, $metric, $label]) {
            /** @var PlanComponent|null $component */
            $component = $plan?->components->first(fn (PlanComponent $c) => $c->type === 'per_unit' && $c->metric === $metric);
            $areas[$area] = [
                'label' => $label,
                'used' => $counts[$area],
                'limit' => isset($limits[$limitKey]) ? (int) $limits[$limitKey] : null,
                'price' => $component === null ? 0 : (int) ($contract->overrides[$component->id]['amount'] ?? $component->amount),
                'included' => $component === null ? 0 : $component->included_qty,
            ];
        }

        return [
            'plan' => $plan?->name,
            'trial' => $contract?->isTrial(Usage::currentMonth()) ?? false,
            'areas' => $areas,
            'total' => [
                'used' => $counts['field'] + $counts['office'],
                'limit' => isset($limits['pengguna_total']) ? (int) $limits['pengguna_total'] : null,
            ],
        ];
    }

    /**
     * Called inside the change's transaction after a user was saved: refuses
     * the change when it put one more account in an area that is now above
     * the plan's limit. A change that removes or keeps an account never fails.
     *
     * @param  'field'|'office'|null  $before  the user's area before the change (null = not counted)
     */
    public function ensureRoom(User $user, ?string $before, string $field): void
    {
        $after = self::areaOf($user);
        if ($after === null || $after === $before) {
            return;
        }

        $summary = $this->summary();
        $area = $summary['areas'][$after];
        if ($area['limit'] !== null && $area['used'] > $area['limit']) {
            throw ValidationException::withMessages([$field => sprintf(
                '%s berisi paling banyak %d %s aktif, dan semuanya sudah terpakai. Nonaktifkan akun lain, atau hubungi tim SIGAP untuk naik paket.',
                $summary['plan'], $area['limit'], $area['label'],
            )]);
        }

        $total = $summary['total'];
        if ($before === null && $total['limit'] !== null && $total['used'] > $total['limit']) {
            throw ValidationException::withMessages([$field => sprintf(
                '%s berisi paling banyak %d pengguna aktif, dan semuanya sudah terpakai. Nonaktifkan akun lain, atau hubungi tim SIGAP untuk menambah pengguna.',
                $summary['plan'], $total['limit'],
            )]);
        }
    }

    /** The area an account counts in, or null when it does not count (inactive, developer, no role). */
    public static function areaOf(User $user): ?string
    {
        if (! $user->is_active || $user->is_developer || $user->roles->isEmpty()) {
            return null;
        }

        return $user->roles->contains('area', 'field') ? 'field' : 'office';
    }

    /** @return array{field: int, office: int} */
    private function counts(): array
    {
        $active = fn () => User::query()->where('is_active', true)->where('is_developer', false);
        $field = $active()->whereHas('roles', fn ($q) => $q->where('area', 'field'))->count();
        $office = $active()->whereHas('roles')->whereDoesntHave('roles', fn ($q) => $q->where('area', 'field'))->count();

        return ['field' => $field, 'office' => $office];
    }
}
