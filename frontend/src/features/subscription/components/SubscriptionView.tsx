import { CreditCard, Lock, ReceiptText, Settings2 } from 'lucide-react'
import { useId, useState } from 'react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/ErrorState'
import { FieldError } from '@/components/common/FieldError'
import { PageHeader } from '@/components/common/PageHeader'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { ApiError } from '@/lib/api/client'
import { formatCurrency, formatDate, formatNumber } from '@/lib/format'
import { monthLabel, shiftMonth } from '@/lib/month'
import { type Basis, type MonthUsage, type SubscriptionInfo, type Tariff, useSaveTariff, useSubscription } from '../api'

/**
 * Pemakaian langganan: how much the app was used each month, counted both by
 * nota and by units sold, and the bill by the tariff of that month. The
 * manager sees it; only the developer team sets the tariff.
 */
export function SubscriptionView() {
  const info = useSubscription()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={CreditCard}
        title="Langganan"
        description="Pemakaian aplikasi per bulan dan perkiraan tagihan langganan. Angka bulan lalu dikunci setiap tanggal 1."
      />
      {info.isPending ? (
        <div className="h-48 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      ) : info.isError ? (
        <ErrorState message={info.error.message} onRetry={() => info.refetch()} />
      ) : (
        <>
          <CurrentMonth usage={info.data.current} info={info.data} />
          <History months={info.data.months} bases={info.data.bases} />
          <TariffCard info={info.data} />
        </>
      )}
    </div>
  )
}

function basisUnit(basis: Basis | null): string {
  return basis === 'unit' ? 'unit' : 'nota'
}

function CurrentMonth({ usage, info }: { usage: MonthUsage; info: SubscriptionInfo }) {
  const billed = usage.basis !== null
  const left = Math.max(0, usage.included_qty - usage.billed_qty)

  return (
    <SectionCard
      title={
        <>
          <ReceiptText className="size-5 text-slate-500" aria-hidden />
          Bulan ini · {monthLabel(usage.month)}
        </>
      }
    >
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Nota" value={formatNumber(usage.nota_count)} hint="Nota berlaku, termasuk kunjungan tanpa laku" />
        <Stat label="Unit terjual" value={formatNumber(usage.unit_count)} hint="Jumlah barang laku di nota itu" />
        {billed ? (
          <>
            <Stat
              label="Sisa kuota"
              value={`${formatNumber(left)} ${basisUnit(usage.basis)}`}
              hint={`Dari ${formatNumber(usage.included_qty)} ${basisUnit(usage.basis)} · dihitung dari ${info.bases[usage.basis ?? 'nota'].toLowerCase()}`}
            />
            <Stat
              label="Perkiraan tagihan"
              value={formatCurrency(usage.amount)}
              hint="Sampai hari ini; berubah sampai akhir bulan"
              strong
            />
          </>
        ) : (
          <p className="col-span-2 self-center text-muted-foreground">Tarif langganan belum diatur.</p>
        )}
      </dl>
      {billed && <BillLine usage={usage} />}
    </SectionCard>
  )
}

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? 'text-2xl font-bold text-leaf-800 tabular-nums' : 'text-2xl font-semibold tabular-nums'}>
        {value}
      </dd>
      {hint && <dd className="text-sm text-muted-foreground">{hint}</dd>}
    </div>
  )
}

/** "Rp 500.000 + 250 nota × Rp 400 = Rp 600.000" */
function BillLine({ usage }: { usage: MonthUsage }) {
  return (
    <p className="text-muted-foreground tabular-nums">
      Biaya pokok {formatCurrency(usage.base_fee)}
      {usage.overage_qty > 0 && (
        <>
          {' '}
          + {formatNumber(usage.overage_qty)} {basisUnit(usage.basis)} × {formatCurrency(usage.overage_price)}
        </>
      )}{' '}
      = <strong className="text-foreground">{formatCurrency(usage.amount)}</strong>
    </p>
  )
}

