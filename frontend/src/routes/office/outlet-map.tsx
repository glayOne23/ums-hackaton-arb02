import { createFileRoute } from '@tanstack/react-router'
import { useCallback } from 'react'
import { PermissionGate } from '@/components/common/PermissionGate'
import { OutletMapView } from '@/features/outlet/components/OutletMapView'
import { parseOutletFilters } from '@/features/outlet/filters'
import type { OutletFilters } from '@/features/outlet/types'

export interface OutletMapSearch extends Omit<OutletFilters, 'page'> {
  /** An outlet to open on the map (link from the outlet profile) */
  focus?: string
}

/** OT-08: where the outlets are. Filters live in the URL like the outlet list. */
function parseSearch(search: Record<string, unknown>): OutletMapSearch {
  const { page: _page, ...filters } = parseOutletFilters(search)
  return {
    ...filters,
    // The trash is not on the map
    status: filters.status === 'deleted' ? undefined : filters.status,
    focus: typeof search.focus === 'string' && search.focus !== '' ? search.focus : undefined,
  }
}

export const Route = createFileRoute('/office/outlet-map')({
  validateSearch: parseSearch,
  component: OutletMapPage,
})

function OutletMapPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const onFiltersChange = useCallback(
    (next: OutletFilters) => {
      const { page: _page, ...filters } = next
      navigate({ search: filters, replace: true })
    },
    [navigate],
  )

  return (
    <PermissionGate permission="outlet.view_all">
      <OutletMapView filters={search} focus={search.focus} onFiltersChange={onFiltersChange} />
    </PermissionGate>
  )
}
