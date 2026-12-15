<?php

namespace App\Modules\Subscription\Rating;

use App\Modules\Subscription\Models\Contract;
use App\Modules\Subscription\Models\Plan;
use App\Modules\Subscription\Models\PlanComponent;

/**
 * Turns a plan and a month's metrics into bill lines (doc 13 §5.8). No
 * database access: the same code bills a month and compares plans.
 *
 * bill = clamp(monthly part, min_charge, max_charge) + one-time + yearly parts
 *
 * - the monthly part is the flat fees paid monthly, per_unit and percent;
 * - one_time is billed in the first paid month, annual then and every
 *   12 months, and so is the flat fee × annual_months_charged when the
 *   contract pays yearly; none of them is clamped;
 * - a trial month is billed in full, then credited back, so the partner sees
 *   what it will pay.
 *
 * All amounts are whole rupiah.
 *
 * @phpstan-type Line array{type: string, label: string, metric: string|null, measured_qty: int|null, included_qty: int|null, billed_qty: int|null, rate: int|null, amount: int}
 * @phpstan-type Bill array{lines: list<Line>, monthly: int, total: int}
 */
final class RatingEngine
{
    /**
     * The bill of a month under a contract.
     *
     * @param  array<string, int>  $metrics
     * @return Bill
     */
    public function bill(Contract $contract, array $metrics, string $month): array
    {
        $index = $contract->paidMonthIndex($month);

        return $this->rate($contract->plan, $metrics, [
            'overrides' => $contract->overrides ?? [],
            'yearly' => $contract->billing_cycle === 'annual',
            'first' => $index === 0,
            'anniversary' => $index >= 0 && $index % 12 === 0,
            'trial' => $contract->isTrial($month),
        ]);
    }

    /**
     * What a plan would cost a month at these metrics, paid monthly and well
     * after its start: the monthly bill, plus yearly fees spread per month,
     * and what is paid once at the start.
     *
     * @param  array<string, int>  $metrics
     * @return array{monthly: int, yearly_per_month: int, one_time: int}
     */
    public function compare(Plan $plan, array $metrics): array
    {
        $bill = $this->rate($plan, $metrics, ['overrides' => [], 'yearly' => false, 'first' => false, 'anniversary' => false, 'trial' => false]);
        $yearly = $plan->components->where('type', 'annual')->sum('amount');
        $oneTime = $plan->components->where('type', 'one_time')->sum('amount');

        return ['monthly' => $bill['total'], 'yearly_per_month' => intdiv((int) $yearly, 12), 'one_time' => (int) $oneTime];
    }

    /**
     * @param  array<string, int>  $metrics
     * @param  array{overrides: array<string, array{amount?: int, rate_bp?: int}>, yearly: bool, first: bool, anniversary: bool, trial: bool}  $at
     * @return Bill
     */
    public function rate(Plan $plan, array $metrics, array $at): array
    {
        $monthlyLines = [];
        $otherLines = [];

        foreach ($plan->components as $component) {
            $amount = (int) ($at['overrides'][$component->id]['amount'] ?? $component->amount);
            $rate = (int) ($at['overrides'][$component->id]['rate_bp'] ?? $component->rate_bp);

            switch ($component->type) {
                case 'flat':
                    if ($at['yearly'] && ! $at['trial']) {
                        if ($at['anniversary']) {
                            $otherLines[] = self::line($component, $amount * $plan->annual_months_charged, label: "{$component->label} (12 bulan, dibayar {$plan->annual_months_charged} bulan)");
                        }
                    } else {
                        $monthlyLines[] = self::line($component, $amount);
                    }
                    break;

                case 'per_unit':
                    $measured = (int) ($metrics[$component->metric] ?? 0);
                    $billed = max(0, $measured - $component->included_qty);
                    $monthlyLines[] = self::line($component, $billed * $amount, $measured, $component->included_qty, $billed, $amount);
                    break;

                case 'percent':
                    $measured = (int) ($metrics[$component->metric] ?? 0);
                    $monthlyLines[] = self::line($component, (int) round($measured * $rate / 10000), $measured, rate: $rate);
                    break;

                case 'one_time':
                    if ($at['first'] && ! $at['trial']) {
                        $otherLines[] = self::line($component, $amount);
                    }
                    break;

                case 'annual':
                    if ($at['anniversary'] && ! $at['trial']) {
                        $otherLines[] = self::line($component, $amount);
                    }
                    break;
            }
        }

        $monthly = array_sum(array_column($monthlyLines, 'amount'));
        if ($plan->min_charge !== null && $monthlyLines !== [] && $monthly < $plan->min_charge) {
            $monthlyLines[] = self::adjustment('minimum', 'Dinaikkan ke tagihan minimal', $plan->min_charge - $monthly);
            $monthly = $plan->min_charge;
        } elseif ($plan->max_charge !== null && $monthly > $plan->max_charge) {
            $monthlyLines[] = self::adjustment('cap', 'Dibatasi batas atas tagihan', $plan->max_charge - $monthly);
            $monthly = $plan->max_charge;
        }

        $lines = [...$monthlyLines, ...$otherLines];
        $total = $monthly + array_sum(array_column($otherLines, 'amount'));
        if ($at['trial'] && $total > 0) {
            $lines[] = self::adjustment('credit', 'Masa uji coba gratis', -$total);
            $total = 0;
        }

        return ['lines' => $lines, 'monthly' => $monthly, 'total' => $total];
    }

    /** @return Line */
    private static function line(PlanComponent $component, int $amount, ?int $measured = null, ?int $included = null, ?int $billed = null, ?int $rate = null, ?string $label = null): array
    {
        return [
            'type' => $component->type,
            'label' => $label ?? $component->label,
            'metric' => $component->metric,
            'measured_qty' => $measured,
            'included_qty' => $included,
            'billed_qty' => $billed,
            'rate' => $rate,
            'amount' => $amount,
        ];
    }

    /** @return Line */
    private static function adjustment(string $type, string $label, int $amount): array
    {
        return ['type' => $type, 'label' => $label, 'metric' => null, 'measured_qty' => null, 'included_qty' => null, 'billed_qty' => null, 'rate' => null, 'amount' => $amount];
    }
}
