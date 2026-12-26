import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.includes('/lib/') && /^\.\/[^.]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });
const { initialEditor, readDraft, readEditDraft, writeDraft } = await import('../lib/invoice-editor-storage.ts');
hooks.deregister();

const key = 'invoice-pro:draft:v1:edit:1';
const baseline = initialEditor().form;
test('kode negara mengikuti sumber edit dan duplikat', () => {
  const source = {sender_country_code:'ID',client_country_code:'JP',items:[],tax_rate:0};
  assert.equal(baseline.sender_country_code,'');
  for (const form of [initialEditor(source).form,initialEditor(undefined,source).form]) {
    assert.equal(form.sender_country_code,'ID');
    assert.equal(form.client_country_code,'JP');
  }
});
const draft = { ...initialEditor(), form: { ...baseline, client_name: 'Isian belum disimpan' } };
const oldVersion = 'a'.repeat(64);
const newVersion = 'b'.repeat(64);

function setup(t) {
  const storage = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  } });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
}

test('isian edit hanya pulih untuk versi invoice dan akun asal', t => {
  setup(t);
  const account = '12345678-1234-1234-1234-123456789abc';
  writeDraft(key, draft, account, oldVersion);
  assert.deepEqual(readEditDraft(key, baseline, account, oldVersion), { draft, stale: false });
  assert.deepEqual(readEditDraft(key, baseline, account, newVersion), { draft: null, stale: true });
  writeDraft(key, null, account, newVersion);
  assert.deepEqual(readEditDraft(key, baseline, 'local', oldVersion), { draft: null, stale: false });
  assert.deepEqual(readEditDraft(key, baseline, account, oldVersion), { draft, stale: false });
  writeDraft(key, null, account, oldVersion);
  assert.deepEqual(readEditDraft(key, baseline, account, oldVersion), { draft: null, stale: false });
});

test('isian edit lama tanpa versi ditahan, draf pembuatan lama masih bisa dilanjutkan', t => {
  setup(t);
  writeDraft(key, draft, 'local');
  const createKey = 'invoice-pro:draft:v1:new';
  writeDraft(createKey, draft, 'local');
  assert.deepEqual(readEditDraft(key, baseline, 'local', oldVersion), { draft: null, stale: true });
  assert.deepEqual(readDraft(createKey, baseline, 'local'), draft);
});
