<?php

use App\Models\User;
use App\Modules\Auth\Roles;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Product\Models\Product;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Subscription\Metrics;
use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Models\UsageMonth;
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

/** Puts the partner on a preset plan from a month (as the developer team would). */
function contract(string $code, string $from, array $extra = []): Contract
{
    $plan = Plan::query()->where('code', $code)->orderByDesc('version')->firstOrFail();

    return Contract::query()->create(['plan_id' => $plan->id, 'starts_month' => $from, 'billing_cycle' => 'monthly', ...$extra]);
}

/** A nota with the given pieces sold, without going through stock (only usage is tested here). */
function nota(string $at, array $sold, string $status = 'active', int $price = 0): Transaction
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
            'unit_price' => $price, 'discount_percent' => 0, 'line_total' => $qty * $price,
        ]);
    }

    return $transaction;
}

it('measures every metric of the month, whatever the plan bills by', function () {
    nota('2027-05-02 09:00', [3, 2], price: 45000);
    nota('2027-05-03 09:00', []);              // "Tidak ada yang laku": a nota, no units
    nota('2027-05-04 09:00', [10], 'corrected'); // replaced by the next one: counted once
    nota('2027-05-04 09:05', [8], price: 10000);
    nota('2027-05-05 09:00', [50], 'void');      // voided: not counted
    nota('2027-04-30 23:59', [7]);              // last month

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertOk()
        ->assertJsonPath('data.current.month', '2027-05')
        ->assertJsonPath('data.current.metrics.nota', 3)
        ->assertJsonPath('data.current.metrics.unit_laku', 13)
        ->assertJsonPath('data.current.metrics.omzet', 5 * 45000 + 8 * 10000)
        ->assertJsonPath('data.current.metrics.sales_aktif', 1)
        ->assertJsonPath('data.current.metrics.outlet_aktif', 1)
        ->assertJsonPath('data.current.amount', 0)
        ->assertJsonPath('data.current.plan', null)
        ->assertJsonPath('data.months.1.month', '2027-04')
        ->assertJsonPath('data.months.1.nota_count', 1)
        ->assertJsonPath('data.contract', null)
        ->assertJsonPath('data.plans', [])
        ->assertJsonPath('data.can_manage', false);
});

it('counts accounts that opened the app, by area, never the developer team', function () {
    Metrics::recordActiveDay($this->office->id);
    Metrics::recordActiveDay($this->manager->id);
    Metrics::recordActiveDay($this->developer->id);
    $quiet = User::factory()->create()->assignRole(Roles::SALES);
    Metrics::recordActiveDay($quiet->id);
    nota('2027-05-02 09:00', [1]); // $this->sales, without opening the app today

    $metrics = app(Metrics::class)->measure('2027-05');
    expect($metrics['sales_aktif'])->toBe(2)->and($metrics['kantor_aktif'])->toBe(2);
    expect(app(Metrics::class)->measure('2027-06')['kantor_aktif'])->toBe(0);
});

it('bills by the contract in force: plan lines, ceiling, and the plan version it was made with', function () {
    contract('pokok-unit-laku', '2027-05');
    nota('2027-05-02 09:00', [1500, 1500]);   // 3.000 units: 1.000 above the 2.000 included

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.plan.code', 'pokok-unit-laku')
        ->assertJsonPath('data.current.lines.0.amount', 550000)
        ->assertJsonPath('data.current.lines.1.billed_qty', 1000)
        ->assertJsonPath('data.current.lines.1.amount', 125000)
        ->assertJsonPath('data.current.lines.2.type', 'one_time')     // first month: implementation fee
        ->assertJsonPath('data.current.amount', 675000 + 3000000)
        ->assertJsonPath('data.contract.plan.code', 'pokok-unit-laku');

    // A new version of the plan does not touch the contract made on the old one
    $plan = Plan::query()->where('code', 'pokok-unit-laku')->with('components')->firstOrFail();
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/plans', [
        'code' => 'pokok-unit-laku', 'name' => 'Pokok + unit laku (naik)', 'annual_months_charged' => 12, 'max_charge' => 1400000,
        'components' => [['type' => 'flat', 'label' => 'Biaya pokok', 'amount' => 900000]],
    ])->assertOk()->assertJsonPath('data.version', 2);
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 3675000);

    nota('2027-05-03 09:00', [20000]);        // far above: kept at the ceiling
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.lines.2.type', 'cap')
        ->assertJsonPath('data.current.amount', 1400000 + 3000000);
});

