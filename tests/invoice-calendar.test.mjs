import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOverdue, localDate } from '../lib/invoice-calendar.ts';

test('hanya invoice terkirim dengan tanggal sebelum hari ini yang lewat jatuh tempo', () => {
  const today = '2026-12-06';
  for (const [status, due_date, expected] of [
    ['sent', '2026-12-05', true], ['sent', today, false], ['sent', '2026-12-07', false],
    ['paid', '2026-12-05', false], ['draft', '2026-12-05', false],
    ['sent', '', false], ['sent', '2026-02-30', false],
  ]) assert.equal(isOverdue({ status, due_date, total: 100 }, today), expected);
  assert.equal(isOverdue({ status: 'sent', due_date: '2026-12-05', total: 100 }, ''), false);
});

test('tanggal lokal memakai komponen tanggal perangkat', () => {
  assert.equal(localDate(new Date(2026, 0, 2, 0, 5)), '2026-01-02');
});

test('antrean penagihan hanya memuat sisa positif', () => {
  const row = { status: 'sent', due_date: '2026-12-05', total: 100 };
  const rows = [row, { ...row, balance_due: 0 }, { ...row, total: 0 }];
  assert.deepEqual(rows.filter(item => isOverdue(item, '2026-12-06')), [row]);
});
