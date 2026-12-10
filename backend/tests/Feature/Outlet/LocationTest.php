<?php

use App\Core\Models\Activity;
use App\Models\User;
use App\Modules\Auth\Roles;
use App\Modules\Outlet\Models\Assignment;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Outlet\Models\OutletType;
use App\Modules\Outlet\Models\Region;
use App\Modules\Outlet\Support\Coordinates;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->seed(RolePermissionSeeder::class);

    $this->admin = User::factory()->create()->assignRole(Roles::OFFICE_ADMIN);
    $this->manager = User::factory()->create()->assignRole(Roles::MANAGER);
    $this->warehouse = User::factory()->create()->assignRole(Roles::WAREHOUSE_ADMIN);
    $this->sales = User::factory()->create(['name' => 'Endri'])->assignRole(Roles::SALES);

    $this->region = Region::factory()->create(['name' => 'Kota Surakarta']);
    $this->type = OutletType::factory()->create(['name' => 'Apotek']);
});

function pointPayload(array $overrides = []): array
{
    return array_merge([
        'name' => 'Apotek Titik',
        'outlet_type_id' => test()->type->id,
        'region_id' => test()->region->id,
        'district' => 'Laweyan',
        'sale_mode' => 'consignment',
    ], $overrides);
}

it('saves the point of a new outlet with how it was set (OT-08)', function () {
    $response = $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload([
        'latitude' => -7.5559123, 'longitude' => 110.8317456, 'location_source' => 'gps', 'location_accuracy_m' => 12,
    ]))->assertCreated();

    $response->assertJsonPath('data.location.latitude', -7.5559123)
        ->assertJsonPath('data.location.longitude', 110.8317456)
        ->assertJsonPath('data.location.source', 'gps')
        ->assertJsonPath('data.location.accuracy_m', 12);

    expect(Outlet::first()->location_updated_at)->not->toBeNull();
});

it('leaves the point empty when none is sent, and drops accuracy that is not from GPS', function () {
    $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload())
        ->assertCreated()->assertJsonPath('data.location', null);

    $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload([
        'name' => 'Toko Peta', 'latitude' => -7.55, 'longitude' => 110.83, 'location_source' => 'map', 'location_accuracy_m' => 30,
    ]))->assertJsonPath('data.location.source', 'map')->assertJsonPath('data.location.accuracy_m', null);
});

it('asks for both coordinates and checks their range', function () {
    $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload(['latitude' => -7.55]))
        ->assertUnprocessable()
        ->assertJsonPath('errors.longitude.0', 'Isi garis bujur juga, atau kosongkan keduanya.');

    $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload(['latitude' => 95, 'longitude' => 200]))
        ->assertUnprocessable()
        ->assertJsonPath('errors.latitude.0', 'Garis lintang harus antara -90 dan 90.')
        ->assertJsonPath('errors.longitude.0', 'Garis bujur harus antara -180 dan 180.');

    $this->actingAs($this->admin)->postJson('/api/v1/outlets', pointPayload(['latitude' => 'abc', 'longitude' => 110]))
        ->assertUnprocessable()
        ->assertJsonPath('errors.latitude.0', 'Garis lintang harus angka, misalnya -7.5559.');

    expect(Outlet::count())->toBe(0);
});

it('writes a moved or cleared point to the history, and keeps an untouched one', function () {
    $outlet = Outlet::factory()->create(['region_id' => $this->region->id, 'outlet_type_id' => $this->type->id]);
    $url = "/api/v1/outlets/{$outlet->id}";

    $this->actingAs($this->admin)->patchJson($url, ['latitude' => -7.5, 'longitude' => 110.8, 'location_source' => 'map'])->assertOk();
    $this->actingAs($this->admin)->patchJson($url, ['address' => 'Jl. Baru'])->assertOk()->assertJsonPath('data.location.source', 'map');
    // The form sends the same point back with its own source: nothing changes
    $this->actingAs($this->admin)->patchJson($url, ['latitude' => -7.5, 'longitude' => 110.8, 'location_source' => 'manual'])
        ->assertJsonPath('data.location.source', 'map');
    $this->actingAs($this->admin)->patchJson($url, ['latitude' => null, 'longitude' => null])->assertOk()->assertJsonPath('data.location', null);

    $outlet->refresh();
    expect($outlet->location_source)->toBeNull()->and($outlet->location_updated_at)->toBeNull();

    $lines = Activity::query()->where('subject_id', $outlet->id)->oldest('id')->get()
        ->flatMap(fn (Activity $a) => (array) ($a->properties['changes'] ?? []))
        ->filter(fn ($line) => str_starts_with((string) $line, 'Titik lokasi'))->values()->all();
    expect($lines)->toBe([
        'Titik lokasi: (kosong) → -7.5, 110.8 (pin di peta)',
        'Titik lokasi: -7.5, 110.8 → (kosong)',
    ]);
});

