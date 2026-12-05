/* =========================================================
   Arsipku v3.0 — Sistem Informasi Kearsipan Dinamis
   Frontend vanilla JS (ES Modules) + Supabase (Auth, PostgreSQL, Storage)
   ========================================================= */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, BUCKET, MAX_FILE_SIZE, ALLOWED_TYPES } from './config.js';
import {
    $, $$, escapeHTML, todayISO, shiftDate, formatDate, daysBetween, agendaLabel, isEmail,
    safeFileName, formatBytes, showToast, friendlyError, friendlyAuthError, toCSV, download, compareBy
} from './utils.js';
import { openModal, closeModal, confirmAction, setError, clearErrors, requireFields, setBusy } from './ui.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// ---------- State ----------
const state = {
    session: null,
    profile: null,
    surat: [],
    disposisi: [],
    pinjam: [],
    search: { masuk: '', keluar: '', pinjam: '' },
    filterStatus: '',
    sort: {
        masuk: { key: 'tanggal', dir: 'desc' },
        keluar: { key: 'tanggal', dir: 'desc' },
        pinjam: { key: 'tanggal_pinjam', dir: 'desc' }
    },
    editingSurat: null,   // { jenis, id|null }
    editingPinjam: null,  // id|null
    dispSuratId: null
};

const userId = () => state.session?.user?.id;
const suratById = (id) => state.surat.find((s) => s.id === id);
const suratOf = (jenis) => state.surat.filter((s) => s.jenis === jenis);
const totalData = () => state.surat.length + state.pinjam.length;

const JENIS = {
    masuk: { label: 'Surat Masuk', dateLabel: 'Tanggal Terima', pihakLabel: 'Asal Surat' },
    keluar: { label: 'Surat Keluar', dateLabel: 'Tanggal Kirim', pihakLabel: 'Tujuan' }
};

// ---------- Sinkronisasi data ----------
function setSync(text) {
    $('#syncStatus').textContent = text || '';
}

async function loadAll() {
    setSync('Memuat…');
    const [s, d, p] = await Promise.all([
        sb.from('surat').select('*').order('tanggal', { ascending: false }),
        sb.from('disposisi').select('*').order('created_at', { ascending: true }),
        sb.from('peminjaman').select('*').order('tanggal_pinjam', { ascending: false })
    ]);
    for (const res of [s, d, p]) if (res.error) throw res.error;
    state.surat = s.data || [];
    state.disposisi = d.data || [];
    state.pinjam = p.data || [];
    setSync('');
}

async function refresh() {
    try {
        await loadAll();
    } catch (err) {
        setSync('Gagal memuat');
        showToast(friendlyError(err), 'error');
    }
    renderAll();
}

// ---------- Auth ----------
function showAuthMessage(text, type = 'error') {
    const el = $('#authMessage');
    el.textContent = text;
    el.className = `auth-msg ${type}`;
}

function hideAuthMessage() {
    $('#authMessage').className = 'auth-msg hidden';
}

function switchTab(tab) {
    $$('.tab').forEach((t) => {
        const active = t.dataset.tab === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
    });
    $('#loginForm').classList.toggle('hidden', tab !== 'login');
    $('#registerForm').classList.toggle('hidden', tab !== 'register');
    $('#authSubtitle').textContent = tab === 'login'
        ? 'Masuk untuk mulai mengelola arsip Anda.'
        : 'Buat akun gratis untuk ruang arsip pribadi Anda.';
    hideAuthMessage();
}
$$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

$('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    hideAuthMessage();
    if (!requireFields(form)) return;
    const email = $('#loginEmail').value.trim();
    if (!isEmail(email)) return setError($('#loginEmail'), 'Format email tidak valid.');

    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true, 'Masuk…');
    const { error } = await sb.auth.signInWithPassword({ email, password: $('#loginPassword').value });
    setBusy(btn, false);
    if (error) return showAuthMessage(friendlyAuthError(error));
    $('#loginPassword').value = '';
});

$('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    hideAuthMessage();
    if (!requireFields(form)) return;
    const nama = $('#regNama').value.trim();
    const email = $('#regEmail').value.trim();
    const password = $('#regPassword').value;
    if (!isEmail(email)) return setError($('#regEmail'), 'Format email tidak valid.');
    if (password.length < 8) return setError($('#regPassword'), 'Password minimal 8 karakter.');

    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true, 'Membuat akun…');
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { nama } } });
    setBusy(btn, false);
    if (error) return showAuthMessage(friendlyAuthError(error));

    // Supabase mengembalikan user tanpa identities jika email sudah terdaftar (perlindungan enumerasi)
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return showAuthMessage('Email ini sudah terdaftar. Silakan masuk.');
    }
    if (!data.session) {
        form.reset();
        switchTab('login');
        $('#loginEmail').value = email;
        showAuthMessage(`Akun dibuat! Kami mengirim link konfirmasi ke ${email}. Klik link tersebut, lalu masuk.`, 'info');
    }
    // Jika konfirmasi email dimatikan, session langsung ada → onAuthStateChange membuka aplikasi
});

