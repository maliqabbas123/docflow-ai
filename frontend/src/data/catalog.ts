import type { Product } from '../types/invoice'

const entries = [
  ['PAP-A4', 'Office supplies', 'Fieldmark', 'Paper stock', 'A4 copier paper'],
  ['PAP-A3', 'Office supplies', 'Fieldmark', 'Paper stock', 'A3 copier paper'],
  ['ENV-C5', 'Office supplies', 'Fieldmark', 'Mailroom', 'C5 window envelopes'],
  ['ENV-C4', 'Office supplies', 'Fieldmark', 'Mailroom', 'C4 board envelopes'],
  ['FIL-04', 'Office supplies', 'Fieldmark', 'Filing', 'A4 ring binder'],
  ['LBL-65', 'Office supplies', 'Fieldmark', 'Mailroom', 'Sheet address labels'],
  ['OAK-80', 'Fit-out', 'Orchard Mill', 'Flooring', 'Oak flooring'],
  ['ASH-70', 'Fit-out', 'Orchard Mill', 'Flooring', 'Ash flooring'],
  ['KIT-60', 'Fit-out', 'Orchard Mill', 'Fitting', 'Flooring installation kit'],
  ['TRM-09', 'Fit-out', 'Orchard Mill', 'Fitting', 'Aluminium edge trim'],
  ['PAD-20', 'Fit-out', 'Orchard Mill', 'Underlay', 'Acoustic underlay'],
  ['SEAL-4', 'Fit-out', 'Orchard Mill', 'Fitting', 'Joint sealant'],
  ['BOX-30', 'Packaging', 'Harbour Pack', 'Shipping cartons', 'Double wall shipping carton'],
  ['BOX-10', 'Packaging', 'Harbour Pack', 'Shipping cartons', 'Letterbox mailer'],
  ['TAP-48', 'Packaging', 'Harbour Pack', 'Sealing', 'Paper packing tape'],
  ['TAP-72', 'Packaging', 'Harbour Pack', 'Sealing', 'Reinforced packing tape'],
  ['WRP-07', 'Packaging', 'Harbour Pack', 'Wrap', 'Kraft wrapping paper'],
  ['BAG-25', 'Packaging', 'Harbour Pack', 'Wrap', 'Padded transit bag'],
] as const

export const catalog: Product[] = entries.map(([sku, category, brand, productLine, name]) => ({
  sku, category, brand, productLine, name,
}))
