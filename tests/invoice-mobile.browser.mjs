// Run explicitly with node --test tests/invoice-mobile.browser.mjs (installed Chromium required).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { after, before, test } from 'node:test';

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
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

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
  await tap(submit);
  await until(() => evaluate(`${query(client)}.getAttribute('aria-invalid') === 'true'`),'validasi ISO');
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
  const originY = await evaluate(`(() => { window.scrollTo(0, 350); return window.scrollY; })()`);
  const previewButton = '.mobile-editor-bar button[type=button]';
  await tap(previewButton);
  await until(() => evaluate(`document.activeElement?.id === 'preview-heading' && scrollY > ${originY}`), 'jump to preview');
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

test('Perlu ditagih shows oldest first with total and balance', async () => {
  const oldest = await sentInvoice('2025-06-02');
  const next = await sentInvoice();
  await request('POST', `/${next}/payments`, { amount: 50, paid_date: '2025-06-04' }, 201);
  await open('/ruang-kerja', '.invoice-row');
  await tap('.invoice-index > button');
  await until(() => evaluate('document.querySelector(".list-filters select").value === "overdue"'), 'overdue filter');
  assert.equal(await evaluate('Number(document.querySelector(".invoice-rows li").dataset.invoiceId)'), oldest);
  assert.match(await evaluate('document.querySelector(".row-total").innerText'), /100,01\s*Sisa Rp\s*100,01/);
  assert.match(await evaluate(`document.querySelector('[data-invoice-id="${next}"] .row-total').innerText`), /100,01\s*Sisa Rp\s*50,01/);
});

test('Perlu ditagih opens the selected reminder without leaving the list', async () => {
  const id = await sentInvoice();
  const invoice = await request('POST', `/${id}/payments`, { amount: 25, paid_date: '2025-06-04' }, 201);
  const button = `[data-invoice-id="${id}"] button`;
  await open('/ruang-kerja', '.invoice-row');
  await tap('.invoice-index > button');
  await until(() => evaluate('document.querySelector(".list-filters select").value === "overdue"'), 'overdue filter');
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
  await tap('.payment-action');
  await until(() => evaluate('Boolean(document.querySelector("dialog[open] #payment-title"))'), 'payment dialog');
  assert.equal(await evaluate('document.activeElement.id'), 'payment-title');
  assert.equal(await evaluate('document.querySelector("input[name=amount]").inputMode'), 'decimal');
  await tap('input[name=amount]');
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 });
  await cdp('Input.insertText', { text: '40.02' });
  await tap('dialog[open] button[type=submit]');
  await until(() => evaluate('!document.querySelector("dialog[open]")'), 'payment save');
  const invoice = await request('GET', `/${id}`);
  assert.equal(invoice.amount_paid, 40.02);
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
