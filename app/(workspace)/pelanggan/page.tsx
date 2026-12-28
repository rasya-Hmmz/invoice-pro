'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import WorkspaceHeading from '@/components/WorkspaceHeading';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';
import { customerDirectory } from '@/lib/customer-directory';
import { formatInvoiceDate, formatMoney, statusLabel } from '@/lib/invoice-format';
import type { Invoice } from '@/types';
import styles from './pelanggan.module.css';

type Directory = ReturnType<typeof customerDirectory>;
type Result = { kind: 'loading' | 'error' } | { kind: 'ready'; customers: Directory };

export default function CustomerDirectoryPage() {
  const { request } = useInvoiceWorkspace();
  const [result, setResult] = useState<Result>({ kind: 'loading' });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request('/api/invoices', { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      .then(async response => {
        if (!response.ok) throw new Error('invoice list');
        const invoices = await response.json() as Invoice[];
        if (!controller.signal.aborted) setResult({ kind: 'ready', customers: customerDirectory(invoices) });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ kind: 'error' }); });
    return () => controller.abort();
  }, [request, retry]);

  return <main className="invoice-workspace">
    <WorkspaceHeading section="Ruang kerja" title="Daftar pelanggan" description="Lihat kontak dari invoice tersimpan, riwayat invoice, dan sisa tagihan pelanggan." />
    {result.kind === 'loading' ? <p role="status">Memuat daftar pelanggan…</p> : result.kind === 'error' ? (
      <section className="invoice-section workspace-state">
        <p role="alert">Daftar pelanggan belum bisa dimuat.</p>
        <button type="button" className="invoice-button" onClick={() => { setResult({ kind: 'loading' }); setRetry(n => n + 1); }}>Coba lagi</button>
      </section>
    ) : result.kind === 'ready' && !result.customers.length ? (
      <section className="invoice-section workspace-state">
        <h2 className="workspace-state-title">Belum ada kontak pelanggan</h2>
        <p>Kontak akan muncul setelah Anda menyimpan invoice dengan nama pelanggan.</p>
        <div className="document-actions"><Link className="invoice-button primary" href="/invoices/new">Buat invoice</Link></div>
      </section>
    ) : result.kind === 'ready' && (
      <>
        <p className={styles.note}>Kontak berasal dari invoice, bukan buku alamat terpisah. Perbedaan data kontak dapat memisahkan riwayat. Invoice tanpa email ditampilkan terpisah untuk menghindari penggabungan pelanggan yang berbeda.</p>
        <ul className={styles.contacts} aria-label="Kontak pelanggan">
          {result.customers.map(({ name, email, address, country, invoices, balance }) => (
            <li key={invoices[0].id}>
              <details>
                <summary>
                  <strong>{name}</strong>
                  <span>{email || 'Tanpa email'}{country ? ` · ${country}` : ''}</span>
                  {address && <span className={styles.address}>{address}</span>}
                  <span>{invoices.length} invoice · Sisa tagihan: <b>{formatMoney(balance)}</b></span>
                </summary>
                <div className={styles.history}>
                  <h2>Riwayat invoice</h2>
                  <ul>
                    {invoices.map(invoice => <li key={invoice.id}>
                      <Link href={`/invoices/${invoice.id}`}>{invoice.invoice_number}</Link>
                      <p>{formatInvoiceDate(invoice.issue_date)} · {statusLabel[invoice.status] ?? invoice.status} · Total {formatMoney(invoice.total)}</p>
                      {invoice.status === 'sent' && <p>Sisa {formatMoney(invoice.balance_due ?? invoice.total)}</p>}
                    </li>)}
                  </ul>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </>
    )}
  </main>;
}
