# Sumber pitch deck SIGAP

Bahan untuk membuat ulang `docs/pitch/SIGAP_Pitch_Deck.pptx` dan `.pdf`.

| File | Isi |
| --- | --- |
| `build.js` | Menyusun 11 slide (teks, catatan pembicara, grafik, tangkapan layar) dengan pptxgenjs |
| `shots.cjs` | Mengambil ulang tangkapan layar dari aplikasi yang sedang jalan (Playwright) |
| `shots/` | Tangkapan layar yang dipakai deck: `m-*` layar HP sales, `d-*` layar kantor. Data contoh fiktif |

## Mengubah isi slide

Teks, angka, dan catatan pembicara ada di `build.js`, satu blok per slide (`// ===== 1. Pembuka =====` dan seterusnya).

```bash
cd docs/pitch/sumber
npm install
npm run build          # menulis ../SIGAP_Pitch_Deck.pptx
```

PDF dibuat dari PPTX dengan LibreOffice:

```bash
soffice --headless --convert-to pdf --outdir .. ../SIGAP_Pitch_Deck.pptx
```

## Mengambil ulang tangkapan layar

Perlu backend dengan data contoh (`php artisan migrate:fresh --seed`) dan frontend **hasil build** di `http://localhost:4173` (atau atur `PITCH_BASE_URL`). Script masuk sebagai `sales1`, `pimpinan`, `gudang`, dan `kantor`, membuka layar, lalu memotretnya. Kunjungan tidak disimpan, jadi data tidak berubah. Peta outlet butuh internet.

```bash
cd frontend && npm install && npx playwright install chromium   # sekali
npm run build && npm run preview                                # biarkan terbuka; lanjut di terminal lain
cd ../docs/pitch/sumber
npm run shots          # menimpa isi shots/
npm run build
```

Layar kunjungan diambil dari outlet pertama milik `sales1` yang masih punya titipan dan tidak diminta cek ED, dalam keadaan tanpa sinyal. Layar hitung per ED diambil dari outlet yang punya lebih dari satu ED di rak.

## Asal angka di slide

| Slide | Angka | Sumber |
| --- | --- | --- |
| 2 | Skala mitra dan temuan | `docs/pengembangan/01_Problem_Discovery_Report.md` |
| 7 | 1,6 MB | Ukuran precache di keluaran `npm run build` |
| 8 | Jumlah PR | Riwayat merge di `main` (PR nomor 38, 17 Des 2026) |
| 8 | Halaman panduan | `docs/hackathon/laporan-jasa-pengembangan/` |
| 8 | Uji backend, frontend, 7 langkah | `vendor/bin/pest`, `npm run test`, `npm run test:demo`. Jalankan ulang sebelum mengubah angkanya |
| 10 | Harga per skema | Paket bawaan di migrasi `create_subscription_plan_tables`, dihitung `RatingEngine` dengan 3.660 unit dan omzet Rp 164,7 juta (asumsi Rp 45 rb per unit) |

## Font

Judul memakai Cambria, isi memakai Calibri. Keduanya terpasang bersama Microsoft Office. Di LibreOffice tanpa font itu, ukuran teks bisa sedikit berbeda.
Untuk PDF, pasang Carlito dan Caladea (ukurannya sama dengan Calibri dan Cambria) sebelum menjalankan LibreOffice.
