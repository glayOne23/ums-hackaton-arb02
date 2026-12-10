<?php

namespace Database\Seeders\Samples;

use App\Models\User;
use App\Modules\Outlet\Actions\AssignOutlet;
use App\Modules\Outlet\Actions\SaveOutlet;
use App\Modules\Outlet\Enums\SaleMode;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Outlet\Models\OutletType;
use App\Modules\Outlet\Models\Region;
use Illuminate\Database\Seeder;

/**
 * Sample outlets for development and demos. Names, addresses, and numbers are
 * FICTIONAL — never replace them with real partner outlets (repo rules in README).
 * Runs after SampleUserSeeder; safe to run repeatedly.
 */
class SampleOutletSeeder extends Seeder
{
    /**
     * [name, type, region, district, sale mode, sales usernames, point]. Points are
     * rough district centres (OT-08); two outlets are left without one so the
     * outlet map shows its "belum punya titik" list.
     */
    private const OUTLETS = [
        ['Apotek Sumber Waras Contoh', 'Apotek', 'Kota Surakarta', 'Laweyan', SaleMode::Consignment, ['sales1'], [-7.5689, 110.7980]],
        ['AP Sehat Sentosa Contoh', 'Apotek', 'Kota Surakarta', 'Banjarsari', SaleMode::Consignment, ['sales2'], [-7.5455, 110.8130]],
        ['Toko Herbal Berkah Contoh', 'Toko herbal', 'Kota Surakarta', 'Jebres', SaleMode::Cash, ['sales1', 'sales2'], [-7.5560, 110.8470]],
        ['Minimarket Maju Jaya Contoh', 'Minimarket', 'Kota Surakarta', 'Pasar Kliwon', SaleMode::Credit, ['sales2'], [-7.5850, 110.8310]],
        ['Apotek Kartasura Contoh', 'Apotek', 'Kab. Sukoharjo', 'Kartasura', SaleMode::Consignment, ['sales1'], [-7.5540, 110.7420]],
        ['Depot Jamu Lestari Contoh', 'Depot jamu', 'Kab. Sukoharjo', 'Grogol', SaleMode::Consignment, ['sales2'], [-7.6030, 110.8000]],
        ['Toko Obat Sumber Rejeki Contoh', 'Toko obat', 'Kab. Karanganyar', 'Colomadu', SaleMode::Consignment, ['sales1'], [-7.5330, 110.7480]],
        ['Swalayan Tawangmangu Contoh', 'Swalayan', 'Kab. Karanganyar', 'Tawangmangu', SaleMode::Credit, ['sales2'], [-7.6650, 111.1310]],
        ['Apotek Delanggu Contoh', 'Apotek', 'Kab. Klaten', 'Delanggu', SaleMode::Consignment, ['sales1'], [-7.6170, 110.7050]],
        ['Koperasi Karyawan Contoh', 'Koperasi', 'Kab. Klaten', 'Klaten Tengah', SaleMode::Cash, ['sales2'], [-7.7060, 110.6060]],
        ['Toko Herbal Ampel Contoh', 'Toko herbal', 'Kab. Boyolali', 'Ampel', SaleMode::Consignment, ['sales2'], [-7.4580, 110.5410]],
        ['Apotek Sragen Kota Contoh', 'Apotek', 'Kab. Sragen', 'Sragen', SaleMode::Consignment, ['sales1'], [-7.4300, 111.0220]],
        ['Toko Wonogiri Makmur Contoh', 'Toko', 'Kab. Wonogiri', 'Wonogiri', SaleMode::Consignment, ['sales1'], null],
        ['Distributor Herbal Solo Raya Contoh', 'Distributor', 'Kota Surakarta', 'Serengan', SaleMode::Credit, [], null],
    ];

    public function run(SaveOutlet $save, AssignOutlet $assign): void
    {
        $admin = User::query()->where('username', 'kantor')->firstOrFail();
        $sales = User::query()->whereIn('username', ['sales1', 'sales2'])->pluck('id', 'username');
        $types = OutletType::query()->pluck('id', 'name');
        $regions = Region::query()->pluck('id', 'name');

        foreach (self::OUTLETS as $index => [$name, $type, $region, $district, $saleMode, $salesUsernames, $point]) {
            $existing = Outlet::query()->where('name', $name)->first();
            if ($existing) {
                // Older sample data: add the point once, never move one already set
                if ($point && $existing->latitude === null) {
                    $save->handle(['latitude' => $point[0], 'longitude' => $point[1], 'location_source' => 'manual'], $admin, $existing);
                }

                continue;
            }

            $outlet = $save->handle([
                'name' => $name,
                'outlet_type_id' => $types[$type],
                'region_id' => $regions[$region],
                'district' => $district,
                'address' => 'Jl. Contoh No. '.($index + 1),
                'whatsapp_number' => sprintf('0899000000%02d', $index + 1),
                'sale_mode' => $saleMode->value,
                'latitude' => $point[0] ?? null,
                'longitude' => $point[1] ?? null,
                'location_source' => $point ? 'manual' : null,
            ], $admin);

            $assign->handle(
                $outlet,
                array_map(fn (string $username) => (int) $sales[$username], $salesUsernames),
                'Penugasan awal data contoh',
                $admin,
            );
        }
    }
}
