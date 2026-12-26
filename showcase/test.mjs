import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { asRupiah, calculate, paymentStatus, whatsappLink } from './public/demo.js';

test('total and remaining balances stay integer and overpayment is rejected', () => {
  assert.equal(calculate(3, 125000), 375000);
  assert.equal(calculate(1.2, 100), null);
  assert.deepEqual(paymentStatus(375000, 150000), { paid: 150000, due: 225000, label: 'Dibayar sebagian' });
  assert.equal(paymentStatus(375000, 375000).label, 'Lunas');
  assert.equal(paymentStatus(375000, 400000), null);
  assert.equal(paymentStatus(375000, 0).label, 'Belum dibayar');
  assert.match(asRupiah(225000), /Rp\s*225\.000/);
});
test('only a valid configured WhatsApp destination becomes a link', () => {
  assert.equal(whatsappLink(''), null);
  assert.equal(whatsappLink('https://example.com'), null);
  assert.match(whatsappLink('6281234567890'), /^https:\/\/wa\.me\/6281234567890\?text=/);
});
test('static output is an allowlist independent of private app', async () => {
  const root = new URL('./public/', import.meta.url);
  assert.deepEqual((await readdir(root)).sort(), ['contact.js', 'demo.js', 'favicon.svg', 'index.html', 'styles.css']);
  const html = await readFile(new URL('index.html', root), 'utf8');
  assert.match(html, /href="#demo"/);
  assert.match(html, /Data fiktif/);
});
