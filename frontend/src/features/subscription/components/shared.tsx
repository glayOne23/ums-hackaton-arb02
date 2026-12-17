import { FileSpreadsheet, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { FieldError } from '@/components/common/FieldError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency, formatNumber } from '@/lib/format'
import { type BillLine, downloadUsageBreakdown, type Plan, type SubscriptionInfo } from '../api'
import { lineDetail } from '../format'

export function PlanLimits({ plan }: { plan: Plan }) {
  if (plan.min_charge === null && plan.max_charge === null) return null
  return (
    <p className="text-sm text-muted-foreground">
      {plan.min_charge !== null && `Tagihan bulanan minimal ${formatCurrency(plan.min_charge)}`}
      {plan.min_charge !== null && plan.max_charge !== null && ' · '}
      {plan.max_charge !== null && `Batas atas tagihan bulanan ${formatCurrency(plan.max_charge)}`}
    </p>
  )
}

export function Stat({
  label,
  value,
  hint,
  strong,
}: {
  label: string
  value: string
  hint?: string
  strong?: boolean
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? 'text-2xl font-bold text-leaf-800 tabular-nums' : 'text-xl font-semibold tabular-nums'}>
        {value}
      </dd>
      {hint && <dd className="text-sm text-muted-foreground">{hint}</dd>}
    </div>
  )
}

/** Every nota billed in the month as Excel, so the count can be checked line by line */
export function BreakdownButton({
  month,
  label,
  ariaLabel,
  compact,
}: {
  month: string
  label: string
  ariaLabel?: string
  compact?: boolean
}) {
  const [busy, setBusy] = useState(false)

  return (
    <Button
      variant={compact ? 'ghost' : 'outline'}
      size={compact ? 'sm' : undefined}
      className={compact ? undefined : 'self-start'}
      aria-label={ariaLabel}
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await downloadUsageBreakdown(month)
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Excel gagal dibuat. Coba lagi.')
        } finally {
          setBusy(false)
        }
      }}
    >
      {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileSpreadsheet aria-hidden />}
      {label}
    </Button>
  )
}

/** A whole-number field shown with thousand separators; '' means empty */
export function NumberField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  hint?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        value={value === '' ? '' : formatNumber(Number(value))}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}

/** Bill lines with how each was counted, and the total */
export function BillLines({
  lines,
  total,
  metrics,
  caption,
}: {
  lines: BillLine[]
  total: number
  metrics: SubscriptionInfo['metrics']
  caption: string
}) {
  return (
    <table className="w-full text-left tabular-nums">
      <caption className="sr-only">{caption}</caption>
      <tbody className="divide-y divide-border">
        {lines.map((line, i) => {
          const detail = lineDetail(line, metrics)
          return (
            <tr key={i}>
              <th scope="row" className="py-2 pr-4 font-normal">
                {line.label}
                {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
              </th>
              <td
                className={
                  line.amount < 0
                    ? 'py-2 text-right whitespace-nowrap text-leaf-800'
                    : 'py-2 text-right whitespace-nowrap'
                }
              >
                {line.amount < 0 ? `− ${formatCurrency(-line.amount)}` : formatCurrency(line.amount)}
              </td>
            </tr>
          )
        })}
        <tr>
          <th scope="row" className="py-2 pr-4 font-semibold">
            Total
          </th>
          <td className="py-2 text-right text-xl font-bold whitespace-nowrap text-leaf-800">{formatCurrency(total)}</td>
        </tr>
      </tbody>
    </table>
  )
}
