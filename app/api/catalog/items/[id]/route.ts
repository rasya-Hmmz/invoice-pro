import { NextResponse } from 'next/server';
import { privateResponse } from '@/lib/beta-auth';
import { withInvoiceAccess } from '@/lib/invoice-access';
import { invoiceFailure } from '@/lib/invoice-response';
import { catalogItemId, parseCatalogBody } from '@/lib/item-catalog-input';
import { deleteCatalogItem, findCatalogItem, updateCatalogItem } from '@/lib/item-catalog-store';

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: 'Item katalog tidak ditemukan.' }, { status: 404 });

async function handleGET(_request: Request, { params }: Context) {
  try {
    const item = await findCatalogItem(catalogItemId((await params).id));
    return privateResponse(item ? NextResponse.json(item) : notFound());
  } catch (error) { return privateResponse(invoiceFailure(error)); }
}

async function handlePUT(request: Request, { params }: Context) {
  try {
    const id = catalogItemId((await params).id);
    const item = await updateCatalogItem(id, await parseCatalogBody(request));
    return privateResponse(item ? NextResponse.json(item) : notFound());
  } catch (error) { return privateResponse(invoiceFailure(error)); }
}

async function handleDELETE(_request: Request, { params }: Context) {
  try {
    const deleted = await deleteCatalogItem(catalogItemId((await params).id));
    return privateResponse(deleted ? NextResponse.json({ deleted: true }) : notFound());
  } catch (error) { return privateResponse(invoiceFailure(error)); }
}

export const GET = withInvoiceAccess(handleGET);
export const PUT = withInvoiceAccess(handlePUT);
export const DELETE = withInvoiceAccess(handleDELETE);
