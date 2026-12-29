export const formatMoney = new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format;

const invoiceDate = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function formatInvoiceDate(value?: string) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? '—' : invoiceDate.format(date);
}

export const statusLabel: Record<string, string> = { draft: 'Draf', sent: 'Terkirim', paid: 'Lunas', canceled: 'Dibatalkan', archived: 'Diarsipkan' };

export function paymentReminder(invoice: { client_name: string; invoice_number: string; total: number; balance_due?: number; due_date: string; status: string }) {
  if (invoice.status !== 'sent' || (invoice.balance_due ?? invoice.total) <= 0) return null;
  const client = invoice.client_name.trim().replace(/\s+/g, ' ');
  return [
    client ? `Halo ${client},` : 'Halo,',
    '',
    `Kami ingin mengingatkan pembayaran invoice ${invoice.invoice_number}.`,
    `${invoice.balance_due !== undefined && invoice.balance_due < invoice.total ? 'Sisa tagihan' : 'Total tagihan'}: ${formatMoney(invoice.balance_due ?? invoice.total)}`,
    `Jatuh tempo: ${formatInvoiceDate(invoice.due_date)}`,
    '',
    'Jika pembayaran sudah dilakukan, mohon abaikan pesan ini. Terima kasih.',
  ].join('\n');
}
