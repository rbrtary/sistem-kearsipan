// Pembuatan laporan PDF di browser dengan jsPDF + jsPDF-AutoTable.
// Library dimuat hanya saat dibutuhkan (lazy) agar halaman awal tetap ringan.

const LIBS = [
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'
];

let loading = null;

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = false; // jaga urutan: jsPDF dulu, baru plugin
        s.crossOrigin = 'anonymous';
        s.onload = resolve;
        s.onerror = () => reject(new Error(`Gagal memuat ${src}`));
        document.head.appendChild(s);
    });
}

export function loadPdfLib() {
    if (window.jspdf?.jsPDF?.API?.autoTable) return Promise.resolve(window.jspdf.jsPDF);
    if (!loading) {
        loading = LIBS.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve())
            .then(() => window.jspdf.jsPDF)
            .catch((err) => {
                loading = null;
                throw err;
            });
    }
    return loading;
}

/**
 * @param {object} opt
 * @param {string} opt.title       Judul laporan
 * @param {string} opt.subtitle    Keterangan periode / cakupan
 * @param {string[]} opt.head      Judul kolom
 * @param {Array<Array<string>>} opt.body  Baris data
 * @param {string[]} opt.summary   Baris ringkasan di bawah tabel
 * @param {string} opt.petugas     Nama petugas (blok tanda tangan)
 * @param {string} opt.filename
 * @param {'portrait'|'landscape'} [opt.orientation]
 * @param {object} [opt.columnStyles]
 */
export async function buildPdf(opt) {
    const JsPDF = await loadPdfLib();
    const doc = new JsPDF({ orientation: opt.orientation || 'landscape', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const M = 14;
    const dicetak = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });

    // Kop laporan
    doc.setFillColor(91, 91, 246);
    doc.rect(0, 0, W, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(91, 91, 246);
    doc.text('ARSIPKU · SISTEM INFORMASI KEARSIPAN DINAMIS', M, 13);
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(opt.title, M, 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(opt.subtitle, M, 28);
    doc.text(`Dicetak: ${dicetak}  ·  Oleh: ${opt.petugas}`, M, 33);
    doc.setDrawColor(229, 233, 242);
    doc.line(M, 37, W - M, 37);

    doc.autoTable({
        head: [opt.head],
        body: opt.body.length ? opt.body : [[{ content: 'Tidak ada data pada periode ini.', colSpan: opt.head.length, styles: { halign: 'center', textColor: [100, 116, 139] } }]],
        startY: 41,
        margin: { left: M, right: M, bottom: 18 },
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.2, textColor: [51, 65, 85], lineColor: [229, 233, 242], lineWidth: 0.1, overflow: 'linebreak' },
        headStyles: { fillColor: [91, 91, 246], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: opt.columnStyles || {},
        didDrawPage: () => {
            const page = doc.internal.getCurrentPageInfo().pageNumber;
            doc.setFontSize(8);
            doc.setTextColor(148, 163, 184);
            doc.text(opt.title, M, H - 8);
            doc.text(`Halaman ${page}`, W - M, H - 8, { align: 'right' });
        }
    });

    // Ringkasan + blok tanda tangan
    let y = doc.lastAutoTable.finalY + 8;
    if (y > H - 50) {
        doc.addPage();
        y = 20;
    }
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text('Ringkasan', M, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    opt.summary.forEach((line, i) => doc.text(`•  ${line}`, M, y + 6 + i * 5));

    const sx = W - M - 60;
    const tgl = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    doc.text(tgl, sx, y);
    doc.text('Petugas Arsip,', sx, y + 6);
    doc.setFont('helvetica', 'bold');
    doc.text(opt.petugas, sx, y + 28);
    doc.setDrawColor(148, 163, 184);
    doc.line(sx, y + 29.5, sx + 60, y + 29.5);

    doc.save(opt.filename);
}
