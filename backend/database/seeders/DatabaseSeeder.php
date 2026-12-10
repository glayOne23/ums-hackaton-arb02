<?php

namespace Database\Seeders;

use Database\Seeders\Samples\SampleInventorySeeder;
use Database\Seeders\Samples\SampleOutletSeeder;
use Database\Seeders\Samples\SampleProductSeeder;
use Database\Seeders\Samples\SampleSalesSeeder;
use Database\Seeders\Samples\SampleScenarioSeeder;
use Database\Seeders\Samples\SampleUserSeeder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Required in every environment
        $this->call([RolePermissionSeeder::class, OutletReferenceSeeder::class]);

        // Sample data for development and demos only, never in production
        if (! app()->isProduction()) {
            // Accounts, outlets, products, and starting discounts exist before the sample history starts
            Carbon::setTestNow(Carbon::now()->subDays(80)->setTime(8, 0));
            try {
                $this->call([SampleUserSeeder::class, SampleOutletSeeder::class, SampleProductSeeder::class]);
            } finally {
                Carbon::setTestNow();
            }
            $this->call([
                SampleInventorySeeder::class,
                SampleSalesSeeder::class,
                // A month of work in every state, for demos (runs once)
                SampleScenarioSeeder::class,
            ]);
        }
    }
}
