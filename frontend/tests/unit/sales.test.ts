import { describe, expect, it } from 'vitest'
import {
  billingSuggestion,
  computeLine,
  daysSince,
  isDue,
  nextVisit,
  scheduleGroup,
  visitSchedule,
  sumMoney,
  taskReasons,
  todayTasks,
  yesterday,
  type VisitLine,
} from '@/features/sales/calc'
import type { Receipt } from '@/features/sales/offline/db'
import { applyPending } from '@/features/sales/offline/pending'
import { owedAfter, receiptText } from '@/features/sales/receipt'
import type { PackageOutlet, PackageSettings, WorkPackage } from '@/features/sales/types'

const madu: VisitLine = {
  productId: 'madu',
  name: 'Madu Hitam Pahit 470',
  unit: 'botol',
  opening: 4,
  nearExpiryQty: 0,
  nearestExpiry: null,
  price: 50400,
  discountPercent: 16,
  carried: 24,
}

const settings: PackageSettings = {
  billing_threshold: 2,
  billing_threshold_unit: 'unit',
  expiry_withdrawal_months: 6,
  visit_cycle_days: 30,
  credit_term_days: 30,
  form_photo_required: false,
  data_saver: false,
  company_name: "CV Arba'in Jaya Mandiri",
  company_address: '',
  company_whatsapp: '',
}

describe('computeLine (SDD §4.1)', () => {
  it('starts with remaining = consignment: nothing sold, nothing to refill', () => {
    expect(computeLine(madu)).toMatchObject({ remaining: 4, sold: 0, refill: 0, closing: 4, total: 0 })
  })

  it('SRS §7.4: remaining 1 of 4 → sold 3, refill back to 4', () => {
    expect(computeLine(madu, { remaining: 1 })).toMatchObject({ sold: 3, refill: 3, closing: 4, total: 151200 })
  })

  it('suggests withdrawing near-expiry goods and refilling them', () => {
    const kurma = { ...madu, opening: 2, nearExpiryQty: 2 }
    expect(computeLine(kurma)).toMatchObject({ withdrawn: 2, refill: 2, closing: 2 })
  })

  it('never counts goods pulled near expiry as refill stock (BR-03)', () => {
    // Nothing in the bag, the 2 near-expiry pieces pulled: nothing may go back
    const empty = { ...madu, opening: 2, nearExpiryQty: 2, carried: 0 }
    expect(computeLine(empty)).toMatchObject({ withdrawn: 2, refill: 0, refillAvailable: 0, withdrawnReusable: 0 })
    expect(computeLine(empty, { refill: 2 }).refillTooHigh).toBe(true)
    // Pulling a piece that is not near (here 1 of madu): that one may go back
    expect(computeLine({ ...madu, carried: 0 }, { withdrawn: 1, refill: 1 })).toMatchObject({
      refillAvailable: 1,
      withdrawnReusable: 1,
      refillTooHigh: false,
    })
  })

  it('limits the refill to what the sales carries', () => {
    expect(computeLine({ ...madu, carried: 1 }, { remaining: 0 })).toMatchObject({ sold: 4, refill: 1, closing: 1 })
  })

  it('flags a remaining above the consignment instead of counting it (UX-06)', () => {
    const result = computeLine(madu, { remaining: 6 })
    expect(result.remainingTooHigh).toBe(true)
    expect(result.sold).toBe(0)
  })

  it('refills up to the stok standar when the outlet has one (OT-07)', () => {
    expect(computeLine({ ...madu, target: 6 }, { remaining: 1 })).toMatchObject({ sold: 3, refill: 5, closing: 6 })
    // Already above the standard: nothing to refill
    expect(computeLine({ ...madu, opening: 8, target: 5 })).toMatchObject({ refill: 0, closing: 8 })
    // A new product with a standard, still limited by what the sales carries
    expect(computeLine({ ...madu, opening: 0, target: 30 })).toMatchObject({ refill: 24 })
  })

  it('keeps what the sales typed over the suggestion', () => {
    expect(computeLine(madu, { remaining: 1, refill: 5 })).toMatchObject({ refill: 5, closing: 6 })
    expect(computeLine(madu, { refill: 30 }).refillTooHigh).toBe(true)
  })
})

