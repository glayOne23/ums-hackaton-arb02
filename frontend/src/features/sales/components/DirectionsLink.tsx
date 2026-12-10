import { Navigation } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { directionsLink } from '@/lib/geo'
import type { PackageOutlet } from '../types'

/**
 * "Petunjuk arah" to the outlet in Google Maps. The start is left out on
 * purpose: Google Maps then starts from the phone's own location ("Lokasi
 * Anda"), and when it cannot get one the sales types the start there.
 * Nothing is shown for an outlet without a point.
 */
export function DirectionsLink({ outlet, compact = false }: { outlet: PackageOutlet; compact?: boolean }) {
  if (!outlet.location) return null
  const href = directionsLink(outlet.location)

  if (compact) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="grid size-12 shrink-0 place-items-center rounded-md border border-info bg-info-soft text-info-text active:opacity-80"
        aria-label={`Petunjuk arah ke ${outlet.name}`}
      >
        <Navigation className="size-6" aria-hidden />
      </a>
    )
  }

  return (
    <Button asChild variant="outline" className="self-start">
      <a href={href} target="_blank" rel="noreferrer">
        <Navigation aria-hidden />
        Petunjuk arah
      </a>
    </Button>
  )
}