$('#logoutBtn').addEventListener('click', async () => {
    if (!(await confirmAction('Keluar dari Arsipku?', 'Keluar'))) return;
    await sb.auth.signOut();
});

async function loadProfile() {
    const { data, error } = await sb.from('profiles').select('nama').eq('id', userId()).maybeSingle();
    const fallback = state.session.user.user_metadata?.nama || state.session.user.email.split('@')[0];
    state.profile = { nama: (!error && data?.nama) || fallback, email: state.session.user.email };
}

let currentUserId = null;
async function handleSession(session) {
    state.session = session;
    const newId = session?.user?.id || null;
    $('#bootScreen').classList.add('hidden');

    if (!newId) {
        if (currentUserId) {
            // Baru saja logout: kembalikan ke tab Masuk dengan form bersih
            $('#loginForm').reset();
            $('#registerForm').reset();
            switchTab('login');
        }
        currentUserId = null;
        Object.assign(state, { profile: null, surat: [], disposisi: [], pinjam: [] });
        $('#app').classList.add('hidden');
        $('#loginPage').classList.remove('hidden');
        $$('.modal.open').forEach((m) => closeModal(m));
        if (location.hash) history.replaceState(null, '', location.pathname);
        return;
    }
    if (newId === currentUserId) return; // token refresh, user sama
    currentUserId = newId;

    await loadProfile();
    const { nama, email } = state.profile;
    $('#userName').textContent = nama;
    $('#userEmail').textContent = email;
    $('#aboutNama').textContent = nama;
    $('#aboutEmail').textContent = email;
    $('#welcomeName').textContent = nama.split(/\s+/)[0];
    $('#userAvatar').textContent = nama.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

    $('#loginPage').classList.add('hidden');
    $('#app').classList.remove('hidden');
    hideAuthMessage();
    if (!location.hash || !location.hash.startsWith('#/')) history.replaceState(null, '', '#/home');
    route();
    await refresh();
}

// ---------- Routing berbasis hash ----------
const PAGE_TITLES = {
    'home': 'Dashboard',
    'surat-masuk': 'Surat Masuk',
    'surat-keluar': 'Surat Keluar',
    'peminjaman': 'Peminjaman Arsip',
    'tentang': 'Tentang Sistem'
};

function route() {
    if (!state.session) return;
    let page = location.hash.replace('#/', '');
    if (!PAGE_TITLES[page]) page = 'home';
    $$('.page').forEach((p) => p.classList.add('hidden'));
    $('#page-' + page).classList.remove('hidden');
    $('#pageTitle').textContent = PAGE_TITLES[page];
    document.title = `${PAGE_TITLES[page]} · Arsipku`;
    $$('.nav-link').forEach((a) => {
        const active = a.dataset.page === page;
        a.classList.toggle('active', active);
        if (active) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    });
    toggleSidebar(false);
}
window.addEventListener('hashchange', route);

function toggleSidebar(open) {
    $('#sidebar').classList.toggle('open', open);
    $('#sidebarBackdrop').classList.toggle('show', open);
}
$('#menuBtn').addEventListener('click', () => toggleSidebar(true));
$('#sidebarBackdrop').addEventListener('click', () => toggleSidebar(false));

// ---------- Status peminjaman ----------
function statusOf(p) {
    if (p.tanggal_dikembalikan) return 'Dikembalikan';
    if (todayISO() > p.tanggal_kembali) return 'Terlambat';
    return 'Dipinjam';
}

function statusBadge(p) {
    const status = statusOf(p);
    let sub = '';
    if (status === 'Terlambat') sub = `<span class="sub">${daysBetween(p.tanggal_kembali, todayISO())} hari</span>`;
    if (status === 'Dikembalikan') sub = `<span class="sub">${formatDate(p.tanggal_dikembalikan)}</span>`;
    return `<span class="badge badge-${status}">${status}</span>${sub}`;
}

const activeLoanFor = (suratId) => state.pinjam.find((p) => p.surat_id === suratId && !p.tanggal_dikembalikan);

// ---------- Sorting ----------
function updateSortHeaders() {
    $$('th[data-sort]').forEach((th) => {
        const s = state.sort[th.dataset.table];
        const active = s.key === th.dataset.sort;
        th.classList.toggle('sorted', active);
        th.setAttribute('aria-sort', active ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none');
        th.querySelector('.sort-ind').textContent = active ? (s.dir === 'asc' ? '▲' : '▼') : '↕';
    });
}

$$('th[data-sort]').forEach((th) => {
    th.tabIndex = 0;
    th.insertAdjacentHTML('beforeend', '<span class="sort-ind" aria-hidden="true">↕</span>');
    const toggle = () => {
        const s = state.sort[th.dataset.table];
        if (s.key === th.dataset.sort) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
        else Object.assign(s, { key: th.dataset.sort, dir: 'asc' });
        renderAll();
    };
    th.addEventListener('click', toggle);
    th.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
        }
    });
});

