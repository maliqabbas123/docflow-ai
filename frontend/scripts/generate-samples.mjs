import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { samples } from '../src/data/samples.ts'

const printDirectory = mkdtempSync(join(tmpdir(), 'docflow-print-'))
const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
const format = (amount) => money.format(amount / 100)

function invoiceMarkup({ id, invoice }) {
  const printedTotal = id === 'discrepancy' ? 60000 : invoice.totalMinor
  const pages = id === 'unmatched' ? [invoice.items.slice(0, 2), invoice.items.slice(2)] : [invoice.items]
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${invoice.invoiceNumber}</title>
  <style>
    @page { size: A4; margin: 0 }
    * { box-sizing: border-box }
    body { margin: 0; font: 11pt Arial, sans-serif; color: #172b3d }
    section { padding: 17mm; height: 297mm; position: relative; break-after: page }
    section:last-child { break-after: auto }
    header { display: flex; justify-content: space-between; align-items: start; border-bottom: 2px solid #194a50; padding-bottom: 20px }
    small { color: #526679; letter-spacing: .1em; font-weight: bold; font-size: 9pt }
    h1 { margin: 7px 0 0; font-size: 23pt; letter-spacing: -.035em; color: #194a50 }
    .invoice { text-align: right; color: #194a50; font-weight: bold; font-size: 20pt }
    .invoice span { display: block; font-size: 11pt; margin-top: 8px }
    .parties { display: flex; justify-content: space-between; line-height: 1.6; margin: 34px 0 }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10pt }
    th, td { text-align: left; padding: 12px 7px; border-bottom: 1px solid #d5e0e4 }
    th { background: #edf4f4; color: #194a50; font-size: 9pt }
    th:first-child { width: 38% } th:nth-child(2) { width: 14% }
    .number { text-align: right; white-space: nowrap }
    .totals { width: 46%; margin: 25px 0 0 auto; line-height: 2.25 }
    .totals div { display: flex; justify-content: space-between; padding: 0 7px }
    .total { background: #edf4f4; border-top: 2px solid #194a50; font-weight: bold }
    .continuation { margin-top: 24px; color: #526679 }
    footer { position: absolute; left: 17mm; right: 17mm; bottom: 17mm; border-top: 1px solid #d5e0e4; padding-top: 10px; color: #526679; font-size: 9pt; display: flex; justify-content: space-between }
  </style>
  ${pages.map((items, index) => `<section>
    <header><div><small>TRADE SUPPLIES</small><h1>${invoice.supplierName}</h1></div>
      <div class="invoice">Invoice<span>${invoice.invoiceNumber}</span></div></header>
    <div class="parties"><div><small>BILL TO</small><br><strong>Rosebank Operations</strong><br>Unit 4, Meridian Works<br>Bristol, United Kingdom</div>
      <div><small>INVOICE DATE</small><br>${invoice.invoiceDate}<br><small>CURRENCY</small><br>GBP</div></div>
    <table><thead><tr><th>Description</th><th>SKU</th><th class="number">Qty</th><th class="number">Unit price</th><th class="number">Amount</th></tr></thead>
      <tbody>${items.map((item) => `<tr><td>${item.description}</td><td>${item.sku ?? '-'}</td><td class="number">${item.quantity}</td><td class="number">${format(item.unitPriceMinor)}</td><td class="number">${format(item.lineTotalMinor)}</td></tr>`).join('')}</tbody></table>
    ${index === pages.length - 1 ? `<div class="totals">
      <div>Subtotal <span>${format(invoice.subtotalMinor)}</span></div>
      <div>VAT (20%) <span>${format(invoice.taxMinor)}</span></div>
      <div class="total">Total due <span>${format(printedTotal)}</span></div>
    </div>` : '<p class="continuation">Continued on the next page.</p>'}
    <footer><span>Synthetic sample invoice</span><span>Page ${index + 1} of ${pages.length}</span></footer>
  </section>`).join('')}</html>`
}

try {
  for (const sample of samples) {
    const input = join(printDirectory, `${sample.id}.html`)
    const output = fileURLToPath(new URL(`../public/samples/${sample.filename}`, import.meta.url))
    writeFileSync(input, invoiceMarkup(sample))
    execFileSync(process.env.CHROME ?? 'google-chrome', [
      '--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-pdf-header-footer',
      `--user-data-dir=${join(printDirectory, 'chrome')}`,
      `--print-to-pdf=${output}`, pathToFileURL(input).href,
    ], { stdio: 'inherit', timeout: 30000 })
  }
} finally {
  rmSync(printDirectory, { recursive: true, force: true })
}
