# 13 — Rancangan Model Bisnis Fleksibel (Mesin Tarif Langganan)

Tanggal: 15 Desember 2026 · Status: Tahap 0 dan 1 sudah dibangun (ADR 0005, 0006); Tahap 2 sebagian (batas akun); Tahap 3 usulan · Terkait: ADR 0004, ADR 0005, ADR 0006, dokumen 10 §5.9a, seri dokumen "Skema Bisnis 1–5 SIGAP"

Dokumen ini punya dua bagian:

1. **Audit kesiapan**: seberapa siap kode SIGAP sekarang untuk lima skema bisnis (paket berjenjang, per pengguna, pokok + unit laku, bagi hasil omzet, lisensi + pemeliharaan).
2. **Rancangan**: perubahan supaya skema bisnis menjadi **data**, bukan kode. Tim pengembang bisa mengganti, menggabungkan, atau menegosiasikan skema per mitra tanpa rilis baru, sesuai prinsip "aturan sebagai data" di dokumen 04.

---

## 1. Ringkasan

| Skema | Kesiapan sekarang | Yang kurang (inti) |
|---|---|---|
| 3. Pokok + volume unit laku | **±80% → siap** setelah Tahap 0 | Sudah ditambahkan: batas atas, bulan tagih untuk nota offline yang terlambat, penyaringan nota impor, unduhan rincian per nota |
| 1. Paket berjenjang (flat) | ±50% | Batas paket (sales, pengguna kantor, outlet, gudang), modul per paket, siklus tahunan |
| 5. Lisensi + pemeliharaan | ±50% | Berkas lisensi (hak pakai, batas pengguna, masa pemeliharaan), status pemeliharaan |
| 4. Bagi hasil omzet | ±40% | Dasar hitung omzet (rupiah), tarif persen, batas bawah/atas, masa kontrak minimal |
| 2. Per pengguna | ±35% | Hitungan sales aktif dan pengguna kantor aktif per bulan, tagihan minimal, prorata |

Ada tiga temuan lintas skema:

- **Status akun mitra belum ada** (uji coba, aktif, masa tenggang, baca-saja, dihentikan). Aturan kontrak "lebih dari 14 hari telat → baca-saja" belum bisa dijalankan.
- **Satu server per mitra (single-tenant).** Di seri dokumen skema bisnis, biaya per mitra diasumsikan turun dari Rp 647.000 ke ±Rp 380.000 saat server dipakai bersama. Dengan arsitektur sekarang, penurunan itu baru terjadi bila beberapa instans dijalankan di satu VPS (lihat §6). Kalau tidak, biaya per mitra tetap ±Rp 650.000.
- **Penerbitan invoice dan pembayaran langganan sengaja di luar aplikasi** (ADR 0004). Untuk satu mitra ini masih wajar, tetapi status akun membutuhkan setidaknya catatan "sudah dibayar".

---

## 2. Yang sudah ada (fondasi yang bagus)

| Komponen | Lokasi | Kegunaan untuk skema |
|---|---|---|
| Tarif berlaku mulai bulan tertentu | `sub_tariffs.effective_month` | Pergantian skema tanpa mengubah tagihan lama |
| Dua dasar hitung selalu dicatat (nota dan unit) | `Usage::counts()`, `sub_usage_months` | Model bisa berganti tanpa kehilangan riwayat |
| Rumus pokok + kuota + kelebihan | `Usage::bill()` | Skema 3 hampir lengkap; skema 1 bisa ditiru (kuota besar, harga kelebihan 0) |
| Penguncian bulan tanggal 1 pukul 00.30 | `sigap:tutup-pemakaian`, `CloseUsageMonth` | Tagihan tidak berubah setelah dikirim |
| Akun pengembang di luar katalog izin | `auth_users.is_developer`, gate `subscription.manage` | Mitra tidak bisa mengatur tarifnya sendiri |
| Pimpinan bisa melihat pemakaian | izin `subscription.view`, `SubscriptionView.tsx` | Transparansi tagihan |
| Jejak audit | `activity('subscription')` | Bukti saat ada sengketa |
| Data penjualan lengkap dengan harga | `sls_transaction_items.sold_qty`, `unit_price`, `discount_percent`, `line_total` | Bahan hitungan omzet untuk skema 4 |
| Status nota (berlaku, dikoreksi, batal) | `sls_transactions.status`, `corrects_id` | Koreksi dan batal tidak ditagih dua kali |
| Fitur bertahap per peran/pengguna | `App\Core\Features\Flags`, `cfg_feature_flags` | Bahan untuk modul per paket |
| Ekspor penuh data | `Import\Actions\FullExport` | Memenuhi aturan "data milik mitra" |
| Backup | `config/backup.php` (spatie/backup) | Memenuhi aturan backup harian |
| Paket Docker satu server | `infra/docker` | Bisa dipasang di server mitra (skema 5) |
| Tes otomatis | `tests/Feature/Subscription/SubscriptionTest.php` (6 tes) | Dasar regresi saat rancangan ini dibangun |

