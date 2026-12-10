# Spesifikasi_Server_VPS — SIGAP CV Arba'in

9 Desember 2026 · Antech Async

Spesifikasi VPS untuk menjalankan SIGAP dengan paket `infra/docker` (Caddy, PHP-FPM, antrean, scheduler, MySQL dalam satu server). Cara memasangnya ada di README, bagian "Menjalankan di server".

**Ringkasnya: 2 vCPU, RAM 4 GB, SSD 60 GB, Ubuntu 24.04 LTS, data center di Indonesia (Jakarta), ditambah penyimpanan backup di luar server.** Perkiraan biaya: Rp 175–325 rb per bulan.

## 1. Beban yang dilayani

| Ukuran | Sekarang (uji coba) | Target desain (SRS NF-07) |
| --- | --- | --- |
| Sales | 2 | 10 |
| Outlet | ±260 | 1.000 |
| Produk | ±60 | 200 |
| Pengguna kantor, gudang, pimpinan | ±6 | ±10 |
| Kunjungan per bulan | ±520 | ±2.600 |
| Pengguna aktif bersamaan | < 10 | < 25 |

Bebannya kecil. Yang menentukan ukuran server bukan jumlah pengunjung, tetapi empat proses yang harus selalu hidup (web, antrean, scheduler, MySQL), proses build image, dan pertumbuhan foto form kunjungan.

## 2. Spesifikasi

| Komponen | Minimum (demo, 2 sales) | **Rekomendasi (uji coba s.d. Apr 2027, sampai 10 sales)** | Bila tumbuh (> 10 sales) |
| --- | --- | --- | --- |
| CPU | 1 vCPU | **2 vCPU** | 4 vCPU |
| RAM | 2 GB + swap 4 GB | **4 GB + swap 2 GB** | 8 GB |
| Disk | 40 GB SSD | **60 GB SSD/NVMe** | 100 GB, atau database terpisah |
| Virtualisasi | KVM | **KVM** (bukan OpenVZ/LXC; Docker butuh virtualisasi penuh) | KVM |
| Sistem operasi | Ubuntu 24.04 LTS 64-bit | **Ubuntu 24.04 LTS 64-bit** (atau Debian 12) | sama |
| Arsitektur | x86_64 | **x86_64** (ARM64 juga bisa; semua image mendukungnya) | sama |
| Lokasi | Indonesia | **Jakarta** | Jakarta |
| IP | IPv4 publik tetap | **IPv4 publik tetap** | sama |
| Kuota trafik | ≥ 500 GB/bulan | **≥ 1 TB/bulan** atau tanpa batas | sama |

Pada spesifikasi minimum, build image bisa kehabisan memori. Tambahkan swap 4 GB, atau build image di komputer lain lalu kirim ke server.

### Kenapa RAM 4 GB

Perkiraan pemakaian memori saat berjalan (cek ulang di server dengan `docker stats`):

| Proses | Perkiraan |
| --- | --- |
| Sistem operasi + Docker | 400 MB |
| MySQL 8.4 (buffer pool bawaan 128 MB) | 450 MB |
| PHP-FPM untuk web (bawaan image: sampai 5 proses × ±60 MB) | 300 MB |
| Pekerja antrean (`queue:work`) | 80 MB |
| Scheduler (`schedule:work`) | 80 MB |
| Caddy (HTTPS dan PWA) | 40 MB |
| **Jumlah saat normal** | **±1,4 GB** |

Ada tiga puncak di atas angka itu:
- **Build image:** `npm ci` dan `npm run build` untuk PWA butuh tambahan 1,5–2 GB.
- **Backup harian pukul 01.30:** `mysqldump` dan pembuatan zip berisi seluruh foto.
- **Impor Excel:** file sampai 10 MB.

Dengan RAM 2 GB, server sering memakai swap dan terasa lambat. Dengan 4 GB, ada ruang untuk ketiganya.

### Kenapa disk 60 GB

Perkiraan untuk 2 tahun:

| Isi | 2 sales | 10 sales |
| --- | --- | --- |
| Sistem operasi | 8 GB | 8 GB |
| Image Docker dan cache build (dibersihkan berkala dengan `docker system prune`) | 6 GB | 6 GB |
| Database | < 1 GB | ±2 GB |
| Foto form kunjungan (≤ 200 KB per foto, SRS NF-02) | ±2,5 GB | ±12 GB |
| Backup lokal (dibatasi 5 GB di `config/backup.php`) | 5 GB | 5 GB |
| Log | 1 GB | 1 GB |
| **Jumlah** | **±24 GB** | **±34 GB** |

Disk 60 GB memberi ruang cadangan hampir 2 kali lipat.

### Kuota trafik

- Pemakaian aplikasi kecil: sales ≤ 5 MB per hari (NF-02), atau ±1 GB per bulan untuk 10 sales, ditambah beberapa GB untuk layar kantor.
- Yang besar adalah **backup ke luar server.** Setiap backup berisi seluruh foto, jadi dengan foto 2 GB, kirimannya bisa ±60 GB per bulan.
- Kuota 1 TB per bulan sudah sangat cukup.

