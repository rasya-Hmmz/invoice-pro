import { NextResponse } from 'next/server';
import { InvoiceInputError } from './invoice-input';
import { invoiceEditVersion } from './invoice-edit-version';
import type { InvoiceWithItems } from '../types';

export const invoiceNotFound = () => NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
export function invoiceRecordResponse(invoice: InvoiceWithItems | null, canApprove: boolean, status = 200) {
  if (!invoice) return invoiceNotFound();
  return NextResponse.json(invoice, { status, headers: {
    'Invoice-Edit-Version': invoiceEditVersion(invoice), 'Invoice-Can-Approve': canApprove ? '1' : '0',
  } });
}
export function invoiceFailure(error: unknown) {
  if (error instanceof InvoiceInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  console.error('Invoice request failed');
  return NextResponse.json({ error: 'Invoice tidak bisa diproses. Coba lagi.' }, { status: 500 });
}
