'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';

import InvoiceLoading from '@/components/InvoiceLoading';
import { consumeInvoiceNotice, invoiceNoticeKey } from '@/lib/invoice-notice';
import { browserStorageKey } from '@/lib/browser-workspace';
import { takeSavedInvoice } from '@/lib/saved-invoice';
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
        const saved = mode === 'view' ? takeSavedInvoice(account, id) : undefined;
        let data = saved?.record;
        if (saved) {
          setEditVersion(saved.version);
          setCanApprove(saved.canApprove);
        } else {
          const response = await invoiceFetch(`/api/invoices/${encodeURIComponent(id)}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]), cache: 'no-store' });
          if (controller.signal.aborted) return;
          if (!response.ok) {
            setResult(response.status === 404 || response.status === 400 ? 'not-found' : 'error');
            return;
          }
          data = await response.json();
          if (controller.signal.aborted) return;
          setEditVersion(response.headers.get('Invoice-Edit-Version') ?? undefined);
          setCanApprove(response.headers.get('Invoice-Can-Approve') === '1');
        }
        if (mode === 'view') {
          try {
            const key = browserStorageKey(invoiceNoticeKey, account);
            const feedback = consumeInvoiceNotice(id, sessionStorage.getItem(key));
            if (feedback.clear) sessionStorage.removeItem(key);
            setSavedNotice(feedback.notice);
          } catch { /* A saved invoice still opens when storage is unavailable. */ }
        }
        setResult(data ?? 'error');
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
            {result.status === 'paid' && !result.paid_date && !result.payments?.length && <RecordPayment invoice={result} onSaved={setResult} />}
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
          {pending && <div className="detail-balance">
            <div aria-live="polite">
              <span>Sisa tagihan</span>
              <strong>{formatMoney(result.balance_due ?? result.total)}</strong>
              <span>Jatuh tempo {formatInvoiceDate(result.due_date)}</span>
            </div>
            <RecordPayment invoice={result} onSaved={setResult} />
          </div>}
        </WorkspaceHeading>
        {savedNotice && result.status !== 'archived' && <p className="save-feedback" role="status">{savedNotice === 'edit' ? 'Perubahan tersimpan.' : 'Draf invoice tersimpan.'}</p>}
        {result.status === 'draft' && <p className="detail-notice">
          {result.price_approved_at ? 'Harga disetujui. Draf terkunci. ' : null}
          Sudah terima DP? Pembayaran baru bisa dicatat setelah invoice berstatus Terkirim.{' '}
          {!result.price_approved_at && (canApprove
            ? <>Pilih <strong>Setujui harga</strong> dulu. </>
            : account !== 'local' && 'Minta akun yang berwenang menyetujui harga dulu. ')}
          Simpan PDF dan kirim sendiri ke pelanggan. Pilih <strong>Tandai terkirim</strong>, lalu <strong>Catat pembayaran</strong>.
        </p>}
        {mode === 'edit' && result.status !== 'draft' && <p className="detail-notice">{result.status === 'archived' ? 'Draf diarsipkan. Buat duplikat untuk memulai draf baru.' : 'Invoice terbit dikunci. Pakai menu Lainnya untuk membuat revisi jika memenuhi syarat.'}</p>}
      </div>
      <PaymentHistory invoice={result} onSaved={setResult} />
      <InvoicePaper payments={result.payments} senderCountry={result.sender_country_code} clientCountry={result.client_country_code} number={result.invoice_number} sender={getSender(result)} payment={['archived', 'canceled'].includes(result.status) ? undefined : result.payment_info} client={result.client_name} email={result.client_email} address={result.client_address} issued={result.issue_date} due={result.due_date} notes={result.notes} items={result.items} subtotal={result.subtotal} tax={result.tax_amount} taxRate={result.tax_rate} total={result.total} received={result.status === 'sent' || result.status === 'paid' ? result.amount_paid ?? 0 : undefined} balance={result.balance_due} canceled={result.status === 'canceled'} archived={result.status === 'archived'} revisionOf={result.revision_of} />
    </main>
  );
}

function RouteRecord({ mode }: { mode: RecordMode }) {
  const { id } = useParams<{ id: string }>();
  const { id: account } = useInvoiceWorkspace();
  return <InvoiceRecord key={`${account}:${id}:${mode}`} id={id} mode={mode} />;
}

export default function StoredInvoice({ edit = false, duplicate = false }: { edit?: boolean; duplicate?: boolean }) {
  return <Suspense fallback={<InvoiceLoading detail />}><RouteRecord mode={edit ? 'edit' : duplicate ? 'duplicate' : 'view'} /></Suspense>;
}
