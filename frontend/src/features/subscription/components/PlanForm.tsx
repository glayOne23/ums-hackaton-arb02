import { LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { FieldError } from '@/components/common/FieldError'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ApiError } from '@/lib/api/client'
import { formatCurrency, formatNumber } from '@/lib/format'
import { monthLabel } from '@/lib/month'
import {
  type ComponentType,
  type MetricKey,
  type Plan,
  type PlanInput,
  type SubscriptionInfo,
  usePlanPreview,
  useSavePlan,
} from '../api'
import { basisPointsToPercent, optionalNumber, percentToBasisPoints, sortPlans } from '../format'
import { COMPONENT_HELP } from '../guideText'
import { HelpBox, StepHeading } from './guide'
import { BillLines, NumberField } from './shared'

interface ComponentDraft {
  type: ComponentType
  label: string
  metric: MetricKey | ''
  amount: string
  percent: string
  included: string
}

interface Draft {
  code: string
  name: string
  description: string
  annualMonths: string
  minCharge: string
  maxCharge: string
  isPublic: boolean
  entitlements: Record<string, unknown> | null
  components: ComponentDraft[]
}

const EMPTY_COMPONENT: ComponentDraft = { type: 'flat', label: '', metric: '', amount: '', percent: '', included: '' }

function draftOf(plan: Plan | null, asCopy = false): Draft {
  return {
    code: plan && !asCopy ? plan.code : '',
    name: plan ? (asCopy ? `${plan.name} (salinan)` : plan.name) : '',
    description: plan?.description ?? '',
    annualMonths: String(plan?.annual_months_charged ?? 12),
    minCharge: plan?.min_charge != null ? String(plan.min_charge) : '',
    maxCharge: plan?.max_charge != null ? String(plan.max_charge) : '',
    isPublic: plan?.is_public ?? true,
    entitlements: plan?.entitlements ?? null,
    components: plan?.components.map((c) => ({
      type: c.type,
      label: c.label,
      metric: c.metric ?? '',
      amount: String(c.amount),
      percent: basisPointsToPercent(c.rate_bp),
      included: String(c.included_qty),
    })) ?? [{ ...EMPTY_COMPONENT }],
  }
}

function inputOf(draft: Draft): PlanInput {
  return {
    code: draft.code.trim(),
    name: draft.name.trim(),
    description: draft.description.trim(),
    annual_months_charged: Number(draft.annualMonths || 12),
    min_charge: optionalNumber(draft.minCharge),
    max_charge: optionalNumber(draft.maxCharge),
    is_public: draft.isPublic,
    entitlements: draft.entitlements,
    components: draft.components.map((c) => ({
      type: c.type,
      label: c.label.trim(),
      metric: c.type === 'per_unit' || c.type === 'percent' ? (c.metric === '' ? null : c.metric) : null,
      amount: Number(c.amount || 0),
      rate_bp: percentToBasisPoints(c.percent) ?? 0,
      included_qty: Number(c.included || 0),
    })),
  }
}

/**
 * Developer team only: a new plan, or a new version of one. Four steps, with
 * the bill previewed by the server at this month's numbers before saving.
 */
