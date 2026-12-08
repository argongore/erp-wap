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
  periode?: string;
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
  jabatan?: string;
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
  sisaBelumCair?: number;
  isTermin?: boolean;
  keterangan?: string;
  terminDetails?: RekapPencairanTerminDetail[];
}

export interface RekapPencairanExportMeta {
  judul: string;
  subjudul: string;
  periodeLabel: string;
  divisiLabel: string;
  modeLabel: 'PER_KARYAWAN' | 'PER_SLIP';
  filePrefix?: string;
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

function escapeCsvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerCsvDownload(csvRows: (string | number)[][], fileName: string): string {
  const csvContent =
    '\uFEFF' + csvRows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
  return fileName;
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
      sisaBelumCair: acc.sisaBelumCair + Math.max(0, Number(r.sisaBelumCair) || 0),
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
      sisaBelumCair: 0,
    }
  );
}

/**
 * Unduh Rekap Pencairan Penggajian Karyawan (atau Rekap Khusus Penggajian Termin)
 * ke PDF A4 Landscape dengan rincian lengkap per termin & sisa belum cair.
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
  const kpiH = 14.5;
  const gap = 2.5;
  const boxW = (contentWidth - gap * 5) / 6;
  const kpiCards = [
    {
      label: 'TOTAL GAJI KOTOR',
      val: formatRp(totals.gajiKotor),
      sub: totals.sisaBelumCair > 0 ? `Sisa termin: ${formatRp(totals.sisaBelumCair)}` : undefined,
      border: [51, 65, 85],
      text: [15, 23, 42],
    },
    {
      label: 'TOTAL PIUTANG AWAL',
      val: formatRp(totals.totalPiutang),
      border: [225, 29, 72],
      text: [159, 18, 57],
    },
    {
      label: 'TOTAL UANG TITIP',
      val: formatRp(totals.totalUangTitip),
      sub:
        totals.titipBaruDariGaji > 0
          ? `Titip baru: +${formatRp(totals.titipBaruDariGaji)}`
          : undefined,
      border: [217, 119, 6],
      text: [146, 64, 14],
    },
    {
      label: 'BON DIPOTONG',
      val: totals.bonDipotong > 0 ? `-${formatRp(totals.bonDipotong)}` : 'Rp 0',
      border: [225, 29, 72],
      text: [190, 18, 60],
    },
    {
      label: 'DITERIMA (CASH / TF)',
      val: formatRp(totalDiterima),
      sub: `Cash ${formatRp(totals.uangDiterimaCash)} · TF ${formatRp(totals.uangDiterimaTransfer)}`,
      border: [5, 150, 105],
      text: [6, 95, 70],
    },
    {
      label: 'TOTAL BON (SISA)',
      val: formatRp(totals.totalBonAkhir),
      sub: totals.sisaBelumCair > 0 ? `Blm cair: ${formatRp(totals.sisaBelumCair)}` : undefined,
      border: [190, 18, 60],
      text: [159, 18, 57],
    },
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
      doc.text(card.sub, x + 2.5, kpiY + 12.9, { maxWidth: boxW - 4 });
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
        content: isPerSlip ? 'Karyawan & Periode' : 'Status / Info Termin',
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
    const showTerminSubs =
      !isPerSlip &&
      Array.isArray(r.terminDetails) &&
      (r.terminDetails.length > 1 || (r.terminDetails.length === 1 && (r.isTermin || (r.sisaBelumCair || 0) > 0)));
    if (showTerminSubs) {
      parentMultiRowIndices.add(body.length);
    }

    const titipLines = [formatRp(r.totalUangTitip)];
    if ((Number(r.pakaiTitipan) || 0) > 0) {
      titipLines.push(`(-${formatRp(Number(r.pakaiTitipan) || 0)} dipakai)`);
    }
    if (r.titipBaruDariGaji > 0) {
      titipLines.push(`(+${formatRp(r.titipBaruDariGaji)} dr gaji)`);
    }

    const gajiKotorLines = [formatRp(r.gajiKotor)];
    if ((Number(r.sisaBelumCair) || 0) > 0) {
      gajiKotorLines.push(`Sisa termin: ${formatRp(Number(r.sisaBelumCair) || 0)}`);
    }

    body.push([
      String(r.no),
      isPerSlip
        ? `${r.kodeAtauSlip}\n${r.tanggalAtauStatus}`
        : `${r.namaKaryawan}\n${r.divisi} · ${r.nik}`,
      isPerSlip
        ? `${r.namaKaryawan}\n${r.divisi} · ${r.periode}`
        : r.tanggalAtauStatus,
      gajiKotorLines.join('\n'),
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

    if (showTerminSubs && r.terminDetails) {
      r.terminDetails.forEach((td) => {
        subRowIndices.add(body.length);
        const tdTitipLines = [formatRp(td.totalUangTitip)];
        if ((Number(td.pakaiTitipan) || 0) > 0) {
          tdTitipLines.push(`(-${formatRp(Number(td.pakaiTitipan) || 0)} dipakai)`);
        }
        if (td.titipBaruDariGaji > 0) {
          tdTitipLines.push(`(+${formatRp(td.titipBaruDariGaji)} dititip)`);
        }
        const tdGajiLines = [formatRp(td.gajiKotor)];
        if ((Number(td.sisaBelumCairSaatItu) || 0) > 0) {
          tdGajiLines.push(`Sisa saat itu: ${formatRp(Number(td.sisaBelumCairSaatItu) || 0)}`);
        }
        const tdInfo = [
          `${td.tanggal}${td.jam ? ` · ${td.jam}` : ''}`,
          td.keterangan ? td.keterangan.slice(0, 48) : '',
        ]
          .filter(Boolean)
          .join('\n');

        body.push([
          `T${td.terminKe}`,
          `  > Termin ${td.terminKe}/${td.totalTermin} (${td.slipNomor})`,
          tdInfo,
          tdGajiLines.join('\n'),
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
      {
        content:
          totals.sisaBelumCair > 0
            ? `${formatRp(totals.gajiKotor)}\n(Sisa: ${formatRp(totals.sisaBelumCair)})`
            : formatRp(totals.gajiKotor),
        styles: { halign: 'right', fontStyle: 'bold' },
      },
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
        if (hookData.column.index === 0) {
          hookData.cell.styles.textColor = [3, 105, 161];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (hookData.column.index <= 5) {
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

  const prefix = meta.filePrefix || 'Rekap_Penggajian';
  const fileName = `${prefix}_${sanitizeSlug(meta.periodeLabel)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}

/**
 * Unduh Rekap Pencairan Penggajian Karyawan (atau Rekap Khusus Termin) ke Excel (.xlsx) resmi 2 sheet:
 * 1) Rekap Pencairan Gaji (termasuk rincian baris Termin 1..N dan kolom Sisa Belum Cair)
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
      isPerSlip ? 'Divisi & Periode' : 'Status / Info Termin',
      'Gaji Kotor (Rp)',
      'Sisa Termin Belum Cair (Rp)',
      'Total Piutang (Rp)',
      'Total Uang Titip (Rp)',
      'Titip Sisa Gaji Baru (Rp)',
      'Bon Dipotong (Rp)',
      'UANG YANG DITERIMA (Rp)',
      '',
      'Bank / Rekening Transfer',
      'Total Bon Akhir / Sisa Bon (Rp)',
      'Keterangan',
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
      '',
      'Cash (Tunai)',
      'Transfer (Bank)',
      '',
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
      Math.round(Math.max(0, Number(r.sisaBelumCair) || 0)),
      Math.round(Number(r.totalPiutang) || 0),
      Math.round(Number(r.totalUangTitip) || 0),
      Math.round(Number(r.titipBaruDariGaji) || 0),
      Math.round(Number(r.bonDipotong) || 0),
      Math.round(Number(r.uangDiterimaCash) || 0),
      Math.round(Number(r.uangDiterimaTransfer) || 0),
      r.bankLabel || '-',
      Math.round(Number(r.totalBonAkhir) || 0),
      r.keterangan || '',
    ]);

    const showTerminSubs =
      !isPerSlip &&
      Array.isArray(r.terminDetails) &&
      (r.terminDetails.length > 1 || (r.terminDetails.length === 1 && (r.isTermin || (r.sisaBelumCair || 0) > 0)));

    if (showTerminSubs && r.terminDetails) {
      r.terminDetails.forEach((td) => {
        sheetData.push([
          `T${td.terminKe}`,
          td.slipNomor,
          `  ↳ Termin ${td.terminKe}/${td.totalTermin} (${r.namaKaryawan})`,
          r.divisi,
          `${td.tanggal}${td.jam ? ` · ${td.jam}` : ''}`,
          Math.round(Number(td.gajiKotor) || 0),
          Math.round(Math.max(0, Number(td.sisaBelumCairSaatItu) || 0)),
          Math.round(Number(td.totalPiutang) || 0),
          Math.round(Number(td.totalUangTitip) || 0),
          Math.round(Number(td.titipBaruDariGaji) || 0),
          Math.round(Number(td.bonDipotong) || 0),
          Math.round(Number(td.uangDiterimaCash) || 0),
          Math.round(Number(td.uangDiterimaTransfer) || 0),
          td.bankLabel || '-',
          Math.round(Number(td.totalBonAkhir) || 0),
          td.keterangan || '',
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
    Math.round(totals.sisaBelumCair),
    Math.round(totals.totalPiutang),
    Math.round(totals.totalUangTitip),
    Math.round(totals.titipBaruDariGaji),
    Math.round(totals.bonDipotong),
    Math.round(totals.uangDiterimaCash),
    Math.round(totals.uangDiterimaTransfer),
    `Total Cash+TF: Rp ${Math.round(totalDiterima).toLocaleString('id-ID')}`,
    Math.round(totals.totalBonAkhir),
    '',
  ]);

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 15 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 15 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 15 } },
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
    { s: { r: 4, c: 10 }, e: { r: 5, c: 10 } },
    // Merge UANG YANG DITERIMA across Cash (11) & Transfer (12)
    { s: { r: 4, c: 11 }, e: { r: 4, c: 12 } },
    { s: { r: 4, c: 13 }, e: { r: 5, c: 13 } },
    { s: { r: 4, c: 14 }, e: { r: 5, c: 14 } },
    { s: { r: 4, c: 15 }, e: { r: 5, c: 15 } },
  ];

  ws['!cols'] = [
    { wch: 6 },
    { wch: 20 },
    { wch: 26 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 28 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Pencairan Gaji');

  // Sheet 2: Ringkasan Total
  const summarySheet = XLSX.utils.aoa_to_sheet([
    ['RINGKASAN ' + meta.judul.toUpperCase()],
    ['Perusahaan', namaPt],
    ['Periode', meta.periodeLabel],
    ['Divisi', meta.divisiLabel],
    ['Jumlah Baris', rows.length],
    [],
    ['Komponen', 'Nominal (Rp)'],
    ['Total Gaji Kotor', Math.round(totals.gajiKotor)],
    ['Total Sisa Termin Belum Cair', Math.round(totals.sisaBelumCair)],
    ['Total Piutang Awal', Math.round(totals.totalPiutang)],
    ['Total Uang Titip', Math.round(totals.totalUangTitip)],
    ['Titip Sisa Gaji Baru (dari pencairan ini)', Math.round(totals.titipBaruDariGaji)],
    ['Total Bon Dipotong', Math.round(totals.bonDipotong)],
    ['Uang Yang Diterima — Cash (Tunai)', Math.round(totals.uangDiterimaCash)],
    ['Uang Yang Diterima — Transfer (Bank)', Math.round(totals.uangDiterimaTransfer)],
    ['Total Uang Diterima (Cash + Transfer)', Math.round(totalDiterima)],
    ['Total Bon Akhir (Sisa Bon)', Math.round(totals.totalBonAkhir)],
  ]);
  summarySheet['!cols'] = [{ wch: 42 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan Total');

  const prefix = meta.filePrefix || 'Rekap_Penggajian';
  const fileName = `${prefix}_${sanitizeSlug(meta.periodeLabel)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Unduh Rekap Pencairan Penggajian (termasuk sub-baris Termin 1..N dan Sisa Termin) ke CSV.
 */