## 3. Jaringan dan domain

| Kebutuhan | Keterangan |
| --- | --- |
| Port terbuka | 22/TCP (SSH, sebaiknya dibatasi), 80/TCP dan 443/TCP (HTTPS; port 80 dipakai Let's Encrypt), 443/UDP (HTTP/3, opsional) |
| Port tertutup | 3306 (MySQL) hanya di `127.0.0.1`, sudah diatur di `compose.yaml`. Akses dari laptop lewat SSH tunnel |
| Domain | Rekor DNS A mengarah ke IP server. Untuk dipakai mitra, sebaiknya `.co.id` atas nama CV Arba'in: domain `.my.id` diperuntukkan bagi perorangan |
| HTTPS | Otomatis oleh Caddy (Let's Encrypt), asal domain sudah mengarah ke server sebelum `docker compose up` |

## 4. Perangkat lunak di server

| Perangkat lunak | Versi |
| --- | --- |
| Docker Engine | 24 atau lebih baru |
| Docker Compose (plugin) | v2 |
| Git | untuk `git pull` versi baru |
| Pengaman | `ufw` (hanya port di atas), `fail2ban`, `unattended-upgrades` |

PHP, Node, MySQL, dan Caddy tidak perlu dipasang di server; semuanya ada di dalam image.

## 5. Layanan pendukung di luar server

| Layanan | Untuk apa | Status sekarang |
| --- | --- | --- |
| **Penyimpanan backup di luar server** (S3-compatible, ±50 GB) | Backup harian tetap ada walau server rusak atau terhapus | **Belum siap.** Disk `backups` masih folder lokal di server, dan paket `league/flysystem-aws-s3-v3` belum ada di `backend/composer.json`. Perlu ditambahkan, lalu `BACKUP_DISK` diarahkan ke disk S3 |
| **SMTP untuk email** | Kabar bila backup gagal (`BACKUP_NOTIFY_EMAIL`) | **Belum aktif.** `.env.example` memakai `MAIL_MAILER=log`, sehingga kegagalan backup hanya tercatat di log dan tidak ada yang tahu |
| **Pemantau uptime** (yang gratis pun cukup) | Memberi tahu bila aplikasi mati | Belum ada. Arahkan ke `https://<domain>/up` |
| **Snapshot VPS** dari penyedia | Titik kembali sebelum `migrate` atau versi baru | Tergantung penyedia |

## 6. Syarat penyedia VPS

- Data center di Indonesia: dekat dengan HP sales (lebih cepat), dan lebih aman untuk data pribadi PIC outlet (UU PDP).
- Virtualisasi KVM, akses root, dan konsol darurat dari panel (untuk masuk bila SSH terkunci).
- Fitur snapshot atau backup VPS.
- Bisa naik spesifikasi (RAM, disk) tanpa pindah server.
- Faktur atas nama perusahaan, bila nanti dibayar mitra.
- Target uptime ≥ 99,5%.

## 7. Perkiraan biaya

| Pos | Per bulan |
| --- | --- |
| VPS 2 vCPU / 4 GB / 60 GB, Jakarta | Rp 150–275 rb |
| Penyimpanan backup S3-compatible ±50 GB | Rp 20–50 rb |
| Domain `.co.id` (±Rp 300 rb per tahun) | ±Rp 25 rb |
| HTTPS, Web Push, pemantau uptime, SMTP volume kecil | Rp 0 |
| **Jumlah** | **±Rp 175–325 rb** |

Angka ini perkiraan harga pasar, belum termasuk pajak. Pastikan dengan penawaran 2–3 penyedia. Angka biaya di pitch deck (± Rp 275 rb per bulan) ada di dalam rentang ini.

## 8. Daftar periksa setelah server siap

1. Masuk SSH dengan kunci, matikan login root dengan kata sandi, aktifkan `ufw` dan `fail2ban`.
2. Buat swap (2 GB untuk RAM 4 GB, 4 GB untuk RAM 2 GB).
3. Pasang Docker dan Compose, lalu `git clone` repo.
4. Ikuti README "Menjalankan di server": isi `infra/docker/.env`, `build`, `key:generate`, `webpush:vapid`, `up -d`, `migrate --force --seed`, `sigap:admin-pertama`.
5. Simpan `APP_KEY` dan kunci VAPID di tempat aman di luar server. Jangan dibuat ulang setelah dipakai: data terenkripsi dan langganan push di HP terikat ke kunci itu.
6. Uji backup: `docker compose -f infra/docker/compose.yaml run --rm app php artisan backup:run`, lalu pastikan berkasnya ada di penyimpanan luar.
7. Pasang pemantau uptime ke `https://<domain>/up`.
8. Setelah seminggu berjalan, cek `docker stats` dan `df -h`, lalu bandingkan dengan perkiraan di atas.