---

## 3. Celah per skema

### 3.1 Skema 3 — Pokok + volume unit laku (paling siap)

| Aturan di dokumen skema | Kondisi kode | Celah |
|---|---|---|
| Pokok Rp 550.000 termasuk 2.000 unit, Rp 125/unit sesudahnya | `base_fee`, `included_qty`, `overage_price` | Siap |
| Batas atas Rp 1.400.000 | Tidak ada | Tambah `max_charge` |
| Hanya unit laku final; retur, void, koreksi tidak dihitung | Filter `status = active`, jumlah `sold_qty` | Siap |
| Data latihan dan impor data lama tidak dihitung | Impor saat ini hanya membuat outlet dan produk, bukan nota | Bukan celah nyata; Tahap 0 menambahkan penyaringan `import_batch_id` sebagai pengaman |
| Nota offline yang tersinkron setelah bulan ditutup masuk bulan berikutnya | Dihitung menurut `transacted_at`; bulan lama sudah dikunci | **Celah**: nota itu tidak pernah tertagih dan angka live tidak cocok dengan angka terkunci |
| Rincian per transaksi untuk keberatan dalam 7 hari | Tidak ada ekspor rincian | Tambah ekspor CSV rincian pemakaian |
| Pilihan "rata-rata 3 bulan" | Tidak ada | Opsional (komponen `smoothing`) |

### 3.2 Skema 1 — Paket berjenjang

| Aturan | Kondisi kode | Celah |
|---|---|---|
| Harga tetap per paket | Bisa ditiru: `included_qty` sangat besar, `overage_price = 0` | Siap secara angka, tetapi semantiknya membingungkan |
| Batas sales, pengguna kantor, outlet aktif, gudang | Tidak ada | Perlu hak paket (*entitlement*) dan hitungan batas |
| Modul per paket (analitik lanjutan, multi-gudang, maklon, API) | Flags hanya per peran/pengguna | Perlu gerbang per paket di atas Flags |
| Peringatan bila melewati batas 2 bulan berturut-turut | Tidak ada | Perlu catatan batas per bulan |
| Bayar tahunan = 10× bulanan | Hanya bulanan | Perlu siklus tagihan di kontrak |

### 3.3 Skema 2 — Per pengguna

| Aturan | Kondisi kode | Celah |
|---|---|---|
| Sales aktif = login atau menyimpan kunjungan dalam bulan itu | `last_login_at` hanya menyimpan login terakhir; kunjungan bisa diturunkan dari `sls_transactions.sales_user_id` | Perlu metrik `sales_aktif` (gabungan nota + log login per bulan) |
| 3 akun kantor termasuk, tambahan Rp 50.000 | Tidak ada | Metrik `pengguna_kantor_aktif` + komponen kuota |
| Tagihan minimal Rp 600.000 | Tidak ada | Tambah `min_charge` |
| Prorata harian untuk sales yang ditambah di tengah bulan | Tidak ada | Hitung "hari aktif" per akun |
| Akun pengganti gratis 14 hari | Tidak ada | Aturan pengecualian di metrik |
| Akun pengembang tidak ditagih | `is_developer` | Siap, tinggal dikecualikan di metrik |

### 3.4 Skema 4 — Bagi hasil omzet

| Aturan | Kondisi kode | Celah |
|---|---|---|
| Omzet = unit laku × harga jual setelah diskon, tanpa PPN | `line_total` per baris nota sudah setelah diskon | Bahan siap; perlu metrik `omzet` (rupiah) |
| Pokok Rp 300.000 + 0,35% | Rumus hanya pokok + kelebihan × harga | Perlu komponen persen (dalam basis poin) |
| Batas bawah Rp 600.000, batas atas Rp 1.500.000 | Tidak ada | `min_charge`, `max_charge` |
| Kontrak minimal 12 bulan, penalti sisa pokok | Tidak ada | Kontrak dengan `min_term_months`, `early_exit_rule` |
| Audit per kuartal | Tidak ada | Ekspor rincian (sama dengan skema 3) |
| Penyedia hanya melihat agregat | Halaman Langganan hanya menampilkan total | Siap; jaga agar rincian per nota hanya bisa diunduh Pimpinan |

### 3.5 Skema 5 — Lisensi + pemeliharaan

