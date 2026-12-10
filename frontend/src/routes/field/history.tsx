import { createFileRoute } from '@tanstack/react-router'
import { FieldHistory } from '@/features/sales/components/FieldHistory'
import { yesterday } from '@/features/sales/calc'

/** "2026-12-09"; anything else opens yesterday */
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

// Riwayat — what the sales did on a chosen day (yesterday by default)
export const Route = createFileRoute('/field/history')({
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({
    date: isDay(search.date) ? search.date : undefined,
  }),
  component: function HistoryPage() {
    const { date } = Route.useSearch()
    return <FieldHistory date={date ?? yesterday()} />
  },
})
