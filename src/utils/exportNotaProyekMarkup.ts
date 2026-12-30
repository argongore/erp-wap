import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  ProfilPerusahaan,
  RekeningKoranMarkupEntry,
} from '../server/types.ts';

function fmtRp(val: number): string {
  const n = Math.round(Number(val) || 0);
  const abs = Math.abs(n).toLocaleString('id-ID');
  return n < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
}

function fmtQty(val: number): string {
  return (Number(val) || 0).toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function escapeHtml(raw?: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeFilePart(raw?: string): string {
  return String(raw || 'NOTA')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 36);
}

interface ExportNotaMeta {
  namaMitra: string;
  kodeMitra?: string;
  profilPerusahaan?: ProfilPerusahaan | null;
  buyerOverride?: string;
  judulProyekOverride?: string;
  catatanOverride?: string;
}

interface BuyerLineItem {
  tanggal: string;
  noNota: string;
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
}

function flattenEntriesToBuyerLines(entries: RekeningKoranMarkupEntry[]): BuyerLineItem[] {
  const rows: BuyerLineItem[] = [];
  for (const e of entries) {
    const noNota = e.noNota || e.idTransaksi;
    if (Array.isArray(e.items) && e.items.length > 0) {
      for (const it of e.items) {
        rows.push({
          tanggal: e.tanggal,
          noNota,
          nama: it.nama,
          qty: Number(it.qty) || 0,
          satuan: it.satuan || 'PCS',
          harga: Math.round(Number(it.hargaMarkup) || 0),
          subtotal: Math.round(Number(it.subtotalMarkup) || 0),
        });
      }
    } else {
      rows.push({
        tanggal: e.tanggal,
        noNota,
        nama: e.uraian || '-',
        qty: 1,
        satuan: 'PAKET',
        harga: Math.round(Number(e.nominalMarkup) || 0),
        subtotal: Math.round(Number(e.nominalMarkup) || 0),
      });
    }
  }
  return rows;
}

/**
 * Unduh PDF Nota Tagihan untuk BUYER PROYEK.
 * PENTING: Hanya menampilkan HARGA MARKUP (tidak pernah menampilkan harga asli / selisih).
 */
export function downloadNotaMarkupBuyerPdf(
  entries: RekeningKoranMarkupEntry[],
  meta: ExportNotaMeta
): void {
  if (!entries.length) return;
  const profil = meta.profilPerusahaan;
  const namaPt = profil?.namaPerusahaan || 'PT WIJAYA AGRO PERKASA';
  const alamatPt =
    profil?.alamat ||
    'Jl Kalangan Desa Simpang Luas, Kec. Sungai Are, Kab. OKU Selatan';
  const telpPt = profil?.telepon || '082144999305';

  const buyerName =
    (meta.buyerOverride || '').trim() ||
    entries.find((e) => (e.buyerProyek || '').trim())?.buyerProyek ||
    meta.namaMitra;
  const proyekTitle =
    (meta.judulProyekOverride || '').trim() ||
    entries.find((e) => (e.namaProyek || '').trim())?.namaProyek ||
    meta.namaMitra;

  const lines = flattenEntriesToBuyerLines(entries);
  const totalMarkup = entries.reduce((s, e) => s + Math.round(Number(e.nominalMarkup) || 0), 0);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const marginX = 14;
  const contentW = 182;

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 12, contentW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(namaPt.toUpperCase(), marginX + 5, 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(alamatPt, marginX + 5, 25.5, { maxWidth: 110 });
  doc.text(`Telp: ${telpPt}`, marginX + 5, 31.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('NOTA TAGIHAN PROYEK', marginX + contentW - 5, 20, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const tanggalCetak =
    entries.length === 1
      ? entries[0].tanggal
      : `${entries[entries.length - 1].tanggal} s/d ${entries[0].tanggal}`;
  doc.text(`Tanggal: ${tanggalCetak}`, marginX + contentW - 5, 25.5, { align: 'right' });
  doc.text(`${entries.length} Nota`, marginX + contentW - 5, 31.5, { align: 'right' });

  // Recipient block
  const infoY = 40;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(marginX, infoY, contentW, 18, 'FD');

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.text('KEPADA / BUYER PROYEK', marginX + 4, infoY + 5.5);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(String(buyerName).toUpperCase(), marginX + 4, infoY + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Proyek: ${proyekTitle}`, marginX + 4, infoY + 15.5);

  const refLabel =
    entries.length === 1
      ? `No. Nota: ${entries[0].noNota || entries[0].idTransaksi}`
      : `Gabungan ${entries.length} Nota Proyek`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(refLabel, marginX + contentW - 4, infoY + 11, { align: 'right' });

  const bodyRows: any[] = lines.map((it, idx) => [
    String(idx + 1),
    it.tanggal,
    it.noNota,
    it.nama,
    `${fmtQty(it.qty)} ${it.satuan}`,
    fmtRp(it.harga),
    fmtRp(it.subtotal),
  ]);

  bodyRows.push([
    {
      content: 'TOTAL TAGIHAN',
      colSpan: 6,
      styles: {
        halign: 'right',
        fontStyle: 'bold',
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 9.5,
      },
    },
    {
      content: fmtRp(totalMarkup),
      styles: {
        halign: 'right',
        fontStyle: 'bold',
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 9.5,
      },
    },
  ]);

  autoTable(doc, {
    startY: infoY + 22,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    head: [['NO', 'TANGGAL', 'NO. NOTA', 'URAIAN / BARANG', 'QTY', 'HARGA', 'JUMLAH']],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 29, halign: 'left' },
      3: { cellWidth: 53, halign: 'left' },
      4: { cellWidth: 20, halign: 'right' },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 27, halign: 'right' },
    },
  });

  let footerY = ((doc as any).lastAutoTable?.finalY || infoY + 60) + 6;
  if (footerY + 34 > 282) {
    doc.addPage();
    footerY = 18;
  }

  const catatanText =
    (meta.catatanOverride || '').trim() ||
    entries
      .map((e) => (e.catatan || '').trim())
      .filter(Boolean)
      .join(' · ') ||
    'Mohon konfirmasi setelah pembayaran dilakukan. Terima kasih.';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Catatan:', marginX, footerY + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(catatanText, marginX, footerY + 9, { maxWidth: 105 });

  doc.setFontSize(8.5);
  doc.text('Hormat Kami,', marginX + contentW, footerY + 4, { align: 'right' });
  doc.text(namaPt, marginX + contentW, footerY + 8.5, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text('( .............................. )', marginX + contentW, footerY + 25, {
    align: 'right',
  });

  const fileTag =
    entries.length === 1
      ? safeFilePart(entries[0].noNota || entries[0].idTransaksi)
      : `${entries.length}Nota`;
  doc.save(`Nota_Proyek_Buyer_${safeFilePart(proyekTitle)}_${fileTag}.pdf`);
}

/**
 * Cetak Nota Tagihan untuk BUYER PROYEK (HTML print via iframe).
 * PENTING: Hanya menampilkan HARGA MARKUP (tidak membocorkan harga asli).
 */
export function printNotaMarkupBuyer(
  entries: RekeningKoranMarkupEntry[],
  meta: ExportNotaMeta
): void {
  if (!entries.length) return;
  const profil = meta.profilPerusahaan;
  const namaPt = profil?.namaPerusahaan || 'PT WIJAYA AGRO PERKASA';
  const alamatPt =
    profil?.alamat ||
    'Jl Kalangan Desa Simpang Luas, Kec. Sungai Are, Kab. OKU Selatan';
  const telpPt = profil?.telepon || '082144999305';
  const buyerName =
    (meta.buyerOverride || '').trim() ||
    entries.find((e) => (e.buyerProyek || '').trim())?.buyerProyek ||
    meta.namaMitra;
  const proyekTitle =
    (meta.judulProyekOverride || '').trim() ||
    entries.find((e) => (e.namaProyek || '').trim())?.namaProyek ||
    meta.namaMitra;

  const lines = flattenEntriesToBuyerLines(entries);
  const totalMarkup = entries.reduce((s, e) => s + Math.round(Number(e.nominalMarkup) || 0), 0);
  const catatanText =
    (meta.catatanOverride || '').trim() ||
    entries
      .map((e) => (e.catatan || '').trim())
      .filter(Boolean)
      .join(' · ') ||
    'Mohon konfirmasi setelah pembayaran dilakukan. Terima kasih.';

  const rowsHtml = lines
    .map(
      (it, idx) => `
      <tr>
        <td style="text-align:center">${idx + 1}</td>
        <td style="text-align:center;font-family:monospace">${escapeHtml(it.tanggal)}</td>
        <td style="font-family:monospace;font-size:10px">${escapeHtml(it.noNota)}</td>
        <td>${escapeHtml(it.nama)}</td>
        <td style="text-align:right;font-family:monospace">${fmtQty(it.qty)} ${escapeHtml(it.satuan)}</td>
        <td style="text-align:right;font-family:monospace">${fmtRp(it.harga)}</td>
        <td style="text-align:right;font-family:monospace;font-weight:700">${fmtRp(it.subtotal)}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
  <html>
  <head>
    <title>Nota Proyek Buyer - ${escapeHtml(proyekTitle)}</title>
    <style>
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { font-family: Arial, Helvetica, sans-serif; margin: 18px; color: #0f172a; font-size: 11.5px; }
      .header { background: #0f172a; color: #fff; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; }
      .header h1 { margin: 0 0 4px 0; font-size: 15px; }
      .header p { margin: 1px 0; font-size: 10.5px; color: #cbd5e1; }
      .meta { background: #f8fafc; border: 1px solid #cbd5e1; padding: 10px 14px; margin-top: 8px; display: flex; justify-content: space-between; }
      table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
      th { background: #1e293b; color: #fff; font-size: 10px; }
      .total-row td { background: #0f172a; color: #fff; font-weight: 800; font-size: 12.5px; border-color: #0f172a; }
      .footer { margin-top: 18px; display: flex; justify-content: space-between; }
      .sign { text-align: right; }
      .sign-space { margin-top: 46px; font-weight: 700; }
      @media print { body { margin: 6px; } @page { margin: 10mm; } }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <h1>${escapeHtml(namaPt)}</h1>
        <p>${escapeHtml(alamatPt)}</p>
        <p>Telp: ${escapeHtml(telpPt)}</p>
      </div>
      <div style="text-align:right">
        <div style="font-size:14px;font-weight:800">NOTA TAGIHAN PROYEK</div>
        <div style="font-size:11px;color:#cbd5e1;margin-top:3px">${entries.length} Nota</div>
      </div>
    </div>
    <div class="meta">
      <div>
        <div style="font-size:9.5px;font-weight:700;color:#475569">KEPADA / BUYER PROYEK</div>
        <div style="font-size:13px;font-weight:800;margin-top:2px">${escapeHtml(buyerName).toUpperCase()}</div>
        <div style="font-size:10.5px;margin-top:2px">Proyek: ${escapeHtml(proyekTitle)}</div>
      </div>
      <div style="text-align:right;font-size:10.5px">
        <div style="font-weight:700">${entries.length === 1 ? `No. Nota: ${escapeHtml(entries[0].noNota || entries[0].idTransaksi)}` : `Gabungan ${entries.length} Nota`}</div>
        <div style="margin-top:3px">${entries.length === 1 ? escapeHtml(entries[0].tanggal) : `${escapeHtml(entries[entries.length - 1].tanggal)} s/d ${escapeHtml(entries[0].tanggal)}`}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:32px">NO</th>
          <th style="width:76px">TANGGAL</th>
          <th style="width:110px">NO. NOTA</th>
          <th style="text-align:left">URAIAN / BARANG</th>
          <th style="width:82px;text-align:right">QTY</th>
          <th style="width:96px;text-align:right">HARGA</th>
          <th style="width:106px;text-align:right">JUMLAH</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="6" style="text-align:right">TOTAL TAGIHAN</td>
          <td style="text-align:right;font-family:monospace">${fmtRp(totalMarkup)}</td>
        </tr>
      </tbody>
    </table>
    <div class="footer">
      <div style="max-width:60%">
        <strong>Catatan:</strong>
        <div style="margin-top:4px;font-size:10.5px">${escapeHtml(catatanText)}</div>
      </div>
      <div class="sign">
        <div>Hormat Kami,</div>
        <div>${escapeHtml(namaPt)}</div>
        <div class="sign-space">( .............................. )</div>
      </div>
    </div>
  </body>
  </html>`;

  let iframe = document.getElementById('print-nota-markup-frame') as HTMLIFrameElement;
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'print-nota-markup-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
  }
  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 250);
  }
}

/**
 * Unduh PDF REKAP INTERNAL (Harga Asli Piutang vs Harga Markup Buyer vs Selisih).
 */
export function downloadRekapMarkupInternalPdf(
  entries: RekeningKoranMarkupEntry[],
  meta: ExportNotaMeta
): void {
  if (!entries.length) return;
  const namaPt = meta.profilPerusahaan?.namaPerusahaan || 'PT WIJAYA AGRO PERKASA';
  const totalAsli = entries.reduce((s, e) => s + (Number(e.nominalAsli) || 0), 0);
  const totalMarkup = entries.reduce((s, e) => s + (Number(e.nominalMarkup) || 0), 0);
  const totalSelisih = totalMarkup - totalAsli;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const marginX = 12;
  const contentW = 273;

  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 10, contentW, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('REKAP INTERNAL NOTA PROYEK — HARGA ASLI VS HARGA MARKUP', marginX + 5, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `${namaPt}  ·  Mitra: ${meta.namaMitra} (${meta.kodeMitra || '-'})  ·  ${entries.length} Nota`,
    marginX + 5,
    24
  );

  const bodyRows: any[] = entries.map((e, idx) => [
    String(idx + 1),
    e.tanggal,
    e.noNota || e.idTransaksi,
    e.namaProyek || '-',
    e.buyerProyek || '-',
    e.uraian,
    fmtRp(e.nominalAsli),
    fmtRp(e.nominalMarkup),
    fmtRp(e.selisihMarkup),
  ]);

  bodyRows.push([
    {
      content: 'TOTAL KESELURUHAN',
      colSpan: 6,
      styles: {
        halign: 'right',
        fontStyle: 'bold',
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
      },
    },
    {
      content: fmtRp(totalAsli),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] },
    },
    {
      content: fmtRp(totalMarkup),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 243, 199] },
    },
    {
      content: fmtRp(totalSelisih),
      styles: { halign: 'right', fontStyle: 'bold', fillColor: [209, 250, 229] },
    },
  ]);

  autoTable(doc, {
    startY: 32,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    head: [
      [
        'NO',
        'TANGGAL',
        'NO. NOTA / ID',
        'NAMA PROYEK',
        'BUYER PROYEK',
        'URAIAN',
        'HARGA ASLI (PIUTANG)',
        'HARGA MARKUP (BUYER)',
        'SELISIH MARKUP',
      ],
    ],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: 2,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 30, halign: 'left' },
      3: { cellWidth: 34, halign: 'left' },
      4: { cellWidth: 30, halign: 'left' },
      5: { cellWidth: 62, halign: 'left' },
      6: { cellWidth: 30, halign: 'right' },
      7: { cellWidth: 30, halign: 'right' },
      8: { cellWidth: 28, halign: 'right' },
    },
  });

  const yNote = ((doc as any).lastAutoTable?.finalY || 50) + 5;
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Catatan: Dokumen ini khusus internal. Yang masuk ke pencatatan piutang mitra adalah kolom HARGA ASLI (PIUTANG).',
    marginX,
    yNote
  );

  doc.save(`Rekap_Internal_Markup_${safeFilePart(meta.namaMitra)}.pdf`);
}

/**
 * Ekspor Excel REKAP INTERNAL (Harga Asli vs Harga Markup vs Selisih) + sheet detail barang.
 */
export function exportRekapMarkupInternalXlsx(
  entries: RekeningKoranMarkupEntry[],
  meta: ExportNotaMeta
): void {
  if (!entries.length) return;
  const wb = XLSX.utils.book_new();

  const summaryRows = entries.map((e, idx) => ({
    No: idx + 1,
    Tanggal: e.tanggal,
    'No. Nota / ID': e.noNota || e.idTransaksi,
    'Nama Proyek': e.namaProyek || '-',
    'Buyer Proyek': e.buyerProyek || '-',
    Uraian: e.uraian,
    'Harga Asli (Piutang)': Math.round(Number(e.nominalAsli) || 0),
    'Harga Markup (Buyer)': Math.round(Number(e.nominalMarkup) || 0),
    'Selisih Markup': Math.round(Number(e.selisihMarkup) || 0),
    Catatan: e.catatan || '',
  }));

  const totalAsli = summaryRows.reduce((s, r) => s + r['Harga Asli (Piutang)'], 0);
  const totalMarkup = summaryRows.reduce((s, r) => s + r['Harga Markup (Buyer)'], 0);
  summaryRows.push({
    No: 0,
    Tanggal: '',
    'No. Nota / ID': '',
    'Nama Proyek': '',
    'Buyer Proyek': '',
    Uraian: 'TOTAL KESELURUHAN',
    'Harga Asli (Piutang)': totalAsli,
    'Harga Markup (Buyer)': totalMarkup,
    'Selisih Markup': totalMarkup - totalAsli,
    Catatan: '',
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Asli vs Markup');

  const detailRows: Record<string, any>[] = [];
  for (const e of entries) {
    const list = e.items && e.items.length > 0 ? e.items : null;
    if (!list) {
      detailRows.push({
        Tanggal: e.tanggal,
        'No. Nota': e.noNota || e.idTransaksi,
        Proyek: e.namaProyek || '-',
        Barang: e.uraian,
        Qty: 1,
        Satuan: 'PAKET',
        'Harga Asli': Math.round(Number(e.nominalAsli) || 0),
        'Harga Markup': Math.round(Number(e.nominalMarkup) || 0),
        'Subtotal Asli': Math.round(Number(e.nominalAsli) || 0),
        'Subtotal Markup': Math.round(Number(e.nominalMarkup) || 0),
        Selisih: Math.round(Number(e.selisihMarkup) || 0),
      });
    } else {
      for (const it of list) {
        detailRows.push({
          Tanggal: e.tanggal,
          'No. Nota': e.noNota || e.idTransaksi,
          Proyek: e.namaProyek || '-',
          Barang: it.nama,
          Qty: it.qty,
          Satuan: it.satuan,
          'Harga Asli': Math.round(Number(it.hargaAsli) || 0),
          'Harga Markup': Math.round(Number(it.hargaMarkup) || 0),
          'Subtotal Asli': Math.round(Number(it.subtotalAsli) || 0),
          'Subtotal Markup': Math.round(Number(it.subtotalMarkup) || 0),
          Selisih: Math.round(Number(it.subtotalMarkup) - Number(it.subtotalAsli)),
        });
      }
    }
  }
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian Item');

  XLSX.writeFile(wb, `Rekap_Markup_Proyek_${safeFilePart(meta.namaMitra)}.xlsx`);
}
