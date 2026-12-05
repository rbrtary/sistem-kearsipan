'use strict';

/* =========================================================
   Arsipku — Sistem Informasi Kearsipan Dinamis v2.1
   Vanilla JS, data disimpan di localStorage.
   ========================================================= */

// ---------- Penyimpanan (localStorage, aman bila diblokir) ----------
const STORAGE_KEY = 'sikd_data_v2';
const SESSION_KEY = 'sikd_session_v2';

const storage = {
    get(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (err) {
            return fallback;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (err) {
            showToast('Data tidak bisa disimpan di browser ini.', 'error');
            return false;
        }
    },
    remove(key) {
        try { localStorage.removeItem(key); } catch (err) { /* abaikan */ }
    }
};

const state = {
    user: storage.get(SESSION_KEY, null),
    data: Object.assign({ masuk: [], keluar: [], pinjam: [] }, storage.get(STORAGE_KEY, {})),
    editing: { masuk: null, keluar: null, pinjam: null },
    search: { masuk: '', keluar: '', pinjam: '' },
    filterStatus: ''
};

function saveData() {
    storage.set(STORAGE_KEY, state.data);
}

// ---------- Utilitas ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

// Cegah XSS: semua teks dari pengguna di-escape sebelum masuk innerHTML
function escapeHTML(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Tanggal hari ini (zona waktu lokal) dalam format YYYY-MM-DD
function todayISO() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
    'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// "2026-12-06" -> "6 Desember 2026" (tanpa masalah zona waktu)
function formatDate(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
    const [y, m, d] = iso.split('-').map(Number);
    return `${d} ${BULAN[m - 1]} ${y}`;
}

function daysBetween(fromISO, toISO) {
    const a = new Date(fromISO + 'T00:00:00');
    const b = new Date(toISO + 'T00:00:00');
    return Math.round((b - a) / 86400000);
}

let toastTimer;
function showToast(message, type = 'success') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 2800);
}

// ---------- Modal ----------
let lastFocused = null;

function openModal(id) {
    lastFocused = document.activeElement;
    const modal = $('#' + id);
    modal.classList.add('open');
    const first = modal.querySelector('input, select, textarea, button:not(.close)');
    if (first) first.focus();
}

function closeModal(modal) {
    modal.classList.remove('open');
    if (lastFocused) lastFocused.focus();
}

document.addEventListener('click', (e) => {
    if (e.target.matches('[data-close]')) closeModal(e.target.closest('.modal'));
    else if (e.target.classList.contains('modal')) closeModal(e.target); // klik backdrop
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const open = $('.modal.open');
        if (open) closeModal(open);
    }
});

// Pengganti confirm() bawaan browser
function confirmAction(message) {
    return new Promise((resolve) => {
        $('#confirmText').textContent = message;
        openModal('modal-confirm');
        const modal = $('#modal-confirm');
        const yes = $('#confirmYes');
        const cleanup = (result) => {
            yes.removeEventListener('click', onYes);
            modal.removeEventListener('click', onCancel);
            closeModal(modal);
            resolve(result);
        };
        const onYes = () => cleanup(true);
        const onCancel = (e) => {
            if (e.target.matches('[data-close]') || e.target === modal) cleanup(false);
        };
        yes.addEventListener('click', onYes);
        modal.addEventListener('click', onCancel);
    });
}

// ---------- Validasi form ----------
function setError(input, message) {
    const err = $(`[data-error-for="${input.id}"]`);
    if (err) err.textContent = message || '';
    input.classList.toggle('invalid', Boolean(message));
}

function clearErrors(form) {
    $$('input, select, textarea', form).forEach((el) => setError(el, ''));
}

function requireFields(form) {
    let ok = true;
    $$('[required]', form).forEach((el) => {
        if (!el.value.trim()) {
            setError(el, 'Wajib diisi.');
            ok = false;
        }
    });
    return ok;
}

