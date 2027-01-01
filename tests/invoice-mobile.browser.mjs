// Run with node --test tests/invoice-mobile.browser.mjs (Chromium and Python with PyMuPDF required).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { withAuthFixture } from './auth-fixture.mjs';
import { runBeta } from './run-beta.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const browserPath = process.env.CHROMIUM_PATH || (windows
  ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
  : ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync));
let scratch, data, server, browser, socket, origin;
let log = '';
let serial = 0;
const calls = new Map();

async function until(get, description, timeout = 15000) {
  let value;
  const end = Date.now() + timeout;
  do {
    value = await get();
    if (value) return value;
    await wait(80);
  } while (Date.now() < end);
  assert.fail(`Timed out waiting for ${description}`);
}

before(async () => {
  assert.ok(browserPath, 'Set CHROMIUM_PATH to an installed Edge, Chrome, or Chromium executable');
  // Keep the source copy on the same drive as the shared dependencies (Webpack/Turbopack on Windows).
  scratch = await mkdtemp(path.join(root, '.qa-invoice-mobile-'));
  const dataRoot = process.env.INVOICE_TEST_SCRATCH || (windows && existsSync(path.join(process.env.LOCALAPPDATA, 'hermes/cache/scratch'))
    ? path.join(process.env.LOCALAPPDATA, 'hermes/cache/scratch') : tmpdir());
  data = await mkdtemp(path.join(dataRoot, 'invoice-mobile-data-'));
  await Promise.all([
    ...['app', 'components', 'lib', 'public', 'sql', 'types', 'next.config.ts', 'tsconfig.json', 'package.json', 'package-lock.json', 'proxy.ts'].map(name => cp(path.join(root, name), path.join(scratch, name), { recursive: true })),
    symlink(path.join(root, 'node_modules'), path.join(scratch, 'node_modules'), windows ? 'junction' : 'dir'),
  ]);
  const env = { ...process.env, INVOICE_MODE: 'local', INVOICE_DB_PATH: path.join(data, 'synthetic.sqlite'), NEXT_TELEMETRY_DISABLED: '1' };
  server = spawn(process.execPath, [path.join(root, 'node_modules/next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', '0'], { cwd: scratch, env });

  server.stdout.on('data', chunk => { log += chunk; });
  server.stderr.on('data', chunk => { log += chunk; });
  try { origin = await until(() => log.includes('Ready') && log.match(/http:\/\/127\.0\.0\.1:[1-9]\d*/)?.[0], 'isolated Next dev server', 40000); }
  catch (error) { throw new Error(`${error.message}\n${log}`); }

  const profile = path.join(data, 'chromium');
  browser = spawn(browserPath, ['--headless=new', '--no-first-run', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const port = await until(async () => (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0], 'Chromium DevTools port');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const { id, result, error } = JSON.parse(event.data);
    const pair = calls.get(id);
    if (pair) { calls.delete(id); if (error) pair.reject(new Error(error.message)); else pair.resolve(result); }
  };
  await cdp('Page.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.qaErrors = []; const report = console.error; console.error = (...args) => { qaErrors.push(args.map(String).join(' ')); report(...args); }; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));` });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
});

after(async () => {
  socket?.close();
  async function stop(child) {
    if (!child?.pid || child.exitCode !== null) return;
    if (windows) {
      const kill = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      await new Promise(resolve => { kill.once('error', resolve); kill.once('exit', resolve); });
    } else child.kill();
  }
  await Promise.all([stop(browser), stop(server)]);
  await Promise.all([scratch, data].filter(Boolean).map(directory => rm(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 })));
});

function cdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    calls.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}
const query = selector => `document.querySelector(${JSON.stringify(selector)})`;
async function open(route, selector) {
  await cdp('Page.navigate', { url: `${origin}${route}` });
  try { await until(() => evaluate(`location.pathname === ${JSON.stringify(route)} && Boolean(${query(selector)})`), selector, 25000); }
  catch (error) { throw new Error(`${error.message}\n${await evaluate('document.body?.innerText.slice(0, 1500)')}\n${log.slice(-4000)}`); }
}
async function tap(selector) {
  const point = await evaluate(`(() => { const el = ${query(selector)}; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; })()`);
  if (!await evaluate('navigator.maxTouchPoints')) {
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    return;
  }
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function printedPages() {
  const pdf = await cdp('Page.printToPDF', { preferCSSPageSize: true });
  const result = spawnSync('python', ['-c', `
import json, sys, pymupdf
with pymupdf.open(stream=sys.stdin.buffer.read(), filetype='pdf') as document:
    pages = []
    for page in document:
        for word in page.get_text('words'):
            if not page.rect.contains(pymupdf.Rect(word[:4])):
                raise ValueError(f'Page {page.number + 1}: text outside page: {word}')
        pages.append(' '.join(page.get_text().split()))
    print(json.dumps(pages))
`], { input: Buffer.from(pdf.data, 'base64'), encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

async function followDemo(destination) {
  const action = `a[href="${destination}"]`;
  await open('/demo', 'button.invoice-button.primary');
  assert.equal(await evaluate(`Boolean(${query(action)})`), false);
  await until(async () => {
    if (await evaluate(`${query('button.invoice-button.primary')}?.innerText.startsWith('Lunasi')`)) return true;
    await tap('button.invoice-button.primary');
    return false;
  }, 'DP tercatat');
  assert.match(await evaluate('document.querySelector("[role=status]").innerText'), /Sisa tagihan/);
  await until(() => evaluate(`${query(action)}?.innerText === 'Buat invoice pertama'`), 'tujuan setelah DP');
  await tap(action);
}

test('Demo preserves first input before hydration', async () => {
  const description = 'input[name=description]';
  await cdp('Fetch.enable', { patterns: [{ urlPattern: `${origin}/_next/*`, resourceType: 'Script' }] });
  try {
    await open('/demo', description);
    await evaluate(`${query(description)}.select()`);
    await cdp('Input.insertText', { text: 'Cetak stiker QA' });
    assert.equal(await evaluate(`${query(description)}.value`), 'Cetak stiker QA');
    assert.match(await evaluate(`${query('.invoice-paper')}.innerText`), /Cetak stiker QA/);
    for (const [name, text] of Object.entries({ client: 'Toko QA', quantity: '3', price: '40000' })) {
      await evaluate(`document.querySelector('input[name=${name}]').select()`);
      await cdp('Input.insertText', { text });
    }
    assert.match(await evaluate(`${query('.invoice-paper')}.innerText`), /Toko QA[\s\S]*Cetak stiker QA[\s\S]*120\.000/);
    await cdp('Input.insertText', { text: 'x' });
    assert.equal(await evaluate(`document.querySelector('input[name=price]').value`), '40000');
  } finally {
    await cdp('Fetch.disable');
  }
  await until(() => evaluate(`${query('.invoice-paper')}.innerText.includes('Cetak stiker QA')`), 'first edit in invoice preview');
  assert.equal(await evaluate(`${query(description)}.value`), 'Cetak stiker QA');
  await until(() => evaluate(`qaErrors.length || document.querySelector('button.primary').innerText.includes('60.000')`), 'DP setelah hidrasi');
  assert.deepEqual(await evaluate('qaErrors'), []);
});

test('Demo barang dan jasa: rincian, DP dan PDF tanpa daftar', async () => {
  await open('/demo', '.demo-layout input[name=description]');
  await until(() => evaluate(`Object.keys(document.querySelector('input[name=description]')).some(key => key.startsWith('__reactProps'))`), 'form demo aktif');
  for (const [name, text] of Object.entries({ description: 'Kaos', quantity: '3', price: '40000' })) {
    await evaluate(`document.querySelector('input[name=${name}]').select()`);
    await cdp('Input.insertText', { text });
  }
  await until(() => evaluate(`document.querySelector('button.primary').innerText.includes('60.000')`), 'DP setengah total');
  await tap('button.primary');
  await until(() => evaluate(`document.querySelector('button.primary').innerText.startsWith('Lunasi')`), 'DP tercatat');
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  try {
    const pages = await printedPages();
    assert.equal(pages.length, 1, JSON.stringify(pages));
    assert.match(pages[0], /Kaos 3 .*40\.000.*120\.000.*Sudah dibayar Rp 60\.000 Sisa tagihan Rp 60\.000/);
    assert.doesNotMatch(pages[0], /Mulai transaksi baru|Cetak \/ Simpan PDF/);
  } finally {
    await cdp('Emulation.setEmulatedMedia', { media: 'screen' });
  }
  await evaluate(`document.querySelector('input[name=description]').select()`);
  await cdp('Input.insertText', { text: 'Jasa servis' });
  await until(() => evaluate(`document.querySelector('button.primary').innerText.startsWith('Catat DP')`), 'DP diulang');
  assert.match(await evaluate(`document.querySelector('.invoice-paper').innerText`), /Jasa servis/);
});

test('Demo mempertahankan DP saat nama berubah dan menghapusnya untuk transaksi baru', async () => {
  await open('/demo', 'button.invoice-button.primary');
  await until(async () => {
    if (await evaluate(`document.querySelector('button.primary')?.innerText.startsWith('Lunasi')`)) return true;
    await tap('button.invoice-button.primary');
    return false;
  }, 'DP tercatat');
  await tap('.invoice-fields input');
  await evaluate(`document.querySelector('.invoice-fields input').select()`);
  await cdp('Input.insertText', { text: 'Pelanggan QA' });
  await until(() => evaluate(`document.body.innerText.includes('Pelanggan QA')`), 'nama berubah');
  assert.match(await evaluate('document.querySelector("[role=status]").innerText'), /150\.000/);
  assert.match(await evaluate('document.body.innerText'), /SIMULASI/);
  await tap('.welcome-actions button.primary + button');
  await until(() => evaluate(`document.querySelector('[role=status]').innerText.includes('300.000')`), 'DP dihapus');
  assert.equal(await evaluate(`document.querySelector('.invoice-fields input').value`), 'Toko Contoh');
});

test('demo beta mengarah ke halaman masuk setelah DP', async () => {
  await withAuthFixture('beta', env => runBeta(env, async address => {
    const local = origin;
    origin = address;
    try {
      await followDemo('/masuk');
      await until(() => evaluate(`location.pathname === '/masuk' && Boolean(document.querySelector('input[name=password]'))`), 'halaman masuk');
    } finally {
      origin = local;
    }
  }));
});

test('demo publik, daftar, konfirmasi, masuk, simpan invoice dan cetak PDF', async () => {
  await withAuthFixture('public', env => runBeta(env, async address => {
    const local = origin;
    origin = address;
    const enter = async (selector, text) => {
      await tap(selector);
      await cdp('Input.insertText', { text });
    };
    const ready = selector => until(() => evaluate(`Boolean(${query(selector)} && Object.keys(${query(selector)}).some(k => k.startsWith('__reactProps$')))`), selector);
    const credentials = async () => {
      await ready('input[name=password]');
      await enter('input[name=email]', 'new@example.test');
      await enter('input[name=password]', 'fixture-only-123');
      await tap('form.auth-form button.primary');
    };
    try {
      const demoLink = 'a[href="/demo"]';
      await open('/', demoLink);
      await ready(demoLink);
      const menu = 'details:has(summary.invoice-button)';
      await until(() => evaluate(`Boolean(${query(menu)}?.getClientRects().length)`), 'menu publik');
      await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      const openMenu = () => evaluate(`(() => {
        const menu = ${query(menu)};
        menu.open = false;
        const panel = menu.querySelector('div');
        panel.getBoundingClientRect();
        menu.open = true;
        menu.querySelector('summary').focus();
        return panel.getAnimations().length;
      })()`);
      assert.equal(await openMenu(), 1);
      await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      assert.equal(await openMenu(), 0);
      await evaluate(`(${query(menu)}.querySelector('a').focus(), true)`);
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(() => evaluate(`!${query(menu)}.open && document.activeElement === ${query(menu)}.querySelector('summary')`), 'fokus kembali ke menu publik');
      await evaluate('window.homeDocument = true');
      await tap(demoLink);
      await until(() => evaluate('location.pathname === "/demo" && Boolean(document.querySelector(".demo-layout"))'), 'demo');
      assert.equal(await evaluate('window.homeDocument'), true);
      await ready('input[name=description]');
      await followDemo('/daftar');
      await credentials();
      await ready('a[href="/konfirmasi"]');
      await tap('a[href="/konfirmasi"]');
      await ready('input[name=token]');
      await enter('input[name=token]', '123456');
      await tap('form.auth-form button.primary');
      await until(() => evaluate(`location.pathname === '/masuk'`), 'konfirmasi');
      await credentials();
      await until(() => evaluate(`location.pathname === '/ruang-kerja'`), 'ruang kerja');
      await ready('a[href="/invoices/new"]');
      await tap('a[href="/invoices/new"]');
      await ready('input[name=client_name]');
      await enter('input[name=client_name]', 'Studio Contoh');
      await enter('.item-description input', 'Desain logo');
      await enter('input[name$=".unit_price"]', '125000');
      await tap('.mobile-editor-bar button[type=submit]');
      await until(() => evaluate(`location.pathname !== '/invoices/new' && document.querySelector('.invoice-paper')?.innerText.includes('Studio Contoh')`), 'invoice tersimpan');
      await cdp('Emulation.setEmulatedMedia', { media: 'print' });
      const paper = await evaluate('document.querySelector(".invoice-paper").innerText');
      assert.match(paper, /Studio Contoh/);
      assert.match(paper, /Desain logo/);
      assert.match(paper, /125[.,]000/);
      const pages = await printedPages();
      assert.equal(pages.length, 1);
      assert.match(pages[0], /Studio Contoh/);
      assert.match(pages[0], /Desain logo 1 Rp 125\.000 Rp 125\.000/);
      assert.match(pages[0], /Total tagihan \(IDR\) Rp 125\.000/);
    } catch (error) {
      throw new Error(`${error.message}: ${await evaluate('location.pathname + " " + document.body.innerText.slice(0,500)')}`);
    } finally {
      await cdp('Emulation.setEmulatedMedia', { media: 'screen' });
      origin = local;
    }
  }));
});

test('demo mengarahkan pengguna ke pratinjau invoice pertama setelah DP', async () => {
  await followDemo('/invoices/new');
  await until(() => evaluate(`location.pathname === '/invoices/new' && Boolean(document.querySelector('.editor-controls:not(:disabled)'))`), 'editor');
  await until(async () => {
    if (await evaluate(`document.activeElement?.id === 'preview-heading'`)) return true;
    await tap('.editor-switch button[aria-controls="invoice-preview"]');
    return false;
  }, 'pratinjau');
  const pdf = await cdp('Page.printToPDF', { preferCSSPageSize: true });
  assert.equal(Buffer.from(pdf.data, 'base64').subarray(0, 5).toString(), '%PDF-');
});

async function printInvoice(route) {
  if (route) await open(route, '.paper-totals');
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  try {
    return await printedPages();
  } finally {
    await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  }
}

test('menu dan tombol merespons sentuhan tanpa gerakan saat reduce', async () => {
  await open('/invoices/new', '.editor-controls:not(:disabled)');
  await tap('.workspace-menu-toggle');
  const motion = () => evaluate(`['.invoice-nav', '.workspace-menu-toggle'].map(selector => {
    const style = getComputedStyle(document.querySelector(selector));
    return [style.animationName, style.transitionProperty];
  })`);
  await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  try {
    const [menu, button] = await motion();
    assert.notEqual(menu[0], 'none');
    assert.match(button[1], /scale/);
  } finally {
    await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  }
  assert.equal((await motion())[0][0], 'none');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".workspace-menu-toggle")).transitionDuration'), '0s');
});

test('menu pelanggan membuka kontak tersimpan dan riwayat dengan sisa pembayaran', async () => {
  await open('/pelanggan', 'main a[href="/invoices/new"]');
  assert.match(await evaluate('document.querySelector("main").innerText'), /Belum ada kontak pelanggan/);
  const create = (email, country = 'ID') => request('POST', '', {
    client_name: 'Studio Pelanggan', client_email: email, client_address: 'Jalan QA', client_country_code: country,
    issue_date: '2025-06-01', due_date: '2025-06-30', items: [{ description: 'Desain', quantity: 1, unit_price: 100 }],
  }, 201);
  const sent = await create('one@example.test');
  await request('PATCH', `/${sent.id}`, { status: 'sent' });
  await request('POST', `/${sent.id}/payments`, { amount: 25, paid_date: '2025-06-04' }, 201);
  const draft = await create('one@example.test');
  const other = await create('one@example.test', 'SG');
  await open('/ruang-kerja', '.invoice-row');
  await tap('.workspace-menu-toggle');
  assert.equal(await evaluate(`Boolean(${query('.invoice-nav[data-open=true] a[href="/pelanggan"]')})`), true, 'Menu Daftar pelanggan');
  await tap('.invoice-nav a[href="/pelanggan"]');
  try {
    await until(() => evaluate('location.pathname === "/pelanggan" && document.querySelectorAll("main > ul > li > details").length === 2'), 'dua kontak terpisah', 25000);
  } catch (error) {
    throw new Error(`${error.message}\n${await evaluate('location.pathname + "\\n" + document.body.innerText.slice(0, 1200)')}\n${log.slice(-2500)}`);
  }
  const group = 'main > ul > li > details:has(a[href="/invoices/' + sent.id + '"])';
  await tap(`${group} summary`);
  const text = await evaluate(`${query(group)}.innerText`);
  for (const expected of ['Studio Pelanggan', 'one@example.test', 'Jalan QA', draft.invoice_number, sent.invoice_number]) assert.ok(text.includes(expected), `${expected}\n${text}`);
  assert.match(text, /Sisa tagihan: Rp\s*75\b/);
  assert.ok(!text.includes(other.invoice_number));
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
  await tap(`${group} a[href="/invoices/${sent.id}"]`);
  await until(() => evaluate(`location.pathname === '/invoices/${sent.id}' && Boolean(document.querySelector('.invoice-paper'))`), 'invoice pelanggan terbuka');
});

test('tinjauan akhir draf sebelum menandai terkirim, tanpa mengubah status saat kembali mengedit', async () => {
  const { id, invoice_number } = await request('POST', '', {
    client_name: 'Klien tinjauan', issue_date: '2026-01-01', due_date: '2026-01-02', tax_rate: 0.1,
    payment_info: 'Bank QA 123', items: [{ description: 'Desain', quantity: 2, unit_price: 1000 }, { description: 'Cetak', quantity: 1, unit_price: 500 }],
  }, 201);
  await open(`/invoices/${id}`, '.lifecycle-send');
  await tap('.lifecycle-send');
  await until(() => evaluate('Boolean(document.querySelector("dialog[open]"))'), 'dialog terkirim');
  const text = await evaluate('document.querySelector("dialog[open]").innerText');
  for (const value of [invoice_number, 'Klien tinjauan', '2 Januari 2026', 'Desain', 'Cetak', '1.000', '2.000', '500', '10%', '250', '2.750', 'Bank QA 123']) assert.ok(text.includes(value), value);
  assert.equal(await evaluate('document.activeElement.id'), 'lifecycle-title');
  assert.equal(await evaluate('document.querySelector("dialog[open]").scrollWidth <= document.querySelector("dialog[open]").clientWidth'), true);
  await tap('dialog[open] a');
  await until(() => evaluate(`location.pathname === '/invoices/${id}/edit' && Boolean(document.querySelector('.editor-controls'))`), 'edit draf');
  assert.equal((await request('GET', `/${id}`)).status, 'draft');
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('tinjauan persetujuan harga dan draf terkunci dengan respons API simulasi', async () => {
  const { id } = await request('POST', '', {
    client_name: 'Klien QA', issue_date: '2026-01-01', due_date: '2026-01-02',
    items: [{ description: 'Jasa', quantity: 1, unit_price: 500 }],
  }, 201);
  const hook = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);
      if (!response.url.endsWith('/api/invoices/${id}') || !response.ok) return response;
      const record = await response.json();
      if (sessionStorage.locked) record.price_approved_at = '2026-01-01T00:00:00Z';
      const headers = new Headers(response.headers);
      headers.set('Invoice-Can-Approve', '1');
      return Response.json(record, { headers });
    };` });
  try {
    const route = `/invoices/${id}`;
    await open(route, '.lifecycle-send:not(:disabled)');
    assert.match(await evaluate(`${query('.detail-notice')}.innerText`), /DP.*Setujui harga.*Tandai terkirim.*Catat pembayaran/);
    await tap('.lifecycle-send');
    await until(() => evaluate('document.querySelector("dialog[open] #lifecycle-title")?.innerText.includes("Setujui harga")'), 'persetujuan');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'), /Jasa[\s\S]*Total: Rp\s*500[\s\S]*Belum diisi/);
    assert.equal(await evaluate('document.querySelector("dialog[open] a").innerText'), 'Edit draf');
    await evaluate('sessionStorage.locked = "1"');
    await open(route, '.lifecycle-send');
    const lockedNotice = await evaluate(`${query('.detail-notice')}.innerText`);
    assert.match(lockedNotice, /Harga disetujui.*Tandai terkirim.*Catat pembayaran/);
    assert.doesNotMatch(lockedNotice, /Setujui harga/);
    await tap('.lifecycle-send');
    await until(() => evaluate('document.querySelector("dialog[open] #lifecycle-title")?.innerText.includes("Tandai terkirim")'), 'tinjauan terkunci');
    assert.equal(await evaluate('document.querySelector("dialog[open] a") === null'), true);
    assert.equal((await request('GET', `/${id}`)).status, 'draft');
  } finally {
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: hook.identifier });
  }
});

test('kode negara di editor, draf, pratinjau, duplikat dan PDF', async () => {
  const { id } = await request('POST', '', {client_name:'Klien',issue_date:'2026-01-01',due_date:'2026-01-02',items:[{description:'Jasa',quantity:1,unit_price:50}]},201);
  const route = `/invoices/${id}/edit`;
  const sender = '[name=sender_country_code]', client = '[name=client_country_code]';
  const submit = '.mobile-editor-bar button[type=submit]';
  const enter = async (selector,text) => {
    await tap(selector);
    await cdp('Input.insertText',{text});
  };
  await open(route,'.editor-controls:not(:disabled)');
  await tap('.invoice-extra summary');
  await until(() => evaluate(`${query(sender)}?.offsetWidth`),'kolom negara');
  await enter(sender,'ID');
  await enter(client,'ZZ');
  await tap('.editor-switch button[aria-controls="invoice-preview"]');
  await tap(submit);
  await until(() => evaluate(`${query(client)}.getAttribute('aria-invalid') === 'true'`),'validasi ISO');
  assert.equal(await evaluate(`document.activeElement === ${query(client)} && ${query(client)}.offsetWidth > 0`), true);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8});
  await cdp('Input.insertText',{text:'SG'});
  await until(() => evaluate(`JSON.parse(localStorage.getItem('invoice-pro:draft:v1:edit:${id}'))?.form.client_country_code === 'SG'`),'autosave');
  await open(route,'.editor-controls:not(:disabled)');
  const check = async () => {
    assert.equal(await evaluate(`${query(sender)}.value`),'ID');
    assert.equal(await evaluate(`${query(client)}.value`),'SG');
    assert.match(await evaluate('document.querySelector(".invoice-paper").textContent'),/Negara: ID.*Negara: SG/);
  };
  await check();
  await tap(submit);
  await until(() => evaluate(`location.pathname === '/invoices/${id}' && Boolean(document.querySelector('.invoice-paper'))`),'simpan');
  await open(`/invoices/${id}/duplicate`,'.editor-controls:not(:disabled)');
  await check();
  await open(`/invoices/${id}`,'.paper-totals');
  await cdp('Emulation.setEmulatedMedia',{media:'print'});
  try {
    assert.match(await evaluate('document.querySelector(".invoice-paper").innerText'),/Negara: ID[\s\S]*Negara: SG/);
    const pdf = await cdp('Page.printToPDF',{preferCSSPageSize:true});
    const file = path.join(data, 'country.pdf');
    await writeFile(file, Buffer.from(pdf.data,'base64'));
    const text = spawnSync('pdftotext',[file,'-'],{encoding:'utf8'});
    if (text.error?.code === 'ENOENT') return;
    assert.equal(text.status,0,text.stderr);
    assert.match(text.stdout,/Negara: ID/);
    assert.match(text.stdout,/Negara: SG/);
  } finally {
    await cdp('Emulation.setEmulatedMedia',{media:'screen',features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  }
});

test('invoice cetak menunjukkan mata uang, pajak dan sisa sebelum pembayaran pertama', async () => {
  const id = await sentInvoice();
  await open(`/invoices/${id}`, '.paper-totals');
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  try {
    const text = await evaluate('document.querySelector(".invoice-paper").innerText');
    assert.match(text, /IDR/);
    assert.match(text, /Pajak \(0%\)/);
    assert.match(text, /Sudah dibayar\s+Rp\s*0/);
    assert.match(text, /Sisa tagihan\s+Rp\s*100,01/);
    const { data } = await cdp('Page.printToPDF', { preferCSSPageSize: true });
    assert.match(Buffer.from(data, 'base64').toString('latin1', 0, 8), /^%PDF/);
  } finally {
    await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  }
});

// This is an actual touch tap; a DOM click would not catch an off-screen target or focus regression.
test('adding an item on mobile focuses its new description', async () => {
  await open('/invoices/new', '.editor-controls:not(:disabled)');
  assert.equal(await evaluate('Boolean(document.querySelector("a[href$=\\\"/katalog\\\"],select[aria-label*=katalog]"))'), false);
  await tap('.editor-add-item');
  await until(() => evaluate('document.querySelectorAll(".item-description input").length === 2'), 'new line item');
  assert.equal(await evaluate('document.activeElement?.name'), 'item.1.description');
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('reopening the mobile preview does not overwrite the form return position', async () => {
  await open('/invoices/new', '.editor-controls:not(:disabled)');
  assert.equal(await evaluate('document.querySelector("#invoice-preview").offsetWidth'), 0);
  assert.equal(await evaluate('document.querySelector(".mobile-editor-bar button[type=submit]").innerText'), 'Simpan draf');
  const originY = await evaluate(`(() => { window.scrollTo(0, 350); return window.scrollY; })()`);
  const previewButton = '.editor-switch button[aria-controls="invoice-preview"]';
  await tap(previewButton);
  await until(() => evaluate(`document.activeElement?.id === 'preview-heading'`), 'jump to preview');
  assert.equal(await evaluate('document.querySelector("#invoice-editor-form").offsetWidth'), 0);
  await tap(previewButton);
  await tap('.mobile-preview-back');
  assert.equal(await evaluate('window.scrollY'), originY);
});

async function request(method, suffix, body, expected = 200) {
  const response = await fetch(`${origin}/api/invoices${suffix}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, expected, text.slice(0, 600));
  return JSON.parse(text);
}
async function sentInvoice(dueDate = '2025-06-07') {
  const { id } = await request('POST', '', {
    client_name: 'Klien QA', sender_name: 'Studio QA', issue_date: '2025-06-01', due_date: dueDate,
    items: [{ description: 'Desain uji', quantity: 1, unit_price: 100.01 }],
  }, 201);
  await request('PATCH', `/${id}`, { status: 'sent' });
  return id;
}

test('an outdated editor keeps its unsaved entry without refreshing it into the new version', async () => {
  const { id } = await request('POST', '', {
    client_name: 'Klien asal', issue_date: '2025-06-01', due_date: '2025-06-07',
    items: [{ description: 'Desain uji', quantity: 1, unit_price: 100.01 }],
  }, 201);
  const route = `/invoices/${id}/edit`;
  const input = 'input[name=client_name]';
  await open(route, '.editor-controls:not(:disabled)');
  await tap(input);
  await cdp('Input.insertText', { text: ' versi tab lama' });
  await until(() => evaluate(`JSON.parse(localStorage.getItem('invoice-pro:draft:v1:edit:${id}'))?.form.client_name.includes('versi tab lama')`), 'browser draft');
  await request('PATCH', `/${id}`, { client_name: 'Klien terbaru' });
  await evaluate('document.querySelector("#invoice-editor-form").requestSubmit()');
  await until(() => evaluate(`document.querySelector('.invoice-error')?.textContent.includes('Invoice sudah berubah')`), 'edit conflict');
  assert.match(await evaluate(`${query(input)}.value`), /versi tab lama/);
  assert.equal((await request('GET', `/${id}`)).client_name, 'Klien terbaru');
  await open(route, '.editor-controls:not(:disabled)');
  await until(() => evaluate(`document.querySelector('.draft-notice')?.textContent.includes('Draf browser lama tidak dimuat')`), 'stale draft notice');
  assert.equal(await evaluate(`${query(input)}.value`), 'Klien terbaru');
});

test('workspace adapts to phone, tablet and desktop widths', async () => {
  const id = await sentInvoice();
  try {
    for (const [route, selector] of [['/ruang-kerja', '.invoice-row'], ['/invoices/new', '.editor-controls'], [`/invoices/${id}`, '.paper-totals'], ['/pelanggan', 'main h1'], ['/profil-bisnis', 'main form'], ['/katalog', 'main form'], ['/invoices/berulang', '#recurring-create']]) {
      await open(route, selector);
      for (const width of [320, 768, 1024, 1366]) {
        await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 1000 });
        assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true, `${route} at ${width}px`);
      }
    }
  } finally {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  }
});

