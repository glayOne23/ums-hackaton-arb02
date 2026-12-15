<?php

namespace App\Modules\Subscription\Actions;

use App\Models\User;
use App\Modules\Subscription\Metrics;
use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Models\PlanComponent;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Saves a plan as a new version of its code (developer team only). A saved
 * version is never changed, so contracts and locked months keep the prices
 * they were made with.
 */
final class SavePlan
{
    /** @param  array<string, mixed>  $input */
    public function handle(array $input, User $actor): Plan
    {
        /** @var array{code: string, name: string, description?: string|null, annual_months_charged: int, min_charge?: int|null, max_charge?: int|null, is_public?: bool, entitlements?: array<string, mixed>|null, components: list<array{type: string, label: string, metric?: string|null, amount?: int|null, rate_bp?: int|null, included_qty?: int|null}>} $data */
        $data = Validator::make($input, [
            'code' => ['required', 'string', 'max:40', 'regex:/^[a-z0-9]+(-[a-z0-9]+)*$/'],
            'name' => ['required', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:300'],
            'annual_months_charged' => ['required', 'integer', 'min:1', 'max:12'],
            'min_charge' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
            'max_charge' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
            'is_public' => ['boolean'],
            'entitlements' => ['nullable', 'array'],
            'components' => ['required', 'array', 'min:1', 'max:12'],
            'components.*.type' => ['required', Rule::in(array_keys(PlanComponent::TYPES))],
            'components.*.label' => ['required', 'string', 'max:100'],
            'components.*.metric' => ['nullable', Rule::in(array_keys(Metrics::ALL))],
            'components.*.amount' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
            'components.*.rate_bp' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'components.*.included_qty' => ['nullable', 'integer', 'min:0', 'max:1000000000'],
        ], [
            'code.*' => 'Kode paket: huruf kecil, angka, dan tanda hubung, mis. "pokok-unit-laku".',
            'name.*' => 'Isi nama paket.',
            'annual_months_charged.*' => 'Bayar tahunan dihitung 1 sampai 12 bulan.',
            'min_charge.*' => 'Tagihan minimal harus angka rupiah, atau dikosongkan.',
            'max_charge.*' => 'Batas atas tagihan harus angka rupiah, atau dikosongkan.',
            'components.required' => 'Paket butuh paling sedikit satu komponen harga.',
            'components.min' => 'Paket butuh paling sedikit satu komponen harga.',
            'components.max' => 'Paling banyak 12 komponen harga.',
            'components.*.type.*' => 'Pilih jenis komponen.',
            'components.*.label.*' => 'Isi nama komponen.',
            'components.*.metric.*' => 'Pilih dasar hitung yang tersedia.',
            'components.*.amount.*' => 'Harga harus angka rupiah, 0 atau lebih.',
            'components.*.rate_bp.*' => 'Persen antara 0 dan 100 (dalam basis poin 0–10.000).',
            'components.*.included_qty.*' => 'Kuota harus angka, 0 atau lebih.',
        ])->validate();

        $errors = [];
        foreach ($data['components'] as $i => $component) {
            if (in_array($component['type'], ['per_unit', 'percent'], true) && empty($component['metric'])) {
                $errors["components.{$i}.metric"] = 'Komponen ini butuh dasar hitung.';
            }
            if ($component['type'] === 'percent' && ($component['metric'] ?? null) !== null && Metrics::ALL[$component['metric']]['unit'] !== 'rupiah') {
                $errors["components.{$i}.metric"] = 'Persen hanya bisa dihitung dari nilai rupiah, mis. omzet.';
            }
        }
        $min = $data['min_charge'] ?? null;
        $max = $data['max_charge'] ?? null;
        if ($min !== null && $max !== null && $max < $min) {
            $errors['max_charge'] = 'Batas atas tidak boleh lebih kecil dari tagihan minimal.';
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $plan = DB::transaction(function () use ($data, $min, $max, $actor) {
            $version = (int) Plan::query()->where('code', $data['code'])->lockForUpdate()->max('version') + 1;
            $plan = Plan::query()->create([
                'code' => $data['code'],
                'version' => $version,
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'annual_months_charged' => $data['annual_months_charged'],
                'min_charge' => $min,
                'max_charge' => $max,
                'entitlements' => $data['entitlements'] ?? null,
                'is_public' => $data['is_public'] ?? true,
                'created_by' => $actor->id,
            ]);
            foreach ($data['components'] as $position => $component) {
                $usesMetric = in_array($component['type'], ['per_unit', 'percent'], true);
                $plan->components()->create([
                    'position' => $position,
                    'type' => $component['type'],
                    'label' => $component['label'],
                    'metric' => $usesMetric ? $component['metric'] : null,
                    'amount' => $component['type'] === 'percent' ? 0 : (int) ($component['amount'] ?? 0),
                    'rate_bp' => $component['type'] === 'percent' ? (int) ($component['rate_bp'] ?? 0) : 0,
                    'included_qty' => $component['type'] === 'per_unit' ? (int) ($component['included_qty'] ?? 0) : 0,
                ]);
            }

            return $plan;
        });

        activity('subscription')
            ->causedBy($actor)
            ->event('created')
            ->withProperties(['code' => $plan->code, 'version' => $plan->version])
            ->log("Paket {$plan->name} versi {$plan->version}");

        return $plan->load('components');
    }
}