describe('billingSuggestion (BR-02, PG-01)', () => {
  it('counts per unit by default: collect when sold > 2', () => {
    expect(billingSuggestion([3], settings).collectNow).toBe(true)
    expect(billingSuggestion([1, 1], settings).collectNow).toBe(false)
  })

  it('follows a changed threshold without code changes (SRS §7.6)', () => {
    expect(billingSuggestion([3], { ...settings, billing_threshold: 3 }).collectNow).toBe(false)
  })

  it('can count per product', () => {
    const perProduct = { ...settings, billing_threshold_unit: 'product' as const }
    expect(billingSuggestion([5, 0, 1], perProduct)).toMatchObject({ count: 2, collectNow: false })
  })
})

describe('visit dates (KS-01)', () => {
  const now = new Date(2026, 10, 21, 9)

  it('counts calendar days since the last visit', () => {
    expect(daysSince(new Date(2026, 9, 10, 17).toISOString(), now)).toBe(42)
    expect(daysSince(null, now)).toBeNull()
  })

  it('is due when never visited or past the cycle', () => {
    const outlet = { last_visit_at: null, visit_cycle_days: 30 } as PackageOutlet
    expect(isDue(outlet, now)).toBe(true)
    expect(isDue({ ...outlet, last_visit_at: new Date(2026, 10, 1).toISOString() }, now)).toBe(false)
  })
})

describe('visit schedule', () => {
  const now = new Date(2026, 11, 21, 9)
  const visited = (y: number, m: number, d: number) => new Date(y, m, d, 10).toISOString()

  it('puts the next visit one cycle after the last', () => {
    const next = nextVisit({ last_visit_at: visited(2026, 11, 10), visit_cycle_days: 14 }, false, now)
    expect(next.inDays).toBe(3)
    expect(next.date).toEqual(new Date(2026, 11, 24))
  })

  it('counts late days, never visited as today, and visited today as a full cycle', () => {
    expect(nextVisit({ last_visit_at: visited(2026, 10, 1), visit_cycle_days: 30 }, false, now).inDays).toBe(-20)
    expect(nextVisit({ last_visit_at: null, visit_cycle_days: 30 }, false, now).inDays).toBe(0)
    expect(nextVisit({ last_visit_at: visited(2026, 10, 1), visit_cycle_days: 30 }, true, now).inDays).toBe(30)
  })

  it('groups late, today, tomorrow, the week, and later', () => {
    expect([-1, 0, 1, 2, 7, 8].map(scheduleGroup)).toEqual(['late', 'today', 'tomorrow', 'week', 'week', 'later'])
    const outlet = (id: string, last: string | null, cycle = 7) =>
      ({ id, name: id, last_visit_at: last, visit_cycle_days: cycle }) as PackageOutlet
    const groups = visitSchedule(
      [
        outlet('b', visited(2026, 11, 20)),
        outlet('a', visited(2026, 11, 1)),
        outlet('c', null),
        outlet('d', visited(2026, 11, 14)),
        outlet('e', visited(2026, 11, 21)),
      ],
      new Set(['e']),
      now,
    )
    expect(groups.map((g) => [g.key, g.rows.map((r) => r.outlet.id)])).toEqual([
      ['late', ['a']],
      ['today', ['c', 'd']],
      ['week', ['b', 'e']],
    ])
  })
})

describe("today's tasks", () => {
  const now = new Date(2026, 10, 21, 9)
  const recent = new Date(2026, 10, 15).toISOString()
  const outlet = {
    id: 'a',
    last_visit_at: recent,
    visit_cycle_days: 30,
    invoices: [],
    stock: [],
  } as unknown as PackageOutlet
  const invoice = (due_date: string, overdue = false) => ({
    number: 'TG-1',
    invoice_date: '2026-10-01',
    due_date,
    owed: 1000,
    overdue,
  })

  it('gives no reason for an outlet visited lately with nothing due', () => {
    expect(taskReasons(outlet, 3, now)).toEqual([])
  })

  it('lists the visit cycle, a nota due soon or overdue, and goods near ED', () => {
    expect(taskReasons({ ...outlet, last_visit_at: null }, 3, now)).toEqual(['visit'])
    expect(taskReasons({ ...outlet, invoices: [invoice('2026-11-24')] }, 3, now)).toEqual(['bill'])
    expect(taskReasons({ ...outlet, invoices: [invoice('2026-11-25')] }, 3, now)).toEqual([])
    expect(taskReasons({ ...outlet, invoices: [invoice('2026-11-01', true)] }, 3, now)).toEqual(['bill'])
    const shelf = [{ product_id: 'p', qty: 4, near_expiry_qty: 2, nearest_expiry: '2027-01-31' }]
    expect(taskReasons({ ...outlet, stock: shelf }, 3, now)).toEqual(['expiry'])
  })

  it('leaves out outlets already visited today, and counts them as done', () => {
    const due = { ...outlet, id: 'b', last_visit_at: null }
    const pkg = {
      today: { visited_outlet_ids: ['c'] },
      settings: { due_reminder_days: 3 },
      outlets: [outlet, due, { ...due, id: 'c' }],
    } as unknown as WorkPackage
    const { reasons, visited } = todayTasks(pkg, now)
    expect([...reasons.keys()]).toEqual(['b'])
    expect(visited.size).toBe(1)
  })
})

