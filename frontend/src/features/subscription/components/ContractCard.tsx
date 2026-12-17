import { FileSignature } from 'lucide-react'
import { useState } from 'react'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import { monthLabel } from '@/lib/month'
import { cn } from '@/lib/utils'
import { usageLevel, usageText } from '../accounts'
import { type Contract, type SubscriptionInfo } from '../api'
import { componentText } from '../format'
import { ContractForm } from './ContractForm'
import { PlanLimits } from './shared'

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
          <Button className="self-start" onClick={() => setEditing(true)}>
            {info.contracts.length === 0 ? 'Buat kontrak' : 'Atur kontrak baru'}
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
