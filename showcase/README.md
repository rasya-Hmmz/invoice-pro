# Invoice Pro — Etalase publik

Pratinjau lokal dari repo: `node showcase/preview.mjs`. Buka `http://127.0.0.1:5071`. Tes: `node --test showcase/test.mjs`.

## Sebelum tayang di Vercel

1. Isi `public/contact.js` dengan nomor WhatsApp yang memang boleh ditampilkan ke publik (contoh format: `62…`, angka saja). Kalau kosong, tidak ada tujuan palsu; demo tetap bisa dipakai.
2. Buat proyek Vercel **terpisah** untuk etalase. Jika terhubung ke repo ini, set **Root Directory** ke `showcase`, **Framework Preset** ke Other, **Output Directory** ke `public`, dan tanpa build command. Alternatif: buat repo khusus dengan isi folder `showcase` saja. Jangan upload folder induk proyek lewat CLI. Tidak perlu env var, database, atau API.
3. Pastikan akun/tim Vercel menggunakan paket yang mengizinkan penggunaan komersial untuk mencari calon klien. Jangan langsung memilih atau membeli paket tanpa persetujuan pemilik akun.
4. Cek URL publik dan pastikan halaman demo berfungsi. `/api/invoices` dan `/db/invoice.db` tidak boleh tersedia. Cek link WhatsApp menuju nomor bisnis yang benar tanpa mengirim pesan uji ke orang lain.

Demo memproses data di memori halaman, tanpa backend atau penyimpanan browser. File PDF dibuat lewat dialog cetak dan selalu diberi label contoh. Aplikasi pelanggan, data invoice, login beta, dan konfigurasi Supabase bukan bagian dari etalase.
