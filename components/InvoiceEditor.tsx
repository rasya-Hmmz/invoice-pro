'use client';

import WorkspaceHeading from '@/components/WorkspaceHeading';

import { previewScrollBehavior } from '@/lib/invoice-motion';
import { invoiceNoticeKey } from '@/lib/invoice-notice';
import { rememberSavedInvoice } from '@/lib/saved-invoice';
import { browserStorageKey } from '@/lib/browser-workspace';
import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import BackLink from '@/components/BackLink';
import { useRouter } from 'next/navigation';
import InvoicePaper from '@/components/InvoicePaper';
import { formatMoney } from '@/lib/invoice-format';
import { calculateInvoice } from '@/lib/invoice-totals';
import type { InvoiceWithItems } from '@/types';
import { editorFieldError } from '@/lib/invoice-editor-validation';

import LogoPicker from './LogoPicker';
import ClientNameInput from './ClientNameInput';
import { getSender, senderLimits } from '@/lib/sender-profile';
import { emptyRow, initialEditor, readDraft, readEditDraft, readSender, saveCreateDraft, writeCreateDraft, writeDraft, writeSender, type EditorRow } from '@/lib/invoice-editor-storage';
import { loadAccountProfile } from '@/lib/business-profile-client';

type FieldErrors = Record<string, string>;
const fieldId = (name: string) => `editor-${name.replaceAll('.', '-')}`;

