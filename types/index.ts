export interface Invoice {
  id: number;
  invoice_number: string;
  sender_name?: string;
  sender_address?: string;
  sender_country_code?: string;
  client_country_code?: string;
  sender_contact?: string;
  sender_logo?: string;
  payment_info?: string;
  client_name: string;
  client_email?: string;
  client_address?: string;
  issue_date: string;
  due_date: string;
  paid_date?: string;
  revision_of?: string;
  price_approved_at?: string;
  canceled_at?: string;
  cancel_reason?: string;
  amount_paid?: number;
  balance_due?: number;
  notes?: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export type ClientContact = { client_name: string; client_email: string; client_address: string };

export interface InvoiceItem {
  id?: number;
  invoice_id?: number;
  description: string;
  quantity: number;
  unit_price: number;
  amount?: number;
  sort_order?: number;
}

export interface InvoicePayment { method?: string; reference?: string; id: number; amount: number; paid_date: string; voided_at?: string; void_reason?: string }

export type PriceSnapshot = { tax_rate: number; total: number; items: Pick<InvoiceItem, 'description' | 'quantity' | 'unit_price'>[] };
export interface InvoiceWithItems extends Invoice {
  price_history?: { before: PriceSnapshot; after: PriceSnapshot; reason: string; at: string; actor?: string }[];
  price_approved_by?: string;
  price_revocations?: { approved_at: string; approved_by: string; actor: string; at: string; reason: string; total: number }[];
  items: InvoiceItem[];
  payments?: InvoicePayment[];
}