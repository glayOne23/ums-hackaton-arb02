import { sumMoney } from './calc'
import type { OpenInvoice, PackageOutlet, PackageSettings } from './types'

/** A day as "YYYY-MM-DD" on the phone's own calendar (the server works in the same time zone). */
export function localDay(at: Date | string = new Date()): string {
  const day = typeof at === 'string' ? new Date(at) : at
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + days))
}

/**
 * Due date of the nota a visit makes, as the server sets it
 * (RecordTransaction::dueDate): tempo after the credit term, titip jual by
 * the next visit, beli langsung the same day.
 */
export function newInvoiceDueDate(outlet: PackageOutlet, settings: PackageSettings, at: string): string {
  const day = localDay(at)
  switch (outlet.sale_mode?.value) {
    case 'credit':
      return addDays(day, settings.credit_term_days)
    case 'consignment':
      return addDays(day, outlet.visit_cycle_days || settings.visit_cycle_days)
    default:
      return day
  }
}

/** Already due: the due date is today or earlier. */
export function isInvoiceDue(invoice: Pick<OpenInvoice, 'due_date'>, today: string = localDay()): boolean {
  return invoice.due_date.slice(0, 10) <= today
}

/** What is owed on notas that are already due (today or earlier). */
export function dueTotal(invoices: Pick<OpenInvoice, 'due_date' | 'owed'>[], today: string = localDay()): number {
  return sumMoney(invoices.filter((invoice) => isInvoiceDue(invoice, today)).map((invoice) => invoice.owed))
}

/**
 * The open notas after one visit saved on the phone, as the server will book
 * it: this visit's bill becomes the newest nota, then the money paid settles
 * the nota falling due first, then the oldest (ApplyOutletPayment). Settled
 * notas drop out.
 */
export function settleInvoices(
  invoices: OpenInvoice[],
  total: number,
  paid: number,
  at: string,
  newDueDate: string = localDay(at),
): OpenInvoice[] {
  const all: OpenInvoice[] = invoices.map((invoice) => ({ ...invoice }))
  if (total > 0) {
    all.push({
      number: 'Nota baru (belum terkirim)',
      invoice_date: localDay(at),
      due_date: newDueDate,
      owed: total,
      overdue: false,
      pending: true,
    })
  }
  // Due first, then oldest; on a tie the earlier entry (the new nota is last)
  const order = all
    .map((invoice, index) => ({ invoice, index }))
    .sort(
      (a, b) =>
        a.invoice.due_date.slice(0, 10).localeCompare(b.invoice.due_date.slice(0, 10)) ||
        a.invoice.invoice_date.slice(0, 10).localeCompare(b.invoice.invoice_date.slice(0, 10)) ||
        a.index - b.index,
    )
    .map(({ invoice }) => invoice)

  let left = paid
  for (const invoice of order) {
    if (left <= 0) break
    const take = Math.min(left, invoice.owed)
    invoice.owed = sumMoney([invoice.owed, -take])
    left = sumMoney([left, -take])
  }

  return order.filter((invoice) => invoice.owed > 0)
}

/**
 * What the outlet must pay today at least: old notas already due, plus this
 * visit's bill when it falls due today (beli langsung). Shown as "Bayar yang
 * jatuh tempo" next to "Dibayar semua".
 */
export function dueAtVisit(
  outlet: PackageOutlet,
  settings: PackageSettings,
  total: number,
  at: Date = new Date(),
): number {
  const today = localDay(at)
  const thisVisit = total > 0 && newInvoiceDueDate(outlet, settings, at.toISOString()) <= today ? total : 0
  return sumMoney([dueTotal(outlet.invoices ?? [], today), thisVisit])
}
