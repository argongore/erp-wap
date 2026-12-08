import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProfilPerusahaan } from '../server/types.ts';
import {
  MANUAL_BOOK_META,
  MANUAL_CHAPTERS,
  MANUAL_CHECKLISTS,
  ManualChapter,
} from '../data/manualBookData.ts';

// Standar margin cetak & jilid buku (dalam mm): Top 2 cm, Left 3 cm, Right 2 cm, Bottom 2 cm
const MARGIN_TOP = 20;
const MARGIN_LEFT = 30;
const MARGIN_RIGHT = 20;
const MARGIN_BOTTOM = 20;

function sanitizeSlug(str: string): string {
  return String(str || 'Manual_Book')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Bersihkan karakter unicode dekoratif yang tidak didukung font standar Helvetica jsPDF
 * agar teks selalu tercetak rapi tanpa simbol aneh.
 */
function pdfText(text: string): string {
  return String(text || '')
    .replace(/→/g, '->')
    .replace(/⇄/g, '<->')
    .replace(/−/g, '-')
    .replace(/–|—/g, '-')
    .replace(/·/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function renderChapterToDoc(
  doc: jsPDF,
  chapter: ManualChapter,
  startOnNewPage: boolean
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN_LEFT - MARGIN_RIGHT;
  const bottomLimit = pageHeight - MARGIN_BOTTOM;

  if (startOnNewPage) {
    doc.addPage();
  }

  let y = MARGIN_TOP;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = MARGIN_TOP;
    }
  };

  // Chapter Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(MARGIN_LEFT, y, contentWidth, 20, 2, 2, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(MARGIN_LEFT, y, 3.4, 20, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.setTextColor(110, 231, 183);
  doc.text(pdfText(`${chapter.nomor}  |  ${chapter.kategori}`), MARGIN_LEFT + 6.2, y + 6.0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfText(chapter.judul), MARGIN_LEFT + 6.2, y + 12.1, { maxWidth: contentWidth - 10 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfText(chapter.subjudul), MARGIN_LEFT + 6.2, y + 17.1, { maxWidth: contentWidth - 10 });

  y += 23.8;

  // Ringkasan Bab
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.2);
  const sumLines = doc.splitTextToSize(pdfText(chapter.ringkasanBab), contentWidth - 8);
  const sumH = sumLines.length * 4.0 + 5.0;
  ensureSpace(sumH);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_LEFT, y, contentWidth, sumH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(sumLines, MARGIN_LEFT + 4, y + 4.5);
  y += sumH + 4.4;

  // Sections
  for (const sec of chapter.sections) {
    ensureSpace(24);

    // Section Title Bar
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.roundedRect(MARGIN_LEFT, y, contentWidth, 7.8, 1.2, 1.2, 'FD');
    doc.setFillColor(14, 165, 233);
    doc.rect(MARGIN_LEFT, y, 2.1, 7.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(sec.judul), MARGIN_LEFT + 4.6, y + 5.2, {
      maxWidth: sec.targetTabLabel ? contentWidth - 48 : contentWidth - 8,
    });

    if (sec.targetTabLabel) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(3, 105, 161);
      doc.text(
        pdfText(`Menu: ${sec.targetTabLabel}`),
        pageWidth - MARGIN_RIGHT - 2.5,
        y + 5.1,
        { align: 'right' }
      );
    }
    y += 10.5;

    // Section Ringkasan
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const descLines = doc.splitTextToSize(pdfText(sec.ringkasan), contentWidth);
    ensureSpace(descLines.length * 4.0 + 2.6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(descLines, MARGIN_LEFT, y);
    y += descLines.length * 4.0 + 2.6;

    // Numbered Steps
    sec.langkah.forEach((step, idx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.15);
      const stepLines = doc.splitTextToSize(pdfText(step), contentWidth - 9.2);
      const stepH = stepLines.length * 3.95 + 1.55;
      ensureSpace(stepH);

      // Number badge
      doc.setFillColor(16, 185, 129);
      doc.circle(MARGIN_LEFT + 2.65, y - 1.05, 2.0, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(255, 255, 255);
      doc.text(String(idx + 1), MARGIN_LEFT + 2.65, y - 0.1, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.15);
      doc.setTextColor(30, 41, 59);
      doc.text(stepLines, MARGIN_LEFT + 7.6, y);
      y += stepH;
    });

    y += 1.3;

    // Catatan Penting Box
    if (sec.catatanPenting && sec.catatanPenting.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      const noteTexts = sec.catatanPenting.map((n) => `- ${pdfText(n)}`);
      const wrappedNoteLines = noteTexts.flatMap((nt) =>
        doc.splitTextToSize(nt, contentWidth - 8.2)
      );
      const boxH = wrappedNoteLines.length * 3.85 + 7.4;
      ensureSpace(boxH + 2.2);

      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(217, 119, 6);
      doc.setLineWidth(0.32);
      doc.roundedRect(MARGIN_LEFT, y, contentWidth, boxH, 1.4, 1.4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(146, 64, 14);
      doc.text('CATATAN PENTING / ATURAN EMAS:', MARGIN_LEFT + 3.6, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      doc.setTextColor(120, 53, 15);
      doc.text(wrappedNoteLines, MARGIN_LEFT + 3.6, y + 8.1);
      y += boxH + 2.6;
    }

    // Contoh Kasus Box
    if (sec.contohKasus) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      const exLines = doc.splitTextToSize(pdfText(sec.contohKasus), contentWidth - 8.2);
      const exH = exLines.length * 3.85 + 7.4;
      ensureSpace(exH + 2.2);

      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(14, 165, 233);
      doc.setLineWidth(0.32);
      doc.roundedRect(MARGIN_LEFT, y, contentWidth, exH, 1.4, 1.4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(3, 105, 161);
      doc.text('CONTOH KASUS LAPANGAN:', MARGIN_LEFT + 3.6, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      doc.setTextColor(12, 74, 110);
      doc.text(exLines, MARGIN_LEFT + 3.6, y + 8.1);
      y += exH + 2.6;
    }

    y += 2.4;
  }
}

function addPageHeadersAndFooters(
  doc: jsPDF,
  namaPt: string,
  docTitle: string,
  skipFirstPage: boolean
): number {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p++) {
    if (skipFirstPage && p === 1) continue;
    doc.setPage(p);

    // Top thin header line (di dalam area margin atas 2 cm)
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_LEFT, 15, pageWidth - MARGIN_RIGHT, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(namaPt), MARGIN_LEFT, 13);
    doc.setFont('helvetica', 'normal');
    doc.text(pdfText(docTitle), pageWidth - MARGIN_RIGHT, 13, { align: 'right' });

    // Bottom footer (di dalam area margin bawah 2 cm)
    const footerLineY = pageHeight - 15.5;
    doc.line(MARGIN_LEFT, footerLineY, pageWidth - MARGIN_RIGHT, footerLineY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfText(`Manual Book Operasional - ${namaPt}`),
      MARGIN_LEFT,
      footerLineY + 4.2
    );

    // Copyright kecil tepat di dekat tulisan "Manual Book Operasional - PT. WIJAYA AGRO PERKASA"
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      '© Dikembangkan oleh Argon Widodo',
      MARGIN_LEFT,
      footerLineY + 7.4
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      pageWidth - MARGIN_RIGHT,
      footerLineY + 4.2,
      { align: 'right' }
    );
  }
  return totalPages;
}

/**
 * Unduh Manual Book Lengkap (Cover + Daftar Isi + Bab 1-10 + Checklist Harian/Mingguan/Bulanan)
 * ke file PDF A4 Portrait siap cetak & jilid (Margin: Top 2cm, Left 3cm, Right 2cm, Bottom 2cm).
 */
export function exportFullManualBookToPdf(
  profil?: ProfilPerusahaan | null
): { fileName: string; totalPages: number } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN_LEFT - MARGIN_RIGHT;
  const namaPt = (
    profil?.namaPerusahaan?.trim() || MANUAL_BOOK_META.perusahaanDefault
  ).toUpperCase();
  const alamatPt =
    profil?.alamat?.trim() || 'Jl. Kalangan Desa Simpang Luas, Kec. Sungai Are, OKU Selatan, SUMSEL';
  const telpPt = profil?.telepon?.trim() || 'Telpon Kasir / Admin Perusahaan';
  const emailPt = profil?.email?.trim() || '';
  const nowDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // ==========================================
  // HALAMAN 1: SAMPUL RESMI (COVER PAGE)
  // ==========================================
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 120, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 120, pageWidth, 3.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(110, 231, 183);
  doc.text('DOKUMEN STANDAR OPERASIONAL & PANDUAN PENGGUNA', MARGIN_LEFT, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(25);
  doc.setTextColor(255, 255, 255);
  doc.text('MANUAL BOOK', MARGIN_LEFT, 52);
  doc.setFontSize(17.5);
  doc.setTextColor(226, 232, 240);
  doc.text('SISTEM ERP OPERASIONAL & KEUANGAN', MARGIN_LEFT, 62.5);

  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.8);
  doc.line(MARGIN_LEFT, 70, MARGIN_LEFT + 52, 70);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfText(namaPt), MARGIN_LEFT, 83);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const addrLines = doc.splitTextToSize(pdfText(alamatPt), contentWidth);
  doc.text(addrLines, MARGIN_LEFT, 90.5);
  doc.text(
    pdfText(`${telpPt}${emailPt ? `  |  ${emailPt}` : ''}`),
    MARGIN_LEFT,
    90.5 + addrLines.length * 4.5 + 2
  );

  // Ringkasan Ruang Lingkup (6 kartu di bagian putih cover)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('RUANG LINGKUP PANDUAN DALAM BUKU INI:', MARGIN_LEFT, 140);

  const scopeCards = [
    {
      title: '1. Kasir & Arus Kas Harian',
      desc: 'Uang Masuk, Penjualan Toko, BRILink, Sewa Alat, Pengeluaran & Cash Opname Laci.',
    },
    {
      title: '2. Mitra, Bon & Nota Silang',
      desc: 'Pelunasan Bon, Tagihan Senin, Titipan Panen, Nota Silang DP Parabot & Kliring Silang.',
    },
    {
      title: '3. Gudang & Surat Jalan',
      desc: 'Pembelian & Jual Hasil Bumi, Stok Barang Toko, Audit Stok Riil & Invoice Surat Jalan.',
    },
    {
      title: '4. SDM & Penggajian Termin',
      desc: 'Upah Harian Fleksibel, Pencairan Termin 1..N, Bonus, Unduh Rekap Termin & Per Karyawan.',
    },
    {
      title: '5. Rekening Koran & Arsip',
      desc: 'Rekening Koran Saldo Berjalan vs History Selesai, Laba Rugi Divisi & Arsip Berkas PT.',
    },
    {
      title: '6. Keamanan & Tutup Buku',
      desc: 'Password Input Bersama, Anti-Double, Audit Log, Cloud Supabase, Backup & Tutup Buku.',
    },
  ];

  const cardGap = 4.5;
  const cardW = (contentWidth - cardGap) / 2;
  const cardH = 23;
  scopeCards.forEach((sc, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = MARGIN_LEFT + col * (cardW + cardGap);
    const y = 147 + row * (cardH + 4);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(6, 95, 70);
    doc.text(pdfText(sc.title), x + 3.5, y + 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(71, 85, 105);
    const lines = doc.splitTextToSize(pdfText(sc.desc), cardW - 7);
    doc.text(lines, x + 3.5, y + 11.4);
  });

  // Cover Metadata Footer Box (berakhir tepat di margin bawah 2 cm)
  const metaY = pageHeight - MARGIN_BOTTOM - 28;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(MARGIN_LEFT, metaY, contentWidth, 21, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('EDISI DOKUMEN', MARGIN_LEFT + 4, metaY + 6.5);
  doc.text('TANGGAL CETAK', MARGIN_LEFT + 58, metaY + 6.5);
  doc.text('PERUNTUKAN', MARGIN_LEFT + 108, metaY + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(MANUAL_BOOK_META.versi, MARGIN_LEFT + 4, metaY + 13.5);
  doc.text(pdfText(nowDate), MARGIN_LEFT + 58, metaY + 13.5);
  doc.text('Kasir, Admin & Pimpinan', MARGIN_LEFT + 108, metaY + 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    pdfText(`Manual Book Operasional - ${namaPt}`),
    MARGIN_LEFT,
    pageHeight - MARGIN_BOTTOM + 1
  );
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(5.8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    '© Dikembangkan oleh Argon Widodo',
    MARGIN_LEFT,
    pageHeight - MARGIN_BOTTOM + 4.3
  );

  // ==========================================
  // HALAMAN 2: DAFTAR ISI
  // ==========================================
  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text('DAFTAR ISI MANUAL BOOK', MARGIN_LEFT, MARGIN_TOP + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Ringkasan seluruh bab panduan operasional, alur transaksi kasir, penggajian, arsip berkas, dan checklist rutin.',
    MARGIN_LEFT,
    MARGIN_TOP + 9.5,
    { maxWidth: contentWidth }
  );

  const tocBody: any[] = MANUAL_CHAPTERS.map((ch) => [
    ch.nomor,
    `${pdfText(ch.judul)}\n${pdfText(ch.subjudul)}`,
    `${ch.sections.length} Topik`,
  ]);
  tocBody.push([
    'LAMPIRAN',
    'Checklist Rutinitas Operasional (Harian, Mingguan & Bulanan)\nPanduan kerja terstruktur bagi Kasir, Admin & Pimpinan',
    '3 Jadwal',
  ]);

  autoTable(doc, {
    startY: MARGIN_TOP + 16,
    margin: {
      top: MARGIN_TOP,
      left: MARGIN_LEFT,
      right: MARGIN_RIGHT,
      bottom: MARGIN_BOTTOM,
    },
    head: [['Bab', 'Judul Bab & Ruang Lingkup', 'Isi']],
    body: tocBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.0,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 22, fontStyle: 'bold', textColor: [6, 95, 70] },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
    },
  });

  // ==========================================
  // BAB 1 s.d. BAB 10
  // ==========================================
  for (const ch of MANUAL_CHAPTERS) {
    renderChapterToDoc(doc, ch, true);
  }

  // ==========================================
  // LAMPIRAN: CHECKLIST HARIAN, MINGGUAN, BULANAN
  // ==========================================
  doc.addPage();
  let cy = MARGIN_TOP;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(MARGIN_LEFT, cy, contentWidth, 18, 2, 2, 'F');
  doc.setFillColor(245, 158, 11);
  doc.rect(MARGIN_LEFT, cy, 3.2, 18, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(253, 224, 71);
  doc.text('LAMPIRAN SOP OPERASIONAL', MARGIN_LEFT + 6, cy + 6);
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Checklist Rutinitas Harian, Mingguan & Bulanan', MARGIN_LEFT + 6, cy + 13);
  cy += 23;

  for (const grp of MANUAL_CHECKLISTS) {
    if (cy > pageHeight - MARGIN_BOTTOM - 48) {
      doc.addPage();
      cy = MARGIN_TOP;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfText(`${grp.judul} (${grp.periode})`), MARGIN_LEFT, cy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfText(grp.subjudul), MARGIN_LEFT, cy + 4.2);

    autoTable(doc, {
      startY: cy + 6.5,
      margin: {
        top: MARGIN_TOP,
        left: MARGIN_LEFT,
        right: MARGIN_RIGHT,
        bottom: MARGIN_BOTTOM,
      },
      head: [['Cek', 'Tugas Operasional', 'Menu Terkait', 'Tujuan']],
      body: grp.items.map((it) => [
        '[  ]',
        pdfText(it.tugas),
        pdfText(it.menu),
        pdfText(it.tujuan),
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.0,
        textColor: [30, 41, 59],
        lineColor: [203, 213, 225],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 58 },
        2: { cellWidth: 34, fontStyle: 'bold', textColor: [3, 105, 161] },
        3: { cellWidth: 'auto' },
      },
    });
    cy = ((doc as any).lastAutoTable?.finalY || cy + 36) + 7.5;
  }

  const totalPages = addPageHeadersAndFooters(
    doc,
    namaPt,
    'Manual Book Sistem ERP Operasional',
    true
  );

  const fileName = `Manual_Book_ERP_${sanitizeSlug(namaPt)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}

/**
 * Unduh 1 Bab Terpilih dari Manual Book ke PDF A4 Portrait (Margin: Top 2cm, Left 3cm, Right 2cm, Bottom 2cm).
 */
export function exportSingleChapterManualPdf(
  chapter: ManualChapter,
  profil?: ProfilPerusahaan | null
): { fileName: string; totalPages: number } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const namaPt = (
    profil?.namaPerusahaan?.trim() || MANUAL_BOOK_META.perusahaanDefault
  ).toUpperCase();

  renderChapterToDoc(doc, chapter, false);
  const totalPages = addPageHeadersAndFooters(
    doc,
    namaPt,
    `${chapter.nomor} - ${chapter.judul}`,
    false
  );

  const fileName = `Manual_Book_${sanitizeSlug(chapter.nomor)}_${sanitizeSlug(chapter.judul)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}
