import test from 'node:test';
import assert from 'node:assert/strict';

import { registerHooks } from 'node:module';

// Resolve the same extensionless relative imports as the Next.js bundler.
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/lib/invoice-receipt.ts') && specifier.startsWith('./')) {
    return next(`${specifier}.ts`, context);
  }
  return next(specifier, context);
} });
const { invoiceReceipt } = await import('../lib/invoice-receipt.ts');
hooks.deregister();

const invoice = {
  invoice_number: 'INV-001',
  status: 'paid',
  total: 100.01,
  balance_due: 0,
  amount_paid: 100.01,
  paid_date: '2026-06-04',
  issue_date: '2026-06-01',
  due_date: '2026-06-09',
  sender_name: 'Studio saat invoice diterbitkan',
  client_name: 'Klien pada invoice',
};

test('only a fully settled invoice can issue a receipt', () => {
  assert.ok(invoiceReceipt(invoice));
  for (const status of ['draft', 'sent', 'canceled']) {
    assert.equal(invoiceReceipt({ ...invoice, status }), null);
  }
  assert.equal(invoiceReceipt({ ...invoice, balance_due: 50 }), null);
  assert.equal(invoiceReceipt({ ...invoice, amount_paid: 50 }), null);
});

test('a legacy paid invoice needs a real payment date and a positive amount', () => {
  assert.equal(invoiceReceipt(invoice)?.paidDate, '2026-06-04');
  for (const paid_date of [undefined, '', '2026-02-30']) {
    assert.equal(invoiceReceipt({ ...invoice, paid_date }), null);
  }
  assert.equal(invoiceReceipt({ ...invoice, total: 0, amount_paid: 0 }), null);
});

test('receipt includes the sum and latest date of active ledger entries only', () => {
  const payments = [
    { id: 3, amount: 40.02, paid_date: '2026-06-04' },
    { id: 4, amount: 59.99, paid_date: '2026-06-02' },
    { id: 1, amount: 100.01, paid_date: '2026-06-10', voided_at: '2026-06-11T01:01:00Z' },
  ];
  const receipt = invoiceReceipt({ ...invoice, payments });
  assert.equal(receipt?.amountPaid, 100.01);
  assert.equal(receipt?.paidDate, '2026-06-04');
  assert.deepEqual(receipt?.payments, payments.slice(0, 2).map(({ amount, paid_date }) => ({ amount, paid_date })));
  assert.equal(invoiceReceipt({ ...invoice, payments: payments.slice(1) }), null);
  assert.equal(invoiceReceipt({ ...invoice, payments: payments.slice(2) }), null);
});
