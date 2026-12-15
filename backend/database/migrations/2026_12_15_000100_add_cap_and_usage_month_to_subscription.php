<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Subscription, step 0 of doc 13:
 * - max_charge: a ceiling on the monthly bill (null = none);
 * - sls_transactions.usage_month: the month a nota is billed in. A nota sent
 *   from the phone after its month was locked is billed in the first open
 *   month, so it is billed exactly once; a correction keeps its original's
 *   month, so it is never billed twice.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sub_tariffs', function (Blueprint $table) {
            $table->unsignedBigInteger('max_charge')->nullable()->after('overage_price');
        });
        Schema::table('sub_usage_months', function (Blueprint $table) {
            $table->unsignedBigInteger('max_charge')->nullable()->after('overage_price');
        });

        Schema::table('sls_transactions', function (Blueprint $table) {
            $table->char('usage_month', 7)->nullable()->after('transacted_at');
            $table->index(['usage_month', 'status']);
        });

        // Notas from before: billed in the month they happened (as counted until now)
        DB::table('sls_transactions')->whereNull('usage_month')->select(['id', 'transacted_at'])->orderBy('id')
            ->chunk(500, function ($rows) {
                foreach ($rows as $row) {
                    DB::table('sls_transactions')->where('id', $row->id)
                        ->update(['usage_month' => substr((string) $row->transacted_at, 0, 7)]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('sls_transactions', function (Blueprint $table) {
            $table->dropIndex(['usage_month', 'status']);
            $table->dropColumn('usage_month');
        });
        Schema::table('sub_usage_months', function (Blueprint $table) {
            $table->dropColumn('max_charge');
        });
        Schema::table('sub_tariffs', function (Blueprint $table) {
            $table->dropColumn('max_charge');
        });
    }
};
