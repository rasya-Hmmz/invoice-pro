import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

process.env.INVOICE_MODE = 'local';
process.env.INVOICE_DB_PATH = ':memory:';
registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.endsWith('.ts') && /^\.\/[-a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context);
} });
const { readInvoiceInput, InvoiceInputError } = await import('../lib/invoice-input.ts');
const { createInvoice, findInvoice, updateInvoice, reviseInvoice } = await import('../lib/invoice-store.ts');
const { invoiceEditVersion } = await import('../lib/invoice-edit-version.ts');
const { getDb } = await import('../lib/db.ts');
const { readBackup, restoreBackup, exportBackup } = await import('../lib/invoice-backup.ts');
const payload = { client_name: 'Klien', issue_date: '2026-01-01', due_date: '2026-01-02', items: [{description:'Jasa', quantity:1, unit_price:10}] };
const countries = { sender_country_code: 'ID', client_country_code: 'SG' };

test('kode negara hanya menerima alpha-2 resmi, tanpa menebak negara', () => {
  for (const key of Object.keys(countries)) {
    assert.equal(readInvoiceInput(payload)[key], '');
    assert.equal(readInvoiceInput({...payload,...countries})[key], countries[key]);
    for (const value of ['ZZ', 'XK', 'UK', 'USA', 'id', ' ID ', '1A', null, 42]) {
      assert.throws(() => readInvoiceInput({...payload, [key]:value}), InvoiceInputError);
    }
  }
});

test('kode negara tersimpan, ikut revisi dan cadangan tanpa mengubah invoice asal', async () => {
  const { invoice } = await createInvoice(readInvoiceInput({...payload,...countries}), 'test-country');
  assert.equal((await createInvoice(readInvoiceInput({...payload,...countries,client_country_code:'JP'}), 'test-country')).kind,'conflict');
  const changed = await updateInvoice(invoice.id, { client_country_code:'JP' });
  assert.notEqual(invoiceEditVersion(changed), invoiceEditVersion(invoice));
  assert.equal(changed.sender_country_code, 'ID');
  await updateInvoice(invoice.id, {status:'sent'});
  const revision = await reviseInvoice(invoice.id);
  assert.equal(revision.client_country_code, 'JP');
  assert.equal(revision.sender_country_code, 'ID');
  const archive = await exportBackup();
  const row = archive.invoices.find(i => i.id === revision.id);
  const decode = item => readBackup(new Request('http://localhost', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...archive,invoices:[item]})}));
  await assert.rejects(decode({...row,sender_country_code:'ZZ'}), InvoiceInputError);
  const data = await decode({...row,invoice_number:'INV-RESTORE',revision_of:''});
  await restoreBackup(data);
  const restored = await findInvoice(getDb().prepare("SELECT id FROM invoices WHERE invoice_number='INV-RESTORE'").get().id);
  assert.equal(restored.sender_country_code,'ID');
  assert.equal(restored.client_country_code,'JP');
});

test('migrasi Postgres mempertahankan kode kosong pada invoice lama', async () => {
  const db = new PGlite();
  try {
    const sql = file => readFile(new URL(`../sql/${file}.sql`, import.meta.url),'utf8');
    await db.exec((await sql('invoice-postgres')).replace(/^.*country_code.*$/gm,''));
    await db.exec("INSERT INTO invoice_data.invoices(owner_id,invoice_number,client_name,issue_date,due_date) VALUES ('00000000-0000-4000-8000-000000000001','INV-1','Klien','2026-01-01','2026-01-02')");
    const migration = await sql('invoice-country-postgres');
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual((await db.query('SELECT sender_country_code, client_country_code FROM invoice_data.invoices')).rows,[{sender_country_code:'',client_country_code:''}]);
  } finally { await db.close(); }
});
