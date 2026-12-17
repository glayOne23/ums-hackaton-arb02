import { CreditCard, Lock, ReceiptText, Scale } from 'lucide-react'
import { ErrorState } from '@/components/common/ErrorState'
import { PageHeader } from '@/components/common/PageHeader'
import { SectionCard } from '@/components/common/SectionCard'
import { formatCurrency, formatDate } from '@/lib/format'
import { monthLabel } from '@/lib/month'
import { type MetricKey, type MonthUsage, type SubscriptionInfo, useSubscription } from '../api'
import { ContractCard } from './ContractCard'
import { PlansCard } from './PlansCard'
import { lineDetail, metricValue } from '../format'
import { BreakdownButton, Stat } from './shared'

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
      ) : (
        <>
          <CurrentMonth info={info.data} />
          <ContractCard info={info.data} />
          <Comparison info={info.data} />
          <History info={info.data} />
          {info.data.can_manage && <PlansCard info={info.data} />}
        </>
      )}
    </div>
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
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <tbody className="divide-y divide-border">
          {usage.lines.map((line, i) => {
            const detail = lineDetail(line, info.metrics)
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
            <td className="py-2 text-right text-2xl font-bold text-leaf-800">{formatCurrency(usage.amount)}</td>
          </tr>
        </tbody>
      </table>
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
