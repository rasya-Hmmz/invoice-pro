import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const root = new URL('../', import.meta.url);
const scratch = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'recurring-fixture-'));
after(() => rm(scratch, { recursive: true, force: true }));
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.startsWith(new URL('lib/', root).href) && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });

const accountA = '00000000-0000-4000-8000-000000000011';
const accountB = '00000000-0000-4000-8000-000000000012';

async function checkContract(run) {
  const { createInvoice, listInvoices, updateInvoice, findInvoice, createRecurringSchedule, listRecurringSchedules, generateRecurringDraft, setRecurringPaused } = await import('../lib/invoice-store.ts');
  const { readInvoiceInput } = await import('../lib/invoice-input.ts');
  const a = fn => run(accountA, fn);
  const b = fn => run(accountB, fn);
  const source = (await a(() => createInvoice(readInvoiceInput({
    client_name: 'Klien Jadwal', issue_date: '2028-01-01', due_date: '2028-01-04', sender_country_code: 'ID', client_country_code: 'SG',
    items: [{ description: 'Iuran', quantity: 2, unit_price: 55 }], tax_rate: 0.1,
  }), null))).invoice;
  const input = { sourceId: source.id, frequency: 'monthly', firstDate: '2028-01-31' };
  assert.equal(await b(() => createRecurringSchedule(input)), null);
  await assert.rejects(a(() => createRecurringSchedule({ ...input, firstDate: source.issue_date })), /setelah/i);
  const results = await Promise.all([a(() => createRecurringSchedule(input)), a(() => createRecurringSchedule(input))]);
  assert.deepEqual(results.map(result => result.kind).sort(), ['created', 'replayed']);
  await assert.rejects(a(() => createRecurringSchedule({ ...input, frequency: 'weekly' })), /sudah/i);
  assert.deepEqual(await b(listRecurringSchedules), []);
  assert.deepEqual(await b(() => generateRecurringDraft(source.id, input.firstDate, input.firstDate)), { kind: 'missing' });
  assert.deepEqual(await a(() => generateRecurringDraft(source.id, input.firstDate, '2028-01-30')), { kind: 'not_ready' });
  await a(() => setRecurringPaused(source.id, true));
  assert.deepEqual(await a(() => generateRecurringDraft(source.id, input.firstDate, input.firstDate)), { kind: 'not_ready' });
  await a(() => setRecurringPaused(source.id, false));
  await a(() => updateInvoice(source.id, { client_name: 'Changed after snapshot' }));
  const attempt = () => a(() => generateRecurringDraft(source.id, input.firstDate, '2028-02-29'));
  const [draft, replay] = await Promise.all([attempt(), attempt()]);
  assert.deepEqual([draft.kind, replay.kind].sort(), ['created', 'replayed']);
  assert.equal(replay.invoiceId, draft.invoiceId);
  const generated = await a(() => findInvoice(draft.invoiceId));
  assert.equal(generated.status, 'draft');
  assert.equal(generated.price_approved_at, '');
  assert.equal(generated.revision_of, '');
  assert.equal(generated.paid_date, '');
  assert.deepEqual(generated.payments, []);
  assert.notEqual(generated.invoice_number, source.invoice_number);
  assert.equal(generated.client_name, 'Klien Jadwal');
  assert.equal(generated.client_country_code, 'SG');
  assert.equal(generated.total, 121);
  assert.equal(generated.issue_date, '2028-01-31');
  assert.equal(generated.due_date, '2028-02-03');
  assert.equal((await a(listRecurringSchedules))[0].next_date, '2028-02-29');
  await assert.rejects(a(() => createRecurringSchedule({ ...input, sourceId: generated.id, firstDate: '2028-02-03' })), /berulang/i);
  await a(() => updateInvoice(generated.id, { status: 'archived', reason: 'Tidak dipakai' }));
  assert.equal((await attempt()).invoiceId, generated.id);
  assert.equal((await a(listInvoices)).length, 2);
  assert.deepEqual(await a(() => generateRecurringDraft(source.id, '2028-03-31', '2028-03-31')), { kind: 'not_ready' });
  assert.equal((await a(() => generateRecurringDraft(source.id, '2028-02-29', '2028-03-31'))).kind, 'created');
  assert.equal((await a(listRecurringSchedules))[0].next_date, '2028-03-31');
}