| Aturan | Kondisi kode | Celah |
|---|---|---|
| Bisa dipasang di server mitra | `infra/docker`, dokumen 12 | Siap |
| Maks. 10 pengguna per lisensi | Tidak ada | Batas dari berkas lisensi |
| Pembaruan hanya selama masa pemeliharaan | Tidak ada | `maintenance_until` di lisensi; banner di aplikasi |
| Hak pakai tetap berjalan tanpa pemeliharaan | — | Lisensi tidak boleh mematikan aplikasi; hanya membatasi pembaruan dan dukungan |
| Tidak perlu internet untuk cek lisensi | — | Berkas lisensi bertanda tangan digital, diverifikasi offline |

### 3.6 Lintas skema

| Aturan umum | Kondisi | Celah |
|---|---|---|
| Pilot gratis 2 bulan | Tidak ada | Status `trial` dengan `trial_until` |
| Telat > 14 hari → baca-saja; > 60 hari → dihentikan | Tidak ada | Status akun + middleware baca-saja |
| Kredit SLA 5% per 1% di bawah 99% | Tidak ada | Baris penyesuaian (kredit) di rekap |
| Harga terkunci selama kontrak; kenaikan maks. 10%/tahun | Tarif per bulan berlaku untuk semua | Harga dikunci di kontrak, bukan di tarif global |
| Harga hasil negosiasi per mitra | Satu tarif per server | Override harga di kontrak |

---

## 4. Prinsip rancangan

1. **Skema bisnis adalah data.** Paket dan komponen harga disimpan di tabel. Kode hanya menyediakan *jenis* komponen dan *jenis* metrik.
2. **Ukur semuanya, tagih sebagian.** Setiap bulan semua metrik dicatat (nota, unit, omzet, sales aktif, pengguna kantor aktif, outlet aktif, gudang), apa pun skemanya. Mengganti skema tidak kehilangan riwayat, dan simulasi skema lain bisa dihitung dari data nyata.
3. **Rekap yang dikunci tidak pernah berubah.** Melanjutkan keputusan ADR 0004: tarif, angka, dan baris tagihan disalin ke rekap saat bulan ditutup.
4. **Penagihan tidak boleh menghambat sales di lapangan.** Batas paket dan status baca-saja tidak pernah menolak nota dari HP, apalagi nota offline. Yang dibatasi hanya penambahan master (pengguna, outlet, gudang) dan menu kantor.
5. **Mitra bisa memeriksa angkanya sendiri.** Pimpinan melihat meteran live, rincian tagihan, dan bisa mengunduh rincian per nota.
6. **Hanya tim pengembang yang mengatur harga.** Gate `subscription.manage` dan `is_developer` tetap dipakai.

---

## 5. Rancangan

> **Catatan pembangunan Tahap 1.** Beberapa nama berbeda dari rancangan di bawah: rekap tetap memakai `sub_usage_months` (ditambah `metrics` JSON) dengan baris di `sub_usage_lines`, bukan tabel `sub_statements`/`sub_usage_snapshots` baru; pengguna aktif dicatat di `sub_active_days` setiap kali token dipakai (bukan saat login, karena PWA jarang login ulang); metrik ada di satu kelas `Subscription\Metrics`; komponen bertingkat (`tiers`) dan prorata belum dibangun. Lihat ADR 0006 dan dokumen 10 §5.9a.

### 5.1 Gambaran besar

```
┌────────────────────────────── SIGAP (satu instans per mitra) ─────────────────────────────┐
│                                                                                           │
│  Data operasional ──► [1] Pengukur (Metric Registry) ──► sub_usage_snapshots (per bulan)  │
│  (nota, item, user,         nota · unit · omzet · sales_aktif · kantor_aktif ·            │
│   outlet, gudang)           outlet_aktif · gudang                                         │
│                                         │                                                 │
│  sub_plans + sub_plan_components ──► [2] Mesin Tarif (Rating Engine) ◄── sub_contracts    │
│  (paket = daftar komponen)               │   (paket, versi, harga negosiasi, siklus)      │
│                                          ▼                                                │
│                              sub_statements + sub_statement_lines (rekap terkunci)        │
│                                          │                                                │
│  [3] Status akun (trial/aktif/tenggang/baca-saja/dihentikan) ◄── sub_payments             │
│  [4] Hak paket (Entitlements): batas + modul ──► Flags, form tambah user/outlet/gudang    │
│  [5] Halaman Langganan: meteran live, rincian, unduh CSV, simulasi skema lain             │
└──────────────────────────────────────────┬────────────────────────────────────────────────┘
                                           │ API bertanda tangan (tahap 3)
                                           ▼
                        [6] Portal Penyedia (banyak mitra): rekap semua instans,
                            invoice, pembayaran, berkas lisensi (skema 5)
```

