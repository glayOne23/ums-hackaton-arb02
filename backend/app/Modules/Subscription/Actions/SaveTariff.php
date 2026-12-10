<?php

namespace App\Modules\Subscription\Actions;

use App\Models\User;
use App\Modules\Subscription\Models\Tariff;
use App\Modules\Subscription\Models\UsageMonth;
use App\Modules\Subscription\Usage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Sets the tariff from a month on (developer team only). Months already
 * locked keep the tariff they were billed with.
 */
final class SaveTariff
{
    /** @param  array<string, mixed>  $input */
    public function handle(array $input, User $actor): Tariff
    {
        /** @var array{effective_month: string, basis: string, base_fee: int, included_qty: int, overage_price: int, note?: string|null} $data */
        $data = Validator::make($input, [
            'effective_month' => ['required', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'basis' => ['required', Rule::in(array_keys(Usage::BASES))],
            'base_fee' => ['required', 'integer', 'min:0', 'max:1000000000'],
            'included_qty' => ['required', 'integer', 'min:0', 'max:10000000'],
            'overage_price' => ['required', 'integer', 'min:0', 'max:100000000'],
            'note' => ['nullable', 'string', 'max:200'],
        ], [
            'effective_month.*' => 'Pilih bulan mulai berlaku.',
            'basis.*' => 'Pilih dasar hitung: jumlah nota atau unit terjual.',
            'base_fee.*' => 'Biaya pokok harus angka rupiah, 0 atau lebih.',
            'included_qty.*' => 'Kuota termasuk harus angka, 0 atau lebih.',
            'overage_price.*' => 'Harga kelebihan harus angka rupiah, 0 atau lebih.',
        ])->validate();

        $month = $data['effective_month'];
        if ($month < Usage::currentMonth() || UsageMonth::query()->where('month', '>=', $month)->exists()) {
            throw ValidationException::withMessages([
                'effective_month' => 'Tarif hanya bisa diatur mulai bulan ini atau bulan depan; bulan yang sudah ditutup tidak berubah.',
            ]);
        }

        $tariff = Tariff::query()->firstOrNew(['effective_month' => $month]);
        $old = $tariff->exists ? $tariff->only(['basis', 'base_fee', 'included_qty', 'overage_price', 'note']) : null;
        $tariff->fill([...$data, 'note' => $data['note'] ?? null, 'updated_by' => $actor->id])->save();

        activity('subscription')
            ->causedBy($actor)
            ->event($old === null ? 'created' : 'updated')
            ->withProperties(['old' => $old, 'new' => $tariff->only(['basis', 'base_fee', 'included_qty', 'overage_price', 'note'])])
            ->log("Tarif langganan mulai {$month}");

        return $tariff;
    }
}
