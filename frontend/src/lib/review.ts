import { catalog } from '../data/catalog'
import type { Invoice, LineItem, Product } from '../types/invoice'

export const headerLabels = {
  supplierName: 'Supplier', invoiceNumber: 'Invoice number', invoiceDate: 'Invoice date',
  currency: 'Currency', subtotalMinor: 'Subtotal', taxMinor: 'Tax', totalMinor: 'Total',
}
export const lineLabels = {
  description: 'Description', sku: 'SKU', quantity: 'Quantity', unitPriceMinor: 'Unit price', lineTotalMinor: 'Line amount',
}

export type HeaderField = keyof typeof headerLabels
export type LineField = keyof typeof lineLabels
export const headerFields = Object.keys(headerLabels) as HeaderField[]
export const lineFields = Object.keys(lineLabels) as LineField[]
export const lineKey = (id: string, field: LineField | 'match') => `${id}-${field}`
export type MatchDecision = { kind: 'manual'; sku: string } | { kind: 'unmatched' }
export type Draft = {
  fields: Record<string, string>
  decisions: Partial<Record<string, MatchDecision>>
  approval: string | null
}
export type Issue = { field: string; label: string; message: string }
const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
export const pounds = (pence: number) => money.format(pence / 100)
const safeLimit = BigInt(Number.MAX_SAFE_INTEGER)

export function makeDraft(invoice: Invoice): Draft {
  const fields: Record<string, string> = {}
  for (const field of headerFields) {
    const value = invoice[field]
    fields[field] = typeof value === 'number' ? (value / 100).toFixed(2) : (value ?? '')
  }
  for (const item of invoice.items) {
    for (const field of lineFields) {
      const value = item[field]
      fields[lineKey(item.id, field)] = typeof value === 'number' && field.endsWith('Minor')
        ? (value / 100).toFixed(2)
        : String(value ?? '')
    }
  }
  return { fields, decisions: {}, approval: null }
}

