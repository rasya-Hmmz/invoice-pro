import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

let address;
let server;
let directory;
before(async () => {
  directory = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'receipt-test-'));
  const mode = process.env.RECEIPT_TEST_NEXT_MODE === 'dev' ? 'dev' : 'start';
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, '-H', '127.0.0.1', '-p', '0'], {
    env: { ...process.env, INVOICE_MODE: 'local', INVOICE_DB_PATH: path.join(directory, 'test.db') },
  });
  address = await new Promise((resolve, reject) => {
    let log = '';
    const timeout = setTimeout(() => reject(new Error(`Test server not ready: ${log}`)), 30000);
    server.once('error', error => { clearTimeout(timeout); reject(error); });
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Test server stopped (${code}): ${log}`)); });
    const collect = chunk => {
      log += chunk;
      const match = log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/);
      if (match && log.includes('Ready')) { clearTimeout(timeout); resolve(match[0]); }
    };
    server.stdout.on('data', collect);
    server.stderr.on('data', collect);
  });
});
after(async () => {
  if (server?.pid && server.exitCode === null && !server.signalCode) {
    const closed = new Promise(resolve => server.once('close', resolve));
    server.kill();
    await closed;
  }
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function request(method, suffix = '', body) {
  const response = await fetch(`${address}/api/invoices${suffix}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
  return { status: response.status, cache: response.headers.get('cache-control'), data };
}

test('receipt is a read-only, private projection of the settled invoice', async () => {
  const created = await request('POST', '', {
    client_name: 'Klien Tersimpan', sender_name: 'Studio Tersimpan',
    payment_info: 'Rekening 987654321', client_email: 'private@example.com',
    issue_date: '2026-06-01', due_date: '2026-06-09',
    items: [{ description: 'Desain', quantity: 1, unit_price: 100.01 }],
  });
  assert.equal(created.status, 201);
  const invoicePath = `/${created.data.id}`;
  const receiptPath = `${invoicePath}/receipt`;
  const unavailable = { error: 'Kuitansi belum tersedia untuk invoice ini.' };
  const draft = await request('GET', receiptPath);
  assert.equal(draft.status, 404);
  assert.deepEqual(draft.data, unavailable);
  assert.equal((await request('PATCH', invoicePath, { status: 'sent' })).status, 200);
  const first = await request('POST', `${invoicePath}/payments`, { amount: 40.02, paid_date: '2026-06-04', method: 'Transfer', reference: 'QA-123' });
  assert.equal(first.status, 201);
  assert.equal((await request('GET', receiptPath)).status, 404);
  const settled = await request('POST', `${invoicePath}/payments`, { amount: 59.99, paid_date: '2026-06-02' });
  assert.equal(settled.status, 201);
  const receipt = await request('GET', receiptPath);
  assert.equal(receipt.status, 200);
  assert.match(receipt.cache, /no-store/);
  assert.deepEqual(receipt.data, {
    invoiceNumber: created.data.invoice_number,
    clientName: 'Klien Tersimpan', senderName: 'Studio Tersimpan', senderLogo: '',
    paidDate: '2026-06-04', amountPaid: 100.01,
    payments: [
      { amount: 59.99, paid_date: '2026-06-02' },
      { amount: 40.02, paid_date: '2026-06-04', method: 'Transfer', reference: 'QA-123' },
    ],
  });
  assert.deepEqual((await request('GET', invoicePath)).data, settled.data);
  assert.equal((await request('POST', receiptPath, {})).status, 405);
  const page = await fetch(`${address}/invoices${receiptPath}`);
  assert.equal(page.status, 200);
  assert.doesNotMatch(await page.text(), /987654321|private@example\.com/);
  const paymentId = first.data.payments[0].id;
  assert.equal((await request('PATCH', `${invoicePath}/payments/${paymentId}`, { reason: 'Transaksi salah' })).status, 200);
  assert.equal((await request('GET', receiptPath)).status, 404);
});
