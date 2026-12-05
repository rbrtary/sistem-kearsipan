// Logika retensi arsip (Jadwal Retensi Arsip / JRA)
import { todayISO } from './utils.js';

export const NASIB = ['Musnah', 'Permanen', 'Dinilai Kembali'];

// Contoh default per kode klasifikasi. Sesuaikan dengan JRA instansi Anda.
export const RETENSI_DEFAULT = {
    '000': { aktif: 2, inaktif: 3, nasib: 'Musnah', label: 'Umum' },
    '005': { aktif: 1, inaktif: 1, nasib: 'Musnah', label: 'Undangan' },
    '045': { aktif: 2, inaktif: 5, nasib: 'Permanen', label: 'Kearsipan' },
    '800': { aktif: 5, inaktif: 10, nasib: 'Dinilai Kembali', label: 'Kepegawaian' },
    '900': { aktif: 5, inaktif: 5, nasib: 'Musnah', label: 'Keuangan' }
};

export function defaultForKode(kode) {
    if (!kode) return null;
    return RETENSI_DEFAULT[String(kode).trim().slice(0, 3)] || null;
}

// Tambah N tahun ke tanggal ISO; 29 Feb → 28 Feb pada tahun non-kabisat
export function addYears(iso, years) {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
    const ty = y + Number(years || 0);
    const lastDay = new Date(ty, m, 0).getDate();
    const pad = (n) => String(n).padStart(2, '0');
    return `${ty}-${pad(m)}-${pad(Math.min(d, lastDay))}`;
}

export function jadwal(surat) {
    const akhirAktif = addYears(surat.tanggal, surat.retensi_aktif ?? 2);
    const akhirInaktif = addYears(akhirAktif, surat.retensi_inaktif ?? 3);
    return { akhirAktif, akhirInaktif };
}

// Status: Aktif | Inaktif | Siap Musnah | Siap Diserahkan | Perlu Dinilai | Dimusnahkan | Diserahkan
export function statusRetensi(surat, today = todayISO()) {
    if (surat.tindakan_akhir) return surat.tindakan_akhir;
    const { akhirAktif, akhirInaktif } = jadwal(surat);
    if (today < akhirAktif) return 'Aktif';
    if (today < akhirInaktif) return 'Inaktif';
    if (surat.nasib_akhir === 'Permanen') return 'Siap Diserahkan';
    if (surat.nasib_akhir === 'Dinilai Kembali') return 'Perlu Dinilai';
    return 'Siap Musnah';
}

export const PERLU_TINDAKAN = ['Siap Musnah', 'Siap Diserahkan', 'Perlu Dinilai'];

export const STATUS_ORDER = ['Siap Musnah', 'Siap Diserahkan', 'Perlu Dinilai', 'Inaktif', 'Aktif', 'Dimusnahkan', 'Diserahkan'];

// Tanggal tenggat berikutnya yang relevan untuk ditampilkan
export function tenggatBerikutnya(surat) {
    const st = statusRetensi(surat);
    const { akhirAktif, akhirInaktif } = jadwal(surat);
    if (st === 'Aktif') return { label: 'Inaktif mulai', tanggal: akhirAktif };
    if (st === 'Inaktif') return { label: `${surat.nasib_akhir === 'Permanen' ? 'Diserahkan' : surat.nasib_akhir === 'Musnah' ? 'Musnah' : 'Dinilai'} mulai`, tanggal: akhirInaktif };
    if (st === 'Dimusnahkan' || st === 'Diserahkan') return { label: st, tanggal: surat.tanggal_tindakan };
    return { label: 'Jatuh tempo', tanggal: akhirInaktif };
}
