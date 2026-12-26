# Checklist pemilik Invoice Pro sebelum rilis

- **Akun dan data:** pakai akun hosting/database milik pemilik, aktifkan 2FA, simpan kredensial di password manager dan variabel server. Jangan unggah `db/invoice.db`, file cadangan, atau `.env.local`. Jangan gunakan akun admin database di runtime.
- **Staging sebelum produksi:** autentikasi Neon perlu lolos uji email dan login sungguhan. Pakai dua email tes, cek konfirmasi, masuk/keluar, tab lama, dan isolasi baca/tulis/ekspor. Gunakan contoh, bukan data pelanggan.
- **Kenyamanan:** minta satu pengguna baru dari UMKM membuat invoice dari HP tanpa dibantu, simpan PDF, tandai terkirim, catat DP. Cek jaringan lambat/gagal, keterbacaan pesan, dan jalan kembali saat salah langkah. Uji HP fisik dan satu browser desktop.
- **Pemulihan:** atur backup terjadwal terpisah dari server, pulihkan ke staging, lalu cocokkan nominal dan riwayat. Catat cara rollback versi aplikasi serta pemulihan data; jangan rollback DB produksi tanpa mengecek dampaknya.
- **Operasional:** siapkan kontak bantuan, penjelasan privasi, proses pemulihan akun, monitoring error, dan pemilik yang menerima notifikasi. Tetapkan kapan menutup pendaftaran sementara jika ada insiden atau masalah email.
- **Keputusan rilis:** pemilik menyetujui hasil staging dan rencana pemulihan; baru buka pendaftaran umum. Build lulus bukan pengganti uji online.
