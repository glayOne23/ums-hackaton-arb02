import { LoaderCircle } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { FieldError } from '@/components/common/FieldError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ApiError } from '@/lib/api/client'
import { formatCurrency, formatNumber } from '@/lib/format'
import { monthLabel, shiftMonth } from '@/lib/month'
import { cn } from '@/lib/utils'
import {
  type ContractInput,
  type Cycle,
  type Plan,
  type SubscriptionInfo,
  useContractPreview,
  useSaveContract,
} from '../api'
import {
  basisPointsToPercent,
  componentText,
  formatBasisPoints,
  optionalNumber,
  percentToBasisPoints,
  sortPlans,
} from '../format'
import { HelpBox, StepHeading } from './guide'
import { BillLines, NumberField, PlanLimits } from './shared'

const CYCLE_HELP: Record<Cycle, string> = {
  monthly: 'Tagihan terbit setiap bulan. Cocok untuk masa awal kerja sama.',
  annual:
    'Biaya tetap 12 bulan dibayar sekali di muka (dengan potongan sesuai paket). Biaya per unit atau persen tetap dihitung bulanan.',
}

/**
 * Developer team only: puts the partner on a plan from a month on, in four
 * steps, with the first bills previewed by the server before saving.
 */
export function ContractForm({ info, onDone }: { info: SubscriptionInfo; onDone: () => void }) {
  const id = useId()
  const save = useSaveContract()
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const current = info.contract
  // The plan of the contract in force may be an older version than the list shows
  const plans = sortPlans(
    current && !info.plans.some((p) => p.id === current.plan.id) ? [current.plan, ...info.plans] : info.plans,
  )
  const [planId, setPlanId] = useState(current?.plan.id ?? '')
  const [month, setMonth] = useState(shiftMonth(info.current.month, current ? 1 : 0))
  const [cycle, setCycle] = useState<Cycle>(current?.billing_cycle ?? 'monthly')
  const [trialMonths, setTrialMonths] = useState('0')
  const [minTerm, setMinTerm] = useState(String(current?.min_term_months ?? 0))
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const plan = plans.find((p) => p.id === planId)

  const input: ContractInput | null = plan
    ? {
        plan_id: plan.id,
        starts_month: month,
        ends_month: null,
        trial_until_month: Number(trialMonths) > 0 ? shiftMonth(month, Number(trialMonths) - 1) : null,
        billing_cycle: cycle,
        min_term_months: Number(minTerm || 0),
        overrides: pricesOf(plan, overrides),
        note: note.trim(),
      }
    : null
  const preview = useContractPreview(input)
  const replaces = info.contracts.find((c) => c.starts_month === month)

  return (
    <form
      className="flex flex-col gap-6 sm:rounded-lg sm:border sm:border-border sm:p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!input) return
        save.mutate(input, {
          onSuccess: (c) => {
            toast.success(`Kontrak mulai ${monthLabel(c.starts_month)} tersimpan`)
            onDone()
          },
        })
      }}
    >
      <section className="flex flex-col gap-3">
        <StepHeading
          step={1}
          title="Pilih paket"
          hint="Paket menentukan komponen harga. Harga untuk mitra ini saja bisa diubah di langkah 3."
        />
        <fieldset>
          <legend className="sr-only">Paket</legend>
          <div className="grid gap-3 lg:grid-cols-2">
            {plans.map((p) => (
              <label
                key={p.id}
                className={cn(
                  'flex cursor-pointer gap-3 rounded-lg border p-3',
                  p.id === planId ? 'border-leaf-700 bg-leaf-50' : 'border-border hover:bg-slate-50',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-plan`}
                  value={p.id}
                  checked={p.id === planId}
                  onChange={() => {
                    setPlanId(p.id)
                    setOverrides({})
                  }}
                  className="mt-1 size-5 shrink-0 accent-leaf-700"
                />
                <span className="flex flex-col gap-1">
                  <span className="font-semibold">
                    {p.name} <span className="text-sm font-normal text-muted-foreground">versi {p.version}</span>
                  </span>
                  {p.description && <span className="text-sm text-muted-foreground">{p.description}</span>}
                  <span className="text-sm">{p.components.map((c) => componentText(c, info.metrics)).join(' · ')}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <FieldError id={`${id}-plan-error`} message={errors.plan_id?.[0]} />
      </section>

      <section className="flex flex-col gap-3">
        <StepHeading step={2} title="Kapan mulai dan cara bayar" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-month`}>Berlaku mulai</Label>
            <NativeSelect id={`${id}-month`} value={month} onChange={(e) => setMonth(e.target.value)}>
              {[0, 1, 2, 3].map((n) => {
                const m = shiftMonth(info.current.month, n)
                return (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                    {n === 0 ? ' (bulan ini)' : ''}
                  </option>
                )
              })}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">
              Berlaku sampai ada kontrak dengan bulan mulai yang lebih baru. Bulan yang sudah dikunci tidak berubah.
            </p>
            <FieldError id={`${id}-month-error`} message={errors.starts_month?.[0]} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-trial`}>Uji coba gratis</Label>
            <NativeSelect id={`${id}-trial`} value={trialMonths} onChange={(e) => setTrialMonths(e.target.value)}>
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? 'Tanpa uji coba' : `${n} bulan (sampai ${monthLabel(shiftMonth(month, n - 1))})`}
                </option>
              ))}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">
              Bulan uji coba dihitung lengkap lalu dibebaskan, jadi mitra tetap melihat perkiraan biayanya.
            </p>
            <FieldError id={`${id}-trial-error`} message={errors.trial_until_month?.[0]} />
          </div>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">Cara bayar</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(info.cycles) as Cycle[]).map((c) => (
              <label
                key={c}
                className={cn(
                  'flex cursor-pointer gap-3 rounded-lg border p-3',
                  cycle === c ? 'border-leaf-700 bg-leaf-50' : 'border-border hover:bg-slate-50',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-cycle`}
                  value={c}
                  checked={cycle === c}
                  onChange={() => setCycle(c)}
                  className="mt-1 size-5 shrink-0 accent-leaf-700"
                />
                <span className="flex flex-col">
                  <span className="font-semibold">{info.cycles[c]}</span>
                  <span className="text-sm text-muted-foreground">
                    {CYCLE_HELP[c]}
                    {c === 'annual' && plan && ` Paket ini: 12 bulan dibayar ${plan.annual_months_charged} bulan.`}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:w-1/2">
          <NumberField
            id={`${id}-term`}
            label="Masa kontrak minimal (bulan)"
            value={minTerm}
            onChange={setMinTerm}
            error={errors.min_term_months?.[0]}
            hint="0 bila boleh berhenti kapan saja. Skema bagi hasil biasanya 12 bulan."
          />
        </div>
      </section>

      {plan && (
        <section className="flex flex-col gap-3">
          <StepHeading
            step={3}
            title="Harga khusus (opsional)"
            hint="Kosongkan untuk memakai harga paket. Diisi hanya bila ada hasil negosiasi dengan mitra ini."
          />
          <PlanLimits plan={plan} />
          <div className="grid gap-4 sm:grid-cols-2">
            {plan.components.map((component) =>
              component.type === 'percent' ? (
                <div key={component.id} className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-o-${component.id}`}>{component.label} (%)</Label>
                  <Input
                    id={`${id}-o-${component.id}`}
                    inputMode="decimal"
                    placeholder={basisPointsToPercent(component.rate_bp)}
                    value={overrides[component.id] ?? ''}
                    onChange={(e) =>
                      setOverrides({ ...overrides, [component.id]: e.target.value.replace(/[^\d,.]/g, '') })
                    }
                  />
                  <p className="text-sm text-muted-foreground">Harga paket: {formatBasisPoints(component.rate_bp)}</p>
                </div>
              ) : (
                <NumberField
                  key={component.id}
                  id={`${id}-o-${component.id}`}
                  label={`${component.label} (Rp)`}
                  value={overrides[component.id] ?? ''}
                  onChange={(value) => setOverrides({ ...overrides, [component.id]: value })}
                  hint={`Harga paket: ${formatCurrency(component.amount)}`}
                />
              ),
            )}
          </div>
          <FieldError id={`${id}-overrides-error`} message={errors.overrides?.[0]} />
        </section>
      )}

      {plan && input && (
        <section className="flex flex-col gap-3">
          <StepHeading step={4} title="Periksa sebelum menyimpan" />
          <HelpBox>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {summaryOf(plan, input, info).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </HelpBox>
          {replaces && (
            <HelpBox tone="warning">
              Sudah ada kontrak mulai {monthLabel(month)} ({replaces.plan.name}). Menyimpan akan menggantinya.
            </HelpBox>
          )}

          <div className="flex flex-col gap-2">
            <h4 className="font-semibold">Pratinjau tagihan</h4>
            {preview.isError ? (
              <p className="text-muted-foreground">Lengkapi isian di atas untuk melihat pratinjau.</p>
            ) : !preview.data ? (
              <div className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Perkiraan memakai pemakaian {monthLabel(preview.data.based_on)} sampai hari ini (
                  {formatNumber(preview.data.metrics.unit_laku ?? 0)} unit laku,{' '}
                  {formatNumber(preview.data.metrics.sales_aktif ?? 0)} sales aktif). Angka sebenarnya mengikuti
                  pemakaian setiap bulan.
                  {preview.isFetching && <LoaderCircle className="ml-1 inline size-4 animate-spin" aria-hidden />}
                </p>
                <div className="grid items-start gap-3 lg:grid-cols-2">
                  {preview.data.months.map((m) => (
                    <details
                      key={m.month}
                      className="min-w-0 rounded-lg border border-border p-3"
                      open={m.month === preview.data.first_paid_month}
                    >
                      <summary className="flex cursor-pointer items-center justify-between gap-2">
                        <span className="font-semibold">
                          {monthLabel(m.month)}
                          {m.trial && <span className="ml-2 text-sm font-normal text-leaf-800">uji coba</span>}
                          {m.month === preview.data.first_paid_month && (
                            <span className="ml-2 text-sm font-normal text-muted-foreground">tagihan pertama</span>
                          )}
                        </span>
                        <span className="font-semibold tabular-nums">{formatCurrency(m.amount)}</span>
                      </summary>
                      <div className="mt-2">
                        <BillLines
                          lines={m.lines}
                          total={m.amount}
                          metrics={info.metrics}
                          caption={`Tagihan ${monthLabel(m.month)}`}
                        />
                      </div>
                    </details>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-note`}>Catatan</Label>
            <Input
              id={`${id}-note`}
              value={note}
              maxLength={200}
              placeholder="Misalnya: kesepakatan rapat 20 Desember 2026"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </section>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || !input}>
          {save.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
          Simpan kontrak
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
      {!plan && <p className="text-muted-foreground">Pilih paket di langkah 1 untuk melanjutkan.</p>}
    </form>
  )
}

/** Negotiated prices filled in, in the shape the server expects */
function pricesOf(plan: Plan, typed: Record<string, string>): ContractInput['overrides'] {
  const prices: ContractInput['overrides'] = {}
  for (const component of plan.components) {
    const value = typed[component.id] ?? ''
    if (value === '') continue
    if (component.type === 'percent') {
      const bp = percentToBasisPoints(value)
      if (bp !== null) prices[component.id] = { rate_bp: bp }
    } else {
      const amount = optionalNumber(value)
      if (amount !== null) prices[component.id] = { amount }
    }
  }
  return prices
}

/** What saving will mean, in plain sentences */
function summaryOf(plan: Plan, input: ContractInput, info: SubscriptionInfo): string[] {
  const lines = [`Mulai ${monthLabel(input.starts_month)}, mitra memakai ${plan.name} (versi ${plan.version}).`]
  const firstPaid = input.trial_until_month ? shiftMonth(input.trial_until_month, 1) : input.starts_month
  if (input.trial_until_month) {
    lines.push(
      `${monthLabel(input.starts_month)} sampai ${monthLabel(input.trial_until_month)}: uji coba gratis, tagihan Rp 0.`,
    )
  }
  const oneTime = plan.components.filter((c) => c.type === 'one_time')
  lines.push(
    `Tagihan berbayar pertama untuk ${monthLabel(firstPaid)}${
      oneTime.length > 0 ? `, termasuk ${oneTime.map((c) => c.label.toLowerCase()).join(' dan ')}` : ''
    }.`,
  )
  if (input.billing_cycle === 'annual') {
    lines.push(
      `Biaya tetap dibayar tahunan: 12 bulan dibayar ${plan.annual_months_charged} bulan, setiap ${monthLabel(firstPaid)}.`,
    )
  }
  if (input.min_term_months > 0) lines.push(`Kontrak minimal ${input.min_term_months} bulan.`)
  const changed = plan.components.filter((c) => input.overrides[c.id])
  if (changed.length > 0) {
    lines.push(`Harga khusus: ${changed.map((c) => componentText(c, info.metrics, input.overrides[c.id])).join('; ')}.`)
  }
  return lines
}
