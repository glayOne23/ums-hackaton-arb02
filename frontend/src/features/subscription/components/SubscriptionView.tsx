import { CreditCard, Lock, ReceiptText, Scale } from 'lucide-react'
import { useState } from 'react'
import { ErrorState } from '@/components/common/ErrorState'
import { PageHeader } from '@/components/common/PageHeader'
import { SectionCard } from '@/components/common/SectionCard'
import { formatCurrency, formatDate } from '@/lib/format'
import { monthLabel } from '@/lib/month'
import { type MetricKey, type MonthUsage, type SubscriptionInfo, useSubscription } from '../api'
import { ContractCard } from './ContractCard'
import type { SubscriptionTab } from '../guideText'
import { GuideTab, HelpBox, SetupGuide } from './guide'
import { PlansCard } from './PlansCard'
import { metricValue } from '../format'
import { BillLines, BreakdownButton, Stat } from './shared'

/**
 * Langganan (doc 13, ADR 0006): how much the app was used each month, the
 * bill by the plan of the contract in force, and what other plans would
 * cost. The manager sees it; only the developer team sets plans and contracts.
 */
export function SubscriptionView() {
  const info = useSubscription()

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={CreditCard}
        title="Langganan"
        description="Pemakaian aplikasi per bulan dan tagihan langganan menurut paket yang berlaku. Angka bulan lalu dikunci setiap tanggal 1."
      />
      {info.isPending ? (
        <div className="h-48 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
      ) : info.isError ? (
        <ErrorState message={info.error.message} onRetry={() => info.refetch()} />
      ) : info.data.can_manage ? (
        <DeveloperView info={info.data} />
      ) : (
        <>
          <CurrentMonth info={info.data} />
          <ContractCard info={info.data} />
          <Comparison info={info.data} />
          <History info={info.data} />
        </>
      )}
    </div>
  )
}

const TABS: Array<{ id: SubscriptionTab; label: string }> = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'kontrak', label: 'Kontrak' },
  { id: 'paket', label: 'Paket' },
  { id: 'panduan', label: 'Panduan' },
]

