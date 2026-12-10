<?php

namespace Database\Seeders\Samples;

use App\Core\Approval\VoidApprovals;
use App\Core\Support\Money;
use App\Models\User;
use App\Modules\Billing\Actions\ReceiveRemittance;
use App\Modules\Billing\Actions\RecordInvoicePayment;
use App\Modules\Billing\Actions\VoidPayment;
use App\Modules\Billing\Enums\InvoiceStatus;
use App\Modules\Billing\Models\Invoice;
use App\Modules\Billing\Models\Payment;
use App\Modules\Inventory\Actions\DecideStockAdjustment;
use App\Modules\Inventory\Actions\PrepareStockRequest;
use App\Modules\Inventory\Actions\ReceiveGoods;
use App\Modules\Inventory\Actions\ReceiveReturn;
use App\Modules\Inventory\Actions\RecordExpiryCheck;
use App\Modules\Inventory\Actions\RejectStockRequest;
use App\Modules\Inventory\Actions\SaveStockAdjustment;
use App\Modules\Inventory\Actions\StockLocations;
use App\Modules\Inventory\Actions\SubmitStockRequest;
use App\Modules\Inventory\Actions\VoidGoodsReceipt;
use App\Modules\Inventory\Enums\ExpiryCheckTrigger;
use App\Modules\Inventory\Models\GoodsReceipt;
use App\Modules\Inventory\Models\StockBalance;
use App\Modules\Inventory\Models\StockLocation;
use App\Modules\Inventory\Models\StockRequest;
use App\Modules\Inventory\Queries\LocationStock;
use App\Modules\Outlet\Actions\AssignOutlet;
use App\Modules\Outlet\Actions\DecideOutletProposal;
use App\Modules\Outlet\Actions\DeleteOutlet;
use App\Modules\Outlet\Actions\ProposeOutlet;
use App\Modules\Outlet\Actions\SaveOutlet;
use App\Modules\Outlet\Actions\SaveStockTargets;
use App\Modules\Outlet\Models\Outlet;
use App\Modules\Outlet\Models\OutletType;
use App\Modules\Outlet\Models\Region;
use App\Modules\Product\Actions\DeactivateDiscount;
use App\Modules\Product\Actions\DecideDiscount;
use App\Modules\Product\Actions\ResolveDiscount;
use App\Modules\Product\Actions\SaveDiscount;
use App\Modules\Product\Models\Product;
use App\Modules\Sales\Actions\DecideCorrection;
use App\Modules\Sales\Actions\MarkReviewed;
use App\Modules\Sales\Actions\RecordTransaction;
use App\Modules\Sales\Actions\RequestCorrection;
use App\Modules\Sales\Actions\SaveSalesTargets;
use App\Modules\Sales\Enums\CorrectionKind;
use App\Modules\Sales\Enums\TransactionType;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Setting\Models\SettingValue;
use App\Modules\Setting\SettingStore;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * A month of work on top of the other sample seeders, so every screen has
 * something in every state (demo for the examiners). Everything goes through
 * the real Actions, in date order, with the clock set back to the day it
 * happened, so stock, invoices, history, and notifications agree:
 *
 * - the warehouse receives batches with a near ED, so the sales carry the
 *   same product in two or three batches, and refills leave two batches of
 *   one product on outlet shelves;
 * - stock requests issued, issued with less (and a note), refused, and open;
 *   ED checks in the bag and on the shelf, matching and not;
 * - visits and direct sales with invoices unpaid, partial, paid, overdue,
 *   due soon, and void; payments voided and waiting to be voided;
 *   remittances exact and short; cash still with a sales;
 * - returns (sellable, damaged, expired), counts applied, waiting, refused;
 *   a goods receipt voided and one waiting to be voided;
 * - notas "Perlu dicek" (checked and not), corrections applied, refused,
 *   and waiting; discounts active, refused, ended; outlet proposals
 *   approved, refused, waiting; an inactive outlet and one in the trash;
 *   sales targets and stok standar.
 *
 * Fictional data only (repo rules in README). Runs once: skipped when its
 * first goods receipt exists. Needs the other sample seeders first.
 */
class SampleScenarioSeeder extends Seeder
{
    public const MARKER = 'Kiriman pabrik (skenario contoh)';

    private User $office;

    private User $manager;

    private User $warehouse;

    private User $sales1;

    private User $sales2;

    /** @var array<string, Product> by code */
    private array $products = [];

    private Carbon $realNow;

    private int $todayStep = 0;

    public function run(): void
    {
        if (GoodsReceipt::query()->where('note', self::MARKER)->exists()) {
            return;
        }
        if (! User::query()->where('username', 'sales1')->exists() || ! Product::query()->exists()) {
            $this->command?->warn('SampleScenarioSeeder butuh data contoh pengguna dan produk lebih dulu.');

            return;
        }

        $this->realNow = Carbon::now();
        $this->office = $this->user('kantor');
        $this->manager = $this->user('pimpinan');
        $this->warehouse = $this->user('gudang');
        $this->sales1 = $this->user('sales1');
        $this->sales2 = $this->user('sales2');
        $this->products = Product::query()->get()->keyBy('code')->all();

        try {
            $this->olderSales();
            $this->warehouseIn();
            $this->stockRequests();
            $this->firstRound();
            $this->money();
            $this->warehouseChecks();
            $this->secondRound();
            $this->officeWork();
            $this->corrections();
            $this->restock();
            $this->today();
        } finally {
            Carbon::setTestNow();
        }
    }

