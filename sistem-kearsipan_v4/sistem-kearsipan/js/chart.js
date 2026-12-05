// Grafik batang berkelompok (SVG murni, tanpa library): surat masuk vs keluar per bulan.
// Mengikuti spesifikasi: satu sumbu, grid samar, ujung batang membulat 4px di sisi data,
// celah 2px antar batang, legenda, tooltip saat hover/fokus, dan tampilan tabel sebagai alternatif.
import { escapeHTML } from './utils.js';

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export const SERIES = [
    { key: 'masuk', label: 'Surat Masuk', color: 'var(--series-1)' },
    { key: 'keluar', label: 'Surat Keluar', color: 'var(--series-2)' }
];

// Hitung jumlah surat per bulan untuk N bulan terakhir (termasuk bulan ini)
export function monthlyCounts(surat, months = 6, now = new Date()) {
    const buckets = [];
    for (let i = months - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({ key, short: BULAN_PENDEK[d.getMonth()], long: `${BULAN[d.getMonth()]} ${d.getFullYear()}`, masuk: 0, keluar: 0 });
    }
    const index = Object.fromEntries(buckets.map((b, i) => [b.key, i]));
    for (const s of surat) {
        const i = index[s.tanggal.slice(0, 7)];
        if (i !== undefined) buckets[i][s.jenis] += 1;
    }
    return buckets;
}

function niceMax(v) {
    if (v <= 4) return 4;
    const pow = 10 ** Math.floor(Math.log10(v));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((m) => v / m <= 4) || 10 * pow;
    return Math.ceil(v / step) * step;
}

// Path batang dengan sudut membulat hanya di ujung atas (ujung data), dasar rata di baseline
function barPath(x, y, w, h, r) {
    if (h <= 0) return '';
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export function renderMonthlyChart(container, data) {
    const width = Math.max(320, container.clientWidth || 640);
    const height = 240;
    const m = { top: 12, right: 8, bottom: 28, left: 32 };
    const iw = width - m.left - m.right;
    const ih = height - m.top - m.bottom;
    const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.masuk, d.keluar])));
    const ticks = 4;
    const band = iw / data.length;
    const groupW = Math.min(band * 0.7, 56);
    const gap = 2;
    const barW = (groupW - gap) / 2;
    const y = (v) => m.top + ih - (v / max) * ih;

    let grid = '';
    for (let t = 0; t <= ticks; t++) {
        const v = (max / ticks) * t;
        const yy = y(v);
        grid += `<line x1="${m.left}" x2="${width - m.right}" y1="${yy}" y2="${yy}" class="${t === 0 ? 'axis' : 'grid'}"/>`;
        grid += `<text x="${m.left - 8}" y="${yy}" class="tick" text-anchor="end" dominant-baseline="middle">${Number.isInteger(v) ? v : v.toFixed(1)}</text>`;
    }

    let bars = '';
    data.forEach((d, i) => {
        const gx = m.left + band * i + (band - groupW) / 2;
        SERIES.forEach((s, j) => {
            const v = d[s.key];
            const bx = gx + j * (barW + gap);
            const by = y(v);
            bars += `<path d="${barPath(bx, by, barW, m.top + ih - by, 4)}" style="fill:${s.color}" class="bar"/>`;
        });
        // Target hover lebih besar dari batang: seluruh kolom bulan
        bars += `<rect x="${m.left + band * i}" y="${m.top}" width="${band}" height="${ih}" class="hit" data-i="${i}" tabindex="0" role="img"
            aria-label="${escapeHTML(d.long)}: ${d.masuk} surat masuk, ${d.keluar} surat keluar"/>`;
        bars += `<text x="${m.left + band * i + band / 2}" y="${height - 8}" class="tick" text-anchor="middle">${d.short}</text>`;
    });

    container.innerHTML = `
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" class="chart-svg" aria-hidden="false">
            <g>${grid}</g><g>${bars}</g>
        </svg>
        <div class="chart-tip hidden" role="status"></div>`;

    const tip = container.querySelector('.chart-tip');
    const show = (el) => {
        const d = data[Number(el.dataset.i)];
        container.querySelectorAll('.hit').forEach((h) => h.classList.toggle('active', h === el));
        tip.innerHTML = `<strong>${escapeHTML(d.long)}</strong>
            ${SERIES.map((s) => `<span class="tip-row"><i style="background:${s.color}"></i>${s.label}<b>${d[s.key]}</b></span>`).join('')}`;
        tip.classList.remove('hidden');
        const box = el.getBBox();
        const scale = container.querySelector('svg').getBoundingClientRect().width / width;
        const left = (box.x + box.width / 2) * scale;
        tip.style.left = `${Math.min(Math.max(left, 80), container.clientWidth - 80)}px`;
    };
    const hide = () => {
        tip.classList.add('hidden');
        container.querySelectorAll('.hit').forEach((h) => h.classList.remove('active'));
    };
    container.querySelectorAll('.hit').forEach((el) => {
        el.addEventListener('mouseenter', () => show(el));
        el.addEventListener('focus', () => show(el));
        el.addEventListener('mouseleave', hide);
        el.addEventListener('blur', hide);
    });
}

export function renderMonthlyTable(container, data) {
    container.innerHTML = `
        <div class="table-container">
            <table>
                <thead><tr><th>Bulan</th>${SERIES.map((s) => `<th>${s.label}</th>`).join('')}<th>Total</th></tr></thead>
                <tbody>${data.map((d) => `
                    <tr><td>${escapeHTML(d.long)}</td><td>${d.masuk}</td><td>${d.keluar}</td><td><strong>${d.masuk + d.keluar}</strong></td></tr>`).join('')}
                </tbody>
            </table>
        </div>`;
}
