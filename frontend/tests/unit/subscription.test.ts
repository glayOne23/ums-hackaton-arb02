import { describe, expect, it } from 'vitest'
import type { SubscriptionInfo } from '@/features/subscription/api'
import {
  basisPointsToPercent,
  componentText,
  lineDetail,
  metricValue,
  percentToBasisPoints,
} from '@/features/subscription/format'

const metrics = {
  nota: { label: 'Nota', unit: 'nota', help: '' },
  unit_laku: { label: 'Unit laku', unit: 'unit', help: '' },
  omzet: { label: 'Omzet laku', unit: 'rupiah', help: '' },
  sales_aktif: { label: 'Sales aktif', unit: 'akun', help: '' },
  kantor_aktif: { label: 'Pengguna kantor aktif', unit: 'akun', help: '' },
  outlet_aktif: { label: 'Outlet aktif', unit: 'outlet', help: '' },
  gudang: { label: 'Gudang', unit: 'gudang', help: '' },
} satisfies SubscriptionInfo['metrics']
const clean = (s: string | null) => s?.replace(/\s/g, ' ')

describe('subscription wording', () => {
  it('reads percents as basis points and back', () => {
    expect(percentToBasisPoints('0,35')).toBe(35)
    expect(percentToBasisPoints('1.5')).toBe(150)
    expect(percentToBasisPoints('')).toBeNull()
    expect(basisPointsToPercent(35)).toBe('0,35')
  })

  it('shows money metrics as rupiah and others with their unit', () => {
    expect(clean(metricValue(metrics, 'omzet', 164700000))).toBe('Rp 164.700.000')
    expect(metricValue(metrics, 'unit_laku', 3660)).toBe('3.660 unit')
  })

  it('explains how a bill line was counted', () => {
    const perUnit = {
      type: 'per_unit',
      label: 'Kelebihan',
      metric: 'unit_laku',
      measured_qty: 3660,
      included_qty: 2000,
      billed_qty: 1660,
      rate: 125,
      amount: 207500,
    } as const
    expect(clean(lineDetail(perUnit, metrics))).toBe('3.660 unit − 2.000 termasuk = 1.660 × Rp 125')
    const percent = {
      type: 'percent',
      label: 'Bagi hasil',
      metric: 'omzet',
      measured_qty: 164700000,
      included_qty: null,
      billed_qty: null,
      rate: 35,
      amount: 576450,
    } as const
    expect(clean(lineDetail(percent, metrics))).toBe('0,35% × Rp 164.700.000')
    expect(lineDetail({ ...perUnit, type: 'cap' }, metrics)).toBeNull()
  })

  it('describes a component, with a negotiated price when there is one', () => {
    const component = {
      type: 'per_unit',
      label: 'Sales aktif',
      metric: 'sales_aktif',
      amount: 200000,
      rate_bp: 0,
      included_qty: 0,
    } as const
    expect(clean(componentText(component, metrics))).toBe('Sales aktif: Rp 200.000 per akun')
    expect(clean(componentText(component, metrics, { amount: 150000 }))).toBe('Sales aktif: Rp 150.000 per akun')
  })
})
