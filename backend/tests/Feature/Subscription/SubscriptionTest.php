<?php

use App\Models\User;
use App\Modules\Auth\Roles;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Product\Models\Product;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Subscription\Models\Tariff;
use App\Modules\Subscription\Models\UsageMonth;
use App\Modules\Subscription\Usage;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->travelTo(now()->setDate(2027, 5, 15)->setTime(10, 0));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create()->assignRole(Roles::MANAGER);
    $this->office = User::factory()->create()->assignRole(Roles::OFFICE_ADMIN);
    $this->developer = User::factory()->create(['name' => 'Tim Pengembang']);
    $this->developer->forceFill(['is_developer' => true])->save();

    $this->sales = User::factory()->create()->assignRole(Roles::SALES);
    $this->outlet = Outlet::factory()->create();
    $this->product = Product::factory()->create();
});

/** A nota with the given pieces sold, without going through stock (only usage is tested here). */
function nota(string $at, array $sold, string $status = 'active'): Transaction
{
    $transaction = Transaction::query()->create([
        'client_uuid' => (string) Str::uuid(),
        'number' => 'NT-'.Str::random(8),
        'type' => 'consignment_visit',
        'outlet_id' => test()->outlet->id,
        'sales_user_id' => test()->sales->id,
        'transacted_at' => $at,
        'status' => $status,
    ]);
    foreach ($sold as $qty) {
        $transaction->items()->create([
            'product_id' => test()->product->id, 'product_name' => 'Madu', 'sold_qty' => $qty,
            'unit_price' => 0, 'discount_percent' => 0, 'line_total' => 0,
        ]);
    }

    return $transaction;
}

it('counts notas in force and units sold this month, both ways', function () {
    nota('2027-05-02 09:00', [3, 2]);
    nota('2027-05-03 09:00', []);              // "Tidak ada yang laku": a nota, no units
    nota('2027-05-04 09:00', [10], 'corrected'); // replaced by the next one: counted once
    nota('2027-05-04 09:05', [8]);
    nota('2027-05-05 09:00', [50], 'void');      // voided: not counted
    nota('2027-04-30 23:59', [7]);              // last month

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertOk()
        ->assertJsonPath('data.current.month', '2027-05')
        ->assertJsonPath('data.current.nota_count', 3)
        ->assertJsonPath('data.current.unit_count', 13)
        ->assertJsonPath('data.current.amount', 0)
        ->assertJsonPath('data.months.1.month', '2027-04')
        ->assertJsonPath('data.months.1.nota_count', 1)
        ->assertJsonPath('data.tariff', null)
        ->assertJsonPath('data.can_manage', false);
});

it('bills the base fee plus what goes above the included quantity, by nota or by unit', function () {
    $tariff = new Tariff(['basis' => 'nota', 'base_fee' => 500000, 'included_qty' => 1000, 'overage_price' => 400]);
    expect(Usage::bill(['nota' => 1250, 'unit' => 9000], $tariff))
        ->toMatchArray(['billed_qty' => 1250, 'overage_qty' => 250, 'amount' => 600000]);
    expect(Usage::bill(['nota' => 800, 'unit' => 9000], $tariff)['amount'])->toBe(500000);

    $tariff->basis = 'unit';
    $tariff->included_qty = 5000;
    $tariff->overage_price = 50;
    expect(Usage::bill(['nota' => 800, 'unit' => 9000], $tariff))
        ->toMatchArray(['billed_qty' => 9000, 'overage_qty' => 4000, 'amount' => 700000]);
});

it('lets only the developer team set the tariff, from this month on', function () {
    $tariff = ['effective_month' => '2027-05', 'basis' => 'unit', 'base_fee' => 500000, 'included_qty' => 10, 'overage_price' => 1000];

    $this->actingAs($this->manager)->postJson('/api/v1/subscription/tariffs', $tariff)->assertForbidden();
    $this->actingAs($this->office)->postJson('/api/v1/subscription/tariffs', $tariff)->assertForbidden();
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/tariffs', [...$tariff, 'effective_month' => '2027-04'])
        ->assertUnprocessable()->assertJsonValidationErrors('effective_month');

    $this->actingAs($this->developer)->postJson('/api/v1/subscription/tariffs', $tariff)->assertOk();
    nota('2027-05-02 09:00', [12, 3]);

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.tariff.basis', 'unit')
        ->assertJsonPath('data.current.billed_qty', 15)
        ->assertJsonPath('data.current.overage_qty', 5)
        ->assertJsonPath('data.current.amount', 505000);
    $this->actingAs($this->developer)->getJson('/api/v1/subscription')->assertJsonPath('data.can_manage', true);
});

it('keeps the usage page away from roles without the permission', function () {
    $this->actingAs($this->office)->getJson('/api/v1/subscription')->assertForbidden();
    $this->actingAs($this->sales)->getJson('/api/v1/subscription')->assertForbidden();
});

it('locks last month on the 1st: later corrections and tariffs leave its bill alone', function () {
    Tariff::query()->create(['effective_month' => '2027-05', 'basis' => 'nota', 'base_fee' => 300000, 'included_qty' => 1, 'overage_price' => 5000]);
    $first = nota('2027-05-02 09:00', [1]);
    nota('2027-05-03 09:00', [1]);

    $this->travelTo(now()->setDate(2027, 6, 1)->setTime(0, 30));
    $this->artisan('sigap:tutup-pemakaian')->assertSuccessful();

    $first->forceFill(['status' => 'void'])->save();
    Tariff::query()->create(['effective_month' => '2027-06', 'basis' => 'unit', 'base_fee' => 1, 'included_qty' => 0, 'overage_price' => 1]);

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.months.1.month', '2027-05')
        ->assertJsonPath('data.months.1.closed', true)
        ->assertJsonPath('data.months.1.nota_count', 2)
        ->assertJsonPath('data.months.1.amount', 305000);

    // Closing again changes nothing; a month that is not over cannot be closed
    $this->artisan('sigap:tutup-pemakaian', ['bulan' => '2027-05'])->assertSuccessful();
    expect(UsageMonth::query()->count())->toBe(1);
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/months/2027-06/close')->assertUnprocessable();
});

it('keeps developer accounts out of the partner\'s user screen, and lets them sign in without a role', function () {
    $this->actingAs($this->office)->getJson('/api/v1/users')
        ->assertOk()
        ->assertJsonMissing(['name' => 'Tim Pengembang']);
    $this->actingAs($this->office)->patchJson("/api/v1/users/{$this->developer->id}", ['name' => 'X'])->assertNotFound();

    $this->artisan('sigap:pengembang', ['username' => 'dev-sigap'])->assertSuccessful();
    $dev = User::query()->where('username', 'dev-sigap')->firstOrFail();
    expect($dev->is_developer)->toBeTrue()->and($dev->roles)->toBeEmpty();

    $dev->forceFill(['password' => 'rahasia-dev-123'])->save();
    $this->postJson('/api/v1/auth/login', ['login' => 'dev-sigap', 'password' => 'rahasia-dev-123'])
        ->assertOk()
        ->assertJsonPath('user.is_developer', true)
        ->assertJsonPath('user.area', 'office')
        ->assertJsonPath('user.permissions', ['subscription.manage', 'subscription.view']);

    // A partner account's username is never turned into a developer one
    $this->artisan('sigap:pengembang', ['username' => $this->office->username])->assertFailed();
    $this->artisan('sigap:pengembang', ['username' => 'dev-sigap', '--cabut' => true])->assertSuccessful();
    expect($dev->fresh()->is_developer)->toBeFalse();
});
