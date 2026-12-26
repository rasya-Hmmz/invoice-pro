# QA etalase

Cakupan: pratinjau lokal Chromium, desktop serta viewport 320 dan 390 px. Tidak ada isu fungsional terbuka dalam alur yang diuji. Kontak belum dikonfigurasi, dan deploy Vercel belum diuji.

- CTA demo, ubah invoice, catat DP, tolak pembayaran melebihi sisa, lunasi, reset: lulus.
- PDF browser berisi dokumen dengan status Lunas dan label contoh; kontrol demo tidak ikut.
- Tidak ada overflow horizontal pada tiga viewport dan tidak ada error JavaScript/CSP selama alur uji.
- `/api/invoices`, `/db/invoice.db`, dan `/vercel.json` mengembalikan 404 di pratinjau.
- Tiga tes Node lulus. Bukti browser: `landing.png`, `landing-hp.png`, `contoh-demo.pdf` di workspace QA `invoice-showcase`.