### 5.2 Pengukur (Metric Registry)

Setiap metrik adalah satu kelas kecil dengan antarmuka yang sama, mengikuti pola `Report`/`ImportType` yang sudah ada di repo.

```php
interface UsageMetric
{
    public function key(): string;          // 'unit_laku'
    public function label(): string;        // 'Unit produk terjual'
    public function unit(): string;         // 'unit' | 'rupiah' | 'akun' | 'outlet'
    public function measure(UsagePeriod $period): int;   // rupiah utuh untuk omzet
    /** Rincian untuk CSV keberatan: satu baris per nota/akun/outlet */
    public function breakdown(UsagePeriod $period): iterable;
}
```

| Metrik | Definisi | Sumber |
|---|---|---|
| `nota` | Nota `active` dalam bulan tagih, bukan hasil impor | `sls_transactions` |
| `unit_laku` | Jumlah `sold_qty` nota di atas | `sls_transaction_items` |
| `omzet` | Jumlah `line_total` nota di atas, dibulatkan ke rupiah | `sls_transaction_items` |
| `sales_aktif` | Akun peran Sales (bukan pengembang) yang menyimpan minimal 1 nota **atau** login dalam bulan itu; akun pengganti ≤14 hari dikecualikan | nota + `sub_login_days` (baru) |
| `kantor_aktif` | Akun non-Sales, non-pengembang yang login dalam bulan itu | `sub_login_days` |
| `outlet_aktif` | Outlet dengan nota dalam 90 hari terakhir | `sls_transactions` |
| `gudang` | Lokasi stok bertipe gudang yang aktif | `inv_stock_locations` |

**Dua perbaikan penting di definisi bulan:**

- **Kolom baru `sls_transactions.usage_month` (char 7).** Diisi saat nota diterima server: `max(bulan(transacted_at), bulan terbuka paling awal)`. Nota offline yang baru tersinkron setelah bulan lalu dikunci otomatis masuk bulan berjalan. Laporan operasional tetap memakai `transacted_at`; hanya penagihan yang memakai `usage_month`.
- **Nota hasil impor tidak dihitung**: `whereNull('import_batch_id')`.

**Tabel baru `sub_login_days`** (`user_id`, `date`, unik gabungan): satu baris per pengguna per hari login, diisi di `Auth\Actions\Login`. Tabelnya kecil (paling banyak ±30 baris per pengguna per bulan) dan cukup untuk menghitung aktif bulanan serta prorata harian.

### 5.3 Paket dan komponen harga

Paket (`sub_plans`) adalah daftar komponen. Rumus umum satu bulan:

```
tagihan = batasi( Σ komponen berulang , min_charge , max_charge ) − kredit + penyesuaian
```

**Tabel `sub_plans`**

| Kolom | Isi |
|---|---|
| `id` (ULID), `code` (`starter`, `hybrid-unit`, …), `version` (int) | Paket berversi; versi lama tidak pernah diubah, hanya diganti versi baru |
| `name`, `description` | Untuk layar |
| `billing_cycle` | `monthly` \| `annual` |
| `annual_months_charged` | Mis. 10 (bayar tahunan = 10× bulanan) |
| `min_charge`, `max_charge` | Rupiah, nullable |
| `entitlements` (JSON) | Batas dan modul, lihat §5.5 |
| `is_public` | Tampil di simulasi untuk Pimpinan atau tidak |

**Tabel `sub_plan_components`**

| Kolom | Isi |
|---|---|
| `plan_id`, `position` | Urutan tampil di rincian |
| `type` | `flat` \| `per_unit` \| `percent` \| `one_time` \| `annual` |
| `label` | "Biaya pokok", "Sales lapangan aktif", … |
| `metric` | Kunci metrik untuk `per_unit`/`percent` (nullable) |
| `amount` | `flat`/`one_time`/`annual`: rupiah; `per_unit`: rupiah per unit |
| `rate_bp` | `percent`: basis poin (35 = 0,35%) |
| `included_qty` | Kuota sebelum mulai dihitung (mis. 2.000 unit, 3 akun kantor) |
| `tiers` (JSON, opsional) | Harga bertingkat: `[{up_to: 5000, price: 125}, {up_to: null, price: 100}]` |
| `prorate` | Boleh dihitung prorata harian (`per_unit` atas akun) |

**Jenis komponen**

