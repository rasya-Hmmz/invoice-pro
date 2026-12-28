import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { authFixtureEnv } from './auth-fixture.mjs';
import { PGlite } from '@electric-sql/pglite';
import { registerHooks } from 'node:module';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

test('laporan bantuan sampai ke kotak masuk simulasi setelah migrasi pembatasan', async t => {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 1 });
  await server.start();
  const hooks = registerHooks({ resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) return next(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    if (['next/server', 'next/headers'].includes(specifier)) return next(`${specifier}.js`, context);
    if (context.parentURL?.startsWith(new URL('../lib/', import.meta.url).href) && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  } });
  const origin = 'http://127.0.0.1:5000';
  const inbox = [];
  let pool;
  try {
    Object.assign(process.env, authFixtureEnv(), {
      INVOICE_DATABASE_URL: `postgres://invoice_runtime@${server.getServerConn()}/postgres`,
      INVOICE_BETA_ORIGIN: origin, NEON_AUTH_BASE_URL: origin,
      RESEND_API_KEY: 'test',
      RESEND_FROM: 'sender@example.test',
      INVOICE_SUPPORT_EMAIL: 'help@example.test',
    });
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      inbox.push(JSON.parse(options.body));
      return new Response(null, { status: 200 });
    });
    await db.exec(await readFile(new URL('../sql/invoice-postgres.sql', import.meta.url), 'utf8'));
    await db.exec('CREATE ROLE invoice_runtime LOGIN NOINHERIT IN ROLE invoice_app');
    const { POST } = await import('../app/api/support/route.ts');
    pool = (await import('../lib/postgres-workspace.ts')).invoicePool();
    const submit = () => POST(new Request(`${origin}/api/support`, {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'client@example.test', message: 'Tolong cek PDF' }),
    }));
    assert.equal((await submit()).status, 503);
    assert.equal(inbox.length, 0);
    await db.exec(await readFile(new URL('../sql/support-limit-postgres.sql', import.meta.url), 'utf8'));
    // PGlite's socket server ignores the connection username.
    await db.exec('SET SESSION AUTHORIZATION invoice_runtime');
    assert.equal((await submit()).status, 204);
    assert.equal((await submit()).status, 429);
    assert.equal((await pool.query('SELECT current_role AS role')).rows[0].role, 'invoice_runtime');
    assert.equal(inbox.length, 1);
    assert.deepEqual(inbox[0].to, ['help@example.test']);
    assert.deepEqual(inbox[0].reply_to, ['client@example.test']);
    assert.match(inbox[0].text, /Tolong cek PDF/);
  } finally {
    hooks.deregister();
    await pool?.end();
    await server.stop();
    await db.close();
  }
});

test('batas laporan berlaku lintas sesi tanpa akses langsung ke tabel', async () => {
  const db = await PGlite.create();
  try {
    for (const file of ['invoice-postgres', 'support-limit-postgres']) {
      await db.exec(await readFile(new URL(`../sql/${file}.sql`, import.meta.url), 'utf8'));
    }
    await db.exec('SET ROLE invoice_app');
    const reserve = async key => (await db.query('SELECT invoice_data.reserve_report($1) AS allowed', [key])).rows[0].allowed;
    assert.equal(await reserve('a'), true);
    assert.equal(await reserve('a'), false);
    for (let i = 1; i < 30; i++) assert.equal(await reserve(String(i)), true);
    assert.equal(await reserve('other'), false);
    await assert.rejects(db.query('SELECT * FROM invoice_data.support_limits'), /permission denied/);
  } finally { await db.close(); }
});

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