it('lets only the developer team set plans and contracts, from this month on', function () {
    $plan = Plan::query()->where('code', 'per-pengguna')->firstOrFail();
    $input = ['plan_id' => $plan->id, 'starts_month' => '2027-05', 'billing_cycle' => 'monthly'];

    $this->actingAs($this->manager)->postJson('/api/v1/subscription/contracts', $input)->assertForbidden();
    $this->actingAs($this->office)->postJson('/api/v1/subscription/plans', ['code' => 'x'])->assertForbidden();
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/contracts', [...$input, 'starts_month' => '2027-04'])
        ->assertUnprocessable()->assertJsonValidationErrors('starts_month');

    $platform = $plan->components()->where('position', 0)->firstOrFail();
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/contracts', [...$input, 'overrides' => [$platform->id => ['amount' => 350000]]])
        ->assertOk()->assertJsonPath('data.overrides.'.$platform->id.'.amount', 350000);
    nota('2027-05-02 09:00', [1]);

    // Negotiated platform fee 350.000 + 1 active sales × 200.000 = 550.000, raised to the 600.000
    // minimum; the one-time implementation fee is outside the minimum
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.amount', 600000 + 3000000)
        ->assertJsonPath('data.current.lines.3.type', 'minimum');
    $this->actingAs($this->developer)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.can_manage', true)
        ->assertJsonCount(7, 'data.plans');
});

it('checks a plan before saving it', function () {
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/plans', [
        'code' => 'Coba Saja', 'name' => 'Coba', 'annual_months_charged' => 12, 'min_charge' => 900000, 'max_charge' => 500000,
        'components' => [['type' => 'per_unit', 'label' => 'Per unit', 'amount' => 100]],
    ])->assertUnprocessable()->assertJsonValidationErrors(['code']);

    $this->actingAs($this->developer)->postJson('/api/v1/subscription/plans', [
        'code' => 'coba', 'name' => 'Coba', 'annual_months_charged' => 12, 'min_charge' => 900000, 'max_charge' => 500000,
        'components' => [['type' => 'per_unit', 'label' => 'Per unit', 'amount' => 100], ['type' => 'percent', 'label' => '%', 'metric' => 'nota', 'rate_bp' => 10]],
    ])->assertUnprocessable()->assertJsonValidationErrors(['components.0.metric', 'components.1.metric', 'max_charge']);
});

it('credits the trial months, then bills the one-time fee in the first paid month', function () {
    contract('pokok-unit-laku', '2027-05', ['trial_until_month' => '2027-06']);
    nota('2027-05-02 09:00', [10]);

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.trial', true)
        ->assertJsonPath('data.current.lines.2.type', 'credit')
        ->assertJsonPath('data.current.lines.2.amount', -550000)
        ->assertJsonPath('data.current.amount', 0);

    $this->travelTo(now()->setDate(2027, 7, 10));
    nota('2027-07-02 09:00', [10]);
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.trial', false)
        ->assertJsonPath('data.current.lines.2.type', 'one_time')
        ->assertJsonPath('data.current.amount', 550000 + 3000000);

    $this->travelTo(now()->setDate(2027, 8, 10));
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 550000);
});

it('bills a yearly contract once a year, and the maintenance fee every 12 months', function () {
    contract('paket-starter', '2027-05', ['billing_cycle' => 'annual']);
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.amount', 850000 * 10 + 3500000);
    $this->travelTo(now()->setDate(2027, 6, 10));
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 0);

    Contract::query()->delete();
    $this->travelTo(now()->setDate(2027, 5, 10));
    contract('lisensi', '2027-05');
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 20000000 + 3000000 + 400000);
    $this->travelTo(now()->setDate(2028, 4, 10));
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 400000);
    $this->travelTo(now()->setDate(2028, 5, 10));
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertJsonPath('data.current.amount', 3000000 + 400000);
});

it('shows the manager what this month would cost on each public plan', function () {
    nota('2027-05-02 09:00', [3660], price: 45000);

    $response = $this->actingAs($this->manager)->getJson('/api/v1/subscription')->assertOk();
    $byCode = collect($response->json('data.comparison'))->keyBy('plan.code');
    expect($byCode)->toHaveCount(7)
        ->and($byCode['pokok-unit-laku']['monthly'])->toBe(757500)
        ->and($byCode['bagi-hasil-omzet']['monthly'])->toBe(876450)
        ->and($byCode['lisensi']['yearly_per_month'])->toBe(250000)
        ->and($byCode['lisensi']['one_time'])->toBe(20000000);
});

