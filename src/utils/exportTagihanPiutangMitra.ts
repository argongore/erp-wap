import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_PT_LOGO_URL,
  ProfilPerusahaan,
  TagihanPiutangMitraLiveRow,
} from '../server/types.ts';
import { formatRupiah, getWIBTodayString } from './format.ts';
import { loadLogoDataUrl } from './exportRekeningKoranPdf.ts';

export interface ExportTagihanPiutangOptions {
  profilPerusahaan?: ProfilPerusahaan | null;
  periodeLabel?: string;
  filterLabel?: string;
  customTitle?: string;
  customBadgeText?: string;
  badgeTone?: 'amber' | 'teal' | 'violet';
  filePrefix?: string;
}

export function formatMetodeBayarTagihan(metode?: string, rekeningTujuan?: string): string {
  const m = String(metode || '').toUpperCase();
  const r = String(rekeningTujuan || '').toUpperCase();
  if (m === 'KOMPENSASI_TITIP' || r === 'KOMPENSASI_TITIP') {
    return 'Kliring Silang (Potong Titipan)';
  }
  if (m === 'POTONG_GAJI' || r === 'POTONG_GAJI') {
    return 'Potong Gaji';
  }
  if (m === 'SINKRON' || r === 'SINKRON') {
    return 'Sinkron Saldo';
  }
  if (!m && !r) return '-';
  return r ? `${m || 'TUNAI'} (${r})` : m;
}

function getActiveProfil(src?: ProfilPerusahaan | null) {
  const rawAlamat = src?.alamat?.trim();
  const rawTelepon = src?.telepon?.trim();
  return {
    namaPerusahaan: (src?.namaPerusahaan?.trim() || 'PT. WIJAYA AGRO PERKASA').toUpperCase(),
    alamat:
      rawAlamat && rawAlamat !== '-'
        ? rawAlamat
        : 'Jl Kalangan Desa Simpang Luas, Kec. Sungai Are, OKUS SUMSEL',
    telepon:
      rawTelepon && rawTelepon !== '-'
        ? rawTelepon
        : 'TELPON KASIR 0821 44 999 305 · TELPON ADM 0812 2000 3305',
    penanggungJawab: src?.penanggungJawab?.trim() || 'KASIR / BAGIAN KEUANGAN',
    logoUrl: src?.logoUrl?.trim() || DEFAULT_PT_LOGO_URL,
  };
}

function computeTotals(items: TagihanPiutangMitraLiveRow[]) {
  let totalPiutang = 0;
  let totalBayarMingguIni = 0;
  let jumlahLunas = 0;
  let jumlahBelumLunas = 0;
  let jumlahBayarMingguIni = 0;
  for (const r of items) {
    totalPiutang += Math.max(0, Number(r.saldoPiutangSaatIni || 0));
    totalBayarMingguIni += Math.max(0, Number(r.totalBayarMingguIni || 0));
    if (r.statusTagihan === 'LUNAS') jumlahLunas += 1;
    else jumlahBelumLunas += 1;
    if (r.sudahBayarMingguIni) jumlahBayarMingguIni += 1;
  }
  return {
    totalPiutang,
    totalBayarMingguIni,
    jumlahLunas,
    jumlahBelumLunas,
    jumlahBayarMingguIni,
  };
}

