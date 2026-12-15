import { Layers, Plus, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { FieldError } from '@/components/common/FieldError'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ApiError } from '@/lib/api/client'
import { type ComponentType, type MetricKey, type Plan, type SubscriptionInfo, useSavePlan } from '../api'
import { basisPointsToPercent, componentText, optionalNumber, percentToBasisPoints } from '../format'
import { NumberField, PlanLimits } from './shared'

/**
 * Developer team only: the plans (business models) the partner can be put on.
 * Saving a plan makes a new version; contracts keep the version they were made with.
 */
export function PlansCard({ info }: { info: SubscriptionInfo }) {
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)

  return (
    <SectionCard
      title={
        <>
          <Layers className="size-5 text-slate-500" aria-hidden />
          Paket langganan
        </>
      }
    >
      <p className="text-muted-foreground">
        Setiap paket adalah daftar komponen harga. Mengubah paket membuat versi baru; kontrak yang sudah ada tetap
        memakai versinya.
      </p>
      {editing ? (
        <PlanForm info={info} source={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {info.plans.map((plan) => (
              <li key={plan.id} className="flex flex-col gap-1 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {plan.name}{' '}
                    <span className="text-sm font-normal text-muted-foreground">
                      {plan.code} · versi {plan.version}
                      {!plan.is_public && ' · tidak tampil di perbandingan'}
                    </span>
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setEditing(plan)}>
                    Ubah (versi baru)
                  </Button>
                </div>
                {plan.description && <p className="text-sm text-muted-foreground">{plan.description}</p>}
                <ul className="list-disc pl-5 text-sm">
                  {plan.components.map((component) => (
                    <li key={component.id}>{componentText(component, info.metrics)}</li>
                  ))}
                </ul>
                <PlanLimits plan={plan} />
              </li>
            ))}
          </ul>
          <Button variant="outline" className="self-start" onClick={() => setEditing('new')}>
            <Plus aria-hidden />
            Paket baru
          </Button>
        </>
      )}
    </SectionCard>
  )
}

interface ComponentDraft {
  type: ComponentType
  label: string
  metric: MetricKey | ''
  amount: string
  percent: string
  included: string
}

const EMPTY_COMPONENT: ComponentDraft = { type: 'flat', label: '', metric: '', amount: '', percent: '', included: '' }