| Jenis | Rumus | Dipakai skema |
|---|---|---|
| `flat` | `amount` | 1, 2, 3, 4 |
| `per_unit` | `max(0, metrik − included_qty) × amount` (atau bertingkat) | 2 (sales, kantor), 3 (unit laku) |
| `percent` | `metrik × rate_bp / 10.000` | 4 (omzet) |
| `one_time` | Ditagih sekali di rekap pertama kontrak | 1, 2, 3 (implementasi), 5 (lisensi) |
| `annual` | Ditagih di bulan ulang tahun kontrak | 5 (pemeliharaan) |

**Kelima skema sebagai data** (angka dari seri dokumen skema bisnis):

```yaml
# Skema 1 — Paket berjenjang (contoh paket Starter)
code: starter
billing_cycle: monthly          # atau annual, annual_months_charged: 10
components:
  - { type: flat,     label: "Langganan Starter", amount: 850000 }
  - { type: one_time, label: "Implementasi",      amount: 3500000 }
entitlements:
  limits:   { sales_aktif: 3, kantor_aktif: 5, outlet_aktif: 200, gudang: 1 }
  modules:  [core, reports_basic]

# Skema 2 — Per pengguna
code: per-user
min_charge: 600000
components:
  - { type: flat,     label: "Biaya platform",         amount: 400000 }
  - { type: per_unit, label: "Sales lapangan aktif",   metric: sales_aktif,  amount: 200000, prorate: true }
  - { type: per_unit, label: "Akun kantor tambahan",   metric: kantor_aktif, amount: 50000, included_qty: 3 }
  - { type: one_time, label: "Implementasi",           amount: 3000000 }

# Skema 3 — Pokok + volume unit laku
code: hybrid-unit
max_charge: 1400000
components:
  - { type: flat,     label: "Biaya pokok (termasuk 2.000 unit)", amount: 550000 }
  - { type: per_unit, label: "Kelebihan unit laku", metric: unit_laku, amount: 125, included_qty: 2000 }
  - { type: one_time, label: "Implementasi", amount: 3000000 }

# Skema 4 — Bagi hasil omzet
code: revenue-share
min_charge: 600000
max_charge: 1500000
components:
  - { type: flat,    label: "Biaya pokok", amount: 300000 }
  - { type: percent, label: "Bagi hasil omzet laku", metric: omzet, rate_bp: 35 }
contract_defaults: { min_term_months: 12, early_exit: remaining_flat }

# Skema 5 — Lisensi + pemeliharaan
code: license
components:
  - { type: one_time, label: "Lisensi pakai permanen", amount: 20000000 }
  - { type: annual,   label: "Kontrak pemeliharaan",   amount: 3000000 }
  - { type: flat,     label: "Hosting dikelola (opsional)", amount: 400000 }
entitlements:
  limits: { pengguna_total: 10 }
```

Skema baru di luar lima ini (mis. harga bertingkat per unit, atau "pokok + per outlet aktif") cukup dibuat sebagai paket baru. Kode hanya perlu ditambah jika butuh **jenis metrik** atau **jenis komponen** baru.

### 5.4 Kontrak per mitra

**Tabel `sub_contracts`** (satu baris berlaku pada satu waktu; riwayat tetap tersimpan):

| Kolom | Isi |
|---|---|
| `plan_id`, `plan_version` | Versi paket dikunci saat kontrak dibuat ("harga terkunci selama kontrak") |
| `starts_on`, `ends_on` (nullable), `min_term_months` | Masa kontrak |
| `trial_until` | Pilot gratis (mis. 28 Feb 2027) |
| `billing_cycle` | Bisa berbeda dari bawaan paket |
| `overrides` (JSON) | Harga hasil negosiasi per komponen, mis. `{ "Biaya pokok": 500000 }` |
| `early_exit` | `none` \| `remaining_flat` \| `remaining_all` |
| `price_cap_pct_per_year` | Batas kenaikan, bawaan 10 |
| `status` | Lihat §5.6 |
| `notes`, `created_by` | Catatan negosiasi |

`sub_tariffs` yang sekarang **dipertahankan** dan dimigrasikan sebagai paket `hybrid-legacy` versi 1. Tarif yang sudah pernah dipakai tetap terbaca untuk bulan-bulan lama.

### 5.5 Hak paket (Entitlements)

```json
{
  "limits":  { "sales_aktif": 3, "kantor_aktif": 5, "outlet_aktif": 200, "gudang": 1, "pengguna_total": null },
  "modules": ["core", "reports_basic", "multi_warehouse", "analytics_plus", "maklon", "api_webhook"]
}
```

