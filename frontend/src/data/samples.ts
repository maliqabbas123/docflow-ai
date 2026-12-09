import type { Invoice, LineItem } from '../types/invoice'

function line(id: string, description: string, sku: string | null, quantity: number, unitPriceMinor: number): LineItem {
  return { id, description, sku, quantity, unitPriceMinor, lineTotalMinor: quantity * unitPriceMinor }
}

export interface Sample {
  id: string
  name: string
  filename: string
  invoice: Invoice
}

export const samples: Sample[] = [
  {
    id: 'standard', name: 'Standard invoice', filename: 'fieldmark-office-1048.pdf',
    invoice: {
      supplierName: 'Fieldmark Office Supply', invoiceNumber: 'FM-1048', invoiceDate: '2026-12-02', currency: 'GBP',
      subtotalMinor: 23000, taxMinor: 4600, totalMinor: 27600,
      items: [line('paper', 'A4 copier paper', 'PAP-A4', 10, 1800), line('envelopes', 'C5 window envelopes', null, 2, 2500)],
    },
  },
  {
    id: 'discrepancy', name: 'Extraction discrepancy', filename: 'orchard-mill-2061.pdf',
    invoice: {
      supplierName: 'Orchard Mill Commercial', invoiceNumber: 'OM-2061', invoiceDate: '2026-12-04', currency: 'GBP',
      // The original PDF prints £600.00. This fixture intentionally simulates a misread.
      subtotalMinor: 50000, taxMinor: 10000, totalMinor: 62000,
      items: [line('flooring', 'Oak flooring', 'OAK-80', 4, 8000), line('fitting', 'Flooring installation kit', 'KIT-60', 3, 6000)],
    },
  },
  {
    id: 'unmatched', name: 'Unmatched products', filename: 'harbour-pack-0732.pdf',
    invoice: {
      supplierName: 'Harbour Pack Trading', invoiceNumber: 'HP-0732', invoiceDate: '2026-12-08', currency: 'GBP',
      subtotalMinor: 32000, taxMinor: 6400, totalMinor: 38400,
      items: [
        line('cartons', 'Double wall shipping carton', 'BOX-30', 40, 420),
        line('tape', 'Paper packing tape', 'TAP-48', 16, 450),
        line('indicator', 'Humidity indicator strips', 'HUM-05', 20, 400),
      ],
    },
  },
]
