'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useRef, useState, type FormEvent } from 'react';
import { localDate } from '@/lib/invoice-calendar';
import { formatMoney } from '@/lib/invoice-format';
import type { InvoiceWithItems } from '@/types';

export default function RecordPayment({ invoice, onSaved }: { invoice: InvoiceWithItems; onSaved: (record: InvoiceWithItems) => void }) {
  const { request: invoiceFetch } = useInvoiceWorkspace();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const requestKey = useRef('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const alreadyPaid = invoice.status === 'paid';
  const remaining = invoice.balance_due ?? invoice.total;
  const canRecord = invoice.status === 'sent' && remaining > 0;

  function open() {
    setDate(invoice.paid_date || localDate(new Date()));
    setAmount(String(remaining));
    dialog.current?.querySelector('form')?.reset();
    requestKey.current = '';
    setError('');
    // Let the amount and date be read before a phone opens its keyboard or picker.
    title.current?.setAttribute('autofocus', '');
    dialog.current?.showModal();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !date) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (canRecord && !requestKey.current && typeof crypto.randomUUID === 'function') requestKey.current = crypto.randomUUID();
      const response = await invoiceFetch(`/api/invoices/${invoice.id}${canRecord ? '/payments' : ''}`, {
        method: canRecord ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(canRecord ? {
          amount: Number(amount), paid_date: date, request_key: requestKey.current || undefined,
          method: event.currentTarget.methodInput.value, reference: event.currentTarget.reference.value,
        } : { status: 'paid', paid_date: date }),
      });
      const record = await response.json() as InvoiceWithItems & { error?: string };
      if (!response.ok || record.id !== invoice.id) {
        setError(record.error ?? 'Pembayaran belum tercatat. Coba lagi.');
        return;
      }
      dialog.current?.close();
      onSaved(record);
    } catch { setError('Pembayaran belum bisa dikonfirmasi. Coba lagi.'); }
    finally { busy.current = false; setPending(false); }
  }

  return <>
    <button type="button" className={`invoice-button payment-action ${invoice.status === 'sent' ? 'primary' : ''}`} onClick={open}>{alreadyPaid ? 'Catat tanggal bayar' : canRecord ? 'Catat pembayaran' : 'Tandai lunas'}</button>
    <dialog ref={dialog} className="invoice-dialog" aria-labelledby="payment-title" onCancel={event => { if (pending) event.preventDefault(); }}>
      <h2 ref={title} id="payment-title" tabIndex={-1}>{alreadyPaid ? 'Catat tanggal pembayaran' : canRecord ? 'Catat pembayaran' : 'Tandai invoice lunas?'}</h2>
      <p>{canRecord ? `Sisa tagihan ${formatMoney(remaining)}. Isi nominal yang benar-benar diterima.` : `${invoice.invoice_number}. Masukkan tanggal pembayaran diterima.`}</p>
      <form onSubmit={save} className="invoice-form payment-form">
        {canRecord && <label>Jumlah yang diterima (Rp) <input name="amount" type="number" inputMode="decimal" min="0.01" max={remaining} step="0.01" required disabled={pending} value={amount}
          onChange={event => { setAmount(event.target.value); requestKey.current = ''; }} /></label>}
        <label>Tanggal pembayaran <input name="paid_date" type="date" required disabled={pending} value={date}
          onChange={event => { setDate(event.target.value); requestKey.current = ''; }} /></label>
        {canRecord && <>
          <label>Metode (opsional) <input name="methodInput" maxLength={40} placeholder="Contoh: Transfer bank" disabled={pending} onChange={() => { requestKey.current = ''; }} /></label>
          <label>Referensi (opsional) <input name="reference" maxLength={100} disabled={pending} onChange={() => { requestKey.current = ''; }} /></label>
        </>}
        {error && <p className="invoice-error" role="alert">{error}</p>}
        <div className="document-actions">
          <button type="button" className="invoice-button" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
          <button type="submit" className="invoice-button primary" disabled={pending}>{pending ? 'Menyimpan…' : 'Simpan pembayaran'}</button>
        </div>
      </form>
    </dialog>
  </>;
}