// ---------- Render: surat ----------
function suratMeta(s) {
    const bits = [];
    if (s.kode_klasifikasi) bits.push(`Kode ${escapeHTML(s.kode_klasifikasi)}`);
    if (s.lokasi) bits.push(escapeHTML(s.lokasi));
    return bits.length ? `<span class="sub">${bits.join(' · ')}</span>` : '';
}

function renderSurat(jenis) {
    const tbody = $('#table-' + jenis);
    const q = state.search[jenis].toLowerCase();
    const rows = suratOf(jenis)
        .filter((s) => !q || [agendaLabel(s), s.no_surat, s.pihak, s.perihal, s.kode_klasifikasi, s.lokasi]
            .some((v) => (v || '').toLowerCase().includes(q)))
        .sort(compareBy(state.sort[jenis].key, state.sort[jenis].dir));

    if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty">${q ? 'Tidak ada data yang cocok.' : 'Belum ada data. Klik <strong>Tambah</strong> untuk mencatat surat.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = rows.map((s) => {
        const disp = state.disposisi.filter((d) => d.surat_id === s.id);
        const dispOpen = disp.filter((d) => d.status !== 'Selesai').length;
        const loan = activeLoanFor(s.id);
        return `
        <tr>
            <td class="mono">${agendaLabel(s)}</td>
            <td class="nowrap">${formatDate(s.tanggal)}</td>
            <td class="nowrap">${escapeHTML(s.no_surat)}${loan ? '<span class="sub tag-loan">Sedang dipinjam</span>' : ''}</td>
            <td>${escapeHTML(s.pihak)}</td>
            <td class="wide">${escapeHTML(s.perihal)}${suratMeta(s)}</td>
            <td class="actions">
                ${s.file_path ? `<button class="btn btn-ghost btn-sm" data-action="view-file" data-id="${s.id}" title="Lihat scan: ${escapeHTML(s.file_name || 'berkas')}" aria-label="Lihat scan surat"><svg><use href="#i-clip"/></svg></button>` : ''}
                ${jenis === 'masuk' ? `<button class="btn btn-ghost btn-sm" data-action="disposisi" data-id="${s.id}" title="Disposisi" aria-label="Disposisi (${disp.length})"><svg><use href="#i-share"/></svg><span class="btn-label">Disposisi</span>${disp.length ? ` <span class="count${dispOpen ? ' count-open' : ''}">${disp.length}</span>` : ''}</button>` : ''}
                <button class="btn btn-ghost btn-sm" data-action="edit-surat" data-id="${s.id}">Edit</button>
                <button class="btn btn-ghost-danger btn-sm" data-action="delete-surat" data-id="${s.id}">Hapus</button>
            </td>
        </tr>`;
    }).join('');
}

// ---------- Render: peminjaman ----------
function arsipCell(p) {
    const s = suratById(p.surat_id);
    if (!s) return '<span class="muted">(arsip tidak ditemukan)</span>';
    return `${escapeHTML(s.no_surat)}<span class="sub">${agendaLabel(s)} · ${escapeHTML(s.perihal)}</span>`;
}

function renderPinjam() {
    const tbody = $('#table-pinjam');
    const q = state.search.pinjam.toLowerCase();
    const getter = (item, k) => {
        if (k === 'status') return statusOf(item);
        if (k === 'arsip') return suratById(item.surat_id)?.no_surat;
        return item[k];
    };
    const rows = state.pinjam
        .filter((p) => {
            if (!q) return true;
            const s = suratById(p.surat_id);
            return [p.nama_peminjam, p.unit, s?.no_surat, s?.perihal].some((v) => (v || '').toLowerCase().includes(q));
        })
        .filter((p) => !state.filterStatus || statusOf(p) === state.filterStatus)
        .sort(compareBy(state.sort.pinjam.key, state.sort.pinjam.dir, getter));

    if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty">${q || state.filterStatus ? 'Tidak ada data yang cocok.' : 'Belum ada peminjaman.'}</td></tr>`;
        return;
    }
    tbody.innerHTML = rows.map((p) => `
        <tr>
            <td class="wide">${arsipCell(p)}</td>
            <td>${escapeHTML(p.nama_peminjam)}${p.unit || p.kontak
                ? `<span class="sub">${[p.unit, p.kontak].filter(Boolean).map(escapeHTML).join(' · ')}</span>` : ''}</td>
            <td class="nowrap">${formatDate(p.tanggal_pinjam)}</td>
            <td class="nowrap">${formatDate(p.tanggal_kembali)}</td>
            <td>${statusBadge(p)}</td>
            <td class="actions">
                ${p.tanggal_dikembalikan ? '' : `
                <button class="btn btn-ghost-success btn-sm" data-action="return" data-id="${p.id}">Kembalikan</button>
                <button class="btn btn-ghost btn-sm" data-action="edit-pinjam" data-id="${p.id}">Edit</button>`}
                <button class="btn btn-ghost-danger btn-sm" data-action="delete-pinjam" data-id="${p.id}">Hapus</button>
            </td>
        </tr>`).join('');
}