- **Modul**: `Flags::decide()` diberi satu syarat tambahan, yaitu modul harus termasuk paket (`Entitlements::allows('maklon')`). Aturan peran/pengguna yang sudah ada tetap berlaku di atasnya. Satu tempat, satu sumber kebenaran.
- **Batas**: pemeriksaan lunak.
  - 80% batas → pemberitahuan ke Pimpinan (memakai `Notifier` yang sudah ada).
  - 100% → form **tambah** pengguna/outlet/gudang menolak dengan pesan jelas ("Paket Starter berisi maks. 3 sales; hubungi tim SIGAP untuk naik paket").
  - Nota dari HP **tidak pernah** ditolak karena batas.
  - Catatan "melewati batas" disimpan di rekap bulanan, supaya aturan "2 bulan berturut-turut" bisa diperiksa.

### 5.6 Status akun mitra

```
trial ──(trial_until lewat)──► active ──(tagihan lewat 10 hari)──► grace
  ▲                              ▲                                     │ (+14 hari)
  │                              └──────(pembayaran tercatat)──────────┤
  │                                                                    ▼
ended ◄──(penghentian/kontrak habis)── suspended ◄──(+60 hari)── read_only
```

| Status | Yang terjadi di aplikasi |
|---|---|
| `trial`, `active` | Normal |
| `grace` | Banner pengingat untuk Pimpinan dan Admin Kantor |
| `read_only` | Middleware `EnsureWritable` menolak POST/PUT/DELETE kantor, **kecuali**: sinkronisasi nota dari HP, login, ekspor data, halaman Langganan. Sales tetap bisa bekerja; kantor hanya bisa melihat dan mengekspor |
| `suspended` | Hanya login Pimpinan, halaman Langganan, dan ekspor penuh |
| `ended` | Seperti `suspended`; data dihapus 90 hari kemudian lewat perintah server, setelah pemberitahuan 14 hari |

Status dihitung setiap hari oleh scheduler (`sigap:status-langganan`) dari kontrak, rekap, dan pembayaran.

**Tabel `sub_payments`** (dicatat tim pengembang): `statement_id`, `paid_on`, `amount`, `method`, `reference`, `recorded_by`. Ini perluasan kecil dari ADR 0004: invoice tetap boleh dibuat di luar SIGAP, tetapi status lunas dicatat di dalam supaya status akun bisa berjalan otomatis. Perlu ADR 0007.

### 5.7 Rekap tagihan terkunci

`sub_usage_months` diperluas (atau diganti `sub_statements`, dengan migrasi data):

**`sub_statements`**: `month`, `contract_id`, `plan_code`, `plan_version`, `subtotal`, `min_applied`, `max_applied`, `credits`, `total`, `due_on`, `status` (`open`/`paid`/`overdue`/`void`), `closed_at`, `closed_by`.

**`sub_statement_lines`**: `statement_id`, `position`, `label`, `type`, `metric`, `measured_qty`, `included_qty`, `billed_qty`, `rate`, `amount`. Baris kredit SLA dan penyesuaian manual juga masuk di sini dengan `type = credit/adjustment` dan alasannya.

**`sub_usage_snapshots`**: `month`, `metric`, `value`. Semua metrik untuk setiap bulan, apa pun skemanya, termasuk catatan batas yang terlampaui.

`CloseUsageMonth` berubah menjadi: ukur semua metrik → simpan snapshot → jalankan Mesin Tarif dengan kontrak yang berlaku → simpan rekap + baris → kunci. Rekap yang sudah dikunci tidak bisa diubah. Koreksi tagihan dibuat sebagai baris `adjustment` di rekap bulan berikutnya, sama seperti pola koreksi pembalik di modul Sales.

### 5.8 Mesin Tarif

Satu kelas murni, tanpa akses database, sehingga mudah dites dan dipakai untuk simulasi:

```php
final class RatingEngine
{
    /** @param array<string,int> $usage  metrik => nilai */
    public function rate(PlanVersion $plan, Contract $contract, array $usage, BillingMonth $month): Statement
    {
        $lines = [];
        foreach ($plan->components as $c) {
            $price = $contract->override($c) ?? $c;
            $lines[] = match ($c->type) {
                'flat'     => Line::flat($price),
                'per_unit' => Line::perUnit($price, $usage[$c->metric], $month->proration($c)),
                'percent'  => Line::percent($price, $usage[$c->metric]),
                'one_time' => $contract->isFirstStatement($month) ? Line::flat($price) : null,
                'annual'   => $contract->isAnniversary($month) ? Line::flat($price) : null,
            };
        }
        return Statement::from(array_filter($lines))
            ->clamp($plan->minCharge, $plan->maxCharge)   // one_time/annual tidak ikut dibatasi
            ->waiveIf($contract->isTrial($month));
    }
}
```

Catatan aturan:

