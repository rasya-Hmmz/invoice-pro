import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paymentReminder } from '../lib/invoice-format.ts';

const invoice = {
  client_name: '  Aruna Retail  ', invoice_number: 'INV-20261206-0042',
  due_date: '2026-12-20', total: 1500025.5, status: 'sent',
  client_email: 'private@example.com', client_address: 'Alamat privat',
  notes: 'Catatan internal', payment_info: 'Rekening internal',
};

test('pengingat memuat klien, nomor invoice, jatuh tempo, dan nominal', () => {
  const message = paymentReminder(invoice);
  assert.match(message, /^Halo Aruna Retail,/);
  assert.match(message, /INV-20261206-0042/);
  assert.match(message, /Jatuh tempo: 20 Desember 2026/);
  assert.match(message, /Total tagihan: Rp\s+1\.500\.025,5/);
  assert.doesNotMatch(message, /private@example\.com|Alamat privat|Catatan internal|Rekening internal/);
});

test('pengingat cicilan menampilkan sisa, bukan total invoice', () => {
  const message = paymentReminder({ ...invoice, balance_due: 300000 });
  assert.match(message, /Sisa tagihan: Rp\s+300\.000/);
  assert.doesNotMatch(message, /1\.500\.025/);
});

test('pengingat hanya tersedia untuk tagihan terkirim yang belum lunas', () => {
  for (const status of ['draft', 'paid', 'unknown']) assert.equal(paymentReminder({ ...invoice, status }), null);
});

test('tidak mengingatkan invoice tanpa sisa tagihan', () => {
  assert.equal(paymentReminder({ ...invoice, balance_due: 0 }), null);
  assert.equal(paymentReminder({ ...invoice, total: 0 }), null);
});
