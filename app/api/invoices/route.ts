import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { createInvoice, listInvoices } from '@/lib/invoice-store';
import { InvoiceInputError, parseInvoiceBody, readInvoiceInput } from '@/lib/invoice-input';
import { invoiceFailure, invoiceRecordResponse } from '@/lib/invoice-response';

async function handleGET() {
  try { return NextResponse.json(await listInvoices()); }
  catch (error) { return invoiceFailure(error); }
}

async function handlePOST(request: Request, _context: unknown, canApprove: boolean) {
  try {
    const key = request.headers.get('Idempotency-Key');
    if (key !== null && !/^[a-zA-Z0-9-]{8,64}$/.test(key)) throw new InvoiceInputError('ID penyimpanan invoice tidak valid.');
    const input = readInvoiceInput(await parseInvoiceBody(request));
    const result = await createInvoice(input, key);
    // WorkspaceBoundary reserves 409 for account changes.
    if (result.kind === 'conflict') return NextResponse.json({ error: 'Draf sudah disimpan dengan isian sebelumnya. Buka invoice tersebut untuk mengubahnya.', existingInvoiceId: result.id }, { status: 422 });
    if (result.kind === 'gone') return NextResponse.json({ error: 'Invoice dari draf ini sudah dihapus. Buang draf untuk memulai invoice baru.' }, { status: 410 });
    return invoiceRecordResponse(result.invoice, canApprove, result.kind === 'created' ? 201 : 200);
  } catch (error) { return invoiceFailure(error); }
}

export const GET = withInvoiceAccess(handleGET);
export const POST = withInvoiceAccess(handlePOST);