it('locks last month on the 1st: later corrections and contracts leave its bill alone', function () {
    contract('pokok-unit-laku', '2027-05');
    $first = nota('2027-05-02 09:00', [1500]);
    nota('2027-05-03 09:00', [1000]);

    $this->travelTo(now()->setDate(2027, 6, 1)->setTime(0, 30));
    $this->artisan('sigap:tutup-pemakaian')->assertSuccessful();

    $first->forceFill(['status' => 'void'])->save();
    contract('per-pengguna', '2027-06');

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.months.1.month', '2027-05')
        ->assertJsonPath('data.months.1.closed', true)
        ->assertJsonPath('data.months.1.metrics.unit_laku', 2500)
        ->assertJsonPath('data.months.1.plan.name', 'Pokok + unit laku (skema 3)')
        ->assertJsonPath('data.months.1.lines.1.billed_qty', 500)
        ->assertJsonPath('data.months.1.amount', 550000 + 500 * 125 + 3000000)
        ->assertJsonPath('data.current.plan.code', 'per-pengguna');

    // Closing again changes nothing; a month that is not over cannot be closed
    $this->artisan('sigap:tutup-pemakaian', ['bulan' => '2027-05'])->assertSuccessful();
    expect(UsageMonth::query()->count())->toBe(1);
    $this->actingAs($this->developer)->postJson('/api/v1/subscription/months/2027-06/close')->assertUnprocessable();
});

it('bills a nota that reaches the server after its month was locked in the next open month, once', function () {
    contract('pokok-unit-laku', '2027-05');
    nota('2027-05-20 09:00', [2]);

    $this->travelTo(now()->setDate(2027, 6, 1)->setTime(0, 30));
    $this->artisan('sigap:tutup-pemakaian')->assertSuccessful();

    // Made offline on 31 May, sent on 2 June
    $this->travelTo(now()->setDate(2027, 6, 2)->setTime(8, 0));
    $late = nota('2027-05-31 20:00', [4]);
    expect($late->usage_month)->toBe('2027-06');

    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.month', '2027-06')
        ->assertJsonPath('data.current.metrics.nota', 1)
        ->assertJsonPath('data.current.metrics.unit_laku', 4)
        ->assertJsonPath('data.months.1.metrics.nota', 1);
});

it('keeps a correction in the month of the nota it replaces, so it is never billed twice', function () {
    $original = nota('2027-05-10 09:00', [5]);

    $this->travelTo(now()->setDate(2027, 6, 3)->setTime(9, 0));
    $this->artisan('sigap:tutup-pemakaian')->assertSuccessful();

    $original->forceFill(['status' => 'corrected'])->save();
    $replacement = Transaction::query()->create([
        'client_uuid' => (string) Str::uuid(), 'number' => 'NT-'.Str::random(8), 'type' => 'consignment_visit',
        'outlet_id' => $this->outlet->id, 'sales_user_id' => $this->sales->id,
        'transacted_at' => '2027-05-10 09:00', 'status' => 'active', 'corrects_id' => $original->id,
    ]);

    expect($replacement->usage_month)->toBe('2027-05');
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.current.metrics.nota', 0)
        ->assertJsonPath('data.months.1.nota_count', 1);
});

it('leaves notas brought in by an import out of the count', function () {
    nota('2027-05-02 09:00', [3]);
    nota('2027-05-02 10:00', [9])->forceFill(['import_batch_id' => (string) Str::ulid()])->save();

    $metrics = app(Metrics::class)->measure('2027-05');
    expect($metrics['nota'])->toBe(1)->and($metrics['unit_laku'])->toBe(3);
});

it('gives the manager every nota of a month as an Excel sheet to check the count', function () {
    nota('2027-05-02 09:00', [3, 2]);
    nota('2027-05-03 09:00', [7], 'void');

    $this->actingAs($this->manager)->get('/api/v1/subscription/months/2027-05/breakdown')
        ->assertOk()->assertDownload('SIGAP Rincian pemakaian 2027-05.xlsx');
    $this->actingAs($this->office)->get('/api/v1/subscription/months/2027-05/breakdown')->assertForbidden();
});

