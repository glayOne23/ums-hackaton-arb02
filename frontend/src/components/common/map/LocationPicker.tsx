import { CircleAlert, Crosshair, ExternalLink, LoaderCircle, MapPin, Trash2 } from 'lucide-react'
import { type ClipboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  formatCoordinate,
  type GeoPoint,
  googleMapsLink,
  inIndonesia,
  LOCATION_SOURCE_LABELS,
  type LocationSource,
  draftProblem,
  parseCoordinate,
  parsePoint,
  roundCoordinate,
} from '@/lib/geo'
import { createMap, L, pinIcon, toLatLng } from './leaflet'

export interface LocationValue extends GeoPoint {
  source: LocationSource
  /** GPS only: how far off the point may be, in metres */
  accuracy_m: number | null
}

interface Props {
  value: LocationValue | null
  onChange: (value: LocationValue | null) => void
  /** True while the typed coordinates cannot be read, so the form can hold back saving */
  onDraftInvalid?: (invalid: boolean) => void
  /** Error from the form or the server */
  error?: string
}

/** GPS this far off or worse is likely indoors or a network guess: ask to check the pin. */
const POOR_ACCURACY_M = 100

const GEO_ERRORS: Record<number, string> = {
  1: 'Izin lokasi ditolak. Izinkan akses lokasi untuk situs ini di pengaturan browser, lalu coba lagi. Atau ketuk peta untuk meletakkan pin.',
  2: 'Lokasi belum didapat. Nyalakan GPS/lokasi di HP, lalu coba lagi.',
  3: 'GPS terlalu lama merespons. Coba lagi di luar ruangan, atau ketuk peta untuk meletakkan pin.',
}

/**
 * OT-08: set an outlet's point three ways — tap the map (or drag the pin),
 * use this device's GPS (which places the pin), or type/paste the
 * coordinates. The map still works without basemap tiles (no signal): GPS
 * and typing keep working.
 */
