import Link from 'next/link';
import AuthCard from '@/components/AuthCard';

export default function NotFound() {
  return <AuthCard label="TAUTAN TIDAK TERSEDIA" title="Halaman tidak ditemukan" description="Tautannya mungkin salah atau halaman sudah dipindahkan. Kembali ke beranda untuk mulai lagi.">
    <div className="document-actions not-found-actions"><Link href="/masuk" className="invoice-button">Masuk ke ruang kerja</Link></div>
  </AuthCard>;
}
