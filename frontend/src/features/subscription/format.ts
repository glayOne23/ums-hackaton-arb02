import { formatCurrency, formatDiscountPercent, formatNumber } from '@/lib/format'
import type { BillLine, MetricKey, Plan, PlanComponent, SubscriptionInfo } from './api'

/** Wording of usage, bill lines, and plan components on the Langganan screen. */

type Metrics = SubscriptionInfo['metrics']

/** "Rp 164.700.000" for money, "3.660 unit" otherwise */
export function metricValue(metrics: Metrics, key: MetricKey, value: number): string {
  const info = metrics[key]
  return info?.unit === 'rupiah' ? formatCurrency(value) : `${formatNumber(value)} ${info?.unit ?? ''}`.trim()
}

/** 35 → "0,35%" */
export function formatBasisPoints(bp: number): string {
  return formatDiscountPercent(bp / 100)
}

/** How a bill line was counted, e.g. "3.660 unit − 2.000 termasuk = 1.660 × Rp 125" */
export function lineDetail(line: BillLine, metrics: Metrics): string | null {
  if (line.type === 'per_unit' && line.metric && line.measured_qty !== null) {
    const unit = metrics[line.metric]?.unit ?? ''
    const included = line.included_qty ? ` − ${formatNumber(line.included_qty)} termasuk` : ''
    return `${formatNumber(line.measured_qty)} ${unit}${included} = ${formatNumber(line.billed_qty ?? 0)} × ${formatCurrency(line.rate ?? 0)}`
  }
  if (line.type === 'percent' && line.metric && line.measured_qty !== null) {
    return `${formatBasisPoints(line.rate ?? 0)} × ${metricValue(metrics, line.metric, line.measured_qty)}`
  }
  return null
}

/** One component as a sentence, e.g. "Rp 125 per unit laku di atas 2.000" */
export function componentText(
  component: Omit<PlanComponent, 'id'>,
  metrics: Metrics,
  override?: { amount?: number; rate_bp?: number },
): string {
  const amount = override?.amount ?? component.amount
  const rate = override?.rate_bp ?? component.rate_bp
  const metric = component.metric ? metrics[component.metric] : null
  switch (component.type) {
    case 'flat':
      return `${component.label}: ${formatCurrency(amount)}/bulan`
    case 'per_unit':
      return `${component.label}: ${formatCurrency(amount)} per ${metric?.unit ?? 'unit'}${
        component.included_qty ? ` di atas ${formatNumber(component.included_qty)}` : ''
      }`
    case 'percent':
      return `${component.label}: ${formatBasisPoints(rate)} dari ${metric?.label.toLowerCase() ?? 'nilai'}`
    case 'one_time':
      return `${component.label}: ${formatCurrency(amount)} sekali`
    case 'annual':
      return `${component.label}: ${formatCurrency(amount)}/tahun`
  }
}

/** '' → null, otherwise the number */
export function optionalNumber(value: string): number | null {
  return value === '' ? null : Number(value)
}

/** "0,35" → 35 basis points; '' → null */
export function percentToBasisPoints(value: string): number | null {
  const trimmed = value.trim().replace(',', '.')
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null
}

/** 35 → "0,35" */
export function basisPointsToPercent(bp: number): string {
  return String(bp / 100).replace('.', ',')
}

/** Plans in the order of the business-model documents: skema 1, 2, …, then the rest by name */
export function sortPlans(plans: Plan[]): Plan[] {
  const scheme = (plan: Plan) => Number(/skema (\d+)/i.exec(plan.name)?.[1] ?? 99)
  return [...plans].sort((a, b) => scheme(a) - scheme(b) || a.name.localeCompare(b.name, 'id'))
}