describe('money', () => {
  it('adds rupiah amounts without float drift', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3)
  })
})

describe('applyPending (NF-01: visits saved offline show at once)', () => {
  const pkg: WorkPackage = {
    generated_at: '2026-11-21T01:00:00+07:00',
    today: { date: '2026-11-21', visited_outlet_ids: [], cash: 0, transfer: 0 },
    settings,
    products: [{ id: 'madu', code: 'MDH01', name: 'Madu', unit: 'botol' }],
    carried: [{ product_id: 'madu', qty: 24, near_expiry_qty: 0, nearest_expiry: '2028-11-30' }],
    outlets: [
      {
        id: 'sari',
        stock: [{ product_id: 'madu', qty: 4, near_expiry_qty: 0, nearest_expiry: '2028-11-30' }],
        unpaid: 86000,
        last_visit_at: null,
      } as unknown as PackageOutlet,
    ],
  }
  const receipt = (status: Receipt['status'], extra: Partial<Receipt> = {}): Receipt => ({
    client_uuid: `u-${status}`,
    user_id: 1,
    input: {
      client_uuid: `u-${status}`,
      type: 'consignment_visit',
      outlet_id: 'sari',
      transacted_at: new Date().toISOString(),
      items: [],
      payment: { amount: 151200, method: 'cash' },
    },
    outlet: { id: 'sari', name: 'Ap Sari Farma', whatsapp_number: null, sale_mode: 'Titip jual' },
    lines: [
      { productId: 'madu', name: 'Madu', sold: 3, withdrawn: 0, refill: 3, closing: 4, price: 50400, total: 151200 },
    ],
    total: 151200,
    previous_unpaid: 86000,
    paid: 151200,
    status,
    error: null,
    transaction: null,
    photo: null,
    photo_status: 'none',
    created_at: new Date().toISOString(),
    sent_at: null,
    ...extra,
  })

  it('applies a queued visit to the outlet, carried goods, and today', () => {
    const next = applyPending(pkg, [receipt('queued')])
    expect(next.carried[0].qty).toBe(21)
    expect(next.outlets[0].stock[0].qty).toBe(4)
    expect(next.outlets[0].unpaid).toBe(86000)
    expect(next.outlets[0].last_visit_at).not.toBeNull()
    expect(next.today.visited_outlet_ids).toEqual(['sari'])
    expect(next.today.cash).toBe(151200)
    // The cached package itself is left alone
    expect(pkg.carried[0].qty).toBe(24)
  })

  it('skips a visit the downloaded package already contains, comparing instants across time zones', () => {
    // 2026-11-20T18:30Z is 01:30 +07:00 on the 21st: after the package → still applied
    expect(applyPending(pkg, [receipt('sent', { sent_at: '2026-11-20T18:30:00Z' })])).not.toBe(pkg)
    // 17:30Z = 00:30 +07:00: before the package → already in it
    expect(applyPending(pkg, [receipt('sent', { sent_at: '2026-11-20T17:30:00Z' })])).toBe(pkg)
    // Stored by the server in the same second the package was made → already in it, not counted twice
    expect(applyPending(pkg, [receipt('sent', { sent_at: '2026-11-21T01:00:00+07:00' })])).toBe(pkg)
  })

  it('puts the company from Settings at the top of the WhatsApp nota (PG-09)', () => {
    const text = receiptText(
      receipt('queued', { company: { name: 'CV Contoh', address: 'Jl. Contoh 1', whatsapp: '0811' } }),
    )
    expect(text.split('\n').slice(0, 3)).toEqual(['*CV Contoh*', 'Jl. Contoh 1', 'WA 0811'])
  })

  it('works out what is still owed after the nota', () => {
    expect(owedAfter(receipt('queued', { paid: 100000 }))).toBe(137200)
  })
})

describe('history day', () => {
  it('opens on yesterday, across a month end', () => {
    expect(yesterday(new Date(2026, 11, 10, 9))).toBe('2026-12-09')
    expect(yesterday(new Date(2027, 0, 1, 0, 30))).toBe('2026-12-31')
  })
})
