import { createHash } from 'node:crypto';
import type { InvoiceWithItems } from '../types';

export class InvoiceEditConflict extends Error {}

export function invoiceEditVersion(invoice: InvoiceWithItems) {
  // Use an ordered projection of stored editable values, not second-resolution updated_at.
  return createHash('sha256').update(JSON.stringify([
    invoice.id, invoice.invoice_number, invoice.status, invoice.paid_date, invoice.price_approved_at ?? '', invoice.price_history, invoice.price_approved_by, invoice.price_revocations,
    invoice.sender_name, invoice.sender_address, invoice.sender_contact, invoice.sender_logo, invoice.payment_info,
    invoice.client_name, invoice.client_email, invoice.client_address, invoice.issue_date, invoice.due_date, invoice.notes,
    invoice.tax_rate, invoice.items.map(({ description, quantity, unit_price }) => [description, quantity, unit_price]),
    ...(invoice.sender_country_code || invoice.client_country_code ? [invoice.sender_country_code, invoice.client_country_code] : []),
  ])).digest('hex');
}
