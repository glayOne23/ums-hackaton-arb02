import { createFileRoute } from '@tanstack/react-router'
import { PermissionGate } from '@/components/common/PermissionGate'
import { SubscriptionView } from '@/features/subscription/components/SubscriptionView'

// W15 — Langganan: usage by nota and units, the bill, and the tariff (developer team)
export const Route = createFileRoute('/office/subscription')({
  component: () => (
    <PermissionGate permission="subscription.view">
      <SubscriptionView />
    </PermissionGate>
  ),
})