    // ---------------------------------------------------------------- steps

    /** D-40: a credit sale from what sales2 already carried, still unpaid (overdue). */
    private function olderSales(): void
    {
        $this->at(40, 11);
        $this->directSale($this->sales2, 'Swalayan Tawangmangu Contoh', ['MDH01' => 2, 'JHS01' => 4], null);
    }

    /** D-30: factory delivery with near-ED batches; a mistyped receipt voided the same day. */
    private function warehouseIn(): void
    {
        $this->at(30, 8);
        $tag = $this->realNow->format('ym');
        $near = fn (int $months) => $this->realNow->copy()->addMonths($months)->endOfMonth()->toDateString();
        app(ReceiveGoods::class)->handle(['note' => self::MARKER, 'items' => [
            ['product_id' => $this->id('MDH01'), 'batch_number' => "P{$tag}-MDH01-N", 'expiry_date' => $near(2), 'qty' => 12],
            ['product_id' => $this->id('SKM01'), 'batch_number' => "P{$tag}-SKM01-N", 'expiry_date' => $near(1), 'qty' => 10],
            ['product_id' => $this->id('JHS01'), 'batch_number' => "P{$tag}-JHS01-N", 'expiry_date' => $near(3), 'qty' => 12],
            ['product_id' => $this->id('MDH02'), 'batch_number' => "P{$tag}-MDH02-N", 'expiry_date' => $near(5), 'qty' => 10],
            ['product_id' => $this->id('TMS01'), 'batch_number' => "P{$tag}-TMS01-N", 'expiry_date' => $near(2), 'qty' => 12],
            ['product_id' => $this->id('KHB01'), 'batch_number' => "P{$tag}-KHB01-N", 'expiry_date' => $near(18), 'qty' => 24],
            ['product_id' => $this->id('MKT01'), 'batch_number' => "P{$tag}-MKT01-N", 'expiry_date' => $near(20), 'qty' => 30],
            ['product_id' => $this->id('MDK01'), 'batch_number' => "P{$tag}-MDK01-N", 'expiry_date' => $near(16), 'qty' => 20],
        ]], $this->warehouse);

        $this->at(30, 9);
        $wrong = app(ReceiveGoods::class)->handle(['note' => 'Salah ketik nomor batch', 'items' => [
            ['product_id' => $this->id('MKT01'), 'batch_number' => "P{$tag}-MKT01-SALAH", 'expiry_date' => $near(20), 'qty' => 5],
        ]], $this->warehouse);
        $this->at(30, 9, 20);
        app(VoidGoodsReceipt::class)->handle($wrong, 'Nomor batch salah ketik, sudah dicatat ulang', $this->warehouse);
    }

    /** D-29: requests issued (spanning two or three batches), issued with less, and refused. */
    private function stockRequests(): void
    {
        $submit = app(SubmitStockRequest::class);
        $prepare = app(PrepareStockRequest::class);

        $this->at(29, 7, 30);
        $r1 = $submit->handle($this->sales1, $this->lines(['MDH01' => 16, 'SKM01' => 14, 'JHS01' => 12, 'TMS01' => 8, 'KHB01' => 6, 'MDK01' => 6]), 'Rute Solo – Kartasura minggu ini');
        $r2 = $submit->handle($this->sales2, $this->lines(['MDH01' => 14, 'MDH02' => 14, 'TMS01' => 10, 'MKT01' => 10, 'KZT01' => 6, 'KHB01' => 6]), null);
        $r3 = $submit->handle($this->sales2, $this->lines(['KZT01' => 10]), 'Pesanan Swalayan Tawangmangu');

        $this->at(29, 8, 30);
        $prepare->handle($r1, $this->full($r1), null, $this->warehouse);
        $prepare->handle($r2, $this->full($r2, ['KZT01' => 0]), 'Kapsul Zaitun kosong, menunggu kiriman pabrik', $this->warehouse);
        app(RejectStockRequest::class)->handle($r3, 'Stok Kapsul Zaitun kosong. Ajukan lagi setelah kiriman pabrik datang.', $this->warehouse);

        // "Cocokkan ED" after taking the goods: sales1 finds it as the ledger says, sales2 finds 2 botol in another month
        $this->at(29, 9);
        $this->bagCheck($this->sales1, $r1, ['MDH01', 'SKM01'], shift: 0);
        $this->bagCheck($this->sales2, $r2, ['MDH01'], shift: 2);
    }

