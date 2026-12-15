# 0006 — Paket dan kontrak langganan (model bisnis sebagai data)

Tanggal: 2026-12-16 · Status: usulan · Pemutus: (lead developer)

## Konteks

ADR 0004 hanya mengenal satu rumus tagihan: biaya pokok + kelebihan nota atau unit × harga. Kajian skema bisnis (seri dokumen "Skema Bisnis SIGAP" dan dokumen 13) menghasilkan lima model: paket berjenjang, per pengguna, pokok + unit laku, bagi hasil omzet, dan lisensi + pemeliharaan. Model mana yang dipakai bisa berubah setelah negosiasi, berbeda antarmitra, atau berganti di tengah jalan, tanpa boleh mengubah tagihan yang sudah dikunci.

## Keputusan

- **Paket adalah data** (`sub_plans` + `sub_plan_components`): daftar komponen `flat`, `per_unit`, `percent`, `one_time`, `annual`, dengan `min_charge` dan `max_charge`. Paket berversi; versi yang tersimpan tidak diubah. Tujuh paket bawaan (lima skema) diisi oleh migrasi.
- **Kontrak** (`sub_contracts`) menunjuk satu versi paket mulai bulan tertentu, dengan uji coba gratis, cara bayar bulanan/tahunan, masa minimal, dan harga khusus per komponen.
- **Semua metrik selalu diukur** (`Subscription\Metrics`): nota, unit laku, omzet, sales aktif, pengguna kantor aktif, outlet aktif, gudang. Pengguna aktif dicatat di `sub_active_days` setiap kali token Sanctum dipakai.
- **Satu mesin tarif murni** (`Subscription\Rating\RatingEngine`) menghitung tagihan bulan berjalan, tagihan yang dikunci, dan perbandingan paket untuk Pimpinan.
  - Batas bawah dan atas hanya untuk bagian bulanan.
  - Biaya sekali ditagih di bulan berbayar pertama; biaya tahunan di bulan itu dan setiap 12 bulan sesudahnya.
  - Bulan uji coba dihitung penuh lalu dibebaskan dengan baris kredit.
- **Bulan yang dikunci menyimpan baris tagihannya** (`sub_usage_lines`) dan semua metriknya, sehingga perubahan paket atau kontrak tidak mengubahnya.
- **Menu tarif lama dihapus.** Tarif yang ada dipindah menjadi paket `tarif-lama` + kontrak oleh migrasi, dan bulan yang sudah dikunci diberi baris tagihan dari kolom lamanya, dengan total yang sama.

## Akibat

- API: `POST /subscription/tariffs` diganti `POST /subscription/plans` dan `POST /subscription/contracts`. `GET /subscription` mengembalikan metrik, baris tagihan, kontrak, perbandingan paket, dan (untuk tim pengembang) daftar paket.
- `entitlements` paket (batas dan modul) baru disimpan; penegakannya, status akun (baca-saja saat telat bayar), dan pencatatan pembayaran adalah Tahap 2 (dokumen 13 §7, ADR 0007).
- Skema 5 sudah bisa ditagih, tetapi berkas lisensi untuk server mitra baru dibangun di Tahap 3.
- Dokumen 02 (LG-01–LG-05), 10 §5.9a, 13, dan panduan penggunaan sudah diperbarui.
