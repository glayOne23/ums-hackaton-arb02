import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DEFAULT_CENTER, type GeoPoint } from '@/lib/geo'

/**
 * OT-08: the maps of SIGAP (outlet point in the form, profile, outlet map).
 * Basemaps are open tile services used within their terms, each with its
 * credit line kept visible; Google tiles are not used because showing them
 * without Google's own map API and logo breaks Google's terms.
 */
export { L }

export type BasemapKey = 'streets' | 'light' | 'satellite' | 'hybrid' | 'topo'

interface Basemap {
  key: BasemapKey
  label: string
  layer: () => L.Layer
}

const OSM =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
const ESRI = 'Citra &copy; Esri, Maxar, Earthstar Geographics'

const esri = (service: string, options: L.TileLayerOptions = {}) =>
  L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`, {
    maxZoom: 20,
    maxNativeZoom: 19,
    ...options,
  })

export const BASEMAPS: Basemap[] = [
  {
    key: 'streets',
    label: 'Peta jalan',
    layer: () =>
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 20,
        maxNativeZoom: 19,
        attribution: OSM,
      }),
  },
  {
    key: 'light',
    label: 'Peta terang',
    layer: () =>
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        subdomains: 'abcd',
        maxZoom: 20,
        attribution: `${OSM} &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>`,
      }),
  },
  {
    key: 'satellite',
    label: 'Satelit',
    layer: () => esri('World_Imagery', { attribution: ESRI }),
  },
  {
    key: 'hybrid',
    label: 'Satelit + nama jalan',
    layer: () =>
      L.layerGroup([
        esri('World_Imagery', { attribution: ESRI }),
        esri('Reference/World_Transportation', { attribution: 'Label &copy; Esri' }),
        esri('Reference/World_Boundaries_and_Places'),
      ]),
  },
  {
    key: 'topo',
    label: 'Topografi',
    layer: () =>
      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        subdomains: 'abc',
        maxZoom: 17,
        attribution: `${OSM}, SRTM | &copy; <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a>`,
      }),
  },
]

const STORAGE_KEY = 'sigap-basemap'

/** The basemap last chosen on this device (a convenience, kept in the browser). */
export function readBasemap(): BasemapKey {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (BASEMAPS.some((b) => b.key === saved)) return saved as BasemapKey
  } catch {
    // Storage blocked: use the default
  }
  return 'streets'
}

function saveBasemap(key: BasemapKey): void {
  try {
    localStorage.setItem(STORAGE_KEY, key)
  } catch {
    // Storage blocked: the choice holds until the page closes
  }
}

export interface MapOptions {
  center?: GeoPoint
  zoom?: number
  /** Wheel zoom only after the map is clicked, so scrolling a form does not zoom it */
  wheelAfterFocus?: boolean
}

/**
 * A map with the basemap switcher (top right, Indonesian labels) and a scale.
 * The choice of basemap is remembered for every map on this device.
 */
export function createMap(
  element: HTMLElement,
  { center = DEFAULT_CENTER, zoom = 13, wheelAfterFocus }: MapOptions = {},
) {
  const map = L.map(element, {
    center: [center.latitude, center.longitude],
    zoom,
    zoomControl: true,
    scrollWheelZoom: !wheelAfterFocus,
  })
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>')

  const layers = Object.fromEntries(BASEMAPS.map((b) => [b.label, b.layer()]))
  const chosen = BASEMAPS.find((b) => b.key === readBasemap()) ?? BASEMAPS[0]
  layers[chosen.label].addTo(map)
  L.control.layers(layers, undefined, { position: 'topright' }).addTo(map)
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map)

  map.on('baselayerchange', (event: L.LayersControlEvent) => {
    const picked = BASEMAPS.find((b) => b.label === event.name)
    if (picked) saveBasemap(picked.key)
  })

  if (wheelAfterFocus) {
    map.on('focus', () => map.scrollWheelZoom.enable())
    map.on('blur', () => map.scrollWheelZoom.disable())
  }

  // The map often sits in a card that changes size (sheet, tabs, window): redraw tiles to fit
  const resize = new ResizeObserver(() => map.invalidateSize())
  resize.observe(element)
  map.on('unload', () => resize.disconnect())

  return map
}

/** A pin drawn in SVG, so no marker image has to be bundled. */
export function pinIcon(color = '#15803d'): L.DivIcon {
  return L.divIcon({
    className: 'sigap-pin',
    html: `<svg width="32" height="42" viewBox="0 0 32 42" aria-hidden="true"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 41 16 41s15-14 15-25.2C31 7.6 24.3 1 16 1z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="16" cy="15.5" r="5.5" fill="#fff"/></svg>`,
    iconSize: [32, 42],
    iconAnchor: [16, 41],
    popupAnchor: [0, -36],
    tooltipAnchor: [0, -30],
  })
}

export function toLatLng(point: GeoPoint): L.LatLngTuple {
  return [point.latitude, point.longitude]
}
