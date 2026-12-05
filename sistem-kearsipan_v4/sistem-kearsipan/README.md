# Arsipku — Sistem Informasi Kearsipan Dinamis

Aplikasi web *fullstack* untuk mengelola arsip dinamis: **surat masuk**, **surat keluar**, **disposisi**, dan **peminjaman arsip**, lengkap dengan upload scan surat. Frontend JavaScript murni (ES Modules) dengan backend **Supabase** (Auth, PostgreSQL + Row Level Security, Storage), di-deploy ke **Vercel**.

🔗 **Demo:** https://NAMA-PROYEK.vercel.app <!-- ganti setelah deploy -->

> Coba cepat: buat akun di tab **Daftar**, lalu klik **Isi Data Contoh** di dashboard.

![Dashboard](docs/dashboard.png)

| Surat Masuk | Disposisi |
|---|---|
| ![Surat Masuk](docs/surat-masuk.png) | ![Disposisi](docs/disposisi.png) |

| Retensi Arsip | Laporan PDF |
|---|---|
| ![Retensi](docs/retensi.png) | ![Laporan](docs/laporan.png) |

| Login | Peminjaman Arsip |
|---|---|
| ![Login](docs/login.png) | ![Peminjaman](docs/peminjaman.png) |

## Fitur

- **Autentikasi** email + password (Supabase Auth); setiap akun punya ruang arsip sendiri
- **Surat masuk & keluar** dengan **nomor agenda otomatis** (`M-2026-001`, `K-2026-001`), kode klasifikasi, dan lokasi fisik (rak/boks)
- **Upload scan surat** (PDF/JPG/PNG/WebP, maks 5 MB) ke bucket privat; dibuka lewat *signed URL* yang kedaluwarsa 60 detik
- **Disposisi** surat masuk: tujuan, instruksi, batas waktu, status *Baru → Diproses → Selesai*
- **Peminjaman arsip** terhubung ke surat tertentu; status *Dipinjam / Terlambat / Dikembalikan* otomatis
- **Retensi arsip** (JRA): masa aktif + masa inaktif + nasib akhir per surat (default mengikuti kode klasifikasi); status *Aktif → Inaktif → Siap Musnah / Siap Diserahkan / Perlu Dinilai* dihitung otomatis; tindakan pemusnahan/penyerahan dicatat sebagai bukti
- **Laporan PDF** per periode: agenda surat masuk/keluar, rekap disposisi, peminjaman, dan daftar arsip jatuh tempo retensi — lengkap dengan ringkasan dan blok tanda tangan petugas
- **Grafik surat per bulan** (6/12 bulan) dalam SVG murni, dengan tooltip, legenda, dan tampilan tabel
- **Dashboard**: statistik, pengingat retensi, peminjaman aktif, disposisi yang belum selesai
- Pencarian, filter, sorting per kolom, export CSV, backup JSON, data contoh
- Responsif (sidebar geser di HP)

## Arsitektur

```
Browser (HTML/CSS/JS)  ──HTTPS──►  Supabase
  index.html                         ├─ Auth        : akun & sesi (JWT)
  js/app.js   (logika & render)      ├─ PostgreSQL  : surat, disposisi, peminjaman, profiles
  js/ui.js    (modal, form)          │                + Row Level Security per user
  js/utils.js (format, export)
  js/retensi.js (aturan JRA)          
  js/chart.js (grafik SVG)
  js/report.js (PDF, jsPDF lazy-load)       └─ Storage     : bucket privat "scan-surat"
  js/config.js (URL & publishable key)
        ▲
   Vercel (hosting statis)
```

### Skema database (`supabase/schema.sql`)

| Tabel | Isi | Aturan penting |
|---|---|---|
| `profiles` | nama pengguna | dibuat otomatis oleh trigger saat daftar |
| `surat` | arsip surat masuk/keluar + retensi | nomor surat unik per akun & jenis; nomor agenda diisi trigger; retensi 0–50 tahun, nasib akhir & tindakan dibatasi CHECK |
| `disposisi` | disposisi surat masuk | hanya boleh untuk surat **masuk** milik sendiri; ikut terhapus bila surat dihapus |
| `peminjaman` | peminjaman arsip | satu arsip hanya boleh punya **satu peminjaman aktif** (partial unique index); surat yang punya riwayat peminjaman tidak bisa dihapus |

## Keamanan

- **Row Level Security** di semua tabel: `user_id = auth.uid()` — akun lain tidak bisa membaca, mengubah, atau menghapus data Anda, meskipun memanggil API langsung
- Storage dibatasi per folder `<user_id>/…`, bucket privat, tipe & ukuran berkas dibatasi di server
- Validasi ganda: di form (UX) **dan** di database (CHECK constraint, unique index, foreign key)
- Input di-escape sebelum dirender (anti-XSS); export CSV aman dari *formula injection*
- Hanya *publishable key* yang ada di frontend; *secret/service_role key* tidak pernah dipakai

Kebijakan RLS sudah diuji dengan dua akun (akses silang, spoof `user_id`, upload ke folder orang lain, akses tanpa login — semuanya ditolak).

## Setup Sendiri

1. Buat proyek di [supabase.com](https://supabase.com) (paket Free cukup).
2. **SQL Editor → New query** → tempel isi `supabase/schema.sql` → **Run**. File ini idempotent: aman dijalankan ulang untuk upgrade (mis. v3.0 → v3.1).
3. **Authentication → URL Configuration** → isi *Site URL* dengan URL Vercel Anda.
4. Ganti `SUPABASE_URL` dan `SUPABASE_KEY` (publishable key) di `js/config.js`.
5. Deploy folder ini ke Vercel (preset **Other**, tanpa build command), atau jalankan lokal dengan Live Server.

> Karena memakai ES Modules, buka lewat server lokal (Live Server / `python3 -m http.server`), bukan klik ganda `index.html`.

## Roadmap

- [x] v2.x — aplikasi statis (localStorage), desain ulang, sorting, data contoh
- [x] v3.0 — Supabase: autentikasi, PostgreSQL + RLS, upload scan, disposisi, peminjaman terhubung arsip, nomor agenda otomatis
- [x] v3.1 — retensi arsip (aktif → inaktif → musnah/permanen), laporan PDF per periode, grafik bulanan
- [ ] v3.2 — peran pengguna (admin/petugas) dan arsip bersama dalam satu organisasi

## Pembuat

**Robert Aryawan Hartono** · GitHub [@rbrtary](https://github.com/rbrtary)
