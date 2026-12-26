import { accountId } from './beta-config';
import { InvoiceInputError } from './invoice-input';
import { catalogNameLimit, parseCatalogPrice } from './item-catalog';

const invalidBody = () => new InvoiceInputError('Format data katalog tidak valid.');

export function readCatalogInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidBody();
  const data = value as Record<string, unknown>;
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > catalogNameLimit || name.includes('\0')) {
    throw new InvoiceInputError(`Nama item wajib diisi dan maksimal ${catalogNameLimit} karakter.`);
  }
  const price_minor = parseCatalogPrice(data.price);
  if (price_minor === null) throw new InvoiceInputError('Harga harus 0–999.999.999.999 rupiah, tanpa pemisah ribuan dan maksimal 2 angka desimal.');
  return { name, price_minor };
}

export async function parseCatalogBody(request: Request) {
  const value: unknown = await request.json().catch(() => { throw invalidBody(); });
  return readCatalogInput(value);
}

export function catalogItemId(token: string) {
  if (!accountId(token)) throw new InvoiceInputError('ID item katalog tidak valid.');
  return token;
}