export async function exportTagihanPiutangMitraToPdf(
  items: TagihanPiutangMitraLiveRow[],
  options?: ExportTagihanPiutangOptions
): Promise<{ fileName: string }> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const profil = getActiveProfil(options?.profilPerusahaan);
  const todayStr = getWIBTodayString();
  const jamStr = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 12;
  const totals = computeTotals(items);

  // Logo + Kop Surat
  let textStartX = marginX;
  const logoSrc = await loadLogoDataUrl(profil.logoUrl);
  if (logoSrc) {
    try {
      const format = logoSrc.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(logoSrc, format, marginX, 9.5, 13, 13);
      textStartX = marginX + 16;
    } catch {
      // Ignore logo render failure
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(profil.namaPerusahaan, textStartX, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(profil.alamat, textStartX, 18.2);
  doc.text(profil.telepon, textStartX, 21.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    options?.customTitle || 'REKAP TAGIHAN PIUTANG MITRA',
    pageW - marginX,
    14,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Dicetak: ${todayStr} ${jamStr} WIB · Periode: ${options?.periodeLabel || '-'}`,
    pageW - marginX,
    18.2,
    { align: 'right' }
  );
  if (options?.filterLabel) {
    doc.text(options.filterLabel, pageW - marginX, 21.8, { align: 'right' });
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, 24.5, pageW - marginX, 24.5);

  // 4 Ringkasan Box
  const kpiY = 27;
  const kpiGap = 3.5;
  const kpiW = (pageW - marginX * 2 - kpiGap * 3) / 4;
  const kpiH = 14.5;
  const kpiBoxes = [
    {
      label: 'TOTAL MITRA TERDAFTAR',
      value: `${items.length} Mitra`,
      sub: `${totals.jumlahBelumLunas} Belum Lunas · ${totals.jumlahLunas} Lunas`,
      bg: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      valColor: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'TOTAL PIUTANG PERLU DITAGIH',
      value: formatRupiah(totals.totalPiutang),
      sub: 'Saldo bersih setelah potong titipan',
      bg: [255, 241, 242] as [number, number, number],
      border: [253, 164, 175] as [number, number, number],
      valColor: [159, 18, 57] as [number, number, number],
    },
    {
      label: 'SUDAH LUNAS (SALDO Rp 0)',
      value: `${totals.jumlahLunas} Mitra`,
      sub: 'Tetap di daftar sampai dikeluarkan admin',
      bg: [236, 253, 245] as [number, number, number],
      border: [110, 231, 183] as [number, number, number],
      valColor: [6, 95, 70] as [number, number, number],
    },
    {
      label: 'TERBAYAR MINGGU INI',
      value: formatRupiah(totals.totalBayarMingguIni),
      sub: `${totals.jumlahBayarMingguIni} Mitra tercatat menyetor`,
      bg: [240, 249, 255] as [number, number, number],
      border: [125, 211, 252] as [number, number, number],
      valColor: [3, 105, 161] as [number, number, number],
    },
  ];

  kpiBoxes.forEach((box, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(...box.bg);
    doc.setDrawColor(...box.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiY, kpiW, kpiH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, x + 2.8, kpiY + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...box.valColor);
    doc.text(box.value, x + 2.8, kpiY + 9.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(box.sub, x + 2.8, kpiY + 12.8);
  });

  const bodyRows = items.map((it, idx) => {
    const piutangCell =
      it.saldoTitipan > 0 && it.saldoPiutangKotor > 0
        ? `${formatRupiah(it.saldoPiutangSaatIni)}\n(Kotor ${formatRupiah(it.saldoPiutangKotor)} - Titip ${formatRupiah(it.saldoTitipan)})`
        : formatRupiah(it.saldoPiutangSaatIni);

    const bayarTerakhirCell = it.pembayaranTerakhir
      ? `${formatRupiah(it.pembayaranTerakhir.nominal)}\n${it.pembayaranTerakhir.tanggal} · ${formatMetodeBayarTagihan(
          it.pembayaranTerakhir.metode,
          it.pembayaranTerakhir.rekeningTujuan
        )}`
      : 'Belum ada pembayaran';

    const klasLabel = it.klasifikasi === 'MUSIMAN' ? 'MUSIMAN' : 'MINGGUAN';
    const catatanParts: string[] = [];
    if (it.nominalTargetMingguan > 0) {
      catatanParts.push(
        `${it.klasifikasi === 'MUSIMAN' ? 'Target Musiman' : 'Target/Minggu'}: ${formatRupiah(
          it.nominalTargetMingguan
        )}`
      );
    }
    if (it.catatan) catatanParts.push(it.catatan);

    const ditagihkanDetail = it.sudahDitagihkanMingguIni
      ? `[v] Ditagihkan${
          it.terakhirDitagihkanTanggal
            ? ` (${it.terakhirDitagihkanTanggal}${
                it.terakhirDitagihkanJam ? ` ${it.terakhirDitagihkanJam.slice(0, 5)}` : ''
              }${
                it.terakhirDitagihkanFormat && it.terakhirDitagihkanFormat !== 'MANUAL'
                  ? ` · ${it.terakhirDitagihkanFormat}`
                  : ''
              })`
            : ''
        }`
      : '';

    const statusLabelPdf =
      it.statusTagihan === 'LUNAS'
        ? ditagihkanDetail
          ? `LUNAS (Rp 0)\n${ditagihkanDetail}`
          : 'LUNAS\n(Rp 0)'
        : ditagihkanDetail
          ? `BELUM LUNAS\n${ditagihkanDetail}`
          : 'BELUM LUNAS';

    const jadwalText =
      it.hariTagihan && it.hariTagihan !== klasLabel ? `${klasLabel}\n(${it.hariTagihan})` : klasLabel;

    return [
      String(idx + 1),
      `${it.namaMitra}\n(${it.kodeMitra})`,
      `${it.telepon !== '-' ? it.telepon : '-'}\n${it.alamat !== '-' ? it.alamat : '-'}`,
      jadwalText,
      piutangCell,
      statusLabelPdf,
      it.sudahBayarMingguIni ? formatRupiah(it.totalBayarMingguIni) : '-',
      bayarTerakhirCell,
      catatanParts.length > 0 ? catatanParts.join('\n') : '-',
    ];
  });

  autoTable(doc, {
    startY: kpiY + kpiH + 4,
    head: [
      [
        'NO',
        'NAMA MITRA',
        'KONTAK & ALAMAT',
        'KLASIFIKASI',
        'PIUTANG PERLU DITAGIH',
        'STATUS',
        'BAYAR MINGGU INI',
        'PEMBAYARAN TERAKHIR',
        'CATATAN',
      ],
    ],
    body: bodyRows,
    foot: [
      [
        {
          content: `TOTAL REKAP (${items.length} MITRA) :`,
          colSpan: 4,
          styles: { halign: 'right', fontStyle: 'bold' },
        },
        { content: formatRupiah(totals.totalPiutang), styles: { halign: 'right', fontStyle: 'bold' } },
        {
          content: `${totals.jumlahLunas} Lunas`,
          styles: { halign: 'center', fontStyle: 'bold' },
        },
        { content: formatRupiah(totals.totalBayarMingguIni), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: '', colSpan: 2 },
      ],
    ],
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 6.7, fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], lineColor: [15, 23, 42], lineWidth: 0.25 },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 44, fontStyle: 'bold' },
      2: { cellWidth: 38 },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 36, halign: 'right', font: 'courier', fontStyle: 'bold' },
      5: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 26, halign: 'right', font: 'courier' },
      7: { cellWidth: 40, halign: 'right', font: 'courier' },
      8: { cellWidth: 41 },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body') {
        const rowItem = items[hookData.row.index];
        if (!rowItem) return;
        if (hookData.column.index === 4 || hookData.column.index === 5) {
          if (rowItem.statusTagihan === 'LUNAS') {
            hookData.cell.styles.textColor = [6, 95, 70];
            hookData.cell.styles.fillColor = [236, 253, 245];
          } else {
            hookData.cell.styles.textColor = [159, 18, 57];
          }
        }
      }
    },
    margin: { left: marginX, right: marginX },
  });

  // Footer tanda tangan singkat
  const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 170;
  const pageH = doc.internal.pageSize.getHeight();
  let signY = lastY + 10;
  if (signY + 22 > pageH) {
    doc.addPage();
    signY = 20;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Penanggung Jawab: ${profil.penanggungJawab}`, marginX, signY);
  doc.text(`Dicetak otomatis pada ${todayStr} · ${jamStr} WIB`, pageW - marginX, signY, { align: 'right' });

  const slugDate = todayStr.replace(/\//g, '-');
  const prefix = options?.filePrefix || 'Rekap_Tagihan_Piutang_Mitra_Senin';
  const fileName = `${prefix}_${slugDate}.pdf`;
  doc.save(fileName);
  return { fileName };
}

// ==========================================
// EXPORT GAMBAR HIGH-DPI (JPG / PNG) VIA CANVAS
// ==========================================

const IMG_WIDTH = 1360;
const IMG_MARGIN = 44;
const IMG_CONTENT_W = IMG_WIDTH - IMG_MARGIN * 2;
const SANS = '"Inter", "Segoe UI", system-ui, -apple-system, Arial, sans-serif';
const MONO = '"JetBrains Mono", "SFMono-Regular", Consolas, monospace';

function loadHtmlImage(src: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string[] {
  ctx.font = font;
  const paragraphs = String(text || '-').split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : ['-'];
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1.2
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export async function exportTagihanPiutangMitraToImage(
  items: TagihanPiutangMitraLiveRow[],
  options: ExportTagihanPiutangOptions & { format: 'jpg' | 'png' }
): Promise<{ fileName: string }> {
  const profil = getActiveProfil(options.profilPerusahaan);
  const todayStr = getWIBTodayString();
  const jamStr = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const totals = computeTotals(items);

  const logoDataUrl = await loadLogoDataUrl(profil.logoUrl);
  const logoImg = logoDataUrl ? await loadHtmlImage(logoDataUrl) : null;

  // Measurement canvas
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;

  // Column widths sum to IMG_CONTENT_W (1272)
  const cols = [
    { key: 'no', label: 'NO', width: 52, align: 'center' as const },
    { key: 'mitra', label: 'NAMA MITRA & KONTAK', width: 320, align: 'left' as const },
    { key: 'piutang', label: 'PIUTANG PERLU DITAGIH', width: 250, align: 'right' as const },
    { key: 'status', label: 'STATUS', width: 155, align: 'center' as const },
    { key: 'bayar', label: 'PEMBAYARAN TERAKHIR', width: 245, align: 'left' as const },
    { key: 'catatan', label: 'CATATAN / TARGET', width: 250, align: 'left' as const },
  ];

  // Pre-layout rows to determine exact total height
  interface LaidOutRow {
    item: TagihanPiutangMitraLiveRow;
    no: number;
    mitraTitleLines: string[];
    mitraSubLines: string[];
    piutangMain: string;
    piutangSubLines: string[];
    statusLines: string[];
    bayarMain: string;
    bayarSubLines: string[];
    catatanLines: string[];
    rowHeight: number;
  }

  const laidOutRows: LaidOutRow[] = items.map((it, idx) => {
    const klasLabel = it.klasifikasi === 'MUSIMAN' ? 'MUSIMAN' : 'MINGGUAN';
    const mitraTitleLines = wrapCanvasLines(mctx, it.namaMitra, cols[1].width - 24, `700 14px ${SANS}`);
    const jadwalBit =
      it.hariTagihan && it.hariTagihan !== klasLabel ? `${klasLabel} (${it.hariTagihan})` : klasLabel;
    const contactBits: string[] = [`${it.kodeMitra} · ${jadwalBit}`];
    if (it.telepon && it.telepon !== '-') contactBits.push(it.telepon);
    if (it.alamat && it.alamat !== '-') contactBits.push(it.alamat);
    const mitraSubLines = wrapCanvasLines(mctx, contactBits.join(' · '), cols[1].width - 24, `500 11.5px ${SANS}`);

    const piutangMain = formatRupiah(it.saldoPiutangSaatIni);
    const piutangSubParts: string[] = [];
    if (it.saldoTitipan > 0 && it.saldoPiutangKotor > 0) {
      piutangSubParts.push(
        `Piutang ${formatRupiah(it.saldoPiutangKotor)} − Titip ${formatRupiah(it.saldoTitipan)}`
      );
    } else if (it.statusTagihan !== 'LUNAS' && (it.kasbonBarang > 0 || it.kasbonUang > 0)) {
      const bk: string[] = [];
      if (it.kasbonBarang > 0) bk.push(`Brg: ${formatRupiah(it.kasbonBarang)}`);
      if (it.kasbonUang > 0) bk.push(`Uang: ${formatRupiah(it.kasbonUang)}`);
      piutangSubParts.push(bk.join(' · '));
    } else if (it.saldoTitipan > 0 && it.saldoPiutangKotor === 0) {
      piutangSubParts.push(`Titipan di PT: ${formatRupiah(it.saldoTitipan)}`);
    }
    const piutangSubLines =
      piutangSubParts.length > 0
        ? wrapCanvasLines(mctx, piutangSubParts.join('\n'), cols[2].width - 24, `600 11px ${MONO}`)
        : [];

    const statusLines: string[] = [];
    if (it.statusTagihan === 'LUNAS') {
      statusLines.push('Saldo Rp 0');
    } else if (it.sudahBayarMingguIni) {
      statusLines.push(`Bayar mgg ini: ${formatRupiah(it.totalBayarMingguIni)}`);
    }
    if (it.sudahDitagihkanMingguIni) {
      statusLines.push('✓ Sudah Ditagihkan');
      if (it.terakhirDitagihkanTanggal) {
        const jamShort = it.terakhirDitagihkanJam ? ` ${it.terakhirDitagihkanJam.slice(0, 5)}` : '';
        const fmt =
          it.terakhirDitagihkanFormat && it.terakhirDitagihkanFormat !== 'MANUAL'
            ? ` · ${it.terakhirDitagihkanFormat}`
            : '';
        statusLines.push(`${it.terakhirDitagihkanTanggal}${jamShort}${fmt}`);
      }
    }

    let bayarMain = 'Belum ada pembayaran';
    const bayarSubLines: string[] = [];
    if (it.pembayaranTerakhir) {
      bayarMain = `+${formatRupiah(it.pembayaranTerakhir.nominal)}`;
      bayarSubLines.push(
        `${it.pembayaranTerakhir.tanggal}${it.pembayaranTerakhir.jam ? ` · ${it.pembayaranTerakhir.jam}` : ''}`
      );
      const metodeLines = wrapCanvasLines(
        mctx,
        formatMetodeBayarTagihan(it.pembayaranTerakhir.metode, it.pembayaranTerakhir.rekeningTujuan),
        cols[4].width - 24,
        `500 11px ${SANS}`
      );
      bayarSubLines.push(...metodeLines);
    }

    const catBits: string[] = [];
    if (it.nominalTargetMingguan > 0) {
      catBits.push(
        `${it.klasifikasi === 'MUSIMAN' ? 'Target Musiman' : 'Target/Minggu'}: ${formatRupiah(
          it.nominalTargetMingguan
        )}`
      );
    }
    if (it.catatan) catBits.push(it.catatan);
    const catatanLines =
      catBits.length > 0
        ? wrapCanvasLines(mctx, catBits.join('\n'), cols[5].width - 24, `500 12px ${SANS}`)
        : ['-'];

    const col1H = mitraTitleLines.length * 19 + mitraSubLines.length * 16 + 22;
    const col2H = 22 + piutangSubLines.length * 15 + 22;
    const col3H = 30 + statusLines.length * 16 + 18;
    const col4H = 20 + bayarSubLines.length * 15 + 22;
    const col5H = catatanLines.length * 17 + 24;
    const rowHeight = Math.max(58, col1H, col2H, col3H, col4H, col5H);

    return {
      item: it,
      no: idx + 1,
      mitraTitleLines,
      mitraSubLines,
      piutangMain,
      piutangSubLines,
      statusLines,
      bayarMain,
      bayarSubLines,
      catatanLines,
      rowHeight,
    };
  });

  const headerHeight = 112;
  const kpiHeight = 96;
  const tableHeaderH = 44;
  const tableBodyH = laidOutRows.reduce((s, r) => s + r.rowHeight, 0);
  const tableFooterH = 54;
  const docFooterH = 68;
  const totalLogicalHeight =
    IMG_MARGIN +
    headerHeight +
    18 +
    kpiHeight +
    22 +
    tableHeaderH +
    tableBodyH +
    tableFooterH +
    docFooterH +
    IMG_MARGIN;

  // Guard canvas height for very long lists so browsers never hit texture limits
  const dpr = totalLogicalHeight > 7000 ? 1.5 : 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(IMG_WIDTH * dpr);
  canvas.height = Math.round(totalLogicalHeight * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, IMG_WIDTH, totalLogicalHeight);

  // Subtle top accent strip
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, IMG_WIDTH, 8);

  let y = IMG_MARGIN;

  // 1. Header Banner
  drawRoundedBox(ctx, IMG_MARGIN, y, IMG_CONTENT_W, headerHeight, 14, '#F8FAFC', '#E2E8F0', 1.2);

  let leftTextX = IMG_MARGIN + 24;
  if (logoImg) {
    const logoSize = 68;
    drawRoundedBox(ctx, IMG_MARGIN + 22, y + 22, logoSize, logoSize, 12, '#FFFFFF', '#E2E8F0', 1);
    ctx.drawImage(logoImg, IMG_MARGIN + 26, y + 26, logoSize - 8, logoSize - 8);
    leftTextX = IMG_MARGIN + 22 + logoSize + 18;
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 22px ${SANS}`;
  ctx.fillText(profil.namaPerusahaan, leftTextX, y + 22);

  ctx.fillStyle = '#475569';
  ctx.font = `500 13px ${SANS}`;
  ctx.fillText(profil.alamat, leftTextX, y + 52);

  ctx.fillStyle = '#64748B';
  ctx.font = `500 12px ${SANS}`;
  ctx.fillText(profil.telepon, leftTextX, y + 72);

  // Right title block
  const rightX = IMG_MARGIN + IMG_CONTENT_W - 24;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 20px ${SANS}`;
  ctx.fillText(options.customTitle || 'REKAP TAGIHAN PIUTANG MITRA', rightX, y + 20);

  // Badge
  const badgeText = options.customBadgeText || 'TAGIHAN MINGGUAN & MUSIMAN';
  const badgeBg =
    options.badgeTone === 'teal'
      ? '#CCFBF1'
      : options.badgeTone === 'violet'
      ? '#EDE9FE'
      : '#FEF3C7';
  const badgeStroke =
    options.badgeTone === 'teal'
      ? '#14B8A6'
      : options.badgeTone === 'violet'
      ? '#8B5CF6'
      : '#F59E0B';
  const badgeTextColor =
    options.badgeTone === 'teal'
      ? '#115E59'
      : options.badgeTone === 'violet'
      ? '#5B21B6'
      : '#92400E';
  ctx.font = `700 11.5px ${SANS}`;
  const badgeW = ctx.measureText(badgeText).width + 20;
  drawRoundedBox(
    ctx,
    rightX - badgeW,
    y + 48,
    badgeW,
    24,
    6,
    badgeBg,
    badgeStroke,
    1
  );
  ctx.fillStyle = badgeTextColor;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, rightX - badgeW / 2, y + 54);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText(
    `Dicetak: ${todayStr} · ${jamStr} WIB${options.periodeLabel ? `  |  Periode: ${options.periodeLabel}` : ''}`,
    rightX,
    y + 80
  );

  y += headerHeight + 18;

  // 2. 4 KPI Cards
  const kpiGap = 16;
  const kpiCardW = (IMG_CONTENT_W - kpiGap * 3) / 4;
  const cards = [
    {
      label: 'TOTAL MITRA TERDAFTAR',
      value: `${items.length} Mitra`,
      sub: `${totals.jumlahBelumLunas} Belum Lunas · ${totals.jumlahLunas} Lunas`,
      bg: '#F8FAFC',
      border: '#CBD5E1',
      labelColor: '#64748B',
      valueColor: '#0F172A',
    },
    {
      label: 'TOTAL PIUTANG PERLU DITAGIH',
      value: formatRupiah(totals.totalPiutang),
      sub: 'Piutang bersih setelah potong titipan',
      bg: '#FFF1F2',
      border: '#FDA4AF',
      labelColor: '#9F1239',
      valueColor: '#BE123C',
    },
    {
      label: 'SUDAH LUNAS (SALDO Rp 0)',
      value: `${totals.jumlahLunas} Mitra`,
      sub: 'Tetap tercatat s/d dikeluarkan admin',
      bg: '#ECFDF5',
      border: '#6EE7B7',
      labelColor: '#065F46',
      valueColor: '#047857',
    },
    {
      label: 'TERBAYAR MINGGU INI',
      value: formatRupiah(totals.totalBayarMingguIni),
      sub: `${totals.jumlahBayarMingguIni} Mitra tercatat menyetor`,
      bg: '#F0F9FF',
      border: '#7DD3FC',
      labelColor: '#075985',
      valueColor: '#0369A1',
    },
  ];

  cards.forEach((c, idx) => {
    const cx = IMG_MARGIN + idx * (kpiCardW + kpiGap);
    drawRoundedBox(ctx, cx, y, kpiCardW, kpiHeight, 12, c.bg, c.border, 1.3);
    ctx.textAlign = 'left';
    ctx.fillStyle = c.labelColor;
    ctx.font = `700 11px ${SANS}`;
    ctx.fillText(c.label, cx + 18, y + 16);

    ctx.fillStyle = c.valueColor;
    ctx.font = `800 22px ${MONO}`;
    ctx.fillText(c.value, cx + 18, y + 38);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 11.5px ${SANS}`;
    ctx.fillText(c.sub, cx + 18, y + 69);
  });

  y += kpiHeight + 22;

  // 3. Table Header
  drawRoundedBox(ctx, IMG_MARGIN, y, IMG_CONTENT_W, tableHeaderH, 10, '#0F172A');
  // Square bottom corners of header
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(IMG_MARGIN, y + tableHeaderH - 10, IMG_CONTENT_W, 10);

  let colX = IMG_MARGIN;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 11.5px ${SANS}`;
  ctx.textBaseline = 'middle';
  for (const col of cols) {
    if (col.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(col.label, colX + col.width / 2, y + tableHeaderH / 2);
    } else if (col.align === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(col.label, colX + col.width - 14, y + tableHeaderH / 2);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(col.label, colX + 14, y + tableHeaderH / 2);
    }
    colX += col.width;
  }

  y += tableHeaderH;
  ctx.textBaseline = 'top';

  // 4. Table Rows
  laidOutRows.forEach((row, idx) => {
    const isLunas = row.item.statusTagihan === 'LUNAS';
    const rowBg = isLunas ? '#F0FDF4' : idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';

    ctx.fillStyle = rowBg;
    ctx.fillRect(IMG_MARGIN, y, IMG_CONTENT_W, row.rowHeight);

    // Borders
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.strokeRect(IMG_MARGIN, y, IMG_CONTENT_W, row.rowHeight);

    let cx = IMG_MARGIN;

    // Col 0: NO
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillText(String(row.no), cx + cols[0].width / 2, y + 16);
    cx += cols[0].width;

    // Vertical divider
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + row.rowHeight);
    ctx.stroke();

    // Col 1: Nama Mitra & Kontak
    ctx.textAlign = 'left';
    let ty = y + 12;
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 14px ${SANS}`;
    for (const line of row.mitraTitleLines) {
      ctx.fillText(line, cx + 12, ty);
      ty += 19;
    }
    ctx.fillStyle = '#64748B';
    ctx.font = `500 11.5px ${SANS}`;
    for (const line of row.mitraSubLines) {
      ctx.fillText(line, cx + 12, ty + 2);
      ty += 16;
    }
    cx += cols[1].width;

    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + row.rowHeight);
    ctx.stroke();

    // Col 2: Piutang Perlu Ditagih
    ctx.textAlign = 'right';
    let py = y + 12;
    ctx.fillStyle = isLunas ? '#047857' : '#BE123C';
    ctx.font = `800 15px ${MONO}`;
    ctx.fillText(row.piutangMain, cx + cols[2].width - 12, py);
    py += 21;
    if (row.piutangSubLines.length > 0) {
      ctx.fillStyle = row.item.saldoTitipan > 0 && row.item.saldoPiutangKotor > 0 ? '#B45309' : '#64748B';
      ctx.font = `600 11px ${MONO}`;
      for (const line of row.piutangSubLines) {
        ctx.fillText(line, cx + cols[2].width - 12, py);
        py += 15;
      }
    }
    cx += cols[2].width;

    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + row.rowHeight);
    ctx.stroke();

    // Col 3: Status Badge
    const pillW = 118;
    const pillH = 26;
    const pillX = cx + (cols[3].width - pillW) / 2;
    const pillY = y + 12;
    drawRoundedBox(
      ctx,
      pillX,
      pillY,
      pillW,
      pillH,
      7,
      isLunas ? '#D1FAE5' : '#FFE4E6',
      isLunas ? '#10B981' : '#FB7185',
      1.1
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = isLunas ? '#065F46' : '#9F1239';
    ctx.font = `800 11.5px ${SANS}`;
    ctx.fillText(isLunas ? 'LUNAS' : 'BELUM LUNAS', cx + cols[3].width / 2, pillY + 6.5);

    if (row.statusLines.length > 0) {
      let sy = pillY + pillH + 6;
      ctx.fillStyle = '#047857';
      ctx.font = `600 11px ${SANS}`;
      for (const line of row.statusLines) {
        ctx.fillText(line, cx + cols[3].width / 2, sy);
        sy += 15;
      }
    }
    cx += cols[3].width;

    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + row.rowHeight);
    ctx.stroke();

    // Col 4: Pembayaran Terakhir
    ctx.textAlign = 'left';
    let by = y + 12;
    if (row.item.pembayaranTerakhir) {
      ctx.fillStyle = '#047857';
      ctx.font = `700 13.5px ${MONO}`;
      ctx.fillText(row.bayarMain, cx + 12, by);
      by += 19;
      ctx.fillStyle = '#64748B';
      ctx.font = `500 11px ${SANS}`;
      for (const line of row.bayarSubLines) {
        ctx.fillText(line, cx + 12, by);
        by += 15;
      }
    } else {
      ctx.fillStyle = '#94A3B8';
      ctx.font = `italic 500 12px ${SANS}`;
      ctx.fillText('Belum ada pembayaran', cx + 12, by + 2);
    }
    cx += cols[4].width;

    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + row.rowHeight);
    ctx.stroke();

    // Col 5: Catatan / Target
    ctx.textAlign = 'left';
    let cy = y + 12;
    ctx.fillStyle = '#334155';
    ctx.font = `500 12px ${SANS}`;
    for (const line of row.catatanLines) {
      ctx.fillText(line, cx + 12, cy);
      cy += 17;
    }

    y += row.rowHeight;
  });

  // 5. Table Footer Totals Row
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(IMG_MARGIN, y, IMG_CONTENT_W, tableFooterH);

  ctx.textBaseline = 'middle';
  const footCenterY = y + tableFooterH / 2;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `700 13px ${SANS}`;
  ctx.fillText(
    `TOTAL REKAP TAGIHAN (${items.length} MITRA · ${totals.jumlahBelumLunas} BELUM LUNAS · ${totals.jumlahLunas} LUNAS)`,
    IMG_MARGIN + 18,
    footCenterY
  );

  const piutangRightX = IMG_MARGIN + cols[0].width + cols[1].width + cols[2].width - 12;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FDA4AF';
  ctx.font = `800 17px ${MONO}`;
  ctx.fillText(formatRupiah(totals.totalPiutang), piutangRightX, footCenterY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6EE7B7';
  ctx.font = `700 13px ${MONO}`;
  ctx.fillText(
    `Terbayar Minggu Ini: ${formatRupiah(totals.totalBayarMingguIni)}`,
    IMG_MARGIN + IMG_CONTENT_W - 18,
    footCenterY
  );

  y += tableFooterH + 18;

  // 6. Document Footer
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText(`Penanggung Jawab: ${profil.penanggungJawab}`, IMG_MARGIN + 4, y);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 11px ${SANS}`;
  ctx.fillText(
    'Nominal piutang yang ditampilkan adalah saldo bersih (Piutang Kotor dikurangi Saldo Titipan aktif).',
    IMG_MARGIN + 4,
    y + 20
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = `600 12px ${SANS}`;
  ctx.fillText(`${profil.namaPerusahaan} · ${todayStr} ${jamStr} WIB`, IMG_MARGIN + IMG_CONTENT_W - 4, y);

  // Convert & Download
  const mime = options.format === 'jpg' ? 'image/jpeg' : 'image/png';
  const quality = options.format === 'jpg' ? 0.94 : undefined;
  const dataUrl = canvas.toDataURL(mime, quality);

  const slugDate = todayStr.replace(/\//g, '-');
  const prefix = options.filePrefix || 'Rekap_Tagihan_Piutang_Mitra_Senin';
  const fileName = `${prefix}_${slugDate}.${options.format}`;

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return { fileName };
}
