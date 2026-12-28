'use client';

import Link from 'next/link';
import WorkspaceHeading from '@/components/WorkspaceHeading';

import { useInvoiceWorkspace } from '@/components/WorkspaceBoundary';

import BackLink from '@/components/BackLink';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import LogoPicker from '@/components/LogoPicker';
import SenderLogo from '@/components/SenderLogo';
import { readSender, writeSender } from '@/lib/invoice-editor-storage';
import { loadAccountProfile, saveAccountProfile } from '@/lib/business-profile-client';
import { emptySender, getSender, senderLimits, type SenderProfile } from '@/lib/sender-profile';

export default function BusinessProfilePage() {
  const { id: account, accountProfiles, request } = useInvoiceWorkspace();
  const [profile, setProfile] = useState(emptySender);
  const [ready, setReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [legacy, setLegacy] = useState<SenderProfile | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const loaded = accountProfiles ? await loadAccountProfile(request, controller.signal) : readSender(account);
        if (controller.signal.aborted) return;
        setProfile(loaded ?? emptySender);
        if (accountProfiles && !loaded) {
          try { setLegacy(readSender(account)); } catch { /* An account profile does not require browser storage. */ }
        }
      } catch {
        if (controller.signal.aborted) return;
        if (accountProfiles) { setLoadFailed(true); return; }
        setMessage({ text: 'Penyimpanan browser tidak bisa diakses.', error: true });
      }
      setReady(true);
    });
    return () => controller.abort();
  }, [account, accountProfiles, request, attempt]);
  function update(field: keyof SenderProfile, value: string) {
    setProfile(previous => ({ ...previous, [field]: value }));
    setMessage(null);
  }
  function importLegacy() {
    if (!legacy || !ready || processing || submitting.current) return;
    setProfile({ ...legacy });
    setMessage({ text: 'Profil lama dimuat ke formulir. Tinjau lalu pilih Simpan profil untuk menyimpannya ke akun.' });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || processing || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const saved = getSender(profile);
      if (accountProfiles) {
        setProfile(await saveAccountProfile(request, saved));
        setLegacy(null);
      } else {
        writeSender(saved, account);
        setProfile(saved);
      }
      setMessage({ text: accountProfiles ? 'Profil bisnis disimpan ke akun.' : 'Profil bisnis disimpan di browser ini.' });
    } catch {
      setMessage({ text: accountProfiles ? 'Profil belum tersimpan. Coba lagi; isian Anda masih ada.' : 'Profil belum tersimpan. Penyimpanan browser mungkin penuh atau diblokir.', error: true });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  const hasIdentity = Boolean(profile.sender_name.trim() || profile.sender_address.trim() || profile.sender_contact.trim() || profile.sender_logo);
  return <main className="invoice-workspace profile-workspace">
    <BackLink href="/ruang-kerja" destination="daftar invoice" scroll={false} />
    <WorkspaceHeading section="Pengaturan bisnis" title="Profil bisnis" actions={<Link href="/katalog" className="invoice-button">Katalog item</Link>} description={accountProfiles ? 'Profil akun berlaku di semua perangkat saat Anda membuat invoice baru.' : 'Data ini otomatis terisi saat membuat invoice baru dari browser ini.'} />
    <div className="profile-layout">
      <form className="invoice-form" onSubmit={save}>
        {!ready && (loadFailed
          ? <div className="invoice-section"><p role="alert">Profil akun belum bisa dimuat.</p><button type="button" className="invoice-button" onClick={() => { setLoadFailed(false); setAttempt(value => value + 1); }}>Coba lagi</button></div>
          : <p role="status">Memuat profil…</p>)}
        {legacy && <div className="invoice-section"><p>Ada profil lama untuk akun ini di browser. Muat ke formulir untuk ditinjau sebelum menyimpan.</p><button type="button" className="invoice-button" disabled={processing || saving} onClick={importLegacy}>Muat profil lama</button></div>}
        <fieldset className="invoice-section" disabled={!ready || saving}>
          <legend className="sr-only">Identitas pengirim</legend>
          <div className="editor-section-heading"><h2>Identitas pengirim</h2></div>
          <div className="invoice-fields">
            <label>Nama bisnis <input name="sender_name" maxLength={senderLimits.sender_name} value={profile.sender_name} onChange={e => update('sender_name', e.target.value)} /></label>
            <label>Email / telepon <input name="sender_contact" maxLength={senderLimits.sender_contact} value={profile.sender_contact} onChange={e => update('sender_contact', e.target.value)} /></label>
            <label className="full-field">Alamat bisnis <textarea name="sender_address" rows={2} maxLength={senderLimits.sender_address} value={profile.sender_address} onChange={e => update('sender_address', e.target.value)} /></label>
            <LogoPicker value={profile.sender_logo} onChange={value => update('sender_logo', value)} onBusy={setProcessing} />
            <label className="full-field">Informasi pembayaran <textarea name="payment_info" rows={2} maxLength={senderLimits.payment_info} value={profile.payment_info} onChange={e => update('payment_info', e.target.value)} /></label>
          </div>
        </fieldset>
        <div className="invoice-save">
          <button type="submit" className="invoice-button primary" disabled={!ready || processing || saving}>{saving ? 'Menyimpan…' : 'Simpan profil'}</button>
          {message && <p className={message.error ? 'invoice-error' : 'profile-message'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
        </div>
      </form>
      <aside className="invoice-section profile-preview">
        <h2>Pratinjau di invoice</h2>
        {hasIdentity ? <div className="profile-preview-paper">
          {profile.sender_logo && <SenderLogo src={profile.sender_logo} />}
          <p className="paper-label">Pengirim</p>
          <p className="paper-name">{profile.sender_name}</p>
          <p className="paper-muted paper-copy">{profile.sender_address}</p>
          <p className="paper-muted">{profile.sender_contact}</p>
        </div> : <p>Logo dan identitas pengirim akan tampil di sini.</p>}
        <p>Perubahan profil tidak mengubah invoice yang sudah disimpan.</p>
      </aside>
    </div>
  </main>;
}
