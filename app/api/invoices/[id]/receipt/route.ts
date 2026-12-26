import { NextResponse } from 'next/server';
import { privateResponse } from '@/lib/beta-auth';
import { withInvoiceAccess } from '@/lib/invoice-access';
import { invoiceId } from '@/lib/invoice-input';
import { invoiceReceipt } from '@/lib/invoice-receipt';
import { invoiceFailure } from '@/lib/invoice-response';
import { findInvoice } from '@/lib/invoice-store';

type Context = { params: Promise<{ id: string }> };

async function handleGET(_request: Request, { params }: Context) {
  try {
    const invoice = await findInvoice(invoiceId((await params).id));
    const receipt = invoice && invoiceReceipt(invoice);
    return privateResponse(receipt ? NextResponse.json(receipt) : NextResponse.json(
      { error: 'Kuitansi belum tersedia untuk invoice ini.' }, { status: 404 },
    ));
  } catch (error) { return privateResponse(invoiceFailure(error)); }
}

export const GET = withInvoiceAccess(handleGET);