// ---------- Login / Logout ----------
$('#loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const nameEl = $('#loginName');
    const nimEl = $('#loginNIM');
    clearErrors(form);

    let ok = requireFields(form);
    const nim = nimEl.value.trim();
    if (nim && !/^\d{6,15}$/.test(nim)) {
        setError(nimEl, 'NIM harus berupa angka (6–15 digit).');
        ok = false;
    }
    if (!ok) return;

    state.user = { name: nameEl.value.trim(), nim };
    storage.set(SESSION_KEY, state.user);
    form.reset();
    enterApp();
    showToast('Login berhasil!');
});

$('#logoutBtn').addEventListener('click', async () => {
    if (!(await confirmAction('Keluar dari sistem? Data arsip tetap tersimpan di browser ini.'))) return;
    state.user = null;
    storage.remove(SESSION_KEY);
    $('#app').classList.add('hidden');
    $('#loginPage').classList.remove('hidden');
    history.replaceState(null, '', location.pathname);
    showToast('Anda telah logout.');
});

function enterApp() {
    $('#userName').textContent = state.user.name;
    $('#userNIM').textContent = state.user.nim;
    $('#aboutNama').textContent = state.user.name;
    $('#aboutNIM').textContent = state.user.nim;
    $('#welcomeName').textContent = state.user.name.split(' ')[0];
    $('#userAvatar').textContent = state.user.name
        .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
    $('#loginPage').classList.add('hidden');
    $('#app').classList.remove('hidden');
    if (!location.hash) location.hash = '#/home';
    else route();
}

// ---------- Routing berbasis hash (#/surat-masuk, dst.) ----------
const PAGES = ['home', 'surat-masuk', 'surat-keluar', 'peminjaman', 'tentang'];
const PAGE_TITLES = {
    'home': 'Dashboard',
    'surat-masuk': 'Surat Masuk',
    'surat-keluar': 'Surat Keluar',
    'peminjaman': 'Peminjaman Arsip',
    'tentang': 'Tentang Sistem'
};

