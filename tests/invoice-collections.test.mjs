import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { orderList, readListView } from '../lib/invoice-list-view.ts';

registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.includes('/lib/') && /^\.\/[\w-]+$/.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });

const invoice = (due_date, fields = {}) => ({ status: 'sent', due_date, total: 100, ...fields });

test('collection separates today from the next seven calendar days and sums only open balances', async () => {
  const { collectionGroup, collectionSummary } = await import('../lib/invoice-collections.ts');
  const today = '2028-02-28';
  const rows = [invoice(today, { balance_due: 25.15 }), invoice('2028-02-29', { balance_due: 0.1 }), invoice('2028-03-06', { balance_due: 0.2 }),
    invoice('2028-03-07'), invoice(today, { status: 'draft' }), invoice(today, { status: 'paid' }), invoice(today, { status: 'canceled' }),
    invoice(today, { status: 'archived' }), invoice(today, { balance_due: 0 }), invoice('2028-02-27'), invoice('2028-02-30')];
  assert.deepEqual(rows.map(row => collectionGroup(row, today)), ['due_today', 'due_week', 'due_week', 'aging_current', null, null, null, null, null, 'aging_1_30', 'aging_undated']);
  const summary = collectionSummary(rows, today);
  assert.deepEqual(summary.due_now, { count: 1, minor: 10000 });
  assert.deepEqual(summary.due_today, { count: 1, minor: 2515 });
  assert.deepEqual(summary.due_week, { count: 2, minor: 30 });
  assert.equal(collectionGroup(rows[0], ''), null);
});

test('aging groups split exactly at 30, 60 and 90 days and remain usable as saved list filters', async () => {
  const { collectionGroup, collectionSummary, matchesCollection } = await import('../lib/invoice-collections.ts');
  const today = '2026-05-01';
  const rows = ['2026-05-01', '2026-04-30', '2026-04-01', '2026-03-31', '2026-03-02', '2026-03-01', '2026-01-31', '2026-01-30'].map(due => invoice(due));
  assert.deepEqual(rows.map(row => collectionGroup(row, today)), ['due_today', 'aging_1_30', 'aging_1_30', 'aging_31_60', 'aging_31_60', 'aging_61_90', 'aging_61_90', 'aging_91_plus']);
  assert.deepEqual(collectionSummary(rows, today).aging_current, { count: 1, minor: 10000 });
  assert.deepEqual(rows.filter(row => matchesCollection(row, today, 'aging_current')), [rows[0]]);
  assert.deepEqual(rows.filter(row => matchesCollection(row, today, 'aging_31_60')), rows.slice(3, 5));
  assert.equal(readListView('{"status":"aging_31_60"}').status, 'aging_31_60');
  assert.deepEqual(orderList(rows.slice(3, 5), 'aging_31_60'), rows.slice(3, 5).reverse());
});
