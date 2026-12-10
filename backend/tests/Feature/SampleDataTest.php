<?php

use App\Modules\Inventory\Enums\LocationType;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\Samples\SampleScenarioSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

/** Status => count of a table, for the assertions below. */
function statuses(string $table): array
{
    return DB::table($table)->groupBy('status')->selectRaw('status, COUNT(*) as n')->pluck('n', 'status')->map(fn ($n) => (int) $n)->all();
}

/** Places holding one product in more than one batch, by location type. */
function multiBatch(LocationType $type): int
{
    return DB::table('inv_stock_balances as b')
        ->join('inv_stock_locations as l', 'l.id', '=', 'b.location_id')
        ->join('inv_batches as t', 't.id', '=', 'b.batch_id')
        ->where('l.type', $type->value)
        ->where('b.qty', '>', 0)
        ->groupBy('l.id', 't.product_id')
        ->havingRaw('COUNT(*) > 1')
        ->selectRaw('l.id')
        ->get()
        ->count();
}

it('seeds sample data with every state the screens can show (demo)', function () {
    $this->seed(DatabaseSeeder::class);

    // Same product in two or more batches: in both sales bags and on outlet shelves
    expect(multiBatch(LocationType::Salesperson))->toBeGreaterThanOrEqual(4)
        ->and(multiBatch(LocationType::Outlet))->toBeGreaterThanOrEqual(4)
        ->and(DB::table('inv_stock_balances as b')->join('inv_stock_locations as l', 'l.id', '=', 'b.location_id')
            ->where('l.type', LocationType::Salesperson->value)->where('b.qty', '>', 0)->distinct()->count('l.id'))->toBe(2);

    expect(statuses('sls_transactions'))->toHaveKeys(['active', 'corrected', 'void'])
        ->and(statuses('bil_invoices'))->toHaveKeys(['unpaid', 'partial', 'paid', 'void'])
        ->and(statuses('bil_payments'))->toHaveKeys(['valid', 'void'])
        ->and(statuses('bil_remittances'))->toHaveKeys(['received', 'discrepancy'])
        ->and(statuses('inv_stock_requests'))->toHaveKeys(['submitted', 'issued', 'rejected'])
        ->and(statuses('inv_stock_adjustments'))->toHaveKeys(['pending', 'applied', 'rejected'])
        ->and(statuses('sls_transaction_corrections'))->toHaveKeys(['pending', 'applied', 'rejected'])
        ->and(statuses('prd_discounts'))->toHaveKeys(['pending', 'active', 'inactive', 'rejected'])
        ->and(statuses('inv_goods_receipts'))->toHaveKeys(['active', 'void'])
        ->and(statuses('core_void_requests'))->toHaveKey('pending');

    $open = DB::table('bil_invoices')->whereIn('status', ['unpaid', 'partial']);
    expect((clone $open)->whereDate('due_date', '<', today())->count())->toBeGreaterThan(0)
        ->and((clone $open)->whereBetween('due_date', [today()->toDateString(), today()->addDays(3)->toDateString()])->count())->toBeGreaterThan(0);

    expect(DB::table('sls_transactions')->where('needs_review', true)->count())->toBeGreaterThan(0)
        ->and(DB::table('sls_transactions')->whereNotNull('reviewed_at')->count())->toBeGreaterThan(0)
        ->and(DB::table('sls_transactions')->whereDate('transacted_at', today())->count())->toBeGreaterThanOrEqual(3)
        ->and(DB::table('inv_expiry_checks')->where('is_match', false)->count())->toBeGreaterThan(0)
        ->and(DB::table('inv_expiry_checks')->where('is_match', true)->count())->toBeGreaterThan(0)
        ->and(DB::table('inv_return_items')->distinct()->pluck('condition')->sort()->values()->all())->toBe(['damaged', 'expired', 'sellable'])
        ->and(DB::table('crm_outlets')->whereNotNull('proposed_by')->pluck('proposal_status')->map(fn ($s) => $s ?? 'approved')->sort()->values()->all())
        ->toBe(['approved', 'pending', 'rejected'])
        ->and(DB::table('crm_outlets')->whereNull('proposal_status')->where('is_active', false)->whereNull('deleted_at')->count())->toBe(1)
        ->and(DB::table('crm_outlets')->whereNotNull('deleted_at')->count())->toBe(1)
        // Cash still with the sales, and the approval rule put back as it was
        ->and(DB::table('bil_payments')->where('method', 'cash')->where('status', 'valid')->whereNull('remittance_id')->count())->toBeGreaterThan(0)
        ->and(DB::table('cfg_settings')->where('key', 'approve_stock_adjustment')->exists())->toBeFalse();

    // Runs once
    $movements = DB::table('inv_stock_movements')->count();
    $this->seed(SampleScenarioSeeder::class);
    expect(DB::table('inv_stock_movements')->count())->toBe($movements);
});
