# Arsipku — Sistem Informasi Kearsipan Dinamis

Aplikasi web untuk mengelola arsip dinamis: **surat masuk**, **surat keluar**, dan **peminjaman arsip**. Dibangun dengan HTML, CSS, dan JavaScript murni (tanpa framework) dan di-deploy ke Vercel.

🔗 **Demo:** https://arsipku-sistem-kearsipan.vercel.app/

> Coba cepat: login dengan nama bebas + NIM angka (6–15 digit), lalu klik **Isi Data Contoh** di dashboard.

![Dashboard](docs/dashboard.png)

| Login | Peminjaman Arsip |
|---|---|
| ![Login](docs/login.png) | ![Peminjaman](docs/peminjaman.png) |

## Fitur

- **Dashboard**: jumlah surat masuk/keluar, arsip dipinjam, dan yang terlambat dikembalikan
- **Surat masuk & keluar**: tambah, edit, hapus, cek nomor surat ganda
- **Peminjaman arsip**: status otomatis *Dipinjam / Terlambat / Dikembalikan* + jumlah hari keterlambatan
- **Pencarian, filter status, dan sorting per kolom** (klik judul kolom)
- **Export CSV**, **backup & restore** seluruh data (JSON)
- **Isi Data Contoh** untuk mencoba aplikasi tanpa input manual
- Data tersimpan di `localStorage`; routing berbasis hash (`#/surat-masuk`, dst.)
- Antarmuka responsif: sidebar, dashboard berikon, sidebar geser di HP

## Keamanan & Kualitas

- Semua input pengguna di-escape sebelum dirender (mencegah XSS)
- Export CSV aman dari *formula injection* (sel yang diawali `= + - @` diberi prefix `'`)
- Data dari localStorage dan file backup divalidasi per record; data rusak dilewati, bukan membuat aplikasi error
- Modal dengan *focus trap*, tombol Esc, dan header tabel yang bisa dioperasikan dengan keyboard
- Tanggal diproses sebagai tanggal lokal (tidak bergeser karena UTC vs WIB)

## Keputusan Teknis

| Keputusan | Alasan |
|---|---|
| JavaScript murni, tanpa framework | Fokus pada dasar DOM, event delegation, dan state management |
| `localStorage` | Versi ini sengaja tanpa backend agar bisa di-deploy sebagai situs statis gratis |
| Hash routing | Bekerja di hosting statis tanpa konfigurasi rewrite |

**Keterbatasan:** login hanya identitas sesi di browser (bukan autentikasi), dan data tersimpan per browser. Ini akan diselesaikan di v3.

## Roadmap

- [x] v2.0 — perbaikan bug, CRUD lengkap, validasi, export/backup
- [x] v2.1 — desain ulang antarmuka
- [x] v2.2 — sorting kolom, data contoh, perbaikan keamanan CSV, validasi restore, focus trap
- [ ] v3.0 — backend Supabase: autentikasi, database PostgreSQL, upload scan surat, disposisi
- [ ] v3.1 — retensi arsip, laporan PDF, grafik

## Struktur Proyek

```
sistem-kearsipan/
├── index.html      # Struktur halaman
├── css/style.css   # Tampilan
├── js/app.js       # Logika aplikasi
├── docs/           # Screenshot untuk README
└── README.md
```

## Menjalankan Secara Lokal

Buka `index.html` di browser, atau gunakan ekstensi **Live Server** di VS Code.

## Pembuat

**Robert Aryawan Hartono** · GitHub [@rbrtary](https://github.com/rbrtary)
