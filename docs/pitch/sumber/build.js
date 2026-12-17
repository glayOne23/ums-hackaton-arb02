const pptxgen = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const L = require("react-icons/lu");
/**
 * Membuat docs/pitch/SIGAP_Pitch_Deck.pptx dari tangkapan layar di ./shots.
 * Cara pakai ada di README.md folder ini.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const JSZip = require("jszip");

const OUT = path.resolve(process.argv[2] || path.join(__dirname, "..", "SIGAP_Pitch_Deck.pptx"));
const RAW = path.join(__dirname, "shots");
// Gambar desktop dipotong (tanpa menu samping) ke folder sementara
const SHOT = fs.mkdtempSync(path.join(os.tmpdir(), "sigap-pitch-")) + "/";
const CROPS = {
  "d-dashboard": [540, 140, 1980, 1460], "d-requests": [540, 140, 1980, 1460], "d-billing": [540, 140, 1980, 1460],
  "d-map": [512, 140, 2048, 1160], "d-reports": [512, 140, 2048, 1160], "d-settings": [512, 140, 2048, 1160], "d-corrections": [512, 140, 2048, 1160],
  "d-expiry": [540, 140, 1980, 1460],
};
async function prepareShots() {
  for (const f of fs.readdirSync(RAW).filter((f) => f.endsWith(".png"))) fs.copyFileSync(path.join(RAW, f), SHOT + f);
  for (const [name, [left, top, width, height]] of Object.entries(CROPS)) {
    await sharp(path.join(RAW, name + ".png")).extract({ left, top, width, height }).toFile(SHOT + name + "-crop.png");
  }
}

// pptxgenjs tidak bisa menulis warna tema; tulis langsung ke ppt/theme/theme1.xml
async function applyTheme(file, theme) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file), { createFolders: false });
  const part = "ppt/theme/theme1.xml";
  let xml = await zip.file(part).async("string");
  const esc = (v) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const order = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  const scheme = `<a:clrScheme name="${esc(theme.name)}">` + order.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k]}"/></a:${k}>`).join("") + "</a:clrScheme>";
  xml = xml.replace(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/, scheme)
    .replace(/(<a:majorFont><a:latin typeface=")[^"]*/, `$1${esc(theme.headFontFace)}`)
    .replace(/(<a:minorFont><a:latin typeface=")[^"]*/, `$1${esc(theme.bodyFontFace)}`)
    .replace(/(<a:theme [^>]*name=")[^"]*/, `$1${esc(theme.name)}`)
    .replace(/<a:fontScheme name="[^"]*"/, `<a:fontScheme name="${esc(theme.name)}"`);
  zip.file(part, xml);
  // Tanpa entri folder kosong: berkas seperti itu gagal dibuka sebagian layanan cloud
  const out = new JSZip();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) out.file(name, await entry.async("nodebuffer"), { createFolders: false });
  }
  fs.writeFileSync(file, await out.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

const THEME = {
  name: "SIGAP Herbal",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1C2A22", lt1: "FFFFFF", dk2: "14532D", lt2: "EEF4EC",
    accent1: "15803D", accent2: "C2710C", accent3: "0F766E", accent4: "65A30D",
    accent5: "57534E", accent6: "B91C1C", hlink: "15803D", folHlink: "0F766E",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "SIGAP — Pitch Deck Desember 2026";
pres.subject = "UMS Health Innovation Hackathon 2026 · ARB-02";
pres.author = "Tim Antech Async";
pres.company = "Antech Async";
const C = pres.SchemeColor;
const W = 13.333;
const M = 0.6;

pres.defineSlideMaster({
  title: "SIGAP_DARK",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 2.2, w: 7.4, h: 1.5, fontSize: 60, bold: true, color: C.background1, fontFace: THEME.headFontFace, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: M, y: 3.85, w: 7.4, h: 1.3, fontSize: 22, color: C.background2, valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "SIGAP_CONTENT",
  background: { color: C.background1 },
  margin: [0.5, 0.6, 0.6, 0.6],
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.35, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, color: C.text2, fontFace: THEME.headFontFace, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { text: { text: "SIGAP · Tim Antech Async · ARB-02", options: { x: M, y: 7.0, w: 6, h: 0.3, fontSize: 10, color: C.accent5, margin: 0 } } },
  ],
  slideNumber: { x: W - M - 0.5, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: HEX.accent5, align: "right" },
});

// ---------- helpers ----------
const iconCache = {};
async function icon(name, color = "FFFFFF") {
  const key = name + color;
  if (!iconCache[key]) {
    const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(L[name], { color: "#" + color, size: 256 }));
    const buf = await sharp(Buffer.from(svg)).png().toBuffer();
    iconCache[key] = "image/png;base64," + buf.toString("base64");
  }
  return iconCache[key];
}
async function badge(slide, name, x, y, d, fill, id) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: "badge-" + id });
  const p = d * 0.25;
  slide.addImage({ data: await icon(name), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, objectName: "icon-" + id, altText: id });
}
function card(slide, x, y, w, h, fill, id) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { type: "none" }, objectName: id });
}
function txt(slide, text, opts) {
  slide.addText(text, { isTextBox: true, margin: 0, color: C.text1, fontSize: 14, valign: "top", ...opts });
}
function lead(slide, time, text) {
  txt(slide, [
    ...(time ? [{ text: time + "  ·  ", options: { bold: true, italic: false, color: C.accent2 } }] : []),
    { text },
  ], { x: M, y: 1.15, w: W - 2 * M, h: 0.45, fontSize: 18, color: C.accent5, italic: true, objectName: "lead" });
}
function source(slide, text) {
  txt(slide, text, { x: 6.3, y: 7.0, w: W - M - 0.7 - 6.3, h: 0.3, fontSize: 10, color: C.accent5, align: "right", valign: "middle", objectName: "source" });
}
const shadow = () => ({ type: "outer", blur: 10, offset: 4, angle: 90, color: "000000", opacity: 0.25 });
// Phone frame around a 390x844 screenshot; returns the screen box for marks
function phone(slide, file, x, y, h, id, alt) {
  const pad = 0.09;
  const ih = h - 2 * pad, iw = ih * 390 / 844;
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: iw + 2 * pad, h, rectRadius: 0.22, fill: { color: C.text1 }, line: { type: "none" }, shadow: shadow(), objectName: "phone-" + id });
  slide.addImage({ path: SHOT + file, x: x + pad, y: y + pad, w: iw, h: ih, objectName: "screen-" + id, altText: alt });
  return { x: x + pad, y: y + pad, w: iw, h: ih, fw: iw + 2 * pad };
}
// Laptop-like frame around a cropped desktop screenshot (ratio = w/h)
function screen(slide, file, x, y, w, ratio, id, alt) {
  const pad = 0.07;
  const iw = w - 2 * pad, ih = iw / ratio;
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: ih + 2 * pad, rectRadius: 0.08, fill: { color: C.text1 }, line: { type: "none" }, shadow: shadow(), objectName: "frame-" + id });
  slide.addImage({ path: SHOT + file, x: x + pad, y: y + pad, w: iw, h: ih, objectName: "screen-" + id, altText: alt });
  return ih + 2 * pad;
}
// Numbered marker on a phone screen at css pixel (cx, cy)
function mark(slide, box, cx, cy, n) {
  const d = 0.42;
  const x = box.x + (cx / 390) * box.w - d / 2, y = box.y + (cy / 844) * box.h - d / 2;
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: C.accent2 }, line: { color: C.background1, width: 2 }, objectName: "mark-" + n });
  txt(slide, String(n), { x, y, w: d, h: d, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle", objectName: "mark-n-" + n });
}
function numbered(slide, n, head, body, x, y, w) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: 0.42, h: 0.42, fill: { color: C.accent2 }, line: { type: "none" }, objectName: "num-" + n });
  txt(slide, String(n), { x, y, w: 0.42, h: 0.42, fontSize: 14, bold: true, color: C.background1, align: "center", valign: "middle", objectName: "num-n-" + n });
  txt(slide, head, { x: x + 0.6, y: y - 0.02, w: w - 0.6, h: 0.38, fontSize: 17, bold: true, color: C.text2, objectName: "num-h-" + n });
  if (body) txt(slide, body, { x: x + 0.6, y: y + 0.36, w: w - 0.6, h: 0.5, fontSize: 14, color: C.accent5, objectName: "num-d-" + n });
}

