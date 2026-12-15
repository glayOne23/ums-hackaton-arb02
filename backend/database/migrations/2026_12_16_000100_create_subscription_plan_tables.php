<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Subscription, step 1 of doc 13 (ADR 0006): the business model is data.
 * - sub_plans + sub_plan_components: a plan is a list of price components,
 *   versioned (a saved version never changes);
 * - sub_contracts: which plan version the partner is on from a month, with
 *   negotiated prices, trial months, and monthly or yearly payment;
 * - sub_active_days: who used the app on which day (for "active users");
 * - sub_usage_lines: the lines of a locked month's bill.
 * Tariffs set in the old menu become plans and contracts, so their months
 * are billed exactly as before.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sub_plans', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('code', 40);
            $table->unsignedInteger('version');
            $table->string('name', 100);
            $table->string('description', 300)->nullable();
            // Paying a year at once: the monthly flat fee × this many months (e.g. 10)
            $table->unsignedTinyInteger('annual_months_charged')->default(12);
            // Rupiah; the monthly usage part of the bill is kept between them
            $table->unsignedBigInteger('min_charge')->nullable();
            $table->unsignedBigInteger('max_charge')->nullable();
            // Limits and modules of the plan (enforced from step 2 on)
            $table->json('entitlements')->nullable();
            // Shown in the manager's comparison of plans
            $table->boolean('is_public')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('auth_users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['code', 'version']);
        });

        Schema::create('sub_plan_components', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('plan_id')->constrained('sub_plans')->cascadeOnDelete();
            $table->unsignedTinyInteger('position');
            // flat | per_unit | percent | one_time | annual
            $table->string('type', 20);
            $table->string('label', 100);
            // per_unit and percent: the metric they are counted on (App\Modules\Subscription\Metrics)
            $table->string('metric', 30)->nullable();
            // flat, one_time, annual: rupiah; per_unit: rupiah per unit
            $table->unsignedBigInteger('amount')->default(0);
            // percent: basis points (35 = 0,35%)
            $table->unsignedInteger('rate_bp')->default(0);
            // per_unit: quantity included before it is billed
            $table->unsignedBigInteger('included_qty')->default(0);
            $table->timestamps();
        });

        Schema::create('sub_contracts', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('plan_id')->constrained('sub_plans');
            // "2027-03": in force from this month until the next contract (or ends_month)
            $table->char('starts_month', 7)->unique();
            $table->char('ends_month', 7)->nullable();
            // Months up to and including this one are free (pilot)
            $table->char('trial_until_month', 7)->nullable();
            // monthly | annual
            $table->string('billing_cycle', 10)->default('monthly');
            $table->unsignedTinyInteger('min_term_months')->default(0);
            // Negotiated prices: {component_id: {amount?: int, rate_bp?: int}}
            $table->json('overrides')->nullable();
            $table->string('note', 200)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('auth_users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('sub_active_days', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained('auth_users')->cascadeOnDelete();
            $table->date('day');
            $table->primary(['user_id', 'day']);
            $table->index('day');
        });

        Schema::table('sub_usage_months', function (Blueprint $table) {
            $table->foreignUlid('contract_id')->nullable()->after('month')->constrained('sub_contracts')->nullOnDelete();
            $table->foreignUlid('plan_id')->nullable()->after('contract_id')->constrained('sub_plans')->nullOnDelete();
            $table->string('plan_name', 100)->nullable()->after('plan_id');
            // Every metric of the month, whatever the plan bills by
            $table->json('metrics')->nullable()->after('unit_count');
            $table->unsignedBigInteger('min_charge')->nullable()->after('overage_price');
        });

        Schema::create('sub_usage_lines', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('usage_month_id')->constrained('sub_usage_months')->cascadeOnDelete();
            $table->unsignedTinyInteger('position');
            // flat | per_unit | percent | one_time | annual | minimum | cap | credit
            $table->string('type', 20);
            $table->string('label', 150);
            $table->string('metric', 30)->nullable();
            $table->unsignedBigInteger('measured_qty')->nullable();
            $table->unsignedBigInteger('included_qty')->nullable();
            $table->unsignedBigInteger('billed_qty')->nullable();
            // per_unit: rupiah per unit; percent: basis points
            $table->unsignedBigInteger('rate')->nullable();
            // Rupiah; negative for a cap or a credit
            $table->bigInteger('amount');
            $table->timestamps();
        });

        $this->seedPresets();
        $this->moveTariffs();
    }

    public function down(): void
    {
        Schema::dropIfExists('sub_usage_lines');
        Schema::table('sub_usage_months', function (Blueprint $table) {
            $table->dropConstrainedForeignId('contract_id');
            $table->dropConstrainedForeignId('plan_id');
            $table->dropColumn(['plan_name', 'metrics', 'min_charge']);
        });
        Schema::dropIfExists('sub_active_days');
        Schema::dropIfExists('sub_contracts');
        Schema::dropIfExists('sub_plan_components');
        Schema::dropIfExists('sub_plans');
    }

    /** The five schemes of the "Skema Bisnis SIGAP" documents, ready to pick. */
    private function seedPresets(): void
    {
        $core = ['core', 'reports_basic'];
        $presets = [
            ['paket-starter', 'Paket Starter (skema 1)', 'Harga tetap; maks. 3 sales, 5 pengguna kantor, 200 outlet aktif, 1 gudang.', 10, null, null,
                ['limits' => ['sales_aktif' => 3, 'kantor_aktif' => 5, 'outlet_aktif' => 200, 'gudang' => 1], 'modules' => $core],
                [['flat', 'Langganan paket Starter', null, 850000, 0, 0], ['one_time', 'Biaya implementasi', null, 3500000, 0, 0]]],
            ['paket-growth', 'Paket Growth (skema 1)', 'Harga tetap; maks. 8 sales, 12 pengguna kantor, 800 outlet aktif, 3 gudang.', 10, null, null,
                ['limits' => ['sales_aktif' => 8, 'kantor_aktif' => 12, 'outlet_aktif' => 800, 'gudang' => 3], 'modules' => [...$core, 'multi_warehouse', 'analytics_plus']],
                [['flat', 'Langganan paket Growth', null, 1450000, 0, 0], ['one_time', 'Biaya implementasi', null, 5000000, 0, 0]]],
            ['paket-pro', 'Paket Pro (skema 1)', 'Harga tetap; maks. 20 sales, pengguna kantor dan outlet tanpa batas.', 10, null, null,
                ['limits' => ['sales_aktif' => 20], 'modules' => [...$core, 'multi_warehouse', 'analytics_plus', 'maklon', 'api_webhook']],
                [['flat', 'Langganan paket Pro', null, 2750000, 0, 0], ['one_time', 'Biaya implementasi', null, 8500000, 0, 0]]],
            ['per-pengguna', 'Per pengguna (skema 2)', 'Biaya platform termasuk 3 akun kantor, ditambah per sales aktif; tagihan minimal Rp 600.000.', 10, 600000, null,
                ['modules' => $core],
                [['flat', 'Biaya platform', null, 400000, 0, 0], ['per_unit', 'Sales lapangan aktif', 'sales_aktif', 200000, 0, 0],
                    ['per_unit', 'Akun kantor tambahan', 'kantor_aktif', 50000, 0, 3], ['one_time', 'Biaya implementasi', null, 3000000, 0, 0]]],
            ['pokok-unit-laku', 'Pokok + unit laku (skema 3)', 'Pokok termasuk 2.000 unit laku, Rp 125 per unit sesudahnya, paling banyak Rp 1.400.000.', 12, null, 1400000,
                ['modules' => $core],
                [['flat', 'Biaya pokok (termasuk 2.000 unit)', null, 550000, 0, 0], ['per_unit', 'Kelebihan unit laku', 'unit_laku', 125, 0, 2000],
                    ['one_time', 'Biaya implementasi', null, 3000000, 0, 0]]],
            ['bagi-hasil-omzet', 'Bagi hasil omzet (skema 4)', 'Pokok Rp 300.000 + 0,35% omzet laku; antara Rp 600.000 dan Rp 1.500.000; kontrak minimal 12 bulan.', 12, 600000, 1500000,
                ['modules' => $core],
                [['flat', 'Biaya pokok', null, 300000, 0, 0], ['percent', 'Bagi hasil omzet laku', 'omzet', 0, 35, 0]]],
            ['lisensi', 'Lisensi + pemeliharaan (skema 5)', 'Lisensi pakai permanen maks. 10 pengguna, pemeliharaan tahunan, hosting dikelola.', 12, null, null,
                ['limits' => ['pengguna_total' => 10], 'modules' => $core],
                [['one_time', 'Lisensi pakai permanen', null, 20000000, 0, 0], ['annual', 'Kontrak pemeliharaan (per tahun)', null, 3000000, 0, 0],
                    ['flat', 'Hosting dikelola penyedia', null, 400000, 0, 0]]],
        ];

        foreach ($presets as [$code, $name, $description, $annualMonths, $min, $max, $entitlements, $components]) {
            $this->insertPlan($code, 1, $name, $description, $annualMonths, $min, $max, $entitlements, true, $components);
        }
    }

    /** Each tariff of the old menu becomes a plan version and a contract from its month. */
    private function moveTariffs(): void
    {
        $version = 0;
        foreach (DB::table('sub_tariffs')->orderBy('effective_month')->get() as $tariff) {
            $metric = $tariff->basis === 'unit' ? 'unit_laku' : 'nota';
            $unit = $tariff->basis === 'unit' ? 'unit' : 'nota';
            $planId = $this->insertPlan('tarif-lama', ++$version, "Tarif mulai {$tariff->effective_month}", $tariff->note, 12, null, $tariff->max_charge, null, false, [
                ['flat', "Biaya pokok (termasuk {$tariff->included_qty} {$unit})", null, $tariff->base_fee, 0, 0],
                ['per_unit', "Kelebihan {$unit}", $metric, $tariff->overage_price, 0, $tariff->included_qty],
            ]);
            DB::table('sub_contracts')->insert([
                'id' => (string) Str::ulid(), 'plan_id' => $planId, 'starts_month' => $tariff->effective_month,
                'billing_cycle' => 'monthly', 'min_term_months' => 0, 'note' => 'Dipindah dari menu tarif lama',
                'created_by' => $tariff->updated_by, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        // Locked months keep their amount; their bill is written out as lines
        foreach (DB::table('sub_usage_months')->get() as $row) {
            DB::table('sub_usage_months')->where('id', $row->id)->update([
                'metrics' => json_encode(['nota' => (int) $row->nota_count, 'unit_laku' => (int) $row->unit_count]),
                'plan_name' => $row->basis === null ? null : 'Tarif lama',
            ]);
            if ($row->basis === null) {
                continue;
            }
            $metric = $row->basis === 'unit' ? 'unit_laku' : 'nota';
            $unit = $row->basis === 'unit' ? 'unit' : 'nota';
            $overage = $row->overage_qty * $row->overage_price;
            $lines = [
                ['flat', 'Biaya pokok', null, null, null, null, null, $row->base_fee],
                ['per_unit', "Kelebihan {$unit}", $metric, $row->billed_qty, $row->included_qty, $row->overage_qty, $row->overage_price, $overage],
            ];
            if ($row->amount < $row->base_fee + $overage) {
                $lines[] = ['cap', 'Dibatasi batas atas tagihan', null, null, null, null, null, $row->amount - $row->base_fee - $overage];
            }
            foreach ($lines as $i => [$type, $label, $lineMetric, $measured, $included, $billed, $rate, $amount]) {
                DB::table('sub_usage_lines')->insert([
                    'id' => (string) Str::ulid(), 'usage_month_id' => $row->id, 'position' => $i, 'type' => $type, 'label' => $label,
                    'metric' => $lineMetric, 'measured_qty' => $measured, 'included_qty' => $included, 'billed_qty' => $billed,
                    'rate' => $rate, 'amount' => $amount, 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        }
    }

    /**
     * @param  array<string, mixed>|null  $entitlements
     * @param  list<array{0: string, 1: string, 2: string|null, 3: int, 4: int, 5: int}>  $components  type, label, metric, amount, rate_bp, included_qty
     */
    private function insertPlan(string $code, int $version, string $name, ?string $description, int $annualMonths, ?int $min, ?int $max, ?array $entitlements, bool $public, array $components): string
    {
        $id = (string) Str::ulid();
        DB::table('sub_plans')->insert([
            'id' => $id, 'code' => $code, 'version' => $version, 'name' => $name, 'description' => $description,
            'annual_months_charged' => $annualMonths, 'min_charge' => $min, 'max_charge' => $max,
            'entitlements' => $entitlements === null ? null : json_encode($entitlements), 'is_public' => $public,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ($components as $i => [$type, $label, $metric, $amount, $rate, $included]) {
            DB::table('sub_plan_components')->insert([
                'id' => (string) Str::ulid(), 'plan_id' => $id, 'position' => $i, 'type' => $type, 'label' => $label,
                'metric' => $metric, 'amount' => $amount, 'rate_bp' => $rate, 'included_qty' => $included,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        return $id;
    }
};
