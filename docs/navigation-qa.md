# QA navigasi publik dan ruang kerja

- Audit awal Chromium 320 px: beranda, masuk, daftar, konfirmasi, lupa/reset sandi, bantuan, privasi, daftar invoice, profil, katalog, dan editor baru; tidak ada overflow horizontal atau galat JavaScript yang tercatat.
- Temuan dan perbaikan: katalog sebelumnya ditemukan di daftar saja; Bantuan tidak punya akses langsung di ruang kerja; URL yang salah memakai 404 generik; detail invoice tidak menawarkan kembali saat sedang memuat. Navigasi ruang kerja kini tetap tersedia di layar utama dan 404 memiliki jalan kembali ke beranda.
- Verifikasi build baru: 53 tes lulus. Browser 320 px dengan SQLite terpisah memeriksa daftar, editor, katalog, profil, detail invoice lunas, kuitansi, kembali dari kuitansi, tautan Bantuan, dan 404. Mode cetak menyembunyikan header dan tetap menampilkan invoice.
- Tidak diuji dalam audit ini: OTP Neon sungguhan, dua akun nyata, HP fisik, dan printer fisik. Tidak ada perubahan skema basis data, isi invoice, atau hitungan.
