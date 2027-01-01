import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire, registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const root = new URL('../', import.meta.url);
const lib = new URL('lib/', root).href;
const dir = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'invoice-create-test-'));
process.env.INVOICE_DB_PATH = join(dir, 'local.db');
after(() => rm(dir, { recursive: true, force: true }));
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.startsWith(lib) && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  if (specifier.startsWith('@/lib/')) return next(new URL(`${specifier.slice(2)}.ts`, root).href, context);
  if (['next/server', 'next/headers'].includes(specifier)) return next(`${specifier}.js`, context);
  return next(specifier, context);
} });

const [accountA, accountB] = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const key = '51d65540-5bfc-4495-a995-a25275458566';
const payload = { client_name: 'Klien', issue_date: '2026-12-01', due_date: '2026-12-15', items: [{ description: 'Desain', quantity: 1, unit_price: 50 }] };

async function verifyCreateContract(run) {
  const { createInvoice, listInvoices, updateInvoice } = await import('../lib/invoice-store.ts');
  const { readInvoiceInput } = await import('../lib/invoice-input.ts');
  const create = (account, input = payload, requestKey = key) => run(account, () => createInvoice(readInvoiceInput(input), requestKey));
  const [created, retry] = await Promise.all([create(accountA), create(accountA)]);
  assert.deepEqual([created.kind, retry.kind].sort(), ['created', 'replayed']);
  assert.equal(retry.invoice.id, created.invoice.id);
  assert.equal(retry.invoice.items[0].id, created.invoice.items[0].id);
  assert.equal((await run(accountA, listInvoices)).length, 1);
  assert.equal((await create(accountA, { ...payload, client_name: ' Klien ', owner_id: accountB })).kind, 'replayed');
  assert.deepEqual(await create(accountA, { ...payload, notes: 'changed' }), { kind: 'conflict', id: created.invoice.id });
  assert.equal((await run(accountA, listInvoices)).length, 1);
  assert.deepEqual(await run(accountB, listInvoices), []);
  assert.equal((await create(accountB)).kind, 'created');
  assert.equal((await create(accountA, payload, crypto.randomUUID())).kind, 'created');
  const archived = await run(accountA, () => updateInvoice(created.invoice.id, { status: 'archived', reason: 'Tidak diperlukan' }));
  assert.equal(archived.status, 'archived');
  assert.deepEqual(archived.items, created.invoice.items);
  assert.equal(archived.balance_due, 0);
  assert.equal(archived.cancel_reason, 'Tidak diperlukan');
  assert.ok(archived.canceled_at);
  assert.equal((await run(accountA, listInvoices)).find(row => row.id === archived.id).status, 'archived');
  assert.equal((await create(accountA)).invoice.status, 'archived');
  assert.equal((await run(accountA, listInvoices)).length, 2);
}

test('SQLite create retries deduplicate within the account and cannot resurrect archived drafts', async () => {
  process.env.INVOICE_MODE = 'beta';
  process.env.INVOICE_BETA_DB_DIR = dir;
  delete process.env.VERCEL;
  const { inInvoiceWorkspace } = await import('../lib/beta-db.ts');
  const { sqliteRequest } = await import('../lib/invoice-query.ts');
  const { getDb } = await import('../lib/db.ts');
  try {
    await verifyCreateContract((id, fn) => inInvoiceWorkspace(id, () => sqliteRequest(fn)));
  } finally {
    for (const id of [accountA, accountB]) inInvoiceWorkspace(id, () => getDb().close());
  }
});

test('editor persists its key before create and reuses it after reload or changed fields', async () => {
  const { initialEditor, readDraft, saveCreateDraft, writeCreateDraft } = await import('../lib/invoice-editor-storage.ts');
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => { storage.set(key, value); },
    removeItem: key => { storage.delete(key); },
  } });
  const draft = initialEditor();
  try {
    const first = saveCreateDraft('new', draft, accountA, null);
    assert.match(first, /^[a-f0-9-]{36}$/);
    const restored = readDraft('new', draft.form, accountA);
    assert.equal(restored.createKey, first);
    restored.form.notes = 'Edited during retry';
    assert.equal(saveCreateDraft('new', restored, accountA, restored.createKey), first);
    assert.equal(writeCreateDraft('new', null, accountA, null), false);
    assert.equal(writeCreateDraft('new', restored, accountA, first), true);
    assert.equal(readDraft('new', draft.form, accountA).createKey, first);
    assert.notEqual(saveCreateDraft('new', draft, accountB, null), first);
    assert.notEqual(saveCreateDraft('copy:1', draft, accountA, null), first);
    assert.throws(() => saveCreateDraft('new', draft, accountA, crypto.randomUUID()), /draf/i);
    localStorage.setItem = () => { throw new Error('quota'); };
    assert.throws(() => saveCreateDraft('new', draft, accountA, first), /quota/);
    assert.equal(writeCreateDraft('new', null, accountA, first), true);
    assert.equal(readDraft('new', draft.form, accountA), null);
  } finally { delete globalThis.localStorage; }
});