test('Perlu ditagih shows oldest first with total and balance', async () => {
  const oldest = await sentInvoice('2025-06-02');
  const next = await sentInvoice();
  await request('POST', `/${next}/payments`, { amount: 50, paid_date: '2025-06-04' }, 201);
  await open('/ruang-kerja', '.invoice-row');
  await tap('[data-collection="due_now"]');
  await until(() => evaluate('document.querySelector(".list-filters select").value === "due_now"'), 'overdue filter');
  assert.equal(await evaluate('Number(document.querySelector(".invoice-rows li").dataset.invoiceId)'), oldest);
  assert.match(await evaluate('document.querySelector(".row-total").innerText'), /100,01\s*Sisa Rp\s*100,01/);
  assert.match(await evaluate(`document.querySelector('[data-invoice-id="${next}"] .row-total').innerText`), /100,01\s*Sisa Rp\s*50,01/);
});

test('Perlu ditagih opens the selected reminder without leaving the list', async () => {
  const id = await sentInvoice();
  const invoice = await request('POST', `/${id}/payments`, { amount: 25, paid_date: '2025-06-04' }, 201);
  const button = `[data-invoice-id="${id}"] button`;
  await open('/ruang-kerja', '.invoice-row');
  if (await evaluate('document.querySelector(".list-filters select").value !== "due_now"')) await tap('[data-collection="due_now"]');
  await until(() => evaluate('document.querySelector(".list-filters select").value === "due_now"'), 'overdue filter');
  assert.equal(await evaluate(`${query(button)}?.innerText`), 'Salin pengingat');
  await tap(button);
  await until(() => evaluate('Boolean(document.querySelector(".reminder-dialog[open]"))'), 'reminder dialog');
  const message = await evaluate('document.querySelector(".reminder-dialog textarea").value');
  assert.ok(message.includes(invoice.invoice_number));
  assert.match(message, /Sisa tagihan: Rp\s*75,01/);
  await tap('.reminder-dialog button');
  await until(() => evaluate(`document.activeElement === ${query(button)}`), 'return focus');
  assert.equal(await evaluate('location.pathname'), '/ruang-kerja');
});

