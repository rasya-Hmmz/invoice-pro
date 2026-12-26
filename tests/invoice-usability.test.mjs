import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeInvoiceNotice } from '../lib/invoice-notice.ts';
import { readFileSync } from 'node:fs';

test('editor mengirim alasan dan detail menampilkan audit harga', () => {
  const editor = readFileSync('components/InvoiceEditor.tsx','utf8');
  const detail = readFileSync('components/StoredInvoice.tsx','utf8');
  assert.match(editor,/changed.reason = priceReason/);
  for (const field of ['price_history','price_approved_at','price_approved_by','before','after','reason','actor','at']) assert.ok(detail.includes(`.${field}`), field);
});

test('pesan simpan hanya muncul sekali dan hanya untuk invoice yang tepat', () => {
  assert.equal(consumeInvoiceNotice('12', 'new:11').notice, null);
  assert.deepEqual(consumeInvoiceNotice('12', 'new:12'), { notice: 'new', clear: true });
  assert.deepEqual(consumeInvoiceNotice('12', 'edit:12'), { notice: 'edit', clear: true });
  assert.deepEqual(consumeInvoiceNotice('12', 'anything:12'), { notice: null, clear: false });
});
