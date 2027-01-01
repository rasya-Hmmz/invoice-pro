// Run with node --test tests/invoice-editor-readiness.dom.mjs (jsdom 25 via NODE_PATH).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { act, createElement as h, StrictMode } from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { window } = new (require('jsdom').JSDOM)('<div id="root"></div>', { url: 'http://localhost' });
const { document, localStorage, HTMLInputElement, HTMLTextAreaElement } = window;
Object.assign(globalThis, { window, document, HTMLInputElement, HTMLTextAreaElement, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });
const { createRoot } = require('react-dom/client');
const account = '00000000-0000-4000-8000-000000000001';
const key = `invoice-pro:draft:v1:new:${account}`;
const profile = { sender_name: 'Studio', sender_address: 'Jl. Uji', sender_contact: '123', sender_logo: '', payment_info: 'Transfer' };
let request;

// Render the real editor, fields, storage and profile client; replace only the application shell and transport.
const rootURL = new URL('../', import.meta.url);
registerHooks({ resolve(name, context, next) {
  if (name.startsWith('@/lib/')) return next(fileURLToPath(new URL(`${name.slice(2)}.ts`, rootURL)), context);
  if (context.parentURL?.includes('/lib/') && /^\.\/[\w-]+$/.test(name)) return next(`${name}.ts`, context);
  return next(name, context);
} });
function component(name) {
  const source = readFileSync(new URL(`components/${name}.tsx`, rootURL), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } });
  const exports = {};
  new Function('require', 'exports', outputText)(specifier => {
    if (specifier === '@/components/WorkspaceBoundary') return { useInvoiceWorkspace: () => ({ id: account, accountProfiles: true, request }) };
    if (specifier === 'next/navigation') return { useRouter: () => ({}) };
    if (specifier === './ClientNameInput') return { default: component('ClientNameInput') };
    if (specifier.startsWith('@/components/') || specifier === './LogoPicker' || specifier === 'next/link') return { default: () => null };
    return require(specifier);
  }, exports);
  return exports.default;
}
const InvoiceEditor = component('InvoiceEditor');
test('saved detail is one-shot, scoped to the active workspace and invoice', () => {
  const { rememberSavedInvoice, takeSavedInvoice } = require('../lib/saved-invoice.ts');
  const record = { id: 12 };
  const { workspaceCookie } = require('../lib/beta-config.ts');
  document.cookie = `${workspaceCookie}=${account}`;
  const headers = new Headers({ 'Invoice-Edit-Version': 'v1', 'Invoice-Can-Approve': '1' });
  rememberSavedInvoice(account, record, headers);
  assert.deepEqual(takeSavedInvoice(account, '12'), { record, version: 'v1', canApprove: true });
  assert.equal(takeSavedInvoice(account, '12'), undefined);
  for (const [owner, id] of [['local', '12'], [account, '13']]) {
    rememberSavedInvoice(account, record, headers);
    assert.equal(takeSavedInvoice(owner, id), undefined);
    assert.equal(takeSavedInvoice(account, '12'), undefined);
  }
  rememberSavedInvoice(account, record, headers);
  rememberSavedInvoice(account, record, new Headers());
  assert.equal(takeSavedInvoice(account, '12'), undefined);
  rememberSavedInvoice(account, record, headers);
  document.cookie = `${workspaceCookie}=; max-age=0`;
  assert.equal(takeSavedInvoice(account, '12'), undefined);
});
const { initialEditor } = require('../lib/invoice-editor-storage.ts');
const field = name => document.querySelector(`[name="${name}"]`);
const stored = () => JSON.parse(localStorage.getItem(key));
const change = (name, text) => act(() => {
  const input = field(name);
  assert.ok(!input.matches(':disabled'), `${name} must be editable while the profile is pending`);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
});

async function mount(t, draft) {
  localStorage.clear();
  if (draft) localStorage.setItem(key, JSON.stringify(draft));
  const pending = Promise.withResolvers();
  const save = Promise.withResolvers();
  const posts = [];
  request = async (url, options) => {
    if (url === '/api/business-profile') return pending.promise;
    if (url.startsWith('/api/clients/suggestions')) return Response.json([]);
    assert.equal(url, '/api/invoices');
    posts.push({ body: JSON.parse(options.body), key: options.headers['Idempotency-Key'] });
    return save.promise;
  };
  const root = createRoot(document.getElementById('root'));
  t.after(() => act(() => root.unmount()));
  await act(async () => root.render(h(StrictMode, null, h(InvoiceEditor))));
  return { pending, save, posts };
}

test('late defaults preserve typed and deliberately cleared fields, rows, and discard baseline', async t => {
  const { pending } = await mount(t);
  change('client_name', 'Klien');
  change('item.0.description', 'Jasa');
  change('sender_name', 'Manual');
  change('sender_name', '');
  await act(async () => pending.resolve(Response.json({ profile })));
  assert.equal(field('sender_name').value, '');
  assert.equal(stored().form.sender_address, 'Jl. Uji');
  assert.equal(stored().form.client_name, 'Klien');
  assert.equal(stored().rows[0].description, 'Jasa');
  document.querySelector('dialog').close = () => {};
  await act(async () => document.querySelector('dialog .danger').click());
  assert.equal(field('sender_name').value, 'Studio');
  assert.equal(stored(), null);
});

test('restores pending draft before profile failure and retains the same create key', async t => {
  const draft = initialEditor(undefined, undefined, new Date(2026, 0, 1));
  draft.form.client_name = 'Klien lama';
  draft.rows[0].description = 'Jasa';
  draft.rows[0].unit_price = '20';
  draft.createKey = '10000000-0000-4000-8000-000000000001';
  const { pending, posts } = await mount(t, draft);
  assert.equal(field('client_name').value, 'Klien lama');
  await act(async () => pending.reject(new Error('offline')));
  assert.match(document.body.textContent, /Profil bisnis belum bisa dimuat/);
  assert.equal(field('client_name').matches(':disabled'), false);
  await act(async () => document.querySelector('.editor-save [type="submit"]').click());
  assert.equal(posts[0].key, draft.createKey);
});

test('late profile leaves restored sender values and intentional blanks intact', async t => {
  const draft = initialEditor(undefined, undefined, new Date(2026, 0, 1));
  draft.form.sender_name = 'Pengirim draf';
  const { pending } = await mount(t, draft);
  await act(async () => pending.resolve(Response.json({ profile })));
  assert.deepEqual(stored().form, draft.form);
  assert.equal(field('sender_name').value, 'Pengirim draf');
});

test('profile alone does not create a browser draft', async t => {
  const { pending } = await mount(t);
  await act(async () => pending.resolve(Response.json({ profile })));
  assert.equal(field('sender_name').value, 'Studio');
  assert.equal(stored(), null);
});

test('profile arriving during create cannot change the draft or retry payload', async t => {
  const { pending, save, posts } = await mount(t);
  change('client_name', 'Klien');
  change('item.0.description', 'Jasa');
  change('item.0.unit_price', '10');
  const submit = document.querySelector('.editor-save [type="submit"]');
  await act(async () => submit.click());
  assert.equal(posts.length, 1);
  await act(async () => pending.resolve(Response.json({ profile })));
  await act(async () => save.resolve(Response.json({ error: 'Retry' }, { status: 503 })));
  assert.equal(field('sender_name').value, '');
  assert.equal(stored().form.sender_name, '');
  await act(async () => submit.click());
  assert.deepEqual(posts[1], posts[0]);
});
