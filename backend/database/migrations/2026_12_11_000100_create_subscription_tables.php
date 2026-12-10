<?php

use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Roles;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\PermissionRegistrar;

/**
 * Subscription of the app to the partner: a monthly base fee plus usage, by
 * nota or by units sold. Tariffs apply from a month on; each month's usage is
 * locked once the month is over, so later corrections never change a bill.
 */
return new class extends Migration
{
    public function up(): void
    {
        // The developer team: not a role or a permission, so the partner's
        // Roles & Permissions screen can neither grant nor remove it
        Schema::table('auth_users', function (Blueprint $table) {
            $table->boolean('is_developer')->default(false)->after('is_active');
        });

        Schema::create('sub_tariffs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            // "2027-05": applies from this month until the next tariff
            $table->char('effective_month', 7)->unique();
            // nota | unit
            $table->string('basis', 10);
            // Whole rupiah
            $table->unsignedBigInteger('base_fee');
            $table->unsignedInteger('included_qty');
            $table->unsignedInteger('overage_price');
            $table->string('note', 200)->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('auth_users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('sub_usage_months', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->char('month', 7)->unique();
            // Both measures are kept, whichever the tariff bills by
            $table->unsignedInteger('nota_count');
            $table->unsignedInteger('unit_count');
            // The tariff as it was for this month
            $table->string('basis', 10)->nullable();
            $table->unsignedBigInteger('base_fee')->default(0);
            $table->unsignedInteger('included_qty')->default(0);
            $table->unsignedInteger('overage_price')->default(0);
            $table->unsignedInteger('billed_qty')->default(0);
            $table->unsignedInteger('overage_qty')->default(0);
            $table->unsignedBigInteger('amount')->default(0);
            $table->timestamp('closed_at');
            $table->foreignId('closed_by')->nullable()->constrained('auth_users')->nullOnDelete();
            $table->timestamps();
        });

        // A server set up earlier already has its roles: the manager sees the usage
        $permission = Permission::findOrCreate('subscription.view', 'web');
        Role::query()->where('name', Roles::MANAGER)->first()?->givePermissionTo($permission);
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }

    public function down(): void
    {
        Schema::dropIfExists('sub_usage_months');
        Schema::dropIfExists('sub_tariffs');
        Schema::table('auth_users', function (Blueprint $table) {
            $table->dropColumn('is_developer');
        });
        Permission::query()->where('name', 'subscription.view')->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
};
