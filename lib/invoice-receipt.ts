import { isCalendarDate } from './invoice-calendar';
import { toMinor } from './payment-amount';
import { getSender } from './sender-profile';
import type { InvoiceWithItems } from '../types';

export type InvoiceReceipt = {
  payments: { amount: number; paid_date: string; method?: string; reference?: string }[];
  invoiceNumber: string;
  paidDate: string;
  amountPaid: number;
  clientName: string;
  senderName: string;
  senderLogo: string;
};

type ReceiptSource = Pick<InvoiceWithItems, 'invoice_number' | 'client_name' | 'sender_name' | 'sender_logo' |
  'status' | 'total' | 'balance_due' | 'amount_paid' | 'paid_date' | 'payments'>;

export function invoiceReceipt(invoice: ReceiptSource): InvoiceReceipt | null {
  const total = toMinor(invoice.total);
  if (invoice.status !== 'paid' || !Number.isSafeInteger(total) || total <= 0 || (invoice.balance_due ?? 0) !== 0) return null;

  let received = 0;
  let latest = '';
  if (invoice.payments?.length) {
    for (const payment of invoice.payments) {
      if (payment.voided_at) continue;
      const amount = toMinor(payment.amount);
      if (!Number.isSafeInteger(amount) || amount <= 0 || !isCalendarDate(payment.paid_date)) return null;
      received += amount;
      if (received > total) return null;
      if (payment.paid_date > latest) latest = payment.paid_date;
    }
  } else {
    // Older paid invoices have a recorded settlement date but no ledger.
    received = toMinor(invoice.amount_paid ?? invoice.total);
    latest = invoice.paid_date ?? '';
  }
  if (received !== total || !isCalendarDate(latest)) return null;

  const { sender_name, sender_logo } = getSender(invoice);
  return {
    payments: (invoice.payments ?? []).filter(entry => !entry.voided_at).map(({ amount, paid_date, method, reference }) => ({
      amount, paid_date, ...(method && { method }), ...(reference && { reference }),
    })),
    invoiceNumber: invoice.invoice_number,
    paidDate: latest,
    amountPaid: received / 100,
    clientName: invoice.client_name,
    senderName: sender_name,
    senderLogo: sender_logo,
  };
}