function History({ months, bases }: { months: MonthUsage[]; bases: SubscriptionInfo['bases'] }) {
  return (
    <SectionCard title="Riwayat pemakaian (12 bulan terakhir)" bodyClassName="p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="bg-slate-50 text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">
                Bulan
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Nota
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Unit terjual
              </th>
              <th scope="col" className="px-4 py-2 font-semibold">
                Dasar hitung
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Tagihan
              </th>
              <th scope="col" className="px-4 py-2 font-semibold">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {months.map((m, i) => (
              <tr key={m.month}>
                <th scope="row" className="px-4 py-2 font-medium whitespace-nowrap">
                  {monthLabel(m.month)}
                </th>
                <td className="px-4 py-2 text-right">{formatNumber(m.nota_count)}</td>
                <td className="px-4 py-2 text-right">{formatNumber(m.unit_count)}</td>
                <td className="px-4 py-2">{m.basis ? bases[m.basis] : '—'}</td>
                <td className="px-4 py-2 text-right font-semibold">{m.basis ? formatCurrency(m.amount) : '—'}</td>
                <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">
                  {m.closed ? (
                    <span className="inline-flex items-center gap-1">
                      <Lock className="size-4" aria-hidden />
                      Dikunci {m.closed_at && formatDate(new Date(m.closed_at))}
                    </span>
                  ) : i === 0 ? (
                    'Berjalan'
                  ) : (
                    'Belum dikunci'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  )
}

function TariffCard({ info }: { info: SubscriptionInfo }) {
  const [editing, setEditing] = useState(false)
  const tariff = info.tariff
  const upcoming = info.tariffs.filter((t) => t.effective_month > info.current.month)

  return (
    <SectionCard
      title={
        <>
          <Settings2 className="size-5 text-slate-500" aria-hidden />
          Tarif langganan
        </>
      }
    >
      {tariff ? (
        <TariffSummary tariff={tariff} bases={info.bases} />
      ) : (
        <p className="text-muted-foreground">Belum ada tarif yang berlaku bulan ini.</p>
      )}
      {upcoming.map((t) => (
        <p key={t.id} className="rounded-md bg-info-soft px-3 py-2 text-info-text">
          Mulai {monthLabel(t.effective_month)}: <TariffText tariff={t} bases={info.bases} />
        </p>
      ))}

      {info.can_manage ? (
        editing ? (
          <TariffForm info={info} onDone={() => setEditing(false)} />
        ) : (
          <Button variant="outline" className="self-start" onClick={() => setEditing(true)}>
            Atur tarif
          </Button>
        )
      ) : (
        <p className="text-sm text-muted-foreground">Tarif diatur oleh tim pengembang sesuai kesepakatan langganan.</p>
      )}

      {info.can_manage && info.tariffs.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-muted-foreground" aria-label="Riwayat tarif">
          {info.tariffs.map((t) => (
            <li key={t.id}>
              Mulai {monthLabel(t.effective_month)} · <TariffText tariff={t} bases={info.bases} />
              {t.note && ` · ${t.note}`}
              {t.updated_by && ` · ${t.updated_by}`}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

function TariffText({ tariff, bases }: { tariff: Tariff; bases: SubscriptionInfo['bases'] }) {
  return (
    <>
      {formatCurrency(tariff.base_fee)}/bulan termasuk {formatNumber(tariff.included_qty)} {basisUnit(tariff.basis)},
      lebih dari itu {formatCurrency(tariff.overage_price)} per {basisUnit(tariff.basis)} (
      {bases[tariff.basis].toLowerCase()})
    </>
  )
}

function TariffSummary({ tariff, bases }: { tariff: Tariff; bases: SubscriptionInfo['bases'] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <Stat label="Dasar hitung" value={bases[tariff.basis]} />
      <Stat label="Biaya pokok" value={`${formatCurrency(tariff.base_fee)}/bln`} />
      <Stat label="Kuota termasuk" value={`${formatNumber(tariff.included_qty)} ${basisUnit(tariff.basis)}`} />
      <Stat label={`Harga per ${basisUnit(tariff.basis)} lebih`} value={formatCurrency(tariff.overage_price)} />
    </dl>
  )
}

/** Developer team only: the tariff from this month or a later one. */
function TariffForm({ info, onDone }: { info: SubscriptionInfo; onDone: () => void }) {
  const id = useId()
  const save = useSaveTariff()
  const start = info.tariff ?? info.tariffs[0] ?? null
  const [month, setMonth] = useState(info.current.month)
  const [basis, setBasis] = useState<Basis>(start?.basis ?? 'nota')
  const [baseFee, setBaseFee] = useState(String(start?.base_fee ?? ''))
  const [included, setIncluded] = useState(String(start?.included_qty ?? ''))
  const [overage, setOverage] = useState(String(start?.overage_price ?? ''))
  const [note, setNote] = useState('')
  const errors = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const digits = (value: string) => Number(value.replace(/\D/g, '') || 0)

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(
          {
            effective_month: month,
            basis,
            base_fee: digits(baseFee),
            included_qty: digits(included),
            overage_price: digits(overage),
            note: note.trim(),
          },
          {
            onSuccess: (t) => {
              toast.success(`Tarif mulai ${monthLabel(t.effective_month)} tersimpan`)
              onDone()
            },
          },
        )
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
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
          <FieldError id={`${id}-month-error`} message={errors.effective_month?.[0]} />
        </div>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-medium">Dasar hitung</legend>
          <div className="flex flex-wrap gap-4">
            {(Object.keys(info.bases) as Basis[]).map((b) => (
              <label key={b} className="flex items-center gap-2">
                <input
                  type="radio"
                  name={`${id}-basis`}
                  value={b}
                  checked={basis === b}
                  onChange={() => setBasis(b)}
                  className="size-5 accent-leaf-700"
                />
                {info.bases[b]}
              </label>
            ))}
          </div>
          <FieldError id={`${id}-basis-error`} message={errors.basis?.[0]} />
        </fieldset>
        <MoneyField
          id={`${id}-fee`}
          label="Biaya pokok per bulan (Rp)"
          value={baseFee}
          onChange={setBaseFee}
          error={errors.base_fee?.[0]}
        />
        <MoneyField
          id={`${id}-included`}
          label={`Kuota termasuk (${basisUnit(basis)})`}
          value={included}
          onChange={setIncluded}
          error={errors.included_qty?.[0]}
        />
        <MoneyField
          id={`${id}-overage`}
          label={`Harga per ${basisUnit(basis)} di atas kuota (Rp)`}
          value={overage}
          onChange={setOverage}
          error={errors.overage_price?.[0]}
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-note`}>Catatan (opsional)</Label>
          <Input
            id={`${id}-note`}
            value={note}
            maxLength={200}
            placeholder="Misalnya: kesepakatan Juni 2027"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Bulan yang sudah dikunci tidak berubah. Tarif ini berlaku sampai ada tarif dengan bulan mulai yang lebih baru.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          Simpan tarif
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  )
}

function MoneyField({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        value={value === '' ? '' : formatNumber(Number(value.replace(/\D/g, '') || 0))}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}
