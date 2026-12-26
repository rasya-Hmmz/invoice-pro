'use client';

import { useState } from 'react';
import InvoicePaper from './InvoicePaper';
import { emptySender } from '@/lib/sender-profile';
import { formatMoney } from '@/lib/invoice-format';

export default function InvoiceDemo() {
  const [paid, setPaid] = useState(false);
  const received = paid ? 200000 : 100000;
  const balance = 300000 - received;
  return <>
    <InvoicePaper sender={{ ...emptySender, sender_name: 'Studio Contoh' }} number="INV-CONTOH-001" client="Toko Contoh" issued="2026-12-01" due="2026-12-15"
      items={[{ description: 'Desain label produk', quantity: 2, unit_price: 150000, amount: 300000 }]} subtotal={300000} tax={0} taxRate={0} total={300000} received={received} balance={balance} notes="Contoh dokumen — bukan tagihan sebenarnya." />
    <div className="welcome-actions noprint"><button type="button" className="invoice-button" onClick={() => setPaid(!paid)}>{paid ? 'Ulangi demo' : 'Coba catat pembayaran Rp100.000'}</button></div>
    <span role="status" className="sr-only">Sisa tagihan contoh: {formatMoney(balance)}</span>
  </>;
}
