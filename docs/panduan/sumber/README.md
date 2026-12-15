# Sumber dokumen panduan

| File | Hasil |
| --- | --- |
| `SOP_Sales.html` | `../SOP_Sales.pdf`, SOP sales lapangan (SOP-SLS-01) |

Ubah isi di file HTML-nya, lalu buat ulang PDF dengan Chromium milik Playwright (sudah terpasang untuk tes e2e frontend):

```bash
cd frontend
NODE_PATH=$PWD/node_modules node ../docs/panduan/sumber/render-pdf.cjs SOP_Sales
```

Saat isi SOP berubah, naikkan versi di kepala dokumen, di tabel riwayat versi (bagian Pengesahan), dan di kaki halaman (`render-pdf.cjs`).