    /** D-28 … D-15: first round of visits and direct sales. */
    private function firstRound(): void
    {
        // Credit sale due in 2 days ("jatuh tempo dekat")
        $this->at(28, 10);
        $this->directSale($this->sales2, 'Minimarket Maju Jaya Contoh', ['MDH02' => 6, 'TMS01' => 4], null);

        $plan = [
            // [days ago, hour, sales, outlet, sell rate, refill extra, payment, ED check]
            [27, 9, 'sales1', 'Apotek Sumber Waras Contoh', 2, 4, 'all', 'match'],
            [27, 11, 'sales1', 'Apotek Kartasura Contoh', 3, 3, 'half', null],
            [26, 9, 'sales1', 'Toko Obat Sumber Rejeki Contoh', 2, 2, null, null],
            [26, 13, 'sales1', 'Apotek Delanggu Contoh', 2, 3, 'visit', 'mismatch'],
            [25, 10, 'sales1', 'Apotek Sragen Kota Contoh', 3, 2, 'all', null],
            [25, 14, 'sales1', 'Toko Wonogiri Makmur Contoh', 2, 2, null, null],
            [27, 9, 'sales2', 'AP Sehat Sentosa Contoh', 2, 4, 'all', 'match'],
            [26, 10, 'sales2', 'Depot Jamu Lestari Contoh', 3, 3, 'half', null],
            [25, 11, 'sales2', 'Toko Herbal Ampel Contoh', 2, 3, null, 'mismatch'],
        ];
        foreach ($plan as [$days, $hour, $who, $outlet, $rate, $extra, $pay, $check]) {
            $this->at($days, $hour);
            $this->consignmentVisit($this->{$who}, $outlet, $rate, $extra, $pay, $check);
        }

        $this->at(24, 10);
        // Cash outlet that asked to pay later: collected today without buying anything
        $this->directSale($this->sales1, 'Toko Herbal Berkah Contoh', ['MDH01' => 3, 'JHS01' => 4], null);
        $this->at(23, 10);
        $this->directSale($this->sales2, 'Swalayan Tawangmangu Contoh', ['MDH01' => 4, 'TMS01' => 3, 'MKT01' => 3], null);
    }

    /** D-22 … D-18: remittances (exact and short) and a transfer recorded by the office. */
    private function money(): void
    {
        $this->at(22, 16);
        app(ReceiveRemittance::class)->handle($this->sales1, [], $this->office);
        $this->at(22, 16, 30);
        $expected = (int) Payment::query()->where('received_by', $this->sales2->id)->whereNull('remittance_id')->where('method', 'cash')->where('status', 'valid')->sum('amount');
        if ($expected > 10000) {
            app(ReceiveRemittance::class)->handle($this->sales2, [
                'amount' => $expected - 10000,
                'note' => 'Kurang Rp 10.000, sales lupa uang kembalian di Depot Jamu',
            ], $this->office);
        }

        // Cash the sales still holds (not remitted yet); this sale is voided later
        $this->at(20, 13);
        $this->directSale($this->sales2, 'Koperasi Karyawan Contoh', ['MDH02' => 2, 'MKT01' => 4], 'all');

        // Transfer from an outlet straight to the office account
        $this->at(18, 10);
        $invoice = $this->openInvoice('Apotek Kartasura Contoh');
        if ($invoice) {
            app(RecordInvoicePayment::class)->handle($invoice, [
                'amount' => min(50000, Money::toCents($invoice->amount) / 100 - (float) $invoice->paid_amount),
                'method' => 'transfer',
                'note' => 'Transfer BCA a.n. apotek',
            ], $this->office);
        }
    }

    /** D-16 … D-10: returns, counts (applied, waiting, refused), and an old receipt to void. */
    private function warehouseChecks(): void
    {
        $this->at(16, 9);
        app(SaveStockAdjustment::class)->handle(
            [['batch_id' => $this->warehouseBatch('MKT01'), 'physical_qty' => $this->warehouseQty('MKT01') - 2]],
            '2 botol pecah saat dipindah ke rak atas',
            $this->warehouse,
        );

        // Counts while approval is on: one waits for the manager, one refused
        $this->withSetting('approve_stock_adjustment', true, function () {
            $this->at(12, 15);
            $refused = app(SaveStockAdjustment::class)->handle(
                [['batch_id' => $this->warehouseBatch('JHS01'), 'physical_qty' => $this->warehouseQty('JHS01') + 5]],
                'Ketemu 1 dus di gudang belakang',
                $this->warehouse,
            );
            $this->at(12, 17);
            app(DecideStockAdjustment::class)->handle($refused, false, 'Dus itu stok kiriman retur, hitung ulang bersama kantor', $this->manager);

            $this->at(2, 15);
            app(SaveStockAdjustment::class)->handle(
                [['batch_id' => $this->warehouseBatch('MDH02'), 'physical_qty' => max(0, $this->warehouseQty('MDH02') - 1)]],
                'Kurang 1 botol, kemungkinan terbawa sales tanpa nota',
                $this->warehouse,
            );
        });

        // A receipt that later needs voiding (waits for approval, see today())
        $this->at(9, 10);
        app(ReceiveGoods::class)->handle(['note' => 'Tambahan Madu Daun Kelor', 'items' => [
            ['product_id' => $this->id('MDK01'), 'batch_number' => 'P'.$this->realNow->format('ym').'-MDK01-T', 'expiry_date' => $this->realNow->copy()->addMonths(17)->endOfMonth()->toDateString(), 'qty' => 6],
        ]], $this->warehouse);
    }

