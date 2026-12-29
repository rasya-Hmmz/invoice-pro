import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';
import InvoiceDemo from '@/components/InvoiceDemo';
import BrandMark from '@/components/BrandMark';
import styles from '@/components/public-surface.module.css';

export const metadata = { title: 'Demo invoice' };

async function DemoAction() {
  await connection();
  const current = mode();
  const destination = current === 'local' ? '/invoices/new' : current === 'public' ? '/daftar' : '/masuk';
  return <div className="welcome-actions noprint">
    <Link href={destination} className="invoice-button primary">Buat invoice pertama</Link>
    {destination !== '/invoices/new' && <span>{destination === '/daftar' ? 'Daftar gratis' : 'Masuk'} untuk mulai. Data demo tidak disalin.</span>}
  </div>;
}

export default function DemoPage() {
  return <main className={`welcome-page ${styles.landing}`}>
    <div className="welcome-wrap demo-wrap">
      <nav className="welcome-nav noprint" aria-label="Navigasi demo">
        <Link href="/" className="invoice-brand"><BrandMark />Invoice Pro</Link>
        <Link href="/" className="invoice-button">Kembali ke beranda</Link>
      </nav>
      <section className="welcome-example" aria-labelledby="example-title">
        <div className="example-label noprint"><h1 id="example-title">Demo invoice</h1><span>Data tidak disimpan</span></div>
        <InvoiceDemo><Suspense fallback={null}><DemoAction /></Suspense></InvoiceDemo>
      </section>
    </div>
  </main>;
}
