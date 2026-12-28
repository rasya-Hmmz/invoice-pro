'use client';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useRef, useState, type ChangeEvent } from 'react';
import { backupByteLimit } from '@/lib/backup-format';

type BackupResult = { restored: number; skipped: number };
const endpoint = '/api/invoices/backup';

export default function InvoiceBackup({ onRestored }: { onRestored: () => void }) {
  const { request: invoiceFetch, accountProfiles } = useInvoiceWorkspace();
  const byteLimit = backupByteLimit(accountProfiles);
  const limitLabel = `${byteLimit / 1024 / 1024} MB`;
  const picker = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<'download' | 'restore' | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BackupResult | null>(null);
  const errorMessage = (failure: unknown, fallback: string) => failure instanceof Error && failure.message ? failure.message : fallback;

  async function download() {
    if (busy.current) return;
    busy.current = true;
    setPending('download');
    setError('');
    setResult(null);
    try {
      const response = await invoiceFetch(endpoint, { cache: 'no-store' });
      if (!response.ok) throw new Error((await response.json()).error ?? 'Cadangan belum bisa diunduh.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = /filename="(invoice-pro-\d{4}-\d{2}-\d{2}\.json)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'invoice-pro-backup.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setError(errorMessage(failure, 'Cadangan belum bisa diunduh. Coba lagi.')); }
    finally { busy.current = false; setPending(null); }
  }

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected || busy.current) return;
    setError('');
    setResult(null);
    if (selected.size > byteLimit) { setError(`File melebihi batas unggah ${limitLabel}. Pilih file yang lebih kecil.`); return; }
    setFile(selected);
    confirm.current?.showModal();
  }

  async function restore() {
    if (!file || busy.current) return;
    busy.current = true;
    setPending('restore');
    setError('');
    try {
      const response = await invoiceFetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: file });
      const report = await response.json();
      if (!response.ok) throw new Error(report.error ?? 'Cadangan belum bisa dipulihkan.');
      setResult(report as BackupResult);
      confirm.current?.close();
      onRestored();
    } catch (failure) { setError(errorMessage(failure, 'Cadangan belum bisa dipulihkan. Coba lagi.')); }
    finally { busy.current = false; setPending(null); }
  }

  return <details className="invoice-section invoice-extra backup-tools">
    <summary><svg aria-hidden="true" viewBox="0 0 20 20"><rect x="3" y="4" width="14" height="4" rx="1" /><path d="M4 8v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8M8 11h4" /></svg><span>Cadangan data</span></summary>
    <div className="backup-content">
      <p>Cadangan memuat invoice tersimpan dan riwayat pembayaran, bukan profil bisnis, katalog, atau draf yang belum disimpan. Invoice yang nomornya sudah ada tidak ditimpa.</p>
      <p>File JSON menyertakan invoice yang sudah dibuat dari jadwal. Jadwal invoice berulang dan riwayat periodenya tidak ikut dicadangkan atau dipulihkan.</p>
      {accountProfiles && <p>Draf yang disetujui tetap terkunci. Gunakan file asli dari ruang kerja yang sama. Cadangan lama tanpa bukti persetujuan tidak dapat memulihkan draf tersebut.</p>}
      <p className="backup-limit">{`Batas unggah: ${limitLabel} per file`}</p>
      <div className="document-actions">
        <button type="button" className="invoice-button" onClick={() => void download()} disabled={pending !== null}>{pending === 'download' ? 'Mengunduh…' : 'Unduh cadangan'}</button>
        <button type="button" className="invoice-button" onClick={() => picker.current?.click()} disabled={pending !== null}>Pilih file cadangan</button>
        <input ref={picker} type="file" accept=".json,application/json" aria-label="File cadangan" hidden onChange={pick} />
      </div>
      {!file && error && <p className="invoice-error" role="alert">{error}</p>}
      {result && <p role="status">{result.restored} dipulihkan · {result.skipped} dilewati karena nomor sudah ada.</p>}
    </div>
    <dialog className="invoice-dialog" ref={confirm} aria-labelledby="restore-title"
      onCancel={event => { if (busy.current) event.preventDefault(); }} onClose={() => { setFile(null); setError(''); }}>
      <h2 id="restore-title">Pulihkan invoice?</h2>
      <p>{file?.name}. Invoice yang sudah ada tidak akan ditimpa.</p>
      {file && error && <p className="invoice-error" role="alert">{error}</p>}
      <div className="document-actions">
        <button type="button" className="invoice-button" autoFocus disabled={pending === 'restore'} onClick={() => confirm.current?.close()}>Batal</button>
        <button type="button" className="invoice-button primary" disabled={pending === 'restore'} onClick={() => void restore()}>{pending === 'restore' ? 'Memulihkan…' : 'Pulihkan invoice'}</button>
      </div>
    </dialog>
  </details>;
}
