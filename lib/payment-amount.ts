export const toMinor = (value: number) => Math.round(value * 100);
export const MAX_PAYMENT_MINOR = 99999999999999;

export function paymentAmounts(total: number, status: string, recordedMinor: number) {
  if (status === 'canceled' || status === 'archived') return { amount_paid: 0, balance_due: 0 };
  const totalMinor = toMinor(total);
  const paid = recordedMinor || (status === 'paid' ? totalMinor : 0);
  return { amount_paid: paid / 100, balance_due: Math.max(0, totalMinor - paid) / 100 };
}

export function isPartial(invoice: { status: string; amount_paid?: number; balance_due?: number }) {
  return invoice.status === 'sent' && (invoice.amount_paid ?? 0) > 0 && (invoice.balance_due ?? 0) > 0;
}