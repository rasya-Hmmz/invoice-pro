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
      <section><h2>Salinan dan koreksi data</h2><p>Untuk meminta salinan atau koreksi data pribadi, buka <Link href="/bantuan">Bantuan</Link> dan isi formulir laporan. Jelaskan jenis permintaan dan data yang dimaksud. Jangan sertakan kata sandi, kode verifikasi, atau lampiran invoice.</p></section>
      <section><h2>Penyimpanan dan penghapusan akun</h2><p>Data ruang kerja disimpan selama akun Anda aktif. Mengarsipkan draf atau membatalkan invoice tidak menghapus data. Untuk menutup akun, buka <Link href="/bantuan">Bantuan</Link>, gunakan email yang terdaftar, dan tulis “Permintaan hapus akun”. Jangan sertakan kata sandi atau kode verifikasi.</p><p>Permintaan ditangani secara manual setelah kepemilikan akun diverifikasi. Kami menargetkan penghapusan data aktif dalam 30 hari setelah verifikasi, kecuali data yang perlu disimpan karena kewajiban hukum atau penyelesaian sengketa. Unduh salinan invoice yang Anda perlukan sebelum akun ditutup. File yang sudah Anda simpan atau bagikan tidak ikut terhapus.</p></section>
    </div>
  </AuthCard>;
}
