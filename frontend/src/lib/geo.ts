/**
 * OT-08: outlet points. Mirrors App\Modules\Outlet\Support\Coordinates so the
 * form reads a typed or pasted point the same way the Excel import does.
 */

export interface GeoPoint {
  latitude: number
  longitude: number
}

/** How a point was set; GPS also keeps its accuracy. */
export type LocationSource = 'map' | 'gps' | 'manual' | 'import'

export const LOCATION_SOURCE_LABELS: Record<LocationSource, string> = {
  map: 'Pin di peta',
  gps: 'GPS perangkat',
  manual: 'Diketik manual',
  import: 'Impor Excel',
}

/** Roughly Indonesia with some sea around it: a point outside is likely a typo or swapped numbers. */
export const INDONESIA = { south: -11.5, north: 6.5, west: 94, east: 141.5 } as const

/** Surakarta, where CV Arba'in sits: the map opens here when there is no point yet. */
export const DEFAULT_CENTER: GeoPoint = { latitude: -7.5666, longitude: 110.8166 }

function decimal(value: string): number | null {
  const text = value.trim().replace(',', '.')
  return /^-?\d{1,3}(\.\d+)?$/.test(text) ? Number(text) : null
}

/** One number for a single field: "-7,5559" and "-7.5559" both work. */
export function parseCoordinate(value: string, kind: 'latitude' | 'longitude'): number | null {
  const number = decimal(value)
  if (number === null) return null
  const limit = kind === 'latitude' ? 90 : 180
  return Math.abs(number) <= limit ? roundCoordinate(number) : null
}

export function roundCoordinate(value: number): number {
  return Math.round(value * 1e7) / 1e7
}

export function isValidPoint(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
  )
}

/**
 * "lat, lng" in the forms people copy: "-7.5559, 110.8317", "-7.5559 110.8317",
 * "-7,5559, 110,8317", "-7.5559;110.8317", or a Google Maps link with
 * "@lat,lng" or "q=lat,lng". Null when it is not a valid point.
 */
export function parsePoint(text: string): GeoPoint | null {
  const value = text.trim()
  if (value === '') return null

  const link = /[@=](-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(value)
  if (link) return pair(link[1], link[2])

  let parts = value.split(/\s*;\s*|\s*,\s+|\s+/).filter(Boolean)
  if (parts.length !== 2) {
    const pieces = value.split(',')
    if (pieces.length === 2) parts = pieces
    // Decimal commas on both numbers: "-7,5559,110,8317"
    else if (pieces.length === 4) parts = [`${pieces[0]},${pieces[1]}`, `${pieces[2]},${pieces[3]}`]
    else return null
  }
  return pair(parts[0], parts[1])
}

function pair(latitude: string, longitude: string): GeoPoint | null {
  const lat = decimal(latitude)
  const lng = decimal(longitude)
  if (lat === null || lng === null || !isValidPoint(lat, lng)) return null
  return { latitude: roundCoordinate(lat), longitude: roundCoordinate(lng) }
}

export function inIndonesia({ latitude, longitude }: GeoPoint): boolean {
  return (
    latitude >= INDONESIA.south &&
    latitude <= INDONESIA.north &&
    longitude >= INDONESIA.west &&
    longitude <= INDONESIA.east
  )
}

/** "-7.5559, 110.8317" (up to 7 decimals, trailing zeros dropped). */
export function formatPoint({ latitude, longitude }: GeoPoint): string {
  return `${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`
}

export function formatCoordinate(value: number): string {
  return String(roundCoordinate(value))
}

/** Opens the point in Google Maps (app on phones); a plain link, so no API key or terms issue. */
export function googleMapsLink({ latitude, longitude }: GeoPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
}

/** Route from where the user is now to the outlet, in Google Maps. */
export function directionsLink({ latitude, longitude }: GeoPoint): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
}

/** Why typed coordinates cannot be used yet; null when they can (both empty = no point). */
export function draftProblem(latitude: string, longitude: string): string | null {
  const lat = latitude.trim()
  const lng = longitude.trim()
  if (lat === '' && lng === '') return null
  if (lat === '' || lng === '') return 'Isi garis lintang dan bujur, atau kosongkan keduanya.'
  if (parseCoordinate(lat, 'latitude') === null) return 'Garis lintang harus angka antara -90 dan 90, misalnya -7.5559.'
  if (parseCoordinate(lng, 'longitude') === null)
    return 'Garis bujur harus angka antara -180 dan 180, misalnya 110.8317.'
  return null
}
