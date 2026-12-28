import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { existsSync } from 'node:fs';

registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.endsWith('.ts') && specifier === './payment-amount' ? `${specifier}.ts` : specifier, context);
} });
const file = new URL('../lib/customer-directory.ts', import.meta.url);
const build = async rows => {
  assert.ok(existsSync(file), 'Pengelompokan pelanggan belum tersedia');
  return (await import(file.href)).customerDirectory(rows);
};
const invoice = (id, fields = {}) => ({
  id, client_name: 'Studio QA', client_email: 'studio@example.test', client_address: 'Jalan QA', client_country_code: 'ID',
  status: 'sent', balance_due: 100, ...fields,
});

test('riwayat hanya menggabungkan snapshot kontak yang cocok dan punya email', async () => {
  const groups = await build([
    invoice(9), invoice(8, { client_email: 'other@example.test' }), invoice(7, { client_name: 'Studio QA Lain' }),
    invoice(6, { client_address: 'Jalan Lain' }), invoice(5, { client_country_code: 'SG' }),
    invoice(4, { client_email: '' }), invoice(3, { client_email: '' }), invoice(2), invoice(1, { client_name: ' ' }),
  ]);
  assert.deepEqual(groups.map(group => group.invoices.map(row => row.id)), [[9, 2], [8], [7], [6], [5], [4], [3]]);
});

test('sisa tagihan hanya menjumlahkan saldo invoice terkirim per pelanggan', async () => {
  const [first, second] = await build([
    invoice(9, { balance_due: 0.1 }), invoice(8, { balance_due: 0.2 }),
    invoice(7, { status: 'draft' }), invoice(6, { status: 'paid' }),
    invoice(5, { status: 'canceled' }), invoice(4, { status: 'archived' }),
    invoice(3, { client_email: 'other@example.test', balance_due: 20 }),
  ]);
  assert.equal(first.balance, 0.3);
  assert.equal(second.balance, 20);
});
