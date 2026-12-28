import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';

import BrandMark from '@/components/BrandMark';
import PublicFooter from '@/components/PublicFooter';
import GuideSteps from '@/components/GuideSteps';
import InvoiceDemo from '@/components/InvoiceDemo';
import { mode } from '@/lib/beta-config';
import styles from '@/components/public-surface.module.css';

async function WelcomeNavigation() {
  await connection();
  return <nav className="welcome-links" aria-label="Navigasi halaman depan">
    <Link href="/" aria-current="page">Beranda</Link>
    <a href="#cara-kerja">Cara kerja</a>
    <a href="#faq">FAQ</a>
    <Link href="/bantuan">Bantuan</Link>
    <Link href="/masuk" className="invoice-button">Masuk</Link>
    {mode() === 'public' && <Link href="/daftar" className="invoice-button primary">Daftar</Link>}
  </nav>;
}

async function PrimaryAction() {
  await connection();
  const current = mode();
  const demo = <a href="/demo" className="invoice-button">Coba demo tanpa daftar</a>;
  if (current === 'public') return <><Link href="/daftar" className="invoice-button primary">Buat akun gratis</Link>{demo}</>;
  if (current === 'local') return <><Link href="/invoices/new" className="invoice-button primary">Buat invoice</Link>{demo}</>;
  return <>
    {current === 'beta' && <a href="/demo" className="invoice-button primary">Coba demo tanpa daftar</a>}
    <Link href="/masuk" className={current === 'beta' ? 'invoice-button' : 'invoice-button primary'} aria-describedby={current === 'beta' ? 'beta-note' : undefined}>Masuk ke akun</Link>
    {current !== 'beta' && demo}
    {current === 'beta' && <span id="beta-note" className="welcome-note" style={{ display: 'flex', alignItems: 'center' }}>Akses beta hanya melalui undangan.</span>}
  </>;
}

export default function WelcomePage() {
  return <div className={`welcome-page ${styles.landing}`}>
    <a href="#konten-utama" className="welcome-skip noprint">Lewati ke konten</a>
    <header className="welcome-nav welcome-wrap noprint">
      <Link href="/" className="invoice-brand"><BrandMark />Invoice Pro</Link>
      <Suspense fallback={null}><WelcomeNavigation /></Suspense>
    </header>
    <main className="welcome-wrap" id="konten-utama" tabIndex={-1}>
      <div className="welcome-grid">
        <section className="welcome-copy noprint" aria-labelledby="welcome-title">
          <p className="welcome-kicker">UNTUK FREELANCER DAN PEMILIK USAHA</p>
          <h1 id="welcome-title">Buat invoice dan pantau sisa tagihan.</h1>
          <p className="welcome-lede">Simpan invoice sebagai PDF, kirim ke pelanggan, lalu catat setiap pembayaran dari uang muka hingga lunas.</p>
          <div className="welcome-actions"><Suspense fallback={null}><PrimaryAction /></Suspense></div>
        </section>
        <section className="welcome-example" aria-labelledby="example-title">
          <div className="example-label noprint"><h2 id="example-title">Contoh invoice</h2><span>Pratinjau PDF</span></div>
          <InvoiceDemo preview />
        </section>
      </div>
      <section className="welcome-how noprint" id="cara-kerja" aria-labelledby="how-title" tabIndex={-1}>
        <div className="welcome-section-heading"><p className="welcome-kicker">ALUR KERJA</p><h2 id="how-title">Cara kerja Invoice Pro</h2></div>
        <ol className="welcome-overview" role="list">
          <li><span aria-hidden="true">01</span><strong>Buat invoice</strong><p>Isi nama pelanggan dan rincian barang atau jasa.</p></li>
          <li><span aria-hidden="true">02</span><strong>Kirim PDF</strong><p>Kirim lewat WhatsApp atau email, lalu tandai invoice sebagai terkirim.</p></li>
          <li><span aria-hidden="true">03</span><strong>Catat pembayaran</strong><p>Masukkan jumlah yang diterima. Sisa tagihan langsung diperbarui.</p></li>
        </ol>
        <details className="welcome-guide">
          <summary>Panduan singkat dengan gambar</summary>
          {/* A fragment inside the disclosure lets the browser reveal it on navigation. */}
          <GuideSteps />
        </details>
      </section>
      <section className="welcome-faq noprint" id="faq" aria-labelledby="faq-title" tabIndex={-1}>
        <div className="welcome-section-heading"><p className="welcome-kicker">SEBELUM MULAI</p><h2 id="faq-title">Pertanyaan umum</h2></div>
        <details className="welcome-faq-item">
          <summary>Invoice dikirim otomatis?</summary>
          <p>Tidak. Simpan invoice sebagai PDF, lalu kirim sendiri ke pelanggan lewat WhatsApp atau email.</p>
        </details>
        <details className="welcome-faq-item">
          <summary>Bisa catat DP atau cicilan?</summary>
          <p>Bisa. Catat setiap pembayaran yang masuk. Sisa tagihan berkurang sampai lunas.</p>
        </details>
        <details className="welcome-faq-item">
          <summary>Akun lain bisa melihat invoice saya?</summary>
          <p>Tidak. Invoice di ruang kerja hanya bisa diakses dari akun yang membuatnya. PDF yang Anda bagikan bisa dibuka oleh penerimanya.</p>
        </details>
      </section>
    </main>
    <PublicFooter />
  </div>;
}
