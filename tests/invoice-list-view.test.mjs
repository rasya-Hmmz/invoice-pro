import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyListView, readListView, returnScrollTop } from '../lib/invoice-list-view.ts';

test('Perlu ditagih mendahulukan jatuh tempo terlama tanpa mengubah urutan daftar utama', async () => {
  const { orderList } = await import('../lib/invoice-list-view.ts');
  const rows = [{ due_date: '2025-02-01' }, { due_date: '2025-01-01' }, { due_date: '2025-01-01' }];
  assert.deepEqual(orderList(rows, 'overdue'), [rows[1], rows[2], rows[0]]);
  assert.equal(orderList(rows, ''), rows);
  assert.equal(rows[0].due_date, '2025-02-01');
});

test('filter dan posisi kembali tersimpan per tab', () => {
  const stored = { query: 'Klien Élan', status: 'overdue', anchor: { id: 43, top: 168 } };
  assert.deepEqual(readListView(JSON.stringify(stored)), stored);
  assert.deepEqual(readListView('{broken'), emptyListView);
  assert.deepEqual(readListView(JSON.stringify({ query: 7, status: 'arbitrary', anchor: { id: -1, top: 20 } })), emptyListView);
  assert.equal(readListView(JSON.stringify({ query: 'a'.repeat(300), status: 'partial' })).query.length, 160);
});

test('posisi kembali menjaga baris dan menghormati header melekat', () => {
  assert.equal(returnScrollTop(640, 100, 200, 65), 540);
  assert.equal(returnScrollTop(100, 100, 12, 65), 135);
  assert.equal(returnScrollTop(1, 30, 200, 65), 0);
});
