/**
 * Visit arithmetic on the phone (SDD §4.1), the same rules the server applies.
 * Shown live so the sales never counts by hand (UX-05); the server recounts
 * everything when the visit arrives. Pure functions, unit tested.
 */
import { cutoffMonth, nearQty, suggestRefillMonth, total, type ExpiryMonth } from '@/lib/expiry'
import type { PackageOutlet, PackageSettings, WorkPackage } from './types'

export interface VisitLine {
  productId: string
  name: string
  unit: string
  /** On the shelf at the last visit ("titipan") */
  opening: number
  nearExpiryQty: number
  nearestExpiry: string | null
  /** Price after discount */
  price: number
  discountPercent: number
  /** What the sales carries of this product */
  carried: number
  /** Optional stok standar of this outlet (OT-07): refill up to it instead of back to the consignment */
  target?: number | null
  /** Doc 11: the shelf per expiry month as the ledger has it */
  shelfExpiry?: ExpiryMonth[]
  /** Doc 11: what the sales carries per expiry month */
  carriedExpiry?: ExpiryMonth[]
  /** Doc 11: this visit asks the sales to count this product per ED */
  checkExpiry?: boolean
  /** Doc 11: expiry months up to this one ("YYYY-MM") are near */
  cutoffMonth?: string
}

/** What the sales changed on one line; anything left out follows the suggestion. */
export interface LineInput {
  remaining?: number
  withdrawn?: number
  refill?: number
  /** Doc 11: the shelf counted per expiry month; its total is the remaining */
  byExpiry?: Record<string, number>
  /** Doc 11: the expiry month the refill is taken from */
  refillMonth?: string
}

export interface LineResult {
  remaining: number
  sold: number
  withdrawn: number
  refill: number
  closing: number
  total: number
  /** "Sisa" typed above "titipan" (UX-06): blocks saving until fixed */
  remainingTooHigh: boolean
  /** More refill than refillAvailable */
  refillTooHigh: boolean
  /** What may go on the shelf: the bag, plus withdrawn goods that are not near expiry (BR-03 goods never go back) */
  refillAvailable: number
  /** Of refillAvailable, the withdrawn goods that are not near expiry */
  withdrawnReusable: number
  /** Refill suggested by the rules (KS-05) */
  suggestedRefill: number
  suggestedWithdrawal: number
  /** Doc 11: the expiry month the refill comes from (chosen, or the suggestion) */
  refillMonth: string | null
}

/** Products on the shelf, and the others the sales carries (to start consigning them). */
export function visitLines(outlet: PackageOutlet, pkg: WorkPackage): { shelf: VisitLine[]; others: VisitLine[] } {
  const names = new Map(pkg.products.map((p) => [p.id, p]))
  const carried = new Map(pkg.carried.map((c) => [c.product_id, c.qty]))
  const carriedExpiry = new Map(pkg.carried.map((c) => [c.product_id, c.expiry ?? []]))
  const shelfExpiry = new Map(outlet.stock.map((s) => [s.product_id, s.expiry ?? []]))
  const check = outlet.expiry_check
  const cutoff = cutoffMonth(pkg.today.date, pkg.settings.expiry_withdrawal_months)
  const line = (
    productId: string,
    opening: number,
    nearExpiryQty: number,
    nearestExpiry: string | null,
  ): VisitLine => ({
    productId,
    name: names.get(productId)?.name ?? 'Produk',
    unit: names.get(productId)?.unit ?? 'pcs',
    opening,
    nearExpiryQty,
    nearestExpiry,
    price: outlet.prices[productId]?.price ?? 0,
    discountPercent: outlet.prices[productId]?.discount_percent ?? 0,
    carried: carried.get(productId) ?? 0,
    target: outlet.stock_targets?.[productId] ?? null,
    shelfExpiry: shelfExpiry.get(productId) ?? [],
    carriedExpiry: carriedExpiry.get(productId) ?? [],
    checkExpiry: opening > 0 && !!check && (check.product_ids === null || check.product_ids.includes(productId)),
    cutoffMonth: cutoff,
  })

  const shelf = outlet.stock
    .map((s) => line(s.product_id, s.qty, s.near_expiry_qty, s.nearest_expiry))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const onShelf = new Set(shelf.map((l) => l.productId))
  const others = pkg.carried
    .filter((c) => c.qty > 0 && !onShelf.has(c.product_id))
    .map((c) => line(c.product_id, 0, 0, null))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))

  return { shelf, others }
}

/**
 * sold = opening − remaining (BR-01); withdrawal suggested for near-expiry
 * goods (BR-03); refill suggested back to the previous consignment, or up
 * to the outlet's stok standar when it has one (OT-07), limited by what the
 * sales carries (KS-05); closing = remaining − withdrawn + refill.
 */
export function computeLine(line: VisitLine, input: LineInput = {}): LineResult {
  // Doc 11: with an ED count, the shelf is the sum of the months counted
  const counted = line.checkExpiry ? input.byExpiry : undefined
  const typed = counted ? total(counted) : (input.remaining ?? line.opening)
  const remaining = Math.min(typed, line.opening)
  const sold = line.opening - remaining
  const near = counted && line.cutoffMonth ? nearQty(counted, line.cutoffMonth) : line.nearExpiryQty
  const suggestedWithdrawal = Math.min(near, remaining)
  const withdrawn = Math.min(input.withdrawn ?? suggestedWithdrawal, remaining)
  // The server withdraws the nearest expiry first, so that much of the withdrawal is near
  const withdrawnReusable = withdrawn - Math.min(withdrawn, near)
  const refillAvailable = line.carried + withdrawnReusable
  const level = line.target ?? line.opening
  const suggestedRefill = Math.min(Math.max(0, level - (remaining - withdrawn)), line.carried)
  const refill = input.refill ?? suggestedRefill

  return {
    remaining,
    sold,
    withdrawn,
    refill,
    closing: remaining - withdrawn + refill,
    total: lineTotal(sold, line.price),
    remainingTooHigh: typed > line.opening,
    refillTooHigh: refill > refillAvailable,
    refillAvailable,
    withdrawnReusable,
    suggestedRefill,
    suggestedWithdrawal,
    refillMonth: input.refillMonth ?? suggestRefillMonth(line.carriedExpiry ?? [], line.cutoffMonth),
  }
}

