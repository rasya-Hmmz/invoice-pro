# QA halaman depan Invoice Pro

Cakupan: Chromium lokal, viewport 320, 390, 768, dan 1280 px; tema terang dan gelap. Tidak ada masalah terbuka di cakupan uji.

- CTA daftar tetap utama; tombol navigasi minimal 44 px dan halaman tidak meluber horizontal.
- Tautan lewati navigasi dan tautan bagian mengarahkan fokus ke tujuan. Enter membuka panduan, dan FAQ dapat dibuka seperti sebelumnya.
- Alur kerja dan panduan tidak muncul pada media cetak. Contoh invoice tetap terlihat.
- Tidak ada galat JavaScript dalam alur uji. Build Node 24 dan 39 tes lulus; lint tanpa error, satu warning lama di Sidebar.

Tangkapan layar: `halaman-depan-hp.png` di workspace browser QA `invoice-landing-polish`. Ini bukan uji di HP fisik atau produksi.
