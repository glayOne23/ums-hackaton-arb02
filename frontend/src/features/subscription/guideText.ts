import type { ComponentType } from './api'

/** What each kind of price component does, with an example */
export const COMPONENT_HELP: Record<ComponentType, { when: string; example: string }> = {
  flat: {
    when: 'Biaya tetap setiap bulan, berapa pun pemakaiannya. Bila kontrak dibayar tahunan, biaya ini ditagih sekali setahun.',
    example: 'Biaya pokok Rp 550.000 per bulan.',
  },
  per_unit: {
    when: 'Dihitung dari angka pemakaian yang dipilih di "Dihitung dari". Yang ditagih hanya kelebihan di atas kuota.',
    example: '3.660 unit laku, kuota 2.000, Rp 125 per unit → 1.660 × Rp 125 = Rp 207.500.',
  },
  percent: {
    when: 'Persen dari nilai rupiah, yaitu omzet laku. Sebaiknya dipasang bersama tagihan minimal dan batas atas.',
    example: '0,35% × omzet Rp 164.700.000 = Rp 576.450.',
  },
  one_time: {
    when: 'Ditagih sekali, di bulan berbayar pertama (sesudah uji coba gratis).',
    example: 'Biaya implementasi Rp 3.000.000, atau lisensi pakai permanen.',
  },
  annual: {
    when: 'Ditagih di bulan berbayar pertama, lalu setiap 12 bulan sesudahnya.',
    example: 'Kontrak pemeliharaan Rp 3.000.000 per tahun.',
  },
}

/** Tabs of the Langganan screen for the developer team */
export type SubscriptionTab = 'ringkasan' | 'kontrak' | 'paket' | 'panduan'