/** Quantity × price in whole rupiah cents, like the server. */
export function lineTotal(qty: number, price: number): number {
  return (qty * Math.round(price * 100)) / 100
}

export function sumMoney(values: number[]): number {
  return values.reduce((sum, v) => sum + Math.round(v * 100), 0) / 100
}

/**
 * BR-02: suggest collecting now when sold > threshold, counted per unit
 * (total sold) or per product (number of products sold), as set (PG-01).
 */
export function billingSuggestion(soldPerProduct: number[], settings: PackageSettings) {
  const count =
    settings.billing_threshold_unit === 'product'
      ? soldPerProduct.filter((n) => n > 0).length
      : soldPerProduct.reduce((a, b) => a + b, 0)

  return {
    count,
    threshold: settings.billing_threshold,
    unit: settings.billing_threshold_unit === 'product' ? 'produk' : 'pcs',
    collectNow: count > settings.billing_threshold,
  }
}

/** Days since the last visit, null when never visited. */
export function daysSince(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null
  const start = new Date(iso)
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((b - a) / 86_400_000)
}

/** KS-01: due when never visited or the visit cycle has passed. */
export function isDue(outlet: PackageOutlet, now: Date = new Date()): boolean {
  const days = daysSince(outlet.last_visit_at, now)
  return days === null || days >= outlet.visit_cycle_days
}

/**
 * The next visit by the outlet's cycle: the day (local midnight) and how many
 * days from today (negative = late). Never visited = due today; visited today
 * = a full cycle from today, even before the work package catches up.
 */
export function nextVisit(
  outlet: Pick<PackageOutlet, 'last_visit_at' | 'visit_cycle_days'>,
  visitedToday = false,
  now: Date = new Date(),
): { date: Date; inDays: number } {
  const since = visitedToday ? 0 : daysSince(outlet.last_visit_at, now)
  const inDays = since === null ? 0 : outlet.visit_cycle_days - since
  return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + inDays), inDays }
}

/** Where an outlet falls on the visit schedule. */
export type ScheduleGroup = 'late' | 'today' | 'tomorrow' | 'week' | 'later'

export const SCHEDULE_GROUPS: { key: ScheduleGroup; label: string }[] = [
  { key: 'late', label: 'Terlambat' },
  { key: 'today', label: 'Hari ini' },
  { key: 'tomorrow', label: 'Besok' },
  { key: 'week', label: '7 hari ke depan' },
  { key: 'later', label: 'Lebih dari 7 hari lagi' },
]

export function scheduleGroup(inDays: number): ScheduleGroup {
  if (inDays < 0) return 'late'
  if (inDays === 0) return 'today'
  if (inDays === 1) return 'tomorrow'
  return inDays <= 7 ? 'week' : 'later'
}

/** The visit schedule: outlets by group, each group soonest (most late) first. */
export function visitSchedule(outlets: PackageOutlet[], visitedToday: Set<string>, now: Date = new Date()) {
  const rows = outlets
    .map((outlet) => ({ outlet, ...nextVisit(outlet, visitedToday.has(outlet.id), now) }))
    .sort((a, b) => a.inDays - b.inDays || a.outlet.name.localeCompare(b.outlet.name, 'id'))
  return SCHEDULE_GROUPS.map((group) => ({
    ...group,
    rows: rows.filter((row) => scheduleGroup(row.inDays) === group.key),
  })).filter((group) => group.rows.length > 0)
}

/** Why an outlet is on today's task list. */
export type TaskReason = 'visit' | 'bill' | 'expiry'

/**
 * Why the sales should go to this outlet today (empty = no reason):
 * - visit: the visit cycle has passed, or never visited;
 * - bill: a nota is overdue or falls due within due_reminder_days;
 * - expiry: goods on the shelf are near their ED and should be taken back.
 */
export function taskReasons(outlet: PackageOutlet, dueReminderDays = 3, now: Date = new Date()): TaskReason[] {
  const reasons: TaskReason[] = []
  if (isDue(outlet, now)) reasons.push('visit')
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const billSoon = (outlet.invoices ?? []).some((invoice) => {
    const [y, m, d] = invoice.due_date.slice(0, 10).split('-').map(Number)
    return invoice.overdue || (Date.UTC(y, m - 1, d) - today) / 86_400_000 <= dueReminderDays
  })
  if (billSoon) reasons.push('bill')
  if (outlet.stock.some((s) => s.near_expiry_qty > 0)) reasons.push('expiry')
  return reasons
}

/** Today's task list: outlets not visited yet today that have a reason, and how many are done. */
export function todayTasks(pkg: WorkPackage, now: Date = new Date()) {
  const visited = new Set(pkg.today.visited_outlet_ids)
  const reasons = new Map<string, TaskReason[]>()
  for (const outlet of pkg.outlets) {
    if (visited.has(outlet.id)) continue
    const why = taskReasons(outlet, pkg.settings.due_reminder_days ?? 3, now)
    if (why.length > 0) reasons.set(outlet.id, why)
  }
  return { reasons, visited }
}

/** The day "Riwayat" opens on, as "YYYY-MM-DD": yesterday, since today is on "Hari ini". */
export function yesterday(now: Date = new Date()): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}
