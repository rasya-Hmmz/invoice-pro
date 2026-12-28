import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === './invoice-country' ? './invoice-country.ts' : specifier, context);
} });
const { editorFieldError } = await import('../lib/invoice-editor-validation.ts');
hooks.deregister();

const check = (field, value, validity = {}) => editorFieldError(field, value, validity);
test('kode negara opsional tetapi harus resmi', () => {
  for (const field of ['sender_country_code','client_country_code']) {
    assert.match(check(field,'ZZ'),/ISO/);
    assert.equal(check(field,'ID'),'');
    assert.equal(check(field,''),'');
  }
});

test('form memberi pesan spesifik untuk isian wajib dan deskripsi yang hanya berisi spasi', () => {
  assert.equal(check('client_name', '   '), 'Isi nama pelanggan.');
  assert.equal(check('description', '  '), 'Isi deskripsi item.');
  assert.equal(check('unit_price', '', { valueMissing: true }), 'Isi harga satuan.');
  assert.equal(check('unit_price', '0'), '');
});

test('form menunjukkan cara memperbaiki tanggal, email, dan angka', () => {
  assert.match(check('due_date', '2026-12-05', { rangeUnderflow: true }), /sebelum tanggal terbit/);
  assert.match(check('client_email', 'salah', { typeMismatch: true }), /nama@contoh\.com/);
  assert.match(check('quantity', '0', { rangeUnderflow: true }), /0,01/);
  assert.match(check('unit_price', '12.345', { stepMismatch: true }), /2 angka desimal/);
  assert.match(check('tax', '', { badInput: true }), /angka/);
  assert.equal(check('client_email', ''), '');
  assert.equal(check('tax', ''), '');
});
