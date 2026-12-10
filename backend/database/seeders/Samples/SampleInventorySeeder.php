<?php

namespace Database\Seeders\Samples;

use App\Models\User;
use App\Modules\Inventory\Actions\PrepareStockRequest;
use App\Modules\Inventory\Actions\ReceiveGoods;
use App\Modules\Inventory\Actions\SubmitStockRequest;
use App\Modules\Inventory\Models\GoodsReceipt;
use App\Modules\Product\Models\Product;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Sample warehouse data for development and demos: two batches per product
 * (one near expiry for some, to show the warning), one product below its
 * minimum, goods already with both sales, and one open request to prepare.
 * Batch numbers are fictional. Runs after SampleProductSeeder; skipped when
 * goods were already received. Dated about 75 days ago, so the visits and
 * the month of work in SampleScenarioSeeder come after the goods arrived.
 */
class SampleInventorySeeder extends Seeder
{
    public function run(ReceiveGoods $receive, SubmitStockRequest $submit, PrepareStockRequest $prepare): void
    {
        if (GoodsReceipt::query()->exists()) {
            return;
        }

        $warehouse = User::query()->where('username', 'gudang')->firstOrFail();
        $sales1 = User::query()->where('username', 'sales1')->firstOrFail();
        $sales2 = User::query()->where('username', 'sales2')->firstOrFail();
        $products = Product::query()->where('is_active', true)->orderBy('code')->get()->keyBy('code');

        $realNow = Carbon::now();
        Carbon::setTestNow($realNow->copy()->subDays(75)->setTime(8, 0));
        try {
            $this->stock($receive, $submit, $prepare, $products, $warehouse, $sales1, $sales2, $realNow);
        } finally {
            Carbon::setTestNow();
        }

        // One open request for the demo of P2 (today)
        $submit->handle($sales1, [
            ['product_id' => $products['MDP01']->id, 'qty' => 10],
            ['product_id' => $products['KHB01']->id, 'qty' => 6],
        ], 'Untuk rute Sukoharjo besok');
    }

    /**
     * @param  Collection<string, Product>  $products
     */
    private function stock(ReceiveGoods $receive, SubmitStockRequest $submit, PrepareStockRequest $prepare, $products, User $warehouse, User $sales1, User $sales2, Carbon $realNow): void
    {
        $items = [];
        foreach ($products->values() as $i => $product) {
            // Kapsul Zaitun gets no stock at all; Teh Daun Sirsak only a little (below minimum)
            if ($product->code === 'KZT01') {
                continue;
            }
            $tag = $realNow->format('ym');
            $items[] = [
                'product_id' => $product->id,
                'batch_number' => "C{$tag}-{$product->code}-A",
                // Every third product has a batch within the 6-month warning window
                'expiry_date' => $realNow->copy()->addMonths($i % 3 === 0 ? 4 : 14)->endOfMonth()->toDateString(),
                'qty' => $product->code === 'TDS01' ? 6 : 40,
            ];
            if ($product->code !== 'TDS01') {
                $items[] = [
                    'product_id' => $product->id,
                    'batch_number' => "C{$tag}-{$product->code}-B",
                    'expiry_date' => $realNow->copy()->addMonths(26)->endOfMonth()->toDateString(),
                    'qty' => 60,
                ];
            }
        }
        $receive->handle(['note' => 'Stok awal data contoh', 'items' => $items], $warehouse);

        // Goods already out with the sales the next day (issued right away: the warehouse admin may approve)
        Carbon::setTestNow($realNow->copy()->subDays(74)->setTime(8, 30));
        foreach ([[$sales1, ['MDH01' => 12, 'MDH02' => 8, 'SKM01' => 10]], [$sales2, ['MDH01' => 6, 'JHS01' => 12]]] as [$sales, $wanted]) {
            $request = $submit->handle($sales, collect($wanted)->map(fn ($qty, $code) => ['product_id' => $products[$code]->id, 'qty' => $qty])->values()->all(), null);
            $prepare->handle($request, $request->items->map(fn ($item) => ['id' => $item->id, 'issued_qty' => $item->requested_qty])->all(), null, $warehouse);
        }
    }
}