/** The developer team sets plans and contracts: split into tabs, with a setup guide */
function DeveloperView({ info }: { info: SubscriptionInfo }) {
  const [tab, setTab] = useState<SubscriptionTab>(info.contracts.length === 0 ? 'panduan' : 'ringkasan')

  return (
    <>
      <div role="tablist" aria-label="Bagian langganan" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`subscription-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`subscription-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`flex h-11 items-center rounded-full border px-4 font-medium whitespace-nowrap ${
              tab === t.id ? 'choice-on' : 'choice'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`subscription-panel-${tab}`}
        aria-labelledby={`subscription-tab-${tab}`}
        className="flex flex-col gap-6"
      >
        {tab === 'ringkasan' && (
          <>
            <SetupGuide info={info} onGo={setTab} compactWhenDone />
            <CurrentMonth info={info} />
            <Comparison info={info} />
            <History info={info} />
          </>
        )}
        {tab === 'kontrak' && (
          <>
            <HelpBox>
              <p>
                Kontrak menentukan paket yang dipakai mitra mulai bulan tertentu. Kontrak baru menggantikan yang lama
                mulai bulan mulainya; bulan yang sudah dikunci tidak berubah.
              </p>
            </HelpBox>
            <ContractCard info={info} />
          </>
        )}
        {tab === 'paket' && <PlansCard info={info} />}
        {tab === 'panduan' && (
          <>
            <SetupGuide info={info} onGo={setTab} />
            <GuideTab info={info} />
          </>
        )}
      </div>
    </>
  )
}

const SHOWN_METRICS: MetricKey[] = ['nota', 'unit_laku', 'omzet', 'sales_aktif', 'kantor_aktif', 'outlet_aktif']

function CurrentMonth({ info }: { info: SubscriptionInfo }) {
  const usage = info.current

  return (
    <SectionCard
      title={
        <>
          <ReceiptText className="size-5 text-slate-500" aria-hidden />
          Bulan ini · {monthLabel(usage.month)}
        </>
      }
    >
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {SHOWN_METRICS.map((key) => (
          <Stat
            key={key}
            label={info.metrics[key].label}
            value={metricValue(info.metrics, key, usage.metrics[key] ?? 0)}
            hint={info.metrics[key].help}
          />
        ))}
      </dl>
      <details className="rounded-md bg-slate-50 px-3 py-2">
        <summary className="cursor-pointer font-medium">Apa arti angka-angka ini?</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
          <li>Angka pemakaian dihitung langsung dari nota dan akun yang dipakai bulan ini.</li>
          <li>Tagihan dihitung menurut paket di kontrak. Setiap baris menunjukkan cara hitungnya.</li>
          <li>
            Sampai akhir bulan angkanya masih bisa berubah. Tanggal 1 bulan berikutnya, angka dan tagihan dikunci.
          </li>
          <li>Tombol Unduh rincian berisi daftar nota yang dihitung, untuk dicocokkan sendiri.</li>
        </ul>
      </details>
      {usage.plan ? (
        <BillTable usage={usage} info={info} caption="Perkiraan tagihan sampai hari ini; berubah sampai akhir bulan" />
      ) : (
        <p className="text-muted-foreground">Belum ada kontrak langganan yang berlaku bulan ini.</p>
      )}
      <BreakdownButton month={usage.month} label="Unduh rincian nota bulan ini" />
    </SectionCard>
  )
}

/** The bill line by line, with how each line was counted */
function BillTable({ usage, info, caption }: { usage: MonthUsage; info: SubscriptionInfo; caption: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground">
        Paket langganan: <strong className="text-foreground">{usage.plan?.name}</strong>
        {usage.trial && ' · masa uji coba gratis'}
      </p>
      <BillLines lines={usage.lines} total={usage.amount} metrics={info.metrics} caption={caption} />
      <p className="text-sm text-muted-foreground">{caption}</p>
    </div>
  )
}

/** What this month would cost on each public plan, from its real numbers */
function Comparison({ info }: { info: SubscriptionInfo }) {
  if (info.comparison.length === 0) return null

  return (
    <SectionCard
      title={
        <>
          <Scale className="size-5 text-slate-500" aria-hidden />
          Perbandingan paket untuk bulan ini
        </>
      }
      bodyClassName="p-0"
    >
      <p className="px-4 pt-4 text-muted-foreground">
        Dihitung dari pemakaian {monthLabel(info.current.month)} sampai hari ini, dibayar bulanan, di luar biaya awal.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="bg-slate-50 text-sm text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-semibold">
                Paket
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Per bulan
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Biaya awal (sekali)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {info.comparison.map((c) => {
              const current = info.current.plan?.code === c.plan.code
              return (
                <tr key={c.plan.id} className={current ? 'bg-leaf-50' : undefined}>
                  <th scope="row" className="px-4 py-2 font-medium">
                    {c.plan.name}
                    {current && <span className="ml-2 text-sm text-leaf-800">(paket sekarang)</span>}
                    {c.plan.description && (
                      <span className="hidden text-sm font-normal text-muted-foreground sm:block">
                        {c.plan.description}
                      </span>
                    )}
                  </th>
                  <td className="px-4 py-2 text-right font-semibold whitespace-nowrap">
                    {formatCurrency(c.monthly + c.yearly_per_month)}
                    {c.yearly_per_month > 0 && (
                      <span className="block text-sm font-normal whitespace-normal text-muted-foreground">
                        termasuk {formatCurrency(c.yearly_per_month)} dari biaya tahunan
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {c.one_time > 0 ? formatCurrency(c.one_time) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </SectionCard>
  )
}

function History({ info }: { info: SubscriptionInfo }) {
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
                Unit laku
              </th>
              <th scope="col" className="px-4 py-2 font-semibold">
                Paket
              </th>
              <th scope="col" className="px-4 py-2 text-right font-semibold">
                Tagihan
              </th>
              <th scope="col" className="px-4 py-2 font-semibold">
                Status
              </th>
              <th scope="col" className="px-4 py-2 font-semibold">
                <span className="sr-only">Rincian</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {info.months.map((m, i) => (
              <tr key={m.month}>
                <th scope="row" className="px-4 py-2 font-medium whitespace-nowrap">
                  {monthLabel(m.month)}
                </th>
                <td className="px-4 py-2 text-right">{metricValue(info.metrics, 'nota', m.nota_count)}</td>
                <td className="px-4 py-2 text-right">{metricValue(info.metrics, 'unit_laku', m.unit_count)}</td>
                <td className="px-4 py-2">
                  {m.plan?.name ?? '—'}
                  {m.trial && <span className="block text-sm text-muted-foreground">uji coba gratis</span>}
                </td>
                <td className="px-4 py-2 text-right font-semibold">{m.plan ? formatCurrency(m.amount) : '—'}</td>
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
                <td className="px-4 py-2">
                  <BreakdownButton
                    month={m.month}
                    label="Rincian"
                    ariaLabel={`Unduh rincian nota ${monthLabel(m.month)}`}
                    compact
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  )
}
