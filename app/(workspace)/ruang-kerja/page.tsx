'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';
import NavigationHint from '@/components/NavigationHint';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { formatInvoiceDate, formatMoney, paymentReminder, statusLabel } from '@/lib/invoice-format';
import PaymentReminder, { type ReminderHandle } from '@/components/PaymentReminder';
import type { Invoice } from '@/types';
import InvoiceLoading from '@/components/InvoiceLoading';
import FirstInvoice from '@/components/FirstInvoice';
import InvoiceBackup from '@/components/InvoiceBackup';
import InvoiceReport from '@/components/InvoiceReport';
import InvoiceStatus, { partialLabel } from '@/components/InvoiceStatus';
import { isOverdue } from '@/lib/invoice-calendar';
import { isPartial, toMinor } from '@/lib/payment-amount';
import { useLocalDay } from '@/lib/use-local-day';
import { browserStorageKey } from '@/lib/browser-workspace';
import { agingFilters, dueFilters, isCollectionFilter, emptyListView, LIST_VIEW_KEY, orderList, readListView, returnScrollTop, type InvoiceListView } from '@/lib/invoice-list-view';
import { collectionSummary, matchesCollection } from '@/lib/invoice-collections';
import { canGenerateDraft, type RecurringSchedule } from '@/lib/invoice-recurring';

type ListState = { kind: 'loading' | 'error' } | { kind: 'ready'; invoices: Invoice[] };

