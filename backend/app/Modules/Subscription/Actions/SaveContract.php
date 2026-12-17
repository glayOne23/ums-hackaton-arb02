<?php

namespace App\Modules\Subscription\Actions;

use App\Models\User;
use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Usage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Puts the partner on a plan version from a month on (developer team only).
 * Saving again for the same month replaces that contract; months already
 * locked keep the bill they were locked with.
 */
final class SaveContract
{
    private const MONTH = 'regex:/^\d{4}-(0[1-9]|1[0-2])$/';

    /** @param  array<string, mixed>  $input */
    public function handle(array $input, User $actor): Contract
    {
        [$data, $plan, $overrides] = $this->validated($input);
        $start = $data['starts_month'];

        $contract = Contract::query()->firstOrNew(['starts_month' => $start]);
        $old = $contract->exists ? $contract->only(['plan_id', 'ends_month', 'trial_until_month', 'billing_cycle', 'min_term_months', 'overrides']) : null;
        $contract->fill([...$this->attributes($data, $plan, $overrides), 'created_by' => $actor->id])->save();

        activity('subscription')
            ->causedBy($actor)
            ->event($old === null ? 'created' : 'updated')
            ->withProperties(['old' => $old, 'new' => $contract->only(['plan_id', 'ends_month', 'trial_until_month', 'billing_cycle', 'min_term_months', 'overrides'])])
            ->log("Kontrak langganan mulai {$start}: {$plan->name}");

        return $contract->load('plan.components');
    }

    /**
     * The contract as it would be saved, not saved: for the preview of its
     * first bills while the developer team fills the form.
     *
     * @param  array<string, mixed>  $input
     */
    public function draft(array $input): Contract
    {
        [$data, $plan, $overrides] = $this->validated($input);
        $contract = new Contract(['starts_month' => $data['starts_month'], ...$this->attributes($data, $plan, $overrides)]);

        return $contract->setRelation('plan', $plan);
    }

    /**
     * @param  array{ends_month?: string|null, trial_until_month?: string|null, billing_cycle: string, min_term_months?: int|null, note?: string|null}  $data
     * @param  array<string, array<string, int>>  $overrides
     * @return array<string, mixed>
     */
    private function attributes(array $data, Plan $plan, array $overrides): array
    {
        return [
            'plan_id' => $plan->id,
            'ends_month' => $data['ends_month'] ?? null,
            'trial_until_month' => $data['trial_until_month'] ?? null,
            'billing_cycle' => $data['billing_cycle'],
            'min_term_months' => (int) ($data['min_term_months'] ?? 0),
            'overrides' => $overrides ?: null,
            'note' => $data['note'] ?? null,
        ];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array{0: array{plan_id: string, starts_month: string, ends_month?: string|null, trial_until_month?: string|null, billing_cycle: string, min_term_months?: int|null, overrides?: array<string, array{amount?: int|null, rate_bp?: int|null}>|null, note?: string|null}, 1: Plan, 2: array<string, array<string, int>>}
     */
    private function validated(array $input): array
    {
        /** @var array{plan_id: string, starts_month: string, ends_month?: string|null, trial_until_month?: string|null, billing_cycle: string, min_term_months?: int|null, overrides?: array<string, array{amount?: int|null, rate_bp?: int|null}>|null, note?: string|null} $data */
        $data = Validator::make($input, [
            'plan_id' => ['required', 'string', Rule::exists('sub_plans', 'id')],
            'starts_month' => ['required', self::MONTH],
            'ends_month' => ['nullable', self::MONTH],
            'trial_until_month' => ['nullable', self::MONTH],
            'billing_cycle' => ['required', Rule::in(array_keys(Contract::CYCLES))],
            'min_term_months' => ['nullable', 'integer', 'min:0', 'max:60'],
            'overrides' => ['nullable', 'array'],
            'overrides.*.amount' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
            'overrides.*.rate_bp' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'note' => ['nullable', 'string', 'max:200'],
        ], [
            'plan_id.*' => 'Pilih paket.',
            'starts_month.*' => 'Pilih bulan mulai berlaku.',
            'ends_month.*' => 'Bulan berakhir tidak valid.',
            'trial_until_month.*' => 'Bulan akhir uji coba tidak valid.',
            'billing_cycle.*' => 'Pilih cara bayar: bulanan atau tahunan.',
            'min_term_months.*' => 'Masa kontrak minimal 0 sampai 60 bulan.',
            'overrides.*.amount.*' => 'Harga khusus harus angka rupiah, 0 atau lebih.',
            'overrides.*.rate_bp.*' => 'Persen khusus antara 0 dan 10.000 basis poin.',
        ])->validate();

        $start = $data['starts_month'];
        $errors = [];
        if ($start < Usage::currentMonth() || $start < Usage::firstOpenMonth()) {
            $errors['starts_month'] = 'Kontrak hanya bisa berlaku mulai bulan ini atau sesudahnya; bulan yang sudah dikunci tidak berubah.';
        }
        if (($data['ends_month'] ?? null) !== null && $data['ends_month'] < $start) {
            $errors['ends_month'] = 'Bulan berakhir tidak boleh sebelum bulan mulai.';
        }
        if (($data['trial_until_month'] ?? null) !== null && $data['trial_until_month'] < $start) {
            $errors['trial_until_month'] = 'Akhir uji coba tidak boleh sebelum bulan mulai.';
        }

        $plan = Plan::query()->with('components')->findOrFail($data['plan_id']);
        $overrides = [];
        foreach ($data['overrides'] ?? [] as $componentId => $override) {
            if (! $plan->components->contains('id', $componentId)) {
                $errors['overrides'] = 'Harga khusus hanya untuk komponen paket yang dipilih.';

                continue;
            }
            $kept = array_filter(['amount' => $override['amount'] ?? null, 'rate_bp' => $override['rate_bp'] ?? null], fn ($v) => $v !== null);
            if ($kept !== []) {
                $overrides[$componentId] = array_map('intval', $kept);
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return [$data, $plan, $overrides];
    }
}
