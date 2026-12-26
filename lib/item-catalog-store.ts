import { randomUUID } from 'node:crypto';
import { statement } from './invoice-query';
import type { CatalogItem } from './item-catalog';

type CatalogData = Omit<CatalogItem, 'id'>;

function itemFromRow(value: unknown): CatalogItem {
  const row = value as { id: string; name: string; price_minor: number | string };
  return { id: row.id, name: row.name, price_minor: Number(row.price_minor) };
}

export async function listCatalogItems() {
  const rows = await statement('SELECT id, name, price_minor FROM catalog_items ORDER BY name, id').all();
  return rows.map(itemFromRow);
}

export async function findCatalogItem(id: string) {
  const row = await statement('SELECT id, name, price_minor FROM catalog_items WHERE id = ?').get(id);
  return row ? itemFromRow(row) : undefined;
}

export async function createCatalogItem(input: CatalogData) {
  const id = randomUUID();
  await statement('INSERT INTO catalog_items (id, name, price_minor) VALUES (?, ?, ?)').run(id, input.name, input.price_minor);
  return { id, ...input };
}

export async function updateCatalogItem(id: string, input: CatalogData) {
  const row = await statement('UPDATE catalog_items SET name = ?, price_minor = ? WHERE id = ? RETURNING id, name, price_minor').get(input.name, input.price_minor, id);
  return row ? itemFromRow(row) : undefined;
}

export async function deleteCatalogItem(id: string) {
  return Boolean(await statement('DELETE FROM catalog_items WHERE id = ? RETURNING id').get(id));
}
