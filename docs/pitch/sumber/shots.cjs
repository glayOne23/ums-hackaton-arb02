/**
 * Mengambil ulang tangkapan layar untuk pitch deck dari aplikasi yang sedang jalan.
 * Hanya membuka layar; kunjungan tidak disimpan. Cara pakai ada di README.md folder ini.
 */
const fs = require('node:fs');
const { chromium, request } = require('@playwright/test');
const OUT = __dirname + '/shots/';
// Aplikasi hasil build (npm run build && npm run preview) dengan backend berisi data contoh
const BASE = process.env.PITCH_BASE_URL || 'http://localhost:4173';

async function session(account) {
  const api = await request.newContext({ baseURL: BASE });
  const r = await api.post('/api/v1/auth/login', { data: { login: account, password: 'sigap123', device_name: 'pitch' }, headers: { Accept: 'application/json' } });
  if (!r.ok()) throw new Error(account + ' ' + r.status());
  const { token, user } = await r.json();
  return JSON.stringify({ state: { token, user }, version: 0 });
}
async function open(browser, account, phone) {
  const ctx = await browser.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'id-ID' }
    : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'id-ID' });
  const page = await ctx.newPage();
  const s = await session(account);
  await page.goto(BASE + '/login');
  await page.evaluate((v) => { localStorage.setItem('sigap-session', v); localStorage.setItem('sigap-preferences', JSON.stringify({ hintsOff: true })); }, s);
  return { ctx, page };
}
async function shot(page, url, name, wait = 2000) {
  if (url) await page.goto(BASE + url);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(wait);
  await page.screenshot({ path: OUT + name + '.png' });
  console.log('shot', name, page.url());
}
const minus = (page) => page.locator('button[aria-label^="Kurangi Sisa"]:enabled');

/** Buka outlet pertama di "Outlet saya" yang cocok dengan syarat (ada titipan, dengan/tanpa cek ED). */
async function openOutlet(page, matches) {
  await page.goto(BASE + '/field');
  await page.getByRole('button', { name: /^Outlet saya/ }).click();
  const links = page.locator('a[href^="/field/visit/"]');
  await links.first().waitFor();
  const n = await links.count();
  for (let i = 0; i < n; i++) {
    await links.nth(i).click();
    await page.getByRole('button', { name: 'Lanjut' }).or(page.getByText('Belum ada titipan')).first().waitFor();
    if ((await minus(page).count()) && matches(await page.locator('body').innerText())) return;
    await page.getByRole('link', { name: 'Kembali ke daftar outlet' }).click();
    await page.getByRole('button', { name: /^Outlet saya/ }).click();
    await links.first().waitFor();
  }
  throw new Error('Tidak ada outlet yang cocok; isi ulang data contoh (php artisan migrate:fresh --seed)');
}

(async () => {
  const browser = await chromium.launch();
  // Gambar lama baru dihapus setelah login berhasil
  let { ctx, page } = await open(browser, 'sales1', true);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT);

  // ---- Sales di HP
  await shot(page, '/field', 'm-tasks');
  await shot(page, '/field/today', 'm-today');
  // Hitung sisa per ED: geser sampai produk dengan paling banyak ED terlihat
  await openOutlet(page, (t) => /lebih dari satu ED|Ada lebih dari/i.test(t) && /Madu Hutan Contoh 250 ml/.test(t));
  await page.getByText('Madu Hutan Contoh 250 ml').first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 110));
  await shot(page, null, 'm-expiry', 800);
  // Kunjungan biasa, lalu sinyal dimatikan
  await openOutlet(page, (t) => !/Cek ED/.test(t) && !/Tagihan belum/.test(t));
  await shot(page, null, 'm-visit', 1000);
  await ctx.setOffline(true);
  await minus(page).nth(0).click(); await minus(page).nth(0).click(); await minus(page).nth(0).click();
  await shot(page, null, 'm-visit-offline', 800);
  await page.getByRole('button', { name: 'Lanjut' }).click();
  await page.getByRole('dialog').waitFor();
  await shot(page, null, 'm-bill', 1000);
  await ctx.close();

  // ---- Kantor, gudang, pimpinan di laptop
  for (const [acc, list] of [
    ['pimpinan', [['/office', 'd-dashboard'], ['/office/reports', 'd-reports'], ['/office/reports/expiry', 'd-expiry'], ['/office/corrections', 'd-corrections']]],
    ['gudang', [['/office/inventory/requests', 'd-requests']]],
    ['kantor', [['/office/billing', 'd-billing'], ['/office/outlet-map', 'd-map'], ['/office/settings', 'd-settings']]],
  ]) {
    ({ ctx, page } = await open(browser, acc, false));
    for (const [u, n] of list) await shot(page, u, n, n === 'd-map' ? 4000 : 2000);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