test('POST returns one invoice after a lost response and rejects an altered retry', async () => {
  process.env.INVOICE_MODE = 'local';
  globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
  const { POST } = await import('../app/api/invoices/route.ts');
  const { getDb } = await import('../lib/db.ts');
  const { sqliteRequest } = await import('../lib/invoice-query.ts');
  const { updateInvoice, listInvoices } = await import('../lib/invoice-store.ts');
  const { workAsyncStorage } = createRequire(import.meta.url)('next/dist/server/app-render/work-async-storage.external');
  try {
    // Exercise the route in local mode without a Next server or shared build.
    const submit = async (requestKey, input = payload) => {
      const request = new Request('http://invoice.test/api/invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(requestKey === null ? {} : { 'Idempotency-Key': requestKey }) }, body: JSON.stringify(input),
      });
      return workAsyncStorage.run({ forceStatic: true }, () => POST(request, undefined));
    };
    assert.equal((await submit('bad,key')).status, 400);
    assert.equal((await submit(key, { items: [] })).status, 400);
    const created = await submit(key);
    assert.equal(created.status, 201); // Ignore the body, as on a lost response.
    const replayed = await submit(key);
    assert.equal(replayed.status, 200);
    const invoice = await replayed.json();
    const { GET } = await import('../app/api/invoices/[id]/route.ts');
    const detail = () => workAsyncStorage.run({ forceStatic: true }, () => GET(
      new Request(`http://invoice.test/api/invoices/${invoice.id}`), { params: Promise.resolve({ id: String(invoice.id) }) },
    ));
    const initial = await detail();
    for (const response of [created, replayed]) {
      assert.equal(response.headers.get('Invoice-Edit-Version'), initial.headers.get('Invoice-Edit-Version'));
      assert.equal(response.headers.get('Invoice-Can-Approve'), '0');
    }
    const conflict = await submit(key, { ...payload, notes: 'Edited' });
    assert.equal(conflict.status, 422);
    assert.equal((await conflict.json()).existingInvoiceId, invoice.id);
    assert.equal((await sqliteRequest(listInvoices)).length, 1);
    await sqliteRequest(() => updateInvoice(invoice.id, { status: 'archived', reason: 'Tidak jadi' }));
    const archived = await submit(key);
    assert.equal(archived.status, 200);
    assert.notEqual(archived.headers.get('Invoice-Edit-Version'), created.headers.get('Invoice-Edit-Version'));
    assert.equal(archived.headers.get('Invoice-Edit-Version'), (await detail()).headers.get('Invoice-Edit-Version'));
    assert.equal((await archived.json()).status, 'archived');
    await sqliteRequest(async () => {
      const { statement } = await import('../lib/invoice-query.ts');
      await statement('UPDATE invoice_create_requests SET invoice_id = -1 WHERE request_key = ?').run(key);
    });
    assert.equal((await submit(key)).status, 410);
    assert.equal((await submit(null)).status, 201);
  } finally { getDb().close(); }
});

test('Postgres create ledger isolates accounts, rolls back partial saves, and retains tombstones', async () => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 1 });
  let running = false;
  try {
    const base = await readFile(new URL('sql/invoice-postgres.sql', root), 'utf8');
    await db.exec(base.slice(0, base.indexOf('COMMIT;') + 'COMMIT;'.length));
    await db.exec(await readFile(new URL('sql/invoice-create-idempotency-postgres.sql', root), 'utf8'));
    await db.exec(`CREATE ROLE invoice_runtime LOGIN IN ROLE invoice_app;
      ALTER TABLE invoice_data.invoice_create_requests ADD CHECK (request_key <> 'reject-this-key');`);
    await socket.start();
    running = true;
    process.env.INVOICE_MODE = 'public';
    process.env.INVOICE_DATABASE_URL = `postgres://invoice_runtime@${socket.getServerConn()}/postgres`;
    process.env.INVOICE_PG_POOL_MAX = '1';
    const { inPostgresWorkspace } = await import('../lib/postgres-workspace.ts');
    const run = async (id, fn) => {
      const response = await inPostgresWorkspace(id, true, async () => Response.json(await fn()));
      return response.json();
    };
    const { createInvoice, listInvoices } = await import('../lib/invoice-store.ts');
    const { readInvoiceInput } = await import('../lib/invoice-input.ts');
    await assert.rejects(run(accountA, () => createInvoice(readInvoiceInput(payload), 'reject-this-key')), { code: '23514' });
    assert.deepEqual(await run(accountA, listInvoices), []);
    await verifyCreateContract(run);
  } finally {
    if (running) await socket.stop();
    await db.close();
  }
});