    /** D-12 … D-3: second visits with withdrawals of near-ED goods, returns, proposals, an off-route visit. */
    private function secondRound(): void
    {
        $this->at(12, 9);
        $this->consignmentVisit($this->sales1, 'Apotek Sumber Waras Contoh', 2, 2, 'visit', null, withdrawNear: true);
        $this->at(12, 11);
        $this->consignmentVisit($this->sales2, 'AP Sehat Sentosa Contoh', 3, 2, 'all', null, withdrawNear: true);
        $this->at(11, 10);
        $this->consignmentVisit($this->sales1, 'Apotek Sragen Kota Contoh', 2, 2, 'half', 'mismatch');

        // Returns of what was withdrawn plus damaged goods
        $this->at(11, 15);
        $this->returnGoods($this->sales1, [['MDH01', 3, 'expired'], ['JHS01', 2, 'damaged'], ['SKM01', 1, 'sellable']], 'Ditarik dari rak karena ED dekat; 2 kotak jahe basah kena hujan');
        $this->at(11, 15, 30);
        $this->returnGoods($this->sales2, [['MDH02', 1, 'damaged'], ['TMS01', 2, 'sellable']], 'Botol retak di jalan; temulawak kelebihan bawa');

        // Visit at an outlet of the other sales: "Perlu dicek", checked by the office
        $this->at(8, 10);
        $checked = $this->consignmentVisit($this->sales2, 'Toko Obat Sumber Rejeki Contoh', 2, 0, null, null);
        $this->at(8, 14);
        app(MarkReviewed::class)->handle($checked, $this->office, 'Sales Dua menggantikan Sales Satu yang sakit');
        // … and one nobody checked yet
        $this->at(5, 10);
        $this->consignmentVisit($this->sales1, 'Toko Herbal Ampel Contoh', 2, 0, null, null);
    }

    /** D-10 … D-1: discounts, proposals, outlets, targets. */
    private function officeWork(): void
    {
        $types = OutletType::query()->pluck('id', 'name');
        $discount = app(SaveDiscount::class);
        $decide = app(DecideDiscount::class);
        $from = $this->realNow->copy()->startOfMonth()->toDateString();

        $this->at(10, 9);
        $refused = $discount->handle(['outlet_type_id' => $types['Toko obat'], 'discount_percent' => 15, 'valid_from' => $from], $this->office);
        $approved = $discount->handle(['outlet_type_id' => $types['Depot jamu'], 'discount_percent' => 12, 'valid_from' => $from], $this->office);
        $ended = $discount->handle(['outlet_type_id' => $types['Koperasi'], 'discount_percent' => 10, 'valid_from' => $from], $this->office);
        $this->at(10, 13);
        $decide->handle($refused, false, 'Toko obat tetap ikut harga umum bulan ini', $this->manager);
        $decide->handle($approved, true, null, $this->manager);
        $decide->handle($ended, true, null, $this->manager);
        $this->at(6, 9);
        app(DeactivateDiscount::class)->handle($ended->refresh());

        // Outlet proposals from the field
        $propose = app(ProposeOutlet::class);
        $decideProposal = app(DecideOutletProposal::class);
        $region = fn (string $name) => Region::query()->where('name', $name)->value('id');
        $this->at(9, 11);
        $new = $propose->handle([
            'name' => 'Toko Jamu Sido Mulyo Contoh', 'outlet_type_id' => $types['Toko herbal'], 'region_id' => $region('Kota Surakarta'),
            'district' => 'Banjarsari', 'address' => 'Jl. Contoh Pasar No. 3', 'sale_mode' => 'consignment',
            'latitude' => -7.5521, 'longitude' => 110.8203, 'location_source' => 'gps', 'location_accuracy_m' => 9,
        ], 'Pemilik minta dititipi madu dan jahe', $this->sales1);
        $this->at(9, 14);
        $decideProposal->approve($new, $this->office);

        $this->at(7, 11);
        $twin = $propose->handle([
            'name' => 'Apotek Sehat Sentosa Contoh', 'outlet_type_id' => $types['Apotek'], 'region_id' => $region('Kota Surakarta'),
            'district' => 'Banjarsari', 'sale_mode' => 'consignment',
        ], null, $this->sales2);
        $this->at(7, 15);
        $decideProposal->reject($twin, 'Sudah ada sebagai AP Sehat Sentosa Contoh. Kunjungi outlet yang sudah ada.', $this->office);

        $this->at(1, 16);
        $propose->handle([
            'name' => 'Warung Herbal Pasar Gede Contoh', 'outlet_type_id' => $types['Toko herbal'], 'region_id' => $region('Kota Surakarta'),
            'district' => 'Jebres', 'address' => 'Kios Pasar Gede Contoh No. 12', 'sale_mode' => 'cash',
            'latitude' => -7.5686, 'longitude' => 110.8302, 'location_source' => 'gps', 'location_accuracy_m' => 15,
        ], 'Ramai pembeli jamu pagi hari', $this->sales2);

        // An outlet that stopped buying (inactive) and a duplicate entered by mistake (trash)
        $this->at(6, 10);
        $save = app(SaveOutlet::class);
        $closed = $save->handle([
            'name' => 'Toko Sehat Abadi Contoh', 'outlet_type_id' => $types['Toko'], 'region_id' => $region('Kab. Sukoharjo'),
            'district' => 'Baki', 'sale_mode' => 'cash', 'latitude' => -7.6139, 'longitude' => 110.7742, 'location_source' => 'map',
        ], $this->office);
        app(AssignOutlet::class)->handle($closed, [$this->sales1->id], null, $this->office);
        $this->at(4, 10);
        $save->handle(['is_active' => false], $this->office, $closed);
        $duplicate = $save->handle([
            'name' => 'Toko Herbal Berkah Contoh Jebres', 'outlet_type_id' => $types['Toko herbal'], 'region_id' => $region('Kota Surakarta'),
            'district' => 'Jebres', 'sale_mode' => 'cash',
        ], $this->office);
        $this->at(4, 10, 5);
        app(DeleteOutlet::class)->handle($duplicate, $this->office);

        // Stok standar for one outlet; targets for last month and this month
        $this->at(3, 9);
        $sumberWaras = $this->outlet('Apotek Sumber Waras Contoh');
        app(SaveStockTargets::class)->handle($sumberWaras, [
            ['product_id' => $this->id('MDH01'), 'target_qty' => 8],
            ['product_id' => $this->id('SKM01'), 'target_qty' => 6],
            ['product_id' => $this->id('JHS01'), 'target_qty' => 6],
        ], $this->office);
        foreach ([$this->realNow->copy()->subMonthNoOverflow()->startOfMonth(), $this->realNow->copy()->startOfMonth()] as $month) {
            app(SaveSalesTargets::class)->handle($month, [
                ['sales_user_id' => $this->sales1->id, 'visit_target' => 40, 'revenue_target' => 6000000],
                ['sales_user_id' => $this->sales2->id, 'visit_target' => 35, 'revenue_target' => 5000000],
            ], $this->office);
        }
    }

