<?php

namespace App\Modules\Subscription;

use App\Models\User;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\Events\TokenAuthenticated;

class SubscriptionServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // The permission subscription.view is checked first (spatie's Gate::before);
        // without it, only the developer team gets in. subscription.manage is no
        // permission at all, so the partner's role screen can never grant it.
        Gate::define('subscription.view', fn (User $user) => $user->is_developer);
        Gate::define('subscription.manage', fn (User $user) => $user->is_developer);

        // Every request of the PWA carries its token: the day it is used counts
        // as an active day of that account (metrics sales_aktif, kantor_aktif)
        Event::listen(TokenAuthenticated::class, function (TokenAuthenticated $event) {
            $user = $event->token->tokenable;
            if ($user instanceof User && ! $user->is_developer) {
                Metrics::recordActiveDay($user->id);
            }
        });
    }
}
