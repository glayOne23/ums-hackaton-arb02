# 0004 — Pemakaian langganan dan akses tim pengembang

Tanggal: 2026-12-11 · Status: diterima · Pemutus: Ridwan Renaldi (lead developer)

## Konteks

Setelah masa pendampingan, aplikasi direncanakan ditagihkan ke mitra dengan biaya pokok per bulan ditambah biaya pemakaian. Dasar pemakaiannya belum pasti: jumlah nota atau unit produk terjual. Mitra (Pimpinan) perlu bisa melihat angka pemakaiannya supaya tagihan bisa dipercaya. Yang mengatur tarif adalah tim pengembang, bukan mitra.

Masalahnya, admin mitra bisa mencentang izin apa pun di layar Peran & izin (W9). Kalau hak mengatur tarif berupa izin biasa, mitra bisa memberikannya kepada dirinya sendiri.

## Keputusan

- **Prefix baru `sub_`** (modul `Subscription`, scope commit `subscription`, folder frontend `subscription`) untuk dua tabel:
  - `sub_tariffs`: tarif yang berlaku mulai bulan tertentu;
  - `sub_usage_months`: rekap pemakaian per bulan yang dikunci.
- **Kedua dasar hitung selalu dicatat**: jumlah nota berlaku dan unit terjual. Tarif memilih salah satunya, jadi model bisnis bisa berganti tanpa kehilangan riwayat.
- **Bulan yang sudah lewat dikunci** setiap tanggal 1 (`sigap:tutup-pemakaian`). Koreksi nota atau tarif baru tidak mengubah tagihan yang sudah dikirim.
- **Tim pengembang ditandai dengan kolom `auth_users.is_developer`**, bukan dengan peran atau izin:
  - akunnya dibuat dan dicabut hanya lewat server (`sigap:pengembang`);
  - akunnya tidak tampil dan tidak bisa diubah di layar Pengguna mitra;
  - gate `subscription.manage` hanya berlaku untuk akun ini dan tidak ada di katalog izin.
- **Pimpinan mendapat izin `subscription.view`** (hanya melihat). Izin ini ditambahkan lewat migrasi, supaya server yang sudah berjalan ikut mendapatkannya tanpa menjalankan seeder.

## Akibat

- Penerbitan invoice dan pencatatan pembayaran langganan **tidak** dibuat di aplikasi. Keduanya dikerjakan tim di luar SIGAP berdasarkan rekap bulanan.
- Akun pengembang hanya membuka menu Langganan. Kalau nanti perlu akses dukungan teknis yang lebih luas, buat ADR baru, karena menyangkut data mitra.
- Bulan sebelum fitur ini dipasang tidak pernah dikunci otomatis. Bisa dikunci manual lewat `sigap:tutup-pemakaian YYYY-MM` bila perlu.