test('SQLite recurring schedules survive reopening, are tenant-scoped, and retries never create a second draft for a period', async () => {
  process.env.INVOICE_MODE = 'beta';
  process.env.INVOICE_BETA_DB_DIR = scratch;
  delete process.env.VERCEL;
  const { inInvoiceWorkspace } = await import('../lib/beta-db.ts');
  const { sqliteRequest } = await import('../lib/invoice-query.ts');
  const { getDb } = await import('../lib/db.ts');
  const { DatabaseSync } = await import('node:sqlite');
  const run = (id, fn) => inInvoiceWorkspace(id, () => sqliteRequest(fn));
  try {
    await checkContract(run);
    const reopened = new DatabaseSync(join(scratch, `${accountA}.db`));
    try {
      assert.equal(reopened.prepare('SELECT count(*) AS count FROM invoice_recurring_runs').get().count, 2);
      assert.equal(reopened.prepare('SELECT next_date FROM invoice_recurring_schedules').get().next_date, '2028-03-31');
    } finally { reopened.close(); }
  } finally {
    for (const id of [accountA, accountB]) inInvoiceWorkspace(id, () => getDb().close());
  }
});

test('Postgres recurring migration enforces workspace isolation and rolls back failed generation', async () => {
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 1 });
  let running = false;
  try {
    await db.exec(await readFile(new URL('sql/invoice-postgres.sql', root), 'utf8'));
    await db.exec(await readFile(new URL('sql/invoice-recurring-postgres.sql', root), 'utf8'));
    await db.exec('CREATE ROLE invoice_runtime LOGIN IN ROLE invoice_app');
    await socket.start();
    running = true;
    process.env.INVOICE_MODE = 'public';
    process.env.INVOICE_DATABASE_URL = `postgres://invoice_runtime@${socket.getServerConn()}/postgres`;
    process.env.INVOICE_PG_POOL_MAX = '1';
    const { inPostgresWorkspace } = await import('../lib/postgres-workspace.ts');
    const run = async (id, fn) => (await inPostgresWorkspace(id, true, async () => Response.json(await fn()))).json();
    await checkContract(run);
    const { generateRecurringDraft, listInvoices, listRecurringSchedules } = await import('../lib/invoice-store.ts');
    const restored = await PGlite.create({ loadDataDir: await db.dumpDataDir() });
    try {
      for (const table of ['invoices', 'invoice_recurring_schedules', 'invoice_recurring_runs']) {
        const query = `SELECT * FROM invoice_data.${table} ORDER BY 1, 2, 3`;
        const original = (await db.query(query)).rows;
        assert.ok(original.length > 0);
        assert.deepEqual((await restored.query(query)).rows, original);
      }
    } finally {
      await restored.close();
    }
    const schedules = await run(accountA, listRecurringSchedules);
    const generate = () => run(accountA, () => generateRecurringDraft(schedules[0].source_id, '2028-03-31', '2028-03-31'));
    const count = (await run(accountA, listInvoices)).length;
    await db.exec("ALTER TABLE invoice_data.invoice_recurring_runs ADD CHECK (occurrence_date <> '2028-03-31')");
    await assert.rejects(generate(), { code: '23514' });
    assert.equal((await run(accountA, listInvoices)).length, count);
    assert.equal((await run(accountA, listRecurringSchedules))[0].next_date, '2028-03-31');
  } finally {
    if (running) await socket.stop();
    await db.close();
  }
});
