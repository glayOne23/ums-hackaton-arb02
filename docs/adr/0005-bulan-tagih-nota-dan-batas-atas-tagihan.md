# 0005 — Bulan tagih nota dan batas atas tagihan langganan

Tanggal: 2026-12-15 · Status: usulan · Pemutus: (lead developer)

## Konteks

ADR 0004 menghitung pemakaian per bulan menurut `transacted_at` dan mengunci bulan yang sudah lewat setiap tanggal 1. Ada dua celah:

- Nota yang dibuat offline di akhir bulan dan baru sampai di server setelah bulan itu dikunci tidak masuk tagihan mana pun. Angka live bulan lama juga tidak lagi cocok dengan angka yang dikunci.
- Skema bisnis "pokok + volume" (dokumen 13, skema 3) menjanjikan batas atas tagihan, tetapi tarif belum bisa menyimpannya.

## Keputusan

- Setiap nota mendapat `sls_transactions.usage_month`, diisi sekali saat nota disimpan (hook `creating` di model `Transaction`):
  - bulan `transacted_at`, bila bulan itu belum dikunci;
  - bulan sesudah bulan terakhir yang dikunci, bila sudah;
  - nota pengganti (koreksi) mengikuti `usage_month` nota aslinya, sehingga tidak pernah tertagih dua kali.
- Pemakaian dihitung menurut `usage_month`, bukan `transacted_at`. Laporan operasional tetap memakai `transacted_at`.
- Nota dengan `import_batch_id` tidak dihitung (pengaman; impor saat ini belum membuat nota).
- Tarif mendapat `max_charge` (boleh kosong). Tagihan = min(pokok + kelebihan × harga, `max_charge`). Nilainya ikut disalin ke `sub_usage_months` saat bulan dikunci.
- Pimpinan bisa mengunduh rincian nota per bulan (`GET /subscription/months/{bulan}/breakdown`, Excel) untuk mencocokkan angka.

## Akibat

- Nota lama diisi `usage_month` dari bulan `transacted_at` oleh migrasi, jadi angka bulan yang sudah berjalan tidak berubah.
- Nota yang terlambat sampai muncul di tagihan bulan berjalan, bukan bulan terjadinya. Ini disebut di aturan kontrak (dokumen skema bisnis 3).
- Dokumen 10 §5.8 dan §5.9a sudah diperbarui. Rancangan lanjutan (paket, kontrak, status akun) ada di dokumen 13.
