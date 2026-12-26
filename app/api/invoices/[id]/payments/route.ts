import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { recordPayment } from '@/lib/invoice-store';
import { invoiceId, parseInvoiceBody } from '@/lib/invoice-input';
import { invoiceFailure, invoiceNotFound } from '@/lib/invoice-response';

async function handlePOST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const record = await recordPayment(invoiceId((await params).id), await parseInvoiceBody(request));
    return record ? NextResponse.json(record, { status: 201 }) : invoiceNotFound();
  } catch (error) { return invoiceFailure(error); }
}

export const POST = withInvoiceAccess(handlePOST);