- `min_charge`/`max_charge` hanya membatasi komponen bulanan. Biaya sekali (`one_time`) dan tahunan (`annual`) di luar batas.
- Semua angka disimpan sebagai rupiah utuh (integer), seperti `sub_tariffs` sekarang. Persen dibulatkan ke rupiah terdekat per baris.
- Bulan uji coba tetap dihitung lengkap, lalu dibebaskan dengan satu baris `credit` "Pilot gratis". Dengan begitu mitra melihat berapa yang akan ia bayar.

### 5.9 Halaman Langganan (perluasan `SubscriptionView.tsx`)

> **Sudah dibangun (16 Des 2026).** Untuk tim pengembang, halaman dibagi menjadi tab Ringkasan, Kontrak, Paket, dan Panduan. Ada kartu "Langkah pengaturan" dengan status setiap langkah. Form kontrak dan form paket dibuat bertahap (1–4), dengan penjelasan setiap jenis komponen dan contoh angka. Langkah terakhir menampilkan pratinjau tagihan yang dihitung server (`POST /subscription/plans/preview`, `POST /subscription/contracts/preview`) dengan aturan yang sama seperti tagihan sebenarnya, sebelum disimpan.

Untuk Pimpinan:

1. **Bulan berjalan**: meteran live per komponen paket, misalnya "1.240 dari 2.000 unit termasuk", dan perkiraan tagihan.
2. **Riwayat**: rekap terkunci per bulan dengan rinciannya, status lunas, dan tombol "Unduh rincian (CSV)" per metrik (per nota, per akun, per outlet).
3. **Simulasi skema lain**: tabel "kalau bulan ini pakai paket X, tagihannya Rp …", dihitung dari snapshot nyata dengan Mesin Tarif. Hanya paket `is_public`. Berguna saat negosiasi perpanjangan.
4. **Batas paket**: pemakaian terhadap batas (sales, outlet, gudang) dengan peringatan 80%.

Untuk tim pengembang (gate `subscription.manage`): kelola paket dan versinya, buat atau ubah kontrak, catat pembayaran, tambah kredit/penyesuaian, kunci bulan secara manual.

### 5.10 API

Melanjutkan `/api/v1/subscription`:

| Metode | Rute | Siapa |
|---|---|---|
| GET | `/subscription` | Pimpinan, pengembang (diperluas: kontrak, status, meteran, rekap) |
| GET | `/subscription/statements/{month}` | Pimpinan, pengembang |
| GET | `/subscription/statements/{month}/breakdown/{metric}.csv` | Pimpinan, pengembang |
| GET | `/subscription/simulate?month=` | Pimpinan, pengembang |
| GET/POST | `/subscription/plans` | Pengembang |
| POST | `/subscription/contracts` | Pengembang |
| POST | `/subscription/statements/{month}/payments` | Pengembang |
| POST | `/subscription/statements/{month}/adjustments` | Pengembang |
| POST | `/subscription/months/{month}/close` | Pengembang (sudah ada) |
| GET | `/subscription/report` | Portal Penyedia, dengan token mesin (tahap 3) |

---

## 6. Deployment dan biaya per mitra

Arsitektur sekarang: satu server per mitra (Caddy, PHP-FPM, antrean, scheduler, MySQL dalam satu VPS; dokumen 12). Ada tiga pilihan untuk banyak mitra:

| Pilihan | Cara | Biaya server per mitra | Perubahan kode | Kapan |
|---|---|---|---|---|
| A. Satu VPS per mitra | Seperti sekarang | Penuh (±Rp 250.000 + backup) | Tidak ada | 1–3 mitra; skema 5 di server mitra |
| **B. Banyak instans di satu VPS** | Satu proyek Docker Compose per mitra (database dan volume sendiri), satu Caddy bersama sebagai reverse proxy per subdomain | Turun bertahap; VPS 4 vCPU / 8 GB bisa menampung beberapa instans | Hampir tidak ada: skrip `infra/` untuk membuat instans baru | **Disarankan untuk 3–25 mitra** |
| C. Multi-tenant sungguhan | `tenant_id` di semua tabel, scope global, satu database | Paling murah | Besar dan berisiko (semua query, tes, impor, ekspor) | Baru dipertimbangkan bila lebih dari 25 mitra |

Pilihan B menjaga isolasi data antarmitra (penting untuk kepercayaan dan UU PDP) dan sejalan dengan proyeksi biaya di seri dokumen skema bisnis. **Kebutuhan memori per instans perlu diukur dulu dengan `docker stats`** (dokumen 12 §perkiraan memori) sebelum menentukan berapa instans per VPS.

### Portal Penyedia dan lisensi (tahap 3)

