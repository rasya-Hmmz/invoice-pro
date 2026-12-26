# QA panduan awal Invoice Pro

Pratinjau lokal `/`, Chromium viewport 320, 390, dan 1280 px. Panduan tertutup secara bawaan; tombol **Buat akun gratis** tetap menonjol. Enter membuka panduan, ketiga gambar WebP termuat dan tidak menyebabkan scroll horizontal. Panduan tidak tampil pada media cetak dan invoice contoh tetap terlihat. Tidak ada galat JavaScript dalam alur uji.

Gambar diambil dari antarmuka aplikasi pada SQLite uji terpisah, berisi data contoh saja. Tidak ada migrasi, perubahan form, perubahan perhitungan, atau pengujian OTP cloud. Build Node 24 dan 38 tes lulus; lint tanpa error, satu warning lama pada Sidebar.
