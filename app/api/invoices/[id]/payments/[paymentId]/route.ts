import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { voidPayment } from '@/lib/invoice-store';
import { invoiceId, parseInvoiceBody } from '@/lib/invoice-input';
import { invoiceFailure } from '@/lib/invoice-response';

async function handlePATCH(request: Request, { params }: { params: Promise<{ id: string; paymentId: string }> }) {
  try {
    const { id, paymentId } = await params;
    const record = await voidPayment(invoiceId(id), invoiceId(paymentId), await parseInvoiceBody(request));
    return record ? NextResponse.json(record) : NextResponse.json({ error: 'Pembayaran tidak ditemukan.' }, { status: 404 });
  } catch (error) { return invoiceFailure(error); }
}

export const PATCH = withInvoiceAccess(handlePATCH);
