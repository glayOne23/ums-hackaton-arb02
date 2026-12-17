import { formatCurrency, formatNumber } from '@/lib/format'
import type { AccountArea, AccountSummary } from './api'

/** What saving an account change would mean under the plan (Pengguna screen). */
export type AccountVerdict = { kind: 'none' } | { kind: 'blocked'; message: string } | { kind: 'cost'; message: string }

/**
 * @param before the account's area before the change (null = not counted: new, inactive)
 * @param after the area it will count in (null = not counted)
 */
export function accountVerdict(
  summary: AccountSummary | undefined,
  before: AccountArea | null,
  after: AccountArea | null,
): AccountVerdict {
  if (!summary?.plan || after === null || after === before) return { kind: 'none' }
  const area = summary.areas[after]

  if (area.limit !== null && area.used >= area.limit) {
    return {
      kind: 'blocked',
      message: `${summary.plan} berisi paling banyak ${formatNumber(area.limit)} ${area.label} aktif, dan semuanya sudah terpakai. Nonaktifkan akun lain, atau hubungi tim SIGAP untuk naik paket.`,
    }
  }
  if (before === null && summary.total.limit !== null && summary.total.used >= summary.total.limit) {
    return {
      kind: 'blocked',
      message: `${summary.plan} berisi paling banyak ${formatNumber(summary.total.limit)} pengguna aktif, dan semuanya sudah terpakai. Nonaktifkan akun lain, atau hubungi tim SIGAP untuk menambah pengguna.`,
    }
  }
  if (area.price > 0 && area.used >= area.included) {
    const included = area.included > 0 ? ` (${formatNumber(area.included)} akun pertama sudah termasuk)` : ''
    return {
      kind: 'cost',
      message: `${summary.plan}: setiap ${area.label} ditagih ${formatCurrency(area.price)} per bulan pada bulan akun itu dipakai${included}. Akun yang dinonaktifkan tidak ditagih bulan berikutnya.`,
    }
  }
  return { kind: 'none' }
}

/** "3 dari 3" · "2" (no limit) */
export function usageText(used: number, limit: number | null): string {
  return limit === null ? formatNumber(used) : `${formatNumber(used)} dari ${formatNumber(limit)}`
}

/** 'over' above the limit, 'full' at it (nothing more can be added), 'near' from 80% */
export function usageLevel(used: number, limit: number | null): 'ok' | 'near' | 'full' | 'over' {
  if (limit === null) return 'ok'
  if (used > limit) return 'over'
  if (used === limit) return 'full'
  return limit > 0 && used / limit >= 0.8 ? 'near' : 'ok'
}
