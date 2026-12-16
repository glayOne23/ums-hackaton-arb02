<?php

namespace App\Modules\Subscription\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Import\Exports\TableExport;
use App\Modules\Sales\Enums\TransactionStatus;
use App\Modules\Sales\Models\Transaction;
use App\Modules\Subscription\AccountLimits;
use App\Modules\Subscription\Actions\CloseUsageMonth;
use App\Modules\Subscription\Actions\SaveContract;
use App\Modules\Subscription\Actions\SavePlan;
use App\Modules\Subscription\Metrics;
use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Models\PlanComponent;
use App\Modules\Subscription\Rating\RatingEngine;
use App\Modules\Subscription\Usage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Maatwebsite\Excel\Facades\Excel;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Langganan: usage and bill per month, seen by the manager and the developer
 * team; plans and contracts are the developer team's (doc 13, ADR 0006).
 */
class SubscriptionController extends Controller
{
    public function show(Usage $usage, RatingEngine $engine, AccountLimits $limits): JsonResponse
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

        $canManage = Gate::allows('subscription.manage');
        $current = $months[0];
        $plans = Plan::latestVersions(publicOnly: ! $canManage);

        return response()->json(['data' => [
            'current' => $current,
            'months' => $months,
            'contract' => $this->presentContract(Contract::for(Usage::currentMonth())),
            'contracts' => Contract::query()->with(['plan.components', 'creator'])->orderByDesc('starts_month')->get()
                ->map(fn (Contract $contract) => $this->presentContract($contract)),
            // What this month would cost on each plan, from its real numbers, cheapest first
            'comparison' => $plans->where('is_public', true)->map(fn (Plan $plan) => [
                'plan' => $this->presentPlan($plan),
                ...$engine->compare($plan, $current['metrics']),
            ])->sortBy(fn (array $row) => $row['monthly'] + $row['yearly_per_month'])->values(),
            'plans' => $canManage ? $plans->map(fn (Plan $plan) => $this->presentPlan($plan)) : [],
            // Active accounts against the plan's limits (Pengguna screen refuses past them)
            'accounts' => $limits->summary(),
            'metrics' => Metrics::ALL,
            'component_types' => PlanComponent::TYPES,
            'cycles' => Contract::CYCLES,
            'can_manage' => $canManage,
        ]]);
    }

    public function accounts(AccountLimits $limits): JsonResponse
    {
        return response()->json(['data' => $limits->summary()]);
    }

    public function savePlan(Request $request, SavePlan $save): JsonResponse
    {
        return response()->json(['data' => $this->presentPlan($save->handle($request->all(), $this->actor($request)))]);
    }

    public function saveContract(Request $request, SaveContract $save): JsonResponse
    {
        return response()->json(['data' => $this->presentContract($save->handle($request->all(), $this->actor($request)))]);
    }

    public function close(Request $request, string $month, CloseUsageMonth $close): JsonResponse
    {
        $row = $close->handle($month, $this->actor($request));

        return response()->json(['data' => ['month' => $row->month, 'amount' => $row->amount]]);
    }

    /**
     * Every nota billed in the month, one row each, so the partner can check
     * the count (doc 13 §3.1). "Dihitung" is whether it counts now; a locked
     * month keeps the numbers it was locked with.
     */
    public function breakdown(string $month, Usage $usage): BinaryFileResponse
    {
        $rows = $usage->notasOf($month)
            ->with(['outlet:id,name', 'salesUser:id,name', 'items:id,transaction_id,sold_qty'])
            ->orderBy('transacted_at')
            ->get()
            ->map(fn (Transaction $nota) => [
                $nota->number,
                $nota->transacted_at->format('Y-m-d H:i'),
                $nota->type->label(),
                $nota->outlet->name,
                $nota->salesUser->name,
                (int) $nota->items->sum('sold_qty'),
                (float) $nota->total,
                $nota->status->label(),
                $nota->status === TransactionStatus::Active ? 'Ya' : 'Tidak',
            ])
            ->all();

        return Excel::download(
            new TableExport("Pemakaian {$month}", ['Nota', 'Tanggal', 'Jenis', 'Outlet', 'Sales', 'Unit laku', 'Total (Rp)', 'Status', 'Dihitung'], $rows),
            "SIGAP Rincian pemakaian {$month}.xlsx",
        );
    }

    /** @return array<string, mixed> */
    private function presentPlan(Plan $plan): array
    {
        return [
            'id' => $plan->id,
            'code' => $plan->code,
            'version' => $plan->version,
            'name' => $plan->name,
            'description' => $plan->description,
            'annual_months_charged' => $plan->annual_months_charged,
            'min_charge' => $plan->min_charge,
            'max_charge' => $plan->max_charge,
            'entitlements' => $plan->entitlements,
            'is_public' => $plan->is_public,
            'components' => $plan->components->map(fn (PlanComponent $component) => $component->only([
                'id', 'type', 'label', 'metric', 'amount', 'rate_bp', 'included_qty',
            ]))->values(),
        ];
    }

    /** @return array<string, mixed>|null */
    private function presentContract(?Contract $contract): ?array
    {
        if ($contract === null) {
            return null;
        }

        return [
            'id' => $contract->id,
            'plan' => $this->presentPlan($contract->plan),
            'starts_month' => $contract->starts_month,
            'ends_month' => $contract->ends_month,
            'trial_until_month' => $contract->trial_until_month,
            'billing_cycle' => $contract->billing_cycle,
            'min_term_months' => $contract->min_term_months,
            'overrides' => (object) ($contract->overrides ?? []),
            'note' => $contract->note,
            'updated_by' => $contract->creator?->name,
            'updated_at' => $contract->updated_at?->toIso8601String(),
        ];
    }

    private function actor(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
