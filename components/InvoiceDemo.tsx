'use client';

import { useState } from 'react';
import Link from 'next/link';
import InvoicePaper from './InvoicePaper';
import { emptySender } from '@/lib/sender-profile';
import { formatMoney } from '@/lib/invoice-format';

export default function InvoiceDemo({ preview = false, destination }: { preview?: boolean; destination?: string }) {
  const [client, setClient] = useState('Toko Contoh');
  const [price, setPrice] = useState('150000');
  const [quantity, setQuantity] = useState(2);
  const [received, setReceived] = useState(preview ? 150000 : 0);
  const unit = Number(price);
  const total = unit * quantity;
  const balance = total - received;
  const deposit = Math.floor(total / 2);
  const paper = <InvoicePaper simulation sender={{ ...emptySender, sender_name: 'Studio Contoh' }} number="INV-CONTOH-001" client={client} issued="2026-12-01" due="2026-12-15"
    items={[{ description: 'Desain label produk', quantity, unit_price: unit, amount: total }]} subtotal={total} tax={0} taxRate={0} total={total} received={received} balance={balance} notes="Simulasi · Bukan tagihan asli" />;
  if (preview) return paper;
  return <div className="demo-layout">
    <div className="invoice-form invoice-fields noprint">
      <label>Pelanggan<input value={client} maxLength={40} onChange={e => setClient(e.target.value)} /></label>
      <label>Harga per desain (Rp)<input inputMode="numeric" value={price} onChange={e => {
        if (/^\d{0,8}$/.test(e.target.value)) { setPrice(e.target.value); setReceived(0); }
      }} /></label>
    </div>
    <div className="welcome-actions noprint">
      <button className="invoice-button" type="button" disabled={quantity === 1} onClick={() => { setQuantity(quantity - 1); setReceived(0); }}>− Kurangi desain</button>
      <button className="invoice-button" type="button" disabled={quantity === 9} onClick={() => { setQuantity(quantity + 1); setReceived(0); }}>+ Tambah desain</button>
    </div>
    <p className="welcome-note noprint">Mengubah nama pelanggan tetap menyimpan DP. Pilih Mulai transaksi baru untuk mengosongkan pembayaran.</p>
    {paper}
    <div className="welcome-actions noprint">
      {balance > 0 && <button type="button" className="invoice-button primary" onClick={() => setReceived(received || !deposit ? total : deposit)}>
        {received || !deposit ? `Lunasi ${formatMoney(balance)}` : `Catat DP ${formatMoney(deposit)}`}
      </button>}
      <button type="button" className="invoice-button" onClick={() => { setClient('Toko Contoh'); setPrice('150000'); setQuantity(2); setReceived(0); }}>Mulai transaksi baru</button>
    </div>
    <p role="status" className="welcome-note noprint">{!total ? 'Masukkan harga untuk mencoba pembayaran.' : !balance ? 'Lunas! Semua pembayaran sudah tercatat.' : `Sisa tagihan: ${formatMoney(balance)}. Mengubah harga atau jumlah desain mengulang pembayaran.`}</p>
    {received > 0 && destination && <div className="welcome-actions noprint">
      <Link href={destination} className="invoice-button primary">Buat invoice pertama</Link>
      {destination !== '/invoices/new' && <span>{destination === '/daftar' ? 'Daftar gratis' : 'Masuk'} untuk mulai. Data demo tidak disalin.</span>}
    </div>}
  </div>;
}
