import { Link } from '@tanstack/react-router'
import { CircleAlert, ExternalLink, Map as MapIcon, MapPin, Navigation, Pencil } from 'lucide-react'
import { PointMap } from '@/components/common/map/PointMap'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/lib/format'
import { directionsLink, formatPoint, googleMapsLink, inIndonesia, LOCATION_SOURCE_LABELS } from '@/lib/geo'
import { usePermission } from '@/stores/session'
import type { Outlet } from '../types'

/** OT-08 on the outlet profile: the point on a small map, how it was set, and links to navigate. */
export function OutletLocationCard({ outlet }: { outlet: Outlet }) {
  const canManage = usePermission('outlet.manage')
  const canSeeMap = usePermission('outlet.view_all')
  const location = outlet.location

  return (
    <section
      aria-labelledby="location-title"
      className="flex flex-col gap-4 rounded-lg border border-border bg-card shadow-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="location-title" className="flex items-center gap-2 text-lg font-semibold">
          <MapPin className="size-5 text-leaf-700" aria-hidden />
          Titik lokasi
        </h2>
        {location && canSeeMap && (
          <Button variant="outline" asChild>
            <Link to="/office/outlet-map" search={{ focus: outlet.id }}>
              <MapIcon aria-hidden />
              Lihat di Peta outlet
            </Link>
          </Button>
        )}
      </div>

      {location ? (
        <>
          <PointMap point={location} label={outlet.name} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="tabular-nums">{formatPoint(location)}</span>
            <span className="text-muted-foreground">
              {location.source ? LOCATION_SOURCE_LABELS[location.source] : 'Sumber tidak dicatat'}
              {location.accuracy_m !== null && ` · akurasi ±${location.accuracy_m} m`}
              {location.updated_at && ` · ${formatDate(new Date(location.updated_at))}`}
            </span>
          </div>
          {!inIndonesia(location) && (
            <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-text">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              Titik ini di luar Indonesia. Periksa lagi di Ubah data.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href={directionsLink(location)} target="_blank" rel="noreferrer">
                <Navigation aria-hidden />
                Petunjuk arah
              </a>
            </Button>
            <Button variant="ghost" asChild>
              <a href={googleMapsLink(location)} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                Buka di Google Maps
              </a>
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground">
            Outlet ini belum punya titik lokasi, jadi belum muncul di Peta outlet.
          </p>
          {canManage && (
            <Button variant="outline" asChild>
              <Link to="/office/outlets/$outletId/edit" params={{ outletId: outlet.id }}>
                <Pencil aria-hidden />
                Tetapkan titik
              </Link>
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
