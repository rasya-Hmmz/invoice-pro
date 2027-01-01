import { formatMoney, formatInvoiceDate } from '@/lib/invoice-format';
import type { InvoiceItem, InvoicePayment } from '@/types';
import PaperPayments from './PaperPayments';
import type { SenderProfile } from '@/lib/sender-profile';
import SenderLogo from './SenderLogo';

const decimals = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

interface PaperProps {
  payments?: InvoicePayment[];
  simulation?: boolean;
  number?: string;
  sender: SenderProfile;
  senderCountry?: string;
  clientCountry?: string;
  payment?: string;
  client: string;
  email?: string;
  address?: string;
  issued: string;
  due: string;
  notes?: string;
  items: InvoiceItem[];
  subtotal: number;
  tax: number;
  taxRate: number;
  total: number;
  received?: number;
  balance?: number;
  canceled?: boolean;
  archived?: boolean;
  revisionOf?: string;
}

export default function InvoicePaper({ payments, simulation, number, sender, senderCountry, clientCountry, payment, client, email, address, issued, due, notes, items, subtotal, tax, taxRate, total, received, balance, canceled, archived, revisionOf }: PaperProps) {
  return (
    <article className="invoice-paper" aria-label="Dokumen invoice">
      <header className="paper-heading">
        <div>
          <h2>Invoice</h2>
          <p className="paper-number">{number || 'Nomor dibuat saat disimpan'}{simulation && <strong> · SIMULASI</strong>}</p>
          {canceled && <p className="paper-canceled">DIBATALKAN — JANGAN BAYAR</p>}
          {archived && <p className="paper-canceled">DRAF DIARSIPKAN — JANGAN BAYAR</p>}
          {revisionOf && <p className="paper-number">Revisi dari {revisionOf}</p>}
        </div>
        <dl className="paper-dates">
          <div><dt>Tanggal terbit</dt><dd><time dateTime={issued || undefined}>{formatInvoiceDate(issued)}</time></dd></div>
          <div><dt>Jatuh tempo</dt><dd><time dateTime={due || undefined}>{formatInvoiceDate(due)}</time></dd></div>
        </dl>
      </header>
      <div className="paper-parties">
        {(senderCountry || sender.sender_name || sender.sender_logo || sender.sender_address || sender.sender_contact) && <div className="paper-sender">
          {sender.sender_logo && <SenderLogo src={sender.sender_logo} />}
          <p className="paper-label">Pengirim</p>
          {sender.sender_name && <p className="paper-name">{sender.sender_name}</p>}
          {sender.sender_address && <p className="paper-muted paper-copy">{sender.sender_address}</p>}
          {senderCountry && <p className="paper-muted">Negara: {senderCountry}</p>}
          {sender.sender_contact && <p className="paper-muted paper-copy">{sender.sender_contact}</p>}
        </div>}
        <div>
          <p className="paper-label">Ditagihkan kepada</p>
          <p suppressHydrationWarning={simulation} className="paper-name">{client.trim() || '—'}</p>
          {email && <p className="paper-muted">{email}</p>}
          {address && <p className="paper-muted paper-copy">{address}</p>}
          {clientCountry && <p className="paper-muted">Negara: {clientCountry}</p>}
        </div>
      </div>
      <div className="paper-table-wrap"><table className="paper-table" aria-label="Rincian tagihan">
        <thead><tr><th scope="col">Barang / jasa</th><th scope="col" aria-label="Kuantitas"><span className="paper-qty-full">Kuantitas</span><span aria-hidden="true" className="paper-qty-short">Jml.</span></th><th scope="col">Harga satuan</th><th scope="col">Jumlah</th></tr></thead>
        <tbody>{items.length ? items.map((item, index) => (
          <tr key={item.id ?? index}>
            <td suppressHydrationWarning={simulation}>{item.description || '—'}</td>
            <td suppressHydrationWarning={simulation}>{decimals.format(item.quantity)}</td>
            <td suppressHydrationWarning={simulation}>{formatMoney(item.unit_price)}</td>
            <td suppressHydrationWarning={simulation}>{formatMoney(item.amount ?? item.quantity * item.unit_price)}</td>
          </tr>
        )) : <tr><td colSpan={4} className="paper-muted">Belum ada barang atau jasa.</td></tr>}</tbody>
      </table></div>
      <div className="paper-settlement">
        <dl className="paper-totals">
          <div><dt>Subtotal</dt><dd suppressHydrationWarning={simulation}>{formatMoney(subtotal)}</dd></div>
          <div><dt>Pajak ({decimals.format(taxRate * 100)}%)</dt><dd>{formatMoney(tax)}</dd></div>
          <div className="paper-total"><dt>Total tagihan (IDR)</dt><dd suppressHydrationWarning={simulation}>{formatMoney(total)}</dd></div>
          {received !== undefined && balance !== undefined && <>
            <div><dt>Sudah dibayar</dt><dd>{formatMoney(received)}</dd></div>
            <div className="paper-balance"><dt>Sisa tagihan</dt><dd suppressHydrationWarning={simulation}>{formatMoney(balance)}</dd></div>
          </>}
        </dl>
        {payment?.trim() && <section className="paper-payment"><h3 className="paper-label">Informasi pembayaran</h3><p className="paper-copy">{payment}</p></section>}
      </div>
      {payments && <PaperPayments payments={payments} />}
      {notes?.trim() && <section className="paper-notes"><h3 className="paper-label">Catatan</h3><p className="paper-copy">{notes}</p></section>}
    </article>
  );
}
