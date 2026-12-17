import { ArrowRight, CircleCheck, CircleDashed, Info, Lightbulb, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { SectionCard } from '@/components/common/SectionCard'
import { Button } from '@/components/ui/button'
import type { ComponentType, SubscriptionInfo } from '../api'
import { COMPONENT_HELP, type SubscriptionTab } from '../guideText'

/**
 * Explanations for the developer team on the Langganan screen: what each
 * setting does, in plain words, with examples from CV Arba'in's numbers.
 */

/** "1 · Pilih paket" heading of a numbered step in a form */
export function StepHeading({ step, title, hint }: { step: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-leaf-700 font-bold text-white"
        aria-hidden
      >
        {step}
      </span>
      <div className="flex flex-col">
        <h3 className="text-lg font-semibold">
          <span className="sr-only">Langkah {step}: </span>
          {title}
        </h3>
        {hint && <p className="text-muted-foreground">{hint}</p>}
      </div>
    </div>
  )
}

/** A short explanation next to a setting */
export function HelpBox({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'tip' | 'warning' }) {
  const Icon = tone === 'warning' ? TriangleAlert : tone === 'tip' ? Lightbulb : Info
  return (
    <div
      className={
        tone === 'warning'
          ? 'flex gap-2 rounded-md bg-warning-soft px-3 py-2 text-warning-text'
          : 'flex gap-2 rounded-md bg-info-soft px-3 py-2 text-info-text'
      }
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  )
}

/** Three steps to set up the subscription, with where each one stands */
export function SetupGuide({
  info,
  onGo,
  compactWhenDone = false,
}: {
  info: SubscriptionInfo
  onGo: (tab: SubscriptionTab) => void
  compactWhenDone?: boolean
}) {
  const hasContract = info.contracts.length > 0
  const steps = [
    {
      title: 'Pilih atau siapkan paket',
      text: `${info.plans.length} paket siap dipakai, termasuk lima skema bisnis. Ubah paket hanya bila harganya berubah untuk semua mitra.`,
      done: info.plans.length > 0,
      tab: 'paket' as const,
      action: 'Lihat paket',
    },
    {
      title: 'Buat kontrak untuk mitra',
      text: 'Pilih paket, bulan mulai, uji coba gratis, dan cara bayar. Harga hasil negosiasi diisi di kontrak, bukan di paket.',
      done: hasContract,
      tab: 'kontrak' as const,
      action: hasContract ? 'Lihat kontrak' : 'Buat kontrak',
    },
    {
      title: 'Periksa perkiraan tagihan',
      text: 'Tagihan bulan berjalan dihitung langsung dari pemakaian. Bulan lalu dikunci otomatis setiap tanggal 1 pukul 00.30.',
      done: info.contract !== null,
      tab: 'ringkasan' as const,
      action: 'Lihat tagihan',
    },
  ]

  if (compactWhenDone && steps.every((s) => s.done)) {
    return (
      <p className="flex flex-wrap items-center gap-2 rounded-md bg-leaf-50 px-3 py-2 text-leaf-800">
        <CircleCheck className="size-5" aria-hidden />
        Pengaturan langganan lengkap: paket, kontrak, dan tagihan berjalan.
        <Button variant="link" className="h-auto p-0" onClick={() => onGo('panduan')}>
          Lihat panduan
        </Button>
      </p>
    )
  }

  return (
    <SectionCard title="Langkah pengaturan langganan">
      <ol className="grid gap-3 lg:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                {i + 1}. {step.title}
              </span>
              {step.done ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-leaf-800">
                  <CircleCheck className="size-4" aria-hidden />
                  Selesai
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-warning-text">
                  <CircleDashed className="size-4" aria-hidden />
                  Belum
                </span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{step.text}</p>
            <Button variant="outline" size="sm" className="mt-auto self-start" onClick={() => onGo(step.tab)}>
              {step.action}
              <ArrowRight aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">
        Baru pertama kali? Baca tab <strong>Panduan</strong> untuk istilah dan contoh lengkapnya.
      </p>
    </SectionCard>
  )
}

const TERMS: Array<[string, string]> = [
  ['Paket', 'Model bisnis: daftar komponen harga, tagihan minimal, dan batas atas. Dipakai oleh kontrak.'],
  [
    'Versi paket',
    'Setiap kali paket diubah, tersimpan sebagai versi baru. Kontrak yang sudah ada tetap memakai versinya.',
  ],
  ['Komponen harga', 'Satu baris di tagihan: biaya tetap, per unit, persen, sekali, atau per tahun.'],
  ['Kuota', 'Jumlah yang sudah termasuk di komponen per unit sebelum mulai ditagih.'],
  ['Tagihan minimal', 'Bagian bulanan dinaikkan ke angka ini bila hasil hitungnya lebih kecil.'],
  ['Batas atas', 'Bagian bulanan tidak pernah lebih dari angka ini. Biaya sekali dan tahunan di luar batas.'],
  ['Kontrak', 'Paket yang dipakai mitra mulai bulan tertentu, sampai ada kontrak dengan bulan mulai lebih baru.'],
  ['Harga khusus', 'Harga hasil negosiasi untuk mitra ini saja, per komponen. Paketnya tidak berubah.'],
  ['Uji coba gratis', 'Bulan yang dihitung lengkap lalu dibebaskan. Biaya sekali ditagih sesudahnya.'],
  [
    'Bayar tahunan',
    'Biaya tetap 12 bulan dibayar di muka sekali setahun, dihitung sesuai "Bayar tahunan dihitung" di paket (mis. 10 bulan).',
  ],
  ['Bulan dikunci', 'Setiap tanggal 1, angka dan tagihan bulan lalu disimpan dan tidak berubah lagi.'],
]

const MISTAKES: Array<[string, string]> = [
  [
    'Mengubah paket untuk memberi harga khusus ke satu mitra.',
    'Isi "Harga khusus" di kontrak. Paket dipakai bersama dan perubahannya membuat versi baru.',
  ],
  [
    'Mengira kontrak berjalan ikut berubah setelah paket diubah.',
    'Kontrak tetap memakai versi lama. Untuk memakai versi baru, buat kontrak baru mulai bulan depan.',
  ],
  [
    'Mencoba mengubah tagihan bulan yang sudah dikunci.',
    'Bulan yang dikunci tidak bisa diubah. Selisih diselesaikan di luar aplikasi atau di bulan berikutnya.',
  ],
  [
    'Memasang komponen persen tanpa batas.',
    'Isi tagihan minimal dan batas atas supaya tagihan tidak terlalu kecil saat sepi atau terlalu besar saat ramai.',
  ],
  [
    'Lupa uji coba saat pilot.',
    'Pilih "Uji coba gratis" di kontrak. Bulan itu tetap terlihat perkiraannya, lalu dibebaskan.',
  ],
]

/** Developer team's tutorial tab */
export function GuideTab({ info }: { info: SubscriptionInfo }) {
  const metricKeys = Object.keys(info.metrics) as Array<keyof SubscriptionInfo['metrics']>

  return (
    <div className="flex flex-col gap-6">
      <SectionCard title="Cara kerja langganan">
        <ol className="grid gap-3 sm:grid-cols-4">
          {[
            ['Paket', 'Daftar harga (lima skema sudah tersedia)'],
            ['Kontrak', 'Mitra memakai satu paket mulai bulan tertentu'],
            ['Tagihan bulanan', 'Dihitung dari pemakaian nyata bulan itu'],
            ['Dikunci tanggal 1', 'Tagihan bulan lalu tidak berubah lagi'],
          ].map(([title, text], i, all) => (
            <li key={title} className="flex items-center gap-2">
              <div className="flex flex-1 flex-col rounded-lg border border-border bg-leaf-50 p-3">
                <span className="font-semibold">
                  {i + 1}. {title}
                </span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </div>
              {i < all.length - 1 && (
                <ArrowRight className="hidden size-5 shrink-0 text-slate-400 sm:block" aria-hidden />
              )}
            </li>
          ))}
        </ol>
      </SectionCard>

      <SectionCard title="Contoh: menyiapkan Skema 3 (pokok + unit laku) untuk CV Arba'in">
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          <li>
            Buka tab <strong>Kontrak</strong>, tekan <strong>Buat kontrak</strong> (atau{' '}
            <strong>Atur kontrak baru</strong> bila sudah ada kontrak).
          </li>
          <li>
            Pilih paket <strong>Pokok + unit laku (skema 3)</strong>. Paket ini sudah berisi pokok Rp 550.000 termasuk
            2.000 unit laku, Rp 125 per unit sesudahnya, batas atas Rp 1.400.000, dan biaya implementasi Rp 3.000.000.
          </li>
          <li>
            Pilih bulan mulai, misalnya Januari 2027, lalu <strong>Uji coba gratis 2 bulan</strong> untuk masa pilot.
          </li>
          <li>Biarkan harga khusus kosong, kecuali ada hasil negosiasi.</li>
          <li>
            Periksa <strong>Pratinjau tagihan</strong> di langkah terakhir: Januari–Februari Rp 0, Maret termasuk biaya
            implementasi, April dan seterusnya hanya bagian bulanan.
          </li>
          <li>
            Tekan <strong>Simpan kontrak</strong>. Pimpinan langsung melihat paket dan perkiraan tagihannya.
          </li>
        </ol>
      </SectionCard>

      <SectionCard title="Jenis komponen harga" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-sm text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">
                  Jenis
                </th>
                <th scope="col" className="px-4 py-2 font-semibold">
                  Kapan dipakai
                </th>
                <th scope="col" className="px-4 py-2 font-semibold">
                  Contoh
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(Object.keys(COMPONENT_HELP) as ComponentType[]).map((type) => (
                <tr key={type}>
                  <th scope="row" className="px-4 py-2 font-medium whitespace-nowrap">
                    {info.component_types[type]}
                  </th>
                  <td className="px-4 py-2">{COMPONENT_HELP[type].when}</td>
                  <td className="px-4 py-2 text-muted-foreground">{COMPONENT_HELP[type].example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Istilah">
          <dl className="flex flex-col gap-3">
            {TERMS.map(([term, meaning]) => (
              <div key={term}>
                <dt className="font-semibold">{term}</dt>
                <dd className="text-muted-foreground">{meaning}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
        <SectionCard title="Angka pemakaian yang bisa ditagih">
          <dl className="flex flex-col gap-3">
            {metricKeys.map((key) => (
              <div key={key}>
                <dt className="font-semibold">{info.metrics[key].label}</dt>
                <dd className="text-muted-foreground">{info.metrics[key].help}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      </div>

      <SectionCard title="Kesalahan yang sering terjadi">
        <ul className="flex flex-col gap-3">
          {MISTAKES.map(([wrong, right]) => (
            <li key={wrong} className="grid gap-1 rounded-lg border border-border p-3 sm:grid-cols-2 sm:gap-4">
              <p className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
                <span>
                  <span className="font-semibold">Hindari: </span>
                  {wrong}
                </span>
              </p>
              <p className="flex gap-2">
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-leaf-700" aria-hidden />
                <span>
                  <span className="font-semibold">Lakukan: </span>
                  {right}
                </span>
              </p>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  )
}
