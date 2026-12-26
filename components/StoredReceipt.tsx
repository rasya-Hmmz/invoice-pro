'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';

import { useEffect, useState } from 'react';
import BackLink from '@/components/BackLink';
import InvoiceLoading from './InvoiceLoading';
import ReceiptPaper from './ReceiptPaper';
import { useInvoiceWorkspace } from './WorkspaceBoundary';
import type { InvoiceReceipt } from '@/lib/invoice-receipt';
import styles from './InvoiceInteraction.module.css';

export default function StoredReceipt({ id }: { id: string }) {
  const { request } = useInvoiceWorkspace();
  const [result, setResult] = useState<InvoiceReceipt | 'unavailable' | 'error' | null>(null);
  const [retry, setRetry] = useState(0);
  const invoicePath = `/invoices/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request(`/api/invoices/${encodeURIComponent(id)}/receipt`, {
          cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const receipt = response.ok ? await response.json() as InvoiceReceipt : null;
        if (!controller.signal.aborted) {
          setResult(receipt ?? (response.status === 404 || response.status === 400 ? 'unavailable' : 'error'));
        }
      } catch {
        if (!controller.signal.aborted) setResult('error');
      }
    }
    void load();
    return () => controller.abort();
  }, [id, request, retry]);

  return <main className="invoice-workspace document-workspace">
    <div className="document-chrome">
      <BackLink href={invoicePath} destination="invoice" scroll={false} />
      {!result ? <InvoiceLoading detail /> : typeof result === 'string' ? <div className="invoice-section record-state" role="alert">
        <h1>{result === 'error' ? 'Kuitansi belum bisa dimuat' : 'Kuitansi belum tersedia'}</h1>
        {result === 'error'
          ? <button className="invoice-button" type="button" onClick={() => { setResult(null); setRetry(count => count + 1); }}>Coba lagi</button>
          : <p>Kuitansi tersedia untuk invoice yang sudah lunas dengan tanggal pembayaran tercatat.</p>}
      </div> : <WorkspaceHeading section="Bukti pembayaran" title={`Kuitansi ${result.invoiceNumber}`} actionsClassName={`detail-actions ${styles.receiptActions}`} actions={
          <button className="invoice-button primary" type="button" onClick={() => {
            const title = document.title;
            document.title = `Kuitansi ${result.invoiceNumber}`;
            try { window.print(); } finally { document.title = title; }
          }}>Cetak / Simpan PDF</button>
      } />}
    </div>
    {result && typeof result === 'object' && <ReceiptPaper receipt={result} />}
  </main>;
}
