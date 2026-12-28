'use client';

import { useState, type FormEvent } from 'react';

export default function SupportForm({ fallbackEmail }: { fallbackEmail?: string }) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [sent, setSent] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (fallbackEmail) {
      const body = `Email pelapor: ${data.get('email')}\n\n${data.get('message')}`;
      setNotice('Kirim draf dari aplikasi email Anda. Jika tidak terbuka, salin laporan secara manual.');
      window.location.href = `mailto:${fallbackEmail}?subject=Laporan%20Invoice%20Pro&body=${encodeURIComponent(body)}`;
      return;
    }
    setPending(true);
    setNotice('');
    setSent(false);
    const response = await fetch('/api/support', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: data.get('email'), message: data.get('message') }),
    }).catch(() => null);
    setPending(false);
    if (response?.status === 204) {
      form.reset();
      setSent(true);
      setNotice('Laporan terkirim. Balasan akan dikirim ke email Anda.');
    } else if (response?.status === 503) setNotice('Pengiriman laporan belum tersedia. Silakan coba lagi nanti.');
    else if (response?.status === 429) setNotice('Tunggu satu menit sebelum mengirim laporan lagi.');
    else if (response?.status === 400) setNotice('Periksa alamat email dan isi laporan Anda.');
    else setNotice('Laporan belum terkirim. Coba lagi nanti.');
  }

  return <form className="invoice-form auth-form" onSubmit={send} method="post" action="/api/support" aria-busy={pending}>
    <label>Alamat email<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending} /></label>
    <label>Deskripsi masalah
      <textarea name="message" rows={5} required maxLength={2000} disabled={pending} aria-describedby="report-hint" placeholder="Contoh: Saat saya memilih Simpan PDF, halaman tidak merespons." />
    </label>
    <p id="report-hint">Jelaskan langkah yang Anda lakukan dan apa yang terjadi. Maksimal 2.000 karakter.</p>
    {fallbackEmail && <p>Pengiriman langsung belum tersedia. Kirim draf dari aplikasi email Anda atau salin laporan ke <strong>{fallbackEmail}</strong>.</p>}
    <button className="invoice-button primary" type="submit" disabled={pending}>{fallbackEmail ? 'Buka draf email' : pending ? 'Mengirim laporan…' : 'Kirim laporan'}</button>
    <p role="status" className={notice ? 'auth-feedback' : undefined} data-ok={sent}>{notice}</p>
  </form>;
}
