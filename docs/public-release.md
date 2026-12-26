# Rilis Invoice Pro di Vercel — checklist staging

Deploy root proyek (Next.js) untuk aplikasi penuh; pilih Node.js 24.x di Vercel. `showcase/` tetap proyek etalase terpisah. Jangan deploy `db/`, file cadangan, atau data invoice lokal. Buat proyek Neon staging baru; uji hanya dengan data contoh.

## Lingkungan server

- `INVOICE_MODE=public` — mode lokal/beta tidak boleh dipakai untuk deploy publik.
- `INVOICE_BETA_ORIGIN` — satu origin HTTPS staging yang cocok persis dengan URL browser, tanpa garis miring akhir.
- `INVOICE_SUPPORT_EMAIL` — alamat email bantuan yang benar-benar dipantau. Atur sebelum build agar muncul di halaman Bantuan. Lengkapi ringkasan Privasi dengan kebijakan retensi, penghapusan akun, dan permintaan data sebelum rilis.
- `NEON_AUTH_BASE_URL` — Auth URL untuk branch staging.
- `NEON_AUTH_COOKIE_SECRET` — secret sesi, simpan sebagai variabel server.
- `INVOICE_DATABASE_URL` — connection string role runtime yang dibatasi, untuk `invoice_runtime`. Pilih pooled connection di Neon; parameter `sslmode=require` dan `channel_binding=require` bawaan diterima tanpa menurunkan verifikasi sertifikat; verifikasi koneksi dan TLS di staging. Jangan pakai admin/database owner atau service-role key. `INVOICE_DATABASE_CA` opsional untuk CA PEM resmi jika dibutuhkan; jangan nonaktifkan verifikasi TLS.

Pada database baru, terapkan `sql/invoice-postgres.sql` sebagai admin. Lalu terapkan `sql/business-profile-postgres.sql`, `sql/item-catalog-postgres.sql`, dan `sql/invoice-create-idempotency-postgres.sql` masing-masing sekali sebagai admin migrasi, sebelum menjalankan versi aplikasi ini. Pada database yang sudah punya skema invoice, jalankan hanya migrasi yang belum diterapkan. Buat role LOGIN terpisah, NOSUPERUSER dan NOBYPASSRLS, sebagai anggota `invoice_app`; set password acak melalui alat administrasi yang aman. Jangan simpan password di repo/chat atau log. Database menerapkan RLS pada invoice, item, pembayaran, dan kunci penyimpanan invoice. Backend menetapkan scope akun terverifikasi dalam transaksi Postgres, bukan dari input browser.

Klien API yang membuat invoice dengan `POST /api/invoices` dapat mengirim header `Idempotency-Key` (8–64 huruf ASCII, angka, atau tanda hubung; misalnya UUID). Gunakan kunci dan isian yang sama bila hasil simpan belum diketahui: simpan baru mengembalikan `201`, pengulangan mengembalikan invoice yang sama dengan `200`, perubahan isian untuk kunci terpakai mengembalikan `422`, dan invoice yang sudah dihapus mengembalikan `410`. Permintaan tanpa header tetap diterima, tetapi tidak dilindungi dari duplikat.

Di Neon Auth, aktifkan email/password. Tambahkan origin HTTPS staging sebagai trusted domain. Konfirmasi akun memakai kode email di `/konfirmasi`; uji pengiriman ke alamat nyata sebelum produksi. Registrasi tidak langsung membuka sesi aplikasi. Untuk uji lokal, jalankan build dengan `INVOICE_MODE=public`, `INVOICE_BETA_ORIGIN=http://localhost:5059`, lalu `next start -H 127.0.0.1 -p 5059`; selalu gunakan origin yang sama di browser dan jangan menggunakan database produksi sebagai target QA.

## Gate sebelum penggunaan nyata

1. Uji dua akun dengan email nyata: daftar, konfirmasi, masuk/keluar, ganti akun di tab lain; tab lama tidak boleh menyimpan atau membaca untuk akun baru.
2. Uji invoice, PDF, pembayaran, dan isolasi data serta restore dari cadangan. Cadangan JSON lewat aplikasi dibatasi 4 MiB dalam mode public. Siapkan cadangan database terjadwal, lalu coba restore ke proyek terisolasi.
3. Tinjau rate limiting, privasi, pemulihan akun dan jalur bantuan sebelum mengundang pengguna nyata. Pastikan paket Vercel mengizinkan penggunaan yang direncanakan.
4. Baru aktifkan URL produksi. Ulangi smoke test, pantau error, dan siapkan rollback. Jangan gunakan data toko asli sebagai tes.

`npm test` mencakup HTTP dengan SDK Auth menggunakan fixture lokal, serta Postgres melalui PGlite dan driver pg. Ini bukan pengganti uji layanan Neon/Vercel sungguhan atau beban konkuren produksi.
