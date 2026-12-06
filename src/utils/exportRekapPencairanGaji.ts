import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { ProfilPerusahaan } from '../server/types.ts';

export interface RekapPencairanTerminDetail {
  terminKe: number;
  totalTermin: number;
  slipNomor: string;
  tanggal: string;
  jam?: string;
  gajiKotor: number;
  totalPiutang: number;
  totalUangTitip: number;
  titipBaruDariGaji: number;
  pakaiTitipan?: number;
  bonDipotong: number;
  uangDiterimaCash: number;
  uangDiterimaTransfer: number;
  bankLabel: string;
  totalBonAkhir: number;
  sisaBelumCairSaatItu?: number;
  keterangan?: string;
}

export interface RekapPencairanExportRow {
  no: number;
  kodeAtauSlip: string;
  tanggalAtauStatus: string;
  namaKaryawan: string;
  nik: string;
  divisi: string;
  periode: string;
  gajiKotor: number;
  totalPiutang: number;
  totalUangTitip: number;
  titipBaruDariGaji: number;
  pakaiTitipan?: number;
  bonDipotong: number;
  uangDiterimaCash: number;
  uangDiterimaTransfer: number;
  bankLabel: string;
  totalBonAkhir: number;
  keterangan?: string;
  terminDetails?: RekapPencairanTerminDetail[];
}

export interface RekapPencairanExportMeta {
  judul: string;
  subjudul: string;
  periodeLabel: string;
  divisiLabel: string;
  modeLabel: 'PER_KARYAWAN' | 'PER_SLIP';
  profilPerusahaan?: ProfilPerusahaan | null;
}

