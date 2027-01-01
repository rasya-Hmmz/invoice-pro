'use client';

import { useCallback, useState, type ReactNode } from 'react';
import InvoicePaper from './InvoicePaper';
import { emptySender } from '@/lib/sender-profile';
import { formatMoney } from '@/lib/invoice-format';

const validCount = /^(?:[1-9]\d{0,2})?$/;
const validPrice = /^\d{0,8}$/;

export default function InvoiceDemo({ preview = false, children }: { preview?: boolean; children?: ReactNode }) {
  const [client, setClient] = useState('Toko Contoh');
  const [description, setDescription] = useState('Desain label produk');
  const [price, setPrice] = useState('150000');
  const [count, setCount] = useState('2');
  const quantity = Number(count);
  const [received, setReceived] = useState(preview ? 150000 : 0);
  const adoptEarlyEdits = useCallback((fields: HTMLDivElement | null) => {
    fields?.dispatchEvent(new Event('demo-ready'));
    // Native inputs can receive edits before React attaches its change handlers.
    for (const input of fields?.querySelectorAll('input') ?? []) {
      if (input.value === input.defaultValue) continue;
      switch (input.name) {
        case 'client': setClient(input.value); break;
        case 'description': setDescription(input.value); break;
        case 'quantity':
          if (validCount.test(input.value)) setCount(input.value);
          else input.value = input.defaultValue;
          break;
        case 'price':
          if (validPrice.test(input.value)) setPrice(input.value);
          else input.value = input.defaultValue;
          break;
      }
    }
  }, []);
  const unit = Number(price);
  const total = unit * quantity;
  const balance = total - received;
  const deposit = Math.floor(total / 2);
  const paper = <InvoicePaper simulation sender={{ ...emptySender, sender_name: 'Studio Contoh' }} number="INV-CONTOH-001" client={client} issued="2026-12-01" due="2026-12-15"
    items={[{ description: description.trim(), quantity, unit_price: unit, amount: total }]} subtotal={total} tax={0} taxRate={0} total={total} received={received} balance={balance} notes="Simulasi · Bukan tagihan asli" />;
  if (preview) return paper;
  return <div className="demo-layout">
    <div ref={adoptEarlyEdits} className="invoice-form invoice-fields noprint">
      <label>Pelanggan<input name="client" value={client} maxLength={40} onChange={e => setClient(e.target.value)} /></label>
      <label>Deskripsi<input name="description" value={description} placeholder="Kaos atau jasa servis" maxLength={80} onChange={e => {
        setDescription(e.target.value);
        setReceived(0);
      }} /></label>
      <label>Kuantitas<input name="quantity" pattern={validCount.source} inputMode="numeric" value={count} onChange={e => {
        if (validCount.test(e.target.value)) {
          setCount(e.target.value);
          setReceived(0);
        }
      }} /></label>
      <label>Harga satuan (Rp)<input name="price" pattern={validPrice.source} inputMode="numeric" value={price} onChange={e => {
        if (validPrice.test(e.target.value)) { setPrice(e.target.value); setReceived(0); }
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
    {received > 0 && children}
  </div>;
}