it('keeps the point a sales took on a proposal (OT-05)', function () {
    $this->actingAs($this->sales)->postJson('/api/v1/outlet-proposals', pointPayload([
        'latitude' => -7.56, 'longitude' => 110.82, 'location_source' => 'gps', 'location_accuracy_m' => 8,
    ]))->assertCreated()->assertJsonPath('data.location.source', 'gps')->assertJsonPath('data.location.accuracy_m', 8);
});

it('puts the visible outlets on the map and lists those without a point', function () {
    $placed = Outlet::factory()->create(['name' => 'Apotek A', 'latitude' => -7.55, 'longitude' => 110.82, 'region_id' => $this->region->id]);
    $other = Outlet::factory()->create(['name' => 'Apotek B', 'latitude' => -7.6, 'longitude' => 110.9, 'sale_mode' => 'cash']);
    Outlet::factory()->create(['name' => 'Toko Tanpa Titik']);
    Outlet::factory()->inactive()->create(['name' => 'Toko Tutup', 'latitude' => -7.7, 'longitude' => 110.7]);
    Assignment::query()->create(['outlet_id' => $placed->id, 'sales_user_id' => $this->sales->id, 'start_date' => now()->toDateString(), 'created_by' => $this->admin->id]);

    $this->actingAs($this->manager)->getJson('/api/v1/outlets/map')
        ->assertOk()
        ->assertJsonCount(2, 'data.outlets')
        ->assertJsonPath('data.outlets.0.name', 'Apotek A')
        ->assertJsonPath('data.outlets.0.latitude', -7.55)
        ->assertJsonPath('data.outlets.0.sales', ['Endri'])
        ->assertJsonPath('data.without_location.count', 1)
        ->assertJsonPath('data.without_location.items.0.name', 'Toko Tanpa Titik');

    $this->actingAs($this->manager)->getJson('/api/v1/outlets/map?status=all')->assertJsonCount(3, 'data.outlets');
    $this->actingAs($this->manager)->getJson('/api/v1/outlets/map?sale_mode=cash')
        ->assertJsonCount(1, 'data.outlets')->assertJsonPath('data.outlets.0.id', $other->id);
    $this->actingAs($this->manager)->getJson("/api/v1/outlets/map?sales_user_id={$this->sales->id}")
        ->assertJsonCount(1, 'data.outlets')->assertJsonPath('data.without_location.count', 0);

    // A sales sees only their own outlets; without outlet.view there is no map
    $this->actingAs($this->sales)->getJson('/api/v1/outlets/map')->assertJsonCount(1, 'data.outlets');
    $this->actingAs($this->warehouse)->getJson('/api/v1/outlets/map')->assertForbidden();
});

it('reads points typed by hand or copied from a map app', function (string $text, ?array $expected) {
    expect(Coordinates::parse($text))->toBe($expected);
})->with([
    ['-7.5559, 110.8317', [-7.5559, 110.8317]],
    ['-7.5559,110.8317', [-7.5559, 110.8317]],
    ['-7.5559 110.8317', [-7.5559, 110.8317]],
    ['-7.5559; 110.8317', [-7.5559, 110.8317]],
    ['-7,5559, 110,8317', [-7.5559, 110.8317]],
    ['-7,5559,110,8317', [-7.5559, 110.8317]],
    ['https://www.google.com/maps/place/X/@-7.5559,110.8317,17z', [-7.5559, 110.8317]],
    ['https://maps.google.com/?q=-7.5559,110.8317', [-7.5559, 110.8317]],
    ['', null],
    ['Jl. Slamet Riyadi', null],
    ['-7.5559', null],
    ['95, 110', null],
    ['-7.5, 190', null],
]);