function PlanForm({ info, source, onDone }: { info: SubscriptionInfo; source: Plan | null; onDone: () => void }) {
  const id = useId()
  const save = useSavePlan()
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const [code, setCode] = useState(source?.code ?? '')
  const [name, setName] = useState(source?.name ?? '')
  const [description, setDescription] = useState(source?.description ?? '')
  const [annualMonths, setAnnualMonths] = useState(String(source?.annual_months_charged ?? 12))
  const [minCharge, setMinCharge] = useState(source?.min_charge != null ? String(source.min_charge) : '')
  const [maxCharge, setMaxCharge] = useState(source?.max_charge != null ? String(source.max_charge) : '')
  const [isPublic, setIsPublic] = useState(source?.is_public ?? true)
  const [components, setComponents] = useState<ComponentDraft[]>(
    source?.components.map((c) => ({
      type: c.type,
      label: c.label,
      metric: c.metric ?? '',
      amount: String(c.amount),
      percent: basisPointsToPercent(c.rate_bp),
      included: String(c.included_qty),
    })) ?? [{ ...EMPTY_COMPONENT }],
  )
  const metricKeys = Object.keys(info.metrics) as MetricKey[]
  const update = (i: number, patch: Partial<ComponentDraft>) =>
    setComponents(components.map((c, j) => (j === i ? { ...c, ...patch } : c)))

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(
          {
            code: code.trim(),
            name: name.trim(),
            description: description.trim(),
            annual_months_charged: Number(annualMonths || 12),
            min_charge: optionalNumber(minCharge),
            max_charge: optionalNumber(maxCharge),
            is_public: isPublic,
            entitlements: source?.entitlements ?? null,
            components: components.map((c) => ({
              type: c.type,
              label: c.label.trim(),
              metric: c.metric === '' ? null : c.metric,
              amount: Number(c.amount || 0),
              rate_bp: percentToBasisPoints(c.percent) ?? 0,
              included_qty: Number(c.included || 0),
            })),
          },
          {
            onSuccess: (plan) => {
              toast.success(`Paket ${plan.name} versi ${plan.version} tersimpan`)
              onDone()
            },
          },
        )
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-code`}>Kode paket</Label>
          <Input
            id={`${id}-code`}
            value={code}
            maxLength={40}
            disabled={source !== null}
            placeholder="mis. pokok-unit-laku"
            onChange={(e) => setCode(e.target.value.toLowerCase())}
          />
          <FieldError id={`${id}-code-error`} message={errors.code?.[0]} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-name`}>Nama paket</Label>
          <Input id={`${id}-name`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          <FieldError id={`${id}-name-error`} message={errors.name?.[0]} />
        </div>
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor={`${id}-desc`}>Keterangan singkat (opsional)</Label>
          <Input
            id={`${id}-desc`}
            value={description}
            maxLength={300}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <NumberField
          id={`${id}-min`}
          label="Tagihan bulanan minimal (Rp, opsional)"
          value={minCharge}
          onChange={setMinCharge}
          error={errors.min_charge?.[0]}
        />
        <NumberField
          id={`${id}-max`}
          label="Batas atas tagihan bulanan (Rp, opsional)"
          value={maxCharge}
          onChange={setMaxCharge}
          error={errors.max_charge?.[0]}
        />
        <NumberField
          id={`${id}-annual`}
          label="Bayar tahunan dihitung (bulan)"
          value={annualMonths}
          onChange={setAnnualMonths}
          error={errors.annual_months_charged?.[0]}
          hint="Mis. 10: bayar setahun di muka cukup 10 kali biaya tetap bulanan"
        />
        <label className="flex items-center gap-2 self-end pb-2">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="size-5 accent-leaf-700"
          />
          Tampilkan di perbandingan paket untuk Pimpinan
        </label>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-medium">Komponen harga</legend>
        <FieldError id={`${id}-components-error`} message={errors.components?.[0]} />
        {components.map((c, i) => {
          const usesMetric = c.type === 'per_unit' || c.type === 'percent'
          const prefix = `components.${i}`
          return (
            <div key={i} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-6">
              <div className="flex flex-col gap-1 sm:col-span-2">
                <Label htmlFor={`${id}-c${i}-type`}>Jenis</Label>
                <NativeSelect
                  id={`${id}-c${i}-type`}
                  value={c.type}
                  onChange={(e) => update(i, { type: e.target.value as ComponentType })}
                >
                  {(Object.keys(info.component_types) as ComponentType[]).map((t) => (
                    <option key={t} value={t}>
                      {info.component_types[t]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-1 sm:col-span-3">
                <Label htmlFor={`${id}-c${i}-label`}>Nama di tagihan</Label>
                <Input
                  id={`${id}-c${i}-label`}
                  value={c.label}
                  maxLength={100}
                  onChange={(e) => update(i, { label: e.target.value })}
                />
                <FieldError id={`${id}-c${i}-label-error`} message={errors[`${prefix}.label`]?.[0]} />
              </div>
              <div className="flex items-end sm:col-span-1">
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Hapus komponen ${i + 1}`}
                  disabled={components.length === 1}
                  onClick={() => setComponents(components.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              {usesMetric && (
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label htmlFor={`${id}-c${i}-metric`}>Dihitung dari</Label>
                  <NativeSelect
                    id={`${id}-c${i}-metric`}
                    value={c.metric}
                    onChange={(e) => update(i, { metric: e.target.value as MetricKey })}
                  >
                    <option value="">Pilih…</option>
                    {metricKeys
                      .filter((k) => c.type === 'per_unit' || info.metrics[k].unit === 'rupiah')
                      .map((k) => (
                        <option key={k} value={k}>
                          {info.metrics[k].label}
                        </option>
                      ))}
                  </NativeSelect>
                  <FieldError id={`${id}-c${i}-metric-error`} message={errors[`${prefix}.metric`]?.[0]} />
                </div>
              )}
              {c.type === 'percent' ? (
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label htmlFor={`${id}-c${i}-pct`}>Persen (%)</Label>
                  <Input
                    id={`${id}-c${i}-pct`}
                    inputMode="decimal"
                    value={c.percent}
                    onChange={(e) => update(i, { percent: e.target.value.replace(/[^\d,.]/g, '') })}
                  />
                  <FieldError id={`${id}-c${i}-pct-error`} message={errors[`${prefix}.rate_bp`]?.[0]} />
                </div>
              ) : (
                <div className="sm:col-span-2">
                  <NumberField
                    id={`${id}-c${i}-amount`}
                    label={c.type === 'per_unit' ? 'Harga per unit (Rp)' : 'Harga (Rp)'}
                    value={c.amount}
                    onChange={(value) => update(i, { amount: value })}
                    error={errors[`${prefix}.amount`]?.[0]}
                  />
                </div>
              )}
              {c.type === 'per_unit' && (
                <div className="sm:col-span-2">
                  <NumberField
                    id={`${id}-c${i}-included`}
                    label="Kuota termasuk"
                    value={c.included}
                    onChange={(value) => update(i, { included: value })}
                    error={errors[`${prefix}.included_qty`]?.[0]}
                  />
                </div>
              )}
            </div>
          )
        })}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={components.length >= 12}
          onClick={() => setComponents([...components, { ...EMPTY_COMPONENT }])}
        >
          <Plus aria-hidden />
          Tambah komponen
        </Button>
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          {source ? `Simpan sebagai versi ${source.version + 1}` : 'Simpan paket'}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  )
}