// ---------- Render: dashboard ----------
function renderDashboard() {
    const aktif = state.pinjam.filter((p) => !p.tanggal_dikembalikan);
    $('#statMasuk').textContent = suratOf('masuk').length;
    $('#statKeluar').textContent = suratOf('keluar').length;
    $('#statDipinjam').textContent = aktif.length;
    $('#statTerlambat').textContent = aktif.filter((p) => statusOf(p) === 'Terlambat').length;

    const emptyHint = totalData() === 0
        ? '<br><small>Akun masih kosong? Klik <strong>Isi Data Contoh</strong> di atas untuk mencoba.</small>' : '';

    const loans = [...aktif].sort((a, b) => a.tanggal_kembali.localeCompare(b.tanggal_kembali)).slice(0, 5);
    $('#dashboardPinjam').innerHTML = loans.length
        ? loans.map((p) => `
            <tr>
                <td>${escapeHTML(suratById(p.surat_id)?.no_surat || '-')}</td>
                <td>${escapeHTML(p.nama_peminjam)}</td>
                <td>${formatDate(p.tanggal_kembali)}</td>
                <td>${statusBadge(p)}</td>
            </tr>`).join('')
        : `<tr><td colspan="4" class="empty">Tidak ada arsip yang sedang dipinjam.${emptyHint}</td></tr>`;

    const openDisp = state.disposisi
        .filter((d) => d.status !== 'Selesai')
        .sort((a, b) => (a.batas_waktu || '9999').localeCompare(b.batas_waktu || '9999'))
        .slice(0, 5);
    $('#dashboardDisposisi').innerHTML = openDisp.length
        ? openDisp.map((d) => {
            const late = d.batas_waktu && todayISO() > d.batas_waktu;
            return `
            <tr>
                <td><button class="linklike" data-action="disposisi" data-id="${d.surat_id}">${escapeHTML(suratById(d.surat_id)?.no_surat || '-')}</button></td>
                <td>${escapeHTML(d.tujuan)}</td>
                <td class="${late ? 'text-danger' : ''}">${d.batas_waktu ? formatDate(d.batas_waktu) : '-'}</td>
                <td><span class="badge badge-disp-${d.status}">${d.status}</span></td>
            </tr>`;
        }).join('')
        : '<tr><td colspan="4" class="empty">Semua disposisi sudah selesai.</td></tr>';
}

function renderAll() {
    updateSortHeaders();
    renderDashboard();
    renderSurat('masuk');
    renderSurat('keluar');
    renderPinjam();
    if ($('#modal-disposisi').classList.contains('open')) renderDisposisiModal();
}

// ---------- Form surat ----------
function openSuratForm(jenis, item = null) {
    const form = $('#form-surat');
    form.reset();
    clearErrors(form);
    state.editingSurat = { jenis, id: item?.id || null };
    const cfg = JENIS[jenis];
    $('#modal-surat-title').textContent = `${item ? 'Edit' : 'Tambah'} ${cfg.label}${item ? ` · ${agendaLabel(item)}` : ''}`;
    $('#suratTanggalLabel').textContent = cfg.dateLabel;
    $('#suratPihakLabel').textContent = cfg.pihakLabel;
    $('#suratTanggal').max = todayISO();
    $('#suratTanggal').value = item ? item.tanggal : todayISO();
    $('#suratNo').value = item?.no_surat || '';
    $('#suratPihak').value = item?.pihak || '';
    $('#suratPerihal').value = item?.perihal || '';
    $('#suratKode').value = item?.kode_klasifikasi || '';
    $('#suratLokasi').value = item?.lokasi || '';
    $('#currentFile').classList.toggle('hidden', !item?.file_path);
    $('#currentFileName').textContent = item?.file_name || '';
    openModal('modal-surat');
}

function validateFile(file) {
    if (!file) return '';
    if (!ALLOWED_TYPES.includes(file.type)) return 'Jenis berkas harus PDF, JPG, PNG, atau WebP.';
    if (file.size > MAX_FILE_SIZE) return `Berkas ${formatBytes(file.size)} terlalu besar (maks 5 MB).`;
    return '';
}

$('#suratFile').addEventListener('change', (e) => {
    setError(e.target, validateFile(e.target.files[0]));
});

