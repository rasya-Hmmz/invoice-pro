import Link from 'next/link';
import AuthCard from '@/components/AuthCard';

export const metadata = { title: 'Privasi' };

export default function Page() {
  return <AuthCard label="INFORMASI DATA" title="Privasi" description="Ringkasan data yang digunakan Invoice Pro." reading currentPage="/privasi">
    <div className="public-info">
      <section><h2>Akun</h2><p>Email digunakan untuk masuk, konfirmasi, dan pemulihan akun melalui Neon Auth. Browser memakai cookie agar sesi masuk tetap berfungsi.</p></section>
      <section><h2>Invoice dan pembayaran</h2><p>Invoice yang disimpan dapat memuat identitas pengirim, kontak pelanggan, rincian barang atau jasa, dan catatan pembayaran. Dalam mode online, invoice tersimpan di database ruang kerja akun Anda.</p></section>
      <section><h2>Data di perangkat</h2><p>Preferensi tema, profil pengirim, dan isian draf dapat tersimpan di browser. Email pendaftaran disimpan sementara di tab yang sama untuk mengisi form konfirmasi; kata sandi dan kode tidak ikut disimpan untuk pengisian otomatis ini. Jangan gunakan perangkat bersama untuk mengisi data pelanggan jika pengguna lain bisa mengakses profil browser yang sama.</p></section>
      <section><h2>PDF dan cadangan</h2><p>Orang yang menerima PDF atau file cadangan dari Anda bisa membukanya. Simpan dan bagikan file tersebut hanya kepada orang yang berhak.</p></section>
      <section><h2>Pertanyaan tentang data</h2><p>Lihat halaman <Link href="/bantuan">Bantuan</Link>. Ringkasan ini belum mencakup kebijakan retensi, penghapusan akun, dan permintaan data.</p></section>
    </div>
  </AuthCard>;
}
