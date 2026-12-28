import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceActivity } from '../lib/invoice-activity.ts';

const at = day => `2025-01-0${day}T12:00:00.000Z`;
test('riwayat menggabungkan peristiwa tanpa menghilangkan persetujuan lama atau pembayaran dikoreksi', () => {
  const payment = { id: 1, paid_date: '2025-01-04', amount: 10, voided_at: at(6), void_reason: 'Ganda' };
  const events = invoiceActivity({ revision_of: 'A', created_at: '2025-01-01 09:00:00',
    price_history: [{ at: at(2), reason: 'Diskon' }],
    price_revocations: [{ approved_at: at(3), approved_by: 'Ani', at: at(4), actor: 'Budi', reason: 'Revisi' }],
    price_approved_at: at(5), payments: [payment], status: 'canceled', canceled_at: at(7) });
  assert.deepEqual(events.map(e => e.kind), ['revision','price','approval','revoke','payment','approval','correction','cancel']);
  assert.equal(events[2].actor, 'Ani');
  assert.equal(events[3].actor, 'Budi');
  assert.equal(events[4].payment, payment);
  assert.equal(events[6].reason, 'Ganda');
  assert.equal(events[4].time, undefined);
  assert.equal(events[5].actor, undefined);
});

test('tanggal tidak valid tidak menjadi waktu palsu; data lama tetap terlihat', () => {
  const events = invoiceActivity({ status: 'canceled', canceled_at: '2025-99-01', revision_of: 'A',
    payments: [{ paid_date: '2025-02-30' }, { paid_date: '2025-01-01' }] });
  assert.deepEqual(events.map(e => e.date), ['2025-01-01', undefined, undefined, undefined]);
  assert.ok(events.every(e => !e.time && !e.actor));
  assert.equal(invoiceActivity({status:'paid'})[0].kind, 'paid');
});
