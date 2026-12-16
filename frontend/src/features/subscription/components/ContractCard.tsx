import { FileSignature } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { FieldError } from '@/components/common/FieldError'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ApiError } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { monthLabel, shiftMonth } from '@/lib/month'
import { usageLevel, usageText } from '../accounts'
import { type Contract, type Cycle, type SubscriptionInfo, useSaveContract } from '../api'
import { basisPointsToPercent, componentText, optionalNumber, percentToBasisPoints } from '../format'
import { NumberField, PlanLimits } from './shared'

/** The contract in force and the ones still to come; the developer team sets them. */
export function ContractCard({ info }: { info: SubscriptionInfo }) {
  const [editing, setEditing] = useState(false)
  const upcoming = info.contracts.filter((c) => c.starts_month > info.current.month)

  return (
    <SectionCard
      title={
        <>
          <FileSignature className="size-5 text-slate-500" aria-hidden />
          Kontrak langganan
        </>
      }
    >
      {info.contract ? (
        <>
          <ContractSummary contract={info.contract} info={info} />
          <LimitsUsage contract={info.contract} info={info} />
        </>
      ) : (
        <p className="text-muted-foreground">Belum ada kontrak yang berlaku bulan ini.</p>
      )}
      {upcoming.map((c) => (
        <div key={c.id} className="rounded-md bg-info-soft px-3 py-2 text-info-text">
          Mulai {monthLabel(c.starts_month)}: {c.plan.name}
          {c.trial_until_month && `, gratis sampai ${monthLabel(c.trial_until_month)}`}
        </div>
      ))}

      {info.can_manage ? (
        editing ? (
          <ContractForm info={info} onDone={() => setEditing(false)} />
        ) : (
          <Button variant="outline" className="self-start" onClick={() => setEditing(true)}>
            Atur kontrak
          </Button>
        )
      ) : (
        <p className="text-sm text-muted-foreground">
          Kontrak diatur oleh tim pengembang sesuai kesepakatan langganan.
        </p>
      )}
    </SectionCard>
  )
}

function ContractSummary({ contract, info }: { contract: Contract; info: SubscriptionInfo }) {
  const plan = contract.plan

  return (
    <div className="flex flex-col gap-2">
      <p>
        <strong>{plan.name}</strong> sejak {monthLabel(contract.starts_month)} · {info.cycles[contract.billing_cycle]}
        {contract.trial_until_month && ` · gratis sampai ${monthLabel(contract.trial_until_month)}`}
        {contract.ends_month && ` · berakhir ${monthLabel(contract.ends_month)}`}
        {contract.min_term_months > 0 && ` · kontrak minimal ${contract.min_term_months} bulan`}
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        {plan.components.map((component) => (
          <li key={component.id}>
            {componentText(component, info.metrics, contract.overrides[component.id])}
            {contract.overrides[component.id] && <span className="text-sm text-muted-foreground"> (harga khusus)</span>}
          </li>
        ))}
      </ul>
      <PlanLimits plan={plan} />
      {contract.billing_cycle === 'annual' && (
        <p className="text-sm text-muted-foreground">
          Bayar tahunan: biaya tetap 12 bulan dibayar {plan.annual_months_charged} bulan di bulan pertama setiap tahun.
        </p>
      )}
      {contract.note && <p className="text-sm text-muted-foreground">Catatan: {contract.note}</p>}
    </div>
  )
}

const LEVEL = {
  ok: 'border-border',
  near: 'border-warning bg-warning-soft text-warning-text',
  full: 'border-warning bg-warning-soft text-warning-text',
  over: 'border-danger bg-danger-soft text-danger-text',
} as const

const LEVEL_TEXT = {
  ok: '',
  near: 'Hampir mencapai batas',
  full: 'Batas tercapai',
  over: 'Melebihi batas paket',
} as const

/** What is in use against the plan's limits; accounts past a limit are refused on the Pengguna screen */
function LimitsUsage({ contract, info }: { contract: Contract; info: SubscriptionInfo }) {
  const limits = (contract.plan.entitlements?.limits ?? {}) as Record<string, number | null | undefined>
  const { field, office } = info.accounts.areas
  const rows = [
    { label: 'Akun lapangan aktif', used: field.used, limit: field.limit, watched: false },
    { label: 'Akun kantor aktif', used: office.used, limit: office.limit, watched: false },
    { label: 'Semua pengguna aktif', used: info.accounts.total.used, limit: info.accounts.total.limit, watched: false },
    {
      label: 'Outlet aktif',
      used: info.current.metrics.outlet_aktif ?? 0,
      limit: limits.outlet_aktif ?? null,
      watched: true,
    },
    { label: 'Gudang', used: info.current.metrics.gudang ?? 0, limit: limits.gudang ?? null, watched: true },
  ].filter((row) => row.limit !== null)
  if (rows.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">Batas paket</h3>
      <ul className="grid gap-2 sm:grid-cols-3">
        {rows.map((row) => {
          const level = usageLevel(row.used, row.limit)
          return (
            <li key={row.label} className={cn('rounded-md border px-3 py-2', LEVEL[level])}>
              <span className="block text-sm">{row.label}</span>
              <strong className="text-lg tabular-nums">{usageText(row.used, row.limit)}</strong>
              {level !== 'ok' && <span className="block text-sm">{LEVEL_TEXT[level]}</span>}
            </li>
          )
        })}
      </ul>
      <p className="text-sm text-muted-foreground">
        Bila batas akun tercapai, akun baru tidak bisa ditambahkan atau diaktifkan lagi di layar Pengguna. Outlet dan
        gudang dipantau saja.
      </p>
    </div>
  )
}