async function uploadScan(suratId, file) {
    const path = `${userId()}/${suratId}/${Date.now()}-${safeFileName(file.name)}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return path;
}

async function removeScan(paths) {
    const list = paths.filter(Boolean);
    if (!list.length) return;
    const { error } = await sb.storage.from(BUCKET).remove(list);
    if (error) console.warn('Gagal menghapus berkas:', error.message);
}

$('#form-surat').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    if (!requireFields(form)) return;

    const { jenis, id } = state.editingSurat;
    const tanggalEl = $('#suratTanggal');
    if (tanggalEl.value > todayISO()) return setError(tanggalEl, 'Tanggal tidak boleh melebihi hari ini.');
    const file = $('#suratFile').files[0];
    const fileErr = validateFile(file);
    if (fileErr) return setError($('#suratFile'), fileErr);

    const noEl = $('#suratNo');
    const record = {
        tanggal: tanggalEl.value,
        no_surat: noEl.value.trim(),
        pihak: $('#suratPihak').value.trim(),
        perihal: $('#suratPerihal').value.trim(),
        kode_klasifikasi: $('#suratKode').value.trim() || null,
        lokasi: $('#suratLokasi').value.trim() || null
    };
    const dup = state.surat.some((s) => s.jenis === jenis && s.id !== id
        && s.no_surat.toLowerCase() === record.no_surat.toLowerCase());
    if (dup) return setError(noEl, 'Nomor surat ini sudah terdaftar.');

    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true);
    try {
        const old = id ? suratById(id) : null;
        const query = id
            ? sb.from('surat').update(record).eq('id', id)
            : sb.from('surat').insert({ ...record, jenis });
        const { data: row, error } = await query.select().single();
        if (error) {
            if (error.code === '23505') setError(noEl, 'Nomor surat ini sudah terdaftar.');
            else showToast(friendlyError(error), 'error');
            return;
        }

        let fileWarning = '';
        if (file) {
            try {
                const path = await uploadScan(row.id, file);
                const { error: upErr } = await sb.from('surat')
                    .update({ file_path: path, file_name: file.name.slice(0, 200) }).eq('id', row.id);
                if (upErr) throw upErr;
                if (old?.file_path) await removeScan([old.file_path]);
            } catch (err) {
                fileWarning = `Surat tersimpan, tetapi scan gagal diunggah: ${friendlyError(err)}`;
            }
        } else if (old?.file_path && $('#removeFile').checked) {
            await sb.from('surat').update({ file_path: null, file_name: null }).eq('id', row.id);
            await removeScan([old.file_path]);
        }

        closeModal('modal-surat');
        await refresh();
        if (fileWarning) showToast(fileWarning, 'error');
        else showToast(id ? 'Surat diperbarui.' : `Surat tersimpan dengan agenda ${agendaLabel(row)}.`);
    } finally {
        setBusy(btn, false);
    }
});

async function viewFile(id) {
    const s = suratById(id);
    if (!s?.file_path) return;
    // Buka tab lebih dulu (sinkron) agar tidak diblokir popup blocker
    const win = window.open('', '_blank');
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(s.file_path, 60);
    if (error || !data?.signedUrl) {
        if (win) win.close();
        showToast(friendlyError(error || 'Berkas tidak ditemukan.'), 'error');
        return;
    }
    if (win) {
        win.opener = null;
        win.location.href = data.signedUrl;
    } else {
        window.location.href = data.signedUrl;
    }
}

async function deleteSurat(id) {
    const s = suratById(id);
    if (!s) return;
    if (state.pinjam.some((p) => p.surat_id === id)) {
        showToast('Arsip ini punya riwayat peminjaman. Hapus data peminjamannya dulu.', 'error');
        return;
    }
    const dispCount = state.disposisi.filter((d) => d.surat_id === id).length;
    const extra = [dispCount ? `${dispCount} disposisi` : '', s.file_path ? 'berkas scan' : ''].filter(Boolean).join(' dan ');
    if (!(await confirmAction(`Hapus surat ${s.no_surat}?${extra ? ` ${extra} juga akan terhapus.` : ''} Tindakan ini tidak bisa dibatalkan.`, 'Hapus'))) return;
    const { error } = await sb.from('surat').delete().eq('id', id);
    if (error) {
        showToast(error.code === '23503'
            ? 'Arsip ini punya riwayat peminjaman. Hapus data peminjamannya dulu.'
            : friendlyError(error), 'error');
        return;
    }
    await removeScan([s.file_path]);
    await refresh();
    showToast('Surat dihapus.');
}

// ---------- Disposisi ----------
function openDisposisi(suratId) {
    state.dispSuratId = suratId;
    const form = $('#form-disposisi');
    form.reset();
    clearErrors(form);
    renderDisposisiModal();
    openModal('modal-disposisi');
}

function renderDisposisiModal() {
    const s = suratById(state.dispSuratId);
    if (!s) {
        closeModal('modal-disposisi');
        return;
    }
    $('#modal-disposisi-title').textContent = `Disposisi · ${agendaLabel(s)}`;
    $('#dispSuratInfo').innerHTML = `
        <strong>${escapeHTML(s.no_surat)}</strong> dari ${escapeHTML(s.pihak)}
        <span class="sub">${formatDate(s.tanggal)} · ${escapeHTML(s.perihal)}</span>`;
    const list = state.disposisi.filter((d) => d.surat_id === s.id);
    $('#dispList').innerHTML = list.length
        ? list.map((d) => {
            const late = d.batas_waktu && d.status !== 'Selesai' && todayISO() > d.batas_waktu;
            return `
            <li class="disp-item">
                <div class="disp-main">
                    <strong>→ ${escapeHTML(d.tujuan)}</strong>
                    <p>${escapeHTML(d.instruksi)}</p>
                    <span class="sub ${late ? 'text-danger' : ''}">Dibuat ${formatDate(d.created_at)}${d.batas_waktu ? ` · Batas ${formatDate(d.batas_waktu)}` : ''}${late ? ' · lewat batas' : ''}</span>
                </div>
                <div class="disp-actions">
                    <select class="select select-sm" data-disp-status="${d.id}" aria-label="Status disposisi">
                        ${['Baru', 'Diproses', 'Selesai'].map((st) => `<option ${st === d.status ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                    <button class="icon-btn icon-danger" data-action="delete-disp" data-id="${d.id}" aria-label="Hapus disposisi"><svg><use href="#i-trash"/></svg></button>
                </div>
            </li>`;
        }).join('')
        : '<li class="disp-empty">Belum ada disposisi untuk surat ini.</li>';
}

