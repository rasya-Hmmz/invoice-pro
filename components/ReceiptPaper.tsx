import { formatInvoiceDate, formatMoney } from '@/lib/invoice-format';
import type { InvoiceReceipt } from '@/lib/invoice-receipt';
import SenderLogo from './SenderLogo';
import PaperPayments from './PaperPayments';

export default function ReceiptPaper({ receipt }: { receipt: InvoiceReceipt }) {
  return <article className="invoice-paper" aria-label="Dokumen kuitansi">
    <header className="paper-heading">
      <div><h2>Kuitansi</h2><p className="paper-number">Invoice {receipt.invoiceNumber}</p></div>
      <dl className="paper-dates">
        <div><dt>Tanggal pelunasan</dt><dd><time dateTime={receipt.paidDate}>{formatInvoiceDate(receipt.paidDate)}</time></dd></div>
      </dl>
    </header>
    <div className="paper-parties">
      <div className="paper-sender">
        {receipt.senderLogo && <SenderLogo src={receipt.senderLogo} />}
        <p className="paper-label">Penerima pembayaran</p>
        <p className="paper-name">{receipt.senderName || '—'}</p>
      </div>
      <div><p className="paper-label">Diterima dari</p><p className="paper-name">{receipt.clientName || '—'}</p></div>
    </div>
    <p>Pembayaran untuk invoice ini telah diterima lunas.</p>
    <PaperPayments payments={receipt.payments} />
    <div className="paper-settlement">
      <dl className="paper-totals">
        <div className="paper-total"><dt>Total diterima</dt><dd>{formatMoney(receipt.amountPaid)}</dd></div>
      </dl>
    </div>
  </article>;
}
