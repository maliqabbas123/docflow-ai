import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, it } from 'vitest'
import { samples } from '../src/data/samples'
import { pounds } from '../src/lib/review'

it.each(samples)('checks the original PDF against the $id fixture', async ({ id, filename, invoice }) => {
  const url = new URL(`../public/samples/${filename}`, import.meta.url)
  const data = new Uint8Array(await readFile(url))
  const task = getDocument({ data })
  const pdf = await task.promise
  const rows: string[] = []
  try {
    expect(pdf.numPages).toBe(id === 'unmatched' ? 2 : 1)
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const byBaseline = new Map<number, string[]>()
      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue
        const baseline = Math.round(item.transform[5])
        const row = byBaseline.get(baseline) ?? []
        row.push(item.str.trim())
        byBaseline.set(baseline, row)
      }
      rows.push(...[...byBaseline.values()].map((cells) => cells.join(' ')))
    }
  } finally {
    await task.destroy()
  }
  const text = rows.join('\n')
  expect(text).toContain(invoice.supplierName)
  expect(text).toContain(invoice.invoiceNumber)
  expect(text).toContain(invoice.invoiceDate)
  expect(text).toContain(invoice.currency)
  expect(text).toContain(pounds(invoice.subtotalMinor!))
  expect(text).toContain(pounds(invoice.taxMinor!))
  for (const item of invoice.items) {
    const row = rows.find((row) => row.includes(item.description!))
    expect(row).toBeDefined()
    if (item.sku) expect(row).toContain(item.sku)
    expect(row).toMatch(new RegExp(`\\s${item.quantity}\\s`))
    expect(row).toContain(pounds(item.unitPriceMinor!))
    expect(row).toContain(pounds(item.lineTotalMinor!))
  }
  const printed = rows.find((row) => row.includes('Total due'))
  expect(printed).toContain(pounds(id === 'discrepancy' ? 60000 : invoice.totalMinor!))
  if (id === 'discrepancy') {
    expect(invoice.totalMinor).toBe(62000)
    expect(printed).not.toContain('£620.00')
  }
})
