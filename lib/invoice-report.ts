import { statement } from './invoice-query';
import { isCalendarDate } from './invoice-calendar';
import { statusLabel } from './invoice-format';
import type { ReportKind } from './report-options';
import type { Invoice } from '../types';

const columns = ['Nomor invoice', 'Klien', 'Tanggal terbit', 'Jatuh tempo', 'Tanggal pembayaran', 'Status', 'Subtotal (IDR)', 'Pajak (IDR)', 'Total (IDR)'];
type ReportRow = Pick<Invoice, 'invoice_number' | 'client_name' | 'issue_date' | 'due_date' | 'paid_date' | 'status' | 'subtotal' | 'tax_amount' | 'total'>;

function csvText(value: string) {
  // Spreadsheet programs can interpret an otherwise correctly quoted cell as a formula.
  const safe = /^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－])/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function amount(value: number) { return Number.isFinite(value) ? value.toFixed(2) : ''; }

function csvReport(headers: string[], lines: string[]) {
  return { csv: `\uFEFF${[headers.join(','), ...lines].join('\r\n')}\r\n`, count: lines.length };
}

async function receivedReport(month: string) {
  const begin = `${month}-01`, end = `${month}-31`;
  const rows = (await statement(`SELECT i.id AS invoice_id, p.id AS payment_id, i.invoice_number, i.client_name, i.issue_date,
    p.paid_date, p.amount_minor / 100.0 AS received
    FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.voided_at='' AND p.paid_date BETWEEN ? AND ?
    UNION ALL
    SELECT i.id, 0, i.invoice_number, i.client_name, i.issue_date, i.paid_date, i.total
    FROM invoices i WHERE i.status='paid' AND i.paid_date BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM invoice_payments WHERE invoice_id=i.id)
    ORDER BY paid_date, invoice_id, payment_id`).all(begin, end, begin, end)) as (Pick<ReportRow, 'invoice_number' | 'client_name' | 'issue_date' | 'paid_date'> & { received: number })[];
  const lines = rows.filter(row => isCalendarDate(row.paid_date)).map(row => [
    ...[row.invoice_number, row.client_name, row.issue_date, row.paid_date ?? ''].map(csvText), amount(row.received),
  ].join(','));
  return csvReport(['Nomor invoice', 'Klien', 'Tanggal terbit', 'Tanggal pembayaran', 'Pembayaran diterima (IDR)'], lines);
}

export async function invoiceReport(kind: ReportKind, month: string) {
  if (kind === 'paid') return receivedReport(month);
  const rows = (await statement(`SELECT invoice_number, client_name, issue_date, due_date, paid_date, status, subtotal, tax_amount, total,
    EXISTS (SELECT 1 FROM invoice_payments WHERE invoice_id=invoices.id AND voided_at='') AS has_payments
    FROM invoices WHERE status IN ('sent', 'paid', 'canceled') AND issue_date BETWEEN ? AND ? ORDER BY issue_date, id`)
    .all(`${month}-01`, `${month}-31`) as (ReportRow & { has_payments: number })[]).filter(row => isCalendarDate(row.issue_date));
  const lines = rows.map(row => [
    ...[row.invoice_number, row.client_name, row.issue_date, row.due_date, row.paid_date ?? '', row.status === 'sent' && row.has_payments ? 'Dibayar sebagian' : statusLabel[row.status]].map(csvText),
    amount(row.subtotal), amount(row.tax_amount), amount(row.total),
  ].join(','));
  return csvReport(columns, lines);
}
