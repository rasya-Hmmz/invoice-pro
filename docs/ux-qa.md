# QA pengalaman kerja Invoice Pro

Cakupan: Chromium dengan SQLite uji terisolasi, ukuran viewport 320, 390, dan 1280 px. Tidak ada masalah terbuka dalam alur yang diuji.

- Daftar kosong: tombol invoice pertama dan profil bisnis terlihat; filter tersembunyi sampai ada tagihan.
- Form HP: simpan kosong memfokuskan kolom pertama yang salah. Setelah diisi, invoice tersimpan, konfirmasi dan langkah selanjutnya terlihat.
- Status terkirim membuka pencatatan pembayaran; navigasi kembali menampilkan baris invoice dan filter tanpa overflow horizontal. Konfirmasi simpan tidak tampil lagi saat membuka ulang.
- Simulasi gagal jaringan: pesan tampil dan Coba lagi memulihkan daftar tanpa refresh.
- Build Node 24 berhasil dan 36 tes lulus. Lint tanpa error, satu warning lama di Sidebar.

Belum diuji di HP fisik atau staging Neon/Vercel.
