<?php

namespace App\Modules\Outlet\Actions;

use App\Core\History\History;
use App\Core\Support\PhoneNumber;
use App\Models\User;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Outlet\Models\OutletType;
use App\Modules\Outlet\Models\Region;
use App\Modules\Outlet\Support\Coordinates;
use App\Modules\Setting\CustomFields;
use Illuminate\Support\Facades\DB;

/**
 * OT-01: add or change an outlet. New outlets get the next code (OT-0001, …).
 * Every change goes into the outlet's history with before → after (KR-07, KR-10);
 * transactions already made keep their own copy of prices and names.
 */
final class SaveOutlet
{
    public const CODE_PREFIX = 'OT-';

    private const LABELS = [
        'name' => 'Nama', 'outlet_type_id' => 'Jenis', 'region_id' => 'Wilayah', 'district' => 'Kecamatan',
        'address' => 'Alamat', 'whatsapp_number' => 'WhatsApp', 'sale_mode' => 'Cara jual',
        'visit_cycle_days' => 'Siklus kunjungan (hari)', 'is_active' => 'Aktif',
    ];

    /** OT-08: how a point was set, for the "Titik lokasi" history line. */
    private const SOURCE_LABELS = ['map' => 'pin di peta', 'gps' => 'GPS', 'manual' => 'diketik', 'import' => 'impor Excel'];

    /**
     * @param  array<string, mixed>  $data  validated fields (SaveOutletRequest)
     */
    public function handle(array $data, User $actor, ?Outlet $outlet = null): Outlet
    {
        return DB::transaction(function () use ($data, $actor, $outlet) {
            $outlet ??= new Outlet;

            if (array_key_exists('whatsapp_number', $data)) {
                $data['whatsapp_number'] = filled($data['whatsapp_number'])
                    ? PhoneNumber::normalize((string) $data['whatsapp_number'])
                    : null;
            }

            $before = $outlet->exists ? $outlet->only(array_keys(self::LABELS)) : null;
            $customBefore = $outlet->custom_fields;
            if (array_key_exists('custom_fields', $data)) {
                $data['custom_fields'] = CustomFields::merge('outlet', $outlet->custom_fields, (array) $data['custom_fields']) ?: null;
            }
            $pointBefore = [$outlet->latitude, $outlet->longitude];
            $data = $this->location($data, $outlet);
            $outlet->fill($data);
            $pointChanged = $outlet->isDirty(['latitude', 'longitude']);
            if ($pointChanged) {
                $outlet->location_updated_at = $outlet->latitude === null ? null : now();
            }

            if (! $outlet->exists) {
                $outlet->code = $this->nextCode();
                $outlet->created_by = $actor->id;
            }

            $outlet->updated_by = $actor->id;
            $outlet->save();

            if ($before === null) {
                History::record($outlet, 'Membuat outlet', by: $actor);
            } elseif ($changes = [...History::diff(self::LABELS, $before, $outlet->only(array_keys(self::LABELS)), [
                'outlet_type_id' => fn ($id) => $id ? (string) OutletType::query()->whereKey($id)->value('name') : '(kosong)',
                'region_id' => fn ($id) => $id ? (string) Region::query()->whereKey($id)->value('name') : '(kosong)',
            ]), ...$this->locationChange($pointChanged, $pointBefore, $outlet),
                ...CustomFields::diff('outlet', $customBefore, $outlet->custom_fields)]) {
                History::record($outlet, 'Mengubah data outlet', $changes, by: $actor);
            }

            return $outlet;
        });
    }

    /**
     * Clears source and accuracy with the point, keeps accuracy only for GPS,
     * and leaves the point alone when the request does not touch it (PATCH).
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function location(array $data, Outlet $outlet): array
    {
        if (! array_key_exists('latitude', $data) && ! array_key_exists('longitude', $data)) {
            return collect($data)->except(['location_source', 'location_accuracy_m'])->all();
        }

        $lat = $data['latitude'] ?? null;
        $lng = $data['longitude'] ?? null;
        if ($lat === null || $lng === null || $lat === '' || $lng === '') {
            return [...$data, 'latitude' => null, 'longitude' => null, 'location_source' => null, 'location_accuracy_m' => null];
        }

        $lat = round((float) $lat, 7);
        $lng = round((float) $lng, 7);
        // Same point sent back by the form: keep how it was set
        if ($outlet->exists && $outlet->latitude === $lat && $outlet->longitude === $lng) {
            return collect($data)->except(['latitude', 'longitude', 'location_source', 'location_accuracy_m'])->all();
        }

        $source = $data['location_source'] ?? null;
        $source = in_array($source, Coordinates::SOURCES, true) ? $source : 'manual';

        return [
            ...$data,
            'latitude' => $lat,
            'longitude' => $lng,
            'location_source' => $source,
            'location_accuracy_m' => $source === 'gps' && isset($data['location_accuracy_m']) ? (int) $data['location_accuracy_m'] : null,
        ];
    }

    /**
     * @param  array{0: float|null, 1: float|null}  $before
     * @return list<string>
     */
    private function locationChange(bool $changed, array $before, Outlet $outlet): array
    {
        if (! $changed) {
            return [];
        }

        $after = Coordinates::format($outlet->latitude, $outlet->longitude);
        if ($outlet->latitude !== null && $outlet->location_source !== null) {
            $after .= ' ('.(self::SOURCE_LABELS[$outlet->location_source] ?? $outlet->location_source)
                .($outlet->location_accuracy_m !== null ? ", ±{$outlet->location_accuracy_m} m" : '').')';
        }

        return ['Titik lokasi: '.Coordinates::format($before[0], $before[1]).' → '.$after];
    }

    /** Next code after the highest one, deleted outlets and proposals included, so codes are never reused. */
    private function nextCode(): string
    {
        $last = Outlet::withTrashed()
            ->withoutGlobalScope(Outlet::PROPOSALS)
            ->where('code', 'like', self::CODE_PREFIX.'%')
            ->orderByRaw('LENGTH(code) DESC')
            ->orderByDesc('code')
            ->lockForUpdate()
            ->value('code');

        $number = $last ? ((int) substr($last, strlen(self::CODE_PREFIX))) + 1 : 1;

        return self::CODE_PREFIX.str_pad((string) $number, 4, '0', STR_PAD_LEFT);
    }
}