function EditorField({ name, label, error, className, children }: { name: string; label: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return <div className={className}>
    <label htmlFor={fieldId(name)}>{label}</label>
    {children}
    {error && <p id={`${fieldId(name)}-error`} className="editor-field-error">{error}</p>}
  </div>;
}

export default function InvoiceEditor({ invoice, copy, editVersion }: { invoice?: InvoiceWithItems; copy?: InvoiceWithItems; editVersion?: string }) {
  const { request: invoiceFetch, id: account, accountProfiles } = useInvoiceWorkspace();
  const router = useRouter();
  const draftKey = `invoice-pro:draft:v1:${invoice ? `edit:${invoice.id}` : copy ? `copy:${copy.id}` : 'new'}`;

  const [initial, setInitial] = useState(() => initialEditor(invoice, copy));
  const [form, setForm] = useState(initial.form);
  const [rows, setRows] = useState(initial.rows);
  const [remember, setRemember] = useState(initial.remember);
  const [profileUnavailable, setProfileUnavailable] = useState(false);
  const [ready, setReady] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [staleDraft, setStaleDraft] = useState(false);
  const [editConflict, setEditConflict] = useState(false);
  const [savedWithoutPreference, setSavedWithoutPreference] = useState<number | null>(null);
  const discardDialog = useRef<HTMLDialogElement>(null);
  const nextKey = useRef(initial.rows.length);
  const addedRow = useRef<number | null>(null);
  const submitting = useRef(false);
  const createKey = useRef<string | null>(null);
  const protectedFields = useRef(new Set<keyof typeof form>());
  const [pendingCreate, setPendingCreate] = useState(false);
  const [existingCreateId, setExistingCreateId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [priceReason, setPriceReason] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const firstInvalid = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [mobilePreview, setMobilePreview] = useState(false);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const formPosition = useRef<number | null>(null);
  const jumpAfterReveal = useRef(false);
  const saveError = useRef<HTMLParagraphElement>(null);

  function jumpToPreview() {
    const heading = previewHeading.current;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'start', behavior: previewScrollBehavior(window.matchMedia?.bind(window)) });
  }

  function openMobilePreview() {
    formPosition.current ??= window.scrollY;
    if (mobilePreview) return jumpToPreview();
    jumpAfterReveal.current = true;
    setShowPreview(true);
    setMobilePreview(true);
  }

  function returnToForm() {
    setMobilePreview(false);
  }

  useLayoutEffect(() => {
    if (mobilePreview) {
      if (jumpAfterReveal.current) jumpToPreview();
      jumpAfterReveal.current = false;
      return;
    }
    if (formPosition.current === null) return;
    const top = formPosition.current ?? 0;
    formPosition.current = null;
    previewButton.current?.focus({ preventScroll: true });
    window.scrollTo({ top, behavior: previewScrollBehavior(window.matchMedia?.bind(window)) });
  }, [mobilePreview]);

  useEffect(() => {
    if (error) saveError.current?.focus();
  }, [error]);

  useEffect(() => {
    const control = firstInvalid.current;
    if (!control) return;
    firstInvalid.current = null;
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [fieldErrors]);

  function fieldProps(name: string) {
    return { name, id: fieldId(name), 'aria-invalid': fieldErrors[name] ? true : undefined,
      'aria-describedby': fieldErrors[name] ? `${fieldId(name)}-error` : undefined };
  }

  function fieldChanged(event: FormEvent<HTMLFormElement>) {
    const control = event.target;
    if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) return;
    const { name, value, validity } = control;
    if (!fieldErrors[name] && (name !== 'issue_date' || !fieldErrors.due_date)) return;
    const next = { ...fieldErrors };
    if (next[name]) {
      const message = editorFieldError(name, value, validity);
      if (message) next[name] = message;
      else delete next[name];
    }
    if (name === 'issue_date' && next.due_date && form.due_date && (!value || form.due_date >= value)) delete next.due_date;
    setFieldErrors(next);
  }

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      let sender = null;
      if (!invoice && !copy && !accountProfiles) {
        try {
          sender = readSender(account);
        } catch { setStorageFailed(true); }
      }
      const baseline = initialEditor(invoice, copy, new Date(), sender);
      if (accountProfiles) baseline.remember = false;
      let cached = null;
      try {
        if (invoice) {
          const stored = readEditDraft(draftKey, baseline.form, account, editVersion);
          cached = stored.draft;
          setStaleDraft(stored.stale);
        } else {
          cached = readDraft(draftKey, baseline.form, account);
          createKey.current = cached?.createKey ?? null;
          setPendingCreate(createKey.current !== null);
        }
      } catch { setStorageFailed(true); }
      const restored = cached ?? baseline;
      protectedFields.current = new Set(cached ? Object.keys(cached.form) as (keyof typeof form)[] : []);
      nextKey.current = restored.rows.length;
      setInitial(baseline);
      setForm(restored.form);
      setRows(restored.rows);
      setRemember(!accountProfiles && restored.remember);
      setResumed(Boolean(cached));
      setProfileUnavailable(false);
      setReady(true);

      if (invoice || copy || !accountProfiles) return;
      try {
        const profile = await loadAccountProfile(invoiceFetch, controller.signal);
        if (controller.signal.aborted || !profile) return;
        setInitial(previous => ({ ...previous, form: { ...previous.form, ...profile } }));
        // A create key binds retries to the sender snapshot already sent.
        if (createKey.current || submitting.current) return;
        const defaults = Object.fromEntries(Object.entries(profile).filter(([key]) => !protectedFields.current.has(key as keyof typeof form)));
        setForm(previous => ({ ...previous, ...defaults }));
      } catch {
        if (!controller.signal.aborted) setProfileUnavailable(true);
      }
    });
    return () => controller.abort();
  }, [account, accountProfiles, invoice, copy, draftKey, editVersion, invoiceFetch]);

  const baseline = JSON.stringify(initial);
  const snapshot = JSON.stringify({ form, rows: rows.map((row, key) => ({ ...row, key })), remember });
  const hasDraft = ready && baseline !== snapshot;
  useEffect(() => {
    if (!ready || saving || (invoice && !editVersion)) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        if (invoice) writeDraft(draftKey, hasDraft ? JSON.parse(snapshot) : null, account, editVersion);
        else if (!writeCreateDraft(draftKey, hasDraft || createKey.current ? JSON.parse(snapshot) : null, account, createKey.current)) {
          setStorageFailed(true);
          return;
        }
        setStorageFailed(false);
      } catch { setStorageFailed(true); }
    });
    return () => { active = false; };
  }, [account, draftKey, editVersion, hasDraft, invoice, ready, saving, snapshot]);

  function discard() {
    discardDialog.current?.close();
    if (!invoice) {
      try {
        if (!writeCreateDraft(draftKey, null, account, createKey.current)) {
          setError('Draf browser sudah berganti. Muat ulang halaman sebelum membuang draf.');
          return;
        }
        createKey.current = null;
        setPendingCreate(false);
        setExistingCreateId(null);
      } catch {
        setError('Browser tidak bisa membuang draf ini.');
        return;
      }
    }
    nextKey.current = initial.rows.length;
    protectedFields.current.clear();
    setForm(initial.form);
    setRows(initial.rows);
    setRemember(initial.remember);
    setResumed(false);
    setFieldErrors({});
    if (!editConflict) setError('');
  }

  function setField(field: keyof typeof form, value: string) {
    protectedFields.current.add(field);
    setForm(previous => ({ ...previous, [field]: value }));
  }
  function setRow(key: number, field: Exclude<keyof EditorRow, 'key'>, value: string) {
    setRows(previous => previous.map(row => row.key === key ? { ...row, [field]: value } : row));
  }

  const items = rows.map(row => ({ id: row.key, description: row.description.trim(), quantity: Number(row.quantity), unit_price: Number(row.unit_price) }));
  const taxRate = Number((Number(form.tax) / 100).toFixed(4));
  const safe = items.map(item => ({ ...item,
    quantity: item.quantity >= 0 && item.quantity <= 1000000 ? item.quantity : 0,
    unit_price: item.unit_price >= 0 && item.unit_price <= 999999999999 ? item.unit_price : 0,
  }));
  const itemsChanged = !invoice || items.length !== invoice.items.length || items.some((item, index) => {
    const old = invoice.items[index];
    return item.description !== old.description || item.quantity !== old.quantity || item.unit_price !== old.unit_price;
  });
  const totals = invoice && !itemsChanged && invoice.tax_rate === taxRate
    ? invoice : calculateInvoice(safe, taxRate >= 0 && taxRate <= 1 ? taxRate : 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mobilePreview) returnToForm();
    if (submitting.current || !ready || logoBusy) return;
    if (invoice && (!editVersion || editConflict)) {
      if (!editVersion) setError('Versi invoice belum tersedia. Muat ulang halaman sebelum menyimpan.');
      return;
    }
    setError('');
    const invalid: FieldErrors = {};
    for (const control of event.currentTarget.elements) {
      if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) || !control.name) continue;
      const message = editorFieldError(control.name, control.value, control.validity);
      if (!message) continue;
      invalid[control.name] = message;
      const disclosure = control.closest('details');
      if (disclosure) disclosure.open = true;
      firstInvalid.current ??= control;
    }
    setFieldErrors(invalid);
    if (firstInvalid.current) return;
    if ('withinLimit' in totals && !totals.withinLimit) {
      setError('Total invoice melebihi batas. Kurangi jumlah, harga, atau pajak.');
      return;
    }
    let idempotencyKey: string | null = null;
    if (!invoice) {
      setExistingCreateId(null);
      try {
        idempotencyKey = saveCreateDraft(draftKey, { form, rows, remember }, account, createKey.current);
        createKey.current = idempotencyKey;
        setPendingCreate(true);
      } catch {
        setStorageFailed(true);
        setError('Draf tidak bisa disiapkan untuk penyimpanan yang aman. Periksa penyimpanan browser atau muat ulang halaman.');
        return;
      }
    }
    submitting.current = true;
    setSaving(true);
    try {
      const { tax: _tax, ...fields } = form;
      void _tax;
      const input = { ...fields, client_name: form.client_name.trim(), tax_rate: taxRate, items };
      const changed = Object.fromEntries(Object.entries(input).filter(([key, value]) => {
        if (!invoice) return true;
        if (key === 'items') return itemsChanged;
        return value !== (invoice[key as keyof InvoiceWithItems] ?? '');
      }));
      if (invoice?.revision_of && (itemsChanged || invoice.tax_rate !== taxRate)) changed.reason = priceReason;
      const response = await invoiceFetch(invoice ? `/api/invoices/${invoice.id}` : '/api/invoices', {
        method: invoice ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json', ...(invoice && editVersion ? { 'If-Invoice-Version': editVersion } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
        body: JSON.stringify(changed),
      });
      const result = await response.json() as InvoiceWithItems & { error?: string; code?: string; existingInvoiceId?: number };
      if (!response.ok || !result?.id) {
        if (invoice && response.status === 409 && result?.code === 'invoice_edit_conflict') setEditConflict(true);
        const existingId = result?.existingInvoiceId;
        if (!invoice && response.status === 422 && typeof existingId === 'number' && Number.isSafeInteger(existingId) && existingId > 0) setExistingCreateId(existingId);
        setError(result?.error || 'Invoice belum tersimpan. Isian Anda masih ada.');
        submitting.current = false;
        setSaving(false);
        return;
      }
      try {
        if (invoice) writeDraft(draftKey, null, account, editVersion);
        else writeCreateDraft(draftKey, null, account, idempotencyKey);
      } catch { /* invoice already saved */ }
      try {
        if (!accountProfiles && !invoice && remember) writeSender(getSender(result), account);
      } catch {
        if (remember) { setSavedWithoutPreference(result.id); return; }
      }
      try { sessionStorage.setItem(browserStorageKey(invoiceNoticeKey, account), `${invoice ? 'edit' : 'new'}:${result.id}`); } catch { /* The invoice is already saved. */ }
      rememberSavedInvoice(account, result, response.headers);
      router.replace(`/invoices/${result.id}`);
    } catch {
      setError(invoice ? 'Invoice belum tersimpan. Coba lagi; isian Anda masih ada.' : 'Penyimpanan belum bisa dikonfirmasi. Coba simpan draf yang sama lagi.');
      submitting.current = false;
      setSaving(false);
    }
  }

  function chooseClient(contact: Pick<typeof form, 'client_name' | 'client_email' | 'client_address'>) {
    setForm(previous => ({ ...previous, ...contact }));
    setFieldErrors(previous => {
      const next = { ...previous };
      delete next.client_name;
      delete next.client_email;
      delete next.client_address;
      return next;
    });
  }

  if (savedWithoutPreference !== null) return <main className="invoice-workspace editor-workspace">
    <div className="invoice-section"><h1>Invoice tersimpan</h1><p>Browser tidak bisa menyimpan data pengirim untuk invoice berikutnya.</p>
      <Link className="invoice-button primary" href={`/invoices/${savedWithoutPreference}`}>Lihat invoice</Link></div>
  </main>;

  return (
    <main className="invoice-workspace editor-workspace">
      <div className="editor-chrome">
        <BackLink href={invoice || copy ? `/invoices/${(invoice ?? copy)?.id}` : '/ruang-kerja'} destination={invoice || copy ? 'invoice' : 'daftar invoice'} scroll={Boolean(invoice || copy)} />
        <WorkspaceHeading section="Invoice" title={invoice ? 'Edit invoice' : copy ? 'Duplikat invoice' : 'Buat invoice'}
          description={copy ? `Salinan ${copy.invoice_number}. Disimpan sebagai draf dengan tanggal dan nomor baru.` : 'Isi data pelanggan dan rincian tagihan. Total dihitung otomatis.'}
          actions={
          <button type="button" className="invoice-button editor-preview-toggle" aria-expanded={showPreview} aria-controls="invoice-preview" onClick={() => setShowPreview(value => !value)}><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z" /><circle cx="10" cy="10" r="2" /></svg>{showPreview ? 'Sembunyikan pratinjau' : 'Tampilkan pratinjau'}</button>
          } />
      </div>
      <div className={`editor-layout${showPreview ? ' with-preview' : ''}${mobilePreview ? ' showing-preview' : ''}`}>
        <form id="invoice-editor-form" noValidate onChange={fieldChanged} onSubmit={save} className="invoice-form">
          {invoice && staleDraft && <p role="status" className="draft-notice">Draf browser lama tidak dimuat karena versinya tidak cocok. Form ini menampilkan versi invoice yang tersimpan.</p>}
          <dialog className="invoice-dialog" ref={discardDialog} aria-labelledby="discard-draft-title">
            <h2 id="discard-draft-title">Buang isian draf?</h2><p>Isian yang belum disimpan akan direset. Invoice yang sudah tersimpan tidak berubah.</p>
            {!invoice && pendingCreate && <p>Jika hasil simpan belum jelas, coba simpan draf yang sama lagi atau periksa daftar invoice sebelum membuangnya.</p>}
            <div className="document-actions"><button type="button" className="invoice-button" autoFocus onClick={() => discardDialog.current?.close()}>Batal</button><button type="button" className="invoice-button danger" onClick={discard}>Buang draf</button></div>
          </dialog>
          <fieldset className="editor-controls" disabled={!ready || saving}>
            <section className="invoice-section" aria-labelledby="client-heading">
              <div className="editor-section-heading"><span aria-hidden="true">01</span><h2 id="client-heading">Informasi tagihan</h2></div>
              <div className="invoice-fields">
                {!invoice && !copy ? <ClientNameInput value={form.client_name} error={fieldErrors.client_name} onChange={name => setField('client_name', name)} onSelect={chooseClient} />
                  : <EditorField name="client_name" className="editor-name-field" label="Nama pelanggan" error={fieldErrors.client_name}>
                    <input {...fieldProps('client_name')} required value={form.client_name} onChange={e => setField('client_name', e.target.value)} placeholder="Nama orang atau perusahaan" maxLength={160} />
                  </EditorField>}
                {profileUnavailable && !invoice && !copy && <p className="full-field" role="status">Profil bisnis belum bisa dimuat. Anda tetap bisa mengisi data pengirim untuk invoice ini.</p>}
                <EditorField name="sender_name" className="editor-name-field" label={<>Nama pengirim <small>Opsional</small></>} error={fieldErrors.sender_name}>
                  <input {...fieldProps('sender_name')} value={form.sender_name} onChange={e => setField('sender_name', e.target.value)} placeholder="Nama Anda atau bisnis" maxLength={160} />
                </EditorField>
                <EditorField name="issue_date" label="Tanggal terbit" error={fieldErrors.issue_date}>
                  <input {...fieldProps('issue_date')} type="date" required value={form.issue_date} onChange={e => setField('issue_date', e.target.value)} />
                </EditorField>
                <EditorField name="due_date" label="Jatuh tempo" error={fieldErrors.due_date}>
                  <input {...fieldProps('due_date')} type="date" required min={form.issue_date || undefined} value={form.due_date} onChange={e => setField('due_date', e.target.value)} />
                </EditorField>

              </div>
            </section>
            <section className="invoice-section" aria-labelledby="items-heading">
              <div className="editor-section-heading"><span aria-hidden="true">02</span><h2 id="items-heading">Barang atau jasa</h2></div>
              <div className="item-list">
                {rows.map((row, index) => {
                  const description = `item.${row.key}.description`, quantity = `item.${row.key}.quantity`, price = `item.${row.key}.unit_price`;
                  return (
                  <fieldset className="editor-item" key={row.key}>
                    <legend className="sr-only">Item {index + 1}</legend>
                    <span className="editor-item-number" aria-hidden="true">Item {index + 1}</span>
                    <EditorField name={description} className="item-description" label="Deskripsi" error={fieldErrors[description]}>
                      <input {...fieldProps(description)} ref={input => {
                        if (!input || addedRow.current !== row.key) return;
                        addedRow.current = null;
                        input.focus({ preventScroll: true });
                        input.scrollIntoView({ block: 'nearest' });
                      }} required value={row.description} onChange={e => setRow(row.key, 'description', e.target.value)} placeholder="Misal: Kaos atau jasa servis" maxLength={240} />
                    </EditorField>
                    <EditorField name={quantity} className="item-quantity" label="Jumlah" error={fieldErrors[quantity]}>
                      <input {...fieldProps(quantity)} required type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" value={row.quantity} onChange={e => setRow(row.key, 'quantity', e.target.value)} />
                    </EditorField>
                    <EditorField name={price} className="item-price" label="Harga satuan (Rp)" error={fieldErrors[price]}>
                      <input {...fieldProps(price)} required type="number" inputMode="decimal" min="0" max="999999999999" step="0.01" placeholder="0" value={row.unit_price} onChange={e => setRow(row.key, 'unit_price', e.target.value)} />
                    </EditorField>
                    {rows.length > 1 && <button type="button" className="invoice-button subtle remove-item" aria-label={`Hapus item ${index + 1}`} onClick={() => setRows(previous => previous.filter(entry => entry.key !== row.key))}>×</button>}
                  </fieldset>
                  );
                })}
              </div>
              <button type="button" className="invoice-button editor-add-item" onClick={() => { const key = nextKey.current++; addedRow.current = key; setRows(previous => [...previous, emptyRow(key)]); }}>+ Tambah item</button>
            </section>
            <details className="invoice-section invoice-extra">
              <summary><span className="section-index" aria-hidden="true">03</span><span>Detail tambahan<small>Kontak, pajak, logo, pembayaran, dan catatan</small></span></summary>
              <div className="invoice-fields">
                <EditorField name="client_email" className="editor-name-field" label="Email pelanggan" error={fieldErrors.client_email}>
                  <input {...fieldProps('client_email')} type="email" maxLength={254} value={form.client_email} onChange={e => setField('client_email', e.target.value)} />
                </EditorField>
                <EditorField name="tax" label="Pajak (%)" error={fieldErrors.tax}>
                  <input {...fieldProps('tax')} type="number" inputMode="decimal" min="0" max="100" step="0.01" value={form.tax} onChange={e => setField('tax', e.target.value)} />
                </EditorField>
                {(['sender_country_code', 'client_country_code'] as const).map(name => (
                  <EditorField key={name} name={name} label={name === 'sender_country_code' ? 'Kode negara pengirim (opsional)' : 'Kode negara pelanggan (opsional)'} error={fieldErrors[name]}>
                    <input {...fieldProps(name)} autoCapitalize="characters" autoComplete="off" placeholder={name === 'sender_country_code' ? 'Contoh: ID' : 'Contoh: SG'} value={form[name]} onChange={e => setField(name, e.target.value)} />
                  </EditorField>
                ))}
                <label className="full-field">Alamat pelanggan <textarea rows={2} maxLength={1000} value={form.client_address} onChange={e => setField('client_address', e.target.value)} /></label>
                <label className="full-field">Alamat pengirim <textarea rows={2} maxLength={senderLimits.sender_address} value={form.sender_address} onChange={e => setField('sender_address', e.target.value)} /></label>
                <label className="full-field">Email / telepon pengirim <input maxLength={senderLimits.sender_contact} value={form.sender_contact} onChange={e => setField('sender_contact', e.target.value)} /></label>
                <LogoPicker value={form.sender_logo} onChange={value => setField('sender_logo', value)} onBusy={setLogoBusy} disabled={saving} />
                <label className="full-field">Informasi pembayaran <textarea rows={2} maxLength={1000} placeholder="Contoh: nama bank dan nomor rekening" value={form.payment_info} onChange={e => setField('payment_info', e.target.value)} /></label>
                <label className="full-field">Catatan <textarea rows={3} maxLength={4000} value={form.notes} onChange={e => setField('notes', e.target.value)} /></label>
                {!accountProfiles && !invoice && <label className="full-field remember-sender"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Gunakan identitas ini untuk invoice berikutnya</label>}
                {accountProfiles && !invoice && !copy && <p className="full-field">Isian pengirim di sini hanya berlaku untuk invoice ini. Ubah data untuk invoice berikutnya di <Link href="/profil-bisnis" className="workspace-back">Profil bisnis</Link>.</p>}
              </div>
            </details>
            {invoice?.revision_of && (itemsChanged || invoice.tax_rate !== taxRate) && <label className="full-field">Alasan perubahan harga revisi (minimal tiga huruf)<textarea required maxLength={250} value={priceReason} onChange={event => setPriceReason(event.target.value)} /></label>}
            {error && <p ref={saveError} tabIndex={-1} role="alert" className="invoice-error">{error}</p>}
            {!invoice && existingCreateId !== null && <Link className="invoice-button" href={`/invoices/${existingCreateId}`}>Buka invoice yang sudah tersimpan</Link>}
            {invoice && editConflict && <a className="invoice-button" href={`/invoices/${invoice.id}/edit`} target="_blank" rel="noopener">Buka versi terbaru di tab baru</a>}
            <div className="invoice-save editor-save">
              <div className="editor-inline-actions">
                <div><span>Total invoice</span><strong aria-live="polite">{formatMoney(totals.total)}</strong></div>
                <button className="invoice-button primary" type="submit" disabled={saving || logoBusy || editConflict}>{saving ? 'Menyimpan…' : invoice ? 'Simpan perubahan' : 'Simpan invoice'}</button>
              </div>
              {(hasDraft || pendingCreate || storageFailed) && <div className="draft-notice">
                <p role="status">{storageFailed ? 'Draf tidak bisa disimpan di browser ini.' : resumed ? 'Draf dipulihkan dari browser ini.' : 'Draf disimpan otomatis di browser ini.'}</p>
                {(hasDraft || pendingCreate) && <button type="button" className="invoice-button subtle" disabled={saving} onClick={() => discardDialog.current?.showModal()}>Buang draf</button>}
              </div>}
              {showPreview && <a href="#invoice-preview" className="workspace-back mobile-preview-link">Lihat pratinjau ↓</a>}
            </div>
          </fieldset>
        </form>
        <aside id="invoice-preview" className="invoice-preview" hidden={!showPreview} aria-labelledby="preview-heading">
          <div className="preview-heading"><h2 id="preview-heading" ref={previewHeading} tabIndex={-1}>Pratinjau invoice</h2><span>A4</span>
            <button type="button" className="invoice-button subtle mobile-preview-back" onClick={returnToForm}>Kembali ke form</button>
          </div>
          <InvoicePaper senderCountry={form.sender_country_code} clientCountry={form.client_country_code} number={invoice?.invoice_number} sender={getSender(form)} payment={form.payment_info} client={form.client_name} email={form.client_email} address={form.client_address} issued={form.issue_date} due={form.due_date} notes={form.notes} items={totals.items.filter(item => item.description)} subtotal={totals.subtotal} tax={totals.tax_amount} taxRate={taxRate} total={totals.total} revisionOf={invoice?.revision_of} />
        </aside>
      </div>
      <div className="mobile-editor-bar" role="group" aria-label="Aksi cepat invoice">
        <div className="mobile-editor-total"><span>Total invoice</span><strong aria-live="polite">{formatMoney(totals.total)}</strong></div>
        <div className="editor-switch" role="group" aria-label="Tampilan invoice">
          <button type="button" className="invoice-button" aria-pressed={!mobilePreview} aria-controls="invoice-editor-form" onClick={returnToForm}>Isi invoice</button>
          <button ref={previewButton} type="button" className="invoice-button" aria-pressed={mobilePreview} aria-controls="invoice-preview" onClick={openMobilePreview}>Pratinjau</button>
        </div>
        <button type="submit" form="invoice-editor-form" className="invoice-button primary" disabled={!ready || saving || logoBusy || editConflict}>{saving ? 'Menyimpan…' : invoice ? 'Simpan perubahan' : 'Simpan draf'}</button>
      </div>
    </main>
  );
}