export function LocationPicker({ value, onChange, onDraftInvalid, error }: Props) {
  const mapElement = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const circle = useRef<L.Circle | null>(null)
  const latest = useRef({ onChange, value })
  // A point set on the map itself is already in view: do not jump to it
  const fromMap = useRef(false)

  const [locating, setLocating] = useState(false)
  const [gpsError, setGpsError] = useState<string | null>(null)

  // Typed coordinates; reset whenever the point changes another way
  const valueKey = value ? `${value.latitude},${value.longitude}` : ''
  const [draft, setDraft] = useState(() => draftOf(value, valueKey))
  if (draft.key !== valueKey) setDraft(draftOf(value, valueKey))
  const draftError = draftProblem(draft.latitude, draft.longitude)

  const setFromMap = (point: L.LatLng) => {
    fromMap.current = true
    setGpsError(null)
    onDraftInvalid?.(false)
    latest.current.onChange({
      latitude: roundCoordinate(point.lat),
      longitude: roundCoordinate(point.lng),
      source: 'map',
      accuracy_m: null,
    })
  }
  const setFromMapRef = useRef(setFromMap)
  // Map and pin handlers are bound once; they read the newest props through these refs
  useLayoutEffect(() => {
    latest.current = { onChange, value }
    setFromMapRef.current = setFromMap
  })

  // The map is made once; the pin follows `value` below
  useEffect(() => {
    if (!mapElement.current) return
    const start = latest.current.value
    const created = createMap(mapElement.current, {
      center: start ?? undefined,
      zoom: start ? 17 : 13,
      wheelAfterFocus: true,
    })
    created.on('click', (event: L.LeafletMouseEvent) => setFromMapRef.current(event.latlng))
    map.current = created
    return () => {
      created.remove()
      map.current = null
      marker.current = null
      circle.current = null
    }
  }, [])

  useEffect(() => {
    const current = map.current
    if (!current) return

    circle.current?.remove()
    circle.current = null
    if (!value) {
      marker.current?.remove()
      marker.current = null
      return
    }

    const at = toLatLng(value)
    if (marker.current) {
      marker.current.setLatLng(at)
    } else {
      marker.current = L.marker(at, {
        icon: pinIcon(),
        draggable: true,
        autoPan: true,
        keyboard: true,
        title: 'Titik outlet. Geser untuk memindahkan.',
        alt: 'Titik outlet',
      })
        .on('dragend', (event) => setFromMapRef.current((event.target as L.Marker).getLatLng()))
        .addTo(current)
    }

    if (value.source === 'gps' && value.accuracy_m) {
      circle.current = L.circle(at, {
        radius: value.accuracy_m,
        color: '#1d4ed8',
        weight: 1,
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(current)
    }

    if (!fromMap.current) {
      // GPS: show the whole accuracy circle, so a poor fix is visible; otherwise zoom close to the pin
      if (circle.current) current.fitBounds(circle.current.getBounds(), { maxZoom: 18, padding: [24, 24] })
      else current.setView(at, Math.max(current.getZoom(), 17))
    }
    fromMap.current = false
  }, [value])

  const useMyLocation = () => {
    setGpsError(null)
    if (!('geolocation' in navigator)) {
      setGpsError('Perangkat atau browser ini tidak bisa memberi lokasi. Ketuk peta untuk meletakkan pin.')
      return
    }
    if (!window.isSecureContext) {
      setGpsError('Lokasi perangkat hanya bisa dipakai lewat alamat https. Ketuk peta untuk meletakkan pin.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        onDraftInvalid?.(false)
        latest.current.onChange({
          latitude: roundCoordinate(position.coords.latitude),
          longitude: roundCoordinate(position.coords.longitude),
          source: 'gps',
          accuracy_m: Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null,
        })
      },
      (failure) => {
        setLocating(false)
        setGpsError(
          GEO_ERRORS[failure.code] ?? 'Lokasi belum didapat. Coba lagi, atau ketuk peta untuk meletakkan pin.',
        )
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    )
  }

  const clear = () => {
    setGpsError(null)
    onDraftInvalid?.(false)
    onChange(null)
  }

  const editDraft = (field: 'latitude' | 'longitude', text: string) => {
    const next = { ...draft, [field]: text }
    setDraft(next)
    onDraftInvalid?.(draftProblem(next.latitude, next.longitude) !== null)
  }

  /** Apply typed coordinates (on leaving the field or Enter). */
  const commit = () => {
    if (draftError) return
    const lat = draft.latitude.trim()
    const lng = draft.longitude.trim()
    if (lat === '' && lng === '') {
      if (value) onChange(null)
      return
    }
    const latitude = parseCoordinate(lat, 'latitude')
    const longitude = parseCoordinate(lng, 'longitude')
    if (latitude === null || longitude === null) return
    if (value && value.latitude === latitude && value.longitude === longitude) return
    onChange({ latitude, longitude, source: 'manual', accuracy_m: null })
  }

  /** "-7.5559, 110.8317" or a Google Maps link pasted into either field fills both. */
  const pastePair = (event: ClipboardEvent<HTMLInputElement>) => {
    const point = parsePoint(event.clipboardData.getData('text'))
    if (!point) return
    event.preventDefault()
    onDraftInvalid?.(false)
    onChange({ ...point, source: 'manual', accuracy_m: null })
  }

  const outside = value !== null && !inIndonesia(value)
  const poorGps = value?.source === 'gps' && (value.accuracy_m ?? 0) > POOR_ACCURACY_M
  const shownError = draftError ?? error

  return (
    <div className="flex flex-col gap-3" data-testid="location-picker">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={useMyLocation} disabled={locating}>
          {locating ? <LoaderCircle className="animate-spin" aria-hidden /> : <Crosshair aria-hidden />}
          {locating ? 'Mencari lokasi…' : 'Pakai lokasi saya (GPS)'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" className="text-danger-text" onClick={clear}>
            <Trash2 aria-hidden />
            Hapus titik
          </Button>
        )}
      </div>

      <div className="relative">
        <div
          ref={mapElement}
          className="h-64 w-full overflow-hidden rounded-md border border-border sm:h-80"
          role="application"
          aria-label="Peta untuk meletakkan titik outlet. Ketuk peta untuk meletakkan pin, geser pin untuk memindahkan."
        />
        {!value && (
          <p className="pointer-events-none absolute inset-x-0 bottom-8 z-[1] mx-auto w-fit max-w-[90%] rounded-md bg-card/95 px-3 py-1.5 text-center text-sm shadow-card">
            Ketuk peta untuk meletakkan pin
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="location-latitude">Garis lintang</Label>
          <Input
            id="location-latitude"
            autoComplete="off"
            placeholder="-7.5559"
            value={draft.latitude}
            aria-invalid={!!shownError}
            aria-describedby={shownError ? 'location-error' : 'location-help'}
            onChange={(e) => editDraft('latitude', e.target.value)}
            onBlur={commit}
            onPaste={pastePair}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="location-longitude">Garis bujur</Label>
          <Input
            id="location-longitude"
            autoComplete="off"
            placeholder="110.8317"
            value={draft.longitude}
            aria-invalid={!!shownError}
            aria-describedby={shownError ? 'location-error' : 'location-help'}
            onChange={(e) => editDraft('longitude', e.target.value)}
            onBlur={commit}
            onPaste={pastePair}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
            }}
          />
        </div>
      </div>

      {shownError ? (
        <p id="location-error" role="alert" className="flex items-start gap-2 text-sm text-danger-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {shownError}
        </p>
      ) : (
        <p id="location-help" className="text-sm text-muted-foreground">
          Bisa juga menempel koordinat dari Google Maps, misalnya{' '}
          <span className="tabular-nums">-7.5559, 110.8317</span>.
        </p>
      )}

      {gpsError && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-text"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {gpsError}
        </p>
      )}

      {value && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="location-status">
          <span className="flex items-center gap-1.5 font-medium">
            <MapPin className="size-4 text-leaf-700" aria-hidden />
            {LOCATION_SOURCE_LABELS[value.source]}
            {value.source === 'gps' && value.accuracy_m !== null && ` · akurasi ±${value.accuracy_m} m`}
          </span>
          <a
            href={googleMapsLink(value)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 text-link underline-offset-2 hover:underline"
          >
            Cek di Google Maps
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </p>
      )}

      {poorGps && (
        <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Akurasi GPS rendah (±{value?.accuracy_m} m). Geser pin ke posisi toko yang tepat, atau coba lagi di luar
          ruangan.
        </p>
      )}
      {outside && (
        <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Titik ini di luar Indonesia. Periksa lagi — mungkin garis lintang dan bujur tertukar, atau tanda minus
          terlewat.
        </p>
      )}
    </div>
  )
}

function draftOf(value: GeoPoint | null, key: string) {
  return {
    key,
    latitude: value ? formatCoordinate(value.latitude) : '',
    longitude: value ? formatCoordinate(value.longitude) : '',
  }
}
