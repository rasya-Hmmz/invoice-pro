# Rilis Invoice Pro di Vercel — checklist staging

Deploy root proyek (Next.js) untuk aplikasi penuh; pilih Node.js 24.x di Vercel. `showcase/` tetap proyek etalase terpisah. Jangan deploy `db/`, file cadangan, atau data invoice lokal. Buat proyek Neon staging baru; uji hanya dengan data contoh.

## Lingkungan server

- `INVOICE_MODE=public` — mode lokal/beta tidak boleh dipakai untuk deploy publik.
- `INVOICE_BETA_ORIGIN` — satu origin HTTPS staging yang cocok persis dengan URL browser, tanpa garis miring akhir.
- `INVOICE_SUPPORT_EMAIL` — alamat tujuan laporan bantuan yang dipantau. Atur `RESEND_API_KEY` sebagai rahasia server dan `RESEND_FROM` sebagai alamat dari domain yang sudah diverifikasi di Resend. Gunakan alamat pengirim bawaan Resend hanya untuk tes ke email akun Resend.
- Terapkan `sql/support-limit-postgres.sql` sekali sebagai admin setelah skema dasar. Formulir laporan mengembalikan `503` jika pembatasan bersama belum tersedia. Setelah migrasi, uji satu kiriman dan cek kotak masuk tujuan.
- Kebijakan Privasi menetapkan penutupan akun secara manual dengan target 30 hari setelah verifikasi. Sebelum rilis, uji prosedur ini pada akun uji: pastikan kepemilikan melalui email terdaftar, beri kesempatan mengunduh invoice, cabut akses di Neon Auth, dan hapus data aktif milik akun tersebut setelah memeriksa kewajiban penyimpanan. Batasi akses ke data yang wajib dipertahankan dan catat penyelesaian tanpa menyalin data pelanggan ke log.
- `NEON_AUTH_BASE_URL` — Auth URL untuk branch staging.
- `NEON_AUTH_COOKIE_SECRET` — secret sesi, simpan sebagai variabel server.
- `INVOICE_DATABASE_URL` — connection string role runtime yang dibatasi, untuk `invoice_runtime`. Pilih pooled connection di Neon; parameter `sslmode=require` dan `channel_binding=require` bawaan diterima tanpa menurunkan verifikasi sertifikat; verifikasi koneksi dan TLS di staging. Jangan pakai admin/database owner atau service-role key. `INVOICE_DATABASE_CA` opsional untuk CA PEM resmi jika dibutuhkan; jangan nonaktifkan verifikasi TLS.

Pada database baru, terapkan `sql/invoice-postgres.sql` sebagai admin. Lalu terapkan `sql/business-profile-postgres.sql`, `sql/item-catalog-postgres.sql`, `sql/invoice-create-idempotency-postgres.sql`, dan `sql/invoice-recurring-postgres.sql` masing-masing sekali sebagai admin migrasi, sebelum menjalankan versi aplikasi ini. Pada database yang sudah punya skema invoice, jalankan hanya migrasi yang belum diterapkan. Buat role LOGIN terpisah, NOSUPERUSER dan NOBYPASSRLS, sebagai anggota `invoice_app`; set password acak melalui alat administrasi yang aman. Jangan simpan password di repo/chat atau log. Database menerapkan RLS pada invoice, item, pembayaran, dan kunci penyimpanan invoice. Backend menetapkan scope akun terverifikasi dalam transaksi Postgres, bukan dari input browser.

Klien API yang membuat invoice dengan `POST /api/invoices` dapat mengirim header `Idempotency-Key` (8–64 huruf ASCII, angka, atau tanda hubung; misalnya UUID). Gunakan kunci dan isian yang sama bila hasil simpan belum diketahui: simpan baru mengembalikan `201`, pengulangan mengembalikan invoice yang sama dengan `200`, perubahan isian untuk kunci terpakai mengembalikan `422`, dan invoice yang sudah dihapus mengembalikan `410`. Permintaan tanpa header tetap diterima, tetapi tidak dilindungi dari duplikat.

Di Neon Auth, aktifkan email/password. Tambahkan origin HTTPS staging sebagai trusted domain. Konfirmasi akun memakai kode email di `/konfirmasi`; uji pengiriman ke alamat nyata sebelum produksi. Registrasi tidak langsung membuka sesi aplikasi. Untuk uji lokal, jalankan build dengan `INVOICE_MODE=public`, `INVOICE_BETA_ORIGIN=http://localhost:5059`, lalu `next start -H 127.0.0.1 -p 5059`; selalu gunakan origin yang sama di browser dan jangan menggunakan database produksi sebagai target QA.

## Penagihan dan invoice berulang

Daftar invoice memakai hari lokal browser untuk jatuh tempo hari ini dan tujuh hari sesudahnya. Rincian umur piutang memakai sisa tagihan invoice terkirim saja; tanggal lama yang tidak valid ditampilkan terpisah. Pilih kelompok untuk menyaring daftar.

Buka **Daftar invoice → Invoice berulang**. Satu invoice sumber hanya bisa memiliki satu jadwal; draf hasil jadwal dan revisi tidak bisa menjadi sumber. Jadwal mingguan/bulanan menyimpan salinan isi invoice asal dan jarak dari tanggal terbit ke jatuh tempo. Bulanan memakai tanggal awal atau hari terakhir pada bulan yang lebih pendek. Periode tersedia menurut WIB dan harus dibuat satu per satu, berurutan, setelah pengguna menekan konfirmasi. Hasilnya draf baru tanpa pembayaran atau persetujuan; tidak pernah diterbitkan atau dikirim otomatis. Jeda sebelum menghentikan pemakaian template; mengedit atau mengarsipkan invoice asal tidak mengubah jadwal. Mengulang permintaan periode yang sama membuka invoice yang sama, termasuk bila sudah diarsipkan.

Cadangan JSON aplikasi memuat invoice hasil jadwal, tetapi tidak memuat jadwal atau riwayat pembuatan periode. Untuk memulihkan pekerjaan berulang, pulihkan database beserta kedua tabel jadwal sebelum melanjutkan; jangan membuat ulang jadwal dari JSON tanpa mencocokkan periode yang sudah dibuat.

## Gate sebelum penggunaan nyata

1. Uji dua akun dengan email nyata: daftar, konfirmasi, masuk/keluar, ganti akun di tab lain; tab lama tidak boleh menyimpan atau membaca untuk akun baru.
2. Uji invoice, PDF, pembayaran, dan isolasi data serta restore dari cadangan. Cadangan JSON lewat aplikasi dibatasi 4 MiB dalam mode public. Siapkan cadangan database terjadwal, lalu coba restore ke proyek terisolasi.
3. Tinjau rate limiting, privasi, pemulihan akun dan jalur bantuan sebelum mengundang pengguna nyata. Pastikan paket Vercel mengizinkan penggunaan yang direncanakan.
4. Baru aktifkan URL produksi. Ulangi smoke test, pantau error, dan siapkan rollback. Jangan gunakan data toko asli sebagai tes.

`npm test` mencakup HTTP dengan SDK Auth menggunakan fixture lokal, serta Postgres melalui PGlite dan driver pg. Ini bukan pengganti uji layanan Neon/Vercel sungguhan atau beban konkuren produksi.