    /** D-4 … D-2: corrections applied, refused, waiting; a sale voided; payments voided. */
    private function corrections(): void
    {
        $request = app(RequestCorrection::class);
        $decide = app(DecideCorrection::class);

        // Correction approved: the office fixes a mistyped shelf count
        $this->at(4, 9);
        $visit = $this->latestVisit('Apotek Kartasura Contoh');
        if ($visit) {
            $fixed = $request->handle($visit, CorrectionKind::Correct, null, $this->itemsWithOneMoreSold($visit), 'Salah ketik sisa Madu Hutan saat kunjungan', $this->office);
            $this->at(4, 13);
            $decide->approve($fixed, $this->manager, null);
        }

        // Correction refused
        $this->at(3, 10);
        $visit = $this->latestVisit('Depot Jamu Lestari Contoh');
        if ($visit) {
            $refused = $request->handle($visit, CorrectionKind::Correct, null, $this->itemsWithOneMoreSold($visit), 'Pemilik bilang laku satu lagi', $this->office);
            $this->at(3, 14);
            $decide->reject($refused, $this->manager, 'Cek dulu ke sales, angka di nota sesuai foto form');
        }

        // A direct sale voided (approved) and a visit whose void still waits
        $this->at(3, 11);
        $sale = Transaction::query()->whereHas('outlet', fn ($q) => $q->where('name', 'Koperasi Karyawan Contoh'))->latest('transacted_at')->first();
        if ($sale) {
            // Its cash payment goes first (the app asks for that), by the manager who may approve it
            foreach (Payment::query()->where('transaction_id', $sale->id)->where('status', 'valid')->get() as $payment) {
                app(VoidPayment::class)->handle($payment, 'Pembelian dibatalkan, uang dikembalikan ke koperasi', $this->manager);
            }
            $this->at(3, 11, 10);
            $void = $request->handle($sale, CorrectionKind::Void, null, [], 'Pembelian dibatalkan koperasi, barang dikembalikan', $this->office);
            $this->at(3, 15);
            $decide->approve($void, $this->manager, 'Barang sudah kembali ke tas sales');
        }
        $this->at(2, 10);
        $visit = $this->latestVisit('Toko Wonogiri Makmur Contoh');
        if ($visit) {
            $request->handle($visit, CorrectionKind::Void, null, [], 'Kunjungan tercatat dua kali dari HP sales', $this->office);
        }

        // Payment voided the same day, and an older one whose void waits for approval
        $this->at(2, 11);
        $invoice = $this->openInvoice('Toko Obat Sumber Rejeki Contoh');
        if ($invoice) {
            $wrong = app(RecordInvoicePayment::class)->handle($invoice, ['amount' => 20000, 'method' => 'transfer', 'note' => 'Transfer'], $this->office);
            $this->at(2, 11, 15);
            app(VoidPayment::class)->handle($wrong, 'Salah pilih outlet, transfer dari Apotek Delanggu', $this->office);
        }
        $old = Payment::query()->where('method', 'transfer')->where('status', 'valid')->oldest('paid_at')->first();
        if ($old) {
            $this->at(2, 13);
            app(VoidApprovals::class)->request('payment', $old, 'Transfer ternyata belum masuk rekening', $this->office);
        }
    }

    /**
     * D-1: tomorrow's goods. The admin picks two batches per product on the
     * pick list (confirmed), so each bag holds the same product in two EDs.
     */
    private function restock(): void
    {
        $submit = app(SubmitStockRequest::class);
        $prepare = app(PrepareStockRequest::class);
        foreach ([[$this->sales1, ['JHS01' => 10, 'KHB01' => 8, 'MDK01' => 8, 'TMS01' => 8]], [$this->sales2, ['MDH02' => 10, 'MKT01' => 8, 'MDP01' => 8, 'KHB01' => 6]]] as [$sales, $wanted]) {
            $this->at(1, 15);
            $request = $submit->handle($sales, $this->lines($wanted), 'Stok untuk minggu depan');
            $this->at(1, 16);
            $lines = $request->items->map(function ($item) {
                $batches = StockBalance::query()
                    ->join('inv_batches', 'inv_batches.id', '=', 'inv_stock_balances.batch_id')
                    ->where('inv_stock_balances.location_id', app(StockLocations::class)->warehouse()->id)
                    ->where('inv_batches.product_id', $item->product_id)
                    ->where('inv_stock_balances.qty', '>', 0)
                    ->orderBy('inv_batches.expiry_date')
                    ->limit(2)
                    ->get(['inv_stock_balances.batch_id', 'inv_stock_balances.qty']);
                $left = $item->requested_qty;
                $allocations = [];
                foreach ($batches as $index => $batch) {
                    $take = min((int) $batch->qty, $index === 0 && $batches->count() > 1 ? intdiv($left, 2) : $left);
                    if ($take > 0) {
                        $allocations[] = ['batch_id' => (string) $batch->batch_id, 'qty' => $take];
                        $left -= $take;
                    }
                }

                return ['id' => $item->id, 'issued_qty' => $item->requested_qty - $left, 'allocations' => $allocations];
            })->all();
            $prepare->handle($request, $lines, null, $this->warehouse);
        }
    }

