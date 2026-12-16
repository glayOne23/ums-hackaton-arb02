import { cn } from '@/lib/utils'
import { usageLevel, usageText } from '../accounts'
import { type AccountSummary } from '../api'

const LEVEL = {
  ok: 'text-foreground',
  near: 'text-warning-text',
  full: 'text-warning-text',
  over: 'text-danger-text',
} as const

/** "Paket Starter · akun lapangan 3 dari 3 · akun kantor 2 dari 5" for the Pengguna screen */
export function AccountLimitsBar({ summary }: { summary: AccountSummary | undefined }) {
  if (!summary?.plan) return null
  const { field, office } = summary.areas
  const hasLimit = field.limit !== null || office.limit !== null || summary.total.limit !== null
  const hasPrice = field.price > 0 || office.price > 0
  if (!hasLimit && !hasPrice) return null

  return (
    <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-muted-foreground">
      Paket langganan: <strong className="text-foreground">{summary.plan}</strong> · akun aktif:{' '}
      {[field, office].map((area) => (
        <span key={area.label} className={cn('mr-2 whitespace-nowrap', LEVEL[usageLevel(area.used, area.limit)])}>
          {area.label} {usageText(area.used, area.limit)}
        </span>
      ))}
      {summary.total.limit !== null && (
        <span className={cn('whitespace-nowrap', LEVEL[usageLevel(summary.total.used, summary.total.limit)])}>
          total {usageText(summary.total.used, summary.total.limit)}
        </span>
      )}
    </p>
  )
}
