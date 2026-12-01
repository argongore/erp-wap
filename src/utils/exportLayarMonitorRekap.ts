import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type {
  BillboardRekapEksekutifData,
  RekapBarangDivisiGroup,
} from '../server/services/billboardRekapService';

function formatRp(val: number, dashOnZero = false): string {
  const n = Math.round(Number(val) || 0);
  if (n === 0 && dashOnZero) return '-';
  if (n < 0) return `(Rp ${Math.abs(n).toLocaleString('id-ID')})`;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

function formatAngka(val: number, dashOnZero = false): string {
  const n = Math.round(Number(val) || 0);
  if (n === 0 && dashOnZero) return '-';
  if (n < 0) return `(${Math.abs(n).toLocaleString('id-ID')})`;
  return n.toLocaleString('id-ID');
}

function formatQty(val: number): string {
  const n = Number(val) || 0;
  if (n === 0) return '0';
  return Number.isInteger(n)
    ? n.toLocaleString('id-ID')
    : n.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

function sanitizeFileSlug(text: string): string {
  return String(text || 'Periode')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getLastY(doc: jsPDF, fallback = 30): number {
  const last = (doc as any).lastAutoTable?.finalY;
  return typeof last === 'number' && Number.isFinite(last) ? last : fallback;
}

/**
 * Mengekspor seluruh Rekap Keuangan & Operasional pada menu Layar Monitor
 * ke dokumen PDF (A4) sesuai periode filter bulan yang sedang dipilih.
 */
export function exportLayarMonitorToPdf(data: BillboardRekapEksekutifData): {
  fileName: string;
  totalPages: number;
} {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const contentWidth = pageWidth - marginX * 2;
  const periodeLabel = data.periodeLabel || `Bulan ${data.selectedBulan}/${data.selectedTahun}`;

  const drawSectionHeader = (
    num: string,
    title: string,
    subtitle?: string,
    startNewPage = false
  ): number => {
    let y = startNewPage ? 14 : getLastY(doc, 22) + 7;
    if (startNewPage || y > pageHeight - 40) {
      doc.addPage();
      y = 14;
    }

    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, 8.5, 'F');
    doc.setFillColor(16, 185, 129);
    doc.rect(marginX, y, 2.8, 8.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(`${num}. ${title.toUpperCase()}`, marginX + 5.2, y + 5.6);

    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(71, 85, 105);
      doc.text(subtitle, marginX, y + 12.2);
      return y + 14.5;
    }

    return y + 10.5;
  };

  // =========================================================================
  // KOP HEADER EKSEKUTIF
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 10, contentWidth, 23, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(marginX, 10, 3.5, 23, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('PT. WIJAYA AGRO PERKASA', marginX + 7, 17.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(203, 213, 225);
  doc.text('REKAP KEUANGAN & OPERASIONAL TERINTEGRASI — LAYAR MONITOR', marginX + 7, 23);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(110, 231, 183);
  doc.text(`PERIODE FILTER: ${periodeLabel.toUpperCase()}`, marginX + 7, 29.4);

  // Meta Info Box
  const statusSumber = data.arsipTutupBukuInfo?.menggunakanSnapshotTutupBuku
    ? `Arsip Resmi Tutup Buku (${data.arsipTutupBukuInfo.tanggalTutupBuku || '-'})`
    : 'Data Live Terintegrasi (Filter Bulan Aktif)';

  const metaRows: any[][] = [
    [
      { content: 'Periode Rekap', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 30 } },
      { content: periodeLabel, styles: { fontStyle: 'bold', textColor: [6, 95, 70] } },
      { content: 'Tanggal Laporan', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 32 } },
      { content: `${data.tanggalBanner} · Update ${data.tanggalWIB} ${(data.jamWIB || '').slice(0, 5)} WIB` },
    ],
    [
      { content: 'Sumber Data', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      { content: statusSumber },
      { content: 'Ringkasan Utama', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
      {
        content: `Laba/Rugi: ${formatRp(data.divisiTotal.labaRugi)} · Posisi Kas: ${formatRp(data.kasSummary.total)}`,
        styles: { fontStyle: 'bold' },
      },
    ],
  ];

  if (data.modalPembukaDariBulanLalu) {
    const mp = data.modalPembukaDariBulanLalu;
    metaRows.push([
      { content: 'Modal Pembuka', styles: { fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
      {
        content: `Dari Tutup Buku ${mp.dariPeriodeLabel} (${mp.tanggalPembuka}) — Kas: ${formatRp(mp.totalKasPerusahaan)} | Modal HB: ${formatRp(mp.totalModalHasilBumi)} | Stok Barang: ${formatRp(mp.totalModalStokBarang)} | Total Modal Kerja: ${formatRp(mp.totalModalKerjaPembuka)}`,
        colSpan: 3,
        styles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontStyle: 'bold' },
      },
    ]);
  }

  autoTable(doc, {
    startY: 35.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 1.9,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    body: metaRows,
  });

  // =========================================================================
  // 1. MATRIKS PERFORMA SELURUH DIVISI (IN / OUT / BARANG / LABA RUGI)
  // =========================================================================
  let y = drawSectionHeader(
    '1',
    `REKAP PERFORMA SELURUH DIVISI — ${periodeLabel}`,
    'Konsolidasi uang masuk (IN), uang keluar (OUT), nilai persediaan barang, dan laba/rugi per divisi.'
  );

  const divCols = data.divisiMatrix || [];
  const matrixHead = ['POS', ...divCols.map((c) => c.kodeSingkat), 'TOTAL'];
  const matrixBody: any[][] = [
    [
      { content: 'IN', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
      ...divCols.map((c) => ({ content: formatAngka(c.inNominal), styles: { halign: 'right' } })),
      { content: formatRp(data.divisiTotal.inNominal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
    ],
    [
      { content: 'OUT', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
      ...divCols.map((c) => ({ content: formatAngka(c.outNominal), styles: { halign: 'right' } })),
      { content: formatRp(data.divisiTotal.outNominal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
    ],
    [
      { content: 'BARANG', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
      ...divCols.map((c) => ({ content: c.barangNominal > 0 ? formatAngka(c.barangNominal) : '-', styles: { halign: 'right' } })),
      { content: formatRp(data.divisiTotal.barangNominal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
    ],
    [
      { content: 'LABA RUGI', styles: { fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] } },
      ...divCols.map((c) => ({
        content: formatAngka(c.labaRugi),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: c.labaRugi < 0 ? [255, 241, 242] : c.labaRugi > 0 ? [236, 253, 245] : [248, 250, 252],
          textColor: c.labaRugi < 0 ? [190, 18, 60] : c.labaRugi > 0 ? [6, 95, 70] : [71, 85, 105],
        },
      })),
      {
        content: formatRp(data.divisiTotal.labaRugi),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: data.divisiTotal.labaRugi < 0 ? [254, 205, 211] : [209, 250, 229],
          textColor: data.divisiTotal.labaRugi < 0 ? [159, 18, 57] : [6, 78, 59],
        },
      },
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.2,
      fontStyle: 'bold',
      halign: 'center',
    },
    styles: {
      fontSize: 7.1,
      cellPadding: 1.8,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { cellWidth: 20, halign: 'left' },
      [divCols.length + 1]: { cellWidth: 28, halign: 'right' },
    },
    head: [matrixHead],
    body: matrixBody,
  });

  // =========================================================================
  // 2. RINGKASAN POSISI KAS & TOTAL KELUAR OPERASIONAL
  // =========================================================================
  y = drawSectionHeader(
    '2',
    `RINGKASAN POSISI KAS & KELUAR OPERASIONAL — ${periodeLabel}`,
    'Posisi kas perusahaan, nota suplayer, stok barang, saldo rekening, serta akumulasi keluar operasional.'
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
    styles: {
      fontSize: 7.6,
      cellPadding: 2,
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    head: [['Komponen Posisi Kas & Operasional', 'Keterangan', 'Nominal (Rp)']],
    body: [
      [
        'Nota Suplayer',
        'Posisi bersih piutang & titipan mitra/suplayer',
        {
          content: formatRp(data.kasSummary.notaSuplayer),
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            textColor: data.kasSummary.notaSuplayer < 0 ? [190, 18, 60] : [15, 23, 42],
          },
        },
      ],
      [
        `Laba / Rugi (${periodeLabel})`,
        'Konsolidasi seluruh divisi pada periode filter',
        {
          content: formatRp(data.kasSummary.labaRugi),
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            textColor: data.kasSummary.labaRugi < 0 ? [190, 18, 60] : [6, 95, 70],
          },
        },
      ],
      [
        'Nilai Stok Barang',
        'Total modal persediaan barang & hasil bumi seluruh divisi',
        { content: formatRp(data.kasSummary.barang), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        'Total Saldo Rekening',
        `Total saldo ${data.rekeningList.length} rekening kas & bank fisik perusahaan`,
        {
          content: formatRp(data.kasSummary.rekening),
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            textColor: data.kasSummary.rekening < 0 ? [190, 18, 60] : [15, 23, 42],
          },
        },
      ],
      [
        { content: 'TOTAL POSISI KAS', styles: { fontStyle: 'bold', fillColor: [15, 23, 42], textColor: 255 } },
        { content: 'Nota Suplayer + Nilai Stok Barang + Total Saldo Rekening', styles: { fillColor: [15, 23, 42], textColor: [203, 213, 225] } },
        { content: formatRp(data.kasSummary.total), styles: { halign: 'right', fontStyle: 'bold', fillColor: [15, 23, 42], textColor: 255 } },
      ],
      [
        { content: 'TOTAL KELUAR OPERASIONAL', styles: { fontStyle: 'bold', fillColor: [254, 243, 199], textColor: [146, 64, 14] } },
        {
          content: `Gaji ${formatRp(data.totalGaji)} + Pengeluaran ${formatRp(data.totalPengeluaran)}`,
          styles: { fillColor: [254, 243, 199], textColor: [146, 64, 14] },
        },
        {
          content: formatRp(data.totalKeluarGabungan),
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 243, 199], textColor: [146, 64, 14] },
        },
      ],
    ],
  });

  // =========================================================================
  // 3. SALDO REKENING KAS & BANK
  // =========================================================================
  y = drawSectionHeader(
    '3',
    'SALDO REKENING KAS & BANK PERUSAHAAN',
    `Daftar saldo ${data.rekeningList.length} rekening fisik perusahaan yang tercatat pada layar monitor.`
  );

  const rekBody: any[][] = data.rekeningList.map((rek, idx) => [
    { content: String(idx + 1), styles: { halign: 'center' } },
    rek.nama,
    { content: rek.kode, styles: { fontStyle: 'bold', textColor: [71, 85, 105] } },
    {
      content: formatRp(rek.saldo),
      styles: {
        halign: 'right',
        fontStyle: 'bold',
        textColor: rek.saldo < 0 ? [190, 18, 60] : [15, 23, 42],
      },
    },
  ]);

  rekBody.push([
    {
      content: `TOTAL SALDO REKENING (${data.rekeningList.length} REKENING)`,
      colSpan: 3,
      styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
    },
    {
      content: formatRp(data.totalRekening),
      styles: {
        halign: 'right',
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: data.totalRekening < 0 ? [190, 18, 60] : [15, 23, 42],
      },
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [6, 95, 70], textColor: 255, fontSize: 7.6, fontStyle: 'bold' },
    styles: { fontSize: 7.5, cellPadding: 1.9, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      2: { cellWidth: 28 },
      3: { cellWidth: 42 },
    },
    head: [['No', 'Nama Rekening', 'Kode', 'Saldo Saat Ini']],
    body: rekBody,
  });

  // =========================================================================
  // 4. GAJI BERJALAN KARYAWAN
  // =========================================================================
  y = drawSectionHeader(
    '4',
    `GAJI BERJALAN KARYAWAN — ${periodeLabel}`,
    `Rekap gaji harian berjalan & gaji bulanan untuk ${data.gajiList.length} karyawan aktif.`
  );

  const gajiBody: any[][] =
    data.gajiList.length === 0
      ? [[{ content: 'Belum ada data karyawan aktif', colSpan: 5, styles: { halign: 'center', fontStyle: 'italic' } }]]
      : data.gajiList.map((row, idx) => [
          { content: String(idx + 1), styles: { halign: 'center' } },
          { content: row.nama, styles: { fontStyle: 'bold' } },
          row.jabatan || '-',
          { content: formatRp(row.gajiHarian, true), styles: { halign: 'right' } },
          { content: row.gajiBulanan > 0 ? formatRp(row.gajiBulanan) : '-', styles: { halign: 'right' } },
        ]);

  gajiBody.push([
    { content: 'SUB TOTAL', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
    { content: formatRp(data.subTotGajiHarian), styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } },
    {
      content: data.subTotGajiBulanan > 0 ? formatRp(data.subTotGajiBulanan) : '-',
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] },
    },
  ]);

  gajiBody.push([
    {
      content: `TOTAL GAJI (${data.gajiList.length} KARYAWAN)`,
      colSpan: 3,
      styles: { fontStyle: 'bold', fillColor: [224, 242, 254], textColor: [3, 105, 161] },
    },
    {
      content: formatRp(data.totalGaji),
      colSpan: 2,
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [224, 242, 254], textColor: [3, 105, 161] },
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [3, 105, 161], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.3, cellPadding: 1.7, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      3: { cellWidth: 34 },
      4: { cellWidth: 32 },
    },
    head: [['No', 'Nama Karyawan', 'Jabatan / Divisi', 'Gaji Berjalan', 'Bulanan']],
    body: gajiBody,
  });

  // =========================================================================
  // 5. RINCIAN PENGELUARAN
  // =========================================================================
  y = drawSectionHeader(
    '5',
    `RINCIAN PENGELUARAN — ${periodeLabel}`,
    `Inventaris: ${formatRp(data.totalPengeluaranInventaris)} · Operasional Biasa: ${formatRp(data.totalPengeluaranBiasa)} · Total: ${formatRp(data.totalPengeluaran)}`
  );

  const pengBody: any[][] = data.pengeluaranList.map((item) => {
    const isInv = item.kelompok === 'INVENTARIS';
    const rowFill: [number, number, number] = isInv ? [236, 253, 245] : [255, 251, 235];
    return [
      { content: String(item.no), styles: { halign: 'center', fillColor: rowFill } },
      { content: item.nama, styles: { fontStyle: 'bold', fillColor: rowFill } },
      {
        content: isInv ? 'Inventaris' : 'Operasional',
        styles: {
          fillColor: rowFill,
          textColor: isInv ? [6, 95, 70] : [180, 83, 9],
          fontStyle: 'bold',
        },
      },
      {
        content: item.jumlahTrx > 0 ? `${item.jumlahTrx}x` : '-',
        styles: { halign: 'right', fillColor: rowFill },
      },
      {
        content: formatAngka(item.nominal, true),
        styles: {
          halign: 'right',
          fontStyle: item.nominal > 0 ? 'bold' : 'normal',
          fillColor: rowFill,
        },
      },
    ];
  });

  pengBody.push([
    {
      content: `TOTAL PENGELUARAN (${data.pengeluaranList.length} POS) — Inventaris ${formatRp(data.totalPengeluaranInventaris)} · Operasional ${formatRp(data.totalPengeluaranBiasa)}`,
      colSpan: 4,
      styles: { fontStyle: 'bold', fillColor: [241, 245, 249] },
    },
    {
      content: formatRp(data.totalPengeluaran),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] },
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.2, cellPadding: 1.65, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      2: { cellWidth: 24 },
      3: { cellWidth: 15 },
      4: { cellWidth: 34 },
    },
    head: [['No', 'Item Pengeluaran', 'Kelompok', 'Trx', 'Jumlah (Rp)']],
    body: pengBody,
  });

  // =========================================================================
  // 6. NILAI PERSEDIAAN BARANG PER DIVISI
  // =========================================================================
  y = drawSectionHeader(
    '6',
    'NILAI PERSEDIAAN BARANG PER DIVISI',
    `Total Nilai Persediaan Barang Seluruh Divisi: ${formatRp(data.barangPerDivisi.totalBarang)}`
  );

  const barangGroups: { group: RekapBarangDivisiGroup; subtitle: string }[] = [
    { group: data.barangPerDivisi.gwa, subtitle: 'Stok Komoditas Hasil Bumi (Modal Moving Average)' },
    { group: data.barangPerDivisi.wt, subtitle: 'Stok BBM & Operasional Armada' },
    { group: data.barangPerDivisi.cvWa, subtitle: 'Stok Pupuk & Saprotan' },
    { group: data.barangPerDivisi.okussa, subtitle: 'Stok Kopi Rosting, Bubuk & Kemasan' },
    { group: data.barangPerDivisi.wk, subtitle: 'Stok Material Bangunan & Kayu' },
  ];

  const persediaanRows: any[][] = [];
  for (const { group, subtitle } of barangGroups) {
    persediaanRows.push([
      {
        content: `${group.judul} — ${subtitle}`,
        colSpan: 4,
        styles: { fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
      },
      {
        content: formatRp(group.totalNilai),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
      },
    ]);

    if (group.items.length === 0) {
      persediaanRows.push([
        {
          content: 'Belum ada item stok tercatat',
          colSpan: 5,
          styles: { halign: 'center', fontStyle: 'italic', textColor: [148, 163, 184] },
        },
      ]);
    } else {
      group.items.forEach((it, idx) => {
        persediaanRows.push([
          { content: String(idx + 1), styles: { halign: 'center' } },
          it.nama,
          { content: `${formatQty(it.qty)} ${it.satuan}`, styles: { halign: 'right' } },
          { content: formatRp(it.hargaUnit), styles: { halign: 'right' } },
          { content: formatRp(it.nilai), styles: { halign: 'right', fontStyle: it.nilai > 0 ? 'bold' : 'normal' } },
        ]);
      });
    }
  }

  persediaanRows.push([
    {
      content: 'GRAND TOTAL NILAI PERSEDIAAN BARANG SELURUH DIVISI',
      colSpan: 4,
      styles: { fontStyle: 'bold', fillColor: [6, 95, 70], textColor: 255 },
    },
    {
      content: formatRp(data.barangPerDivisi.totalBarang),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [6, 95, 70], textColor: 255 },
    },
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    styles: { fontSize: 7.1, cellPadding: 1.65, lineColor: [203, 213, 225], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 10 },
      2: { cellWidth: 28 },
      3: { cellWidth: 28 },
      4: { cellWidth: 34 },
    },
    head: [['No', 'Item / Komoditas', 'Stok', 'Harga Modal', 'Nilai Modal']],
    body: persediaanRows,
  });

  // =========================================================================
  // BLOK PENGESAHAN
  // =========================================================================
  let signY = getLastY(doc, 220) + 10;
  if (signY > pageHeight - 36) {
    doc.addPage();
    signY = 20;
  }

  const colW = contentWidth / 3;
  const signRoles = ['Disiapkan Oleh (Keuangan)', 'Diperiksa Oleh (Audit)', 'Mengetahui (Pimpinan)'];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  signRoles.forEach((role, i) => {
    const cx = marginX + colW * i + colW / 2;
    doc.text(role, cx, signY, { align: 'center' });
    doc.setDrawColor(148, 163, 184);
    doc.line(cx - 22, signY + 18, cx + 22, signY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('( ........................................ )', cx, signY + 22.5, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
  });

  // =========================================================================
  // FOOTER HALAMAN DI SETIAP LEMBAR
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `PT. Wijaya Agro Perkasa · Rekap Keuangan Layar Monitor (${periodeLabel}) · Update ${data.tanggalWIB} ${(data.jamWIB || '').slice(0, 5)} WIB`,
      marginX,
      pageHeight - 6
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageWidth - marginX, pageHeight - 6, { align: 'right' });
  }

  const fileName = `Rekap_Keuangan_Layar_Monitor_${sanitizeFileSlug(periodeLabel)}.pdf`;
  doc.save(fileName);
  return { fileName, totalPages };
}

