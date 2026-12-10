import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { PermissionGate } from '@/components/common/PermissionGate'
import { OutletList } from '@/features/outlet/components/OutletList'
import { parseOutletFilters } from '@/features/outlet/filters'
import type { OutletFilters } from '@/features/outlet/types'

export const Route = createFileRoute('/office/outlets/')({
  validateSearch: parseOutletFilters,
  component: OutletsPage,
})

function OutletsPage() {
  const filters = Route.useSearch()
  const navigate = Route.useNavigate()
  const onFiltersChange = useCallback((next: OutletFilters) => navigate({ search: next, replace: true }), [navigate])

  return (
    <PermissionGate permission="outlet.view">
      <OutletList filters={filters} onFiltersChange={onFiltersChange} />
    </PermissionGate>
  )
}
