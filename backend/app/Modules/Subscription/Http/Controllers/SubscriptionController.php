<?php

namespace App\Modules\Subscription\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Subscription\Actions\CloseUsageMonth;
use App\Modules\Subscription\Actions\SaveTariff;
use App\Modules\Subscription\Models\Tariff;
use App\Modules\Subscription\Usage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/** Pemakaian langganan: seen by the manager and the developer team; the tariff is the developer team's. */
class SubscriptionController extends Controller
{
    public function show(Request $request, Usage $usage): JsonResponse
    {
        $months = [];
        $cursor = now()->startOfMonth();
        for ($i = 0; $i < 12; $i++) {
            $months[] = $usage->month($cursor->format('Y-m'));
            $cursor = $cursor->subMonth();
        }
        // Months before the app was in use are left out (this month always stays)
        while (count($months) > 1 && ! end($months)['closed'] && end($months)['nota_count'] === 0) {
            array_pop($months);
        }

        return response()->json(['data' => [
            'current' => $months[0],
            'months' => $months,
            'tariff' => $this->present($usage->tariffFor(Usage::currentMonth())),
            'tariffs' => Tariff::query()->with('updater')->orderByDesc('effective_month')->get()
                ->map(fn (Tariff $tariff) => $this->present($tariff)),
            'bases' => Usage::BASES,
            'can_manage' => Gate::allows('subscription.manage'),
        ]]);
    }

    public function saveTariff(Request $request, SaveTariff $save): JsonResponse
    {
        $tariff = $save->handle($request->all(), $this->actor($request));

        return response()->json(['data' => $this->present($tariff)]);
    }

    public function close(Request $request, string $month, CloseUsageMonth $close): JsonResponse
    {
        $row = $close->handle($month, $this->actor($request));

        return response()->json(['data' => ['month' => $row->month, 'amount' => $row->amount]]);
    }

    /** @return array<string, mixed>|null */
    private function present(?Tariff $tariff): ?array
    {
        if ($tariff === null) {
            return null;
        }

        return [
            'id' => $tariff->id,
            'effective_month' => $tariff->effective_month,
            'basis' => $tariff->basis,
            'base_fee' => $tariff->base_fee,
            'included_qty' => $tariff->included_qty,
            'overage_price' => $tariff->overage_price,
            'note' => $tariff->note,
            'updated_by' => $tariff->updater?->name,
            'updated_at' => $tariff->updated_at?->toIso8601String(),
        ];
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