(async () => {
  await prepareShots();
  // ===== 1. Pembuka =====
  pres.addSection({ title: "Pembuka" });
  let s = pres.addSlide({ masterName: "SIGAP_DARK", sectionTitle: "Pembuka" });
  txt(s, "UMS HEALTH INNOVATION HACKATHON 2026 · TANTANGAN ARB-02", { x: M, y: 1.4, w: 8, h: 0.4, fontSize: 14, bold: true, color: "B7D98A", charSpacing: 2, objectName: "kicker" });
  s.addText("SIGAP", { placeholder: "title" });
  s.addText("Satu catatan kunjungan sales, langsung menjadi stok, tagihan, dan laporan pimpinan.", { placeholder: "body" });
  txt(s, "CRM & Inventory untuk CV Arba'in Jaya Mandiri, produsen dan distributor herbal di Surakarta", { x: M, y: 5.25, w: 7.0, h: 0.6, fontSize: 16, color: C.background2, objectName: "partner" });
  txt(s, "Tim Antech Async · Purwo Setiawan · Ridwan Renaldi · Muhammad Hammam Islami · Reza Amin Thohari", { x: M, y: 6.55, w: 8.4, h: 0.4, fontSize: 14, color: C.background2, objectName: "team" });
  s.addShape(pres.shapes.OVAL, { x: 8.75, y: 1.55, w: 4.3, h: 4.3, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "hero-circle" });
  phone(s, "m-visit-offline.png", 9.75, 0.75, 6.0, "hero", "Layar kunjungan SIGAP di HP sales, tersimpan tanpa sinyal");
  s.addNotes("Pembuka. Kami akan bercerita tentang satu hari Endri, sales CV Arba'in, sebelum dan sesudah memakai SIGAP. Yang tampak di HP ini adalah layar aplikasi yang sudah jalan, bukan desain. Semua nama outlet dan angka di layar adalah data contoh.");

  // ===== 2. Sebelum: perjalanan satu nota =====
  pres.addSection({ title: "Cerita" });
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Cerita" });
  s.addText("Hari ini, satu nota menempuh lima tangan", { placeholder: "title" });
  lead(s, "Sebelum SIGAP", "Perjalanan satu kunjungan Endri, dari data Oktober 2026 dan wawancara mitra");
  const asis = [
    ["LuReceipt", "Endri, di outlet", "Menulis sisa dan laku di nota kertas bercap", "Tidak tahu outlet mana yang sudah lama terlewat"],
    ["LuSmartphone", "Endri, sore hari", "Mengirim foto nota lewat WhatsApp", "Nota menumpuk, mudah terselip"],
    ["LuFileSpreadsheet", "Admin kantor", "Mengetik ulang ke 4–5 file Excel", "\"tk dewi murni gading\" tercatat 3×; nama produk beda tiap file"],
    ["LuWarehouse", "Gudang", "Menghitung stok di catatan sendiri", "Batch dan ED di rak outlet tidak tercatat"],
    ["LuChartColumn", "Pimpinan", "Baru melihat rekap di akhir bulan", "Outlet terlewat sejak Maret; perputaran produk utama ±50%"],
  ];
  const aw = (W - 2 * M) / asis.length;
  s.addShape(pres.shapes.LINE, { x: M + aw / 2, y: 2.3, w: aw * (asis.length - 1), h: 0, line: { color: HEX.accent5, width: 2, dashType: "dash" }, objectName: "asis-line" });
  for (let i = 0; i < asis.length; i++) {
    const [ic, who, act, pain] = asis[i];
    const cx = M + i * aw + aw / 2;
    await badge(s, ic, cx - 0.45, 1.85, 0.9, C.accent5, "asis-" + i);
    txt(s, who, { x: cx - aw / 2 + 0.1, y: 2.9, w: aw - 0.2, h: 0.4, fontSize: 17, bold: true, color: C.text2, align: "center", objectName: "asis-who-" + i });
    txt(s, act, { x: cx - aw / 2 + 0.15, y: 3.3, w: aw - 0.3, h: 0.75, fontSize: 14, color: C.text1, align: "center", objectName: "asis-act-" + i });
    card(s, cx - aw / 2 + 0.1, 4.15, aw - 0.2, 1.3, "FBEAEA", "asis-pain-" + i);
    txt(s, pain, { x: cx - aw / 2 + 0.25, y: 4.28, w: aw - 0.5, h: 1.05, fontSize: 14, color: C.accent6, align: "center", valign: "middle", objectName: "asis-pain-t-" + i });
  }
  const st = [["2", "sales"], ["±260", "outlet titip jual"], ["±60", "produk"], ["7", "kabupaten/kota"], ["±260", "kunjungan per sales per bulan"]];
  st.forEach(([n, l], i) => {
    const x = M + i * aw;
    txt(s, [{ text: n + " ", options: { bold: true, color: C.accent1, fontSize: 28, fontFace: THEME.headFontFace } }, { text: l, options: { color: C.accent5, fontSize: 14 } }],
      { x: x + 0.1, y: 5.75, w: aw - 0.2, h: 0.9, align: "center", valign: "middle", objectName: "scale-" + i });
  });
  source(s, "Sumber: 01 Problem Discovery Report, temuan T1–T7");
  s.addNotes("Ini perjalanan satu nota hari ini. Endri menulis di nota kertas, mengirim fotonya lewat WhatsApp, admin mengetik ulang ke empat sampai lima file Excel, gudang punya catatan sendiri, dan pimpinan baru tahu di akhir bulan. Di setiap tangan ada masalah yang kami temukan di data Oktober 2026. Skalanya: 2 sales, sekitar 260 outlet, 60 produk, 7 kabupaten/kota.");

  // ===== 3. Pagi =====
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Cerita" });
  s.addText("Pagi: Endri tahu ke mana dan membawa apa", { placeholder: "title" });
  lead(s, "07.30", "Sebelum berangkat, Endri cukup membuka SIGAP di HP");
  const p1 = phone(s, "m-tasks.png", M, 1.8, 5.05, "tasks", "Layar Tugas hari ini: outlet yang perlu didatangi beserta alasannya");
  const p2 = phone(s, "m-today.png", M + p1.fw + 0.4, 1.8, 5.05, "today", "Layar Hari ini: tugas tersisa, uang dibawa, stok bawaan per ED");
  mark(s, p1, 390, 190, 1); mark(s, p1, 390, 493, 2); mark(s, p1, 390, 697, 3);
  mark(s, p2, 390, 393, 4); mark(s, p2, 390, 740, 5);
  const cx3 = M + 2 * p1.fw + 1.0, cw3 = W - M - cx3;
  numbered(s, 1, "Tugas hari ini", "Hanya outlet yang perlu didatangi hari ini", cx3, 1.95, cw3);
  numbered(s, 2, "Daftar atau peta", "Petunjuk arah dibuka di Google Maps", cx3, 2.95, cw3);
  numbered(s, 3, "Alasan di setiap outlet", "Jadwal kunjungan, tagihan jatuh tempo, atau barang dekat ED", cx3, 3.95, cw3);
  numbered(s, 4, "Stok bawaan per ED", "Tahu isi mobil tanpa catatan terpisah", cx3, 4.95, cw3);
  numbered(s, 5, "Minta barang ke gudang", "Dikirim dari HP, gudang mendapat notifikasi", cx3, 5.95, cw3);
  source(s, "Tangkapan layar aplikasi, 17 Des 2026 · data contoh");
  s.addNotes("Pagi hari Endri membuka SIGAP. Layar pertamanya adalah Tugas hari ini: outlet yang perlu didatangi, lengkap dengan alasannya, yaitu jadwal kunjungan sudah lewat, ada tagihan jatuh tempo, atau ada barang yang mendekati kedaluwarsa. Outlet bisa dilihat sebagai daftar atau peta, dan petunjuk arah dibuka di Google Maps. Di layar Hari ini ia melihat uang yang dibawa dan stok bawaan per ED, lalu meminta barang ke gudang dari HP. Tidak ada lagi outlet yang terlupa berbulan-bulan.");

  // ===== 4. Di outlet =====
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Cerita" });
  s.addText("Di outlet: tanpa sinyal, cukup ubah sisa di rak", { placeholder: "title" });
  lead(s, "10.00", "Di toko langganan, sinyal hilang. Endri tetap bekerja seperti biasa");
  const ph = 4.4, gap = 0.62;
  const v1 = phone(s, "m-visit.png", M, 1.8, ph, "v1", "Layar kunjungan: sisa titipan sudah terisi");
  const v2 = phone(s, "m-visit-offline.png", M + v1.fw + gap, 1.8, ph, "v2", "Sisa diubah, laku dan rupiah dihitung otomatis, tersimpan di HP");
  const v3 = phone(s, "m-bill.png", M + 2 * (v1.fw + gap), 1.8, ph, "v3", "Bayar dan simpan, dengan saran tagih");
  for (let i = 0; i < 2; i++) {
    s.addShape(pres.shapes.RIGHT_ARROW, { x: M + (i + 1) * v1.fw + i * gap + 0.1, y: 1.8 + ph / 2 - 0.2, w: gap - 0.2, h: 0.4, fill: { color: C.accent2 }, line: { type: "none" }, objectName: "flow-" + i });
  }
  const caps = [["1  Sisa sudah terisi", "dari kunjungan lalu"], ["2  Ubah yang berkurang", "laku dan Rp dihitung sendiri"], ["3  Bayar & simpan", "saran tagih, foto form"]];
  caps.forEach(([h, d], i) => {
    const x = M + i * (v1.fw + gap) - 0.1;
    txt(s, h, { x, y: 6.3, w: v1.fw + 0.2, h: 0.32, fontSize: 15, bold: true, color: C.text2, align: "center", objectName: "cap-h-" + i });
    txt(s, d, { x, y: 6.6, w: v1.fw + 0.2, h: 0.25, fontSize: 12, color: C.accent5, align: "center", objectName: "cap-d-" + i });
  });
  const rx = M + 3 * v1.fw + 2 * gap + 0.55, rw4 = W - M - rx;
  card(s, rx, 1.8, rw4, 1.75, C.text2, "offline-card");
  await badge(s, "LuWifiOff", rx + 0.25, 2.0, 0.6, C.accent2, "offline");
  txt(s, "Tersimpan di HP", { x: rx + 1.0, y: 2.05, w: rw4 - 1.2, h: 0.5, fontSize: 18, bold: true, color: C.background1, valign: "middle", objectName: "offline-h" });
  txt(s, "Nota terkirim sendiri saat sinyal kembali, tepat satu kali, tidak dobel", { x: rx + 0.25, y: 2.75, w: rw4 - 0.5, h: 0.95, fontSize: 14, color: C.background2, objectName: "offline-d" });
  [["≤ 15 dtk", "target bila tidak ada yang laku"], ["≤ 2 mnt", "target kunjungan biasa, tanpa ketik huruf"]].forEach(([n, l], i) => {
    const y = 3.95 + i * 1.3;
    txt(s, n, { x: rx, y, w: rw4, h: 0.7, fontSize: 36, bold: true, color: C.accent2, fontFace: THEME.headFontFace, objectName: "target-n-" + i });
    txt(s, l, { x: rx, y: y + 0.68, w: rw4, h: 0.4, fontSize: 14, color: C.accent5, objectName: "target-l-" + i });
  });
  source(s, "Tangkapan layar aplikasi, 17 Des 2026 · data contoh");
  s.addNotes("Di outlet, sinyal hilang. Endri membuka outlet: sisa titipan sudah terisi dari kunjungan lalu. Ia cukup mengurangi yang berkurang; laku dan rupiahnya dihitung sendiri, termasuk potongan. Lalu bayar dan simpan, dengan saran tagih bila laku lebih dari dua. Semua tersimpan di HP dan terkirim sendiri saat ada sinyal, tepat satu kali. Target kami 15 detik bila tidak ada yang laku dan 2 menit untuk kunjungan biasa; angka ini akan diukur bersama sales mitra.");

  // ===== 5. Kantor, gudang, pimpinan =====
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Cerita" });
  s.addText("Sinyal kembali: semua orang langsung tahu", { placeholder: "title" });
  lead(s, "Siang–sore", "Nota Endri tadi sudah menjadi stok, tagihan, dan angka ringkasan, tanpa diketik ulang");
  const roles = [
    ["d-requests-crop.png", "LuWarehouse", "Admin Gudang", "Daftar ambil per batch sudah terisi, ED terdekat disarankan"],
    ["d-billing-crop.png", "LuReceipt", "Admin Kantor", "Tagihan belum lunas, yang paling lama di atas; daftar dikirim lewat WhatsApp"],
    ["d-dashboard-crop.png", "LuChartColumn", "Pimpinan", "Omzet, kunjungan, dan outlet yang belum dikunjungi, tanpa menunggu akhir bulan"],
  ];
  const rw5 = (W - 2 * M - 2 * 0.35) / 3;
  for (let i = 0; i < roles.length; i++) {
    const [file, ic, who, d] = roles[i];
    const x = M + i * (rw5 + 0.35);
    const fh = screen(s, file, x, 1.8, rw5, 1980 / 1460, "role-" + i, who + ": " + d);
    await badge(s, ic, x, 1.8 + fh + 0.3, 0.6, C.accent1, "role-" + i);
    txt(s, who, { x: x + 0.75, y: 1.8 + fh + 0.3, w: rw5 - 0.75, h: 0.6, fontSize: 18, bold: true, color: C.text2, valign: "middle", objectName: "role-h-" + i });
    txt(s, d, { x, y: 1.8 + fh + 1.0, w: rw5, h: 0.8, fontSize: 16, color: C.text1, objectName: "role-d-" + i });
  }
  source(s, "Tangkapan layar aplikasi, 17 Des 2026 · data contoh");
  s.addNotes("Begitu sinyal kembali, gudang melihat permintaan Endri dengan lencana angka di menu, dan daftar ambil per batch sudah terisi dari ED terdekat; petugas mencocokkannya dengan kardus. Admin kantor melihat tagihan yang belum lunas, paling lama di atas. Pimpinan melihat omzet, kunjungan, outlet yang belum dikunjungi, dan outlet paling aktif saat itu juga, bukan di akhir bulan.");

  // ===== 6. Cek ED =====
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Cerita" });
  s.addText("Tanggal kedaluwarsa dicek, bukan ditebak", { placeholder: "title" });
  lead(s, "Baru", "Catatan batch dicocokkan dengan barang aslinya di tiga tempat");
  const e1 = phone(s, "m-expiry.png", M, 1.8, 5.05, "expiry", "Layar kunjungan: sisa di rak dihitung per tanggal kedaluwarsa, dengan saran tarik");
  const ex = M + e1.fw + 0.55, ew = 4.35;
  numbered(s, 1, "Gudang", "Batch di daftar ambil dicocokkan dengan kardus", ex, 1.95, ew);
  numbered(s, 2, "Mobil sales", "Stok bawaan dihitung per ED", ex, 3.0, ew);
  numbered(s, 3, "Rak outlet", "Sisa dihitung per ED, yang dekat ED disarankan ditarik", ex, 4.05, ew);
  card(s, ex, 5.2, ew, 1.6, C.text2, "ed-rule");
  txt(s, "Cek hanya saat berisiko", { x: ex + 0.25, y: 5.32, w: ew - 0.5, h: 0.38, fontSize: 17, bold: true, color: C.background1, objectName: "ed-rule-h" });
  txt(s, "Lebih dari satu ED di rak, ED sudah dekat, setiap 4 kunjungan, atau akurasi outlet di bawah 80%. Batasnya diatur di Pengaturan.", { x: ex + 0.25, y: 5.72, w: ew - 0.5, h: 1.0, fontSize: 14, color: C.background2, objectName: "ed-rule-d" });
  const sx = ex + ew + 0.4, sw0 = W - M - sx;
  const eh = screen(s, "d-expiry-crop.png", sx, 1.8, sw0, 1980 / 1460, "expiry-report", "Laporan kedaluwarsa per produk: batch, ED, sisa hari, dan lokasi");
  txt(s, "Kantor tahu barang mana, di rak siapa", { x: sx, y: 1.8 + eh + 0.2, w: sw0, h: 0.4, fontSize: 18, bold: true, color: C.text2, objectName: "ed-cap-h" });
  txt(s, "Laporan kedaluwarsa memuat batch, sisa hari, dan outletnya. Laporan akurasi menunjukkan seberapa sering catatan cocok dengan rak.", { x: sx, y: 1.8 + eh + 0.66, w: sw0, h: 1.2, fontSize: 14, color: C.text1, objectName: "ed-cap-d" });
  source(s, "Tangkapan layar aplikasi, 17 Des 2026 · data contoh");
  s.addNotes("Ini tambahan terpenting sejak versi November. Dulu sistem menganggap barang dengan ED terdekat selalu keluar dulu, dan anggapan itu tidak pernah dicek. Sekarang catatan batch dicocokkan di tiga tempat: di gudang saat barang diambil, di bawaan sales, dan di rak outlet. Supaya kunjungan tetap cepat, sales hanya diminta mengecek saat berisiko: ada lebih dari satu ED di rak, ED sudah dekat, sudah empat kunjungan, atau akurasi outlet itu di bawah 80 persen. Sales melihat ED sebagai bulan dan tahun, bukan nomor batch. Hasilnya kantor tahu barang mana yang harus ditarik dan ada di rak siapa. Pindai barcode belum ada; itu menunggu label produk dari mitra.");

  // ===== 7. Di balik layar =====
  pres.addSection({ title: "Solusi" });
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Solusi" });
  s.addText("Di balik layar: ke mana nota Endri pergi", { placeholder: "title" });
  lead(s, null, "Satu aplikasi untuk semua peran, satu server, tanpa API berbayar");
  const arch = [
    ["LuSmartphone", "HP Endri", "Disimpan dulu di antrean HP", "React 19 PWA"],
    ["LuWifiOff", "Sinyal kembali", "Dikirim dengan kode unik, tidak pernah dobel", "Dexie · Workbox"],
    ["LuServer", "Server", "Menghitung laku, tagihan, dan potongan", "Laravel 13 · PHP 8.5"],
    ["LuDatabase", "Basis data", "Satu buku mutasi stok untuk semua lokasi", "MySQL 8.4 LTS"],
    ["LuBell", "Kabar ke orang lain", "Notifikasi ke gudang dan kantor, backup harian", "Antrean + scheduler"],
  ];
  const ww = (W - 2 * M) / arch.length;
  s.addShape(pres.shapes.LINE, { x: M + ww / 2, y: 2.2, w: ww * (arch.length - 1), h: 0, line: { color: HEX.accent2, width: 3, endArrowType: "triangle" }, objectName: "arch-line" });
  for (let i = 0; i < arch.length; i++) {
    const [ic, h, d, tech] = arch[i];
    const cx = M + i * ww + ww / 2;
    await badge(s, ic, cx - 0.42, 1.78, 0.84, C.accent1, "arch-" + i);
    txt(s, h, { x: cx - ww / 2 + 0.1, y: 2.75, w: ww - 0.2, h: 0.36, fontSize: 17, bold: true, color: C.text2, align: "center", objectName: "arch-h-" + i });
    txt(s, d, { x: cx - ww / 2 + 0.2, y: 3.12, w: ww - 0.4, h: 0.5, fontSize: 14, color: C.text1, align: "center", objectName: "arch-d-" + i });
    card(s, cx - ww / 2 + 0.3, 3.72, ww - 0.6, 0.34, C.background2, "arch-tech-" + i);
    txt(s, tech, { x: cx - ww / 2 + 0.3, y: 3.72, w: ww - 0.6, h: 0.34, fontSize: 12, bold: true, color: C.accent3, align: "center", valign: "middle", objectName: "arch-tech-t-" + i });
  }
  // Simple on purpose
  txt(s, [
    { text: "Sengaja dibuat sederhana. ", options: { bold: true, color: C.text2 } },
    { text: "Kami mendahulukan fungsi daripada hiasan, supaya SIGAP ringan dan mudah dipasang.", options: { color: C.accent5 } },
  ], { x: M, y: 4.35, w: W - 2 * M, h: 0.4, fontSize: 16, objectName: "simple-head" });
  const simple = [
    ["LuFeather", "Ringan", "Seluruh aplikasi hanya 1,6 MB di HP"],
    ["LuZap", "Cepat", "Layar terbuka dari HP, walau tanpa sinyal"],
    ["LuMonitorSmartphone", "Pas di semua layar", "Dari HP, tablet, sampai PC"],
    ["LuSun", "Terbaca di terik", "Kontras tinggi, huruf bisa diperbesar"],
  ];
  const sw6 = (W - 2 * M - 3 * 0.2) / 4;
  for (let i = 0; i < simple.length; i++) {
    const [ic, h, d] = simple[i];
    const x = M + i * (sw6 + 0.2);
    card(s, x, 4.85, sw6, 1.0, C.background2, "simple-" + i);
    await badge(s, ic, x + 0.15, 5.1, 0.5, C.accent2, "simple-" + i);
    txt(s, h, { x: x + 0.8, y: 4.95, w: sw6 - 0.9, h: 0.32, fontSize: 15, bold: true, color: C.text2, objectName: "simple-h-" + i });
    txt(s, d, { x: x + 0.8, y: 5.27, w: sw6 - 0.9, h: 0.5, fontSize: 14, color: C.text1, objectName: "simple-d-" + i });
  }
  card(s, M, 6.05, W - 2 * M, 0.75, C.text2, "deploy-card");
  await badge(s, "LuSettings", M + 0.2, 6.17, 0.5, C.accent2, "rules");
  txt(s, [
    { text: "Aturan bisnis diubah di Pengaturan, tanpa programmer. ", options: { bold: true, color: C.background1 } },
    { text: "Sudah terpasang di server dengan HTTPS: crm-sigap.my.id", options: { color: C.background2 } },
  ], { x: M + 0.85, y: 6.05, w: W - 2 * M - 1.0, h: 0.75, fontSize: 14, valign: "middle", objectName: "deploy-text" });
  s.addNotes("Arsitekturnya mengikuti perjalanan nota tadi. Nota disimpan dulu di HP, dikirim saat sinyal kembali dengan kode unik sehingga tidak dobel, server menghitung laku, tagihan, dan potongan sesuai Pengaturan, lalu mencatatnya di satu buku mutasi stok. Antrean dan scheduler mengirim notifikasi dan backup harian. Tampilan SIGAP memang terlihat sederhana, dan itu kami sengaja. Kami mendahulukan fungsi supaya aplikasinya ringan dan mudah dipasang. Seluruh aplikasi hanya 1,6 MB dan disimpan di HP, sehingga layar tetap terbuka tanpa sinyal. Tampilannya menyesuaikan dari HP sampai PC, kontrasnya tinggi, dan hurufnya bisa diperbesar untuk dipakai di luar ruangan. Kecepatan di HP RAM 4 GB milik sales belum kami ukur di lapangan; itu bagian dari uji coba. Versi terbaru sudah terpasang di crm-sigap.my.id.");

  // ===== 8. Progres =====
  pres.addSection({ title: "Progres" });
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Progres" });
  s.addText("Aplikasi sudah jalan dan teruji otomatis", { placeholder: "title" });
  lead(s, null, "Status 17 Desember 2026, terpasang di crm-sigap.my.id");
  const prog = [["38", "pull request digabung sejak 17 November"], ["317", "uji otomatis backend, semua lulus"], ["102", "uji unit frontend, semua lulus"], ["7 / 7", "langkah skenario penerimaan lulus"]];
  prog.forEach(([n, l], i) => {
    const y = 1.75 + i * 0.98;
    txt(s, n, { x: M, y, w: 4.2, h: 0.7, fontSize: 36, bold: true, color: C.accent1, fontFace: THEME.headFontFace, objectName: "prog-n-" + i });
    txt(s, l, { x: M, y: y + 0.66, w: 4.4, h: 0.35, fontSize: 14, color: C.accent5, objectName: "prog-l-" + i });
  });
  txt(s, [
    { text: "Siap untuk mitra: ", options: { bold: true, color: C.accent1 } },
    { text: "panduan 58 halaman, 3 SOP per peran, dan panduan pindah data." },
  ], { x: M, y: 5.8, w: 4.4, h: 0.55, fontSize: 14, objectName: "guide" });
  txt(s, [
    { text: "Belum dibangun: ", options: { bold: true, color: C.accent2 } },
    { text: "modul maklon (sudah dirancang) dan pindai barcode." },
  ], { x: M, y: 6.4, w: 4.4, h: 0.55, fontSize: 14, objectName: "next" });
  const shots = [
    ["d-map-crop.png", "Peta outlet, disaring per sales"],
    ["d-reports-crop.png", "11 laporan, unduh Excel atau cetak"],
    ["d-corrections-crop.png", "Salah catat dikoreksi, jejak tetap ada"],
    ["d-settings-crop.png", "Aturan bisnis diubah tanpa programmer"],
  ];
  const gw = 3.55, gx = W - M - 2 * gw - 0.35;
  shots.forEach(([f, cap], i) => {
    const x = gx + (i % 2) * (gw + 0.35), y = 1.8 + Math.floor(i / 2) * 2.55;
    const fh = screen(s, f, x, y, gw, 2048 / 1160, "prog-" + i, cap);
    txt(s, cap, { x, y: y + fh + 0.08, w: gw, h: 0.32, fontSize: 14, bold: true, color: C.text2, objectName: "prog-cap-" + i });
  });
  source(s, "Uji dijalankan ulang 17 Des 2026 · layar memakai data contoh");
  s.addNotes("Semua layar diambil dari aplikasi yang sudah jalan, dengan data contoh. Per 17 Desember 2026 sudah 38 pull request digabung, dan versi terbarunya terpasang di crm-sigap.my.id. Hari ini seluruh uji dijalankan ulang: 317 uji backend dan 102 uji unit frontend lulus, dan tujuh langkah skenario penerimaan di SRS lulus di aplikasi hasil build, termasuk kunjungan tanpa sinyal. Selain alur kunjungan, sudah ada peta outlet, sebelas laporan dengan unduhan Excel, koreksi nota yang tidak menghapus jejak, dan pengaturan aturan bisnis. Untuk mitra sudah siap panduan 58 halaman, SOP untuk Sales, Admin Kantor, dan Admin Gudang, serta panduan pindah data. Yang belum dibangun: modul maklon, yang rancangannya sudah ada di dokumen 06, dan pindai barcode.");

  // ===== 9. Regulasi & KI =====
  pres.addSection({ title: "Regulasi dan KI" });
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Regulasi dan KI" });
  s.addText("Setiap botol bisa ditelusuri sampai rak outlet", { placeholder: "title" });
  lead(s, null, "Regulasi produk herbal, data pribadi, dan kekayaan intelektual sudah masuk ke rancangan");
  const chain = [
    ["LuPill", "Produk", "Nomor BPOM wajib diisi", "Peraturan BPOM 25/2023"],
    ["LuPackage", "Gudang", "Barang masuk per batch dan ED", "CPOTB · BPOM 25/2021"],
    ["LuSmartphone", "Bawaan sales", "Stok dicocokkan per ED", "Telusur batch"],
    ["LuStore", "Rak outlet", "Peringatan 6 bulan sebelum ED", "Bila ada penarikan: tahu outlet mana"],
  ];
  const cw8 = (W - 2 * M) / chain.length;
  s.addShape(pres.shapes.LINE, { x: M + cw8 / 2, y: 2.3, w: cw8 * (chain.length - 1), h: 0, line: { color: HEX.accent1, width: 3, endArrowType: "triangle" }, objectName: "chain-line" });
  for (let i = 0; i < chain.length; i++) {
    const [ic, h, d, law] = chain[i];
    const cx = M + i * cw8 + cw8 / 2;
    await badge(s, ic, cx - 0.45, 1.85, 0.9, C.accent1, "chain-" + i);
    txt(s, h, { x: cx - cw8 / 2 + 0.1, y: 2.9, w: cw8 - 0.2, h: 0.4, fontSize: 18, bold: true, color: C.text2, align: "center", objectName: "chain-h-" + i });
    txt(s, d, { x: cx - cw8 / 2 + 0.2, y: 3.3, w: cw8 - 0.4, h: 0.5, fontSize: 14, color: C.text1, align: "center", objectName: "chain-d-" + i });
    txt(s, law, { x: cx - cw8 / 2 + 0.2, y: 3.8, w: cw8 - 0.4, h: 0.35, fontSize: 12, italic: true, color: C.accent5, align: "center", objectName: "chain-law-" + i });
  }
  const bot = [
    ["LuShieldCheck", C.accent1, "Pelindungan data pribadi", "UU No. 27/2022 (UU PDP)", "Hak akses per peran, riwayat siapa mengubah apa, HTTPS, satu server per mitra. Data mitra asli tidak masuk repo."],
    ["LuCopyright", C.accent2, "Hak cipta program", "UU No. 28/2014 · DJKI", "Didaftarkan sebagai program komputer milik tim (target Apr 2027). Pustaka sumber terbuka berlisensi longgar."],
  ];
  const bw = (W - 2 * M - 0.3) / 2;
  for (let i = 0; i < bot.length; i++) {
    const [ic, col, h, law, d] = bot[i];
    const x = M + i * (bw + 0.3);
    card(s, x, 4.5, bw, 2.2, C.background2, "law-" + i);
    await badge(s, ic, x + 0.3, 4.8, 0.8, col, "law-" + i);
    txt(s, h, { x: x + 1.3, y: 4.75, w: bw - 1.5, h: 0.42, fontSize: 20, bold: true, color: C.text2, objectName: "law-h-" + i });
    txt(s, law, { x: x + 1.3, y: 5.17, w: bw - 1.5, h: 0.35, fontSize: 14, italic: true, color: C.accent5, objectName: "law-l-" + i });
    txt(s, d, { x: x + 1.3, y: 5.55, w: bw - 1.5, h: 1.05, fontSize: 14, objectName: "law-d-" + i });
  }
  source(s, "Perlu disepakati dengan mitra: kepemilikan data dan lisensi pakai");
  s.addNotes("Setiap botol bisa ditelusuri: produk dengan nomor BPOM, masuk gudang per batch dan ED, stok bawaan sales dicocokkan per ED, sampai ke rak outlet dengan peringatan tarik enam bulan sebelum ED. Bila ada penarikan, kita tahu outlet mana yang menerima batch itu, sejalan dengan CPOTB. Data PIC outlet dilindungi sesuai UU PDP. Program didaftarkan hak cipta. Yang masih perlu disepakati dengan mitra: kepemilikan data dan lisensi pakai.");

  // ===== 10. Biaya & model bisnis =====
  pres.addSection({ title: "Biaya dan bisnis" });
  s = pres.addSlide({ masterName: "SIGAP_CONTENT", sectionTitle: "Biaya dan bisnis" });
  s.addText("Lima skema harga siap, mitra yang memilih", { placeholder: "title" });
  lead(s, null, "Hitungan mesin tarif SIGAP untuk CV Arba'in: 2 sales, 3 akun kantor, 3.660 unit laku per bulan");
  const th = (t, align = "left") => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, align, fontSize: 14 } });
  const plans = [
    ["Paket Starter", "Rp 850 rb", "Rp 3,5 jt", "Rp 34,1 jt", "Ingin biaya yang pasti *"],
    ["Per pengguna", "Rp 800 rb", "Rp 3 jt", "Rp 31,8 jt", "Jumlah sales akan bertambah"],
    ["Pokok + unit laku", "Rp 758 rb", "Rp 3 jt", "Rp 30,3 jt", "Ingin biaya ikut penjualan"],
    ["Bagi hasil omzet", "Rp 876 rb", "Rp 0", "Rp 31,6 jt", "Tidak ingin biaya awal"],
    ["Lisensi + pemeliharaan", "Rp 650 rb", "Rp 20 jt", "Rp 43,4 jt", "Ingin hak pakai permanen"],
  ];
  const cell = (t, i, o = {}) => ({ text: t, options: { fontSize: 14, color: C.text1, fill: { color: i % 2 ? C.background1 : C.background2 }, ...o } });
  s.addTable([
    [th("Skema"), th("Per bulan", "right"), th("Biaya awal", "right"), th("Total 3 tahun", "right"), th("Cocok bila")],
    ...plans.map(([n, m, o, t, f], i) => [cell(n, i, { bold: true, color: C.text2 }), cell(m, i, { align: "right", bold: true, color: C.accent1 }), cell(o, i, { align: "right" }), cell(t, i, { align: "right" }), cell(f, i)]),
  ], { x: M, y: 1.8, w: 8.35, colW: [2.05, 1.15, 1.15, 1.35, 2.65], rowH: 0.46, valign: "middle", margin: [0.04, 0.1, 0.04, 0.1], border: { type: "solid", pt: 0.5, color: "D6DFD3" }, objectName: "plan-table" });
  txt(s, "* Batas Starter 200 outlet aktif, sedangkan CV Arba'in punya ±260. Batas perlu dinegosiasikan, atau naik ke Growth Rp 1,45 jt per bulan.", { x: M, y: 4.68, w: 8.35, h: 0.5, fontSize: 12, italic: true, color: C.accent5, objectName: "plan-note" });
  const bx = M + 8.35 + 0.35, bw10 = W - M - bx;
  card(s, bx, 1.8, bw10, 3.38, C.text2, "app-card");
  txt(s, "Sudah ada di aplikasi", { x: bx + 0.25, y: 1.95, w: bw10 - 0.5, h: 0.4, fontSize: 18, bold: true, color: C.background1, objectName: "app-h" });
  txt(s, [
    { text: "Ganti skema tanpa mengubah kode", options: { bullet: true, breakLine: true } },
    { text: "Pimpinan melihat pemakaian dan membandingkan paket", options: { bullet: true, breakLine: true } },
    { text: "Tagihan bulan lalu dikunci tiap tanggal 1", options: { bullet: true, breakLine: true } },
    { text: "Masa uji coba gratis bisa diatur di kontrak", options: { bullet: true } },
  ], { x: bx + 0.25, y: 2.42, w: bw10 - 0.5, h: 2.65, fontSize: 14, color: C.background2, paraSpaceAfter: 6, objectName: "app-list" });
  txt(s, "Yang harus dibuktikan di uji coba", { x: M, y: 5.35, w: 6, h: 0.38, fontSize: 17, bold: true, color: C.text2, objectName: "upside-h" });
  txt(s, "Waktu rekap admin yang kembali (±44 jam, setara ±Rp 600 rb per bulan) belum menutup harga. Selisihnya harus datang dari:", { x: M, y: 5.72, w: W - 2 * M, h: 0.32, fontSize: 14, color: C.text1, objectName: "upside-d" });
  const ups = [
    ["LuTimer", "Barang ED ditarik sebelum rugi"],
    ["LuReceipt", "Tagihan tunda tertagih lebih cepat"],
    ["LuStore", "Outlet yang terlewat dikunjungi lagi"],
  ];
  const uw = (W - 2 * M - 2 * 0.25) / 3;
  for (let i = 0; i < ups.length; i++) {
    const x = M + i * (uw + 0.25);
    card(s, x, 6.15, uw, 0.68, C.background2, "up-" + i);
    await badge(s, ups[i][0], x + 0.15, 6.24, 0.5, C.accent2, "up-" + i);
    txt(s, ups[i][1], { x: x + 0.8, y: 6.15, w: uw - 0.9, h: 0.68, fontSize: 14, color: C.text1, valign: "middle", objectName: "up-t-" + i });
  }
  source(s, "Harga draf, belum disepakati · omzet memakai asumsi Rp 45 rb per unit");
  s.addNotes("Model bisnis SIGAP sekarang disimpan sebagai data di aplikasi. Ada lima skema siap pakai, dan angka di tabel ini dihitung oleh mesin tarif yang sama dengan yang membuat tagihan, memakai data CV Arba'in bulan Oktober 2026: 2 sales, 3 akun kantor, dan 3.660 unit laku. Bagi hasil omzet memakai asumsi harga rata-rata Rp 45 ribu per unit, yang masih perlu dikonfirmasi mitra. Untuk lisensi, Rp 650 ribu per bulan terdiri dari hosting Rp 400 ribu dan pemeliharaan Rp 3 juta per tahun. Biaya awal dan total 3 tahun dihitung tanpa masa gratis dan dengan bayar bulanan. Catatan untuk paket Starter: batasnya 200 outlet aktif, sedangkan CV Arba'in punya sekitar 260. Kami juga jujur soal manfaatnya. Waktu rekap admin yang kembali kami perkirakan 2 jam per hari kali 22 hari, atau 44 jam per bulan, setara Rp 600 ribu dengan gaji Rp 2,4 juta. Itu belum menutup harganya. Selisihnya harus datang dari barang ED yang tertarik tepat waktu, tagihan tunda yang tertagih lebih cepat, dan outlet terlewat yang dikunjungi lagi. Itulah yang akan kami ukur di uji coba sebelum harga disepakati.");

  // ===== 11. Rencana =====
  pres.addSection({ title: "Rencana" });
  s = pres.addSlide({ masterName: "SIGAP_DARK", sectionTitle: "Rencana" });
  txt(s, "Bab berikutnya: Endri memakai SIGAP", { x: M, y: 0.45, w: W - 2 * M, h: 0.8, fontSize: 36, bold: true, color: C.background1, fontFace: THEME.headFontFace, valign: "middle", objectName: "plan-title" });
  const steps = [
    ["Sekarang", "Aplikasi jalan", "Versi 17 Desember terpasang di server dengan HTTPS"],
    ["Des–Jan", "Siap dipakai", "Backup di luar server, peringatan email, data Excel asli masuk, latihan 30 menit per peran"],
    ["Feb–Mar", "Uji coba", "Satu area: ukur lama kunjungan, selisih stok, barang ED, dan tagihan tunda"],
    ["Apr 2027", "TKT 6", "Evaluasi, laporan, dan daftar hak cipta; lanjut modul maklon"],
  ];
  const sw = (W - 2 * M) / steps.length;
  s.addShape(pres.shapes.LINE, { x: M + sw / 2, y: 2.05, w: sw * (steps.length - 1), h: 0, line: { color: C.accent4, width: 2 }, objectName: "timeline" });
  for (let i = 0; i < steps.length; i++) {
    const [when, h, d] = steps[i];
    const cx = M + i * sw + sw / 2;
    const hl = i === 0;
    s.addShape(pres.shapes.OVAL, { x: cx - 0.3, y: 1.75, w: 0.6, h: 0.6, fill: { color: hl ? C.accent2 : C.accent1 }, line: { color: C.background1, width: 2 }, objectName: "dot-" + i });
    txt(s, String(i + 1), { x: cx - 0.3, y: 1.75, w: 0.6, h: 0.6, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", objectName: "dot-n-" + i });
    txt(s, when, { x: cx - sw / 2 + 0.08, y: 2.5, w: sw - 0.16, h: 0.35, fontSize: 16, bold: true, color: "B7D98A", align: "center", objectName: "when-" + i });
    txt(s, h, { x: cx - sw / 2 + 0.08, y: 2.85, w: sw - 0.16, h: 0.45, fontSize: 22, bold: true, color: C.background1, align: "center", fontFace: THEME.headFontFace, objectName: "step-h-" + i });
    txt(s, d, { x: cx - sw / 2 + 0.2, y: 3.38, w: sw - 0.4, h: 1.2, fontSize: 16, color: C.background2, align: "center", objectName: "step-d-" + i });
  }
  card(s, M, 4.85, W - 2 * M, 1.95, C.accent1, "ask-card");
  await badge(s, "LuHandshake", M + 0.3, 5.37, 0.9, C.text2, "ask");
  txt(s, "Yang kami butuhkan dari mitra", { x: M + 1.45, y: 5.0, w: 10, h: 0.45, fontSize: 20, bold: true, color: C.background1, objectName: "ask-h" });
  txt(s, [
    { text: "Satu area dan satu sales untuk uji coba Februari–Maret", options: { bullet: true, breakLine: true } },
    { text: "Data Excel asli untuk uji migrasi", options: { bullet: true, breakLine: true } },
    { text: "Kesepakatan skema harga, kepemilikan data, dan lisensi pakai", options: { bullet: true } },
  ], { x: M + 1.45, y: 5.48, w: W - 2 * M - 1.75, h: 1.2, fontSize: 16, color: C.background1, paraSpaceAfter: 3, objectName: "ask-d" });
  s.addNotes("Cerita tadi masih memakai data contoh. Bab berikutnya adalah Endri yang sungguhan memakai SIGAP. Aplikasinya sudah jalan di server. Sebelum dipakai dengan data asli, ada yang harus kami bereskan dulu: backup harian masih tersimpan di server yang sama, dan peringatan email bila backup gagal belum aktif. Setelah itu data Excel asli dipindahkan dan setiap peran dilatih 30 menit. Februari sampai Maret uji coba di satu area. Yang kami ukur: lama kunjungan terhadap target 15 detik dan 2 menit, selisih stok dengan target turun minimal 50 persen, barang ED yang tertarik, tagihan tunda yang tertagih, dan kemudahan pakai dengan target skor SUS 70. April 2027 evaluasi dan pendaftaran hak cipta untuk mencapai TKT 6. Yang kami minta dari mitra: satu area dan satu sales untuk uji coba, data Excel asli, serta kesepakatan tentang harga, kepemilikan data, dan lisensi.");

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  fs.rmSync(SHOT, { recursive: true, force: true });
  console.log("Tersimpan:", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
