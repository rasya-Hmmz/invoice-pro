import Link from 'next/link';

export default function FirstInvoice() {
  return (
    <div className="list-message first-invoice">
      <strong>Belum ada invoice</strong>
      <p>Isi profil bisnis untuk menambahkan identitas pengirim, atau langsung buat invoice. Ketik rincian barang atau jasa langsung di invoice.</p>
      <Link href="/invoices/new" className="invoice-button primary">Buat invoice pertama</Link>
      <Link href="/profil-bisnis" className="invoice-button subtle">Isi profil bisnis</Link>
    </div>
  );
}