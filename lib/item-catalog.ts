export type CatalogItem = { id: string; name: string; price_minor: number };
export const catalogApiPath = '/api/catalog/items';
export const catalogNameLimit = 240;
export const catalogPriceLimit = 99999999999900;

export function parseCatalogPrice(value: unknown) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return minor <= catalogPriceLimit ? minor : null;
}

export function catalogPriceInput(minor: number) {
  const fraction = String(minor % 100).padStart(2, '0').replace(/0+$/, '');
  return `${Math.trunc(minor / 100)}${fraction ? `.${fraction}` : ''}`;
}

export const catalogInvoiceFields = (item: CatalogItem) => ({
  description: item.name, unit_price: catalogPriceInput(item.price_minor),
});
