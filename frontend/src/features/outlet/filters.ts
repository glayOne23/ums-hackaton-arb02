import type { OutletFilters, OutletStatusFilter, SaleModeValue } from './types'

const SALE_MODES: SaleModeValue[] = ['consignment', 'cash', 'credit']
const STATUSES: OutletStatusFilter[] = ['inactive', 'all', 'deleted']

/** Outlet list and outlet map filters from the URL, so the back button and shared links keep them. */
export function parseOutletFilters(search: Record<string, unknown>): OutletFilters {
  const text = (key: string) =>
    typeof search[key] === 'string' && search[key] !== '' ? (search[key] as string) : undefined
  const page = Number(search.page)

  return {
    search: text('search'),
    region_id: text('region_id'),
    outlet_type_id: text('outlet_type_id'),
    sale_mode: SALE_MODES.find((mode) => mode === search.sale_mode),
    // "none" = outlets without sales; otherwise a user id (numbers come back from the URL as numbers)
    sales_user_id: /^(none|\d+)$/.test(String(search.sales_user_id ?? '')) ? String(search.sales_user_id) : undefined,
    status: STATUSES.find((status) => status === search.status),
    page: Number.isInteger(page) && page > 1 ? page : undefined,
  }
}
