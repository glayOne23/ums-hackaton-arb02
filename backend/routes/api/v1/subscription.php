<?php

use App\Modules\Subscription\Http\Controllers\SubscriptionController;
use Illuminate\Support\Facades\Route;

/* Langganan: usage and bill per month; plans and contracts (developer team). */
Route::middleware(['auth:sanctum', 'can:subscription.view'])->prefix('subscription')->group(function () {
    Route::get('/', [SubscriptionController::class, 'show']);
    Route::get('months/{month}/breakdown', [SubscriptionController::class, 'breakdown'])->where('month', '\d{4}-\d{2}');
    Route::middleware('can:subscription.manage')->group(function () {
        Route::post('plans', [SubscriptionController::class, 'savePlan']);
        Route::post('plans/preview', [SubscriptionController::class, 'previewPlan']);
        Route::post('contracts', [SubscriptionController::class, 'saveContract']);
        Route::post('contracts/preview', [SubscriptionController::class, 'previewContract']);
        Route::post('months/{month}/close', [SubscriptionController::class, 'close'])->where('month', '\d{4}-\d{2}');
    });
});

/* Account limits and cost of one more account, for the Pengguna screen (whoever manages users). */
Route::middleware(['auth:sanctum', 'can:user.manage'])
    ->get('subscription/accounts', [SubscriptionController::class, 'accounts']);
