import { formatInvoiceDate, formatMoney } from '@/lib/invoice-format';
import type { InvoiceReceipt } from '@/lib/invoice-receipt';

export default function PaperPayments({ payments }: { payments: InvoiceReceipt['payments'] }) {
  const active = payments.filter(entry => !('voided_at' in entry && entry.voided_at));
  if (!active.length) return null;
  return <section className="paper-payments">
    <h3 className="paper-label">Rincian pembayaran</h3>
    {active.map(({ amount, paid_date, method, reference }, index) => <div key={index}>
      <time dateTime={paid_date}>{formatInvoiceDate(paid_date)}</time>
      <strong>{formatMoney(amount)}</strong>
      {(method || reference) && <p>{method}{method && reference && ' · '}{reference && `Referensi: ${reference}`}</p>}
    </div>)}
  </section>;
}
