import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { downloadFile } from '@/features/import/api'
import { api } from '@/lib/api/client'

/** What a plan can bill by (server: App\Modules\Subscription\Metrics) */
export type MetricKey = 'nota' | 'unit_laku' | 'omzet' | 'sales_aktif' | 'kantor_aktif' | 'outlet_aktif' | 'gudang'

export interface MetricInfo {
  label: string
  /** "rupiah" for money; otherwise the word shown after the number */
  unit: string
  help: string
}

export type ComponentType = 'flat' | 'per_unit' | 'percent' | 'one_time' | 'annual'

export interface PlanComponent {
  id: string
  type: ComponentType
  label: string
  metric: MetricKey | null
  /** Rupiah; per unit for per_unit */
  amount: number
  /** percent: basis points (35 = 0,35%) */
  rate_bp: number
  included_qty: number
}

export interface Plan {
  id: string
  code: string
  version: number
  name: string
  description: string | null
  /** Paying a year at once: the monthly flat fee × this many months */
  annual_months_charged: number
  min_charge: number | null
  max_charge: number | null
  entitlements: Record<string, unknown> | null
  is_public: boolean
  components: PlanComponent[]
}

export type Cycle = 'monthly' | 'annual'

export interface Contract {
  id: string
  plan: Plan
  starts_month: string
  ends_month: string | null
  trial_until_month: string | null
  billing_cycle: Cycle
  min_term_months: number
  /** Negotiated prices by component id */
  overrides: Record<string, { amount?: number; rate_bp?: number }>
  note: string | null
  updated_by: string | null
  updated_at: string | null
}

/** flat … annual as in the plan; minimum, cap, and credit adjust the total */
export type LineType = ComponentType | 'minimum' | 'cap' | 'credit'

export interface BillLine {
  type: LineType
  label: string
  metric: MetricKey | null
  measured_qty: number | null
  included_qty: number | null
  billed_qty: number | null
  /** per_unit: rupiah per unit; percent: basis points */
  rate: number | null
  /** Rupiah; negative for a cap or a credit */
  amount: number
}

export interface MonthUsage {
  month: string
  /** Locked on the 1st of the next month: its bill never changes after */
  closed: boolean
  closed_at: string | null
  metrics: Partial<Record<MetricKey, number>>
  nota_count: number
  unit_count: number
  plan: { id: string | null; code: string | null; version: number | null; name: string } | null
  contract_id: string | null
  /** A free trial month: billed, then credited back */
  trial: boolean
  lines: BillLine[]
  amount: number
}

export interface PlanComparison {
  plan: Plan
  /** This month's bill on the plan, paid monthly, after its first month */
  monthly: number
  /** Yearly fees spread per month */
  yearly_per_month: number
  /** Paid once at the start */
  one_time: number
}

export type AccountArea = 'field' | 'office'

export interface AccountAreaLimit {
  label: string
  /** Active accounts now (the developer team never counts) */
  used: number
  /** The plan's limit; null = none */
  limit: number | null
  /** Rupiah per account a month on a per-account plan; 0 otherwise */
  price: number
  /** Accounts included before the price applies */
  included: number
}

/** Active accounts against the plan of the contract in force */
export interface AccountSummary {
  plan: string | null
  trial: boolean
  areas: Record<AccountArea, AccountAreaLimit>
  total: { used: number; limit: number | null }
}

export interface SubscriptionInfo {
  current: MonthUsage
  /** This month first, then up to 11 before it (months before the app was in use left out) */
  months: MonthUsage[]
  contract: Contract | null
  contracts: Contract[]
  comparison: PlanComparison[]
  /** Developer team only: the latest version of every plan */
  plans: Plan[]
  accounts: AccountSummary
  metrics: Record<MetricKey, MetricInfo>
  component_types: Record<ComponentType, string>
  cycles: Record<Cycle, string>
  /** The developer team: may set plans and contracts */
  can_manage: boolean
}

export interface PlanInput {
  code: string
  name: string
  description: string
  annual_months_charged: number
  min_charge: number | null
  max_charge: number | null
  is_public: boolean
  entitlements: Record<string, unknown> | null
  components: Array<Omit<PlanComponent, 'id'>>
}

export interface ContractInput {
  plan_id: string
  starts_month: string
  ends_month: string | null
  trial_until_month: string | null
  billing_cycle: Cycle
  min_term_months: number
  overrides: Record<string, { amount?: number; rate_bp?: number }>
  note: string
}

const KEY = ['subscription'] as const

export function useSubscription() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<{ data: SubscriptionInfo }>('/subscription', { signal }).then((r) => r.data),
  })
}

export function useSavePlan() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: PlanInput) =>
      api<{ data: Plan }>('/subscription/plans', { method: 'POST', body: input }).then((r) => r.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
}

export function useSaveContract() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ContractInput) =>
      api<{ data: Contract }>('/subscription/contracts', { method: 'POST', body: input }).then((r) => r.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
}

/**
 * Limits and cost of accounts, for the Pengguna screen. Kept under the access
 * keys so it is fetched again whenever a user is saved.
 */
export function useAccountLimits(enabled = true) {
  return useQuery({
    queryKey: ['access', 'account-limits'] as const,
    queryFn: ({ signal }) => api<{ data: AccountSummary }>('/subscription/accounts', { signal }).then((r) => r.data),
    enabled,
  })
}

/** Every nota billed in the month as Excel, for the partner to check the count. */
export function downloadUsageBreakdown(month: string): Promise<void> {
  return downloadFile(`/subscription/months/${month}/breakdown`, `SIGAP Rincian pemakaian ${month}.xlsx`)
}
