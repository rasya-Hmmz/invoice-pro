import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('migrasi arsip mempertahankan draf lama dan menolak status asing', async () => {
  const db = new PGlite();
  try {
    const base = await readFile(new URL('../sql/invoice-postgres.sql', import.meta.url), 'utf8');
    await db.exec(base.replace(",'archived'", ''));
    await db.exec("INSERT INTO invoice_data.invoices(owner_id,invoice_number,client_name,issue_date,due_date) VALUES ('00000000-0000-4000-8000-000000000001','INV-1','Klien','2026-01-01','2026-01-02')");
    await db.exec(await readFile(new URL('../sql/invoice-archive-postgres.sql', import.meta.url), 'utf8'));
    assert.deepEqual((await db.query('SELECT status FROM invoice_data.invoices')).rows, [{ status: 'draft' }]);
    await db.exec("UPDATE invoice_data.invoices SET status='archived'");
    await assert.rejects(db.exec("UPDATE invoice_data.invoices SET status='unknown'"), { code: '23514' });
  } finally { await db.close(); }
});

test('migrasi dasar hanya membuat tabel aplikasi, bukan tabel contoh publik', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL('../sql/invoice-postgres.sql', import.meta.url), 'utf8'));
    const { rows } = await db.query("SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('public', 'invoice_data') ORDER BY schemaname, tablename");
    assert.deepEqual(rows, ['invoice_items', 'invoice_payments', 'invoices'].map(tablename => ({ schemaname: 'invoice_data', tablename })));
  } finally { await db.close(); }
});