function scaled(raw: string, precision: number): bigint | null {
  const value = raw.trim()
  if (!new RegExp(`^\\d{1,16}(?:\\.\\d{1,${precision}})?$`).test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  const integer = BigInt(whole + fraction.padEnd(precision, '0'))
  return integer <= safeLimit ? integer : null
}

function tokens(value: string) {
  return new Set(value.toLowerCase().match(/[a-z0-9]+/g) ?? [])
}

type Candidate = { product: Product; score: number }
type Match =
  | { kind: 'acknowledged' }
  | { kind: 'manual' | 'exact'; product: Product }
  | ({ kind: 'similar' } & Candidate)
  | { kind: 'unresolved'; suggestion?: Candidate }

export function matchProduct(item: LineItem, decision?: MatchDecision): Match {
  if (decision?.kind === 'unmatched') return { kind: 'acknowledged' as const }
  const manual = decision?.kind === 'manual' && catalog.find((product) => product.sku === decision.sku)
  if (manual) return { kind: 'manual' as const, product: manual }
  const exact = catalog.find((product) => product.sku === item.sku?.trim().toUpperCase())
  if (exact) return { kind: 'exact' as const, product: exact }
  const source = tokens(item.description ?? '')
  const ranked = catalog.map((product) => {
    const candidate = tokens(product.name)
    const intersection = [...source].filter((word) => candidate.has(word)).length
    return { product, score: intersection / (source.size + candidate.size - intersection) }
  }).sort((a, b) => b.score - a.score)
  const [top, second] = ranked
  if (top.score >= 0.75 && top.score > second.score) return { kind: 'similar' as const, ...top }
  return { kind: 'unresolved' as const, suggestion: top.score ? top : undefined }
}

export function inspectInvoice(source: Invoice, draft: Draft) {
  const issues: Issue[] = []
  const issue = (field: string, label: string, message: string) => issues.push({ field, label, message })
  function required(field: string, label: string) {
    const value = draft.fields[field].trim()
    if (!value) issue(field, label, 'Enter a value.')
    return value || null
  }
  function numeric(field: string, label: string, precision: number) {
    const value = required(field, label)
    const integer = value === null ? null : scaled(value, precision)
    if (value !== null && integer === null) {
      issue(field, label, `Enter a nonnegative number with up to ${precision} decimal places.`)
    }
    return integer
  }
  function amount(field: string, label: string) {
    const integer = numeric(field, label, 2)
    return integer === null ? null : Number(integer)
  }

  const supplierName = required('supplierName', 'Supplier')
  const invoiceNumber = required('invoiceNumber', 'Invoice number')
  const date = required('invoiceDate', 'Invoice date')
  let invoiceDate: string | null = null
  if (date) {
    const parsed = new Date(date)
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date) {
      invoiceDate = date
    } else issue('invoiceDate', 'Invoice date', 'Enter a valid date in YYYY-MM-DD format.')
  }
  const rawCurrency = required('currency', 'Currency')
  const currency = rawCurrency?.toUpperCase() === 'GBP' ? 'GBP' : null
  if (rawCurrency && !currency) issue('currency', 'Currency', 'Enter GBP for this invoice.')
  const subtotalMinor = amount('subtotalMinor', 'Subtotal')
  const taxMinor = amount('taxMinor', 'Tax')
  const totalMinor = amount('totalMinor', 'Total')
  const items = source.items.map(({ id }, index) => {
    const label = `Line ${index + 1}`
    const description = required(lineKey(id, 'description'), `${label} description`)
    const sku = draft.fields[lineKey(id, 'sku')].trim() || null
    const quantityScaled = numeric(lineKey(id, 'quantity'), `${label} quantity`, 3)
    const quantity = quantityScaled === null ? null : Number(quantityScaled) / 1000
    const unitPriceMinor = amount(lineKey(id, 'unitPriceMinor'), `${label} unit price`)
    const lineTotalMinor = amount(lineKey(id, 'lineTotalMinor'), `${label} amount`)
    if (quantityScaled !== null && unitPriceMinor !== null && lineTotalMinor !== null) {
      const expected = (quantityScaled * BigInt(unitPriceMinor) + 500n) / 1000n
      compare(lineKey(id, 'lineTotalMinor'), `${label} amount`, lineTotalMinor, expected)
    }
    return { id, description, sku, quantity, unitPriceMinor, lineTotalMinor }
  })

  function compare(field: string, label: string, actual: number, expected: bigint) {
    if (expected > safeLimit) issue(field, label, 'The expected amount exceeds the supported range.')
    else if (BigInt(actual) !== expected) {
      issue(field, label, `Expected ${pounds(Number(expected))}; extracted value is ${pounds(actual)}.`)
    }
  }

  if (subtotalMinor !== null && items.every((item) => item.lineTotalMinor !== null)) {
    const sum = items.reduce((total, item) => total + BigInt(item.lineTotalMinor ?? 0), 0n)
    compare('subtotalMinor', 'Subtotal', subtotalMinor, sum)
  }
  if (subtotalMinor !== null && taxMinor !== null && totalMinor !== null) {
    compare('totalMinor', 'Total', totalMinor, BigInt(subtotalMinor) + BigInt(taxMinor))
  }
  if (!items.length) issue('invoice-lines', 'Line items', 'No line items were extracted. Review the source and rerun extraction.')
  const matches = items.map((item) => matchProduct(item, draft.decisions[item.id]))
  matches.forEach((match, index) => {
    if (match.kind === 'unresolved') {
      issue(lineKey(items[index].id, 'match'), `Line ${index + 1} catalog match`, 'Choose a product or acknowledge the unmatched line.')
    }
  })
  const invoice: Invoice = { supplierName, invoiceNumber, invoiceDate, currency, subtotalMinor, taxMinor, totalMinor, items }
  const checkpoint = JSON.stringify({ fields: draft.fields, decisions: items.map(({ id }) => draft.decisions[id]), matches })
  return { invoice, issues, matches, checkpoint, approved: issues.length === 0 && draft.approval === checkpoint }
}

function csvCell(value: string) {
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

export function makeCsv(review: ReturnType<typeof inspectInvoice>) {
  if (!review.approved) return null
  const { invoice, matches } = review
  const header = [
    'Supplier', 'Invoice number', 'Invoice date', 'Currency', 'Subtotal', 'Tax', 'Total',
    'Description', 'Invoice SKU', 'Quantity', 'Unit price', 'Line amount', 'Matched SKU',
  ]
  const decimal = (minor: number | null) => minor === null ? '' : (minor / 100).toFixed(2)
  return [header, ...invoice.items.map((item, index) => {
    const match = matches[index]
    return [
      invoice.supplierName ?? '', invoice.invoiceNumber ?? '', invoice.invoiceDate ?? '', invoice.currency ?? '',
      decimal(invoice.subtotalMinor), decimal(invoice.taxMinor), decimal(invoice.totalMinor),
      item.description ?? '', item.sku ?? '', String(item.quantity ?? ''),
      decimal(item.unitPriceMinor), decimal(item.lineTotalMinor), 'product' in match ? match.product.sku : '',
    ]
  })].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