- **Portal Penyedia**: aplikasi kecil terpisah milik tim. Setiap instans mengirim rekap bulanan ke portal lewat `/subscription/report` dengan token mesin. Portal menampilkan semua mitra, membuat invoice, mencatat pembayaran, lalu mengirim status lunas kembali ke instans.
- **Berkas lisensi (skema 5)**: JSON bertanda tangan Ed25519 (`plan`, `entitlements`, `licensee`, `maintenance_until`, `issued_at`). Kunci publik ditanam di aplikasi, jadi verifikasinya offline. Disimpan di `storage/license.json` dan dibaca oleh `Entitlements`.
  - Lisensi kedaluwarsa **tidak mematikan aplikasi**. Hanya muncul banner "masa pemeliharaan habis", dan perintah pembaruan versi (`git pull` + `migrate`) menampilkan peringatan.
  - Lisensi tidak valid atau tidak ada di server mitra → kembali ke status baca-saja, dengan pesan yang jelas.

---

## 7. Tahapan pembangunan

| Tahap | Waktu | Isi | Skema yang jadi siap | Perkiraan |
|---|---|---|---|---|
| 0. Perbaikan cepat (**dibangun 15 Des 2026**, ADR 0005) | Sebelum final 21–22 Des 2026 | `max_charge` di `sub_tariffs`; abaikan nota hasil impor; kolom `usage_month` + isi saat nota disimpan; unduhan Excel rincian nota per bulan; 6 tes baru | **Skema 3 siap penuh untuk demo** | 1–2 hari |
| 1. Mesin tarif (**dibangun 16 Des 2026**, ADR 0006) | Januari 2027 (masa pilot) | `Metrics` (7 metrik) + `sub_active_days`; `sub_plans`, `sub_plan_components`, `sub_contracts`; `RatingEngine`; baris tagihan `sub_usage_lines` + `metrics` di `sub_usage_months`; tarif lama dipindah menjadi paket `tarif-lama`; layar paket, kontrak, dan perbandingan paket (simulasi, semula tahap 2) | Skema 1–5 secara tagihan (skema 5 tanpa berkas lisensi) | 6–8 hari |
| 2. Hak dan status | Februari–Maret 2027 | **Sudah dibangun 15 Des 2026:** batas akun lapangan, kantor, dan total pengguna di layar Pengguna (`Subscription\AccountLimits`, dicek di `SaveUser`), info biaya satu akun lagi pada paket per akun, panel "Batas paket" di halaman Langganan (peringatan mulai 80%). **Belum:** batas outlet dan gudang (baru dipantau), modul per paket ke Flags; status akun + `EnsureWritable`; `sub_payments`; kredit/penyesuaian; ADR 0007 | Semua aturan umum di dokumen skema (pilot, telat, baca-saja, SLA) | 5–6 hari |
| 3. Banyak mitra | Setelah ada 3+ mitra | Skrip instans per mitra (pilihan B); Portal Penyedia; berkas lisensi Ed25519 | Skema 5 di server mitra; proyeksi biaya per mitra | 8–10 hari |

Setiap tahap mengikuti konvensi repo: migrasi dengan prefix `sub_`, scope commit `subscription`, tes Pest di `tests/Feature/Subscription`, dan dokumen 10 §5.9a diperbarui.

### Tes yang perlu ditambahkan

- Mesin Tarif: lima skema × empat skenario (sepi, normal, ramai, ekspansi) harus menghasilkan angka yang sama persis dengan seri dokumen skema bisnis. Ini sekaligus bukti di depan juri.
- Batas bawah/atas, prorata, biaya sekali, pemeliharaan tahunan, bulan pilot.
- Nota offline yang masuk setelah penguncian tertagih di bulan berikutnya, tepat satu kali.
- Nota impor, nota batal, dan nota koreksi tidak tertagih ganda.
- Status `read_only` tetap menerima sinkronisasi nota dari HP.
- Batas paket menolak tambah sales ke-4 di Starter, tetapi tidak menolak nota.

---

## 8. Keputusan yang perlu diambil tim

1. **Skema mana yang ditawarkan di final?** Saran: skema 3 (sudah hampir siap) sebagai utama, skema 1 sebagai alternatif biaya tetap.
2. **ADR 0007**: apakah status lunas dicatat di SIGAP (disarankan), sementara invoice tetap di luar.
3. **Pilihan deployment untuk mitra ke-2 dan seterusnya**: B (banyak instans per VPS) disarankan.
4. **Definisi "sales aktif"**: login **atau** nota dalam bulan itu (disarankan), atau nota saja (lebih sederhana, tetapi sales yang hanya melihat data tidak tertagih).
5. **Harga jual rata-rata per unit**: perlu konfirmasi mitra supaya simulasi skema 4 akurat. Asumsi sementara Rp 45.000/unit.