/** Developer team only: the partner's plan from this month or a later one. */
function ContractForm({ info, onDone }: { info: SubscriptionInfo; onDone: () => void }) {
  const id = useId()
  const save = useSaveContract()
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const start = info.contract
  const [planId, setPlanId] = useState(start?.plan.id ?? info.plans[0]?.id ?? '')
  const [month, setMonth] = useState(info.current.month)
  const [cycle, setCycle] = useState<Cycle>(start?.billing_cycle ?? 'monthly')
  const [trialMonths, setTrialMonths] = useState('0')
  const [minTerm, setMinTerm] = useState(String(start?.min_term_months ?? 0))
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  // The plan of the contract in force may be an older version than the list shows
  const plans = start && !info.plans.some((p) => p.id === start.plan.id) ? [start.plan, ...info.plans] : info.plans
  const plan = plans.find((p) => p.id === planId)

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!plan) return
        const prices: Record<string, { amount?: number; rate_bp?: number }> = {}
        for (const component of plan.components) {
          const value = overrides[component.id] ?? ''
          if (value === '') continue
          const parsed = component.type === 'percent' ? percentToBasisPoints(value) : optionalNumber(value)
          if (parsed !== null)
            prices[component.id] = component.type === 'percent' ? { rate_bp: parsed } : { amount: parsed }
        }
        const trial = Number(trialMonths)
        save.mutate(
          {
            plan_id: plan.id,
            starts_month: month,
            ends_month: null,
            trial_until_month: trial > 0 ? shiftMonth(month, trial - 1) : null,
            billing_cycle: cycle,
            min_term_months: Number(minTerm || 0),
            overrides: prices,
            note: note.trim(),
          },
          {
            onSuccess: (c) => {
              toast.success(`Kontrak mulai ${monthLabel(c.starts_month)} tersimpan`)
              onDone()
            },
          },
        )
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-plan`}>Paket</Label>
          <NativeSelect
            id={`${id}-plan`}
            value={planId}
            onChange={(e) => {
              setPlanId(e.target.value)
              setOverrides({})
            }}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (versi {p.version})
              </option>
            ))}
          </NativeSelect>
          <FieldError id={`${id}-plan-error`} message={errors.plan_id?.[0]} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-month`}>Berlaku mulai</Label>
          <NativeSelect id={`${id}-month`} value={month} onChange={(e) => setMonth(e.target.value)}>
            {[0, 1, 2, 3].map((n) => {
              const m = shiftMonth(info.current.month, n)
              return (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              )
            })}
          </NativeSelect>
          <FieldError id={`${id}-month-error`} message={errors.starts_month?.[0]} />
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-medium">Cara bayar</legend>
          <div className="flex flex-wrap gap-4">
            {(Object.keys(info.cycles) as Cycle[]).map((c) => (
              <label key={c} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`${id}-cycle`}
                  value={c}
                  checked={cycle === c}
                  onChange={() => setCycle(c)}
                  className="size-5 accent-leaf-700"
                />
                {info.cycles[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-trial`}>Uji coba gratis</Label>
          <NativeSelect id={`${id}-trial`} value={trialMonths} onChange={(e) => setTrialMonths(e.target.value)}>
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'Tanpa uji coba' : `${n} bulan (sampai ${monthLabel(shiftMonth(month, n - 1))})`}
              </option>
            ))}
          </NativeSelect>
          <FieldError id={`${id}-trial-error`} message={errors.trial_until_month?.[0]} />
        </div>
        <NumberField
          id={`${id}-term`}
          label="Masa kontrak minimal (bulan)"
          value={minTerm}
          onChange={setMinTerm}
          error={errors.min_term_months?.[0]}
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-note`}>Catatan (opsional)</Label>
          <Input
            id={`${id}-note`}
            value={note}
            maxLength={200}
            placeholder="Misalnya: kesepakatan Maret 2027"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>

      {plan && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 font-medium">Harga khusus (kosongkan untuk harga paket)</legend>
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
                </div>
              ) : (
                <NumberField
                  key={component.id}
                  id={`${id}-o-${component.id}`}
                  label={`${component.label} (Rp)`}
                  value={overrides[component.id] ?? ''}
                  onChange={(value) => setOverrides({ ...overrides, [component.id]: value })}
                  hint={`Harga paket: ${componentText(component, info.metrics)}`}
                />
              ),
            )}
          </div>
          <FieldError id={`${id}-overrides-error`} message={errors.overrides?.[0]} />
        </fieldset>
      )}

      <p className="text-sm text-muted-foreground">
        Bulan yang sudah dikunci tidak berubah. Kontrak ini berlaku sampai ada kontrak dengan bulan mulai yang lebih
        baru.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || !plan}>
          Simpan kontrak
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  )
}
