import { describe, expect, it } from 'vitest'
import { samples } from '../src/data/samples'
import { extractSample } from '../src/lib/extraction'
import { inspectInvoice, lineKey, makeCsv, makeDraft, matchProduct } from '../src/lib/review'
import { restoreRecords, seedRecords } from '../src/lib/session'

const [standard, discrepancy, unmatched] = samples
const sources = Object.fromEntries(samples.map(({ id, invoice }) => [id, invoice]))

describe('sample extraction', () => {
  it('returns independent fixture results, with a truthful source mode', async () => {
    const first = await extractSample({ sampleId: standard.id })
    first.invoice.items[0].sku = 'changed'
    const second = await extractSample({ sampleId: standard.id })
    expect(second).toMatchObject({ mode: 'sample', invoice: standard.invoice, warnings: [] })
    await expect(extractSample({ sampleId: 'unknown' })).rejects.toThrow('Sample invoice not found')
  })
})

describe('invoice review', () => {
  it('passes the standard invoice and resolves both exact and description matches', () => {
    const result = inspectInvoice(standard.invoice, makeDraft(standard.invoice))
    expect(result.issues).toEqual([])
    expect(result.matches.map(({ kind }) => kind)).toEqual(['exact', 'similar'])
    expect(makeCsv(result)).toBeNull()
  })

  it('blocks the extracted £620 total and accepts £600', () => {
    const draft = makeDraft(discrepancy.invoice)
    expect(inspectInvoice(discrepancy.invoice, draft).issues).toEqual([{
      field: 'totalMinor', label: 'Total', message: 'Expected £600.00; extracted value is £620.00.',
    }])
    draft.fields.totalMinor = '600.00'
    expect(inspectInvoice(discrepancy.invoice, draft).issues).toEqual([])
  })

  it('flags missing, malformed and invalid calendar values without coercion', () => {
    const draft = makeDraft(standard.invoice)
    draft.fields.invoiceNumber = ''
    draft.fields.invoiceDate = '2026-02-30'
    draft.fields.taxMinor = '00.'
    const result = inspectInvoice(standard.invoice, draft)
    expect(result.issues.map(({ field }) => field)).toEqual(['invoiceNumber', 'invoiceDate', 'taxMinor'])
    expect(result.invoice.taxMinor).toBeNull()
    expect(draft.fields.taxMinor).toBe('00.')
  })

  it('rounds half a penny up per line using exact decimal quantities', () => {
    const invoice = structuredClone(standard.invoice)
    invoice.items = [{ id: 'line', description: 'Oak flooring', sku: 'OAK-80', quantity: 0.5, unitPriceMinor: 1, lineTotalMinor: 1 }]
    invoice.subtotalMinor = 1
    invoice.taxMinor = 0
    invoice.totalMinor = 1
    const draft = makeDraft(invoice)
    expect(inspectInvoice(invoice, draft).issues).toEqual([])
    draft.fields[lineKey('line', 'quantity')] = '0.499'
    expect(inspectInvoice(invoice, draft).issues[0].message).toContain('Expected £0.00')
    draft.fields[lineKey('line', 'quantity')] = '0.5001'
    expect(inspectInvoice(invoice, draft).issues[0].field).toBe('line-quantity')
  })

  it('prioritizes exact SKU and leaves tied or low-similarity candidates unresolved', () => {
    const item = standard.invoice.items[0]
    expect(matchProduct({ ...item, sku: ' tap-48 ' })).toMatchObject({ kind: 'exact', product: { sku: 'TAP-48' } })
    expect(matchProduct({ ...item, sku: null, description: 'copier paper' }).kind).toBe('unresolved')
    expect(matchProduct({ ...item, sku: null, description: 'paper' }).kind).toBe('unresolved')
  })

  it('requires a manual match or acknowledgement and invalidates old approvals after edits', () => {
    const draft = makeDraft(unmatched.invoice)
    expect(inspectInvoice(unmatched.invoice, draft).issues.map(({ field }) => field)).toEqual(['indicator-match'])
    draft.decisions.indicator = { kind: 'manual', sku: 'BOX-10' }
    expect(inspectInvoice(unmatched.invoice, draft).matches[2]).toMatchObject({ kind: 'manual', product: { sku: 'BOX-10' } })
    draft.decisions.indicator = { kind: 'unmatched' }
    const ready = inspectInvoice(unmatched.invoice, draft)
    expect(ready.issues).toEqual([])
    draft.approval = ready.checkpoint
    const approved = inspectInvoice(unmatched.invoice, draft)
    expect(approved.approved).toBe(true)
    expect(makeCsv(approved)?.trimEnd()).toMatch(/"Humidity indicator strips","HUM-05","20","4.00","80.00",""$/)
    draft.fields.supplierName += ' Edited'
    expect(inspectInvoice(unmatched.invoice, draft).approved).toBe(false)
  })

  it('escapes CSV quotes, commas and line breaks and neutralizes formula-like text', () => {
    const draft = makeDraft(standard.invoice)
    draft.fields.supplierName = ' =SUM(1,2)'
    draft.fields.invoiceNumber = 'A,"B"\nC'
    draft.approval = inspectInvoice(standard.invoice, draft).checkpoint
    const csv = makeCsv(inspectInvoice(standard.invoice, draft))
    expect(csv).toContain('"\'=SUM(1,2)"')
    expect(csv).toContain('"A,""B""\nC"')
    expect(csv?.match(/"PAP-A4"\r\n|"ENV-C5"\r\n/g)).toHaveLength(2)
  })
})

describe('session restore', () => {
  it('seeds all three records and recreates the original discrepancy on reset', () => {
    const records = seedRecords(sources)
    records.discrepancy.fields.totalMinor = '600.00'
    expect(Object.keys(records)).toEqual(['standard', 'discrepancy', 'unmatched'])
    expect(seedRecords(sources).discrepancy.fields.totalMinor).toBe('620.00')
  })

  it('retains raw invalid input and revokes a stale approval', () => {
    const records = seedRecords(sources)
    const draft = records.standard
    draft.approval = inspectInvoice(standard.invoice, draft).checkpoint
    const approved = restoreRecords(sources, JSON.stringify({ version: 1, records }))
    expect(approved.recovered).toBe(false)
    expect(approved.records.standard.approval).toBe(draft.approval)
    draft.fields.totalMinor = '27.'
    const restored = restoreRecords(sources, JSON.stringify({ version: 1, records }))
    expect(restored.recovered).toBe(true)
    expect(restored.records.standard.fields.totalMinor).toBe('27.')
    expect(restored.records.standard.approval).toBeNull()
  })

  it('recovers usable text from a malformed checkpoint and restores missing fixtures', () => {
    const restored = restoreRecords(sources, JSON.stringify({
      version: 1, records: { standard: { fields: { supplierName: 'Edited supplier', taxMinor: 90 } } },
    }))
    expect(restored.recovered).toBe(true)
    expect(restored.records.standard.fields.supplierName).toBe('Edited supplier')
    expect(restored.records.standard.fields.taxMinor).toBe('46.00')
    expect(restored.records.discrepancy.fields.totalMinor).toBe('620.00')
  })
})
