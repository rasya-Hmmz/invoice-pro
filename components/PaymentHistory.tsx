'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useRef, useState } from 'react';
import { MAX_HISTORY_REASON } from '@/lib/invoice-history';
import { invoiceActivity } from '@/lib/invoice-activity';

const labels = {
  revision: 'Revisi dari', price: 'Perubahan harga', approval: 'Harga disetujui',
  revoke: 'Persetujuan harga dibatalkan', payment: 'Pembayaran', correction: 'Koreksi pembayaran',
  cancel: 'Invoice dibatalkan', archive: 'Draf diarsipkan', paid: 'Invoice lunas',
};
import { formatInvoiceDate, formatMoney } from '@/lib/invoice-format';
import type { InvoicePayment, InvoiceWithItems } from '@/types';
import styles from './InvoiceInteraction.module.css';

export default function PaymentHistory({ invoice, onSaved }: { invoice: InvoiceWithItems; onSaved: (invoice: InvoiceWithItems) => void }) {
  const { request: invoiceFetch } = useInvoiceWorkspace();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [selected, setSelected] = useState<InvoicePayment | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const events = invoiceActivity(invoice);

  async function correct() {
    if (!selected || !reason.trim() || busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const result = await invoiceFetch(`/api/invoices/${invoice.id}/payments/${selected.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
      const record = await result.json() as InvoiceWithItems & { error?: string };
      if (!result.ok || record.id !== invoice.id) throw new Error(record.error || 'Pembayaran belum bisa dikoreksi.');
      dialog.current?.close();
      onSaved(record);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Pembayaran belum bisa dikoreksi.'); }
    finally { busy.current = false; setPending(false); }
  }

  return <details className={`invoice-section invoice-extra payment-history ${styles.history}`}>
    <summary>Riwayat aktivitas <small>{events.length} aktivitas</small></summary>
    {!events.length && <p>Belum ada aktivitas tercatat.</p>}
    <ul>{events.map((event, index) => {
      const { payment, date, time } = event;
      return <li key={index}>
      {date ? <time dateTime={time ? `${date}T${time}Z` : date}>{formatInvoiceDate(date)}{time && ` · ${time} UTC`}</time> : <span>Tanggal tidak tercatat</span>}
      <strong>{labels[event.kind]} {event.kind === 'revision' && invoice.revision_of}{event.amount != null && ` · ${formatMoney(event.amount)}`}</strong>
      {payment && (payment.voided_at ? <span className="payment-void-label">Dikoreksi</span> : <button type="button" className="invoice-button subtle" aria-label={`Koreksi pembayaran ${formatMoney(payment.amount)} pada ${formatInvoiceDate(payment.paid_date)}`}
        onClick={() => { setSelected(payment); setError(''); setReason(''); dialog.current?.showModal(); }}>Koreksi</button>)}
      {(event.actor || event.reason) && <p className="payment-void-note">{[event.actor, event.reason].filter(Boolean).join(' · ')}</p>}
      {event.before && event.after && <div className="payment-void-note">{[event.before, event.after].map((snapshot, side) => <div key={side}>
        <strong>{side ? 'Sesudah' : 'Sebelum'}: {formatMoney(snapshot.total)} · Pajak {Number((snapshot.tax_rate * 100).toFixed(4))}%</strong>
        {snapshot.items.map((item, i) => <p key={i}>{item.description} · {item.quantity} × {formatMoney(item.unit_price)}</p>)}
      </div>)}</div>}
      </li>;
    })}</ul>
    <dialog ref={dialog} className="invoice-dialog" aria-labelledby="remove-payment-title" onCancel={event => { if (pending) event.preventDefault(); }}>
      <h2 id="remove-payment-title">Koreksi catatan pembayaran?</h2>
      {selected && <p>{formatMoney(selected.amount)} · {formatInvoiceDate(selected.paid_date)}. Entri tetap terlihat di riwayat, tapi tidak lagi dihitung. Ini bukan pengembalian uang.</p>}
      <div className="invoice-form payment-form"><label>Alasan koreksi <textarea name="reason" rows={2} maxLength={MAX_HISTORY_REASON} value={reason} disabled={pending} onChange={event => setReason(event.target.value)} /></label></div>
      {error && <p className="invoice-error" role="alert">{error}</p>}
      <div className="document-actions">
        <button type="button" className="invoice-button" autoFocus disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
        <button type="button" className="invoice-button danger" disabled={pending || !reason.trim()} onClick={() => void correct()}>{pending ? 'Menyimpan…' : 'Simpan koreksi'}</button>
      </div>
    </dialog>
  </details>;
}