$('#dispList').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-disp-status]');
    if (!sel) return;
    sel.disabled = true;
    const { error } = await sb.from('disposisi').update({ status: sel.value }).eq('id', sel.dataset.dispStatus);
    if (error) showToast(friendlyError(error), 'error');
    else showToast(`Status disposisi: ${sel.value}.`);
    await refresh();
});

$('#form-disposisi').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    if (!requireFields(form)) return;
    const s = suratById(state.dispSuratId);
    const batas = $('#dispBatas').value || null;
    if (batas && batas < s.tanggal) return setError($('#dispBatas'), 'Batas waktu tidak boleh sebelum tanggal surat.');

    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true);
    const { error } = await sb.from('disposisi').insert({
        surat_id: s.id,
        tujuan: $('#dispTujuan').value.trim(),
        instruksi: $('#dispInstruksi').value.trim(),
        batas_waktu: batas
    });
    setBusy(btn, false);
    if (error) return showToast(friendlyError(error), 'error');
    form.reset();
    await refresh();
    showToast('Disposisi ditambahkan.');
    $('#dispTujuan').focus();
});

// ---------- Peminjaman ----------
function fillArsipOptions(selectedId = null) {
    const available = state.surat
        .filter((s) => s.id === selectedId || !activeLoanFor(s.id))
        .sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const sel = $('#pinjamSurat');
    sel.innerHTML = available.length
        ? '<option value="">Pilih arsip…</option>' + available.map((s) =>
            `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${agendaLabel(s)} · ${escapeHTML(s.no_surat)} — ${escapeHTML(s.perihal.slice(0, 50))}</option>`).join('')
        : '<option value="">Tidak ada arsip yang tersedia untuk dipinjam</option>';
    return available.length;
}

function openPinjamForm(item = null) {
    const count = fillArsipOptions(item?.surat_id || null);
    if (!item && count === 0) {
        showToast(state.surat.length
            ? 'Semua arsip sedang dipinjam.'
            : 'Belum ada arsip. Catat surat masuk/keluar terlebih dahulu.', 'error');
        return;
    }
    const form = $('#form-pinjam');
    form.reset();
    fillArsipOptions(item?.surat_id || null);
    clearErrors(form);
    state.editingPinjam = item?.id || null;
    $('#modal-pinjam-title').textContent = item ? 'Edit Peminjaman Arsip' : 'Tambah Peminjaman Arsip';
    $('#namaPeminjam').value = item?.nama_peminjam || '';
    $('#pinjamUnit').value = item?.unit || '';
    $('#pinjamKontak').value = item?.kontak || '';
    $('#tanggalPinjam').value = item?.tanggal_pinjam || todayISO();
    $('#tanggalKembali').value = item?.tanggal_kembali || shiftDate(7);
    $('#tanggalKembali').min = $('#tanggalPinjam').value;
    openModal('modal-pinjam');
}

$('#tanggalPinjam').addEventListener('change', (e) => {
    $('#tanggalKembali').min = e.target.value;
});

$('#form-pinjam').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clearErrors(form);
    if (!requireFields(form)) return;

    const record = {
        surat_id: $('#pinjamSurat').value,
        nama_peminjam: $('#namaPeminjam').value.trim(),
        unit: $('#pinjamUnit').value.trim() || null,
        kontak: $('#pinjamKontak').value.trim() || null,
        tanggal_pinjam: $('#tanggalPinjam').value,
        tanggal_kembali: $('#tanggalKembali').value
    };
    if (record.tanggal_kembali < record.tanggal_pinjam) {
        return setError($('#tanggalKembali'), 'Batas kembali tidak boleh sebelum tanggal pinjam.');
    }

    const id = state.editingPinjam;
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true);
    const { error } = id
        ? await sb.from('peminjaman').update(record).eq('id', id)
        : await sb.from('peminjaman').insert(record);
    setBusy(btn, false);
    if (error) {
        if (error.code === '23505') setError($('#pinjamSurat'), 'Arsip ini sedang dipinjam orang lain.');
        else showToast(friendlyError(error), 'error');
        return;
    }
    closeModal('modal-pinjam');
    await refresh();
    showToast(id ? 'Peminjaman diperbarui.' : 'Peminjaman dicatat.');
});

