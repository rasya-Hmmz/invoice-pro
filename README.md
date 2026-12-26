# Invoice Pro

Aplikasi tagihan lokal. Buat invoice, cek pratinjau, simpan, atau cetak dokumen A4 dari halaman detail. Status **Terkirim** adalah penanda manual, bukan pengiriman email otomatis. Ringkasan pembayaran menghitung invoice berstatus Terkirim dan Lunas secara terpisah; draf tidak dihitung sebagai pembayaran.

## Menjalankan

```sh
npm ci
npm run dev
```

Buka `http://localhost:5000`. Gunakan versi Node yang menyediakan `node:sqlite` (proyek diverifikasi dengan Node 26).

- `npm test` membangun aplikasi dan menjalankan tes nyata terhadap server dan database sementara.
- `npm run build` lalu `npm start` untuk menjalankan hasil build.
- Data lokal tersimpan di `db/invoice.db`. Jangan masukkan database atau file cadangan berisi data klien ke Git.
- `INVOICE_DB_PATH` bisa diatur ke lokasi database lain untuk pengujian atau pemisahan data.
- Mode **lokal** tidak punya login. Jangan buka ke internet. `npm run dev` memilih mode lokal bila `INVOICE_MODE` tidak diisi; untuk menjalankan build secara lokal, set `INVOICE_MODE=local` dan bind ke `127.0.0.1`.
- Build produksi menolak akses data bila mode tidak diatur. Lihat `docs/beta.md` untuk beta tertutup atau `docs/public-release.md` untuk mode pendaftaran umum.

## Pemakaian rutin

- Daftar mengingat pencarian dan filter di tab yang sama. Setelah buka sebuah invoice, kembali ke daftar untuk melanjutkan dari baris itu jika masih cocok dengan filter. Pilih **Hapus filter** untuk menampilkan semua.
- Di layar HP, tiap item dipisah dan diberi nomor. Bilah bawah menampilkan total di atas tombol **Pratinjau** dan **Simpan**. Dari pratinjau, **Kembali ke form** mengembalikan posisi sebelum berpindah.
- Kalau ada isian yang perlu dibetulkan, pesan muncul di bawah kolomnya dan form pindah ke kolom pertama yang bermasalah. **Detail tambahan** terbuka bila ada kesalahan di dalamnya.

- Dari invoice **Terkirim**, klik **Catat pembayaran** untuk mencatat DP, cicilan, atau pelunasan. Masukkan jumlah yang diterima dan tanggalnya. Status **Dibayar sebagian** berarti masih ada sisa. Koreksi entri yang salah lewat **Riwayat pembayaran → Koreksi**. Alasan dan entri asli tetap tersimpan; catat pembayaran yang benar secara terpisah. Koreksi bukan pengembalian dana.
- Pengingat dan dokumen menampilkan sisa jika pembayaran sebagian tercatat. Rekap pembayaran mencatat tiap entri di bulan diterima. Cadangan JSON menyertakan riwayat; cadangan versi lama tetap bisa dipulihkan.

- Di **Ringkasan pembayaran**, klik **Unduh rekap**. Pilih bulan lalu **Invoice terbit** (tanggal terbit, tanpa draf) atau **Pembayaran masuk** (tanggal pembayaran tercatat). Invoice lunas lama tanpa tanggal tidak dimasukkan ke rekap pembayaran. CSV memakai UTF-8 dan pemisah koma.

- Buka detail invoice **Terkirim**, klik **Salin pengingat**, lalu edit dan salin pesannya untuk ditempel ke WhatsApp atau chat lain. Fitur ini tidak mengirim pesan dan tidak mengubah status invoice.

- Saat **Buat invoice**, ketik minimal dua karakter di **Nama klien**. Pilih kontak dari riwayat agar nama, email, dan alamat terisi. Kontak bisa dibetulkan di **Detail tambahan**, atau isi manual untuk klien baru.

- Filter **Lewat jatuh tempo** hanya menampilkan invoice Terkirim dengan tanggal sebelum hari ini di perangkat. Invoice jatuh tempo hari ini, Draf, dan Lunas tidak ikut. Tagihan yang terlambat masih masuk filter Terkirim dan ringkasan menunggu pembayaran.
- Setelah mengirim PDF, pilih **Tandai terkirim** di detail. Draf tersimpan bisa diedit atau diarsipkan lewat **Lainnya → Arsipkan draf** dengan alasan wajib. Arsip tetap tersedia di filter **Diarsipkan** dan cadangan, tetapi tidak bisa diedit atau dikirim. Buat duplikat untuk memulai draf baru. Invoice yang sudah terbit terkunci. Untuk mengganti invoice, buat revisi dari menu **Lainnya**, lalu batalkan invoice asal sebelum menandai revisi terkirim. Invoice dengan pembayaran aktif tidak bisa dibatalkan.

- Daftar tagihan adalah panel utama; ringkasan pembayaran dan cadangan berada di samping di desktop dan di bawah daftar di ponsel. Pratinjau dan dokumen tersimpan berbagi format, dengan kertas A4 putih di kedua tema.

- **Duplikat invoice** dari halaman detail membuka form yang sudah terisi. Salinan baru dibuat saat disimpan; nomor, status, serta tanggal tidak menyalin dokumen asal.
- Isian buat, edit, dan duplikat yang belum disimpan dipulihkan di browser yang sama. Pilih **Buang draf** untuk menghapus isian lokal. Draf tidak masuk cadangan.
- Buka **Profil bisnis** untuk menyimpan nama, alamat, kontak, logo opsional (PNG, JPG, WebP), dan informasi pembayaran. Di mode online profil ikut akun; di mode lokal dan beta undangan profil tetap di browser ini. Invoice baru otomatis memakai profil tersebut. Detail tambahan di editor bisa menyesuaikan pengirim per invoice.
- Ketik barang atau jasa, jumlah, dan harga langsung di editor. Data katalog lama tetap tersedia lewat `/katalog`, tetapi tidak ditampilkan di menu atau editor.
- Setelah pembayaran lunas, buka **Lihat kuitansi** di detail invoice untuk cetak atau simpan PDF. Jika koreksi pembayaran membuat tagihan belum lunas, kuitansi tidak tersedia lagi di aplikasi.
- Setiap invoice menyimpan salinan profilnya sendiri untuk pratinjau, PDF, dan cadangan. Perubahan profil tidak mengubah invoice lama. Profil dan katalog tidak ikut cadangan JSON invoice.
- Di bawah daftar, buka **Cadangan data** untuk unduh atau pulihkan JSON (maksimal 20 MB). Nomor invoice yang sudah ada tidak diubah. Isian draf yang belum disimpan tetap lokal di browser, bukan bagian dari cadangan. Untuk cadangan file SQLite langsung, hentikan server sebelum menyalin `db/invoice.db`.

## Struktur

- `app/` — halaman dan endpoint HTTP.
- `components/InvoiceEditor.tsx` — formulir bersama untuk buat/edit beserta pratinjau.
- `components/InvoicePaper.tsx` — dokumen yang sama untuk pratinjau dan cetak.
- `lib/invoice-totals.ts` — pembulatan tiap item, subtotal, dan pajak hingga dua desimal, dipakai klien dan server.
- `lib/invoice-input.ts` — validasi data yang masuk ke server.
- `lib/invoice-store.ts` — baca/tulis SQLite dan transaksi.
