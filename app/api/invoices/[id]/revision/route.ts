import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { reviseInvoice } from '@/lib/invoice-store';
import { invoiceId } from '@/lib/invoice-input';
import { invoiceFailure, invoiceNotFound } from '@/lib/invoice-response';

async function handlePOST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const invoice = await reviseInvoice(invoiceId((await params).id));
    return invoice ? NextResponse.json(invoice, { status: 201 }) : invoiceNotFound();
  } catch (error) { return invoiceFailure(error); }
}

export const POST = withInvoiceAccess(handlePOST);
