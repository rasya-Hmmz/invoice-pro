import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';
import GuideSteps from '@/components/GuideSteps';
import AuthCard from '@/components/AuthCard';
import styles from '@/components/public-surface.module.css';

export const metadata = { title: 'Bantuan' };

const supportEmail = process.env.INVOICE_SUPPORT_EMAIL?.trim() ?? '';
const supportReady = /^[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(supportEmail) && supportEmail.length <= 254;

export default function Page() {
  return <AuthCard label="PUSAT BANTUAN" title="Bantuan" description="Langkah cepat saat akun atau invoice bermasalah." reading currentPage="/bantuan">
    <div className={`public-info ${styles.helpTopics}`}>
      <Suspense fallback={<p role="status">Memuat…</p>}><Topics /></Suspense>
      <section className="support-contact"><h2>Butuh bantuan langsung?</h2>{supportReady ? <><p>Ceritakan kendalanya tanpa menyertakan kata sandi, kode email, atau data pelanggan.</p><a className="invoice-button support-email" href={`mailto:${supportEmail}`}><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/></svg>Kirim email bantuan</a></> : <p>Kontak dukungan belum tersedia. Jangan bagikan kata sandi, kode email, atau file invoice melalui kanal yang tidak Anda kenal.</p>}</section>
    </div>
  </AuthCard>;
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
