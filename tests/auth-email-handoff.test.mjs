import test from 'node:test';
import assert from 'node:assert/strict';
import { packConfirmationEmail, readConfirmationEmail } from '../lib/auth-email-handoff.ts';
test('konfirmasi hanya menerima email valid yang belum kedaluwarsa', () => {
  const value = packConfirmationEmail('  toko@example.test  ', 1000);
  assert.equal(readConfirmationEmail(value, 1001), 'toko@example.test');
  assert.equal(readConfirmationEmail(value, 901001), '');
  assert.equal(readConfirmationEmail('{bad', 1000), '');
  assert.equal(packConfirmationEmail('salah', 1000), null);
  assert.equal(readConfirmationEmail(value, 999), '');
});
