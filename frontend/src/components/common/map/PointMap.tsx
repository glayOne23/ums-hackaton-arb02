import { useEffect, useRef } from 'react'
import type { GeoPoint } from '@/lib/geo'
import { cn } from '@/lib/utils'
import { createMap, L, pinIcon, toLatLng } from './leaflet'

/** OT-08: one point on a small map (outlet profile, proposal check). */
export function PointMap({ point, label, className }: { point: GeoPoint; label: string; className?: string }) {
  const element = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)

  useEffect(() => {
    if (!element.current) return
    const created = createMap(element.current, { zoom: 17, wheelAfterFocus: true })
    map.current = created
    return () => {
      created.remove()
      map.current = null
      marker.current = null
    }
  }, [])

  const { latitude, longitude } = point
  useEffect(() => {
    if (!map.current) return
    const at = toLatLng({ latitude, longitude })
    if (marker.current) marker.current.setLatLng(at)
    else marker.current = L.marker(at, { icon: pinIcon(), title: label, alt: label }).addTo(map.current)
    marker.current.options.title = label
    map.current.setView(at, map.current.getZoom())
  }, [latitude, longitude, label])

  return (
    <div
      ref={element}
      className={cn('h-56 w-full overflow-hidden rounded-md border border-border', className)}
      role="img"
      aria-label={`Peta: ${label}`}
    />
  )
}
