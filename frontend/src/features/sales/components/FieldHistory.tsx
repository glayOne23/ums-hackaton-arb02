import { Link, useNavigate } from '@tanstack/react-router'
import { addDays, format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import {
  Ban,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  History,
  PencilLine,
  Replace,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { ErrorState } from '@/components/common/ErrorState'
import { StatusChip } from '@/components/common/StatusChip'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StockRequestStatusChip } from '@/features/inventory/components/StockRequestStatusChip'
import { useStockRequests } from '@/features/inventory/api'
import { formatCurrency, formatNumber, formatTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useReceipts, useTransactions } from '../api'
import { sumMoney, yesterday } from '../calc'
import type { Transaction } from '../types'

const DAY = 'yyyy-MM-dd'

/**
 * Riwayat — what the sales did on one day: visits and sales (with what sold,
 * was taken back, refilled, and paid), notas still waiting for a signal, and
 * requests to the warehouse. Opens on yesterday; any day can be picked.
 */
export function FieldHistory({ date }: { date: string }) {
  const navigate = useNavigate()
  const [today] = useState(() => format(new Date(), DAY))
  const day = parseISO(date)
  const go = (next: string) => void navigate({ to: '/field/history', search: { date: next }, replace: true })

  const transactions = useTransactions({ from: date, to: date, per_page: 100 })
  const requests = useStockRequests('all')
  const receipts = useReceipts() ?? []

  const rows = transactions.data?.data ?? []
  // Oldest first: the day read in the order it happened
  const ordered = [...rows].sort((a, b) => a.transacted_at.localeCompare(b.transacted_at))
  const counted = rows.filter((t) => t.status.value === 'active')
  const outlets = new Set(counted.map((t) => t.outlet?.id)).size
  const sold = sumMoney(counted.map((t) => t.total))
  const paid = sumMoney(counted.map((t) => t.paid_now ?? 0))
  const waiting = receipts.filter((r) => r.status !== 'sent' && format(new Date(r.created_at), DAY) === date)
  const dayRequests = (requests.data ?? []).filter((r) => format(new Date(r.created_at), DAY) === date)

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold tracking-tight">Riwayat</h1>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-card">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="Hari sebelumnya"
            onClick={() => go(format(addDays(day, -1), DAY))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Input
            type="date"
            aria-label="Tanggal"
            className="h-12 flex-1 text-base"
            value={date}
            max={today}
            onChange={(event) => event.target.value && go(event.target.value)}
          />
          <Button
            variant="outline"
            size="icon"
            className="size-12"
            aria-label="Hari berikutnya"
            disabled={date >= today}
            onClick={() => go(format(addDays(day, 1), DAY))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Pilih cepat">
          <QuickDay active={date === yesterday()} onClick={() => go(yesterday())}>
            Kemarin
          </QuickDay>
          <QuickDay active={date === today} onClick={() => go(today)}>
            Hari ini
          </QuickDay>
        </div>
        <p className="text-lg font-semibold">{format(day, 'EEEE, d MMMM yyyy', { locale: id })}</p>
      </div>

      {transactions.isPending ? (
        <div className="h-40 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-busy="true" />
      ) : transactions.isError ? (
        <ErrorState
          message={`Riwayat butuh sinyal. ${transactions.error.message}`}
          onRetry={() => transactions.refetch()}
        />
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-2">
            <Stat label="Outlet dikunjungi" value={formatNumber(outlets)} />
            <Stat label="Penjualan" value={formatCurrency(sold)} />
            <Stat label="Uang diterima" value={formatCurrency(paid)} />
          </dl>

          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">Kunjungan & penjualan</h2>
            {ordered.length === 0 && waiting.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card px-4 py-8 text-center shadow-card">
                <History className="size-10 text-muted-foreground" aria-hidden />
                <p>Tidak ada kunjungan atau penjualan di tanggal ini.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {waiting.map((r) => (
                  <li key={r.client_uuid}>
                    <Link
                      to="/field/receipt/$clientUuid"
                      params={{ clientUuid: r.client_uuid }}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 shadow-card active:bg-accent"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium wrap-break-word">{r.outlet.name}</span>
                        <span className="block text-muted-foreground">
                          {formatTime(new Date(r.created_at))} · {formatCurrency(r.total)}
                        </span>
                      </span>
                      {r.status === 'failed' ? (
                        <StatusChip variant="danger" icon={TriangleAlert}>
                          Gagal terkirim
                        </StatusChip>
                      ) : (
                        <StatusChip variant="info" icon={CloudOff}>
                          Menunggu sinyal
                        </StatusChip>
                      )}
                    </Link>
                  </li>
                ))}
                {ordered.map((t) => (
                  <HistoryRow key={t.id} transaction={t} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Permintaan ke gudang</h2>
        {requests.isPending ? (
          <div className="h-16 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" aria-busy="true" />
        ) : dayRequests.length === 0 ? (
          <p className="text-muted-foreground">Tidak ada permintaan di tanggal ini.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {dayRequests.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3 shadow-card">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    {r.number} · {formatTime(new Date(r.created_at))}
                  </span>
                  <StockRequestStatusChip status={r.status} />
                </span>
                {r.items.map((item) => (
                  <span key={item.id} className="flex justify-between gap-3">
                    <span>{item.product.name}</span>
                    <span className="tabular-nums">
                      {item.issued_qty !== null && item.issued_qty !== item.requested_qty
                        ? `${item.issued_qty} dari ${item.requested_qty}`
                        : item.requested_qty}
                    </span>
                  </span>
                ))}
                {r.warehouse_note && <span className="text-sm text-muted-foreground">Gudang: {r.warehouse_note}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

/** One nota of the day; tap to see the products. */
function HistoryRow({ transaction: t }: { transaction: Transaction }) {
  const [open, setOpen] = useState(false)
  const items = (t.items ?? []).filter((i) => i.sold_qty + i.withdrawn_qty + i.refill_qty > 0)
  const soldQty = (t.items ?? []).reduce((sum, i) => sum + i.sold_qty, 0)

  return (
    <li className="flex flex-col rounded-lg border border-border bg-card shadow-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-start justify-between gap-3 rounded-lg p-3 text-left active:bg-accent"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-semibold wrap-break-word">{t.outlet?.name}</span>
          <span className="text-muted-foreground">
            {formatTime(new Date(t.transacted_at))} · {t.type.label} · {t.number}
          </span>
          <span>
            {soldQty > 0 ? `Laku ${formatNumber(soldQty)} · ${formatCurrency(t.total)}` : 'Tidak ada yang laku'}
            {(t.paid_now ?? 0) > 0 && ` · dibayar ${formatCurrency(t.paid_now ?? 0)}`}
          </span>
          {t.status.value !== 'active' && (
            <StatusChip
              variant={t.status.value === 'void' ? 'danger' : 'neutral'}
              icon={t.status.value === 'void' ? Ban : Replace}
              className="self-start"
            >
              {t.status.label}
            </StatusChip>
          )}
        </span>
        <ChevronDown className={cn('mt-1 size-5 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-border p-3">
          {items.length === 0 ? (
            <p className="text-muted-foreground">Tidak ada barang yang laku, ditarik, atau diisi.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {items.map((i) => (
                <li key={i.id} className="flex flex-col">
                  <span>{i.product_name}</span>
                  <span className="text-sm text-muted-foreground">
                    {[
                      i.sold_qty > 0 && `laku ${i.sold_qty}`,
                      i.withdrawn_qty > 0 && `tarik ${i.withdrawn_qty}`,
                      i.refill_qty > 0 && `isi ${i.refill_qty}`,
                      i.closing_qty !== null && `stok akhir ${i.closing_qty}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {t.invoice && (
            <p className="text-muted-foreground">
              Tagihan {t.invoice.number}: {t.invoice.status.label}
              {t.invoice.status.value !== 'paid' &&
                `, jatuh tempo ${format(parseISO(t.invoice.due_date), 'd MMM', { locale: id })}`}
            </p>
          )}
          {t.status.value === 'active' && (
            <Button asChild variant="ghost" className="self-start text-leaf-700">
              <Link to="/field/fix/$transactionId" params={{ transactionId: t.id }}>
                <PencilLine aria-hidden />
                Perbaiki
              </Link>
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3 shadow-card">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums wrap-break-word">{value}</dd>
    </div>
  )
}

function QuickDay({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn('h-11 rounded-full border px-4 text-base', active ? 'choice-on' : 'choice shadow-card')}
    >
      {children}
    </button>
  )
}