    /** Today: visits with cash still in hand, a collect-only visit, a new request, a receipt void waiting. */
    private function today(): void
    {
        $this->now();
        $this->consignmentVisit($this->sales1, 'Apotek Delanggu Contoh', 2, 2, 'visit', 'mismatch');
        $this->now();
        $this->consignmentVisit($this->sales1, 'Toko Jamu Sido Mulyo Contoh', 0, 0, null, null, newShelf: ['JHS01' => 3, 'TMS01' => 4, 'KHB01' => 2]);
        $this->now();
        // Collect an old bill without buying anything (the outlet owes from day 24)
        $berkah = $this->outlet('Toko Herbal Berkah Contoh');
        $owed = $this->owed($berkah);
        if ($owed > 0) {
            $this->record($this->sales1, $berkah, TransactionType::DirectSale, [], intdiv($owed, 2));
        }
        $this->now();
        $this->consignmentVisit($this->sales2, 'Depot Jamu Lestari Contoh', 2, 2, 'half', null);

        $this->now();
        app(SubmitStockRequest::class)->handle($this->sales2, $this->lines(['MDH01' => 10, 'SKM01' => 8, 'JHS01' => 6]), 'Untuk rute Klaten besok');

        $this->now();
        $receipt = GoodsReceipt::query()->where('note', 'Tambahan Madu Daun Kelor')->first();
        if ($receipt) {
            app(VoidApprovals::class)->request('goods_receipt', $receipt, 'ED di kardus 2028, bukan 2027. Akan dicatat ulang', $this->warehouse);
        }
    }

    // ------------------------------------------------------------- building blocks

    /**
     * One consignment visit: each product on the shelf sells about 1/$rate of
     * it, the sales refills what sold plus $extra from the bag, near-ED goods
     * may be withdrawn, and the shelf may be counted per ED month.
     *
     * @param  'all'|'visit'|'half'|null  $pay
     * @param  'match'|'mismatch'|null  $check
     * @param  array<string, int>  $newShelf  product code => pieces to put on a new shelf
     */
    private function consignmentVisit(
        User $sales,
        string $outletName,
        int $rate,
        int $extra,
        ?string $pay,
        ?string $check,
        bool $withdrawNear = false,
        array $newShelf = [],
    ): ?Transaction {
        $outlet = $this->outlet($outletName);
        $shelf = app(StockLocations::class)->forOutlet($outlet);
        $bag = app(LocationStock::class)->quantities(app(StockLocations::class)->forSales($sales));
        $onShelf = app(LocationStock::class)->quantities($shelf);
        $nearBy = Carbon::now()->addMonths(6)->toDateString();

        $items = [];
        $mismatched = false;
        foreach ($onShelf as $productId => $opening) {
            $sold = $rate > 0 ? max(1, intdiv($opening, $rate)) : 0;
            $remaining = max(0, $opening - $sold);
            $withdrawn = $withdrawNear ? min($remaining, $this->qtyExpiringBy($shelf, $productId, $nearBy)) : 0;
            $refill = min($bag[$productId] ?? 0, $sold + $withdrawn + $extra);
            $bag[$productId] = ($bag[$productId] ?? 0) - $refill;
            $item = ['product_id' => $productId, 'opening_qty' => $opening, 'remaining_qty' => $remaining, 'withdrawn_qty' => $withdrawn, 'refill_qty' => $refill];

            if ($check !== null && $remaining > 0) {
                $months = $this->monthsAt($shelf, $productId, $remaining);
                if ($check === 'mismatch' && ! $mismatched && count($months) >= 2) {
                    // One piece counted in the other month than the ledger says
                    $keys = array_keys($months);
                    if ($months[$keys[0]] > 0) {
                        $months[$keys[0]]--;
                        $months[$keys[1]]++;
                        $mismatched = true;
                    }
                }
                $item['remaining_by_expiry'] = array_map(fn ($m, $q) => ['month' => $m, 'qty' => $q], array_keys($months), $months);
            }
            $items[] = $item;
        }
        foreach ($newShelf as $code => $qty) {
            $items[] = ['product_id' => $this->id($code), 'opening_qty' => 0, 'remaining_qty' => 0, 'refill_qty' => min($qty, $bag[$this->id($code)] ?? 0)];
        }

        $total = $this->total($outlet, array_map(fn ($i) => [$i['product_id'], ($i['opening_qty'] ?? 0) - $i['remaining_qty']], $items));
        $owedBefore = $this->owed($outlet);
        $amount = match ($pay) {
            'all' => $owedBefore + $total,
            'visit' => $total,
            'half' => (int) (floor(($owedBefore + $total) / 2 / 100000) * 100000),
            default => 0,
        };

        $data = [
            'items' => $items,
            'expiry_check' => $check ? ['trigger' => ExpiryCheckTrigger::Manual->value] : null,
        ];

        return $this->record($sales, $outlet, TransactionType::ConsignmentVisit, $data, $amount);
    }

