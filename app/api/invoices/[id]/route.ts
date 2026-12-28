import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { findInvoice, updateInvoice } from '@/lib/invoice-store';
import { invoiceId, InvoiceInputError, parseInvoiceBody } from '@/lib/invoice-input';
import { invoiceFailure, invoiceNotFound } from '@/lib/invoice-response';
import { InvoiceEditConflict, invoiceEditVersion } from '@/lib/invoice-edit-version';
import type { InvoiceWithItems } from '@/types';

type Context = { params: Promise<{ id: string }> };
const editedInvoiceResponse = (invoice: InvoiceWithItems | null, canApprove: boolean) => invoice
  ? NextResponse.json(invoice, { headers: { 'Invoice-Edit-Version': invoiceEditVersion(invoice), 'Invoice-Can-Approve': canApprove ? '1' : '0' } }) : invoiceNotFound();

async function handleGET(_request: Request, { params }: Context, canApprove: boolean) {
  try {
    return editedInvoiceResponse(await findInvoice(invoiceId((await params).id)), canApprove);
  } catch (error) { return invoiceFailure(error); }
}

async function handlePATCH(request: Request, { params }: Context, canApprove: boolean, actor?: string) {
  try {
    const id = invoiceId((await params).id);
    // Keep precondition-free PATCH requests compatible with existing API and lifecycle callers.
    const expectedVersion = request.headers.get('If-Invoice-Version');
    if (expectedVersion !== null && !/^[a-f0-9]{64}$/.test(expectedVersion)) throw new InvoiceInputError('Versi invoice tidak valid.');
    const input = await parseInvoiceBody(request);
    if ((input.action === 'approve_price' || input.action === 'revoke_price') && !canApprove) return NextResponse.json({ error: 'Akun ini tidak berwenang menyetujui harga.' }, { status: 403 });
    return editedInvoiceResponse(await updateInvoice(id, input, expectedVersion, canApprove, actor), canApprove);
  } catch (error) {
    if (error instanceof InvoiceEditConflict) return NextResponse.json({
      code: 'invoice_edit_conflict', error: 'Invoice sudah berubah. Isian Anda masih ada di tab ini. Buka versi terbaru sebelum mengedit lagi.',
    }, { status: 409 });
    return invoiceFailure(error);
  }
}

export const GET = withInvoiceAccess(handleGET);
export const PATCH = withInvoiceAccess(handlePATCH);
export const DELETE = withInvoiceAccess(async () => NextResponse.json({ error: 'Invoice tidak bisa dihapus. Arsipkan draf melalui PATCH.' }, {
  status: 405, headers: { Allow: 'GET, HEAD, PATCH, OPTIONS' },
}));