async function returnLoan(id) {
    const p = state.pinjam.find((x) => x.id === id);
    if (!p) return;
    const s = suratById(p.surat_id);
    if (!(await confirmAction(`Tandai arsip ${s?.no_surat || ''} yang dipinjam ${p.nama_peminjam} sudah dikembalikan hari ini?`, 'Ya, sudah kembali'))) return;
    const tgl = todayISO() < p.tanggal_pinjam ? p.tanggal_pinjam : todayISO();
    const { error } = await sb.from('peminjaman').update({ tanggal_dikembalikan: tgl }).eq('id', id);
    if (error) return showToast(friendlyError(error), 'error');
    await refresh();
    showToast('Arsip ditandai sudah dikembalikan.');
}

// ---------- Aksi tabel (event delegation) ----------
document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    switch (action) {
        case 'edit-surat': {
            const s = suratById(id);
            if (s) openSuratForm(s.jenis, s);
            break;
        }
        case 'delete-surat': await deleteSurat(id); break;
        case 'view-file': await viewFile(id); break;
        case 'disposisi': openDisposisi(id); break;
        case 'delete-disp': {
            if (!(await confirmAction('Hapus disposisi ini?', 'Hapus'))) return;
            const { error } = await sb.from('disposisi').delete().eq('id', id);
            if (error) return showToast(friendlyError(error), 'error');
            await refresh();
            showToast('Disposisi dihapus.');
            break;
        }
        case 'edit-pinjam': {
            const p = state.pinjam.find((x) => x.id === id);
            if (p) openPinjamForm(p);
            break;
        }
        case 'return': await returnLoan(id); break;
        case 'delete-pinjam': {
            if (!(await confirmAction('Hapus data peminjaman ini? Riwayatnya akan hilang.', 'Hapus'))) return;
            const { error } = await sb.from('peminjaman').delete().eq('id', id);
            if (error) return showToast(friendlyError(error), 'error');
            await refresh();
            showToast('Data peminjaman dihapus.');
            break;
        }
        default: break;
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

// ---------- Export ----------
$$('[data-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const type = btn.dataset.export;
        let rows;
        let csv;
        if (type === 'pinjam') {
            rows = state.pinjam;
            csv = toCSV(
                ['No. Surat Arsip', 'Agenda', 'Perihal', 'Peminjam', 'Unit', 'Kontak', 'Tanggal Pinjam', 'Batas Kembali', 'Status', 'Tanggal Dikembalikan'],
                rows.map((p) => {
                    const s = suratById(p.surat_id);
                    return [s?.no_surat, agendaLabel(s), s?.perihal, p.nama_peminjam, p.unit, p.kontak,
                        p.tanggal_pinjam, p.tanggal_kembali, statusOf(p), p.tanggal_dikembalikan];
                })
            );
        } else {
            const cfg = JENIS[type];
            rows = suratOf(type);
            csv = toCSV(
                ['Agenda', cfg.dateLabel, 'No. Surat', cfg.pihakLabel, 'Perihal', 'Kode Klasifikasi', 'Lokasi', 'Berkas'],
                rows.map((s) => [agendaLabel(s), s.tanggal, s.no_surat, s.pihak, s.perihal, s.kode_klasifikasi, s.lokasi, s.file_name])
            );
        }
        if (!rows.length) return showToast('Belum ada data untuk diekspor.', 'error');
        download(`${type}-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
        showToast('File CSV diunduh.');
    });
});

$('#exportJsonBtn').addEventListener('click', () => {
    const payload = {
        aplikasi: 'Arsipku',
        versi: '3.0',
        diekspor: new Date().toISOString(),
        surat: state.surat,
        disposisi: state.disposisi,
        peminjaman: state.pinjam
    };
    download(`backup-arsipku-${todayISO()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    showToast('Backup JSON diunduh.');
});

// ---------- Data contoh ----------
$('#demoDataBtn').addEventListener('click', async (e) => {
    if (totalData() > 0) {
        showToast('Data contoh hanya bisa diisi saat akun masih kosong. Hapus data dulu di halaman Tentang Sistem.', 'error');
        return;
    }
    const btn = e.currentTarget;
    setBusy(btn, true, 'Mengisi…');
    try {
        const surat = (jenis, hari, no_surat, pihak, perihal, kode_klasifikasi, lokasi) =>
            ({ jenis, tanggal: shiftDate(hari), no_surat, pihak, perihal, kode_klasifikasi, lokasi });
        const daftar = [
            surat('masuk', -22, '019/LPPM/XI/2026', 'LPPM', 'Pengumuman hibah penelitian internal', '000', 'Rak A-1'),
            surat('masuk', -15, '045/PT-ABC/XI/2026', 'PT Abadi Bersama Cemerlang', 'Penawaran kerja sama magang', '000', 'Rak A-1'),
            surat('keluar', -13, '090/ARS/XI/2026', 'PT Abadi Bersama Cemerlang', 'Balasan penawaran kerja sama magang', '000', 'Rak B-1'),
            surat('masuk', -9, '233/HRD/XI/2026', 'Bagian Kepegawaian', 'Pemberitahuan jadwal cuti bersama', '800', 'Rak A-2'),
            surat('keluar', -6, '098/ARS/XII/2026', 'Dinas Pendidikan Provinsi', 'Konfirmasi kehadiran rapat koordinasi', '005', 'Rak B-1'),
            surat('masuk', -4, '087/KEU/XII/2026', 'Bagian Keuangan', 'Permintaan laporan realisasi anggaran', '900', 'Rak A-3'),
            surat('keluar', -2, '101/ARS/XII/2026', 'Seluruh Kepala Unit', 'Edaran pemindahan arsip inaktif', '045', 'Rak B-2'),
            surat('masuk', -1, '012/DIK/XII/2026', 'Dinas Pendidikan Provinsi', 'Undangan rapat koordinasi akhir tahun', '005', 'Rak A-2')
        ];
        // Urutkan per tanggal agar nomor agenda berurutan sesuai waktu
        daftar.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
        const { data: rows, error } = await sb.from('surat').insert(daftar).select();
        if (error) throw error;
        const idOf = (no) => rows.find((r) => r.no_surat === no).id;

        const { error: dErr } = await sb.from('disposisi').insert([
            { surat_id: idOf('012/DIK/XII/2026'), tujuan: 'Kabag Umum', instruksi: 'Hadiri dan siapkan bahan paparan', batas_waktu: shiftDate(3), status: 'Diproses' },
            { surat_id: idOf('087/KEU/XII/2026'), tujuan: 'Staf Keuangan', instruksi: 'Susun laporan realisasi Q4', batas_waktu: shiftDate(-1), status: 'Baru' },
            { surat_id: idOf('045/PT-ABC/XI/2026'), tujuan: 'Kepala Bagian SDM', instruksi: 'Pelajari dan beri rekomendasi', batas_waktu: shiftDate(-8), status: 'Selesai' }
        ]);
        if (dErr) throw dErr;

        const { error: pErr } = await sb.from('peminjaman').insert([
            { surat_id: idOf('233/HRD/XI/2026'), nama_peminjam: 'Budi Santoso', unit: 'Bagian Umum', kontak: '0812-0000-1111', tanggal_pinjam: shiftDate(-8), tanggal_kembali: shiftDate(-2) },
            { surat_id: idOf('090/ARS/XI/2026'), nama_peminjam: 'Sari Dewi', unit: 'Humas', tanggal_pinjam: shiftDate(-3), tanggal_kembali: shiftDate(7) },
            { surat_id: idOf('019/LPPM/XI/2026'), nama_peminjam: 'Andi Pratama', unit: 'LPPM', tanggal_pinjam: shiftDate(-12), tanggal_kembali: shiftDate(-5), tanggal_dikembalikan: shiftDate(-6) }
        ]);
        if (pErr) throw pErr;

        await refresh();
        showToast('Data contoh berhasil dimuat.');
    } catch (err) {
        showToast(friendlyError(err), 'error');
        await refresh();
    } finally {
        setBusy(btn, false);
    }
});

$('#clearDataBtn').addEventListener('click', async (e) => {
    if (!(await confirmAction('Hapus SEMUA arsip, disposisi, peminjaman, dan berkas scan di akun ini? Tindakan ini tidak bisa dibatalkan.', 'Hapus semua'))) return;
    const btn = e.currentTarget;
    setBusy(btn, true, 'Menghapus…');
    try {
        const files = state.surat.map((s) => s.file_path);
        const r1 = await sb.from('peminjaman').delete().eq('user_id', userId());
        if (r1.error) throw r1.error;
        const r2 = await sb.from('surat').delete().eq('user_id', userId()); // disposisi ikut terhapus (cascade)
        if (r2.error) throw r2.error;
        await removeScan(files);
        await refresh();
        showToast('Semua data dihapus.');
    } catch (err) {
        showToast(friendlyError(err), 'error');
    } finally {
        setBusy(btn, false);
    }
});

// ---------- Inisialisasi ----------
$('#year').textContent = new Date().getFullYear();
$('#todayLabel').textContent = new Date().toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
});

// Jangan memanggil Supabase langsung di dalam callback onAuthStateChange (bisa deadlock) → tunda dengan setTimeout
sb.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => handleSession(session), 0);
});

sb.auth.getSession()
    .then(({ data }) => handleSession(data.session))
    .catch(() => handleSession(null));