export function exportRekapPencairanGajiToCsv(
  rows: RekapPencairanExportRow[],
  meta: RekapPencairanExportMeta
): string {
  const totals = computeTotals(rows);
  const isPerSlip = meta.modeLabel === 'PER_SLIP';
  const csvRows: (string | number)[][] = [
    [
      'No / Termin',
      isPerSlip ? 'No. Slip' : 'NIK / Slip Termin',
      'Nama Karyawan',
      'Divisi',
      'Periode / Tanggal Termin',
      'Status / Keterangan',
      'Gaji Kotor (Rp)',
      'Sisa Termin Belum Cair (Rp)',
      'Total Piutang (Rp)',
      'Total Uang Titip (Rp)',
      'Titip Sisa Gaji Baru (Rp)',
      'Bon Dipotong (Rp)',
      'Uang Diterima - Cash (Rp)',
      'Uang Diterima - Transfer (Rp)',
      'Bank / Rekening Transfer',
      'Total Bon Akhir / Sisa Bon (Rp)',
    ],
  ];

  rows.forEach((r) => {
    csvRows.push([
      r.no,
      isPerSlip ? r.kodeAtauSlip : r.nik,
      r.namaKaryawan,
      r.divisi,
      isPerSlip ? `${r.periode} (${r.tanggalAtauStatus})` : r.periode,
      r.tanggalAtauStatus,
      Math.round(Number(r.gajiKotor) || 0),
      Math.round(Math.max(0, Number(r.sisaBelumCair) || 0)),
      Math.round(Number(r.totalPiutang) || 0),
      Math.round(Number(r.totalUangTitip) || 0),
      Math.round(Number(r.titipBaruDariGaji) || 0),
      Math.round(Number(r.bonDipotong) || 0),
      Math.round(Number(r.uangDiterimaCash) || 0),
      Math.round(Number(r.uangDiterimaTransfer) || 0),
      r.bankLabel || '-',
      Math.round(Number(r.totalBonAkhir) || 0),
    ]);

    const showTerminSubs =
      !isPerSlip &&
      Array.isArray(r.terminDetails) &&
      (r.terminDetails.length > 1 || (r.terminDetails.length === 1 && (r.isTermin || (r.sisaBelumCair || 0) > 0)));

    if (showTerminSubs && r.terminDetails) {
      r.terminDetails.forEach((td) => {
        csvRows.push([
          `Termin ${td.terminKe}/${td.totalTermin}`,
          td.slipNomor,
          r.namaKaryawan,
          r.divisi,
          `${td.tanggal}${td.jam ? ` ${td.jam}` : ''}`,
          td.keterangan || `Pencairan Termin ${td.terminKe}`,
          Math.round(Number(td.gajiKotor) || 0),
          Math.round(Math.max(0, Number(td.sisaBelumCairSaatItu) || 0)),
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

  csvRows.push([
    'TOTAL',
    '',
    `${rows.length} ${isPerSlip ? 'Slip' : 'Karyawan'}`,
    meta.divisiLabel,
    meta.periodeLabel,
    '',
    Math.round(totals.gajiKotor),
    Math.round(totals.sisaBelumCair),
    Math.round(totals.totalPiutang),
    Math.round(totals.totalUangTitip),
    Math.round(totals.titipBaruDariGaji),
    Math.round(totals.bonDipotong),
    Math.round(totals.uangDiterimaCash),
    Math.round(totals.uangDiterimaTransfer),
    '',
    Math.round(totals.totalBonAkhir),
  ]);

  const prefix = meta.filePrefix || 'Rekap_Penggajian';
  const fileName = `${prefix}_${sanitizeSlug(meta.periodeLabel)}.csv`;
  return triggerCsvDownload(csvRows, fileName);
}

// ============================================================================
// EKSPOR REKAP PENGGAJIAN PER KARYAWAN (INDIVIDUAL — LENGKAP DENGAN TERMIN)
// ============================================================================

export interface RekapPenggajianKaryawanPayload {
  namaKaryawan: string;
  nik: string;
  jabatan?: string;
  divisi: string;
  periodeLabel: string;
  statusLabel: string;
  gajiKotor: number;
  sisaBelumCair: number;
  totalPiutangAwal: number;
  totalUangTitip: number;
  titipBaruDariGaji: number;
  pakaiTitipan?: number;
  bonDipotong: number;
  uangDiterimaCash: number;
  uangDiterimaTransfer: number;
  totalBonAkhir: number;
  totalBonusCair?: number;
  terminList: RekapPencairanTerminDetail[];
  profilPerusahaan?: ProfilPerusahaan | null;
}

/**
 * Unduh Rekap Penggajian Khusus 1 Karyawan ke PDF A4 Landscape resmi
 * (mencakup kartu identitas karyawan, 6 KPI ringkasan, seluruh rincian pencairan/termin, & tanda tangan penerima + kasir).
 */
export function exportRekapPenggajianPerKaryawanToPdf(
  data: RekapPenggajianKaryawanPayload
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
  const namaPt = (data.profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA').toUpperCase();
  const alamatPt = data.profilPerusahaan?.alamat || '';
  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const isMultiOrTermin = data.terminList.length > 1 || data.sisaBelumCair > 0;
  const docTitle = isMultiOrTermin
    ? 'REKAP PENGGAJIAN TERMIN KARYAWAN'
    : 'REKAP PENGGAJIAN KARYAWAN';
  const totalDiterima = data.uangDiterimaCash + data.uangDiterimaTransfer;

  // 1. Kop Header
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 8, contentWidth, 21, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(marginX, 8, 3, 21, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(namaPt, marginX + 6, 14.5);

  doc.setFontSize(9.5);
  doc.setTextColor(125, 211, 252);
  doc.text(docTitle, marginX + 6, 20.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Rekap resmi pencairan gaji & rincian termin per karyawan${alamatPt ? `  |  ${alamatPt}` : ''}`,
    marginX + 6,
    25.8
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Periode: ${data.periodeLabel}`, pageWidth - marginX - 4, 14.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Status: ${data.statusLabel}`, pageWidth - marginX - 4, 19.8, { align: 'right' });
  doc.text(`Dicetak: ${nowStr} WIB`, pageWidth - marginX - 4, 25.0, { align: 'right' });

  // 2. Kartu Identitas Karyawan
  const infoY = 32;
  const infoH = 13.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, infoY, contentWidth, infoH, 1.5, 1.5, 'FD');

  const idCols = [
    { label: 'NAMA KARYAWAN', value: data.namaKaryawan },
    { label: 'NIK', value: data.nik || '-' },
    { label: 'DIVISI / UNIT', value: data.divisi || '-' },
    { label: 'JABATAN', value: data.jabatan || '-' },
    {
      label: 'JUMLAH PENCAIRAN / TERMIN',
      value:
        data.terminList.length > 0
          ? `${data.terminList.length} ${data.terminList.length > 1 ? 'Termin' : 'Slip Pencairan'}`
          : 'Belum Ada Pencairan',
    },
  ];
  const idColW = contentWidth / idCols.length;
  idCols.forEach((c, idx) => {
    const x = marginX + idx * idColW + 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x, infoY + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(String(c.value), x, infoY + 10, { maxWidth: idColW - 5 });
  });

  // 3. 6 KPI Cards
  const kpiY = infoY + infoH + 3;
  const kpiH = 14.5;
  const gap = 2.5;
  const boxW = (contentWidth - gap * 5) / 6;
  const kpiCards = [
    {
      label: 'TOTAL GAJI KOTOR',
      val: formatRp(data.gajiKotor),
      sub:
        data.totalBonusCair && data.totalBonusCair > 0
          ? `Bonus terpisah: ${formatRp(data.totalBonusCair)}`
          : undefined,
      border: [51, 65, 85],
      text: [15, 23, 42],
    },
    {
      label: 'SISA TERMIN BELUM CAIR',
      val: formatRp(data.sisaBelumCair),
      sub: data.sisaBelumCair > 0 ? 'Menunggu termin berikut' : 'Sudah cair penuh',
      border: [2, 132, 199],
      text: [3, 105, 161],
    },
    {
      label: 'TOTAL UANG TITIP',
      val: formatRp(data.totalUangTitip),
      sub:
        data.titipBaruDariGaji > 0
          ? `+${formatRp(data.titipBaruDariGaji)} dr gaji`
          : undefined,
      border: [217, 119, 6],
      text: [146, 64, 14],
    },
    {
      label: 'BON DIPOTONG',
      val: data.bonDipotong > 0 ? `-${formatRp(data.bonDipotong)}` : 'Rp 0',
      sub: `Piutang awal: ${formatRp(data.totalPiutangAwal)}`,
      border: [225, 29, 72],
      text: [190, 18, 60],
    },
    {
      label: 'TOTAL DITERIMA (CASH / TF)',
      val: formatRp(totalDiterima),
      sub: `Cash ${formatRp(data.uangDiterimaCash)} · TF ${formatRp(data.uangDiterimaTransfer)}`,
      border: [5, 150, 105],
      text: [6, 95, 70],
    },
    {
      label: 'SISA BON AKHIR',
      val: formatRp(data.totalBonAkhir),
      sub: data.totalBonAkhir <= 0 ? 'Tidak ada sisa bon' : 'Piutang berjalan',
      border: [190, 18, 60],
      text: [159, 18, 57],
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = marginX + i * (boxW + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(card.border[0], card.border[1], card.border[2]);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, kpiY, boxW, kpiH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 2.5, kpiY + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(card.text[0], card.text[1], card.text[2]);
    doc.text(card.val, x + 2.5, kpiY + 9.4);

    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      doc.setTextColor(71, 85, 105);
      doc.text(card.sub, x + 2.5, kpiY + 12.9, { maxWidth: boxW - 4 });
    }
  });

  // 4. Tabel Rincian Setiap Termin / Slip Pencairan
  const head: any[] = [
    [
      { content: 'Termin', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
      { content: 'No. Slip & Tanggal', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
      { content: 'Periode & Keterangan', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
      { content: 'Gaji Kotor\n(Dicairkan)', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Sisa Termin\nSaat Itu', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Piutang\nAwal', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Uang Titip', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      { content: 'Bon\nDipotong', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
      {
        content: 'UANG DITERIMA',
        colSpan: 2,
        styles: { halign: 'center', valign: 'middle', fillColor: [6, 95, 70] },
      },
      {
        content: 'Sisa Bon\nAkhir',
        rowSpan: 2,
        styles: { halign: 'right', valign: 'middle', fillColor: [136, 19, 55] },
      },
    ],
    [
      { content: 'Cash (Tunai)', styles: { halign: 'right', fillColor: [4, 120, 87] } },
      { content: 'Transfer (Bank)', styles: { halign: 'right', fillColor: [3, 105, 161] } },
    ],
  ];

  const body: any[] =
    data.terminList.length === 0
      ? [
          [
            {
              content:
                'Belum ada pencairan gaji (slip) pada periode ini. Hak upah / sisa termin masih tercatat menunggu pencairan.',
              colSpan: 11,
              styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139] },
            },
          ],
        ]
      : data.terminList.map((td) => {
          const titipLines = [formatRp(td.totalUangTitip)];
          if ((Number(td.pakaiTitipan) || 0) > 0) {
            titipLines.push(`(-${formatRp(Number(td.pakaiTitipan) || 0)} dipakai)`);
          }
          if (td.titipBaruDariGaji > 0) {
            titipLines.push(`(+${formatRp(td.titipBaruDariGaji)} dititip)`);
          }
          const ketLines = [td.periode || data.periodeLabel];
          if (td.keterangan) ketLines.push(td.keterangan);

          return [
            `Termin ${td.terminKe}/${td.totalTermin}`,
            `${td.slipNomor}\n${td.tanggal}${td.jam ? ` · ${td.jam}` : ''}`,
            ketLines.join('\n'),
            formatRp(td.gajiKotor),
            (Number(td.sisaBelumCairSaatItu) || 0) > 0
              ? formatRp(Number(td.sisaBelumCairSaatItu) || 0)
              : '-',
            formatRp(td.totalPiutang),
            titipLines.join('\n'),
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
          ];
        });

  const foot: any[] = [
    [
      {
        content: `TOTAL REKAP ${data.namaKaryawan.toUpperCase()} (${data.terminList.length} Pencairan)`,
        colSpan: 3,
        styles: { halign: 'left', fontStyle: 'bold' },
      },
      { content: formatRp(data.gajiKotor), styles: { halign: 'right', fontStyle: 'bold' } },
      {
        content: data.sisaBelumCair > 0 ? formatRp(data.sisaBelumCair) : 'Rp 0',
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      { content: formatRp(data.totalPiutangAwal), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(data.totalUangTitip), styles: { halign: 'right', fontStyle: 'bold' } },
      {
        content: data.bonDipotong > 0 ? `-${formatRp(data.bonDipotong)}` : 'Rp 0',
        styles: { halign: 'right', fontStyle: 'bold' },
      },
      { content: formatRp(data.uangDiterimaCash), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(data.uangDiterimaTransfer), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: formatRp(data.totalBonAkhir), styles: { halign: 'right', fontStyle: 'bold' } },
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
      fontSize: 7.3,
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
      fontSize: 7.0,
    },
    footStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 20, fontStyle: 'bold', textColor: [3, 105, 161] },
      1: { cellWidth: 34 },
      2: { cellWidth: 42 },
      3: { halign: 'right', cellWidth: 24 },
      4: { halign: 'right', cellWidth: 22, textColor: [3, 105, 161] },
      5: { halign: 'right', cellWidth: 23 },
      6: { halign: 'right', cellWidth: 24 },
      7: { halign: 'right', cellWidth: 22, textColor: [190, 18, 60] },
      8: { halign: 'right', cellWidth: 22, textColor: [4, 120, 87], fontStyle: 'bold' },
      9: { halign: 'right', cellWidth: 23, textColor: [3, 105, 161], fontStyle: 'bold' },
      10: { halign: 'right', cellWidth: 21, textColor: [159, 18, 57], fontStyle: 'bold' },
    },
  });

  // 5. Blok Tanda Tangan
  let signY = ((doc as any).lastAutoTable?.finalY || 120) + 11;
  if (signY > pageHeight - 30) {
    doc.addPage();
    signY = 20;
  }

  const signCols = [
    { title: 'Diterima Oleh,', role: data.namaKaryawan },
    { title: 'Dibuat / Dibayarkan Oleh,', role: 'Kasir / Admin Payroll' },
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
    doc.line(cx - 26, signY + 16, cx + 26, signY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(15, 23, 42);
    doc.text(sc.role, cx, signY + 20, { align: 'center' });
  });

  // 6. Footer Nomor Halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${namaPt} — ${docTitle} · ${data.namaKaryawan} (${data.periodeLabel})`,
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

  const filePrefix = isMultiOrTermin ? 'Rekap_Penggajian_Termin' : 'Rekap_Penggajian';
  const fileName = `${filePrefix}_${sanitizeSlug(data.namaKaryawan)}_${sanitizeSlug(data.periodeLabel)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}

/**
 * Unduh Rekap Penggajian Khusus 1 Karyawan ke Excel (.xlsx) 2 sheet lengkap dengan rincian termin.
 */
export function exportRekapPenggajianPerKaryawanToXlsx(
  data: RekapPenggajianKaryawanPayload
): string {
  const wb = XLSX.utils.book_new();
  const namaPt = (data.profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA').toUpperCase();
  const isMultiOrTermin = data.terminList.length > 1 || data.sisaBelumCair > 0;
  const totalDiterima = data.uangDiterimaCash + data.uangDiterimaTransfer;

  const sheet1Data: any[][] = [
    [namaPt],
    [isMultiOrTermin ? 'REKAP PENGGAJIAN TERMIN KARYAWAN' : 'REKAP PENGGAJIAN KARYAWAN'],
    [`Dicetak: ${new Date().toLocaleString('id-ID')}`],
    [],
    ['Nama Karyawan', data.namaKaryawan, '', 'Periode', data.periodeLabel],
    ['NIK', data.nik || '-', '', 'Status', data.statusLabel],
    ['Divisi', data.divisi || '-', '', 'Jumlah Pencairan', `${data.terminList.length} ${data.terminList.length > 1 ? 'Termin' : 'Slip'}`],
    ['Jabatan', data.jabatan || '-', '', 'Sisa Termin Belum Cair', Math.round(data.sisaBelumCair)],
    [],
    [
      'Termin',
      'No. Slip',
      'Tanggal',
      'Jam',
      'Periode',
      'Gaji Kotor (Rp)',
      'Sisa Termin Saat Itu (Rp)',
      'Piutang Awal (Rp)',
      'Uang Titip (Rp)',
      'Titip Baru dr Gaji (Rp)',
      'Bon Dipotong (Rp)',
      'Diterima Cash (Rp)',
      'Diterima Transfer (Rp)',
      'Bank / Rekening',
      'Sisa Bon Akhir (Rp)',
      'Keterangan',
    ],
  ];

  if (data.terminList.length === 0) {
    sheet1Data.push([
      '-',
      '-',
      '-',
      '-',
      data.periodeLabel,
      Math.round(data.gajiKotor),
      Math.round(data.sisaBelumCair),
      Math.round(data.totalPiutangAwal),
      Math.round(data.totalUangTitip),
      Math.round(data.titipBaruDariGaji),
      Math.round(data.bonDipotong),
      Math.round(data.uangDiterimaCash),
      Math.round(data.uangDiterimaTransfer),
      '-',
      Math.round(data.totalBonAkhir),
      'Belum ada slip pencairan pada periode ini',
    ]);
  } else {
    data.terminList.forEach((td) => {
      sheet1Data.push([
        `Termin ${td.terminKe}/${td.totalTermin}`,
        td.slipNomor,
        td.tanggal,
        td.jam || '-',
        td.periode || data.periodeLabel,
        Math.round(Number(td.gajiKotor) || 0),
        Math.round(Math.max(0, Number(td.sisaBelumCairSaatItu) || 0)),
        Math.round(Number(td.totalPiutang) || 0),
        Math.round(Number(td.totalUangTitip) || 0),
        Math.round(Number(td.titipBaruDariGaji) || 0),
        Math.round(Number(td.bonDipotong) || 0),
        Math.round(Number(td.uangDiterimaCash) || 0),
        Math.round(Number(td.uangDiterimaTransfer) || 0),
        td.bankLabel || '-',
        Math.round(Number(td.totalBonAkhir) || 0),
        td.keterangan || '',
      ]);
    });
  }

  sheet1Data.push([
    'TOTAL',
    `${data.terminList.length} Slip`,
    '',
    '',
    data.periodeLabel,
    Math.round(data.gajiKotor),
    Math.round(data.sisaBelumCair),
    Math.round(data.totalPiutangAwal),
    Math.round(data.totalUangTitip),
    Math.round(data.titipBaruDariGaji),
    Math.round(data.bonDipotong),
    Math.round(data.uangDiterimaCash),
    Math.round(data.uangDiterimaTransfer),
    `Cash+TF: Rp ${Math.round(totalDiterima).toLocaleString('id-ID')}`,
    Math.round(data.totalBonAkhir),
    '',
  ]);

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 15 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 15 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 15 } },
  ];
  ws1['!cols'] = [
    { wch: 14 },
    { wch: 20 },
    { wch: 13 },
    { wch: 9 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Rincian Penggajian');

  const ws2 = XLSX.utils.aoa_to_sheet([
    ['RINGKASAN PENGGAJIAN KARYAWAN'],
    ['Perusahaan', namaPt],
    ['Nama Karyawan', data.namaKaryawan],
    ['NIK', data.nik || '-'],
    ['Divisi', data.divisi || '-'],
    ['Periode', data.periodeLabel],
    ['Status', data.statusLabel],
    [],
    ['Komponen', 'Nominal (Rp)'],
    ['Total Gaji Kotor', Math.round(data.gajiKotor)],
    ['Sisa Termin Belum Cair', Math.round(data.sisaBelumCair)],
    ['Total Piutang Awal', Math.round(data.totalPiutangAwal)],
    ['Total Uang Titip', Math.round(data.totalUangTitip)],
    ['Titip Sisa Gaji Baru', Math.round(data.titipBaruDariGaji)],
    ['Total Bon Dipotong', Math.round(data.bonDipotong)],
    ['Total Diterima — Cash (Tunai)', Math.round(data.uangDiterimaCash)],
    ['Total Diterima — Transfer (Bank)', Math.round(data.uangDiterimaTransfer)],
    ['Total Uang Diterima (Cash + Transfer)', Math.round(totalDiterima)],
    ['Sisa Bon Akhir', Math.round(data.totalBonAkhir)],
    ...(data.totalBonusCair && data.totalBonusCair > 0
      ? [['Bonus Karyawan (Terpisah)', Math.round(data.totalBonusCair)]]
      : []),
  ]);
  ws2['!cols'] = [{ wch: 38 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Ringkasan');

  const filePrefix = isMultiOrTermin ? 'Rekap_Penggajian_Termin' : 'Rekap_Penggajian';
  const fileName = `${filePrefix}_${sanitizeSlug(data.namaKaryawan)}_${sanitizeSlug(data.periodeLabel)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Unduh Rekap Penggajian Khusus 1 Karyawan ke CSV lengkap dengan rincian termin.
 */
export function exportRekapPenggajianPerKaryawanToCsv(
  data: RekapPenggajianKaryawanPayload
): string {
  const isMultiOrTermin = data.terminList.length > 1 || data.sisaBelumCair > 0;
  const csvRows: (string | number)[][] = [
    [
      'Nama Karyawan',
      'NIK',
      'Divisi',
      'Termin',
      'No. Slip',
      'Tanggal',
      'Jam',
      'Periode',
      'Gaji Kotor (Rp)',
      'Sisa Termin Saat Itu (Rp)',
      'Piutang Awal (Rp)',
      'Uang Titip (Rp)',
      'Titip Baru dr Gaji (Rp)',
      'Bon Dipotong (Rp)',
      'Diterima Cash (Rp)',
      'Diterima Transfer (Rp)',
      'Bank / Rekening',
      'Sisa Bon Akhir (Rp)',
      'Keterangan',
    ],
  ];

  if (data.terminList.length === 0) {
    csvRows.push([
      data.namaKaryawan,
      data.nik || '-',
      data.divisi || '-',
      '-',
      '-',
      '-',
      '-',
      data.periodeLabel,
      Math.round(data.gajiKotor),
      Math.round(data.sisaBelumCair),
      Math.round(data.totalPiutangAwal),
      Math.round(data.totalUangTitip),
      Math.round(data.titipBaruDariGaji),
      Math.round(data.bonDipotong),
      Math.round(data.uangDiterimaCash),
      Math.round(data.uangDiterimaTransfer),
      '-',
      Math.round(data.totalBonAkhir),
      data.statusLabel,
    ]);
  } else {
    data.terminList.forEach((td) => {
      csvRows.push([
        data.namaKaryawan,
        data.nik || '-',
        data.divisi || '-',
        `Termin ${td.terminKe}/${td.totalTermin}`,
        td.slipNomor,
        td.tanggal,
        td.jam || '-',
        td.periode || data.periodeLabel,
        Math.round(Number(td.gajiKotor) || 0),
        Math.round(Math.max(0, Number(td.sisaBelumCairSaatItu) || 0)),
        Math.round(Number(td.totalPiutang) || 0),
        Math.round(Number(td.totalUangTitip) || 0),
        Math.round(Number(td.titipBaruDariGaji) || 0),
        Math.round(Number(td.bonDipotong) || 0),
        Math.round(Number(td.uangDiterimaCash) || 0),
        Math.round(Number(td.uangDiterimaTransfer) || 0),
        td.bankLabel || '-',
        Math.round(Number(td.totalBonAkhir) || 0),
        td.keterangan || '',
      ]);
    });
  }

  csvRows.push([
    'TOTAL',
    data.nik || '-',
    data.divisi || '-',
    `${data.terminList.length} Pencairan`,
    '',
    '',
    '',
    data.periodeLabel,
    Math.round(data.gajiKotor),
    Math.round(data.sisaBelumCair),
    Math.round(data.totalPiutangAwal),
    Math.round(data.totalUangTitip),
    Math.round(data.titipBaruDariGaji),
    Math.round(data.bonDipotong),
    Math.round(data.uangDiterimaCash),
    Math.round(data.uangDiterimaTransfer),
    '',
    Math.round(data.totalBonAkhir),
    data.statusLabel,
  ]);

  const filePrefix = isMultiOrTermin ? 'Rekap_Penggajian_Termin' : 'Rekap_Penggajian';
  const fileName = `${filePrefix}_${sanitizeSlug(data.namaKaryawan)}_${sanitizeSlug(data.periodeLabel)}.csv`;
  return triggerCsvDownload(csvRows, fileName);
}
