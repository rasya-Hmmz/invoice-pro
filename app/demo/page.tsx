import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { mode } from '@/lib/beta-config';
import InvoiceDemo from '@/components/InvoiceDemo';
import BrandMark from '@/components/BrandMark';
import styles from '@/components/public-surface.module.css';

// Only the static demo markup needs a preview while the React bundle downloads.
const earlyPreview = `{
  const demo = document.currentScript.closest('section').querySelector('.demo-layout');
  const fields = demo.querySelector('.invoice-fields');
  const accepted = new Map();
  const money = new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0});
  function show(selector, value) {
    const node = demo.querySelector(selector).firstChild;
    node.data = value;
  }
  function update(event) {
    const input = event.target;
    if (!input.validity.valid) {
      input.value = accepted.get(input) ?? input.defaultValue;
      return;
    }
    accepted.set(input, input.value);
    const value = input.value.trim();
    if (input.name === 'client') return show('.paper-parties > div:last-child .paper-name', value || '—');
    if (input.name === 'description') return show('.paper-table tbody td', value || '—');
    const quantity = fields.querySelector('[name=quantity]');
    const price = fields.querySelector('[name=price]');
    if (!quantity.validity.valid || !price.validity.valid) return;
    const total = money.format(Number(quantity.value) * Number(price.value));
    show('tbody td:nth-child(2)', Number(quantity.value).toLocaleString('id-ID'));
    show('tbody td:nth-child(3)', money.format(Number(price.value)));
    show('tbody td:nth-child(4)', total);
    show('.paper-totals div:first-child dd', total);
    show('.paper-total dd', total);
    show('.paper-balance dd', total);
  }
  fields.addEventListener('input', update);
  fields.addEventListener('demo-ready', () => {
    fields.removeEventListener('input', update);
  }, {once:true});
}`;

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
        <div hidden dangerouslySetInnerHTML={{ __html: `<script>${earlyPreview}</script>` }} />
      </section>
    </div>
  </main>;
}
