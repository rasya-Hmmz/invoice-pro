import type { InvoiceItem } from '../types';

const SCALE = BigInt(100);
const BASIS = BigInt(10000);
const MAX_MINOR = BigInt(99999999999999);
const roundDiv = (amount: bigint, unit: bigint) => (amount + unit / BigInt(2)) / unit;

export function calculateInvoice(items: InvoiceItem[], taxRate: number) {
  let subtotalMinor = BigInt(0);
  const lines = items.map(item => {
    const qty = BigInt(Math.round(item.quantity * 100));
    const price = BigInt(Math.round(item.unit_price * 100));
    const net = roundDiv(qty * price, SCALE);
    subtotalMinor += net;
    return { ...item, amount: Number(net) / 100 };
  });
  const taxMinor = roundDiv(subtotalMinor * BigInt(Math.round(taxRate * 10000)), BASIS);
  const totalMinor = subtotalMinor + taxMinor;
  return { items: lines, subtotal: Number(subtotalMinor) / 100, tax_amount: Number(taxMinor) / 100,
    total: Number(totalMinor) / 100, withinLimit: totalMinor <= MAX_MINOR };
}
