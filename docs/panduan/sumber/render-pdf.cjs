/**
 * Renders an HTML document in this folder to a PDF in docs/panduan.
 *
 *   cd frontend && NODE_PATH=$PWD/node_modules node ../docs/panduan/sumber/render-pdf.cjs SOP_Sales
 *
 * Uses Playwright's Chromium (already installed for the frontend e2e tests).
 */
const path = require('node:path')
const { chromium } = require('@playwright/test')

const name = process.argv[2] || 'SOP_Sales'
const src = path.join(__dirname, `${name}.html`)
const out = path.join(__dirname, '..', `${name}.pdf`)

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.goto('file://' + src)
  await page.evaluate(() => document.fonts.ready)
  const title = await page.title()
  const code = await page.locator('meta[name="doc-code"]').getAttribute('content').catch(() => '')
  await page.pdf({
    path: out,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-family:Arial,sans-serif;font-size:8px;color:#57534e;padding:0 16mm;display:flex;justify-content:space-between">
      <span>${title}${code ? ' · ' + code : ''} · CV Arba'in Jaya Mandiri</span>
      <span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span></div>`,
  })
  await browser.close()
  console.log('Tersimpan:', out)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
