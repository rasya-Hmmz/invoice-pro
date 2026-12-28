import type { InvoiceWithItems, InvoicePayment, PriceSnapshot } from '../types';

type Activity = {
  kind: 'revision' | 'price' | 'approval' | 'revoke' | 'payment' | 'correction' | 'cancel' | 'archive' | 'paid';
  date?: string;
  time?: string;
  actor?: string;
  reason?: string;
  amount?: number;
  payment?: InvoicePayment;
  before?: PriceSnapshot;
  after?: PriceSnapshot;
};

// SQLite and PostgreSQL store creation time as UTC without a suffix.
function when(value?: string): Pick<Activity, 'date' | 'time'> {
  if (!value) return {};
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return {};
  if (value === date) return { date };
  const match = value.match(/^\d{4}-\d{2}-\d{2}(?:T(\d{2}:\d{2}:\d{2}(?:\.\d{3})?)Z| (\d{2}:\d{2}:\d{2}))$/);
  const time = match?.[1] ?? match?.[2];
  return time && Number.isFinite(Date.parse(`${date}T${time}Z`)) && !time.startsWith('24:') ? { date, time } : {};
}

export function invoiceActivity(invoice: InvoiceWithItems) {
  const events: Activity[] = [];
  if (invoice.revision_of) events.push({ kind: 'revision', ...when(invoice.created_at) });
  for (const { at, actor, reason, before, after } of invoice.price_history ?? []) {
    events.push({ kind: 'price', ...when(at), actor, reason, before, after });
  }
  for (const event of invoice.price_revocations ?? []) {
    events.push({ kind: 'approval', ...when(event.approved_at), actor: event.approved_by, amount: event.total });
    events.push({ kind: 'revoke', ...when(event.at), actor: event.actor, reason: event.reason, amount: event.total });
  }
  if (invoice.price_approved_at || invoice.price_approved_by) {
    events.push({ kind: 'approval', ...when(invoice.price_approved_at), actor: invoice.price_approved_by, amount: invoice.total });
  }
  for (const payment of invoice.payments ?? []) {
    events.push({ kind: 'payment', ...when(payment.paid_date), payment, amount: payment.amount });
    if (payment.voided_at) events.push({ kind: 'correction', ...when(payment.voided_at), amount: payment.amount, reason: payment.void_reason });
  }
  if (invoice.status === 'paid' && !invoice.payments?.length) events.push({ kind: 'paid', ...when(invoice.paid_date) });
  if (invoice.status === 'canceled' || invoice.status === 'archived') {
    events.push({ kind: invoice.status === 'archived' ? 'archive' : 'cancel', ...when(invoice.canceled_at), reason: invoice.cancel_reason });
  }
  // Unknown times follow timed events on the same day; missing dates come last.
  const key = (event: Activity) => `${event.date ?? '~'} ${event.time ?? '~'}`;
  return events.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}
