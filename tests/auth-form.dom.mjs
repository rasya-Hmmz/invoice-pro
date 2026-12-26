// Run with node --test tests/auth-form.dom.mjs (jsdom 25 available via NODE_PATH).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { act, createElement as h } from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div id="root"></div>');
const { document } = window;
Object.assign(globalThis, { window, document, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = require('react-dom/client');
const source = readFileSync(new URL('../components/AuthForm.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} });
const component = {};
new Function('require', 'exports', outputText)(name => {
  if (name === 'next/link') return { default: props => h('a', props) };
  if (name === '@/lib/auth-email-handoff') return require('../lib/auth-email-handoff.ts');
  return require(name);
}, component);

function mount(t, action, ...fields) {
  const root = createRoot(document.getElementById('root'));
  t.after(() => act(() => root.unmount()));
  act(() => root.render(h(component.default, { action: `/api/session/${action}`, submit: 'Kirim' },
    ...fields.map(name => h('input', { name, type: name === 'email' ? 'email' : 'password' })) )));
}

test('reset: tombol berlabel mengubah kedua kolom tanpa mengirim formulir', t => {
  mount(t, 'reset', 'email', 'password', 'confirmation');
  const toggle = document.querySelector('.auth-toggle');
  assert.equal(toggle.type, 'button');
  for (const [label, type] of [['Lihat kata sandi', 'text'], ['Sembunyikan kata sandi', 'password']]) {
    assert.equal(toggle.textContent, label);
    act(() => toggle.click());
    assert.equal(document.querySelector('[name=password]').type, type);
    assert.equal(document.querySelector('[name=confirmation]').type, type);
    assert.equal(document.querySelector('[name=email]').type, 'email');
  }
});

for (const action of ['forgot', 'confirm']) {
  test(`${action}: tanpa tombol kata sandi`, t => {
    mount(t, action, 'email');
    assert.equal(document.querySelector('.auth-toggle'), null);
  });
}

test('Coba email lain memulihkan formulir kosong, fokus email dan pengiriman ulang', async t => {
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.equal(url, '/api/session/forgot');
    sent.push(body.get('email'));
    return Response.json({ message: 'Silakan cek email', reset: true });
  });
  mount(t, 'forgot', 'email');
  for (const email of ['satu@example.test', 'dua@example.test']) {
    const field = document.querySelector('input');
    assert.equal(field.value, '');
    field.value = email;
    await act(async () => document.querySelector('[type=submit]').click());
    assert.equal(document.activeElement.tagName, 'H2');
    assert.equal(document.querySelector('button').textContent, 'Coba email lain');
    act(() => document.querySelector('button').click());
    assert.equal(document.querySelector('h2') === null, true);
    assert.equal(document.activeElement.name, 'email');
  }
  assert.deepEqual(sent, ['satu@example.test', 'dua@example.test']);
});
