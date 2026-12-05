// Utilitas umum (tanpa ketergantungan ke Supabase)

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// Cegah XSS: semua teks dari pengguna/database di-escape sebelum masuk innerHTML
export function escapeHTML(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const pad = (n) => String(n).padStart(2, '0');

// Tanggal lokal (bukan UTC) dalam format YYYY-MM-DD
export function todayISO() {
    return shiftDate(0);
}

export function shiftDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
    'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function formatDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '-';
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    return `${d} ${BULAN[m - 1]} ${y}`;
}

export function daysBetween(fromISO, toISO) {
    const a = new Date(fromISO + 'T00:00:00');
    const b = new Date(toISO + 'T00:00:00');
    return Math.round((b - a) / 86400000);
}

// M-2026-001 / K-2026-001
export function agendaLabel(surat) {
    if (!surat || !surat.nomor_agenda) return '-';
    const prefix = surat.jenis === 'masuk' ? 'M' : 'K';
    return `${prefix}-${surat.tanggal.slice(0, 4)}-${String(surat.nomor_agenda).padStart(3, '0')}`;
}

export function isEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}

export function safeFileName(name) {
    const cleaned = name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-');
    return cleaned.slice(-80) || 'berkas';
}

export function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

let toastTimer;
export function showToast(message, type = 'success') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
}

// Ubah error Supabase/Postgres menjadi pesan yang dimengerti pengguna
export function friendlyError(error) {
    if (!error) return 'Terjadi kesalahan.';
    const msg = String(error.message || error);
    if (error.code === '23505') return 'Data yang sama sudah ada.';
    if (error.code === '23503') return 'Data ini masih dipakai oleh data lain.';
    if (error.code === '23514') return 'Isian tidak memenuhi aturan (cek panjang teks dan tanggal).';
    if (error.code === '42501' || /row-level security/i.test(msg)) return 'Anda tidak punya akses ke data ini.';
    if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'Tidak bisa terhubung ke server. Periksa koneksi internet.';
    if (/jwt|session/i.test(msg)) return 'Sesi berakhir. Silakan masuk lagi.';
    if (/payload too large|exceeded the maximum allowed size/i.test(msg)) return 'Berkas terlalu besar (maks 5 MB).';
    if (/mime type|invalid.*type/i.test(msg)) return 'Jenis berkas tidak didukung (PDF, JPG, PNG, WebP).';
    return msg;
}

export function friendlyAuthError(error) {
    const msg = String(error?.message || error || '');
    if (/invalid login credentials/i.test(msg)) return 'Email atau password salah.';
    if (/email not confirmed/i.test(msg)) return 'Email belum dikonfirmasi. Cek inbox (atau folder spam) Anda.';
    if (/already registered|already been registered|user already exists/i.test(msg)) return 'Email ini sudah terdaftar. Silakan masuk.';
    if (/password.*(at least|should be)/i.test(msg)) return 'Password terlalu lemah. Gunakan minimal 8 karakter.';
    if (error?.status === 429 || /rate limit|too many/i.test(msg)) return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
    if (/signups not allowed/i.test(msg)) return 'Pendaftaran akun sedang dinonaktifkan.';
    return friendlyError(error);
}

// ---------- Export ----------
export function toCSV(headers, rows) {
    const esc = (v) => {
        let text = String(v ?? '');
        // Cegah CSV/formula injection: Excel menjalankan sel yang diawali = + - @ sebagai rumus
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return `"${text.replace(/"/g, '""')}"`;
    };
    return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}

export function download(filename, content, mime) {
    const blob = new Blob(['﻿' + content], { type: mime }); // BOM agar Excel membaca UTF-8
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

// ---------- Sorting ----------
export function compareBy(key, dir, getter = (item, k) => item[k]) {
    const mult = dir === 'asc' ? 1 : -1;
    return (a, b) => {
        const va = String(getter(a, key) ?? '');
        const vb = String(getter(b, key) ?? '');
        return va.localeCompare(vb, 'id', { numeric: true, sensitivity: 'base' }) * mult;
    };
}
