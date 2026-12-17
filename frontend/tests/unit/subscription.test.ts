import { describe, expect, it } from 'vitest'
import { accountVerdict, usageLevel, usageText } from '@/features/subscription/accounts'
import type { AccountSummary, SubscriptionInfo } from '@/features/subscription/api'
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

describe('account limits on the Pengguna screen', () => {
  const summary = (fieldUsed: number, fieldLimit: number | null, price = 0, included = 0): AccountSummary => ({
    plan: 'Paket Uji',
    trial: false,
    areas: {
      field: { label: 'akun lapangan (sales)', used: fieldUsed, limit: fieldLimit, price, included },
      office: { label: 'akun kantor', used: 2, limit: 5, price: 0, included: 0 },
    },
    total: { used: fieldUsed + 2, limit: null },
  })

  it('blocks one more account when the area is full, but never a change that adds none', () => {
    expect(accountVerdict(summary(3, 3), null, 'field').kind).toBe('blocked')
    expect(accountVerdict(summary(3, 3), 'field', 'field').kind).toBe('none')
    expect(accountVerdict(summary(3, 3), 'field', null).kind).toBe('none')
    expect(accountVerdict(summary(2, 3), null, 'field').kind).toBe('none')
  })

  it('tells the cost on a per-account plan once the included accounts are used', () => {
    const verdict = accountVerdict(summary(2, null, 200000), null, 'field')
    expect(verdict.kind).toBe('cost')
    expect(verdict.kind === 'cost' && verdict.message.replace(/\s/g, ' ')).toContain('Rp 200.000 per bulan')
    expect(accountVerdict(summary(1, null, 200000, 3), null, 'field').kind).toBe('none')
  })

  it('says nothing without a contract', () => {
    expect(accountVerdict({ ...summary(9, 3), plan: null }, null, 'field').kind).toBe('none')
  })

  it('warns from 80% of a limit, and marks only going past it as over', () => {
    expect(usageLevel(3, 5)).toBe('ok')
    expect(usageLevel(4, 5)).toBe('near')
    expect(usageLevel(5, 5)).toBe('full')
    expect(usageLevel(6, 5)).toBe('over')
    expect(usageLevel(9, null)).toBe('ok')
    expect(usageText(3, 5)).toBe('3 dari 5')
  })
})
