# Arsipku — Sistem Informasi Kearsipan Dinamis

Aplikasi web untuk mengelola arsip dinamis: **surat masuk**, **surat keluar**, dan **peminjaman arsip**. Dibuat dengan HTML, CSS, dan JavaScript murni (tanpa framework) dan di-deploy ke Vercel.

🔗 **Demo:** https://NAMA-PROYEK.vercel.app <!-- ganti setelah deploy -->

## Fitur

- Login sesi (nama + NIM) dengan validasi format NIM
- Dashboard: jumlah surat masuk/keluar, arsip dipinjam, dan yang terlambat dikembalikan
- CRUD surat masuk & surat keluar (tambah, edit, hapus) dengan cek nomor surat ganda
- Peminjaman arsip: status otomatis **Dipinjam / Terlambat / Dikembalikan**, lengkap dengan tanggal pengembalian
- Pencarian dan filter status di setiap tabel
- Export tabel ke CSV, backup & restore seluruh data ke/dari JSON
- Data tersimpan di `localStorage` (tidak hilang saat halaman di-refresh)
- Routing berbasis hash (`#/surat-masuk`, dst.)
- Tampilan modern: sidebar navigasi, dashboard berikon, halaman login dua kolom, responsif untuk HP

## Struktur Proyek

```
sistem-kearsipan/
├── index.html      # Struktur halaman
├── css/style.css   # Tampilan
├── js/app.js       # Logika aplikasi
└── README.md
```

## Menjalankan Secara Lokal

Cukup buka `index.html` di browser, atau pakai ekstensi **Live Server** di VS Code.

## Catatan Keamanan

Login di aplikasi ini hanya menyimpan identitas sesi di browser, **bukan** autentikasi sungguhan. Data tersimpan per browser, jadi tiap perangkat punya datanya sendiri. Untuk produksi, langkah lanjutnya adalah menambahkan backend + database (misalnya Laravel + MySQL, atau Supabase).

## Riwayat Perubahan

**v2.1:** desain ulang antarmuka (sidebar, dashboard, login baru) dan penggantian nama menjadi Arsipku.

**v1 → v2:**

- Memperbaiki fungsi `formatDate` dan `logout` yang hilang/terpotong
- Menutup celah XSS (input pengguna kini di-escape sebelum ditampilkan)
- Memperbaiki tanggal yang bisa bergeser satu hari karena zona waktu (UTC vs WIB)
- Validasi: tanggal kembali tidak boleh sebelum tanggal pinjam, tanggal surat tidak boleh di masa depan
- Menambah fitur edit, pencarian, dashboard, status terlambat, export CSV, backup/restore
- Memisahkan HTML, CSS, dan JS ke file masing-masing

## Pembuat

- Nama: _isi nama Anda_
- GitHub: _isi username GitHub Anda_