    /**
     * @param  array<string, int>  $sold  product code => pieces
     * @param  'all'|null  $pay
     */
    private function directSale(User $sales, string $outletName, array $sold, ?string $pay): void
    {
        $outlet = $this->outlet($outletName);
        $bag = app(LocationStock::class)->quantities(app(StockLocations::class)->forSales($sales));
        $items = [];
        foreach ($sold as $code => $qty) {
            $qty = min($qty, $bag[$this->id($code)] ?? 0);
            if ($qty > 0) {
                $items[] = ['product_id' => $this->id($code), 'sold_qty' => $qty];
            }
        }
        if ($items === []) {
            return;
        }
        $total = $this->total($outlet, array_map(fn ($i) => [$i['product_id'], $i['sold_qty']], $items));
        $this->record($sales, $outlet, TransactionType::DirectSale, ['items' => $items], $pay === 'all' ? $total + $this->owed($outlet) : 0);
    }

    /**
     * @param  array<string, mixed>  $data  items and an optional expiry_check
     */
    private function record(User $sales, Outlet $outlet, TransactionType $type, array $data, int $amountCents): Transaction
    {
        $input = [
            'client_uuid' => (string) Str::uuid(),
            'type' => $type->value,
            'outlet_id' => $outlet->id,
            'transacted_at' => Carbon::now()->toIso8601String(),
            'items' => $data['items'] ?? [],
        ];
        if (! empty($data['expiry_check'])) {
            $input['expiry_check'] = $data['expiry_check'];
        }
        if ($amountCents > 0) {
            $input['payment'] = ['amount' => Money::fromCents($amountCents), 'method' => 'cash'];
        }
        [$transaction] = app(RecordTransaction::class)->handle($input, $sales);

        return $transaction;
    }

    /** The bag counted per ED month after taking the goods; $shift pieces put in another month. */
    private function bagCheck(User $sales, StockRequest $request, array $codes, int $shift): void
    {
        $bag = app(StockLocations::class)->forSales($sales);
        $record = app(RecordExpiryCheck::class);
        $check = $record->start($bag, ExpiryCheckTrigger::Receipt, $sales, $request);
        foreach ($codes as $code) {
            $months = $this->monthsAt($bag, $this->id($code));
            if ($shift > 0 && count($months) >= 2) {
                $keys = array_keys($months);
                $move = min($shift, $months[$keys[0]]);
                $months[$keys[0]] -= $move;
                $months[$keys[1]] += $move;
                $shift = 0;
            }
            $record->apply($check, $bag, $this->products[$code], $months, $sales, [app(StockLocations::class)->warehouse()]);
        }
    }

    /**
     * Goods from the sales' bag back to the warehouse.
     *
     * @param  list<array{0: string, 1: int, 2: string}>  $lines  [code, pieces, condition]
     */
    private function returnGoods(User $sales, array $lines, string $note): void
    {
        $bag = app(LocationStock::class)->quantities(app(StockLocations::class)->forSales($sales));
        $items = [];
        foreach ($lines as [$code, $qty, $condition]) {
            $qty = min($qty, $bag[$this->id($code)] ?? 0);
            if ($qty > 0) {
                $items[] = ['product_id' => $this->id($code), 'qty' => $qty, 'condition' => $condition];
            }
        }
        if ($items !== []) {
            app(ReceiveReturn::class)->handle(['sales_user_id' => $sales->id, 'note' => $note, 'items' => $items], $this->warehouse);
        }
    }

    /**
     * Pieces at a place per ED month "YYYY-MM", oldest first, up to $limit.
     *
     * @return array<string, int>
     */
    private function monthsAt(StockLocation $location, string $productId, ?int $limit = null): array
    {
        $rows = StockBalance::query()
            ->join('inv_batches', 'inv_batches.id', '=', 'inv_stock_balances.batch_id')
            ->where('inv_stock_balances.location_id', $location->id)
            ->where('inv_batches.product_id', $productId)
            ->where('inv_stock_balances.qty', '>', 0)
            ->orderBy('inv_batches.expiry_date')
            ->get(['inv_batches.expiry_date', 'inv_stock_balances.qty']);

        // The shelf after selling: sold pieces leave the oldest batch first
        $total = (int) $rows->sum('qty');
        $drop = $limit === null ? 0 : max(0, $total - $limit);
        $months = [];
        foreach ($rows as $row) {
            $qty = (int) $row->qty;
            $gone = min($qty, $drop);
            $drop -= $gone;
            $month = Carbon::parse($row->expiry_date)->format('Y-m');
            if ($qty - $gone > 0) {
                $months[$month] = ($months[$month] ?? 0) + $qty - $gone;
            }
        }

        return $months;
    }

