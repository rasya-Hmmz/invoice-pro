'use client';

import { useState } from 'react';
import Link from 'next/link';
import InvoicePaper from './InvoicePaper';
import { emptySender } from '@/lib/sender-profile';
import { formatMoney } from '@/lib/invoice-format';

export default function InvoiceDemo({ preview = false, destination }: { preview?: boolean; destination?: string }) {
  const [client, setClient] = useState('Toko Contoh');
  const [description, setDescription] = useState('Desain label produk');
  const [price, setPrice] = useState('150000');
  const [count, setCount] = useState('2');
  const quantity = Number(count);
  const [received, setReceived] = useState(preview ? 150000 : 0);
  const unit = Number(price);
  const total = unit * quantity;
  const balance = total - received;
  const deposit = Math.floor(total / 2);
  const paper = <InvoicePaper simulation sender={{ ...emptySender, sender_name: 'Studio Contoh' }} number="INV-CONTOH-001" client={client} issued="2026-12-01" due="2026-12-15"
    items={[{ description: description.trim(), quantity, unit_price: unit, amount: total }]} subtotal={total} tax={0} taxRate={0} total={total} received={received} balance={balance} notes="Simulasi · Bukan tagihan asli" />;
  if (preview) return paper;
  return <div className="demo-layout">
    <div className="invoice-form invoice-fields noprint">
      <label>Pelanggan<input value={client} maxLength={40} onChange={e => setClient(e.target.value)} /></label>
      <label>Deskripsi<input name="description" value={description} placeholder="Kaos atau jasa servis" maxLength={80} onChange={e => {
        setDescription(e.target.value);
        setReceived(0);
      }} /></label>
      <label>Kuantitas<input name="quantity" inputMode="numeric" value={count} onChange={e => {
        if (/^(?:[1-9]\d{0,2})?$/.test(e.target.value)) {
          setCount(e.target.value);
          setReceived(0);
        }
      }} /></label>
      <label>Harga satuan (Rp)<input name="price" inputMode="numeric" value={price} onChange={e => {
        if (/^\d{0,8}$/.test(e.target.value)) { setPrice(e.target.value); setReceived(0); }
      }} /></label>
    </div>
    <p className="welcome-note noprint">Mengubah nama pelanggan tetap menyimpan DP. Pilih Mulai transaksi baru untuk mengosongkan pembayaran.</p>
    {paper}
    <div className="welcome-actions noprint">
      {description.trim() && balance > 0 && <button type="button" className="invoice-button primary" onClick={() => setReceived(received || !deposit ? total : deposit)}>
        {received || !deposit ? `Lunasi ${formatMoney(balance)}` : `Catat DP ${formatMoney(deposit)}`}
      </button>}
      <button type="button" className="invoice-button" onClick={() => { setClient('Toko Contoh'); setDescription('Desain label produk'); setPrice('150000'); setCount('2'); setReceived(0); }}>Mulai transaksi baru</button>
      <button type="button" className="invoice-button" disabled={!description.trim() || !total} onClick={() => window.print()}>Cetak / Simpan PDF</button>
    </div>
    <p role="status" className="welcome-note noprint">{!description.trim() || !total ? 'Isi deskripsi, kuantitas, dan harga satuan untuk mencoba pembayaran.' : !balance ? 'Lunas! Semua pembayaran sudah tercatat.' : `Sisa tagihan: ${formatMoney(balance)}. Mengubah rincian barang atau jasa mengulang pembayaran.`}</p>
    {received > 0 && destination && <div className="welcome-actions noprint">
      <Link href={destination} className="invoice-button primary">Buat invoice pertama</Link>
      {destination !== '/invoices/new' && <span>{destination === '/daftar' ? 'Daftar gratis' : 'Masuk'} untuk mulai. Data demo tidak disalin.</span>}
    </div>}
  </div>;
}
