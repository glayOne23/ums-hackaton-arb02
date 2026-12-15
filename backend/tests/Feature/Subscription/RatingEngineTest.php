<?php

use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Rating\RatingEngine;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * The five preset plans must bill exactly what the "Skema Bisnis SIGAP"
 * documents promise CV Arba'in, in the four scenarios used there
 * (omzet = units × Rp 45.000).
 */
dataset('scenarios', [
    'sepi' => [2500, 2],
    'normal (Okt 2026)' => [3660, 2],
    'ramai' => [5000, 2],
    'ekspansi' => [7000, 4],
]);

function monthlyOn(string $code, int $units, int $sales): array
{
    $plan = Plan::query()->where('code', $code)->with('components')->firstOrFail();
    $metrics = ['nota' => 0, 'unit_laku' => $units, 'omzet' => $units * 45000, 'sales_aktif' => $sales, 'kantor_aktif' => 3, 'outlet_aktif' => 60, 'gudang' => 1];

    return app(RatingEngine::class)->compare($plan, $metrics);
}

it('bills the five schemes as the documents say', function (int $units, int $sales) {
    $expected = [
        2500 => ['paket-starter' => 850000, 'per-pengguna' => 800000, 'pokok-unit-laku' => 612500, 'bagi-hasil-omzet' => 693750],
        3660 => ['paket-starter' => 850000, 'per-pengguna' => 800000, 'pokok-unit-laku' => 757500, 'bagi-hasil-omzet' => 876450],
        5000 => ['paket-starter' => 850000, 'per-pengguna' => 800000, 'pokok-unit-laku' => 925000, 'bagi-hasil-omzet' => 1087500],
        7000 => ['paket-growth' => 1450000, 'per-pengguna' => 1200000, 'pokok-unit-laku' => 1175000, 'bagi-hasil-omzet' => 1402500],
    ][$units];

    foreach ($expected as $code => $monthly) {
        expect(monthlyOn($code, $units, $sales)['monthly'])->toBe($monthly, $code);
    }

    $license = monthlyOn('lisensi', $units, $sales);
    expect($license['monthly'] + $license['yearly_per_month'])->toBe(650000)
        ->and($license['one_time'])->toBe(20000000);
})->with('scenarios');

it('keeps the usage part between the minimum and the ceiling', function () {
    expect(monthlyOn('bagi-hasil-omzet', 100, 1)['monthly'])->toBe(600000)       // 300.000 + 0,35% × 4,5 jt
        ->and(monthlyOn('bagi-hasil-omzet', 20000, 1)['monthly'])->toBe(1500000)  // ceiling
        ->and(monthlyOn('per-pengguna', 0, 0)['monthly'])->toBe(600000)           // minimum
        ->and(monthlyOn('pokok-unit-laku', 50000, 2)['monthly'])->toBe(1400000);  // ceiling
});
