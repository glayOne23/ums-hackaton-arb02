# Sumber dokumen panduan

| File | Hasil |
| --- | --- |
| `SOP_Sales.html` | `../SOP_Sales.pdf`, SOP sales lapangan (SOP-SLS-01) |
| `SOP_Admin_Kantor.html` | `../SOP_Admin_Kantor.pdf`, SOP Admin Kantor (SOP-KTR-01) |
| `SOP_Admin_Gudang.html` | `../SOP_Admin_Gudang.pdf`, SOP Admin Gudang (SOP-GDG-01) |

Ubah isi di file HTML-nya, lalu buat ulang PDF dengan Chromium milik Playwright (sudah terpasang untuk tes e2e frontend):

```bash
cd frontend
NODE_PATH=$PWD/node_modules node ../docs/panduan/sumber/render-pdf.cjs SOP_Sales          # atau SOP_Admin_Kantor, SOP_Admin_Gudang
```

Gaya tampilan bersama ada di `sop.css`; gambar di `gambar/`. Saat isi SOP berubah, naikkan versi di kepala dokumen, di tabel riwayat versi (bagian Pengesahan), dan di `<meta name="doc-code">` (dipakai kaki halaman).