/**
 * Mengekspor seluruh Rekap Keuangan & Operasional pada menu Layar Monitor
 * ke file Excel (.xlsx) berisi 5 worksheet terstruktur sesuai filter bulan aktif.
 */
export function exportLayarMonitorToExcel(data: BillboardRekapEksekutifData): {
  fileName: string;
  sheetCount: number;
} {
  const wb = XLSX.utils.book_new();
  const periodeLabel = data.periodeLabel || `Bulan ${data.selectedBulan}/${data.selectedTahun}`;

  // 1. Sheet Performa Divisi (Format Matriks persis seperti Layar Monitor)
  const divCols = data.divisiMatrix || [];
  const divMatrixAoA: (string | number)[][] = [
    ['PT. WIJAYA AGRO PERKASA — REKAP KEUANGAN LAYAR MONITOR'],
    ['Periode Filter', periodeLabel],
    ['Tanggal Laporan', `${data.tanggalBanner} (Update ${data.tanggalWIB} ${(data.jamWIB || '').slice(0, 5)} WIB)`],
    [
      'Sumber Data',
      data.arsipTutupBukuInfo?.menggunakanSnapshotTutupBuku
        ? `Arsip Resmi Tutup Buku (${data.arsipTutupBukuInfo.tanggalTutupBuku || '-'})`
        : 'Data Live Terintegrasi',
    ],
    [],
    ['POS', ...divCols.map((c) => `${c.kodeSingkat} (${c.nama})`), 'TOTAL'],
    ['IN', ...divCols.map((c) => Math.round(c.inNominal || 0)), Math.round(data.divisiTotal.inNominal || 0)],
    ['OUT', ...divCols.map((c) => Math.round(c.outNominal || 0)), Math.round(data.divisiTotal.outNominal || 0)],
    ['BARANG', ...divCols.map((c) => Math.round(c.barangNominal || 0)), Math.round(data.divisiTotal.barangNominal || 0)],
    ['LABA RUGI', ...divCols.map((c) => Math.round(c.labaRugi || 0)), Math.round(data.divisiTotal.labaRugi || 0)],
  ];
  const wsDivisi = XLSX.utils.aoa_to_sheet(divMatrixAoA);
  wsDivisi['!cols'] = [{ wch: 18 }, ...divCols.map(() => ({ wch: 20 })), { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsDivisi, '1_Performa_Divisi');

  // 2. Sheet Posisi Kas & Saldo Rekening
  const kasAoA: (string | number)[][] = [
    [`RINGKASAN POSISI KAS & SALDO REKENING — ${periodeLabel.toUpperCase()}`],
    [],
    ['Komponen Ringkasan Kas', 'Nominal (Rp)'],
    ['Nota Suplayer', Math.round(data.kasSummary.notaSuplayer || 0)],
    [`Laba / Rugi (${periodeLabel})`, Math.round(data.kasSummary.labaRugi || 0)],
    ['Nilai Stok Barang', Math.round(data.kasSummary.barang || 0)],
    ['Total Saldo Rekening', Math.round(data.kasSummary.rekening || 0)],
    ['TOTAL POSISI KAS', Math.round(data.kasSummary.total || 0)],
    [],
    ['Komponen Keluar Operasional', 'Nominal (Rp)'],
    ['Total Gaji Karyawan', Math.round(data.totalGaji || 0)],
    ['Total Pengeluaran (Inventaris + Operasional)', Math.round(data.totalPengeluaran || 0)],
    ['TOTAL KELUAR OPERASIONAL', Math.round(data.totalKeluarGabungan || 0)],
    [],
    ['No', 'Nama Rekening', 'Kode', 'Saldo Saat Ini (Rp)'],
    ...data.rekeningList.map((r, i) => [i + 1, r.nama, r.kode, Math.round(r.saldo || 0)]),
    ['', `TOTAL SALDO REKENING (${data.rekeningList.length} Rekening)`, '', Math.round(data.totalRekening || 0)],
  ];
  if (data.modalPembukaDariBulanLalu) {
    const mp = data.modalPembukaDariBulanLalu;
    kasAoA.push(
      [],
      [`MODAL PEMBUKA (${mp.tanggalPembuka}) DARI TUTUP BUKU ${mp.dariPeriodeLabel.toUpperCase()}`, 'Nominal (Rp)'],
      ['Kas Perusahaan Pembuka', Math.round(mp.totalKasPerusahaan || 0)],
      ['Modal Hasil Bumi Pembuka', Math.round(mp.totalModalHasilBumi || 0)],
      ['Modal Stok Barang Pembuka', Math.round(mp.totalModalStokBarang || 0)],
      ['Total Modal Kerja Pembuka', Math.round(mp.totalModalKerjaPembuka || 0)]
    );
  }
  const wsKas = XLSX.utils.aoa_to_sheet(kasAoA);
  wsKas['!cols'] = [{ wch: 44 }, { wch: 30 }, { wch: 16 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsKas, '2_Posisi_Kas_Rekening');

  // 3. Sheet Gaji Berjalan Karyawan
  const gajiAoA: (string | number)[][] = [
    [`GAJI BERJALAN KARYAWAN — ${periodeLabel.toUpperCase()}`],
    [],
    ['No', 'Nama Karyawan', 'Jabatan', 'Gaji Berjalan (Rp)', 'Bulanan (Rp)', 'Total (Rp)'],
    ...data.gajiList.map((g, idx) => [
      idx + 1,
      g.nama,
      g.jabatan || '-',
      Math.round(g.gajiHarian || 0),
      Math.round(g.gajiBulanan || 0),
      Math.round(g.total || (g.gajiHarian || 0) + (g.gajiBulanan || 0)),
    ]),
    ['', 'SUB TOTAL', '', Math.round(data.subTotGajiHarian || 0), Math.round(data.subTotGajiBulanan || 0), Math.round(data.totalGaji || 0)],
    ['', `TOTAL GAJI (${data.gajiList.length} Karyawan)`, '', '', '', Math.round(data.totalGaji || 0)],
  ];
  const wsGaji = XLSX.utils.aoa_to_sheet(gajiAoA);
  wsGaji['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 24 }, { wch: 20 }, { wch: 18 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsGaji, '3_Gaji_Karyawan');

  // 4. Sheet Rincian Pengeluaran
  const pengAoA: (string | number)[][] = [
    [`RINCIAN PENGELUARAN — ${periodeLabel.toUpperCase()}`],
    ['Total Inventaris (Rp)', Math.round(data.totalPengeluaranInventaris || 0)],
    ['Total Operasional Biasa (Rp)', Math.round(data.totalPengeluaranBiasa || 0)],
    ['Total Pengeluaran (Rp)', Math.round(data.totalPengeluaran || 0)],
    [],
    ['No', 'Kode', 'Item Pengeluaran', 'Kelompok', 'Jumlah Trx', 'Nominal (Rp)'],
    ...data.pengeluaranList.map((p) => [
      p.no,
      p.kode,
      p.nama,
      p.kelompok === 'INVENTARIS' ? 'Inventaris' : 'Operasional',
      p.jumlahTrx || 0,
      Math.round(p.nominal || 0),
    ]),
    ['', '', `TOTAL PENGELUARAN (${data.pengeluaranList.length} Pos)`, '', '', Math.round(data.totalPengeluaran || 0)],
  ];
  const wsPeng = XLSX.utils.aoa_to_sheet(pengAoA);
  wsPeng['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 36 }, { wch: 15 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsPeng, '4_Rincian_Pengeluaran');

  // 5. Sheet Nilai Persediaan Barang Per Divisi
  const barangGroups: RekapBarangDivisiGroup[] = [
    data.barangPerDivisi.gwa,
    data.barangPerDivisi.wt,
    data.barangPerDivisi.cvWa,
    data.barangPerDivisi.okussa,
    data.barangPerDivisi.wk,
  ];
  const barangAoA: (string | number)[][] = [
    [`NILAI PERSEDIAAN BARANG PER DIVISI — ${periodeLabel.toUpperCase()}`],
    [],
    ['Divisi / Kelompok', 'Kode', 'Item / Komoditas', 'Stok', 'Satuan', 'Harga Modal (Rp)', 'Nilai Modal (Rp)'],
  ];
  for (const grp of barangGroups) {
    for (const it of grp.items) {
      barangAoA.push([
        grp.judul,
        it.kode,
        it.nama,
        Number(it.qty || 0),
        it.satuan,
        Math.round(it.hargaUnit || 0),
        Math.round(it.nilai || 0),
      ]);
    }
    barangAoA.push([
      `SUBTOTAL — ${grp.judul}`,
      '',
      '',
      Number(grp.totalQty || 0),
      '',
      '',
      Math.round(grp.totalNilai || 0),
    ]);
  }
  barangAoA.push(['GRAND TOTAL NILAI BARANG SELURUH DIVISI', '', '', '', '', '', Math.round(data.barangPerDivisi.totalBarang || 0)]);

  const wsBarang = XLSX.utils.aoa_to_sheet(barangAoA);
  wsBarang['!cols'] = [
    { wch: 28 },
    { wch: 16 },
    { wch: 34 },
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBarang, '5_Persediaan_Barang');

  const fileName = `Rekap_Keuangan_Layar_Monitor_${sanitizeFileSlug(periodeLabel)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { fileName, sheetCount: wb.SheetNames.length };
}
