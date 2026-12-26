import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const accounts = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const lib = new URL('../lib/', import.meta.url).href;
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.startsWith(lib) && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });

async function catalog() {
  return import('../lib/item-catalog.ts');
}

test('harga katalog dinormalisasi tepat ke sen Rupiah', async () => {
  const { parseCatalogPrice, catalogPriceInput } = await catalog();
  for (const [input, minor, display] of [
    ['0', 0, '0'], [' 123,45 ', 12345, '123.45'], ['0.09', 9, '0.09'],
    ['12,5', 1250, '12.5'], ['999999999999.00', 99999999999900, '999999999999'],
  ]) {
    assert.equal(parseCatalogPrice(input), minor, input);
    assert.equal(catalogPriceInput(minor), display, input);
  }
  for (const invalid of ['', '1.234', '12e3', '-1', '1.234,50', '1000000000000', '999999999999.01', 120]) {
    assert.equal(parseCatalogPrice(invalid), null, String(invalid));
  }
});

test('memilih item katalog menyalin nama dan harga, tanpa mengubah jumlah atau menautkan invoice', async () => {
  const { catalogInvoiceFields } = await catalog();
  const item = { id: 'test-id', name: 'Konsultasi', price_minor: 12345 };
  const row = { key: 5, description: 'Lama', quantity: '2', unit_price: '9' };
  const chosen = { ...row, ...catalogInvoiceFields(item) };
  item.name = 'Baru';
  item.price_minor = 1;
  assert.deepEqual(chosen, { key: 5, description: 'Konsultasi', quantity: '2', unit_price: '123.45' });
});

test('input katalog menolak nama kosong, harga invalid, dan ID palsu', async () => {
  const { readCatalogInput, catalogItemId } = await import('../lib/item-catalog-input.ts');
  assert.deepEqual(readCatalogInput({ name: '  Desain ', price: '12,50', owner_id: accounts[1] }), { name: 'Desain', price_minor: 1250 });
  for (const name of ['', ' ', 'x'.repeat(241), 'Uji\0Nama', 4]) {
    assert.throws(() => readCatalogInput({ name, price: '0' }), /Nama item/);
  }
  for (const price of ['', -1, '1.123']) assert.throws(() => readCatalogInput({ name: 'Sah', price }), /Harga/);
  assert.throws(() => readCatalogInput([]), /Format/);
  assert.throws(() => catalogItemId('1234'), /ID item/);
  assert.equal(catalogItemId(accounts[0]), accounts[0]);
});

test('penyimpanan SQLite membuat, membaca, mengubah, dan menghapus hanya di workspace aktif', async () => {
  const dir = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'catalog-test-'));
  const envKeys = ['INVOICE_MODE', 'INVOICE_BETA_DB_DIR', 'INVOICE_DB_PATH', 'VERCEL'];
  const saved = envKeys.map(key => process.env[key]);
  process.env.INVOICE_MODE = 'beta';
  process.env.INVOICE_BETA_DB_DIR = dir;
  process.env.INVOICE_DB_PATH = path.join(dir, 'local.db');
  delete process.env.VERCEL;
  const { inInvoiceWorkspace } = await import('../lib/beta-db.ts');
  const { getDb } = await import('../lib/db.ts');
  try {
    const { createCatalogItem, listCatalogItems, findCatalogItem, updateCatalogItem, deleteCatalogItem } = await import('../lib/item-catalog-store.ts');
    const a = operation => inInvoiceWorkspace(accounts[0], operation);
    const b = operation => inInvoiceWorkspace(accounts[1], operation);
    const data = { name: 'Desain', price_minor: 12550 };
    const item = await a(() => createCatalogItem(data));
    assert.deepEqual(await a(listCatalogItems), [{ id: item.id, ...data }]);
    assert.deepEqual(await a(() => findCatalogItem(item.id)), item);
    assert.deepEqual(await b(listCatalogItems), []);
    assert.equal(await b(() => findCatalogItem(item.id)), undefined);
    assert.equal(await b(() => updateCatalogItem(item.id, { name: 'Lain', price_minor: 0 })), undefined);
    assert.equal(await b(() => deleteCatalogItem(item.id)), false);
    assert.deepEqual(await a(() => updateCatalogItem(item.id, { name: 'Revisi', price_minor: 0 })), { id: item.id, name: 'Revisi', price_minor: 0 });
    assert.equal(await a(() => deleteCatalogItem(item.id)), true);
    assert.deepEqual(await a(listCatalogItems), []);
  } finally {
    for (const id of accounts) inInvoiceWorkspace(id, () => getDb().close());
    envKeys.forEach((key, index) => { if (saved[index] === undefined) delete process.env[key]; else process.env[key] = saved[index]; });
    await rm(dir, { recursive: true, force: true });
  }
});

test('migrasi Postgres memaksa RLS dan menolak akses silang untuk semua operasi katalog', async () => {
  const db = await PGlite.create();
  try {
    const base = await readFile(new URL('../sql/invoice-postgres.sql', import.meta.url), 'utf8');
    await db.exec(base.slice(0, base.indexOf('COMMIT;') + 'COMMIT;'.length));
    await db.exec(await readFile(new URL('../sql/item-catalog-postgres.sql', import.meta.url), 'utf8'));
    await db.exec('SET ROLE invoice_app; SET search_path = invoice_data, pg_catalog');
    const rows = async (sql, params) => (await db.query(sql, params)).rows;
    assert.deepEqual(await rows("SELECT row_security_active('catalog_items') AS active"), [{ active: true }]);
    const scope = id => db.query("SELECT set_config('invoice.owner', $1, false)", [id]);
    await scope(accounts[0]);
    const [item] = await rows('INSERT INTO catalog_items(id, name, price_minor) VALUES ($1, $2, $3) RETURNING id, name, price_minor', [accounts[0], 'Desain', 12345]);
    assert.deepEqual(item, { id: accounts[0], name: 'Desain', price_minor: 12345 });
    await scope(accounts[1]);
    assert.deepEqual(await rows('SELECT id FROM catalog_items'), []);
    assert.deepEqual(await rows('UPDATE catalog_items SET price_minor = 1 WHERE id = $1 RETURNING id', [item.id]), []);
    assert.deepEqual(await rows('DELETE FROM catalog_items WHERE id = $1 RETURNING id', [item.id]), []);
    await assert.rejects(db.query('INSERT INTO catalog_items(id, owner_id, name, price_minor) VALUES ($1, $2, $3, $4)', [accounts[1], accounts[0], 'Lain', 0]), /row-level security/);
    await scope('');
    assert.deepEqual(await rows('SELECT id FROM catalog_items'), []);
    await scope(accounts[0]);
    assert.deepEqual(await rows('SELECT id, name, price_minor FROM catalog_items'), [item]);
    await assert.rejects(db.query('UPDATE catalog_items SET price_minor = -1'), /check constraint/);
  } finally { await db.close(); }
});
