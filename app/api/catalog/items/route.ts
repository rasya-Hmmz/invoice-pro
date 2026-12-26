import { NextResponse } from 'next/server';
import { privateResponse } from '@/lib/beta-auth';
import { withInvoiceAccess } from '@/lib/invoice-access';
import { invoiceFailure } from '@/lib/invoice-response';
import { parseCatalogBody } from '@/lib/item-catalog-input';
import { createCatalogItem, listCatalogItems } from '@/lib/item-catalog-store';

async function handleGET() {
  try { return privateResponse(NextResponse.json(await listCatalogItems())); }
  catch (error) { return privateResponse(invoiceFailure(error)); }
}

async function handlePOST(request: Request) {
  try { return privateResponse(NextResponse.json(await createCatalogItem(await parseCatalogBody(request)), { status: 201 })); }
  catch (error) { return privateResponse(invoiceFailure(error)); }
}

export const GET = withInvoiceAccess(handleGET);
export const POST = withInvoiceAccess(handlePOST);
