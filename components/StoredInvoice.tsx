'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';

import InvoiceLoading from '@/components/InvoiceLoading';
import { consumeInvoiceNotice, invoiceNoticeKey } from '@/lib/invoice-notice';
import { browserStorageKey } from '@/lib/browser-workspace';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import BackLink from '@/components/BackLink';
import { useParams } from 'next/navigation';
import InvoiceEditor from '@/components/InvoiceEditor';
import InvoicePaper from '@/components/InvoicePaper';
import { getSender } from '@/lib/sender-profile';
import { formatInvoiceDate, formatMoney, paymentReminder } from '@/lib/invoice-format';
import { isOverdue } from '@/lib/invoice-calendar';
import { useLocalDay } from '@/lib/use-local-day';
import InvoiceStatus from './InvoiceStatus';
import RecordPayment from './RecordPayment';
import PaymentHistory from './PaymentHistory';
import InvoiceLifecycle from './InvoiceLifecycle';
import { isPartial } from '@/lib/payment-amount';
import { invoiceReceipt } from '@/lib/invoice-receipt';
import type { InvoiceWithItems } from '@/types';

type RecordMode = 'view' | 'edit' | 'duplicate';

function InvoiceRecord({ id, mode }: { id: string; mode: RecordMode }) {
  const { request: invoiceFetch, id: account } = useInvoiceWorkspace();
  const [savedNotice, setSavedNotice] = useState<'new' | 'edit' | null>(null);
  const [result, setResult] = useState<InvoiceWithItems | 'not-found' | 'error' | null>(null);
  const [editVersion, setEditVersion] = useState<string>();
  const [canApprove, setCanApprove] = useState(false);
  const [retry, setRetry] = useState(0);
  const today = useLocalDay();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await invoiceFetch(`/api/invoices/${encodeURIComponent(id)}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]), cache: 'no-store' });
        if (!response.ok) {
          setResult(response.status === 404 || response.status === 400 ? 'not-found' : 'error');
          return;
        }
        const data = await response.json();
        if (controller.signal.aborted) return;
        setEditVersion(response.headers.get('Invoice-Edit-Version') ?? undefined);
        setCanApprove(response.headers.get('Invoice-Can-Approve') === '1');
        if (mode === 'view') {
          try {
            const key = browserStorageKey(invoiceNoticeKey, account);
            const feedback = consumeInvoiceNotice(id, sessionStorage.getItem(key));
            if (feedback.clear) sessionStorage.removeItem(key);
            setSavedNotice(feedback.notice);
          } catch { /* A saved invoice still opens when storage is unavailable. */ }
        }
        setResult(data);
      } catch {
        if (!controller.signal.aborted) setResult('error');
      }
    }
    void load();
    return () => controller.abort();
  }, [account, id, invoiceFetch, mode, retry]);

  if (!result) return <main className="invoice-workspace document-workspace">
    <div className="document-chrome"><BackLink href="/ruang-kerja" destination="daftar invoice" scroll={false} /><InvoiceLoading detail /></div>
  </main>;
  if (typeof result === 'string') return <main className="invoice-workspace document-workspace">
    <BackLink href="/ruang-kerja" destination="daftar invoice" scroll={false} />
    <div className="invoice-section record-state" role="alert">
      <h1>{result === 'error' ? 'Invoice belum bisa dimuat' : 'Invoice tidak ditemukan'}</h1>
      {result === 'error' && <button className="invoice-button" type="button" onClick={() => { setResult(null); setRetry(value => value + 1); }}>Coba lagi</button>}
    </div>
  </main>;
  if (mode === 'edit' && result.status === 'draft' && !result.price_approved_at) return <InvoiceEditor key={editVersion} invoice={result} editVersion={editVersion} />;
  if (mode === 'duplicate') return <InvoiceEditor copy={result} />;

  const reminder = paymentReminder(result);
  const pending = result.status === 'sent';
  const receiptAvailable = Boolean(invoiceReceipt(result));
  return (
    <main className="invoice-workspace document-workspace">
      <div className="document-chrome">
        <BackLink href="/ruang-kerja" destination="daftar invoice" scroll={false} />
        <WorkspaceHeading section="Detail invoice" title={result.invoice_number} actionsClassName="detail-actions" actions={<>
            {(pending || (result.status === 'paid' && !result.paid_date && !result.payments?.length)) && <RecordPayment invoice={result} onSaved={setResult} />}
            {receiptAvailable && <Link className="invoice-button primary" href={`/invoices/${result.id}/receipt`}>Lihat kuitansi</Link>}
            <button type="button" className={`invoice-button ${pending || receiptAvailable ? '' : 'primary'}`} onClick={() => {
              const title = document.title;
              document.title = result.invoice_number;
              try { window.print(); } finally { document.title = title; }
            }}><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M6 6V3h8v3M6 14H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2M6 11h8v6H6z" /></svg>Cetak / Simpan PDF</button>
            <InvoiceLifecycle invoice={result} version={editVersion} canApprove={canApprove} onSaved={(record, version) => { setEditVersion(version); setResult(record); }} reminder={reminder} />
        </>}>
          <div className="document-meta" aria-live="polite"><span>{result.client_name}</span><InvoiceStatus status={result.status} overdue={isOverdue(result, today)} partial={isPartial(result)} />
            {result.status === 'paid' && result.paid_date && <span className="payment-date">Dibayar <time dateTime={result.paid_date}>{formatInvoiceDate(result.paid_date)}</time></span>}
          </div>
          {pending && <div className="detail-balance" aria-live="polite"><span>Sisa tagihan</span><strong>{formatMoney(result.balance_due ?? result.total)}</strong></div>}
        </WorkspaceHeading>
        {savedNotice && result.status !== 'archived' && <p className="save-feedback" role="status">{savedNotice === 'edit' ? 'Perubahan tersimpan.' : 'Draf invoice tersimpan.'}</p>}
        {result.status === 'draft' && <p className="detail-notice">{result.price_approved_at ? 'Harga disetujui. Draf terkunci. ' : null}{account !== 'local' && !result.price_approved_at ? 'Harga harus disetujui akun yang berwenang sebelum pengiriman.' : <>Simpan PDF dan kirim sendiri ke pelanggan. Setelah dikirim, pilih <strong>Tandai terkirim</strong> supaya pembayaran bisa dicatat.</>}</p>}
        {mode === 'edit' && result.status !== 'draft' && <p className="detail-notice">{result.status === 'archived' ? 'Draf diarsipkan. Buat duplikat untuk memulai draf baru.' : 'Invoice terbit dikunci. Pakai menu Lainnya untuk membuat revisi jika memenuhi syarat.'}</p>}
        {result.revision_of && <p className="detail-notice">Revisi dari {result.revision_of}</p>}
        {result.price_approved_at && <p className="detail-notice">Harga disetujui {result.price_approved_by && `oleh ${result.price_approved_by} `}<time dateTime={result.price_approved_at}>{new Date(result.price_approved_at).toLocaleString('id-ID')}</time></p>}
        {!!result.price_history?.length && <details className="detail-notice"><summary>Riwayat perubahan harga</summary>
          {result.price_history.map((event, index) => <div key={index}>
            <p><time dateTime={event.at}>{new Date(event.at).toLocaleString('id-ID')}</time> {event.actor} — {event.reason}</p>
            {[event.before, event.after].map((snapshot, side) => <div key={side}>
              <strong>{side ? 'Sesudah' : 'Sebelum'}: {formatMoney(snapshot.total)} · Pajak {Number((snapshot.tax_rate * 100).toFixed(4))}%</strong>
              {snapshot.items.map((item, i) => <p key={i}>{item.description} · {item.quantity} × {formatMoney(item.unit_price)}</p>)}
            </div>)}
          </div>)}
        </details>}
        {result.cancel_reason && <p className="detail-notice">Alasan {result.status === 'archived' ? 'pengarsipan' : 'pembatalan'}: {result.cancel_reason}</p>}
      </div>
      <PaymentHistory invoice={result} onSaved={setResult} />
      <InvoicePaper senderCountry={result.sender_country_code} clientCountry={result.client_country_code} number={result.invoice_number} sender={getSender(result)} payment={['archived', 'canceled'].includes(result.status) ? undefined : result.payment_info} client={result.client_name} email={result.client_email} address={result.client_address} issued={result.issue_date} due={result.due_date} notes={result.notes} items={result.items} subtotal={result.subtotal} tax={result.tax_amount} taxRate={result.tax_rate} total={result.total} received={result.status === 'sent' || result.status === 'paid' ? result.amount_paid ?? 0 : undefined} balance={result.balance_due} canceled={result.status === 'canceled'} archived={result.status === 'archived'} revisionOf={result.revision_of} />
    </main>
  );
}

function RouteRecord({ mode }: { mode: RecordMode }) {
  const { id } = useParams<{ id: string }>();
  return <InvoiceRecord key={`${id}:${mode}`} id={id} mode={mode} />;
}

export default function StoredInvoice({ edit = false, duplicate = false }: { edit?: boolean; duplicate?: boolean }) {
  return <Suspense fallback={<InvoiceLoading detail />}><RouteRecord mode={edit ? 'edit' : duplicate ? 'duplicate' : 'view'} /></Suspense>;
}