export function PlanForm({
  info,
  source,
  onDone,
}: {
  info: SubscriptionInfo
  source: Plan | null
  onDone: () => void
}) {
  const id = useId()
  const save = useSavePlan()
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const [draft, setDraft] = useState<Draft>(draftOf(source))
  const input = inputOf(draft)
  const preview = usePlanPreview(input)
  const metricKeys = Object.keys(info.metrics) as MetricKey[]
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const update = (i: number, patch: Partial<ComponentDraft>) =>
    setDraft((d) => ({ ...d, components: d.components.map((c, j) => (j === i ? { ...c, ...patch } : c)) }))
  const hasPercent = draft.components.some((c) => c.type === 'percent')

  return (
    <form
      className="flex flex-col gap-6 sm:rounded-lg sm:border sm:border-border sm:p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(input, {
          onSuccess: (plan) => {
            toast.success(`Paket ${plan.name} versi ${plan.version} tersimpan`)
            onDone()
          },
        })
      }}
    >
      {source ? (
        <HelpBox tone="warning">
          <p>
            Perubahan disimpan sebagai <strong>versi {source.version + 1}</strong>. Kontrak yang sedang berjalan tetap
            memakai versi {source.version}. Untuk memakai versi baru, buat kontrak baru mulai bulan depan.
          </p>
          <p>Hanya ingin harga berbeda untuk satu mitra? Batalkan, lalu isi "Harga khusus" di kontrak.</p>
        </HelpBox>
      ) : (
        <div className="flex flex-col gap-1 sm:w-1/2">
          <Label htmlFor={`${id}-template`}>Mulai dari</Label>
          <NativeSelect
            id={`${id}-template`}
            defaultValue=""
            onChange={(e) => {
              const plan = info.plans.find((p) => p.id === e.target.value) ?? null
              setDraft(draftOf(plan, true))
            }}
          >
            <option value="">Paket kosong</option>
            {sortPlans(info.plans).map((p) => (
              <option key={p.id} value={p.id}>
                Salin dari {p.name}
              </option>
            ))}
          </NativeSelect>
          <p className="text-sm text-muted-foreground">
            Menyalin paket yang mirip lebih cepat daripada mulai dari nol.
          </p>
        </div>
      )}

      <section className="flex flex-col gap-3">
        <StepHeading step={1} title="Nama paket" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-name`}>Nama paket (wajib)</Label>
            <Input
              id={`${id}-name`}
              value={draft.name}
              maxLength={100}
              onChange={(e) => set({ name: e.target.value })}
            />
            <p className="text-sm text-muted-foreground">Tampil di tagihan dan halaman Pimpinan.</p>
            <FieldError id={`${id}-name-error`} message={errors.name?.[0]} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-code`}>Kode paket (wajib)</Label>
            <Input
              id={`${id}-code`}
              value={draft.code}
              maxLength={40}
              disabled={source !== null}
              placeholder="mis. pokok-unit-laku"
              onChange={(e) => set({ code: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })}
            />
            <p className="text-sm text-muted-foreground">
              {source
                ? 'Kode tetap sama di setiap versi.'
                : 'Huruf kecil, angka, dan tanda hubung. Tidak bisa diubah setelah disimpan.'}
            </p>
            <FieldError id={`${id}-code-error`} message={errors.code?.[0]} />
          </div>
          <div className="flex flex-col gap-1 sm:col-span-2">
            <Label htmlFor={`${id}-desc`}>Keterangan singkat</Label>
            <Input
              id={`${id}-desc`}
              value={draft.description}
              maxLength={300}
              placeholder="mis. Pokok termasuk 2.000 unit laku, Rp 125 per unit sesudahnya"
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <StepHeading
          step={2}
          title="Komponen harga"
          hint="Setiap komponen menjadi satu baris di tagihan. Urutan di sini sama dengan urutan di tagihan."
        />
        <FieldError id={`${id}-components-error`} message={errors.components?.[0]} />
        {draft.components.map((c, i) => {
          const prefix = `components.${i}`
          const usesMetric = c.type === 'per_unit' || c.type === 'percent'
          return (
            <fieldset key={i} className="flex flex-col gap-3 rounded-lg border border-border p-3">
              <legend className="px-1 font-semibold">Komponen {i + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-c${i}-type`}>Jenis</Label>
                  <NativeSelect
                    id={`${id}-c${i}-type`}
                    value={c.type}
                    onChange={(e) => update(i, { type: e.target.value as ComponentType, metric: '' })}
                  >
                    {(Object.keys(info.component_types) as ComponentType[]).map((t) => (
                      <option key={t} value={t}>
                        {info.component_types[t]}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-c${i}-label`}>Nama di tagihan (wajib)</Label>
                  <Input
                    id={`${id}-c${i}-label`}
                    value={c.label}
                    maxLength={100}
                    placeholder="mis. Biaya pokok"
                    onChange={(e) => update(i, { label: e.target.value })}
                  />
                  <FieldError id={`${id}-c${i}-label-error`} message={errors[`${prefix}.label`]?.[0]} />
                </div>
              </div>
              <HelpBox tone="tip">
                <p>{COMPONENT_HELP[c.type].when}</p>
                <p className="text-sm">Contoh: {COMPONENT_HELP[c.type].example}</p>
              </HelpBox>
              <div className="grid gap-3 sm:grid-cols-3">
                {usesMetric && (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${id}-c${i}-metric`}>Dihitung dari (wajib)</Label>
                    <NativeSelect
                      id={`${id}-c${i}-metric`}
                      value={c.metric}
                      onChange={(e) => update(i, { metric: e.target.value as MetricKey })}
                    >
                      <option value="">Pilih angka pemakaian…</option>
                      {metricKeys
                        .filter((k) => c.type === 'per_unit' || info.metrics[k].unit === 'rupiah')
                        .map((k) => (
                          <option key={k} value={k}>
                            {info.metrics[k].label}
                          </option>
                        ))}
                    </NativeSelect>
                    {c.metric !== '' && <p className="text-sm text-muted-foreground">{info.metrics[c.metric].help}</p>}
                    <FieldError id={`${id}-c${i}-metric-error`} message={errors[`${prefix}.metric`]?.[0]} />
                  </div>
                )}
                {c.type === 'percent' ? (
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`${id}-c${i}-pct`}>Persen (%)</Label>
                    <Input
                      id={`${id}-c${i}-pct`}
                      inputMode="decimal"
                      placeholder="mis. 0,35"
                      value={c.percent}
                      onChange={(e) => update(i, { percent: e.target.value.replace(/[^\d,.]/g, '') })}
                    />
                    <FieldError id={`${id}-c${i}-pct-error`} message={errors[`${prefix}.rate_bp`]?.[0]} />
                  </div>
                ) : (
                  <NumberField
                    id={`${id}-c${i}-amount`}
                    label={c.type === 'per_unit' ? 'Harga per unit (Rp)' : 'Harga (Rp)'}
                    value={c.amount}
                    onChange={(value) => update(i, { amount: value })}
                    error={errors[`${prefix}.amount`]?.[0]}
                  />
                )}
                {c.type === 'per_unit' && (
                  <NumberField
                    id={`${id}-c${i}-included`}
                    label="Kuota termasuk"
                    value={c.included}
                    onChange={(value) => update(i, { included: value })}
                    error={errors[`${prefix}.included_qty`]?.[0]}
                    hint="0 bila setiap unit ditagih"
                  />
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                disabled={draft.components.length === 1}
                onClick={() => set({ components: draft.components.filter((_, j) => j !== i) })}
              >
                <Trash2 aria-hidden />
                Hapus komponen {i + 1}
              </Button>
            </fieldset>
          )
        })}
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={draft.components.length >= 12}
          onClick={() => set({ components: [...draft.components, { ...EMPTY_COMPONENT }] })}
        >
          <Plus aria-hidden />
          Tambah komponen
        </Button>
      </section>

      <section className="flex flex-col gap-3">
        <StepHeading
          step={3}
          title="Batas tagihan dan bayar tahunan"
          hint="Batas hanya berlaku untuk bagian bulanan. Biaya sekali dan biaya per tahun tidak ikut dibatasi."
        />
        {hasPercent && draft.minCharge === '' && draft.maxCharge === '' && (
          <HelpBox tone="warning">
            Paket dengan komponen persen sebaiknya diberi tagihan minimal dan batas atas.
          </HelpBox>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField
            id={`${id}-min`}
            label="Tagihan minimal per bulan (Rp)"
            value={draft.minCharge}
            onChange={(v) => set({ minCharge: v })}
            error={errors.min_charge?.[0]}
            hint="Kosongkan bila tidak ada"
          />
          <NumberField
            id={`${id}-max`}
            label="Batas atas per bulan (Rp)"
            value={draft.maxCharge}
            onChange={(v) => set({ maxCharge: v })}
            error={errors.max_charge?.[0]}
            hint="Kosongkan bila tidak ada"
          />
          <NumberField
            id={`${id}-annual`}
            label="Bayar tahunan dihitung (bulan)"
            value={draft.annualMonths}
            onChange={(v) => set({ annualMonths: v })}
            error={errors.annual_months_charged?.[0]}
            hint="Mis. 10: bayar setahun cukup 10 kali biaya tetap bulanan"
          />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.isPublic}
            onChange={(e) => set({ isPublic: e.target.checked })}
            className="size-5 accent-leaf-700"
          />
          Tampilkan paket ini di perbandingan paket untuk Pimpinan
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <StepHeading
          step={4}
          title="Pratinjau tagihan"
          hint="Dihitung server dengan aturan yang sama seperti tagihan sebenarnya."
        />
        {preview.isError ? (
          <p className="text-muted-foreground">
            Lengkapi jenis, angka pemakaian, dan harga setiap komponen untuk melihat pratinjau.
          </p>
        ) : !preview.data ? (
          <div className="h-24 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        ) : (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <p className="text-sm text-muted-foreground">
              Bulan biasa dengan pemakaian {monthLabel(preview.data.month)} sampai hari ini (
              {formatNumber(preview.data.metrics.unit_laku ?? 0)} unit laku,{' '}
              {formatCurrency(preview.data.metrics.omzet ?? 0)} omzet,{' '}
              {formatNumber(preview.data.metrics.sales_aktif ?? 0)} sales aktif):
              {preview.isFetching && <LoaderCircle className="ml-1 inline size-4 animate-spin" aria-hidden />}
            </p>
            <BillLines
              lines={preview.data.lines}
              total={preview.data.monthly}
              metrics={info.metrics}
              caption="Pratinjau tagihan bulanan"
            />
            {(preview.data.one_time > 0 || preview.data.yearly_per_month > 0) && (
              <p className="text-sm text-muted-foreground">
                {preview.data.one_time > 0 &&
                  `Ditambah biaya sekali ${formatCurrency(preview.data.one_time)} di bulan berbayar pertama. `}
                {preview.data.yearly_per_month > 0 &&
                  `Ditambah biaya per tahun ${formatCurrency(preview.data.yearly_per_month * 12)} setiap 12 bulan.`}
              </p>
            )}
          </div>
        )}
      </section>

      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
          {source ? `Simpan sebagai versi ${source.version + 1}` : 'Simpan paket'}
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  )
}
