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
    <details className={styles.mobileMenu}>
      <summary>Menu</summary>
      <div>
        <a href="#cara-kerja">Cara kerja</a>
        <a href="#faq">FAQ</a>
        <Link href="/bantuan">Bantuan</Link>
      </div>
    </details>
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
  if (current === 'public') return <><a href="/demo" className="invoice-button primary">Coba demo tanpa daftar</a><Link href="/daftar" className="invoice-button">Buat akun gratis</Link></>;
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
      <Link href="/" aria-current="page" className="invoice-brand"><BrandMark />Invoice Pro</Link>
      <Suspense fallback={null}><WelcomeNavigation /></Suspense>
    </header>
    <main className="welcome-wrap" id="konten-utama" tabIndex={-1}>
      <div className="welcome-grid">
        <section className="welcome-copy noprint" aria-labelledby="welcome-title">
          <h1 id="welcome-title">Buat invoice, unduh PDF, dan catat pembayaran.</h1>
          <p className="welcome-lede">Catat uang muka atau cicilan pelanggan. Invoice Pro menghitung sisa tagihan setiap kali Anda mencatat pembayaran.</p>
          <div className="welcome-actions"><Suspense fallback={null}><PrimaryAction /></Suspense></div>
        </section>
        <section className="welcome-example" aria-labelledby="example-title">
          <div className="example-label noprint"><h2 id="example-title">Contoh invoice</h2><span>Setelah bayar DP</span></div>
          <InvoiceDemo preview />
        </section>
      </div>
      <section className="welcome-how noprint" id="cara-kerja" aria-labelledby="how-title" tabIndex={-1}>
        <div className="welcome-section-heading"><h2 id="how-title">Cara kerja Invoice Pro</h2></div>
        <details className="welcome-guide">
          <summary>Panduan singkat: 3 langkah dengan gambar</summary>
          {/* A fragment inside the disclosure lets the browser reveal it on navigation. */}
          <GuideSteps />
        </details>
      </section>
      <section className="welcome-faq noprint" id="faq" aria-labelledby="faq-title" tabIndex={-1}>
        <div className="welcome-section-heading"><h2 id="faq-title">Pertanyaan umum</h2></div>
        <details className="welcome-faq-item">
          <summary>Apakah demo menyimpan data saya?</summary>
          <p>Tidak. Gunakan data contoh untuk mencoba pembayaran. Buat akun gratis untuk menyimpan invoice Anda.</p>
        </details>
        <details className="welcome-faq-item">
          <summary>Bagaimana cara membuat invoice berulang?</summary>
          <p>Atur jadwal mingguan atau bulanan. Setiap periode, konfirmasi pembuatan draf baru. Periksa draf dan kirim sendiri ke pelanggan.</p>
        </details>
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