export default function InvoiceListPage() {
  const { request: invoiceFetch, id: account } = useInvoiceWorkspace();
  const [result, setResult] = useState<ListState>({ kind: 'loading' });
  const [retry, setRetry] = useState(0);
  const [draftCount, setDraftCount] = useState<number>();
  const [view, setView] = useState<InvoiceListView>(emptyListView);
  const list = useRef<HTMLUListElement>(null);
  const reminderDialog = useRef<ReminderHandle>(null);
  const [reminder, setReminder] = useState<{ template: string; button: HTMLButtonElement } | null>(null);
  useEffect(() => {
    if (reminder) reminderDialog.current?.open();
  }, [reminder]);
  const { query, status, anchor } = view;
  const today = useLocalDay();

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = sessionStorage.getItem(browserStorageKey(LIST_VIEW_KEY, account));
        if (saved !== null) setView(readListView(saved));
      } catch { /* Filters still work without storage. */ }
    });
    return () => { active = false; };
  }, [account]);

  const saveView = useCallback((next: InvoiceListView) => {
    try { sessionStorage.setItem(browserStorageKey(LIST_VIEW_KEY, account), JSON.stringify(next)); } catch { /* Filter state remains usable. */ }
  }, [account]);

  function changeFilters(nextQuery: string, nextStatus: string) {
    const next = { query: nextQuery, status: nextStatus, anchor: null };
    setView(next);
    saveView(next);
  }

  function rememberRow(event: MouseEvent<HTMLAnchorElement>, id: number) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    saveView({ query, status, anchor: { id, top: event.currentTarget.getBoundingClientRect().top } });
  }

  useEffect(() => {
    const controller = new AbortController();
    invoiceFetch('/api/invoices/recurring', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]), cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('schedules');
        const { schedules, today } = await response.json() as { schedules: RecurringSchedule[]; today: string };
        if (!controller.signal.aborted) setDraftCount(schedules.filter(schedule => canGenerateDraft(schedule, today)).length);
      })
      .catch(() => { if (!controller.signal.aborted) setDraftCount(undefined); });
    return () => controller.abort();
  }, [invoiceFetch, retry]);

  useEffect(() => {
    const controller = new AbortController();
    invoiceFetch('/api/invoices', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]), cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('list');
        const invoices = await response.json() as Invoice[];
        if (!controller.signal.aborted) setResult({ kind: 'ready', invoices });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ kind: 'error' }); });
    return () => controller.abort();
  }, [invoiceFetch, retry]);

  useEffect(() => {
    if (!anchor || result.kind !== 'ready' || ((status === 'overdue' || isCollectionFilter(status)) && !today)) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const row = list.current?.querySelector<HTMLElement>(`[data-invoice-id="${anchor.id}"]`);
      if (row) {
        const header = document.querySelector('.invoice-header')?.getBoundingClientRect().bottom ?? 0;
        window.scrollTo({ top: returnScrollTop(window.scrollY, row.getBoundingClientRect().top, anchor.top, header), behavior: 'instant' });
      }
      saveView({ query, status, anchor: null });
      setView(current => current.anchor === anchor ? { ...current, anchor: null } : current);
    });
    return () => { active = false; };
  }, [anchor, query, result.kind, saveView, status, today]);

  const invoices = result.kind === 'ready' ? result.invoices : [];
  const term = query.trim().toLocaleLowerCase('id-ID');
  const collection = useMemo(() => collectionSummary(result.kind === 'ready' ? result.invoices : [], today), [result, today]);
  const filtered = orderList(invoices.filter(invoice => (!status || (isCollectionFilter(status) ? matchesCollection(invoice, today, status) : status === 'overdue' ? isOverdue(invoice, today) : status === 'partial' ? isPartial(invoice) : invoice.status === status)) &&
    (!term || [invoice.client_name, invoice.invoice_number].some(text => text.toLocaleLowerCase('id-ID').includes(term)))), status);
  const remaining = invoices.filter(invoice => invoice.status === 'sent').reduce((sum, invoice) => sum + toMinor(invoice.balance_due ?? invoice.total), 0) / 100;
  const received = invoices.filter(invoice => invoice.status !== 'draft').reduce((sum, invoice) => sum + toMinor(invoice.amount_paid ?? (invoice.status === 'paid' ? invoice.total : 0)), 0) / 100;

  return (
    <main className="invoice-workspace list-workspace">
      <WorkspaceHeading section="Ruang kerja" title="Daftar invoice" description="Buat tagihan baru atau cek status pembayaran." actions={<>
          <Link href="/invoices/new" className="invoice-button primary"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 4v12M4 10h12" /></svg>Buat invoice<NavigationHint /></Link>
          <Link href="/katalog" className="invoice-button">Katalog item</Link>
          <Link href="/invoices/berulang" className="invoice-button">Invoice berulang{draftCount !== undefined && ` (${draftCount})`}</Link>
      </>} />
      <div className="ledger-layout">
        <section className="invoice-index" aria-labelledby="ledger-heading">
          <div className="ledger-heading"><h2 id="ledger-heading">Tagihan</h2>{result.kind === 'ready' && <span>{invoices.length} invoice</span>}</div>
          <fieldset className="list-filters" disabled={result.kind !== 'ready' || invoices.length === 0} hidden={result.kind !== 'ready' || invoices.length === 0}>
            <legend className="sr-only">Cari dan filter invoice</legend>
            <div className="list-query">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5" strokeLinecap="round"/></svg>
              <input type="search" aria-label="Cari invoice" value={query} maxLength={160} onChange={event => changeFilters(event.target.value, status)} placeholder="Cari pelanggan atau nomor invoice" />
            </div>
            <select aria-label="Status invoice" value={status} onChange={event => changeFilters(query, event.target.value)}>
              <option value="">Semua status</option>
              <option value="partial">{partialLabel}</option>
              <optgroup label="Prioritas penagihan">{dueFilters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</optgroup>
              <optgroup label="Umur piutang">{agingFilters.filter(([key]) => key !== 'aging_undated' || collection[key].count > 0 || status === key).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</optgroup>
              {Object.entries(statusLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            {(query || status) && <button type="button" className="invoice-button subtle list-reset" onClick={() => changeFilters('', '')}>Hapus filter</button>}
          </fieldset>
          {result.kind === 'loading' ? <InvoiceLoading /> :
            result.kind === 'error' ? <div className="list-message" role="alert"><strong>Daftar belum bisa dimuat.</strong><p>Periksa koneksi internet Anda, lalu coba lagi.</p><button type="button" className="invoice-button" onClick={() => { setResult({ kind: 'loading' }); setRetry(value => value + 1); }}>Coba lagi</button></div> :
            invoices.length === 0 ? <FirstInvoice /> :
            filtered.length === 0 ? <div className="list-message"><strong>Tidak ada hasil</strong><p>Ubah kata kunci atau hapus filter untuk melihat semua invoice.</p></div> : <>
              <div className="list-columns" aria-hidden="true"><span>Pelanggan / nomor invoice</span><span>Jatuh tempo</span><span>Status</span><span>Total</span><span></span></div>
              <ul ref={list} aria-label="Hasil pencarian" className="invoice-rows">{filtered.map(invoice => (
                <li key={invoice.id} data-invoice-id={invoice.id}><Link href={`/invoices/${invoice.id}`} onClick={event => rememberRow(event, invoice.id)} className="invoice-row">
                  <span className="row-client"><strong>{invoice.client_name}</strong><span>{invoice.invoice_number}</span></span>
                  <span className="row-due"><span className="row-mobile-label">Jatuh tempo · </span><time dateTime={invoice.due_date}>{matchesCollection(invoice, today, 'due_today') ? 'Hari ini' : formatInvoiceDate(invoice.due_date)}</time></span>
                  <span className="row-status"><InvoiceStatus status={invoice.status} overdue={isOverdue(invoice, today)} partial={isPartial(invoice)} /></span>
                  <span className="row-total">{formatMoney(invoice.total)}{invoice.status === 'sent' && (invoice.balance_due ?? invoice.total) > 0 && <small>Sisa {formatMoney(invoice.balance_due ?? invoice.total)}</small>}</span>
                  <NavigationHint />
                  <span className="row-arrow" aria-hidden="true">→</span>
                </Link>
                {(status === 'overdue' || isCollectionFilter(status)) && <button type="button" className="invoice-button subtle" style={{ margin: '0 14px 12px' }}
                  aria-label={`Salin pengingat ${invoice.invoice_number}`} onClick={event => {
                    const template = paymentReminder(invoice);
                    if (template) setReminder({ template, button: event.currentTarget });
                  }}>Salin pengingat</button>}
                </li>
              ))}</ul>
              {reminder && <PaymentReminder ref={reminderDialog} template={reminder.template} onClose={() => {
                setReminder(null);
                reminder.button.focus();
              }} />}
            </>}
          {result.kind === 'ready' && invoices.length > 0 && (query || status) && <p className="list-count" aria-live="polite">{filtered.length} dari {invoices.length} invoice</p>}
          {today && result.kind === 'ready' && invoices.length > 0 && <section className="collection-summary" aria-labelledby="collection-heading">
            <h3 id="collection-heading">Prioritas penagihan</h3>
            <div className="collection-buckets">{dueFilters.map(([key, label]) => <button key={key} type="button" className="invoice-button" aria-pressed={status === key} data-collection={key} onClick={() => changeFilters('', status === key ? '' : key)}>
              <span>{label}</span><strong>{formatMoney(collection[key].minor / 100)} · {collection[key].count} invoice</strong>
            </button>)}</div>
            <details className="collection-aging" open={isCollectionFilter(status) && status.startsWith('aging_') ? true : undefined}>
              <summary>Rincian umur piutang</summary>
              <p>Lihat sisa tagihan berdasarkan waktu jatuh tempo.</p>
              <div className="collection-buckets">{agingFilters.filter(([key]) => key !== 'aging_undated' || collection[key].count > 0 || status === key).map(([key, label]) => <button key={key} type="button" className="invoice-button" aria-pressed={status === key} data-collection={key} onClick={() => changeFilters('', status === key ? '' : key)}>
                <span>{label}</span><strong>{formatMoney(collection[key].minor / 100)} · {collection[key].count} invoice</strong>
              </button>)}</div>
            </details>
          </section>}
        </section>
        <aside className="ledger-side" aria-label="Ringkasan pembayaran dan cadangan">
          {result.kind === 'ready' && invoices.length > 0 && <section className="ledger-summary" aria-labelledby="summary-heading">
            <h2 id="summary-heading">Ringkasan pembayaran</h2>
            <dl className="list-totals">
              <div><dt><span className="payment-dot" data-status="sent" />Menunggu pembayaran</dt><dd>{formatMoney(remaining)}</dd></div>
              <div><dt><span className="payment-dot" data-status="paid" />Sudah dibayar</dt><dd>{formatMoney(received)}</dd></div>
            </dl>
            <p>Draf tidak dihitung dalam ringkasan.</p>
            <InvoiceReport />
          </section>}
          <InvoiceBackup onRestored={() => setRetry(value => value + 1)} />
        </aside>
      </div>
    </main>
  );
}
