<?php

namespace App\Modules\Subscription;

use App\Models\User;
use App\Modules\Inventory\Enums\LocationType;
use App\Modules\Inventory\Models\StockLocation;
use App\Modules\Sales\Enums\TransactionStatus;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Sales\Models\TransactionItem;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Everything the subscription can be billed by, measured every month
 * whatever the plan uses, so a plan can change without losing history and
 * other plans can be compared on real numbers (doc 13 §5.2).
 *
 * Notas count in their usage_month (ADR 0005); notas from an import never.
 * Users of the developer team are never counted.
 */
final class Metrics
{
    /** @var array<string, array{label: string, unit: string, help: string}> */
    public const ALL = [
        'nota' => ['label' => 'Nota', 'unit' => 'nota', 'help' => 'Nota berlaku, termasuk kunjungan tanpa laku'],
        'unit_laku' => ['label' => 'Unit laku', 'unit' => 'unit', 'help' => 'Jumlah barang laku di nota berlaku'],
        'omzet' => ['label' => 'Omzet laku', 'unit' => 'rupiah', 'help' => 'Nilai barang laku setelah diskon, tanpa PPN'],
        'sales_aktif' => ['label' => 'Sales aktif', 'unit' => 'akun', 'help' => 'Akun lapangan yang membuat nota atau membuka aplikasi bulan itu'],
        'kantor_aktif' => ['label' => 'Pengguna kantor aktif', 'unit' => 'akun', 'help' => 'Akun kantor yang membuka aplikasi bulan itu'],
        'outlet_aktif' => ['label' => 'Outlet aktif', 'unit' => 'outlet', 'help' => 'Outlet dengan nota dalam 90 hari sampai akhir bulan'],
        'gudang' => ['label' => 'Gudang', 'unit' => 'gudang', 'help' => 'Lokasi stok bertipe gudang'],
    ];

    /** @return array<string, int> every metric of the month */
    public function measure(string $month): array
    {
        $start = Carbon::createFromFormat('!Y-m', $month);
        $end = $start->copy()->addMonthNoOverflow();
        $notas = $this->notas($month);

        return [
            'nota' => (clone $notas)->count(),
            'unit_laku' => (int) TransactionItem::query()->whereIn('transaction_id', (clone $notas)->select('id'))->sum('sold_qty'),
            'omzet' => (int) round((float) TransactionItem::query()->whereIn('transaction_id', (clone $notas)->select('id'))->sum('line_total')),
            'sales_aktif' => $this->activeUsers('field', $start, $end, (clone $notas)->select('sales_user_id')),
            'kantor_aktif' => $this->activeUsers('office', $start, $end),
            'outlet_aktif' => Transaction::query()
                ->where('status', TransactionStatus::Active)
                ->whereNull('import_batch_id')
                ->where('transacted_at', '>=', $end->copy()->subDays(90))
                ->where('transacted_at', '<', $end)
                ->distinct()
                ->count('outlet_id'),
            'gudang' => StockLocation::query()->where('type', LocationType::Warehouse)->count(),
        ];
    }

    /** @return Builder<Transaction> notas in force billed in the month */
    public function notas(string $month): Builder
    {
        return Transaction::query()
            ->where('usage_month', $month)
            ->whereNull('import_batch_id')
            ->where('status', TransactionStatus::Active);
    }

    /**
     * Accounts of the area ("field" or "office") that opened the app in the
     * month, or (field) recorded a nota billed in it.
     *
     * @param  Builder<Transaction>|null  $notaSales
     */
    private function activeUsers(string $area, Carbon $start, Carbon $end, ?Builder $notaSales = null): int
    {
        $opened = DB::table('sub_active_days')->where('day', '>=', $start->toDateString())->where('day', '<', $end->toDateString())->select('user_id');

        return User::query()
            ->where('is_developer', false)
            ->whereHas('roles', fn ($query) => $query->where('area', $area))
            // An account with a field role is counted as field only
            ->when($area === 'office', fn ($query) => $query->whereDoesntHave('roles', fn ($roles) => $roles->where('area', 'field')))
            ->where(function ($query) use ($opened, $notaSales) {
                $query->whereIn('id', $opened);
                if ($notaSales !== null) {
                    $query->orWhereIn('id', $notaSales);
                }
            })
            ->count();
    }

    /** Remembers that the user opened the app today (once a day is enough). */
    public static function recordActiveDay(int $userId): void
    {
        DB::table('sub_active_days')->insertOrIgnore(['user_id' => $userId, 'day' => now()->toDateString()]);
    }
}