it('keeps the usage page away from roles without the permission', function () {
    $this->actingAs($this->office)->getJson('/api/v1/subscription')->assertForbidden();
    $this->actingAs($this->sales)->getJson('/api/v1/subscription')->assertForbidden();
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

it('refuses an account past the plan limit, and lets one in again after another is deactivated', function () {
    contract('paket-starter', '2027-05');  // max. 3 field accounts, 5 office accounts
    User::factory()->count(2)->create()->each->assignRole(Roles::SALES); // with $this->sales: 3 of 3
    $input = ['name' => 'Sales Baru', 'username' => 'salesbaru', 'phone' => '081299990001', 'roles' => [Roles::SALES], 'password' => 'rahasia123'];

    $this->actingAs($this->office)->getJson('/api/v1/subscription/accounts')
        ->assertOk()
        ->assertJsonPath('data.plan', 'Paket Starter (skema 1)')
        ->assertJsonPath('data.areas.field.used', 3)
        ->assertJsonPath('data.areas.field.limit', 3)
        ->assertJsonPath('data.areas.office.used', 2);

    $this->actingAs($this->office)->postJson('/api/v1/users', $input)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('roles');
    expect(User::query()->where('username', 'salesbaru')->exists())->toBeFalse();

    // An office account still fits, and changing a field account's name never fails
    $this->actingAs($this->office)->postJson('/api/v1/users', [...$input, 'username' => 'admin2', 'phone' => '081299990002', 'roles' => [Roles::OFFICE_ADMIN]])
        ->assertCreated();
    $this->actingAs($this->office)->patchJson("/api/v1/users/{$this->sales->id}", ['name' => 'Sales Lama'])->assertOk();

    $this->actingAs($this->office)->patchJson("/api/v1/users/{$this->sales->id}", ['is_active' => false])->assertOk();
    $this->actingAs($this->office)->postJson('/api/v1/users', $input)->assertCreated();

    // Reactivating the old one would make 4 of 3
    $this->actingAs($this->office)->patchJson("/api/v1/users/{$this->sales->id}", ['is_active' => true])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('is_active');
});

it('tells the price of one more account on a per-account plan, and has no limit without a contract', function () {
    $this->actingAs($this->office)->getJson('/api/v1/subscription/accounts')
        ->assertJsonPath('data.plan', null)
        ->assertJsonPath('data.areas.field.limit', null);
    $this->actingAs($this->sales)->getJson('/api/v1/subscription/accounts')->assertForbidden();

    contract('per-pengguna', '2027-05');
    $this->actingAs($this->office)->getJson('/api/v1/subscription/accounts')
        ->assertJsonPath('data.areas.field.price', 200000)
        ->assertJsonPath('data.areas.field.included', 0)
        ->assertJsonPath('data.areas.office.price', 50000)
        ->assertJsonPath('data.areas.office.included', 3);
    $this->actingAs($this->manager)->getJson('/api/v1/subscription')
        ->assertJsonPath('data.accounts.areas.field.price', 200000);
});

it('previews a plan being filled in at this month\'s numbers, without saving it', function () {
    nota('2027-05-02 09:00', [3000]);

    $this->actingAs($this->developer)->postJson('/api/v1/subscription/plans/preview', [
        'code' => '', 'name' => '', 'annual_months_charged' => 12, 'max_charge' => 600000,
        'components' => [
            ['type' => 'flat', 'label' => '', 'amount' => 550000],
            ['type' => 'per_unit', 'label' => 'Kelebihan', 'metric' => 'unit_laku', 'amount' => 125, 'included_qty' => 2000],
            ['type' => 'one_time', 'label' => 'Implementasi', 'amount' => 3000000],
        ],
    ])->assertOk()
        ->assertJsonPath('data.metrics.unit_laku', 3000)
        ->assertJsonPath('data.lines.0.label', 'Komponen 1')
        ->assertJsonPath('data.lines.2.type', 'cap')
        ->assertJsonPath('data.monthly', 600000)
        ->assertJsonPath('data.one_time', 3000000);
    expect(Plan::query()->where('code', 'pratinjau')->exists())->toBeFalse();

    $this->actingAs($this->developer)->postJson('/api/v1/subscription/plans/preview', ['annual_months_charged' => 12, 'components' => [['type' => 'percent', 'label' => 'x']]])
        ->assertUnprocessable()->assertJsonValidationErrors('components.0.metric');
    $this->actingAs($this->manager)->postJson('/api/v1/subscription/plans/preview', [])->assertForbidden();
});

it('previews the first bills of a contract: trial credited, then the one-time fee, then a normal month', function () {
    nota('2027-05-02 09:00', [2100]);
    $plan = Plan::query()->where('code', 'pokok-unit-laku')->firstOrFail();

    $this->actingAs($this->developer)->postJson('/api/v1/subscription/contracts/preview', [
        'plan_id' => $plan->id, 'starts_month' => '2027-05', 'trial_until_month' => '2027-06', 'billing_cycle' => 'monthly',
    ])->assertOk()
        ->assertJsonPath('data.first_paid_month', '2027-07')
        ->assertJsonCount(4, 'data.months')
        ->assertJsonPath('data.months.0.trial', true)
        ->assertJsonPath('data.months.0.amount', 0)
        ->assertJsonPath('data.months.2.amount', 550000 + 100 * 125 + 3000000)
        ->assertJsonPath('data.months.3.amount', 550000 + 100 * 125);
    expect(Contract::query()->count())->toBe(0);
});
