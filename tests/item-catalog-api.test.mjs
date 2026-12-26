import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';

const api = '/api/catalog/items';

test('API katalog menjaga harga tepat dan perubahan katalog tidak mengubah invoice tersimpan', async () => {
  const directory = await mkdtemp(path.join(process.env.TMPDIR || tmpdir(), 'catalog-api-test-'));
  const mode = process.env.CATALOG_TEST_NEXT_MODE === 'dev' ? 'dev' : 'start';
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, '-H', '127.0.0.1', '-p', '0'], {
    env: { ...process.env, VERCEL: '', INVOICE_MODE: 'local', INVOICE_DATABASE_URL: '', INVOICE_DB_PATH: path.join(directory, 'test.db') },
  });
  const closed = once(server, 'close').catch(() => {});
  let log = '';
  try {
    const root = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Test server not ready: ${log}`)), 30000);
      const fail = error => { clearTimeout(timer); reject(error); };
      server.once('error', fail);
      server.once('exit', code => fail(new Error(`Test server stopped (${code}): ${log}`)));
      const collect = chunk => {
        log += chunk;
        const url = log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/);
        if (url && log.includes('Ready')) { clearTimeout(timer); resolve(url[0]); }
      };
      server.stdout.on('data', collect);
      server.stderr.on('data', collect);
    });
    async function request(method, url, body, status) {
      const response = await fetch(root + url, {
        method, headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.equal(response.status, status, `${method} ${url}\n${log}`);
      if (url.startsWith(api)) assert.match(response.headers.get('cache-control') ?? '', /private, no-store/);
      return response.json();
    }

    assert.deepEqual(await request('GET', api, undefined, 200), []);
    await request('POST', api, { name: 'Desain', price: '12.345' }, 400);
    const created = await request('POST', api, { name: ' Desain ', price: '12345,67' }, 201);
    const itemPath = `${api}/${created.id}`;
    assert.deepEqual(created, { id: created.id, name: 'Desain', price_minor: 1234567 });
    assert.deepEqual(await request('GET', api, undefined, 200), [created]);
    assert.deepEqual(await request('GET', itemPath, undefined, 200), created);
    const invoice = await request('POST', '/api/invoices', {
      client_name: 'Klien uji', issue_date: '2026-01-01', due_date: '2026-01-10',
      items: [{ description: created.name, quantity: 2, unit_price: 12500 }],
    }, 201);
    assert.equal(invoice.items[0].description, created.name);
    assert.equal(invoice.items[0].unit_price, 12500);
    assert.deepEqual(await request('PUT', itemPath, { name: 'Desain baru', price: '0' }, 200), { id: created.id, name: 'Desain baru', price_minor: 0 });
    assert.deepEqual(await request('DELETE', itemPath, undefined, 200), { deleted: true });
    await request('GET', itemPath, undefined, 404);
    await request('GET', `${api}/bad-id`, undefined, 400);
    assert.deepEqual((await request('GET', `/api/invoices/${invoice.id}`, undefined, 200)).items, invoice.items);
    const catalogPage = await fetch(root + '/katalog');
    assert.equal(catalogPage.status, 200);
    assert.match(await catalogPage.text(), /<h1\b[^>]*>Katalog item<\/h1>/);
  } finally {
    if (server.pid && server.exitCode === null) {
      if (mode === 'dev' && process.platform === 'win32') {
        try { execFileSync('taskkill.exe', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { server.kill(); }
      } else server.kill();
    }
    await closed;
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
