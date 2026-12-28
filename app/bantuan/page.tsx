import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';
import GuideSteps from '@/components/GuideSteps';
import AuthCard from '@/components/AuthCard';
import SupportForm from '@/components/SupportForm';
import styles from '@/components/public-surface.module.css';

export const metadata = { title: 'Bantuan' };

export default function Page() {
  return <AuthCard label="PUSAT BANTUAN" title="Bantuan" description="Langkah cepat saat akun atau invoice bermasalah." reading currentPage="/bantuan">
    <div className={`public-info ${styles.helpTopics}`}>
      <a className={`invoice-button ${styles.reportJump}`} href="#laporan">Laporkan masalah</a>
      <div className={styles.guides}>
        <Suspense fallback={<p role="status">Memuat…</p>}><Topics /></Suspense>
      </div>
      <section id="laporan" className="support-contact" tabIndex={-1} aria-labelledby="report-title">
        <h2 id="report-title">Laporkan masalah</h2>
        <p>Jangan sertakan kata sandi, kode verifikasi, atau data pelanggan.</p>
        <Suspense fallback={<p role="status">Memuat formulir…</p>}><Contact /></Suspense>
      </section>
    </div>
  </AuthCard>;
}

async function Contact() {
  await connection();
  const { INVOICE_SUPPORT_EMAIL, RESEND_API_KEY, RESEND_FROM } = process.env;
  if (!INVOICE_SUPPORT_EMAIL?.trim()) return <p>Layanan bantuan belum tersedia.</p>;
  const address = INVOICE_SUPPORT_EMAIL.trim();
  if (!/^[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(address)) return <p>Layanan bantuan belum tersedia.</p>;
  return <SupportForm fallbackEmail={RESEND_API_KEY?.trim() && RESEND_FROM?.trim() ? undefined : address} />;
}

async function Topics() {
  await connection();
  const current = mode();
  const publicMode = current === 'public';
  return <>
      {publicMode && (
      <section><h2>Kode email belum masuk?</h2><p><Link href="/konfirmasi" aria-labelledby="help-confirm">Cek alamat email dan folder spam. Kalau belum ada, buka <span id="help-confirm">Konfirmasi email</span> lalu pilih Kirim ulang kode.</Link></p></section>
      )}
      {(publicMode || current === 'beta') && <section><h2>Tidak bisa masuk?</h2><p><Link href="/lupa-sandi" aria-labelledby="help-reset">{publicMode ? 'Pastikan email sudah dikonfirmasi, atau buka ' : 'Buka '}<span id="help-reset">Lupa kata sandi</span> untuk memulihkan akun.</Link></p></section>}
      <section>
        <h2>Cara membuat dan mengirim invoice</h2>
        <p>{/* Native fragment navigation reveals the closed disclosure. */}
          <a href={current === 'local' ? '#panduan' : '/#panduan'} aria-labelledby="help-guide">Buka <span id="help-guide">panduan bergambar</span>. Setelah PDF disimpan, kirim sendiri ke pelanggan.</a>
        </p>
        {current === 'local' && <details className="welcome-guide"><summary>Panduan singkat: dari invoice sampai lunas</summary><GuideSteps local /></details>}
      </section>
  </>;
}