function formatRp(val: number, dashOnZero = false): string {
  const n = Math.round(Number(val) || 0);
  if (n === 0 && dashOnZero) return '-';
  if (n < 0) return `-Rp ${Math.abs(n).toLocaleString('id-ID')}`;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

function sanitizeSlug(str: string): string {
  return String(str || 'Semua')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function computeTotals(rows: RekapPencairanExportRow[]) {
  return rows.reduce(
    (acc, r) => ({
      gajiKotor: acc.gajiKotor + (Number(r.gajiKotor) || 0),
      totalPiutang: acc.totalPiutang + (Number(r.totalPiutang) || 0),
      totalUangTitip: acc.totalUangTitip + (Number(r.totalUangTitip) || 0),
      titipBaruDariGaji: acc.titipBaruDariGaji + (Number(r.titipBaruDariGaji) || 0),
      bonDipotong: acc.bonDipotong + (Number(r.bonDipotong) || 0),
      uangDiterimaCash: acc.uangDiterimaCash + (Number(r.uangDiterimaCash) || 0),
      uangDiterimaTransfer: acc.uangDiterimaTransfer + (Number(r.uangDiterimaTransfer) || 0),
      totalBonAkhir: acc.totalBonAkhir + (Number(r.totalBonAkhir) || 0),
    }),
    {
      gajiKotor: 0,
      totalPiutang: 0,
      totalUangTitip: 0,
      titipBaruDariGaji: 0,
      bonDipotong: 0,
      uangDiterimaCash: 0,
      uangDiterimaTransfer: 0,
      totalBonAkhir: 0,
    }
  );
}

/**
 * Unduh Rekap Pencairan Penggajian Karyawan ke PDF A4 Landscape
 * dengan pola kolom lengkap: Gaji Kotor | Total Piutang | Total Uang Titip |
 * Bon Dipotong | Uang Yang Diterima (Cash | Transfer) | Total Bon (Sisa Akhir)
 */
export function exportRekapPencairanGajiToPdf(
  rows: RekapPencairanExportRow[],
  meta: RekapPencairanExportMeta
): { fileName: string; totalPages: number } {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const contentWidth = pageWidth - marginX * 2;
  const totals = computeTotals(rows);
  const totalDiterima = totals.uangDiterimaCash + totals.uangDiterimaTransfer;
  const namaPt = (meta.profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA').toUpperCase();
  const alamatPt = meta.profilPerusahaan?.alamat || '';
  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // 1. Kop Header
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 8, contentWidth, 21, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(marginX, 8, 3, 21, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(namaPt, marginX + 6, 14.5);

  doc.setFontSize(9.5);
  doc.setTextColor(110, 231, 183);
  doc.text(meta.judul.toUpperCase(), marginX + 6, 20.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${meta.subjudul}${alamatPt ? `  |  ${alamatPt}` : ''}`,
    marginX + 6,
    25.8
  );

  // Meta kanan kop
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Periode: ${meta.periodeLabel}`, pageWidth - marginX - 4, 14.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Divisi: ${meta.divisiLabel}`, pageWidth - marginX - 4, 19.8, { align: 'right' });
  doc.text(`Dicetak: ${nowStr} WIB`, pageWidth - marginX - 4, 25.0, { align: 'right' });

  // 2. KPI Summary Boxes (6 kotak ringkas)
  const kpiY = 32;
  const kpiH = 14;
  const gap = 2.5;
  const boxW = (contentWidth - gap * 5) / 6;
  const kpiCards = [
    { label: 'TOTAL GAJI KOTOR', val: formatRp(totals.gajiKotor), border: [51, 65, 85], text: [15, 23, 42] },
    { label: 'TOTAL PIUTANG AWAL', val: formatRp(totals.totalPiutang), border: [225, 29, 72], text: [159, 18, 57] },
    { label: 'TOTAL UANG TITIP', val: formatRp(totals.totalUangTitip), border: [217, 119, 6], text: [146, 64, 14] },
    { label: 'BON DIPOTONG', val: totals.bonDipotong > 0 ? `-${formatRp(totals.bonDipotong)}` : 'Rp 0', border: [225, 29, 72], text: [190, 18, 60] },
    {
      label: 'DITERIMA (CASH / TF)',
      val: formatRp(totalDiterima),
      sub: `Cash ${formatRp(totals.uangDiterimaCash)} · TF ${formatRp(totals.uangDiterimaTransfer)}`,
      border: [5, 150, 105],
      text: [6, 95, 70],
    },
    { label: 'TOTAL BON (SISA)', val: formatRp(totals.totalBonAkhir), border: [190, 18, 60], text: [159, 18, 57] },
  ];

  kpiCards.forEach((card, i) => {
    const x = marginX + i * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(card.border[0], card.border[1], card.border[2]);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, kpiY, boxW, kpiH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 2.5, kpiY + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(card.text[0], card.text[1], card.text[2]);
    doc.text(card.val, x + 2.5, kpiY + 9.4);

    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      doc.setTextColor(71, 85, 105);
      doc.text(card.sub, x + 2.5, kpiY + 12.6, { maxWidth: boxW - 4 });
    }
  });

  // 3. Main 2-Row Grouped Header Table
  const isPerSlip = meta.modeLabel === 'PER_SLIP';

  const head: any[] = [
    [
      { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      {
        content: isPerSlip ? 'No. Slip & Tanggal' : 'Karyawan & Divisi',
        rowSpan: 2,
        styles: { halign: 'left', valign: 'middle' },
      },
      {
        content: isPerSlip ? 'Karyawan & Periode' : 'Status / Info',
        rowSpan: 2,
        styles: { halign: 'left', valign: 'middle' },
      },
      { content: 'Gaji Kotor', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Total Piutang', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Total Uang Titip', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Bon Dipotong', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      {
        content: 'UANG YANG DITERIMA',
        colSpan: 2,
        styles: { halign: 'center', valign: 'middle', fillColor: [6, 95, 70] },
      },
      {
        content: 'Total Bon\n(Sisa Akhir)',
        rowSpan: 2,
        styles: { halign: 'right', valign: 'middle', fillColor: [136, 19, 55] },
      },
    ],
    [
      { content: 'Cash (Tunai)', styles: { halign: 'right', fillColor: [4, 120, 87] } },
      { content: 'Transfer (Bank)', styles: { halign: 'right', fillColor: [3, 105, 161] } },
    ],
  ];

  const body: any[] = [];
  const subRowIndices = new Set<number>();
  const parentMultiRowIndices = new Set<number>();

  rows.forEach((r) => {
    const hasMultiTermin = !isPerSlip && Array.isArray(r.terminDetails) && r.terminDetails.length > 1;
    if (hasMultiTermin) {
      parentMultiRowIndices.add(body.length);
    }
    const titipLines = [formatRp(r.totalUangTitip)];
    if ((Number(r.pakaiTitipan) || 0) > 0) {
      titipLines.push(`(-${formatRp(Number(r.pakaiTitipan) || 0)} dipakai)`);
    }
    if (r.titipBaruDariGaji > 0) {
      titipLines.push(`(+${formatRp(r.titipBaruDariGaji)} dr gaji)`);
    }

    body.push([
      String(r.no),
      isPerSlip
        ? `${r.kodeAtauSlip}\n${r.tanggalAtauStatus}`
        : `${r.namaKaryawan}\n${r.divisi} · ${r.nik}`,
      isPerSlip
        ? `${r.namaKaryawan}\n${r.divisi} · ${r.periode}`
        : r.tanggalAtauStatus,
      formatRp(r.gajiKotor),
      formatRp(r.totalPiutang),
      titipLines.join('\n'),
      r.bonDipotong > 0 ? `-${formatRp(r.bonDipotong)}` : '-',
      formatRp(r.uangDiterimaCash, true),
      r.uangDiterimaTransfer > 0
        ? `${formatRp(r.uangDiterimaTransfer)}${r.bankLabel ? `\n(${r.bankLabel})` : ''}`
        : '-',
      r.totalBonAkhir > 0
        ? formatRp(r.totalBonAkhir)
        : r.bonDipotong > 0
        ? 'Rp 0 (Lunas)'
        : 'Rp 0',
    ]);

    if (hasMultiTermin && r.terminDetails) {
      r.terminDetails.forEach((td) => {
        subRowIndices.add(body.length);
        const tdTitipLines = [formatRp(td.totalUangTitip)];
        if ((Number(td.pakaiTitipan) || 0) > 0) {
          tdTitipLines.push(`(-${formatRp(Number(td.pakaiTitipan) || 0)} dipakai)`);
        }
        if (td.titipBaruDariGaji > 0) {
          tdTitipLines.push(`(+${formatRp(td.titipBaruDariGaji)} dititip)`);
        }
        body.push([
          '',
          `  > Termin ${td.terminKe}/${td.totalTermin} (${td.slipNomor})`,
          `${td.tanggal}${td.jam ? ` · ${td.jam}` : ''}`,
          formatRp(td.gajiKotor),
          formatRp(td.totalPiutang),
          tdTitipLines.join('\n'),
          td.bonDipotong > 0 ? `-${formatRp(td.bonDipotong)}` : '-',
          formatRp(td.uangDiterimaCash, true),
          td.uangDiterimaTransfer > 0
            ? `${formatRp(td.uangDiterimaTransfer)}${td.bankLabel ? `\n(${td.bankLabel})` : ''}`
            : '-',
          td.totalBonAkhir > 0
            ? formatRp(td.totalBonAkhir)
            : td.bonDipotong > 0
            ? 'Rp 0 (Lunas)'
            : 'Rp 0',
        ]);
      });
    }
  });

  const foot: any[] = [
    [
      {
        content: `GRAND TOTAL (${rows.length} ${isPerSlip ? 'Slip' : 'Karyawan'})`,
        colSpan: 3,
        styles: { halign: 'left', fontStyle: 'bold' },
      },
      { content: formatRp(totals.gajiKotor), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(totals.totalPiutang), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(totals.totalUangTitip), styles: { halign: 'right', fontStyle: 'bold' } },
      {
        content: totals.bonDipotong > 0 ? `-${formatRp(totals.bonDipotong)}` : 'Rp 0',
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      { content: formatRp(totals.uangDiterimaCash), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(totals.uangDiterimaTransfer), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(totals.totalBonAkhir), styles: { halign: 'right', fontStyle: 'bold' } },
    ],
  ];

  autoTable(doc, {
    startY: kpiY + kpiH + 4,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head,
    body,
    foot,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
    },
    footStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { cellWidth: 44 },
      2: { cellWidth: 38 },
      3: { halign: 'right', cellWidth: 26 },
      4: { halign: 'right', cellWidth: 26 },
      5: { halign: 'right', cellWidth: 28 },
      6: { halign: 'right', cellWidth: 25, textColor: [190, 18, 60] },
      7: { halign: 'right', cellWidth: 27, textColor: [4, 120, 87], fontStyle: 'bold' },
      8: { halign: 'right', cellWidth: 28, textColor: [3, 105, 161], fontStyle: 'bold' },
      9: { halign: 'right', cellWidth: 26, textColor: [159, 18, 57], fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      if (subRowIndices.has(hookData.row.index)) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.fontSize = 6.7;
        hookData.cell.styles.fontStyle = hookData.column.index === 1 ? 'italic' : 'normal';
        if (hookData.column.index <= 5) {
          hookData.cell.styles.textColor = [71, 85, 105];
        }
      } else if (parentMultiRowIndices.has(hookData.row.index)) {
        hookData.cell.styles.fillColor = [255, 255, 255];
        if (hookData.column.index === 1) {
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  // 4. Blok Tanda Tangan di akhir halaman terakhir
  let signY = ((doc as any).lastAutoTable?.finalY || 120) + 10;
  if (signY > pageHeight - 30) {
    doc.addPage();
    signY = 20;
  }

  const signCols = [
    { title: 'Dibuat Oleh,', role: 'Kasir / Admin Payroll' },
    { title: 'Diperiksa Oleh,', role: 'Keuangan / Operasional' },
    { title: 'Disetujui Oleh,', role: 'Pimpinan Perusahaan' },
  ];
  const signW = contentWidth / 3;
  signCols.forEach((sc, idx) => {
    const cx = marginX + signW * idx + signW / 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(sc.title, cx, signY, { align: 'center' });
    doc.setDrawColor(148, 163, 184);
    doc.line(cx - 24, signY + 16, cx + 24, signY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sc.role, cx, signY + 20, { align: 'center' });
  });

  // 5. Nomor Halaman pada setiap lembar
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${namaPt} — ${meta.judul} (${meta.periodeLabel})`,
      marginX,
      pageHeight - 6
    );
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6,
      { align: 'right' }
    );
  }

  const fileName = `Rekap_Penggajian_${sanitizeSlug(meta.periodeLabel)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}

/**
 * Unduh Rekap Pencairan Penggajian Karyawan ke Excel (.xlsx) resmi dengan 2 sheet:
 * 1) Rekap Pencairan Gaji (header 2 baris merge Uang Yang Diterima: Cash | Transfer + Grand Total)
 * 2) Ringkasan Total
 */
export function exportRekapPencairanGajiToXlsx(
  rows: RekapPencairanExportRow[],
  meta: RekapPencairanExportMeta
): string {
  const wb = XLSX.utils.book_new();
  const totals = computeTotals(rows);
  const totalDiterima = totals.uangDiterimaCash + totals.uangDiterimaTransfer;
  const namaPt = (meta.profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA').toUpperCase();
  const isPerSlip = meta.modeLabel === 'PER_SLIP';

  const sheetData: any[][] = [
    [namaPt],
    [meta.judul.toUpperCase()],
    [`Periode: ${meta.periodeLabel}  |  Divisi: ${meta.divisiLabel}  |  Dicetak: ${new Date().toLocaleString('id-ID')}`],
    [],
    [
      'No',
      isPerSlip ? 'No. Slip' : 'NIK',
      isPerSlip ? 'Tanggal Cair' : 'Nama Karyawan',
      isPerSlip ? 'Nama Karyawan' : 'Divisi',
      isPerSlip ? 'Divisi & Periode' : 'Status Pencairan',
      'Gaji Kotor (Rp)',
      'Total Piutang (Rp)',
      'Total Uang Titip (Rp)',
      'Titip Sisa Gaji Baru (Rp)',
      'Bon Dipotong (Rp)',
      'UANG YANG DITERIMA (Rp)',
      '',
      'Bank / Rekening Transfer',
      'Total Bon Akhir / Sisa Bon (Rp)',
    ],
    [
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Cash (Tunai)',
      'Transfer (Bank)',
      '',
      '',
    ],
  ];

  rows.forEach((r) => {
    sheetData.push([
      r.no,
      isPerSlip ? r.kodeAtauSlip : r.nik,
      isPerSlip ? r.tanggalAtauStatus : r.namaKaryawan,
      isPerSlip ? r.namaKaryawan : r.divisi,
      isPerSlip ? `${r.divisi} · ${r.periode}` : r.tanggalAtauStatus,
      Math.round(Number(r.gajiKotor) || 0),
      Math.round(Number(r.totalPiutang) || 0),
      Math.round(Number(r.totalUangTitip) || 0),
      Math.round(Number(r.titipBaruDariGaji) || 0),
      Math.round(Number(r.bonDipotong) || 0),
      Math.round(Number(r.uangDiterimaCash) || 0),
      Math.round(Number(r.uangDiterimaTransfer) || 0),
      r.bankLabel || '-',
      Math.round(Number(r.totalBonAkhir) || 0),
    ]);

    if (!isPerSlip && Array.isArray(r.terminDetails) && r.terminDetails.length > 1) {
      r.terminDetails.forEach((td) => {
        sheetData.push([
          '',
          td.slipNomor,
          `  ↳ Termin ${td.terminKe}/${td.totalTermin} (${r.namaKaryawan})`,
          r.divisi,
          `${td.tanggal}${td.jam ? ` · ${td.jam}` : ''}`,
          Math.round(Number(td.gajiKotor) || 0),
          Math.round(Number(td.totalPiutang) || 0),
          Math.round(Number(td.totalUangTitip) || 0),
          Math.round(Number(td.titipBaruDariGaji) || 0),
          Math.round(Number(td.bonDipotong) || 0),
          Math.round(Number(td.uangDiterimaCash) || 0),
          Math.round(Number(td.uangDiterimaTransfer) || 0),
          td.bankLabel || '-',
          Math.round(Number(td.totalBonAkhir) || 0),
        ]);
      });
    }
  });

  sheetData.push([
    'TOTAL',
    '',
    `${rows.length} ${isPerSlip ? 'Slip' : 'Karyawan'}`,
    meta.divisiLabel,
    meta.periodeLabel,
    Math.round(totals.gajiKotor),
    Math.round(totals.totalPiutang),
    Math.round(totals.totalUangTitip),
    Math.round(totals.titipBaruDariGaji),
    Math.round(totals.bonDipotong),
    Math.round(totals.uangDiterimaCash),
    Math.round(totals.uangDiterimaTransfer),
    `Total Cash+TF: Rp ${Math.round(totalDiterima).toLocaleString('id-ID')}`,
    Math.round(totals.totalBonAkhir),
  ]);

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 13 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 13 } },
    // Merge header 2 baris untuk kolom non-split
    { s: { r: 4, c: 0 }, e: { r: 5, c: 0 } },
    { s: { r: 4, c: 1 }, e: { r: 5, c: 1 } },
    { s: { r: 4, c: 2 }, e: { r: 5, c: 2 } },
    { s: { r: 4, c: 3 }, e: { r: 5, c: 3 } },
    { s: { r: 4, c: 4 }, e: { r: 5, c: 4 } },
    { s: { r: 4, c: 5 }, e: { r: 5, c: 5 } },
    { s: { r: 4, c: 6 }, e: { r: 5, c: 6 } },
    { s: { r: 4, c: 7 }, e: { r: 5, c: 7 } },
    { s: { r: 4, c: 8 }, e: { r: 5, c: 8 } },
    { s: { r: 4, c: 9 }, e: { r: 5, c: 9 } },
    // Merge UANG YANG DITERIMA across Cash (10) & Transfer (11)
    { s: { r: 4, c: 10 }, e: { r: 4, c: 11 } },
    { s: { r: 4, c: 12 }, e: { r: 5, c: 12 } },
    { s: { r: 4, c: 13 }, e: { r: 5, c: 13 } },
  ];

  ws['!cols'] = [
    { wch: 6 },
    { wch: 20 },
    { wch: 24 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Pencairan Gaji');

  // Sheet 2: Ringkasan Total
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ['RINGKASAN REKAP PENCAIRAN PENGGAJIAN'],
    ['Perusahaan', namaPt],
    ['Periode', meta.periodeLabel],
    ['Divisi', meta.divisiLabel],
    ['Jumlah Baris', rows.length],
    [],
    ['Komponen', 'Nominal (Rp)'],
    ['Total Gaji Kotor', Math.round(totals.gajiKotor)],
    ['Total Piutang Awal', Math.round(totals.totalPiutang)],
    ['Total Uang Titip', Math.round(totals.totalUangTitip)],
    ['Titip Sisa Gaji Baru (dari pencairan ini)', Math.round(totals.titipBaruDariGaji)],
    ['Total Bon Dipotong', Math.round(totals.bonDipotong)],
    ['Uang Yang Diterima — Cash (Tunai)', Math.round(totals.uangDiterimaCash)],
    ['Uang Yang Diterima — Transfer (Bank)', Math.round(totals.uangDiterimaTransfer)],
    ['Total Uang Diterima (Cash + Transfer)', Math.round(totalDiterima)],
    ['Total Bon Akhir (Sisa Bon)', Math.round(totals.totalBonAkhir)],
  ]);
  summarySheet['!cols'] = [{ wch: 40 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan Total');

  const fileName = `Rekap_Penggajian_${sanitizeSlug(meta.periodeLabel)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
