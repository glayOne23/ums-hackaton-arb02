import { Layers, Plus } from 'lucide-react'
import { useState } from 'react'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import { type Plan, type SubscriptionInfo } from '../api'
import { componentText, sortPlans } from '../format'
import { HelpBox } from './guide'
import { PlanForm } from './PlanForm'
import { PlanLimits } from './shared'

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
      {!editing && (
        <HelpBox>
          <p>
            Setiap paket adalah daftar komponen harga, dipakai bersama oleh semua mitra. Mengubah paket membuat versi
            baru; kontrak yang sudah ada tetap memakai versinya.
          </p>
          <p>Harga untuk satu mitra saja cukup diisi di kontrak (harga khusus), tanpa mengubah paket.</p>
        </HelpBox>
      )}
      {editing ? (
        <PlanForm info={info} source={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {sortPlans(info.plans).map((plan) => (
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
