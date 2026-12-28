import type { Invoice } from '../types';
import { toMinor } from './payment-amount';

type Customer = {
  name: string;
  email: string;
  address: string;
  country: string;
  invoices: Invoice[];
};

// Without a customer ID, never join records on name or a partial match.
export function customerDirectory(invoices: Invoice[]) {
  const customers = new Map<string, Customer>();
  for (const invoice of invoices) {
    const name = invoice.client_name.trim();
    if (!name) continue;
    const email = invoice.client_email?.trim() ?? '';
    const address = invoice.client_address?.trim() ?? '';
    const country = invoice.client_country_code?.trim() ?? '';
    const key = email ? JSON.stringify([name, email, address, country]) : `invoice:${invoice.id}`;
    const customer = customers.get(key);
    if (customer) customer.invoices.push(invoice);
    else customers.set(key, { name, email, address, country, invoices: [invoice] });
  }
  return [...customers.values()].map(customer => ({
    ...customer,
    balance: customer.invoices.reduce((total, invoice) =>
      total + (invoice.status === 'sent' ? toMinor(invoice.balance_due ?? invoice.total) : 0), 0) / 100,
  }));
}
