import { withInvoiceAccess } from '@/lib/invoice-access';
import { NextResponse } from 'next/server';
import { suggestClients } from '@/lib/client-suggestions';
import { invoiceFailure } from '@/lib/invoice-response';

async function handleGET(request: Request) {
  const query = new URL(request.url).searchParams.get('q') ?? '';
  try {
    return NextResponse.json(await suggestClients(query), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return invoiceFailure(error); }
}

export const GET = withInvoiceAccess(handleGET);