function route() {
    if (!state.user) return;
    let page = location.hash.replace('#/', '');
    if (!PAGES.includes(page)) page = 'home';

    $$('.page').forEach((p) => p.classList.add('hidden'));
    $('#page-' + page).classList.remove('hidden');
    $('#pageTitle').textContent = PAGE_TITLES[page];
    document.title = `${PAGE_TITLES[page]} · Arsipku`;
    toggleSidebar(false);
    $$('.nav-link').forEach((a) => {
        const active = a.dataset.page === page;
        a.classList.toggle('active', active);
        if (active) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
    renderAll();
}
window.addEventListener('hashchange', route);

// ---------- Sidebar (mobile) ----------
function toggleSidebar(open) {
    $('#sidebar').classList.toggle('open', open);
    $('#sidebarBackdrop').classList.toggle('show', open);
}
$('#menuBtn').addEventListener('click', () => toggleSidebar(true));
$('#sidebarBackdrop').addEventListener('click', () => toggleSidebar(false));

// ---------- Konfigurasi modul surat (masuk & keluar) ----------
const SURAT = {
    masuk: {
        label: 'Surat Masuk',
        form: '#form-masuk',
        dateField: 'tanggalTerima',
        noField: 'noSuratMasuk',
        pihakField: 'asalSurat',
        perihalField: 'perihalMasuk',
        pihakLabel: 'Asal Surat',
        dateLabel: 'Tanggal Terima'
    },
    keluar: {
        label: 'Surat Keluar',
        form: '#form-keluar',
        dateField: 'tanggalKirim',
        noField: 'noSuratKeluar',
        pihakField: 'tujuanSurat',
        perihalField: 'perihalKeluar',
        pihakLabel: 'Tujuan',
        dateLabel: 'Tanggal Kirim'
    }
};

function openSuratForm(type, item = null) {
    const cfg = SURAT[type];
    const form = $(cfg.form);
    form.reset();
    clearErrors(form);
    state.editing[type] = item ? item.id : null;
    $(`#modal-${type}-title`).textContent = (item ? 'Edit ' : 'Tambah ') + cfg.label;
    $('#' + cfg.dateField).value = item ? item.tanggal : todayISO();
    $('#' + cfg.dateField).max = todayISO();
    if (item) {
        $('#' + cfg.noField).value = item.noSurat;
        $('#' + cfg.pihakField).value = item.pihak;
        $('#' + cfg.perihalField).value = item.perihal;
    }
    openModal('modal-' + type);
}

Object.keys(SURAT).forEach((type) => {
    const cfg = SURAT[type];
    $(cfg.form).addEventListener('submit', (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        clearErrors(form);
        if (!requireFields(form)) return;

        const dateEl = $('#' + cfg.dateField);
        const noEl = $('#' + cfg.noField);
        const record = {
            tanggal: dateEl.value,
            noSurat: noEl.value.trim(),
            pihak: $('#' + cfg.pihakField).value.trim(),
            perihal: $('#' + cfg.perihalField).value.trim()
        };

        if (record.tanggal > todayISO()) {
            setError(dateEl, 'Tanggal tidak boleh melebihi hari ini.');
            return;
        }
        const duplicate = state.data[type].some((s) =>
            s.noSurat.toLowerCase() === record.noSurat.toLowerCase() && s.id !== state.editing[type]);
        if (duplicate) {
            setError(noEl, 'Nomor surat ini sudah terdaftar.');
            return;
        }

        const editingId = state.editing[type];
        if (editingId) {
            const idx = state.data[type].findIndex((s) => s.id === editingId);
            if (idx > -1) state.data[type][idx] = { ...state.data[type][idx], ...record };
        } else {
            state.data[type].push({ id: uid(), ...record, createdAt: new Date().toISOString() });
        }
        saveData();
        closeModal(form.closest('.modal'));
        renderAll();
        showToast(editingId ? 'Data berhasil diperbarui.' : 'Data berhasil disimpan.');
    });
});

function renderSurat(type) {
    const tbody = $('#table-' + type);
    const q = state.search[type].toLowerCase();
    const rows = state.data[type]
        .filter((s) => !q || [s.noSurat, s.pihak, s.perihal].some((v) => v.toLowerCase().includes(q)))
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

    if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty">${q ? 'Tidak ada data yang cocok.' : 'Belum ada data.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = rows.map((s, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${formatDate(s.tanggal)}</td>
            <td>${escapeHTML(s.noSurat)}</td>
            <td>${escapeHTML(s.pihak)}</td>
            <td>${escapeHTML(s.perihal)}</td>
            <td class="actions">
                <button class="btn btn-ghost btn-sm" data-action="edit" data-type="${type}" data-id="${s.id}">Edit</button>
                <button class="btn btn-ghost-danger btn-sm" data-action="delete" data-type="${type}" data-id="${s.id}">Hapus</button>
            </td>
        </tr>`).join('');
}

// ---------- Modul peminjaman ----------
function statusOf(item) {
    if (item.tanggalDikembalikan) return 'Dikembalikan';
    if (todayISO() > item.tanggalKembali) return 'Terlambat';
    return 'Dipinjam';
}

function openPinjamForm(item = null) {
    const form = $('#form-pinjam');
    form.reset();
    clearErrors(form);
    state.editing.pinjam = item ? item.id : null;
    $('#modal-pinjam-title').textContent = item ? 'Edit Peminjaman Arsip' : 'Tambah Peminjaman Arsip';
    $('#tanggalPinjam').value = item ? item.tanggalPinjam : todayISO();
    if (item) {
        $('#namaPeminjam').value = item.namaPeminjam;
        $('#jenisArsip').value = item.jenisArsip;
        $('#tanggalKembali').value = item.tanggalKembali;
    }
    openModal('modal-pinjam');
}

$('#tanggalPinjam').addEventListener('change', (e) => {
    $('#tanggalKembali').min = e.target.value;
});

$('#form-pinjam').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    if (!requireFields(form)) return;

    const record = {
        namaPeminjam: $('#namaPeminjam').value.trim(),
        jenisArsip: $('#jenisArsip').value,
        tanggalPinjam: $('#tanggalPinjam').value,
        tanggalKembali: $('#tanggalKembali').value
    };
    if (record.tanggalKembali < record.tanggalPinjam) {
        setError($('#tanggalKembali'), 'Tanggal kembali tidak boleh sebelum tanggal pinjam.');
        return;
    }

    const editingId = state.editing.pinjam;
    if (editingId) {
        const idx = state.data.pinjam.findIndex((p) => p.id === editingId);
        if (idx > -1) state.data.pinjam[idx] = { ...state.data.pinjam[idx], ...record };
    } else {
        state.data.pinjam.push({ id: uid(), ...record, tanggalDikembalikan: null, createdAt: new Date().toISOString() });
    }
    saveData();
    closeModal(form.closest('.modal'));
    renderAll();
    showToast(editingId ? 'Peminjaman diperbarui.' : 'Peminjaman berhasil dicatat.');
});

function statusBadge(item) {
    const status = statusOf(item);
    let sub = '';
    if (status === 'Terlambat') sub = `<span class="sub">${daysBetween(item.tanggalKembali, todayISO())} hari</span>`;
    if (status === 'Dikembalikan') sub = `<span class="sub">${formatDate(item.tanggalDikembalikan)}</span>`;
    return `<span class="badge badge-${status}">${status}</span>${sub}`;
}

function renderPinjam() {
    const tbody = $('#table-pinjam');
    const q = state.search.pinjam.toLowerCase();
    const rows = state.data.pinjam
        .filter((p) => !q || [p.namaPeminjam, p.jenisArsip].some((v) => v.toLowerCase().includes(q)))
        .filter((p) => !state.filterStatus || statusOf(p) === state.filterStatus)
        .sort((a, b) => b.tanggalPinjam.localeCompare(a.tanggalPinjam));

    if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty">${q || state.filterStatus ? 'Tidak ada data yang cocok.' : 'Belum ada data.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = rows.map((p, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${escapeHTML(p.namaPeminjam)}</td>
            <td>${escapeHTML(p.jenisArsip)}</td>
            <td>${formatDate(p.tanggalPinjam)}</td>
            <td>${formatDate(p.tanggalKembali)}</td>
            <td>${statusBadge(p)}</td>
            <td class="actions">
                ${p.tanggalDikembalikan ? '' : `<button class="btn btn-ghost-success btn-sm" data-action="return" data-id="${p.id}">Kembalikan</button>
                <button class="btn btn-ghost btn-sm" data-action="edit" data-type="pinjam" data-id="${p.id}">Edit</button>`}
                <button class="btn btn-ghost-danger btn-sm" data-action="delete" data-type="pinjam" data-id="${p.id}">Hapus</button>
            </td>
        </tr>`).join('');
}

// ---------- Dashboard ----------
function renderDashboard() {
    const aktif = state.data.pinjam.filter((p) => !p.tanggalDikembalikan);
    const terlambat = aktif.filter((p) => statusOf(p) === 'Terlambat');
    $('#statMasuk').textContent = state.data.masuk.length;
    $('#statKeluar').textContent = state.data.keluar.length;
    $('#statDipinjam').textContent = aktif.length;
    $('#statTerlambat').textContent = terlambat.length;

    const tbody = $('#dashboardTable');
    const list = aktif.sort((a, b) => a.tanggalKembali.localeCompare(b.tanggalKembali)).slice(0, 5);
    tbody.innerHTML = list.length
        ? list.map((p) => `
            <tr>
                <td>${escapeHTML(p.namaPeminjam)}</td>
                <td>${escapeHTML(p.jenisArsip)}</td>
                <td>${formatDate(p.tanggalKembali)}</td>
                <td>${statusBadge(p)}</td>
            </tr>`).join('')
        : '<tr><td colspan="4" class="empty">Tidak ada arsip yang sedang dipinjam.</td></tr>';
}

function renderAll() {
    renderDashboard();
    renderSurat('masuk');
    renderSurat('keluar');
    renderPinjam();
}

// ---------- Aksi tabel (event delegation) ----------
document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, type, id } = btn.dataset;

    if (action === 'edit') {
        const item = state.data[type].find((x) => x.id === id);
        if (!item) return;
        if (type === 'pinjam') openPinjamForm(item);
        else openSuratForm(type, item);
    }

    if (action === 'delete') {
        if (!(await confirmAction('Yakin ingin menghapus data ini? Tindakan ini tidak bisa dibatalkan.'))) return;
        state.data[type] = state.data[type].filter((x) => x.id !== id);
        saveData();
        renderAll();
        showToast('Data dihapus.');
    }

    if (action === 'return') {
        const item = state.data.pinjam.find((p) => p.id === id);
        if (!item) return;
        if (!(await confirmAction(`Tandai arsip "${item.jenisArsip}" milik ${item.namaPeminjam} sudah dikembalikan?`))) return;
        item.tanggalDikembalikan = todayISO();
        saveData();
        renderAll();
        showToast('Arsip ditandai sudah dikembalikan.');
    }
});

