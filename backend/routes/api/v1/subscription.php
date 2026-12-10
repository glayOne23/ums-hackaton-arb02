<?php

use App\Modules\Subscription\Http\Controllers\SubscriptionController;
use Illuminate\Support\Facades\Route;

/* Pemakaian langganan: usage by nota and units, and the tariff (developer team). */
Route::middleware(['auth:sanctum', 'can:subscription.view'])->prefix('subscription')->group(function () {
    Route::get('/', [SubscriptionController::class, 'show']);
    Route::post('tariffs', [SubscriptionController::class, 'saveTariff'])->middleware('can:subscription.manage');
    Route::post('months/{month}/close', [SubscriptionController::class, 'close'])->middleware('can:subscription.manage')
        ->where('month', '\d{4}-\d{2}');
});
