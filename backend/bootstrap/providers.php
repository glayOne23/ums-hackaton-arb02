<?php

use App\Modules\Sales\SalesServiceProvider;
use App\Modules\Setting\SettingServiceProvider;
use App\Modules\Subscription\SubscriptionServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    SalesServiceProvider::class,
    SettingServiceProvider::class,
    SubscriptionServiceProvider::class,
];