$$('[data-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const type = btn.dataset.open;
        if (type === 'pinjam') openPinjamForm();
        else openSuratForm(type);
    });
});

$$('[data-search]').forEach((input) => {
    input.addEventListener('input', () => {
        state.search[input.dataset.search] = input.value.trim();
        renderAll();
    });
});

$('#filterStatus').addEventListener('change', (e) => {
    state.filterStatus = e.target.value;
    renderPinjam();
});

// ---------- Export CSV ----------
function toCSV(headers, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
}

function download(filename, content, mime) {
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

$$('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const type = btn.dataset.export;
        let csv;
        if (type === 'pinjam') {
            csv = toCSV(
                ['Nama Peminjam', 'Jenis Arsip', 'Tanggal Pinjam', 'Batas Kembali', 'Status', 'Tanggal Dikembalikan'],
                state.data.pinjam.map((p) => [p.namaPeminjam, p.jenisArsip, p.tanggalPinjam, p.tanggalKembali, statusOf(p), p.tanggalDikembalikan || ''])
            );
        } else {
            const cfg = SURAT[type];
            csv = toCSV(
                [cfg.dateLabel, 'No. Surat', cfg.pihakLabel, 'Perihal'],
                state.data[type].map((s) => [s.tanggal, s.noSurat, s.pihak, s.perihal])
            );
        }
        if (!state.data[type].length) {
            showToast('Belum ada data untuk diekspor.', 'error');
            return;
        }
        download(`${type}-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
        showToast('File CSV diunduh.');
    });
});

// ---------- Backup & restore JSON ----------
$('#exportJsonBtn').addEventListener('click', () => {
    download(`backup-kearsipan-${todayISO()}.json`, JSON.stringify(state.data, null, 2), 'application/json');
    showToast('Backup diunduh.');
});

$('#importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
        const parsed = JSON.parse(await file.text());
        const valid = ['masuk', 'keluar', 'pinjam'].every((k) => Array.isArray(parsed[k]));
        if (!valid) throw new Error('format');
        if (!(await confirmAction('Pulihkan backup? Data yang ada sekarang akan diganti.'))) return;
        state.data = { masuk: parsed.masuk, keluar: parsed.keluar, pinjam: parsed.pinjam };
        saveData();
        renderAll();
        showToast('Backup berhasil dipulihkan.');
    } catch (err) {
        showToast('File backup tidak valid.', 'error');
    }
});

// ---------- Inisialisasi ----------
$('#year').textContent = new Date().getFullYear();
$('#todayLabel').textContent = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
});
if (state.user) enterApp();
