import { describe, expect, it } from 'vitest'
import { dueAtVisit, dueTotal, newInvoiceDueDate, settleInvoices } from '@/features/sales/invoices'
import type { OpenInvoice, PackageOutlet, PackageSettings } from '@/features/sales/types'

const open = (number: string, owed: number): OpenInvoice => ({
  number,
  invoice_date: '2026-11-01',
  due_date: '2026-11-15',
  owed,
  overdue: true,
})

describe('settleInvoices (tagih tanpa barang laku)', () => {
  it('settles the oldest nota first and drops the paid ones', () => {
    const left = settleInvoices([open('A', 100_000), open('B', 50_000)], 0, 120_000, '2026-11-28T09:00:00Z')
    expect(left).toEqual([{ ...open('B', 30_000) }])
  })

  it('adds this visit as the newest nota, paid after the old ones', () => {
    const left = settleInvoices([open('A', 40_000)], 25_000, 50_000, '2026-11-28T09:00:00Z')
    expect(left).toHaveLength(1)
    expect(left[0]).toMatchObject({ pending: true, owed: 15_000, invoice_date: '2026-11-28' })
  })

  it('keeps everything when nothing is paid, and does not change the input', () => {
    const before = [open('A', 10_000.5)]
    const left = settleInvoices(before, 0, 0, '2026-11-28T09:00:00Z')
    expect(left).toEqual(before)
    expect(left[0]).not.toBe(before[0])
  })
})

const nota = (number: string, owed: number, invoice_date: string, due_date: string): OpenInvoice => ({
  number,
  invoice_date,
  due_date,
  owed,
  overdue: false,
})

describe('jatuh tempo', () => {
  const settings = { credit_term_days: 30, visit_cycle_days: 30 } as PackageSettings
  const outlet = (mode: 'consignment' | 'cash' | 'credit', invoices: OpenInvoice[] = []) =>
    ({ sale_mode: { value: mode, label: '' }, visit_cycle_days: 14, invoices }) as unknown as PackageOutlet

  it('adds only notas due today or earlier', () => {
    const invoices = [
      nota('A', 300_000, '2026-11-01', '2026-11-20'),
      nota('B', 150_000, '2026-11-10', '2026-11-28'),
      nota('C', 50_000, '2026-11-20', '2026-12-20'),
    ]
    expect(dueTotal(invoices, '2026-11-28')).toBe(450_000)
  })

  it('pays what is due first, even when an older nota is not due yet', () => {
    const invoices = [nota('OLD', 100_000, '2026-11-01', '2026-12-30'), nota('DUE', 80_000, '2026-11-10', '2026-11-20')]
    const left = settleInvoices(invoices, 0, 80_000, '2026-11-28T09:00:00')
    expect(left.map((i) => i.number)).toEqual(['OLD'])
  })

  it('gives this visit the due date the server will: tempo, titip jual, beli langsung', () => {
    expect(newInvoiceDueDate(outlet('credit'), settings, '2026-11-28T09:00:00')).toBe('2026-12-28')
    expect(newInvoiceDueDate(outlet('consignment'), settings, '2026-11-28T09:00:00')).toBe('2026-12-12')
    expect(newInvoiceDueDate(outlet('cash'), settings, '2026-11-28T09:00:00')).toBe('2026-11-28')
  })

  it('counts this visit as due at the visit only for beli langsung', () => {
    const old = [nota('A', 450_000, '2026-11-01', '2026-11-20')]
    const at = new Date(2026, 10, 28, 9)
    expect(dueAtVisit(outlet('consignment', old), settings, 50_000, at)).toBe(450_000)
    expect(dueAtVisit(outlet('cash', old), settings, 50_000, at)).toBe(500_000)
  })
})
