import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api/client'

/** Basis of the usage fee: notas in force, or units sold on them */
export type Basis = 'nota' | 'unit'

export interface MonthUsage {
  month: string
  nota_count: number
  unit_count: number
  /** Locked on the 1st of the next month: its bill never changes after */
  closed: boolean
  closed_at: string | null
  /** The tariff this month is billed by; null when none was set */
  basis: Basis | null
  base_fee: number
  included_qty: number
  overage_price: number
  billed_qty: number
  overage_qty: number
  amount: number
}

export interface Tariff {
  id: string
  effective_month: string
  basis: Basis
  base_fee: number
  included_qty: number
  overage_price: number
  note: string | null
  updated_by: string | null
  updated_at: string | null
}

export interface SubscriptionInfo {
  current: MonthUsage
  /** This month first, then up to 11 before it (months before the app was in use left out) */
  months: MonthUsage[]
  tariff: Tariff | null
  tariffs: Tariff[]
  bases: Record<Basis, string>
  /** The developer team: may set the tariff */
  can_manage: boolean
}

export interface TariffInput {
  effective_month: string
  basis: Basis
  base_fee: number
  included_qty: number
  overage_price: number
  note: string
}

const KEY = ['subscription'] as const

export function useSubscription() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<{ data: SubscriptionInfo }>('/subscription', { signal }).then((r) => r.data),
  })
}

export function useSaveTariff() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TariffInput) =>
      api<{ data: Tariff }>('/subscription/tariffs', { method: 'POST', body: input }).then((r) => r.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
}
