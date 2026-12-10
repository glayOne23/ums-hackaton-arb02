import { useNavigate } from '@tanstack/react-router'
import { LocateFixed, MapPinOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createMap, L } from '@/components/common/map/leaflet'
import { Button } from '@/components/ui/button'
import { directionsLink } from '@/lib/geo'
import type { TaskReason } from '../calc'
import type { PackageOutlet } from '../types'

interface Props {
  /** The outlets the list shows now (same saringan and search) */
  outlets: PackageOutlet[]
  reasons: Map<string, TaskReason[]>
  visited: Set<string>
}

/** Dot colour: on today's tasks, done today, or the rest. Same order as the legend. */
const COLORS = { todo: '#b91c1c', done: '#15803d', other: '#1d4ed8' } as const
type Kind = keyof typeof COLORS

const REASON_TEXT: Record<TaskReason, string> = {
  visit: 'jadwal kunjungan',
  bill: 'tagih',
  expiry: 'barang dekat kedaluwarsa',
}

function dotIcon(color: string) {
  return L.divIcon({
    className: 'sigap-pin',
    html: `<span style="display:block;width:22px;height:22px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 0 0 1px rgb(0 0 0 / .35),0 1px 3px rgb(0 0 0 / .4)"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -11],
  })
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

function popupHtml(
  o: PackageOutlet & { location: NonNullable<PackageOutlet['location']> },
  kind: Kind,
  why: TaskReason[],
) {
  const status =
    kind === 'done'
      ? 'Sudah dikunjungi hari ini'
      : kind === 'todo'
        ? `Tugas hari ini: ${why.map((r) => REASON_TEXT[r]).join(', ')}`
        : 'Tidak ada tugas hari ini'
  const open = o.sale_mode.value === 'consignment' ? 'Mulai kunjungan' : 'Buka penjualan'
  return [
    `<p style="font-weight:600;font-size:1rem;margin:0">${escape(o.name)}</p>`,
    `<p style="margin:0;color:var(--muted-foreground)">${escape([o.outlet_type, o.sale_mode.label].filter(Boolean).join(' · '))}</p>`,
    o.address ? `<p style="margin:6px 0 0">${escape(o.address)}</p>` : '',
    `<p style="margin:6px 0 0">${escape(status)}</p>`,
    `<p style="margin:10px 0 0;display:flex;gap:16px;flex-wrap:wrap">` +
      `<a href="#" data-outlet="${escape(o.id)}" data-mode="${escape(o.sale_mode.value)}" style="font-weight:600;color:var(--link)">${open}</a>` +
      `<a href="${directionsLink(o.location)}" target="_blank" rel="noreferrer" style="color:var(--link)">Petunjuk arah ↗</a></p>`,
  ].join('')
}

/**
 * The sales' own outlets on a map, from the work package already on the
 * phone (the map tiles still need a signal). A dot opens the outlet's
 * details, the visit, and directions in Google Maps. "Posisi saya" shows
 * where the phone is.
 */
export default function FieldOutletMap({ outlets, reasons, visited }: Props) {
  const navigate = useNavigate()
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.FeatureGroup | null>(null)
  const me = useRef<L.LayerGroup | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)

  useEffect(() => {
    if (!element.current) return
    const created = createMap(element.current, { zoom: 11 })
    layer.current = L.featureGroup().addTo(created)
    me.current = L.layerGroup().addTo(created)
    // Popup links are plain HTML: open the visit inside the app
    created.on('popupopen', (event: L.PopupEvent) => {
      const link = event.popup.getElement()?.querySelector<HTMLAnchorElement>('a[data-outlet]')
      link?.addEventListener('click', (click) => {
        click.preventDefault()
        const outletId = link.dataset.outlet ?? ''
        void navigate(
          link.dataset.mode === 'consignment'
            ? { to: '/field/visit/$outletId', params: { outletId } }
            : { to: '/field/sale/$outletId', params: { outletId } },
        )
      })
    })
    map.current = created
    return () => {
      created.remove()
      map.current = null
      layer.current = null
      me.current = null
    }
  }, [navigate])

  const placed = outlets.filter((o): o is PackageOutlet & { location: NonNullable<PackageOutlet['location']> } =>
    Boolean(o.location),
  )
  const missing = outlets.length - placed.length
  const items = placed.map((o) => {
    const why = reasons.get(o.id) ?? []
    const kind: Kind = visited.has(o.id) ? 'done' : why.length > 0 ? 'todo' : 'other'
    return { o, why, kind }
  })
  // Redraw (and refit the view) only when the dots change, not on every render
  const signature = items.map(({ o, kind }) => `${o.id}:${kind}`).join(',')
  const latest = useRef(items)
  useEffect(() => {
    latest.current = items
  })

  useEffect(() => {
    const current = map.current
    const group = layer.current
    if (!current || !group) return
    group.clearLayers()
    const shown = latest.current
    for (const { o, why, kind } of shown) {
      L.marker([o.location.latitude, o.location.longitude], {
        icon: dotIcon(COLORS[kind]),
        title: o.name,
        alt: o.name,
        keyboard: true,
        zIndexOffset: kind === 'todo' ? 500 : 0,
      })
        .bindPopup(popupHtml(o, kind, why), { maxWidth: 260, minWidth: 200 })
        .addTo(group)
    }
    if (shown.length > 0) current.fitBounds(group.getBounds(), { padding: [32, 32], maxZoom: 16 })
  }, [signature])

  function locate() {
    if (!navigator.geolocation) {
      setLocateError('HP ini tidak bisa membaca lokasi.')
      return
    }
    setLocating(true)
    setLocateError(null)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        const current = map.current
        const mine = me.current
        if (!current || !mine) return
        const here: L.LatLngTuple = [position.coords.latitude, position.coords.longitude]
        mine.clearLayers()
        L.circle(here, { radius: position.coords.accuracy, color: '#2563eb', weight: 1, fillOpacity: 0.12 }).addTo(mine)
        L.circleMarker(here, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 })
          .bindTooltip('Posisi saya')
          .addTo(mine)
        current.setView(here, Math.max(current.getZoom(), 14))
      },
      (error) => {
        setLocating(false)
        setLocateError(
          error.code === error.PERMISSION_DENIED
            ? 'Izin lokasi ditolak. Izinkan lokasi untuk SIGAP di pengaturan browser.'
            : 'Lokasi belum terbaca. Coba lagi di tempat terbuka.',
        )
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  const count = (kind: Kind) => items.filter((i) => i.kind === kind).length

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" aria-label="Arti warna">
        <Legend color={COLORS.todo}>Tugas hari ini ({count('todo')})</Legend>
        <Legend color={COLORS.done}>Sudah dikunjungi ({count('done')})</Legend>
        <Legend color={COLORS.other}>Lainnya ({count('other')})</Legend>
      </div>
      <div className="relative">
        <div
          ref={element}
          className="h-[60dvh] min-h-80 w-full overflow-hidden rounded-lg border border-border"
          role="region"
          aria-label="Peta outlet saya"
        />
        <Button
          type="button"
          variant="outline"
          className="absolute bottom-8 right-3 z-[500] bg-card shadow-card"
          onClick={locate}
          disabled={locating}
        >
          <LocateFixed aria-hidden />
          {locating ? 'Mencari…' : 'Posisi saya'}
        </Button>
      </div>
      {locateError && <p className="text-danger-text">{locateError}</p>}
      {missing > 0 && (
        <p className="flex items-start gap-2 text-muted-foreground">
          <MapPinOff className="mt-0.5 size-5 shrink-0" aria-hidden />
          {missing} outlet belum punya titik lokasi, jadi tidak ada di peta. Minta admin kantor menambahkannya.
        </p>
      )}
    </div>
  )
}

function Legend({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="size-3 rounded-full border-2 border-white"
        style={{ background: color, boxShadow: '0 0 0 1px rgb(0 0 0 / .35)' }}
      />
      {children}
    </span>
  )
}
