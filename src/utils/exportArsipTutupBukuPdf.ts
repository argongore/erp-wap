import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ArsipTutupBukuLengkapBundle } from '../server/types.ts';

function rp(val: number): string {
  const n = Math.round(Number(val) || 0);
  if (n < 0) return `-Rp ${Math.abs(n).toLocaleString('id-ID')}`;
  return `Rp ${n.toLocaleString('id-ID')}`;
}

function qtyFmt(val: number): string {
  const n = Number(val) || 0;
  if (n === 0) return '0';
  return Number.isInteger(n)
    ? n.toLocaleString('id-ID')
    : n.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function getLastY(doc: jsPDF, fallback = 30): number {
  const last = (doc as any).lastAutoTable?.finalY;
  return typeof last === 'number' && Number.isFinite(last) ? last : fallback;
}

/**
 * Menghasilkan buku arsip PDF cetak lengkap (seluruh 10 BAB, multi-halaman otomatis 20+ lembar)
 * untuk keperluan Tutup Buku Bulanan & Arsip Fisik PT Wijaya Agro Perkasa.
 */
export function exportArsipTutupBukuToPdf(
  bundle: ArsipTutupBukuLengkapBundle,
  options?: {
    namaStafKeuangan?: string;
    namaPemeriksaAudit?: string;
    namaPimpinan?: string;
  }
): { fileName: string; totalPages: number; totalTransactions: number } {
  const { snapshot, profilPerusahaan } = bundle;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const contentWidth = pageWidth - marginX * 2;
  const companyName = (profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA').toUpperCase();
  const companyAddress = profilPerusahaan?.alamat || 'Sistem ERP Manajemen Keuangan & Operasional';
  const companyPhone = profilPerusahaan?.telepon ? `Telp: ${profilPerusahaan.telepon}` : '';
  const statusLabel =
    bundle.statusArsip === 'RESMI_TERTUTUP'
      ? 'ARSIP RESMI TUTUP BUKU BULANAN'
      : 'PRATINJAU ARSIP BULANAN (BELUM DIKUNCI)';

  const drawSectionHeader = (
    babNumber: string,
    title: string,
    subtitle: string,
    startNewPage = false
  ): number => {
    let y = startNewPage ? 16 : getLastY(doc, 22) + 8;
    if (startNewPage || y > pageHeight - 42) {
      doc.addPage();
      y = 18;
    }

    doc.setFillColor(15, 23, 42); // Slate 900
    doc.rect(marginX, y, contentWidth, 9.5, 'F');
    doc.setFillColor(5, 150, 105); // Emerald 600 accent bar
    doc.rect(marginX, y, 3, 9.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`${babNumber} — ${title.toUpperCase()}`, marginX + 5.5, y + 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, marginX, y + 13.5);

    return y + 16;
  };

  // =========================================================================
  // HALAMAN 1: KOP PERUSAHAAN + IDENTITAS ARSIP + BAB 1 (MODAL BARU & DIVISI)
  // =========================================================================
  doc.setFillColor(15, 23, 42);
  doc.rect(marginX, 11, contentWidth, 24, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(marginX, 11, 3.5, 24, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(companyName, marginX + 7, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${companyAddress}${companyPhone ? ` · ${companyPhone}` : ''}`, marginX + 7, 24);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(110, 231, 183);
  doc.text(`${statusLabel} — PERIODE ${snapshot.periodeLabel}`, marginX + 7, 30.8);

  // Meta Info Box
  autoTable(doc, {
    startY: 38,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59], lineColor: [203, 213, 225], lineWidth: 0.2 },
    body: [
      [
        { content: 'Periode Arsip', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 32 } },
        { content: `${snapshot.periodeLabel} (${snapshot.periodeKey})`, styles: { fontStyle: 'bold' } },
        { content: 'Pembuka Buku Berikutnya', styles: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 38 } },
        { content: `${snapshot.tanggalPembukaBerikutnya} (${snapshot.periodeBerikutnyaLabel})`, styles: { fontStyle: 'bold', textColor: [5, 122, 85] } },
      ],
      [
        { content: 'Waktu Tutup / Cetak', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: `${snapshot.tanggalTutupBuku} ${snapshot.jamTutupBuku} WIB (Cetak: ${bundle.tanggalCetakWIB})` },
        { content: 'Total Transaksi Diarsipkan', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: `${bundle.semuaTransaksiBulanIni.length.toLocaleString('id-ID')} Transaksi · ${snapshot.jumlahLogStokOpnameBulanIni} Log Opname` },
      ],
      [
        { content: 'Penanggung Jawab', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: snapshot.ditutupOleh || 'Admin / Kasir Utama' },
        { content: 'Catatan Tutup Buku', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: snapshot.catatanTutupBuku || 'Arsip penutup pembukuan bulanan (non-destruktif)' },
      ],
    ],
  });

  // BAB 1A: RINGKASAN MODAL PEMBUKA BULAN BERIKUTNYA
  let y = drawSectionHeader(
    'BAB 1',
    `RINGKASAN EKSEKUTIF & MODAL PEMBUKA ${snapshot.periodeBerikutnyaLabel}`,
    `Seluruh saldo kas perusahaan, stok & modal hasil bumi, stok barang pasca opname, dan nota suplayer per akhir ${snapshot.periodeLabel} menjadi modal pembuka resmi tanggal ${snapshot.tanggalPembukaBerikutnya}.`
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [6, 95, 70], textColor: 255, fontSize: 7.8, fontStyle: 'bold' },
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['Komponen Aset / Modal Pembuka Bulan Baru', 'Keterangan Ringkas', 'Nilai Akhir (Rp)']],
    body: [
      [
        '1. Total Kas & Bank Fisik Perusahaan',
        `Kas Tunai ${rp(snapshot.modalPembukaKas.saldoKasTunai)} + Bank PT ${rp(snapshot.modalPembukaKas.saldoBankPerusahaan)}`,
        { content: rp(snapshot.ringkasanModalBaru.totalKasPerusahaan), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        '2. Stok & Modal Hasil Bumi Gudang (GWA)',
        `Ready Gudang: ${qtyFmt(snapshot.modalPembukaHasilBumi.totalStokReadyKg)} Kg (${snapshot.modalPembukaHasilBumi.rincianKomoditas.length} komoditas)`,
        { content: rp(snapshot.ringkasanModalBaru.totalModalHasilBumi), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        '3. Stok & Modal Barang Penjualan Toko',
        `${snapshot.modalPembukaStokBarang.totalItemAktif} SKU aktif (${qtyFmt(snapshot.modalPembukaStokBarang.totalQtyFisik)} unit) · Nilai Jual Est. ${rp(snapshot.modalPembukaStokBarang.totalNilaiJualBarang)}`,
        { content: rp(snapshot.ringkasanModalBaru.totalModalStokBarang), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        '4. Total Nilai Barang Keseluruhan (HB + Toko)',
        'Akumulasi Modal Hasil Bumi + Modal Barang Toko (WT, CV WA, Okussa, WK)',
        { content: rp(snapshot.ringkasanModalBaru.totalNilaiBarangKeseluruhan), styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] } },
      ],
      [
        '5. Nota Suplayer / Posisi Bersih Mitra',
        `Piutang Buyer ${rp(snapshot.modalPembukaPiutangHutang.totalPiutangBuyer)} · Piutang Non-Buyer ${rp(snapshot.modalPembukaPiutangHutang.totalPiutangNonBuyer)} · Titipan ${rp(snapshot.modalPembukaPiutangHutang.totalHutangTitipanMitra)}`,
        { content: rp(snapshot.ringkasanModalBaru.notaSuplayer), styles: { halign: 'right', fontStyle: 'bold' } },
      ],
      [
        { content: `TOTAL MODAL KERJA PEMBUKA (${snapshot.tanggalPembukaBerikutnya})`, styles: { fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: 'Kas Perusahaan + Total Nilai Barang + Nota Suplayer (Rumus Layar Monitor)', styles: { fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: rp(snapshot.ringkasanModalBaru.totalModalKerjaPembuka), styles: { halign: 'right', fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
      ],
    ],
  });

  // BAB 1B: PERFORMA SELURUH DIVISI BULAN INI
  y = getLastY(doc, 130) + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Rekap Performa IN / OUT / BARANG / LABA RUGI Seluruh Divisi — ${snapshot.periodeLabel}`, marginX, y);

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.4, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['Divisi', 'Uang Masuk (IN)', 'Uang Keluar (OUT)', 'Nilai Barang Akhir', 'Laba / Rugi (IN - OUT)']],
    body: [
      ...snapshot.rekapDivisi.items.map((d) => [
        `${d.kodeSingkat} — ${d.nama}`,
        { content: rp(d.inNominal), styles: { halign: 'right' as const } },
        { content: rp(d.outNominal), styles: { halign: 'right' as const } },
        { content: d.barangNominal > 0 ? rp(d.barangNominal) : '-', styles: { halign: 'right' as const } },
        {
          content: rp(d.labaRugi),
          styles: {
            halign: 'right' as const,
            fontStyle: 'bold' as const,
            textColor: d.labaRugi < 0 ? ([190, 18, 60] as [number, number, number]) : ([5, 122, 85] as [number, number, number]),
          },
        },
      ]),
      [
        { content: 'TOTAL KONSOLIDASI SEMUA DIVISI', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.rekapDivisi.totalIn), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.rekapDivisi.totalOut), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.rekapDivisi.totalBarang), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.rekapDivisi.totalLabaRugi), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
      ],
    ],
  });

  // Ringkasan Transaksi per Kategori
  y = getLastY(doc, 210) + 6;
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ringkasan Volume Transaksi Per Kategori — ${snapshot.periodeLabel}`, marginX, y);

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.4, fontStyle: 'bold' },
    styles: { fontSize: 7.3, cellPadding: 1.9, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['Kategori Transaksi', 'Jumlah Trx', 'Total Arus Masuk', 'Total Arus Keluar', 'Total Volume Nominal']],
    body: snapshot.ringkasanPerKategori.map((k) => [
      k.label,
      { content: `${k.jumlahTrx.toLocaleString('id-ID')} trx`, styles: { halign: 'right' } },
      { content: k.totalMasuk > 0 ? rp(k.totalMasuk) : '-', styles: { halign: 'right' } },
      { content: k.totalKeluar > 0 ? rp(k.totalKeluar) : '-', styles: { halign: 'right' } },
      { content: rp(k.totalNominal), styles: { halign: 'right', fontStyle: 'bold' } },
    ]),
  });

  // =========================================================================
  // BAB 2: POSISI SALDO KAS & BANK PERUSAHAAN
  // =========================================================================
  y = drawSectionHeader(
    'BAB 2',
    'POSISI SALDO KAS & BANK PERUSAHAAN (MODAL KAS BULAN BARU)',
    `Rincian saldo seluruh rekening perusahaan, rekening titip karyawan, anak perusahaan, dan rekening virtual sistem per akhir ${snapshot.periodeLabel}.`,
    true
  );

  const kategoriRekOrder: Record<string, number> = {
    PERUSAHAAN: 1,
    REKENING_TITIP: 2,
    ANAK_PERUSAHAAN: 3,
    VIRTUAL_SISTEM: 4,
  };
  const kategoriRekLabel: Record<string, string> = {
    PERUSAHAAN: 'Rekening Perusahaan (Fisik)',
    REKENING_TITIP: 'Rekening Titip Karyawan',
    ANAK_PERUSAHAAN: 'Anak Perusahaan',
    VIRTUAL_SISTEM: 'Virtual Sistem (Non-Kas)',
  };
  const sortedRek = [...snapshot.modalPembukaKas.rincianRekening].sort(
    (a, b) => (kategoriRekOrder[a.kategori] || 9) - (kategoriRekOrder[b.kategori] || 9) || a.kode.localeCompare(b.kode)
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7.4, cellPadding: 2, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['Kode', 'Nama Rekening', 'No. Rekening', 'Kategori Akun', 'Saldo Akhir (Rp)']],
    body: [
      ...sortedRek.map((r) => [
        { content: r.kode, styles: { fontStyle: 'bold' as const } },
        r.nama,
        r.nomorRekening || '-',
        kategoriRekLabel[r.kategori] || r.kategori,
        {
          content: rp(r.saldoAkhir),
          styles: {
            halign: 'right' as const,
            fontStyle: r.kategori === 'PERUSAHAAN' ? ('bold' as const) : ('normal' as const),
          },
        },
      ]),
      [
        { content: 'TOTAL KAS & BANK FISIK PERUSAHAAN (MODAL PEMBUKA KAS)', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
        { content: rp(snapshot.modalPembukaKas.totalKasPerusahaan), styles: { halign: 'right', fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
      ],
    ],
  });

  // =========================================================================
  // BAB 3: STOK & MODAL HASIL BUMI GUDANG (GWA)
  // =========================================================================
  y = drawSectionHeader(
    'BAB 3',
    'STOK & NILAI MODAL HASIL BUMI GUDANG (GWA)',
    `Mutasi bulanan hasil bumi (awal bulan, masuk beli, terjual, laba) dan posisi akhir ready gudang beserta harga rata-rata modal sebagai modal pembuka ${snapshot.periodeBerikutnyaLabel}.`
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [120, 53, 15], textColor: 255, fontSize: 7.2, fontStyle: 'bold' },
    styles: { fontSize: 7.1, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [[
      'Kode',
      'Komoditas',
      'Awal (Kg)',
      'Masuk (Kg)',
      'Terjual (Kg)',
      'Omzet Jual',
      'Ready Akhir',
      'Modal/Kg',
      'Nilai Modal Akhir',
    ]],
    body: [
      ...snapshot.modalPembukaHasilBumi.rincianKomoditas.map((k) => [
        k.kode,
        { content: k.nama, styles: { fontStyle: 'bold' as const } },
        { content: qtyFmt(k.stokAwalBulanKg), styles: { halign: 'right' as const } },
        { content: qtyFmt(k.masukBulanIniKg), styles: { halign: 'right' as const } },
        { content: qtyFmt(k.terjualBulanIniKg), styles: { halign: 'right' as const } },
        { content: rp(k.terjualBulanIniOmzet), styles: { halign: 'right' as const } },
        { content: `${qtyFmt(k.stokAkhirReadyKg)} ${k.satuan}`, styles: { halign: 'right' as const, fontStyle: 'bold' as const } },
        { content: rp(k.rataRataModalPerKg), styles: { halign: 'right' as const } },
        { content: rp(k.nilaiModalAkhir), styles: { halign: 'right' as const, fontStyle: 'bold' as const } },
      ]),
      [
        { content: 'TOTAL STOK & MODAL HASIL BUMI READY', colSpan: 6, styles: { fontStyle: 'bold', fillColor: [254, 243, 199] } },
        { content: `${qtyFmt(snapshot.modalPembukaHasilBumi.totalStokReadyKg)} Kg`, styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 243, 199] } },
        { content: '-', styles: { halign: 'right', fillColor: [254, 243, 199] } },
        { content: rp(snapshot.modalPembukaHasilBumi.totalNilaiModalHb), styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 243, 199] } },
      ],
    ],
  });

  // =========================================================================
  // BAB 4: STOK BARANG PENJUALAN & RIWAYAT STOK OPNAME
  // =========================================================================
  y = drawSectionHeader(
    'BAB 4',
    'STOK BARANG PENJUALAN & HASIL STOK OPNAME',
    `Daftar lengkap ${snapshot.modalPembukaStokBarang.totalItemAktif} produk fisik barang toko pasca stok opname akhir ${snapshot.periodeLabel} (WT, CV WA, Okussa, WK) sebagai saldo modal barang pembuka ${snapshot.periodeBerikutnyaLabel}.`,
    true
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.1, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 1.7, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['No', 'Kode', 'Nama Produk', 'Kategori', 'Div', 'Stok Akhir', 'Harga Modal', 'Nilai Modal', 'Nilai Jual']],
    body: [
      ...snapshot.modalPembukaStokBarang.rincianProduk.map((p, idx) => [
        { content: String(idx + 1), styles: { halign: 'center' as const } },
        p.kode,
        p.nama,
        p.kategori,
        p.divisi,
        { content: `${qtyFmt(p.stokAkhir)} ${p.satuan}`, styles: { halign: 'right' as const, fontStyle: 'bold' as const } },
        { content: rp(p.hargaBeli), styles: { halign: 'right' as const } },
        { content: rp(p.nilaiModal), styles: { halign: 'right' as const, fontStyle: 'bold' as const } },
        { content: rp(p.nilaiJual), styles: { halign: 'right' as const } },
      ]),
      [
        { content: 'TOTAL PERSEDIAAN BARANG TOKO (MODAL PEMBUKA)', colSpan: 5, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: qtyFmt(snapshot.modalPembukaStokBarang.totalQtyFisik), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: '-', styles: { halign: 'right', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.modalPembukaStokBarang.totalNilaiModalBarang), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.modalPembukaStokBarang.totalNilaiJualBarang), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
      ],
    ],
  });

  if (bundle.riwayatStokOpnameBulanIni.length > 0) {
    y = getLastY(doc, 120) + 6;
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`Riwayat Audit / Penyesuaian Stok Opname Bulan ${snapshot.periodeLabel} (${bundle.riwayatStokOpnameBulanIni.length} catatan)`, marginX, y);

    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7.1 },
      styles: { fontSize: 7, cellPadding: 1.7, lineColor: [203, 213, 225], lineWidth: 0.2 },
      head: [['Tanggal', 'Produk', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Petugas & Keterangan']],
      body: bundle.riwayatStokOpnameBulanIni.map((op) => [
        `${op.tanggal} ${op.jam || ''}`.trim(),
        `${op.kodeProduk} - ${op.namaProduk}`,
        { content: qtyFmt(op.stokSistemSebelum), styles: { halign: 'right' } },
        { content: qtyFmt(op.stokFisikRiil), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: `${op.selisihVsSistem > 0 ? '+' : ''}${qtyFmt(op.selisihVsSistem)}`, styles: { halign: 'right', fontStyle: 'bold' } },
        `${op.petugas || 'Admin'}${op.catatan ? ` · ${op.catatan}` : ''}`,
      ]),
    });
  }

  // =========================================================================
  // BAB 5: REKAP GAJI & UPAH KARYAWAN
  // =========================================================================
  y = drawSectionHeader(
    'BAB 5',
    'REKAP GAJI & UPAH KARYAWAN BULAN INI',
    `Akumulasi hak upah harian & bulanan seluruh karyawan aktif selama ${snapshot.periodeLabel} serta riwayat slip penggajian tercairkan.`,
    true
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 7.3, fontStyle: 'bold' },
    styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['No', 'Nama Karyawan', 'Jabatan', 'Gaji Harian', 'Gaji Bulanan', 'Total Hak Upah']],
    body: [
      ...snapshot.rekapGaji.items.map((g, idx) => [
        { content: String(idx + 1), styles: { halign: 'center' as const } },
        { content: g.nama, styles: { fontStyle: 'bold' as const } },
        g.jabatan || '-',
        { content: g.gajiHarian > 0 ? rp(g.gajiHarian) : '-', styles: { halign: 'right' as const } },
        { content: g.gajiBulanan > 0 ? rp(g.gajiBulanan) : '-', styles: { halign: 'right' as const } },
        { content: rp(g.total), styles: { halign: 'right' as const, fontStyle: 'bold' as const } },
      ]),
      [
        { content: 'TOTAL GAJI & UPAH KARYAWAN', colSpan: 3, styles: { fontStyle: 'bold', fillColor: [239, 246, 255] } },
        { content: rp(snapshot.rekapGaji.subTotGajiHarian), styles: { halign: 'right', fontStyle: 'bold', fillColor: [239, 246, 255] } },
        { content: rp(snapshot.rekapGaji.subTotGajiBulanan), styles: { halign: 'right', fontStyle: 'bold', fillColor: [239, 246, 255] } },
        { content: rp(snapshot.rekapGaji.totalGaji), styles: { halign: 'right', fontStyle: 'bold', fillColor: [239, 246, 255] } },
      ],
    ],
  });

  if (bundle.penggajianBulanIni.length > 0) {
    y = getLastY(doc, 120) + 6;
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`Rincian Slip Penggajian Tercairkan Bulan ${snapshot.periodeLabel} (${bundle.penggajianBulanIni.length} slip)`, marginX, y);

    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7 },
      styles: { fontSize: 6.9, cellPadding: 1.6, lineColor: [203, 213, 225], lineWidth: 0.2 },
      head: [['Tanggal', 'No. Slip', 'Karyawan', 'Divisi', 'Gaji Kotor', 'Pot. Bon', 'Dibayar Bersih', 'Rek']],
      body: bundle.penggajianBulanIni.map((sl) => [
        sl.tanggal,
        sl.slipNomor || sl.id,
        sl.namaKaryawan,
        sl.divisi || '-',
        { content: rp(sl.totalGajiKotor), styles: { halign: 'right' } },
        { content: sl.potonganKasbon > 0 ? rp(sl.potonganKasbon) : '-', styles: { halign: 'right' } },
        { content: rp(sl.gajiBersihDibayar), styles: { halign: 'right', fontStyle: 'bold' } },
        sl.rekeningSumber || '-',
      ]),
    });
  }

  // =========================================================================
  // BAB 6: REKAP PENGELUARAN OPERASIONAL & INVENTARIS
  // =========================================================================
  y = drawSectionHeader(
    'BAB 6',
    'REKAP PENGELUARAN OPERASIONAL & INVENTARIS',
    `Akumulasi pengeluaran per item inventaris/armada (Hijau) dan biaya operasional biasa (Oranye) selama ${snapshot.periodeLabel}.`
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [154, 52, 18], textColor: 255, fontSize: 7.3, fontStyle: 'bold' },
    styles: { fontSize: 7.1, cellPadding: 1.8, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['No', 'Nama Item / Unit Armada', 'Kelompok', 'Jml Trx', 'Total Nominal (Rp)']],
    body: [
      ...snapshot.rekapPengeluaran.items.map((p) => [
        { content: String(p.no), styles: { halign: 'center' as const } },
        p.nama,
        p.kelompok === 'INVENTARIS' ? 'INVENTARIS' : 'OPERASIONAL',
        { content: String(p.jumlahTrx), styles: { halign: 'right' as const } },
        { content: p.nominal > 0 ? rp(p.nominal) : '-', styles: { halign: 'right' as const, fontStyle: p.nominal > 0 ? ('bold' as const) : ('normal' as const) } },
      ]),
      [
        { content: 'SUBTOTAL INVENTARIS', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [236, 253, 245] } },
        { content: rp(snapshot.rekapPengeluaran.totalInventaris), styles: { halign: 'right', fontStyle: 'bold', fillColor: [236, 253, 245] } },
      ],
      [
        { content: 'SUBTOTAL PENGELUARAN BIASA', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [255, 247, 237] } },
        { content: rp(snapshot.rekapPengeluaran.totalBiasa), styles: { halign: 'right', fontStyle: 'bold', fillColor: [255, 247, 237] } },
      ],
      [
        { content: 'TOTAL PENGELUARAN + TOTAL GAJI (TOT KELUAR GABUNGAN)', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [254, 226, 226], textColor: [153, 27, 27] } },
        { content: rp(snapshot.totalKeluarGabungan), styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 226, 226], textColor: [153, 27, 27] } },
      ],
    ],
  });

  // =========================================================================
  // BAB 7: POSISI AKHIR PIUTANG & TITIPAN MITRA (BUYER VS NON-BUYER)
  // =========================================================================
  y = drawSectionHeader(
    'BAB 7',
    'POSISI AKHIR PIUTANG BUYER, PIUTANG MITRA & TITIPAN',
    `Saldo aktif piutang penjualan hasil bumi (Mitra Buyer), kasbon mitra tani/pelanggan, serta saldo titipan hasil bumi yang dibawa ke ${snapshot.periodeBerikutnyaLabel}.`,
    true
  );

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 1.7, lineColor: [203, 213, 225], lineWidth: 0.2 },
    head: [['No', 'Nama Mitra', 'Status / Peran', 'Piutang Kotor', 'Saldo Titipan', 'Piutang Bersih', 'Titipan Bersih']],
    body: [
      ...snapshot.modalPembukaPiutangHutang.rincianMitra.map((m, idx) => [
        { content: String(idx + 1), styles: { halign: 'center' as const } },
        { content: `${m.nama} (${m.kode})`, styles: { fontStyle: m.isBuyer ? ('bold' as const) : ('normal' as const) } },
        m.isBuyer ? 'MITRA BUYER' : m.role,
        { content: m.piutangKotor > 0 ? rp(m.piutangKotor) : '-', styles: { halign: 'right' as const } },
        { content: m.saldoTitipan > 0 ? rp(m.saldoTitipan) : '-', styles: { halign: 'right' as const } },
        {
          content: m.piutangBersih > 0 ? rp(m.piutangBersih) : '-',
          styles: { halign: 'right' as const, fontStyle: m.piutangBersih > 0 ? ('bold' as const) : ('normal' as const), textColor: m.piutangBersih > 0 ? ([180, 83, 9] as [number, number, number]) : ([100, 116, 139] as [number, number, number]) },
        },
        {
          content: m.titipanBersih > 0 ? rp(m.titipanBersih) : '-',
          styles: { halign: 'right' as const, fontStyle: m.titipanBersih > 0 ? ('bold' as const) : ('normal' as const), textColor: m.titipanBersih > 0 ? ([3, 105, 161] as [number, number, number]) : ([100, 116, 139] as [number, number, number]) },
        },
      ]),
      [
        { content: 'RINGKASAN: PIUTANG BUYER / PIUTANG NON-BUYER / TITIPAN (TIT01)', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.modalPembukaPiutangHutang.totalHutangTitipanMitra), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.modalPembukaPiutangHutang.totalPiutangBuyer + snapshot.modalPembukaPiutangHutang.totalPiutangNonBuyer), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: rp(snapshot.modalPembukaPiutangHutang.notaSuplayer), styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
      ],
    ],
  });

  // =========================================================================
  // BAB 8: PENJUALAN HASIL BUMI & INVOICE SURAT JALAN BULAN INI
  // =========================================================================
  y = drawSectionHeader(
    'BAB 8',
    'BUKU PENJUALAN HASIL BUMI & INVOICE SURAT JALAN',
    `Seluruh nota pengiriman/penjualan hasil bumi ke buyer (${bundle.penjualanHasilBumiBulanIni.length} nota) dan Invoice Surat Jalan (${bundle.suratJalanBulanIni.length} dokumen) pada ${snapshot.periodeLabel}.`
  );

  if (bundle.penjualanHasilBumiBulanIni.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [6, 95, 70], textColor: 255, fontSize: 7.1, fontStyle: 'bold' },
      styles: { fontSize: 6.9, cellPadding: 1.6, lineColor: [203, 213, 225], lineWidth: 0.2 },
      head: [['Tanggal', 'No. Nota', 'Buyer / Mitra', 'Komoditas', 'Berat (Kg)', 'Harga/Kg', 'Total / Realisasi', 'Status']],
      body: bundle.penjualanHasilBumiBulanIni.map((j) => {
        const realisasi =
          j.metodePembayaran === 'BELUM_PUTUS_HARGA'
            ? Number(j.nominalUangMasukTerkumpul) || 0
            : Number(j.totalNominal) || 0;
        return [
          j.tanggal,
          j.noPenjualan,
          j.namaMitra || '-',
          j.komoditasNama,
          { content: qtyFmt(j.beratBersih), styles: { halign: 'right' } },
          { content: rp(j.hargaJualPerKg), styles: { halign: 'right' } },
          { content: rp(realisasi), styles: { halign: 'right', fontStyle: 'bold' } },
          `${j.metodePembayaran} · ${j.statusPembayaran}`,
        ];
      }),
    });
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Tidak ada transaksi penjualan hasil bumi pada periode ${snapshot.periodeLabel}.`, marginX, y + 3);
  }

  if (bundle.suratJalanBulanIni.length > 0) {
    y = getLastY(doc, y + 8) + 6;
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`Daftar Invoice Surat Jalan Bulan ${snapshot.periodeLabel} (${bundle.suratJalanBulanIni.length} invoice)`, marginX, y);

    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], textColor: 255, fontSize: 7 },
      styles: { fontSize: 6.9, cellPadding: 1.6, lineColor: [203, 213, 225], lineWidth: 0.2 },
      head: [['Tanggal', 'No. Invoice', 'Mitra', 'Buyer / Tujuan', 'Komoditas', 'Netto (Kg)', 'Total Nilai', 'Status']],
      body: bundle.suratJalanBulanIni.map((sj) => [
        sj.tanggal,
        sj.noInvoice,
        sj.namaMitra || '-',
        sj.rekapCtrNoKontrak || sj.platTruk || '-',
        sj.komoditasNama || '-',
        { content: qtyFmt(sj.tonaseAkhirKg || 0), styles: { halign: 'right' } },
        { content: rp(sj.totalPenjualanBuyer || 0), styles: { halign: 'right', fontStyle: 'bold' } },
        sj.statusPembayaranMitra || '-',
      ]),
    });
  }

  // =========================================================================
  // BAB 9: BUKU BESAR JURNAL SELURUH TRANSAKSI BULAN INI (100% LENGKAP)
  // =========================================================================
  y = drawSectionHeader(
    'BAB 9',
    `BUKU BESAR JURNAL SELURUH TRANSAKSI — ${snapshot.periodeLabel}`,
    `Catatan kronologis 100% lengkap seluruh ${bundle.semuaTransaksiBulanIni.length.toLocaleString('id-ID')} transaksi bulan ${snapshot.periodeLabel} untuk arsip fisik permanen (otomatis multi-halaman).`,
    true
  );

  let totalJurnalMasuk = 0;
  let totalJurnalKeluar = 0;
  const jurnalRows = bundle.semuaTransaksiBulanIni.map((tx, idx) => {
    const nom = Math.round(Number(tx.nominal) || 0);
    const isMasuk = tx.arusUang === 'MASUK';
    const isKeluar = tx.arusUang === 'KELUAR';
    if (isMasuk) totalJurnalMasuk += nom;
    if (isKeluar) totalJurnalKeluar += nom;
    const ket = [tx.pihakTerkait, tx.deskripsi].filter(Boolean).join(' — ');
    return [
      { content: String(idx + 1), styles: { halign: 'center' as const } },
      `${tx.tanggal}\n${(tx.jam || '').slice(0, 5)}`,
      tx.id,
      tx.jenisLabel || tx.jenis,
      ket.length > 95 ? `${ket.slice(0, 92)}...` : ket || '-',
      tx.divisi || '-',
      tx.rekening || '-',
      { content: isMasuk ? rp(nom) : '-', styles: { halign: 'right' as const, textColor: isMasuk ? ([5, 122, 85] as [number, number, number]) : ([148, 163, 184] as [number, number, number]) } },
      { content: isKeluar ? rp(nom) : !isMasuk ? rp(nom) : '-', styles: { halign: 'right' as const, textColor: isKeluar ? ([190, 18, 60] as [number, number, number]) : ([71, 85, 105] as [number, number, number]) } },
    ];
  });

  if (jurnalRows.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      showHead: 'everyPage',
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 6.6, fontStyle: 'bold' },
      styles: { fontSize: 6.3, cellPadding: 1.4, lineColor: [203, 213, 225], lineWidth: 0.18, overflow: 'linebreak' },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 16 },
        2: { cellWidth: 23 },
        3: { cellWidth: 22 },
        4: { cellWidth: 46 },
        5: { cellWidth: 16 },
        6: { cellWidth: 14 },
        7: { cellWidth: 21 },
        8: { cellWidth: 22 },
      },
      head: [['No', 'Tgl/Jam', 'No. Nota/Ref', 'Kategori', 'Pihak Terkait & Keterangan', 'Divisi', 'Rek', 'Masuk (+)', 'Keluar / Mutasi']],
      body: [
        ...jurnalRows,
        [
          { content: `GRAND TOTAL (${bundle.semuaTransaksiBulanIni.length.toLocaleString('id-ID')} TRANSAKSI)`, colSpan: 7, styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
          { content: rp(totalJurnalMasuk), styles: { halign: 'right', fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
          { content: rp(totalJurnalKeluar), styles: { halign: 'right', fontStyle: 'bold', fillColor: [254, 242, 242], textColor: [153, 27, 27] } },
        ],
      ],
    });
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Belum ada transaksi tercatat pada periode ${snapshot.periodeLabel}.`, marginX, y + 4);
  }

  // =========================================================================
  // BAB 10: LEMBAR PENGESAHAN TUTUP BUKU BULANAN
  // =========================================================================
  y = getLastY(doc, 100) + 12;
  if (y > pageHeight - 58) {
    doc.addPage();
    y = 20;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentWidth, 44, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`PENGESAHAN ARSIP TUTUP BUKU BULANAN — ${snapshot.periodeLabel}`, marginX + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Dokumen ini merupakan arsip pembukuan lengkap periode ${snapshot.periodeLabel} yang menjadi dasar Modal Pembuka tanggal ${snapshot.tanggalPembukaBerikutnya} (${snapshot.periodeBerikutnyaLabel}).`,
    marginX + 4,
    y + 11.5
  );

  const colW = contentWidth / 3;
  const sigY = y + 19;
  const sigBlocks = [
    { role: 'Disiapkan Oleh (Kasir / Admin)', name: options?.namaStafKeuangan || snapshot.ditutupOleh || '( _____________________ )' },
    { role: 'Diperiksa Oleh (Audit / Keuangan)', name: options?.namaPemeriksaAudit || '( _____________________ )' },
    { role: 'Disetujui Oleh (Pimpinan / Owner)', name: options?.namaPimpinan || '( _____________________ )' },
  ];

  sigBlocks.forEach((sb, idx) => {
    const cx = marginX + colW * idx + colW / 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text(sb.role, cx, sigY, { align: 'center' });

    doc.setDrawColor(148, 163, 184);
    doc.line(cx - 24, sigY + 17, cx + 24, sigY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sb.name, cx, sigY + 21.5, { align: 'center' });
  });

  // =========================================================================
  // RUNNING HEADER & FOOTER NOMOR HALAMAN ("Halaman X dari Y") DI SEMUA LEMBAR
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (p > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${companyName} — ARSIP TUTUP BUKU ${snapshot.periodeLabel}`, marginX, 8.5);
      doc.setFont('helvetica', 'normal');
      doc.text(`Dicetak: ${bundle.tanggalCetakWIB} ${bundle.jamCetakWIB} WIB`, pageWidth - marginX, 8.5, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 10.5, pageWidth - marginX, 10.5);
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Arsip Tutup Buku ${snapshot.periodeLabel} · ID: ${snapshot.id} · Non-Destruktif`,
      marginX,
      pageHeight - 6
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 6, { align: 'right' });
  }

  const safeSlug = snapshot.periodeLabel.replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');
  const fileName = `ARSIP_TUTUP_BUKU_${safeSlug}_${snapshot.periodeKey}.pdf`;
  doc.save(fileName);

  return {
    fileName,
    totalPages,
    totalTransactions: bundle.semuaTransaksiBulanIni.length,
  };
}
