'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import WorkspaceHeading from '@/components/WorkspaceHeading';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';
import { formatInvoiceDate } from '@/lib/invoice-format';
import { canGenerateDraft, recurrenceLabels, type Frequency, type RecurringSchedule } from '@/lib/invoice-recurring';
import type { Invoice } from '@/types';

type Source = Pick<Invoice, 'id' | 'invoice_number' | 'client_name' | 'issue_date'>;
type Schedules = { schedules: RecurringSchedule[]; sources: Source[]; today: string };
type Mutation = { action: 'create'; sourceId: number; frequency: Frequency; firstDate: string }
  | { action: 'pause'; sourceId: number; paused: boolean }
  | { action: 'generate'; sourceId: number; occurrence: string };
const endpoint = '/api/invoices/recurring';

export default function RecurringPage() {
  const { request } = useInvoiceWorkspace();
  const [data, setData] = useState<Schedules>();
  const [sourceId, setSourceId] = useState('');
  const [selection, setSelection] = useState<Extract<Mutation, { action: 'generate' }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ text: string; invoiceId?: number }>();
  const writing = useRef(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const selectedSource = data?.sources.find(source => String(source.id) === sourceId);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const timeout = AbortSignal.timeout(15000);
    const response = await request(endpoint, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) throw new Error('Jadwal belum bisa dimuat.');
    const payload = await response.json() as Schedules;
    if (!signal?.aborted) setData(payload);
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        refresh(controller.signal).catch(() => { if (!controller.signal.aborted) setError('Jadwal belum bisa dimuat.'); });
      }
    });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => { if (selection) confirm.current?.focus(); }, [selection]);

  async function mutate(input: Mutation) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError('');
    setNotice(undefined);
    try {
      const response = await request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(15000) });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error || 'Perubahan jadwal belum bisa disimpan.');
        return;
      }
      setSelection(null);
      if (input.action === 'create') setSourceId('');
      setNotice(input.action === 'generate' ? { text: 'Draf periode tersimpan. Tidak dikirim atau disetujui.', invoiceId: body.invoiceId }
        : { text: input.action === 'create' ? 'Jadwal tersimpan.' : input.paused ? 'Jadwal dijeda.' : 'Jadwal dilanjutkan.' });
      try { await refresh(); }
      catch { setData(undefined); setError('Perubahan tersimpan, tetapi daftar belum bisa dimuat ulang.'); }
    } catch {
      setError('Hasil perubahan belum diketahui. Coba lagi untuk tindakan yang sama atau muat ulang jadwal.');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const frequency = form.get('frequency');
    const firstDate = form.get('firstDate');
    if (!selectedSource || (frequency !== 'weekly' && frequency !== 'monthly') || typeof firstDate !== 'string') return;
    void mutate({ action: 'create', sourceId: selectedSource.id, frequency, firstDate });
  }

  return <main className="invoice-workspace">
    <WorkspaceHeading section="Ruang kerja" title="Invoice berulang" description="Atur jadwal mingguan atau bulanan. Setiap periode, buat draf lalu periksa dan kirim invoice sendiri." actions={<Link href="/ruang-kerja" className="invoice-button">Daftar invoice</Link>} />
    <div className="recurring-layout">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice.text}{notice.invoiceId && <> <Link className="invoice-button" href={`/invoices/${notice.invoiceId}`}>Buka invoice</Link></>}</p>}
      <section className="ledger-summary recurring-layout" aria-labelledby="recurring-list">
        <h2 id="recurring-list">Jadwal tersimpan</h2>
        <p>Periode mengikuti WIB. Draf memakai tanggal periode dan jarak jatuh tempo dari invoice asal.</p>
        <button type="button" className="invoice-button" disabled={busy} onClick={async () => {
          if (writing.current) return;
          writing.current = true;
          setBusy(true);
          setError('');
          setSelection(null);
          try { await refresh(); } catch { setError('Jadwal belum bisa dimuat.'); }
          finally { writing.current = false; setBusy(false); }
        }}>Muat ulang jadwal</button>
        {!data ? (!error && <p>Memuat jadwal…</p>) : !data.schedules.length ? <p>Belum ada jadwal berulang.</p> :
          <ul className="recurring-layout">{data.schedules.map(schedule => <li key={schedule.source_id} className="recurring-layout recurring-row" data-recurring-source={schedule.source_id}>
            <h3>{schedule.client_name} · <Link href={`/invoices/${schedule.source_id}`}>{schedule.source_number}</Link></h3>
            <p>{recurrenceLabels[schedule.frequency]} · {schedule.paused ? 'Dijeda' : 'Aktif'}{schedule.next_date ? <> · Periode berikutnya: <time dateTime={schedule.next_date}>{formatInvoiceDate(schedule.next_date)}</time></> : ' · Jadwal selesai'}</p>
            <div className="document-actions">
              {canGenerateDraft(schedule, data.today) && selection?.sourceId !== schedule.source_id && <button type="button" className="invoice-button primary" data-generate disabled={busy} onClick={() => setSelection({ action: 'generate', sourceId: schedule.source_id, occurrence: schedule.next_date })}>Buat draf periode ini</button>}
              {schedule.next_date && <button type="button" className="invoice-button" disabled={busy} onClick={() => { setSelection(null); void mutate({ action: 'pause', sourceId: schedule.source_id, paused: !schedule.paused }); }}>{schedule.paused ? 'Lanjutkan jadwal' : 'Jeda jadwal'}</button>}
              {schedule.last_invoice_id !== null && <Link className="invoice-button" href={`/invoices/${schedule.last_invoice_id}`}>Invoice terakhir</Link>}
            </div>
            {selection?.sourceId === schedule.source_id && <div className="recurring-layout">
              <p>Buat satu draf untuk periode {formatInvoiceDate(selection.occurrence)}? Draf tidak akan dikirim atau disetujui.</p>
              <div className="document-actions">
                <button ref={confirm} type="button" className="invoice-button primary" data-confirm-generation disabled={busy} onClick={() => void mutate(selection)}>Ya, buat draf</button>
                <button type="button" className="invoice-button" disabled={busy} onClick={() => setSelection(null)}>Batal</button>
              </div>
            </div>}
          </li>)}</ul>}
      </section>
      {data && <section className="ledger-summary recurring-layout" aria-labelledby="recurring-create">
        <h2 id="recurring-create">Buat jadwal</h2>
        <p>Jadwal menyalin isi invoice asal saat disimpan. Perubahan pada invoice asal tidak mengubah jadwal. Untuk menghentikan pembuatan draf, jeda jadwal.</p>
        {data.sources.length === 0 ? <p>Tidak ada invoice yang tersedia sebagai sumber. <Link href="/invoices/new">Buat invoice</Link></p> :
          <form onSubmit={create}>
            <fieldset className="recurring-layout" disabled={busy}>
              <label>Invoice sumber<select name="sourceId" value={sourceId} onChange={event => setSourceId(event.target.value)} required>
                <option value="">Pilih invoice…</option>
                {data.sources.map(source => <option key={source.id} value={source.id}>{source.invoice_number} · {source.client_name}</option>)}
              </select></label>
              <label>Frekuensi<select name="frequency" defaultValue="monthly"><option value="monthly">Bulanan</option><option value="weekly">Mingguan</option></select></label>
              <label>Tanggal periode pertama<input type="date" name="firstDate" required /></label>
              {selectedSource && <p>Pilih tanggal setelah {formatInvoiceDate(selectedSource.issue_date)}. Jika tanggal bulanan tidak ada, gunakan hari terakhir bulan itu.</p>}
              <button type="submit" className="invoice-button primary">Simpan jadwal</button>
            </fieldset>
          </form>}
      </section>}
    </div>
  </main>;
}
