import { NextResponse } from 'next/server';
import { InvoiceInputError } from './invoice-input';

export const invoiceNotFound = () => NextResponse.json({ error: 'Invoice tidak ditemukan.' }, { status: 404 });
export function invoiceFailure(error: unknown) {
  if (error instanceof InvoiceInputError) return NextResponse.json({ error: error.message }, { status: 400 });
  console.error('Invoice request failed');
  return NextResponse.json({ error: 'Invoice tidak bisa diproses. Coba lagi.' }, { status: 500 });
}
