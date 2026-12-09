export interface LineItem {
  id: string
  description: string | null
  sku: string | null
  quantity: number | null
  unitPriceMinor: number | null
  lineTotalMinor: number | null
}

export interface Invoice {
  supplierName: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  currency: 'GBP' | null
  subtotalMinor: number | null
  taxMinor: number | null
  totalMinor: number | null
  items: LineItem[]
}

export type ExtractionService = (request: { sampleId: string; turnstileToken?: string }) => Promise<{
  mode: 'sample' | 'live'
  invoice: Invoice
  warnings: string[]
}>

export interface Product {
  sku: string
  category: string
  brand: string
  productLine: string
  name: string
}