test('collection and aging filter outstanding invoices on mobile', async () => {
  const date = days => {
    const now = new Date();
    now.setDate(now.getDate() + days);
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const today = await sentInvoice(date(0));
  const next = await sentInvoice(date(7));
  const future = await sentInvoice(date(8));
  const overdue = await sentInvoice(date(-35));
  await request('POST', `/${today}/payments`, { amount: 25, paid_date: date(0) }, 201);
  await open('/ruang-kerja', '[data-collection="due_today"]');
  if (await evaluate('Boolean(document.querySelector(".list-reset"))')) await tap('.list-reset');
  await until(() => evaluate(`Boolean(${query(`[data-invoice-id="${future}"]`)})`), 'unfiltered invoices');
  assert.match(await evaluate(`${query(`[data-invoice-id="${today}"] .row-due`)}.innerText`), /Jatuh tempo · Hari ini/);
  assert.match(await evaluate(`${query(`[data-invoice-id="${future}"] .row-total`)}.innerText`), /Sisa Rp\s*100,01/);
  const ids = () => evaluate('[...document.querySelectorAll(".invoice-rows li")].map(row => Number(row.dataset.invoiceId))');
  const actions = '.workspace-heading-actions';
  assert.match(await evaluate(`${query(actions)}.innerText`), /Buat invoice\s+Katalog item\s+Invoice berulang/s);
  assert.ok((await ids()).includes(overdue));
  assert.equal(await evaluate('document.querySelector(".invoice-row").offsetTop < document.querySelector(".collection-summary").offsetTop'), true);
  const filter = async key => {
    const selector = `[data-collection="${key}"]`;
    await tap(selector);
    await until(() => evaluate(`${query(selector)}.getAttribute('aria-pressed') === 'true'`), key);
  };
  await filter('due_today');
  assert.deepEqual(await ids(), [today]);
  assert.match(await evaluate('document.querySelector(".row-total").innerText'), /Sisa Rp\s*75,01/);
  await filter('due_week');
  assert.deepEqual(await ids(), [next]);
  await tap('.collection-aging summary');
  await filter('aging_current');
  assert.deepEqual(await ids(), [today, next, future]);
  await filter('aging_31_60');
  assert.deepEqual(await ids(), [overdue]);
  await open('/ruang-kerja', '[data-collection="aging_31_60"][aria-pressed="true"]');
  assert.equal(await evaluate('document.querySelector(".collection-aging").open'), true);
  assert.deepEqual(await ids(), [overdue]);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await tap('.list-reset');
  await until(async () => (await ids()).includes(future), 'cleared collection filter');
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('recurring workflow confirms a draft, persists pause and replays the same period', async () => {
  const source = await request('POST', '', { client_name: 'Klien jadwal QA', issue_date: '2025-01-01', due_date: '2025-01-04',
    items: [{ description: 'Langganan QA', quantity: 1, unit_price: 125 }] }, 201);
  const firstDate = '2025-01-31';
  const row = `[data-recurring-source="${source.id}"]`;
  await open('/ruang-kerja', 'a[href="/invoices/berulang"]');
  await tap('a[href="/invoices/berulang"]');
  await until(() => evaluate('location.pathname === "/invoices/berulang" && Boolean(document.querySelector("select[name=sourceId]"))'), 'recurring form');
  await evaluate(`(() => { const select = document.querySelector('select[name=sourceId]'); select.value = '${source.id}'; select.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('input[name=firstDate]').value = '${firstDate}'; })()`);
  await tap('form button[type=submit]');
  await until(() => evaluate(`Boolean(${query(`${row} [data-generate]`)})`), 'saved schedule');
  const drafts = '.workspace-heading-actions a[href="/invoices/berulang"]';
  await open('/ruang-kerja', drafts);
  await until(() => evaluate(`${query(drafts)}.innerText.includes('(1)')`), 'one actionable schedule');
  await tap(drafts);
  await until(() => evaluate(`Boolean(${query(`${row} [data-generate]`)})`), 'manual generation');
  assert.equal((await request('GET', '/recurring')).schedules.find(s => s.source_id === source.id).last_invoice_id, null);
  await tap(`${row} [data-generate]`);
  await until(() => evaluate(`Boolean(${query(`${row} [data-confirm-generation]`)})`), 'draft confirmation');
  assert.equal((await request('GET', '/recurring')).schedules.find(s => s.source_id === source.id).last_invoice_id, null);
  await tap(`${row} [data-confirm-generation]`);
  const draftLink = 'p[role=status] a';
  const link = await until(() => evaluate(`${query(draftLink)}?.getAttribute('href')`), 'generated draft link');
  const id = Number(link.split('/').at(-1));
  await tap(draftLink);
  await until(() => evaluate(`location.pathname === ${JSON.stringify(link)} && Boolean(document.querySelector('.invoice-paper'))`), 'generated invoice');
  const invoice = await request('GET', `/${id}`);
  assert.equal(invoice.issue_date, firstDate);
  assert.equal(invoice.due_date, '2025-02-03');
  assert.equal(invoice.status, 'draft');
  assert.equal(invoice.price_approved_at, '');
  assert.deepEqual(invoice.payments, []);
  assert.deepEqual(await request('POST', '/recurring', { action: 'generate', sourceId: source.id, occurrence: firstDate, status: 'sent', price_approved_at: '2025-01-31' }), { kind: 'replayed', invoiceId: id });
  await open('/invoices/berulang', `${row} [data-generate]`);
  assert.equal(await evaluate(`${query(`${row} time`)}.dateTime`), '2025-02-28');
  await tap(`${row} .document-actions button:not([data-generate])`);
  await until(() => evaluate(`${query(row)}.innerText.includes('Dijeda') && !${query(`${row} [data-generate]`)}`), 'paused schedule');
  await open('/invoices/berulang', row);
  assert.match(await evaluate(`${query(row)}.innerText`), /Dijeda/);
  await open('/ruang-kerja', drafts);
  await until(() => evaluate(`${query(drafts)}.innerText.includes('(0)')`), 'paused schedule excluded');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('secondary reminder lives in Lainnya and opens without the mobile keyboard', async () => {
  const id = await sentInvoice();
  await open(`/invoices/${id}`, '.payment-action');
  assert.equal(await evaluate(`Boolean(document.querySelector('.detail-actions > .reminder-action'))`), false);
  assert.equal(await evaluate(`Boolean(document.querySelector('.invoice-action-options .reminder-action'))`), true);
  await tap('.invoice-action-menu summary');
  await tap('.invoice-action-options .reminder-action');
  await until(() => evaluate(`Boolean(document.querySelector('.reminder-dialog[open]'))`), 'reminder dialog');
  assert.equal(await evaluate(`document.activeElement.id`), 'reminder-title');
});

test('the mobile payment dialog opens without an active text field and accepts a decimal partial payment', async () => {
  const id = await sentInvoice();
  await open(`/invoices/${id}`, '.payment-action');
  assert.ok(await evaluate('document.querySelector(".detail-balance .payment-action") !== null'));
  await tap('.payment-action');
  await until(() => evaluate('Boolean(document.querySelector("dialog[open] #payment-title"))'), 'payment dialog');
  assert.equal(await evaluate('document.activeElement.id'), 'payment-title');
  assert.equal(await evaluate('document.querySelector("input[name=amount]").inputMode'), 'decimal');
  await tap('input[name=amount]');
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
  await cdp('Input.insertText', { text: '40.02' });
  await tap('input[name=methodInput]');
  await cdp('Input.insertText', { text: 'Transfer bank' });
  await tap('input[name=reference]');
  await cdp('Input.insertText', { text: 'QA-402' });
  await tap('dialog[open] button[type=submit]');
  await until(() => evaluate('!document.querySelector("dialog[open]")'), 'payment save');
  const invoice = await request('GET', `/${id}`);
  assert.equal(invoice.amount_paid, 40.02);
  assert.equal(invoice.payments[0].method, 'Transfer bank');
  assert.equal(invoice.payments[0].reference, 'QA-402');
  assert.equal(invoice.balance_due, 59.99);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('mobile invoice details offer payment history before the document', async () => {
  const id = await sentInvoice();
  await request('POST', `/${id}/payments`, { amount: 40.02, paid_date: '2025-06-04' }, 201);
  await open(`/invoices/${id}`, '.payment-history');
  assert.equal(await evaluate(`document.querySelector('.payment-history').getBoundingClientRect().bottom <= document.querySelector('article').getBoundingClientRect().top`), true);
  await tap('.payment-history > summary');
  assert.equal(await evaluate(`document.querySelector('.payment-history').open`), true);
  assert.match(await evaluate(`document.querySelector('.payment-history').innerText`), /40,02/);
  assert.match(await evaluate(`document.querySelector('.payment-history summary').innerText`), /Riwayat aktivitas/);
  assert.doesNotMatch(await evaluate(`document.querySelector('.payment-history li time').innerText`), /UTC|00:00/);
  assert.equal(await evaluate(`(() => { const [date, amount, correct] = document.querySelector('.payment-history li').children;
    return date.offsetLeft === amount.offsetLeft && correct.offsetLeft > amount.offsetLeft;
  })()`), true);
  assert.equal(await evaluate('document.documentElement.scrollWidth === innerWidth'), true);
  await tap('.payment-history li button');
  await until(() => evaluate('Boolean(document.querySelector("dialog[open] #remove-payment-title"))'), 'correction dialog');
  await tap('dialog[open] textarea');
  await cdp('Input.insertText', { text: 'Koreksi QA' });
  await tap('dialog[open] button:last-child');
  await until(() => evaluate('Boolean(document.querySelector(".payment-void-label"))'), 'correction visible');
  assert.equal((await request('GET', `/${id}`)).balance_due, 100.01);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('paid invoices prioritize the receipt and keep print accessible on the receipt at phone widths', async () => {
  const id = await sentInvoice();
  const invoice = await request('POST', `/${id}/payments`, { amount: 100.01, paid_date: '2025-06-04' }, 201);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 540, height: 760, deviceScaleFactor: 1, mobile: true });
  const receiptLink = `.detail-actions a[href="/invoices/${id}/receipt"]`;
  await open(`/invoices/${id}`, receiptLink);
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(receiptLink)}).classList.contains('primary')`), true);
  await tap(receiptLink);
  await until(() => evaluate(`Boolean(document.querySelector('article[aria-label="Dokumen kuitansi"]'))`), 'receipt document');
  assert.match(await evaluate('document.querySelector("article").innerText'), /100,01/);
  assert.equal(await evaluate(`(() => { const chrome = document.querySelector('.document-chrome'); const print = chrome.querySelector('.detail-actions button'); return Math.abs(chrome.clientWidth - print.offsetWidth) < 2; })()`), true);
  const initialTitle = await evaluate('document.title');
  await evaluate('window.print = () => { window.qaPrintTitle = document.title; }');
  await tap('.detail-actions button');
  assert.equal(await evaluate('window.qaPrintTitle'), `Kuitansi ${invoice.invoice_number}`);
  assert.equal(await evaluate('document.title'), initialTitle);
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".document-chrome")).display'), 'none');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("article")).fontSize'), '16px');
  const { data } = await cdp('Page.printToPDF', { preferCSSPageSize: true });
  assert.match(Buffer.from(data, 'base64').toString('latin1', 0, 8), /^%PDF/);
  await cdp('Emulation.setEmulatedMedia', { media: 'screen' });
  await tap('.document-chrome > .back-link');
  await until(() => evaluate(`location.pathname === '/invoices/${id}' && Boolean(document.querySelector('article[aria-label="Dokumen invoice"]'))`), 'return to invoice');
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".payment-history")).display'), 'none');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("article")).fontSize'), '16px');
  const invoicePdf = await cdp('Page.printToPDF', { preferCSSPageSize: true });
  assert.match(Buffer.from(invoicePdf.data, 'base64').toString('latin1', 0, 8), /^%PDF/);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('PDF 36 item mempertahankan urutan, harga dan judul kolom di dua halaman', async () => {
  const items = Array.from({ length: 36 }, (_, index) => ({
    description: `Desain logo ${100 + index}`, quantity: 1, unit_price: 125000,
  }));
  const { id } = await request('POST', '', {
    client_name: 'Studio Contoh', issue_date: '2025-06-01', due_date: '2025-06-30', items,
  }, 201);
  const pages = await printInvoice(`/invoices/${id}`);
  assert.equal(pages.length, 2);
  for (const page of pages) assert.match(page, /Barang \/ jasa Kuantitas Harga satuan Jumlah/);
  assert.match(pages[0], /Studio Contoh/);
  assert.deepEqual(pages.join(' ').match(/Desain logo \d+ 1 Rp 125\.000 Rp 125\.000/g),
    items.map(item => `${item.description} 1 Rp 125.000 Rp 125.000`));
  assert.match(pages[1], /Total tagihan \(IDR\) Rp 4\.500\.000/);
});

test('Nominal besar terbaca di HP dan PDF A4 multipagina', async () => {
  const items = Array.from({ length: 40 }, (_, index) => ({
    description: `Paket ${index + 1}`, quantity: 2, unit_price: 9999999999,
  }));
  const { id } = await request('POST', '', {
    client_name: 'Pelanggan'.repeat(10), issue_date: '2025-06-01', due_date: '2025-06-30', items,
  }, 201);
  await open(`/invoices/${id}`, '.paper-totals');
  assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth &&
    [...document.querySelectorAll('.paper-totals dd, .paper-table td:last-child')].every(cell => cell.scrollWidth <= cell.clientWidth)`), true);
  const pages = await printInvoice();
  assert.ok(pages.length > 1);
  assert.equal(pages.join(' ').match(/19\.999\.999\.998/g)?.length, 40);
  assert.match(pages.join(' '), /799\.999\.999\.920/);
});

test('PDF DP, pelunasan dan kuitansi sesuai riwayat pembayaran', async () => {
  const { id, invoice_number } = await request('POST', '', {
    client_name: 'Studio Contoh', sender_name: 'Studio QA', issue_date: '2025-06-01', due_date: '2025-06-30',
    items: [{ description: 'Desain logo', quantity: 1, unit_price: 125000 }],
  }, 201);
  const route = `/invoices/${id}`;
  await request('PATCH', `/${id}`, { status: 'sent' });
  await request('POST', `/${id}/payments`, { amount: 50000, paid_date: '2025-06-04', method: 'Transfer', reference: 'QA-204' }, 201);
  const partial = await printInvoice(route);
  assert.match(partial.join(' '), /QA-204/);
  assert.match(partial.join(' '), /Total tagihan \(IDR\) Rp 125\.000 Sudah dibayar Rp 50\.000 Sisa tagihan Rp 75\.000/);
  await request('POST', `/${id}/payments`, { amount: 75000, paid_date: '2025-06-05' }, 201);
  const paid = await printInvoice(route);
  assert.match(paid.join(' '), /Sudah dibayar Rp 125\.000 Sisa tagihan Rp 0\b/);
  await tap('.payment-history > summary');
  const history = await evaluate(`Array.from(document.querySelectorAll('.payment-history li'), row => row.innerText)`);
  const amounts = history.map(row => Number(row.match(/Rp\s*([\d.]+)/)[1].replaceAll('.', '')));
  assert.deepEqual(amounts.sort((a, b) => a - b), [50000, 75000]);
  const receipt = await printInvoice(`${route}/receipt`);
  assert.match(receipt.join(' '), /QA-204/);
  assert.equal(receipt.length, 1);
  assert.ok(receipt[0].includes(`Kuitansi Invoice ${invoice_number}`));
  assert.match(receipt[0], /Tanggal pelunasan 5 Juni 2025/);
  assert.match(receipt[0], /DITERIMA DARI Studio Contoh/);
  const total = Number(receipt[0].match(/Total diterima Rp ([\d.]+)/)[1].replaceAll('.', ''));
  assert.equal(total, amounts.reduce((sum, amount) => sum + amount, 0));

  await open(route, '.payment-history > summary');
  await tap('.payment-history > summary');
  const settlement = '.payment-history li:last-child';
  assert.match(await evaluate(`${query(settlement)}.innerText`), /75\.000/);
  await tap(`${settlement} button`);
  await until(() => evaluate('Boolean(document.querySelector("dialog[open] #remove-payment-title"))'), 'correction dialog');
  await tap('dialog[open] textarea');
  await cdp('Input.insertText', { text: 'Salah catat pelunasan' });
  await tap('dialog[open] button:last-child');
  await until(() => evaluate('Boolean(document.querySelector(".payment-void-label"))'), 'correction visible');
  const corrected = await printInvoice(route);
  assert.match(corrected.join(' '), /Sudah dibayar Rp 50\.000 Sisa tagihan Rp 75\.000/);
  await open(`${route}/receipt`, '[role=alert]');
  assert.match(await evaluate('document.querySelector("[role=alert]").innerText'), /Kuitansi belum tersedia/);
  assert.equal(await evaluate('document.querySelector(".invoice-paper")'), null);

  await open(route, '.payment-action');
  await tap('.payment-action');
  await until(() => evaluate('Boolean(document.querySelector("dialog[open] #payment-title"))'), 'payment dialog');
  assert.equal(await evaluate('document.querySelector("input[name=amount]").value'), '75000');
  await tap('dialog[open] button[type=submit]');
  await until(() => evaluate('!document.querySelector("dialog[open]")'), 'payment save');
  const settled = await request('GET', `/${id}`);
  assert.equal(settled.status, 'paid');
  assert.equal(settled.balance_due, 0);
  assert.deepEqual(settled.payments.map(payment => [payment.amount, Boolean(payment.voided_at)]),
    [[50000, false], [75000, true], [75000, false]]);
  await tap('.payment-history > summary');
  assert.match(await evaluate('document.querySelector(".payment-history").innerText'), /Salah catat pelunasan/);
  assert.match(await evaluate('document.querySelector(".payment-void-label").closest("li").innerText'), /75\.000[\s\S]*Dikoreksi/);
  const updated = await printInvoice(route);
  assert.match(updated.join(' '), /Sudah dibayar Rp 125\.000 Sisa tagihan Rp 0\b/);
  const restored = await printInvoice(`${route}/receipt`);
  assert.ok(restored[0].includes(`Kuitansi Invoice ${invoice_number}`));
  assert.match(restored[0], /Total diterima Rp 125\.000\b/);
  assert.deepEqual(await evaluate('window.qaErrors'), []);
});

test('Penagihan lewat jatuh tempo sampai lunas dan cetak kuitansi di tiga layar', async t => {
  try {
    for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
      await t.test(`${width}x${height}`, async () => {
        const mobile = width < 1000;
        await cdp('Emulation.setTouchEmulationEnabled', { enabled: mobile });
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
        const id = await sentInvoice();
        const row = `[data-invoice-id="${id}"]`;
        const filter = '[data-collection="due_now"]';
        const checkLayout = async () => {
          assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
          assert.deepEqual(await evaluate('window.qaErrors'), []);
        };
        const checkReminder = async (invoice, balance) => {
          await open('/ruang-kerja', filter);
          if (await evaluate(`${query(filter)}.getAttribute('aria-pressed') !== 'true'`)) await tap(filter);
          await until(() => evaluate(`Boolean(${query(`${row} button`)})`), 'tagihan lewat jatuh tempo');
          assert.match(await evaluate(`${query(row)}.innerText`), /Lewat jatuh tempo/);
          assert.match(await evaluate(`${query(`${row} .row-total small`)}.innerText`), balance);
          await tap(`${row} button`);
          await until(() => evaluate('Boolean(document.querySelector(".reminder-dialog[open]"))'), 'pengingat');
          const message = await evaluate('document.querySelector(".reminder-dialog textarea").value');
          assert.ok(message.includes(invoice.invoice_number));
          const label = invoice.balance_due < invoice.total ? 'Sisa tagihan:' : 'Total tagihan:';
          assert.match(message.split('\n').find(line => line.startsWith(label)) ?? '', balance);
          await checkLayout();
          await tap('.reminder-dialog button');
          await until(() => evaluate('!document.querySelector("dialog[open]")'), 'tutup pengingat');
        };
        await checkReminder(await request('GET', `/${id}`), /Rp\s*100,01/);
        await tap(`${row} .invoice-row`);
        await until(() => evaluate('Boolean(document.querySelector(".payment-action"))'), 'detail tagihan');
        await tap('.payment-action');
        await until(() => evaluate('Boolean(document.querySelector("dialog[open] #payment-title"))'), 'pembayaran');
        await checkLayout();
        await tap('input[name=amount]');
        await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
        await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
        await cdp('Input.insertText', { text: '25' });
        assert.equal(await evaluate('document.querySelector("input[name=amount]").value'), '25');
        await tap('dialog[open] button[type=submit]');
        await until(() => evaluate('document.querySelector(".detail-balance")?.innerText.includes("75,01")'), 'sisa pembayaran');
        await checkLayout();
        const updated = await request('GET', `/${id}`);
        assert.equal(updated.balance_due, 75.01);
        await checkReminder(updated, /Rp\s*75,01/);
        await tap(`${row} .invoice-row`);
        await until(() => evaluate('Boolean(document.querySelector(".payment-action"))'), 'detail setelah DP');
        await tap('.payment-action');
        await until(() => evaluate('Boolean(document.querySelector("dialog[open] #payment-title"))'), 'pelunasan');
        assert.equal(await evaluate('document.querySelector("input[name=amount]").value'), '75.01');
        await tap('dialog[open] button[type=submit]');
        const receipt = `a[href="/invoices/${id}/receipt"]`;
        await until(() => evaluate(`Boolean(${query(receipt)})`), 'kuitansi tersedia');
        assert.match(await evaluate('document.querySelector(".document-meta").innerText'), /Lunas/);
        const paid = await request('GET', `/${id}`);
        assert.equal(paid.status, 'paid');
        assert.equal(paid.balance_due, 0);
        assert.equal(paid.amount_paid, 100.01);
        await checkLayout();
        await tap(receipt);
        await until(() => evaluate('Boolean(document.querySelector(\'article[aria-label="Dokumen kuitansi"]\'))'), 'dokumen kuitansi');
        await checkLayout();
        await evaluate('window.print = () => { window.qaPrinted = true; }');
        await tap('.detail-actions button.primary');
        assert.equal(await evaluate('window.qaPrinted'), true);
        const pages = await printInvoice();
        assert.equal(pages.length, 1);
        assert.ok(pages[0].includes(`Kuitansi Invoice ${paid.invoice_number}`));
        assert.match(pages[0], /DITERIMA DARI Klien QA/);
        assert.match(pages[0], /Total diterima Rp\s*100,01/);
        await open('/ruang-kerja', `${filter}[aria-pressed="true"]`);
        await until(() => evaluate('Boolean(document.querySelector(".invoice-row, .list-count"))'), 'daftar tagihan dimuat');
        assert.equal(await evaluate(`Boolean(${query(row)})`), false);
        await checkLayout();
        await tap(filter);
        await until(() => evaluate('document.querySelector(".list-filters select")?.value === ""'), 'semua status');
        await until(() => evaluate(`Boolean(${query(row)})`), 'invoice muncul lagi di daftar');
        const settledRow = await evaluate(`${query(row)}.innerText`);
        assert.ok(settledRow.includes(paid.invoice_number));
        assert.match(settledRow, /Lunas/);
        await checkLayout();
      });
    }
  } finally {
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  }
});

test('invoice pertama: demo, PDF dan Tandai terkirim di tiga layar', async t => {
  try {
    for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
      await t.test(`${width}x${height}`, async () => {
        const mobile = width < 1000;
        await cdp('Emulation.setTouchEmulationEnabled', { enabled: mobile });
        // Each viewport represents a new visitor to the isolated local server.
        await cdp('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' });
        await evaluate(`if (location.origin === ${JSON.stringify(origin)}) sessionStorage.clear()`);
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
        const checkLayout = async () => {
          assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
          assert.deepEqual(await evaluate('window.qaErrors'), []);
        };
        await followDemo('/invoices/new');
        await until(() => evaluate('Boolean(document.querySelector(".editor-controls:not(:disabled)"))'), 'editor');
        const client = `Studio ${width}`;
        assert.equal(await evaluate(`${query('.item-description input')}.placeholder`), 'Misal: Kaos atau jasa servis');
        for (const [selector, text] of [['input[name=client_name]', client], ['.item-description input', 'Desain logo'], ['input[name$=".unit_price"]', '125000']]) {
          await tap(selector);
          assert.equal(await evaluate(`document.activeElement === ${query(selector)}`), true, selector);
          await cdp('Input.insertText', { text });
        }
        if (width < 681) await tap('.editor-switch button[aria-controls="invoice-preview"]');
        await until(() => evaluate(`${query('#invoice-preview')}?.innerText.includes('${client}')`), 'pratinjau');
        assert.match(await evaluate(`${query('#invoice-preview')}.innerText`), /125[.,]000/);
        await checkLayout();
        if (width < 681) await tap('.mobile-preview-back');
        await tap(width < 681 ? '.mobile-editor-bar button[type=submit]' : '.editor-inline-actions button[type=submit]');
        await until(() => evaluate('Boolean(document.querySelector(".lifecycle-send"))'), 'draf tersimpan')
          .catch(async error => { throw new Error(`${error.message}: ${await evaluate('document.body.innerText.slice(0, 900)')}`); });
        await checkLayout();
        assert.match(await evaluate(`${query('.document-meta')}.innerText`), /Draf/);
        assert.match(await evaluate(`${query('.detail-notice')}.innerText`), /kirim sendiri.*Tandai terkirim/);
        await evaluate('window.print = () => { window.qaPrinted = true; }');
        await tap('.detail-actions button.primary');
        assert.equal(await evaluate('window.qaPrinted'), true);
        const pages = await printInvoice();
        assert.equal(pages.length, 1);
        assert.ok(pages[0].includes(client));
        assert.match(pages[0], /Desain logo 1 Rp 125\.000 Rp 125\.000/);
        await tap('.lifecycle-send');
        await until(() => evaluate('Boolean(document.querySelector("dialog[open] #lifecycle-title"))'), 'konfirmasi');
        assert.match(await evaluate(`${query('dialog[open]')}.innerText`), /Aplikasi tidak mengirim pesan/);
        await checkLayout();
        await tap('dialog[open] button[type=submit]');
        await until(() => evaluate('Boolean(document.querySelector(".payment-action"))'), 'Catat pembayaran');
        await checkLayout();
        assert.match(await evaluate(`${query('.document-meta')}.innerText`), /Terkirim/);
        const id = await evaluate('location.pathname.split("/").pop()');
        assert.equal((await request('GET', `/${id}`)).status, 'sent');
      });
    }
  } finally {
    await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  }
});
