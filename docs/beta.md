# Staging beta undangan — belum untuk publik

- Satu akun = satu ruang kerja. Neon menangani login; akun yang diterima juga harus masuk daftar ID di server. Browser tidak menentukan database mana yang dibuka.
- Tahap ini memakai file SQLite terpisah per akun. Jangan gunakan filesystem sementara atau beberapa instance, dan jangan memindahkan `db/invoice.db` ke server beta. Migrasi ke Postgres belum dikerjakan.
- Tetap gunakan data contoh sampai uji login dengan Neon nyata, audit akses, backup dan pemulihan, serta uji pergantian akun di browser selesai.

## Konfigurasi staging

Isi berikut lewat lingkungan staging atau `.env.local` yang tidak dikomit:

```dotenv
INVOICE_MODE=beta
INVOICE_BETA_ORIGIN=https://alamat-staging-anda.example
NEON_AUTH_BASE_URL=https://HOST_NEON/neondb/auth
NEON_AUTH_COOKIE_SECRET=SECRET_SESI_MINIMAL_32_KARAKTER
INVOICE_BETA_USERS=UUID-AKUN-1,UUID-AKUN-2
INVOICE_BETA_DB_DIR=/lokasi/penyimpanan-persisten/invoice-beta
```

Gunakan proyek Neon staging terpisah. Matikan pendaftaran publik dan sediakan dua akun QA dengan email dan sandi. Salin hanya UUID akun ke daftar akses. Jangan masukkan sandi pengguna atau access token ke konfigurasi aplikasi; simpan secret sesi hanya di server. URL staging harus HTTPS; untuk QA loopback bisa memakai HTTP dengan `INVOICE_BETA_ORIGIN` sesuai URL yang dibuka, tanpa garis miring terakhir.

Sebelum mengundang pengguna nyata, verifikasi lewat staging: pengguna anonim ditolak, akun di luar daftar ditolak, akun A dan B tidak berbagi data, keluar akun memutus akses, dan data bertahan setelah restart serta bisa dipulihkan dari backup.

`npm test` menjalankan tes produksi lokal. Tes beta memakai server Auth pengganti yang hanya hidup selama tes, bukan layanan Neon cloud.
