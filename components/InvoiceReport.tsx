'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useRef, useState, type FormEvent } from 'react';
import { localDate } from '@/lib/invoice-calendar';
import { isReportKind, isReportMonth, reportFilename, reportLabels, type ReportKind } from '@/lib/report-options';

export default function InvoiceReport() {
  const { request: invoiceFetch } = useInvoiceWorkspace();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [kind, setKind] = useState<ReportKind>('issued');
  const [month, setMonth] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  function open() {
    setMonth(current => current || localDate(new Date()).slice(0, 7));
    setFeedback(null);
    dialog.current?.showModal();
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !isReportMonth(month)) return;
    busy.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const query = new URLSearchParams({ kind, month });
      const response = await invoiceFetch(`/api/invoices/report?${query}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('report');
      const file = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = file;
      link.download = reportFilename(kind, month);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(file), 1000);
      const count = response.headers.get('X-Report-Rows');
      setFeedback({ text: count === '0' ? 'Tidak ada data untuk bulan ini. CSV hanya berisi judul kolom.' : 'Unduhan CSV dimulai.' });
    } catch { setFeedback({ text: 'Rekap belum bisa diunduh. Coba lagi.', error: true }); }
    finally { busy.current = false; setPending(false); }
  }

  return <div className="report-tool">
    <button type="button" className="invoice-button" onClick={open}>Unduh rekap</button>
    <dialog className="invoice-dialog report-dialog" ref={dialog} aria-labelledby="report-title" onCancel={event => { if (busy.current) event.preventDefault(); }}>
      <h2 id="report-title">Unduh rekap bulanan</h2>
      <p>Pilih bulan dan jenis data yang ingin diunduh.</p>
      <form className="invoice-form report-form" onSubmit={download}>
        <label>Bulan <input type="month" name="month" pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM" value={month} required autoFocus disabled={pending}
          onChange={event => { setMonth(event.target.value); setFeedback(null); }} /></label>
        <label>Jenis rekap <select name="kind" value={kind} disabled={pending} onChange={event => {
          if (isReportKind(event.target.value)) setKind(event.target.value);
          setFeedback(null);
        }}>
          <option value="issued">{reportLabels.issued}</option><option value="paid">{reportLabels.paid}</option>
        </select></label>
        <small>{kind === 'issued' ? 'Pakai tanggal terbit. Draf tidak ikut; invoice batal tetap ditampilkan dengan status Dibatalkan.' : 'Pakai tanggal pembayaran. Invoice lunas tanpa tanggal bayar tidak ikut.'}</small>
        <div className="document-actions">
          <button type="button" className="invoice-button" disabled={pending} onClick={() => dialog.current?.close()}>Tutup</button>
          <button type="submit" className="invoice-button primary" disabled={pending || !isReportMonth(month)}>{pending ? 'Menyiapkan…' : 'Unduh CSV'}</button>
        </div>
        <div className={feedback?.error ? 'invoice-error' : 'report-feedback'} role={feedback?.error ? 'alert' : 'status'}>{feedback?.text}</div>
      </form>
    </dialog>
  </div>;
}
