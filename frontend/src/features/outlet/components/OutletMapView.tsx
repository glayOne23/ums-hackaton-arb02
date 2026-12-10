import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronDown, List, MapPinned, MapPinOff, Pencil } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorState } from '@/components/common/ErrorState'
import { PageHeader } from '@/components/common/PageHeader'
import { createMap, L } from '@/components/common/map/leaflet'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'
import { directionsLink } from '@/lib/geo'
import { usePermission } from '@/stores/session'
import { useOutletMap } from '../api'
import { type MapOutlet, type OutletFilters, SALE_MODES, type SaleModeValue } from '../types'
import { OutletFilterBar } from './OutletFilterBar'

interface Props {
  filters: Omit<OutletFilters, 'page'> & { focus?: string }
  /** Outlet to open (from the profile's "Lihat di Peta outlet") */
  focus?: string
  onFiltersChange: (next: OutletFilters) => void
}

/** Marker colour per sale mode; inactive outlets are grey. Same order as the legend. */
const COLORS: Record<SaleModeValue, string> = {
  consignment: '#15803d',
  cash: '#1d4ed8',
  credit: '#b45309',
}
const INACTIVE = '#78716c'

function dotIcon(color: string, focused = false) {
  const size = focused ? 26 : 20
  return L.divIcon({
    className: 'sigap-pin',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 0 0 1px rgb(0 0 0 / .35),0 1px 3px rgb(0 0 0 / .4)"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    tooltipAnchor: [size / 2, 0],
  })
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

function popupHtml(o: MapOutlet): string {
  const mode = SALE_MODES.find((m) => m.value === o.sale_mode)?.label ?? o.sale_mode
  const place = [o.district, o.region].filter(Boolean).join(', ')
  const lines = [
    `<p style="font-weight:600;font-size:1rem;margin:0">${escape(o.name)}</p>`,
    `<p style="margin:0;color:var(--muted-foreground)">${escape(o.code)} · ${escape(o.outlet_type ?? '')} · ${escape(mode)}${o.is_active ? '' : ' · <strong>Nonaktif</strong>'}</p>`,
    o.address ? `<p style="margin:6px 0 0">${escape(o.address)}</p>` : '',
    place ? `<p style="margin:0">${escape(place)}</p>` : '',
    `<p style="margin:6px 0 0">Sales: ${o.sales.length ? escape(o.sales.join(', ')) : '<em>belum ada</em>'}</p>`,
    `<p style="margin:10px 0 0;display:flex;gap:14px;flex-wrap:wrap">` +
      `<a href="/office/outlets/${encodeURIComponent(o.id)}" data-outlet="${escape(o.id)}" style="font-weight:600;color:var(--link)">Buka profil</a>` +
      `<a href="${directionsLink(o)}" target="_blank" rel="noreferrer" style="color:var(--link)">Petunjuk arah ↗</a></p>`,
  ]
  return lines.join('')
}

/**
 * OT-08 — outlet map for the office: every outlet with a point as a dot
 * coloured by sale mode, the same filters as the outlet list, a popup with
 * the outlet and its sales, and the outlets still missing a point.
 */
export function OutletMapView({ filters, focus, onFiltersChange }: Props) {
  const { focus: _focus, ...query } = filters
  const data = useOutletMap(query)
  const navigate = useNavigate()
  const canManage = usePermission('outlet.manage')

  const element = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.FeatureGroup | null>(null)
  const markers = useRef(new Map<string, L.Marker>())
  const [showMissing, setShowMissing] = useState(false)

  useEffect(() => {
    if (!element.current) return
    const created = createMap(element.current, { zoom: 11 })
    layer.current = L.featureGroup().addTo(created)
    // Popup links are plain HTML: open the profile inside the app instead of reloading the page
    created.on('popupopen', (event: L.PopupEvent) => {
      const link = event.popup.getElement()?.querySelector<HTMLAnchorElement>('a[data-outlet]')
      link?.addEventListener('click', (click) => {
        if (click.ctrlKey || click.metaKey || click.shiftKey || click.button !== 0) return
        click.preventDefault()
        void navigate({ to: '/office/outlets/$outletId', params: { outletId: link.dataset.outlet ?? '' } })
      })
    })
    map.current = created
    const placed = markers.current
    return () => {
      created.remove()
      map.current = null
      layer.current = null
      placed.clear()
    }
  }, [navigate])

  const outlets = data.data?.outlets
  // Draw the dots again when the list changes, and fit the view to them
  useEffect(() => {
    const current = map.current
    const group = layer.current
    if (!current || !group || !outlets) return

    group.clearLayers()
    markers.current.clear()
    for (const o of outlets) {
      const color = o.is_active ? COLORS[o.sale_mode] : INACTIVE
      const marker = L.marker([o.latitude, o.longitude], {
        icon: dotIcon(color, o.id === focus),
        title: o.name,
        alt: o.name,
        keyboard: true,
        riseOnHover: true,
        zIndexOffset: o.id === focus ? 1000 : 0,
      })
        .bindTooltip(escape(o.name), { direction: 'right', offset: [4, 0] })
        .bindPopup(popupHtml(o), { maxWidth: 280, minWidth: 220 })
      group.addLayer(marker)
      markers.current.set(o.id, marker)
    }

    const focused = focus ? markers.current.get(focus) : undefined
    if (focused) {
      current.setView(focused.getLatLng(), 17)
      focused.openPopup()
    } else if (outlets.length > 0) {
      current.fitBounds(group.getBounds(), { padding: [40, 40], maxZoom: 16 })
    }
  }, [outlets, focus])

  const counts = useMemo(() => {
    const result: Record<SaleModeValue | 'inactive', number> = { consignment: 0, cash: 0, credit: 0, inactive: 0 }
    for (const o of outlets ?? []) result[o.is_active ? o.sale_mode : 'inactive'] += 1
    return result
  }, [outlets])

  const missing = data.data?.without_location

  return (
    <section className="flex flex-col gap-5 pb-24 sm:pb-0">
      <PageHeader
        icon={MapPinned}
        title="Peta outlet"
        description={
          data.data && (
            <>
              {formatNumber(data.data.outlets.length)} outlet di peta
              {missing && missing.count > 0 && <> · {formatNumber(missing.count)} belum punya titik lokasi</>}
            </>
          )
        }
        actions={
          <Button variant="outline" asChild>
            <Link to="/office/outlets">
              <List aria-hidden />
              Daftar outlet
            </Link>
          </Button>
        }
      />

      <OutletFilterBar filters={query} onChange={onFiltersChange} hideDeleted />

      {data.isError && <ErrorState message={data.error.message} onRetry={() => data.refetch()} />}

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-card sm:p-4">
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm" aria-label="Keterangan warna">
          {SALE_MODES.map((mode) => (
            <Legend key={mode.value} color={COLORS[mode.value]} label={mode.label} count={counts[mode.value]} />
          ))}
          {counts.inactive > 0 && <Legend color={INACTIVE} label="Nonaktif" count={counts.inactive} />}
        </ul>
        <div className="relative">
          <div
            ref={element}
            className="h-[62vh] min-h-96 w-full overflow-hidden rounded-md border border-border"
            role="region"
            aria-label="Peta sebaran outlet"
            aria-busy={data.isFetching}
          />
          {data.data && data.data.outlets.length === 0 && (
            <p className="absolute inset-x-0 top-1/2 z-[1] mx-auto w-fit max-w-[90%] -translate-y-1/2 rounded-md bg-card/95 px-4 py-3 text-center shadow-card">
              Belum ada outlet dengan titik lokasi untuk filter ini.
            </p>
          )}
        </div>
      </div>

      {missing && missing.count > 0 && (
        <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 text-left"
            aria-expanded={showMissing}
            aria-controls="missing-location"
            onClick={() => setShowMissing((open) => !open)}
          >
            <span className="flex items-center gap-2 text-lg font-semibold">
              <MapPinOff className="size-5 text-warning" aria-hidden />
              Belum punya titik lokasi ({formatNumber(missing.count)})
            </span>
            <ChevronDown
              className={`size-5 shrink-0 transition-transform ${showMissing ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {showMissing && (
            <div id="missing-location" className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Outlet ini tidak tampil di peta. Tetapkan titiknya lewat Ubah data, atau minta sales menandai saat
                berkunjung.
              </p>
              <ul className="flex flex-col">
                {missing.items.map((o) => (
                  <li
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2 first:border-t-0"
                  >
                    <span>
                      <Link
                        to="/office/outlets/$outletId"
                        params={{ outletId: o.id }}
                        className="font-medium text-link underline-offset-2 hover:underline"
                      >
                        {o.name}
                      </Link>{' '}
                      <span className="text-sm text-muted-foreground">
                        · {o.code} · {[o.district, o.region].filter(Boolean).join(', ')}
                      </span>
                    </span>
                    {canManage && (
                      <Button variant="ghost" size="sm" asChild>
                        <Link to="/office/outlets/$outletId/edit" params={{ outletId: o.id }}>
                          <Pencil aria-hidden />
                          Tetapkan titik
                        </Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {missing.count > missing.items.length && (
                <p className="text-sm text-muted-foreground">
                  Menampilkan {formatNumber(missing.items.length)} dari {formatNumber(missing.count)}. Persempit dengan
                  filter di atas.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </section>
  )
}

function Legend({ color, label, count }: { color: string; label: string; count: number }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className="inline-block size-3.5 rounded-full ring-2 ring-white"
        style={{ background: color, boxShadow: '0 0 0 3px rgb(0 0 0 / .2)' }}
        aria-hidden
      />
      {label} <span className="text-muted-foreground tabular-nums">({formatNumber(count)})</span>
    </li>
  )
}