    private function qtyExpiringBy(StockLocation $location, string $productId, string $date): int
    {
        return (int) StockBalance::query()
            ->join('inv_batches', 'inv_batches.id', '=', 'inv_stock_balances.batch_id')
            ->where('inv_stock_balances.location_id', $location->id)
            ->where('inv_batches.product_id', $productId)
            ->where('inv_batches.expiry_date', '<=', $date)
            ->sum('inv_stock_balances.qty');
    }

    /**
     * Total of a sale in cents, priced as RecordTransaction will.
     *
     * @param  list<array{0: string, 1: int}>  $lines  [product id, pieces sold]
     */
    private function total(Outlet $outlet, array $lines): int
    {
        $candidates = app(ResolveDiscount::class)->candidatesOn(Carbon::now());
        $total = 0;
        foreach ($lines as [$productId, $sold]) {
            if ($sold > 0) {
                $product = Product::query()->findOrFail($productId);
                $total += $sold * ResolveDiscount::quote($product, $outlet, $candidates)->netPriceCents;
            }
        }

        return $total;
    }

    /** What the outlet still owes, in cents. */
    private function owed(Outlet $outlet): int
    {
        return (int) Invoice::query()->where('outlet_id', $outlet->id)->whereIn('status', InvoiceStatus::open())->get()
            ->sum(fn (Invoice $i) => Money::toCents($i->amount) - Money::toCents($i->paid_amount));
    }

    private function openInvoice(string $outletName): ?Invoice
    {
        return Invoice::query()->where('outlet_id', $this->outlet($outletName)->id)->whereIn('status', InvoiceStatus::open())->oldest('invoice_date')->first();
    }

    private function latestVisit(string $outletName): ?Transaction
    {
        return Transaction::query()->where('outlet_id', $this->outlet($outletName)->id)->where('status', 'active')->latest('transacted_at')->first();
    }

    /**
     * The visit's numbers with one more piece sold of its first product that had any left.
     *
     * @return list<array<string, mixed>>
     */
    private function itemsWithOneMoreSold(Transaction $visit): array
    {
        $bumped = false;

        return $visit->items->map(function ($item) use (&$bumped) {
            $remaining = (int) $item->remaining_qty;
            if (! $bumped && $remaining - (int) $item->withdrawn_qty > 0) {
                $remaining--;
                $bumped = true;
            }

            return [
                'product_id' => $item->product_id,
                'remaining_qty' => $remaining,
                'withdrawn_qty' => (int) $item->withdrawn_qty,
                'refill_qty' => (int) $item->refill_qty,
            ];
        })->values()->all();
    }

    /** @param  array<string, int>  $wanted  code => qty */
    private function lines(array $wanted): array
    {
        return collect($wanted)->map(fn ($qty, $code) => ['product_id' => $this->id($code), 'qty' => $qty])->values()->all();
    }

    /** @param  array<string, int>  $override  code => qty to issue instead */
    private function full(StockRequest $request, array $override = []): array
    {
        $codes = array_flip(array_map(fn (Product $p) => $p->id, $this->products));

        return $request->items->map(fn ($item) => [
            'id' => $item->id,
            'issued_qty' => $override[$codes[$item->product_id] ?? ''] ?? $item->requested_qty,
        ])->all();
    }

    private function warehouseBatch(string $code): string
    {
        return (string) StockBalance::query()
            ->join('inv_batches', 'inv_batches.id', '=', 'inv_stock_balances.batch_id')
            ->where('inv_stock_balances.location_id', app(StockLocations::class)->warehouse()->id)
            ->where('inv_batches.product_id', $this->id($code))
            ->where('inv_stock_balances.qty', '>', 2)
            ->orderByDesc('inv_stock_balances.qty')
            ->value('inv_stock_balances.batch_id');
    }

    private function warehouseQty(string $code): int
    {
        return (int) StockBalance::query()
            ->where('location_id', app(StockLocations::class)->warehouse()->id)
            ->where('batch_id', $this->warehouseBatch($code))
            ->value('qty');
    }

    /** Run with a setting changed, then put it back as it was. */
    private function withSetting(string $key, mixed $value, callable $work): void
    {
        $saved = SettingValue::query()->find($key);
        $before = $saved?->value;
        SettingValue::query()->updateOrCreate(['key' => $key], ['value' => $value]);
        app(SettingStore::class)->flush();
        try {
            $work();
        } finally {
            $row = SettingValue::query()->findOrFail($key);
            $saved ? $row->forceFill(['value' => $before])->save() : $row->delete();
            app(SettingStore::class)->flush();
        }
    }

    /** Set the clock to a past day; today's steps use now(). */
    private function at(int $daysAgo, int $hour, int $minute = 0): void
    {
        Carbon::setTestNow($this->realNow->copy()->subDays($daysAgo)->setTime($hour, $minute));
    }

    /** Today's steps, a few minutes apart, never in the future. */
    private function now(): void
    {
        $this->todayStep++;
        $at = $this->realNow->copy()->subMinutes(90 - $this->todayStep * 10);
        Carbon::setTestNow($at->lessThan($this->realNow->copy()->startOfDay()) ? $this->realNow->copy()->startOfDay()->addMinutes($this->todayStep) : $at);
    }

    private function user(string $username): User
    {
        return User::query()->where('username', $username)->firstOrFail();
    }

    private function outlet(string $name): Outlet
    {
        return Outlet::query()->where('name', $name)->firstOrFail();
    }

    private function id(string $code): string
    {
        return $this->products[$code]->id;
    }
}
