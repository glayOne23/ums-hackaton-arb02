<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * OT-08: where the outlet is. Seven decimals is about 1 cm, far finer than a
 * phone GPS. Both coordinates are empty or both are filled (SaveOutletRequest).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crm_outlets', function (Blueprint $table) {
            $table->decimal('latitude', 10, 7)->nullable()->after('address');
            $table->decimal('longitude', 10, 7)->nullable()->after('latitude');
            // map | gps | manual | import: how the point was set
            $table->string('location_source', 10)->nullable()->after('longitude');
            // GPS accuracy in metres, only for location_source = gps
            $table->unsignedInteger('location_accuracy_m')->nullable()->after('location_source');
            $table->timestamp('location_updated_at')->nullable()->after('location_accuracy_m');
        });
    }

    public function down(): void
    {
        Schema::table('crm_outlets', function (Blueprint $table) {
            $table->dropColumn(['latitude', 'longitude', 'location_source', 'location_accuracy_m', 'location_updated_at']);
        });
    }
};
