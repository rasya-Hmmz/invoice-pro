'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import Link from 'next/link';
import PaymentReminder, { type ReminderHandle } from './PaymentReminder';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { MAX_HISTORY_REASON } from '@/lib/invoice-history';
import { formatInvoiceDate, formatMoney } from '@/lib/invoice-format';
import type { InvoiceWithItems } from '@/types';

type Action = 'sent' | 'canceled' | 'archived' | 'revision' | 'approve_price' | 'revoke_price';
const titles = { sent: 'Tandai terkirim', canceled: 'Batalkan invoice', archived: 'Arsipkan draf', revision: 'Buat revisi', approve_price: 'Setujui harga', revoke_price: 'Batalkan persetujuan harga' };

export default function InvoiceLifecycle({ invoice, onSaved, reminder, version, canApprove }: { invoice: InvoiceWithItems; onSaved: (invoice: InvoiceWithItems, version?: string) => void; reminder?: string | null; version?: string; canApprove: boolean }) {
  const { request: invoiceFetch, id: account } = useInvoiceWorkspace();
  const editable = invoice.status === 'draft' && !invoice.price_approved_at;
  const router = useRouter();
  const menu = useRef<HTMLDetailsElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reminderDialog = useRef<ReminderHandle>(null);
  const busy = useRef(false);
  const [action, setAction] = useState<Action>('sent');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const canCancel = invoice.status === 'sent' && !invoice.amount_paid;
  const canRevise = canCancel || invoice.status === 'canceled';
  const needsReason = action === 'canceled' || action === 'archived' || action === 'revoke_price';
  const review = action === 'approve_price' || action === 'sent';

  function open(next: Action) {
    if (menu.current) menu.current.open = false;
    setAction(next);
    setReason('');
    setError('');
    dialog.current?.showModal();
    dialog.current?.querySelector('h2')?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      const endpoint = `/api/invoices/${invoice.id}${action === 'revision' ? '/revision' : ''}`;
      const response = await invoiceFetch(endpoint, action === 'revision' ? { method: 'POST' } : {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', ...(version ? { 'If-Invoice-Version': version } : {}) },
        body: JSON.stringify(action === 'approve_price' ? { action } : action === 'revoke_price' ? { action, reason } : needsReason ? { status: action, reason } : { status: action }),
      });
      const record = await response.json() as InvoiceWithItems & { error?: string };
      if (!response.ok || !record.id) throw new Error(record.error || 'Perubahan belum tersimpan.');
      dialog.current?.close();
      if (action === 'revision') router.push(`/invoices/${record.id}/edit`);
      else onSaved(record, response.headers.get('Invoice-Edit-Version') ?? undefined);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Perubahan belum tersimpan. Coba lagi.'); }
    finally { busy.current = false; setPending(false); }
  }

  return <>
    {editable && canApprove && <button type="button" className="invoice-button lifecycle-send" disabled={!version} onClick={() => open('approve_price')}>Setujui harga</button>}
    {invoice.status === 'draft' && (account === 'local' || invoice.price_approved_at) && <button type="button" className="invoice-button lifecycle-send" onClick={() => open('sent')}>Tandai terkirim</button>}
    <details ref={menu} className="invoice-action-menu" onKeyDown={event => {
      if (event.key === 'Escape' && menu.current?.open) { menu.current.open = false; menu.current.querySelector('summary')?.focus(); }
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
      <summary className="invoice-button">Lainnya <span aria-hidden="true">▾</span></summary>
      <div className="invoice-action-options">
        {reminder && <button className="reminder-action" type="button" onClick={() => {
          if (menu.current) menu.current.open = false;
          reminderDialog.current?.open();
        }}>Salin pengingat</button>}
        {canApprove && invoice.status === 'draft' && invoice.price_approved_at && <button type="button" disabled={!version} onClick={() => open('revoke_price')}>{titles.revoke_price}</button>}
        {editable && <Link href={`/invoices/${invoice.id}/edit`}>Edit draf</Link>}
        <Link href={`/invoices/${invoice.id}/duplicate`}>Duplikat</Link>
        {canRevise && <button onClick={() => open('revision')} type="button">Buat revisi</button>}
        {canCancel && <button onClick={() => open('canceled')} type="button">Batalkan invoice</button>}
        {editable && <button onClick={() => open('archived')} type="button">Arsipkan draf</button>}
      </div>
    </details>
    {reminder && <PaymentReminder template={reminder} ref={reminderDialog} onClose={() => menu.current?.querySelector('summary')?.focus()} />}
    <dialog ref={dialog} className="invoice-dialog" aria-labelledby="lifecycle-title" onCancel={event => { if (pending) event.preventDefault(); }}>
      <h2 id="lifecycle-title" tabIndex={-1}>{titles[action]}?</h2>
      <p>{action === 'sent' ? 'Pilih ini hanya kalau invoice sudah dikirim ke pelanggan. Aplikasi tidak mengirim pesan. Setelah ditandai terkirim, isi invoice dikunci.' : action === 'revision'
        ? 'Buat draf pengganti dengan nomor baru. Invoice asal tidak diubah. Cek rincian dan tanggal, lalu batalkan invoice asal sebelum mengirim revisi.'
        : action === 'approve_price' ? 'Periksa harga dan total. Setelah disetujui, draf tidak bisa diedit atau diarsipkan. Batalkan persetujuan jika perlu mengedit.'
        : action === 'revoke_price' ? 'Harga tetap sama. Draf bisa diedit kembali dan harus disetujui ulang sebelum dikirim. Alasan pembatalan akan tersimpan.'
        : action === 'archived' ? 'Draf dan alasannya tetap tersimpan. Draf tidak bisa diedit atau dikirim lagi. Buat duplikat jika perlu.'
        : 'Invoice dan alasannya tetap tersimpan. Tagihan ini tidak lagi masuk sisa pembayaran.'}</p>
      {review && <section className="invoice-review" aria-label="Tinjauan akhir invoice">
        <p><strong>{invoice.invoice_number}</strong><br />Pelanggan: {invoice.client_name}<br />Jatuh tempo: {formatInvoiceDate(invoice.due_date)}</p>
        <ul aria-label="Rincian tagihan">
          {invoice.items.map((item, index) => <li key={index}>
            {item.description}<br />{item.quantity} × {formatMoney(item.unit_price)}{item.amount != null && ` = ${formatMoney(item.amount)}`}
          </li>)}
        </ul>
        <p>Subtotal: {formatMoney(invoice.subtotal)}<br />Pajak ({Number((invoice.tax_rate * 100).toFixed(4))}%): {formatMoney(invoice.tax_amount)}<br />
          <strong>Total: {formatMoney(invoice.total)}</strong></p>
        <p>Tujuan pembayaran: {invoice.payment_info?.trim() || 'Belum diisi'}</p>
      </section>}
      <form onSubmit={submit} className="invoice-form payment-form">
        {needsReason && <label>Alasan {action === 'archived' ? 'pengarsipan' : 'pembatalan'} <textarea name="reason" rows={2} required maxLength={MAX_HISTORY_REASON} value={reason} disabled={pending} onChange={event => setReason(event.target.value)} /></label>}
        {error && <p className="invoice-error" role="alert">{error}</p>}
        <div className="document-actions">
          {review && editable && !pending && <Link className="invoice-button" href={`/invoices/${invoice.id}/edit`} onClick={() => dialog.current?.close()}>Edit draf</Link>}
          <button type="button" className="invoice-button" disabled={pending} onClick={() => dialog.current?.close()}>Kembali</button>
          <button type="submit" className={`invoice-button ${needsReason ? 'danger' : 'primary'}`} disabled={pending || (needsReason && !reason.trim())}>{pending ? 'Menyimpan…' : titles[action]}</button>
        </div>
      </form>
    </dialog>
  </>;
}
