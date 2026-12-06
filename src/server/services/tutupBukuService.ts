import { dbManager, getWIBDateTime } from '../db.ts';
import {
  isProdukTanpaStok,
  sortTransactionsByDateAsc,
  type ArsipTutupBukuBulanan,
  type ArsipTutupBukuLengkapBundle,
  type KategoriRekening,
  type TutupBukuDivisiRow,
  type TutupBukuGajiRow,
  type TutupBukuKomoditasHbRow,
  type TutupBukuMitraSaldoRow,
  type TutupBukuPengeluaranRow,
  type TutupBukuRekeningRow,
  type TutupBukuRingkasanKategoriTrx,
  type TutupBukuStokBarangRow,
} from '../types.ts';
import { normalizeDateToDmy } from '../../utils/format.ts';
import { TransactionService } from './transactionService.ts';
import { getBillboardRekapEksekutif } from './billboardRekapService.ts';

const NAMA_BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const KATEGORI_TRX_LABELS: Record<string, string> = {
  PENJUALAN: 'Penjualan Barang Toko',
  PENJUALAN_HASIL_BUMI: 'Penjualan Hasil Bumi (Gudang)',
  PEMBELIAN_HASIL_BUMI: 'Pembelian Hasil Bumi (Timbangan)',
  PEMBELIAN_BARANG: 'Pembelian / Kulakan Stok Toko',
  KASBON_UANG: 'Kasbon Uang Mitra / Karyawan',
  BAYAR_BON: 'Pelunasan Bon / Piutang Mitra',
  PENCAIRAN_TITIPAN: 'Pembayaran / Pencairan Titipan Mitra',
  PENGELUARAN_DIVISI: 'Pengeluaran Operasional & Inventaris',
  UANG_MASUK: 'Uang Masuk & Realisasi Jual HB',
  TRANSFER_REKENING: 'Transfer / Mutasi Antar Rekening',
  UPAH_HARIAN: 'Upah Harian / Borongan Karyawan',
  PENGGAJIAN: 'Pembayaran Gaji & Upah Karyawan',
  BRILINK: 'Transaksi Agen BRILink',
  NOTA_SILANG: 'Nota Silang / Perjumpaan Saldo',
  SURAT_JALAN_BAYAR_MITRA: 'Pembayaran Mitra Surat Jalan',
};

function parseDateDDMMYYYY(tanggal?: string): { hari: number; bulan: number; tahun: number } | null {
  const norm = normalizeDateToDmy(tanggal, tanggal);
  const parts = String(norm || '').trim().split('/');
  if (parts.length !== 3) return null;
  const hari = Number(parts[0]);
  const bulan = Number(parts[1]);
  const tahun = Number(parts[2]);
  if (!hari || !bulan || !tahun || bulan < 1 || bulan > 12 || tahun < 2000) return null;
  return { hari, bulan, tahun };
}

function makePeriodeKey(tahun: number, bulan: number): string {
  return `${tahun}-${String(bulan).padStart(2, '0')}`;
}

function getNextPeriod(tahun: number, bulan: number): { tahun: number; bulan: number } {
  if (bulan >= 12) return { tahun: tahun + 1, bulan: 1 };
  return { tahun, bulan: bulan + 1 };
}

function normalizeText(s?: string): string {
  return String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
}

function classifyProductDivision(
  kategori?: string,
  nama?: string,
  kode?: string
): 'OKUSSA' | 'CVWA' | 'WT' | 'WK' {
  const kat = normalizeText(kategori);
  const nm = normalizeText(nama);
  const kd = normalizeText(kode);

  if (
    kat === 'OKUSSA' ||
    kat.includes('OKUSSA') ||
    nm.includes('OKUSSA') ||
    nm.includes('ROSTING') ||
    nm.includes('ROASTING') ||
    nm.includes('BUBUK KOPI') ||
    nm.includes('LANANG') ||
    nm.includes('ROBUSTA') ||
    kd.startsWith('OKU')
  ) {
    return 'OKUSSA';
  }
  if (
    kat === 'SOLAR' ||
    kat === 'BBM' ||
    kat.includes('TRANSPORT') ||
    kat.includes('SPAREPART') ||
    /\bSOLAR\b/.test(nm)
  ) {
    return 'WT';
  }
  if (
    kat === 'SAPROTAN' ||
    kat === 'PUPUK' ||
    kat.includes('CV WA') ||
    kat.includes('CV WIJAYA') ||
    kat.includes('PESTISIDA') ||
    kat.includes('HERBISIDA') ||
    /\b(UREA|NPK|PHONSKA|TSP|SP36|KCL|PUPUK|ROUNDUP|GRAMOXONE)\b/.test(nm)
  ) {
    return 'CVWA';
  }
  return 'WK';
}

function resolveRekeningKategori(r: {
  kode: string;
  kategori?: KategoriRekening;
  isVirtual?: boolean;
  isRekeningTitip?: boolean;
  isAnakPerusahaan?: boolean;
}): KategoriRekening {
  if (r.isRekeningTitip || r.kategori === 'REKENING_TITIP') return 'REKENING_TITIP';
  if (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO') {
    return 'ANAK_PERUSAHAAN';
  }
  if (
    r.isVirtual ||
    r.kategori === 'VIRTUAL_SISTEM' ||
    r.kode === 'BER01' ||
    r.kode === 'BON01' ||
    r.kode === 'TIT01' ||
    r.kode === 'SINKRON'
  ) {
    return 'VIRTUAL_SISTEM';
  }
  if (r.kategori === 'OPERASIONAL_DIVISI' || r.kode.startsWith('REK-') || r.kode.startsWith('DIV-')) {
    return 'OPERASIONAL_DIVISI';
  }
  return 'PERUSAHAAN';
}

/**
 * Membangun snapshot lengkap posisi akhir bulan (berdasarkan data live ERP untuk periode bulan/tahun).
 * Non-destruktif: hanya membaca & menyusun rekap untuk preview maupun arsip resmi tutup buku.
 */
export function buildLiveTutupBukuSnapshot(params: {
  bulan: number;
  tahun: number;
  ditutupOleh?: string;
  catatanTutupBuku?: string;
  sudahStokOpname?: boolean;
}): ArsipTutupBukuBulanan {
  dbManager.synchronizeDivisiAccounts();
  const db = dbManager.get();
  const wib = getWIBDateTime();

  const bulan = Math.min(12, Math.max(1, Math.round(Number(params.bulan) || 1)));
  const tahun = Math.max(2020, Math.round(Number(params.tahun) || 2026));
  const periodeKey = makePeriodeKey(tahun, bulan);
  const next = getNextPeriod(tahun, bulan);
  const periodeBerikutnyaKey = makePeriodeKey(next.tahun, next.bulan);
  const periodeLabel = `${(NAMA_BULAN_ID[bulan - 1] || String(bulan)).toUpperCase()} ${tahun}`;
  const periodeBerikutnyaLabel = `${(NAMA_BULAN_ID[next.bulan - 1] || String(next.bulan)).toUpperCase()} ${next.tahun}`;
  const tanggalPembukaBerikutnya = `01/${String(next.bulan).padStart(2, '0')}/${next.tahun}`;

  const matchesPeriod = (tgl?: string): boolean => {
    const p = parseDateDDMMYYYY(tgl);
    if (!p) return false;
    return p.bulan === bulan && p.tahun === tahun;
  };

  // Tarik rekap resmi Layar Monitor (pakai forceLive agar saat proses Tutup Buku mengambil posisi real-time terbaru pasca opname)
  const rekapEksekutif = getBillboardRekapEksekutif({
    periode: 'BULAN',
    bulan,
    tahun,
    forceLive: true,
  });

  // 1. MODAL PEMBUKA KAS & BANK PERUSAHAAN
  const rincianRekening: TutupBukuRekeningRow[] = (db.rekening || [])
    .filter((r) => r.status === 'AKTIF')
    .map((r) => ({
      kode: r.kode,
      nama: r.nama,
      nomorRekening: r.nomorRekening || '-',
      kategori: resolveRekeningKategori(r),
      saldoAkhir: Math.round(Number(r.saldoSaatIni) || 0),
    }))
    .filter((r) => r.kategori !== 'OPERASIONAL_DIVISI');

  const rekeningPerusahaanRows = rincianRekening.filter((r) => r.kategori === 'PERUSAHAAN');
  const saldoKasTunai = rekeningPerusahaanRows
    .filter((r) => r.kode === 'KAS01')
    .reduce((s, r) => s + r.saldoAkhir, 0);
  const saldoBankPerusahaan = rekeningPerusahaanRows
    .filter((r) => r.kode !== 'KAS01')
    .reduce((s, r) => s + r.saldoAkhir, 0);
  const totalKasPerusahaan = saldoKasTunai + saldoBankPerusahaan;
  const totalKasTitipKaryawan = rincianRekening
    .filter((r) => r.kategori === 'REKENING_TITIP')
    .reduce((s, r) => s + r.saldoAkhir, 0);
  const totalSaldoAnakPerusahaan = rincianRekening
    .filter((r) => r.kategori === 'ANAK_PERUSAHAAN')
    .reduce((s, r) => s + r.saldoAkhir, 0);

  // 2. MODAL PEMBUKA HASIL BUMI (GWA)
  const ringkasanHb = TransactionService.getRingkasanStokHasilBumiBulanan({ bulan, tahun });
  const rincianKomoditas: TutupBukuKomoditasHbRow[] = (ringkasanHb.komoditasItems || []).map((k) => ({
    kode: k.kode,
    nama: k.nama,
    satuan: k.satuan || 'Kg',
    stokAwalBulanKg: Math.round((Number(k.stokAwalBulanKg) || 0) * 100) / 100,
    masukBulanIniKg: Math.round((Number(k.masukBulanIniKg) || 0) * 100) / 100,
    masukBulanIniNominal: Math.round(Number(k.masukBulanIniNominal) || 0),
    terjualBulanIniKg: Math.round((Number(k.terjualBulanIniKg) || 0) * 100) / 100,
    terjualBulanIniOmzet: Math.round(Number(k.terjualBulanIniOmzet) || 0),
    labaBulanIni: Math.round(Number(k.labaBulanIni) || 0),
    stokAkhirReadyKg: Math.round((Number(k.readyGudangSaatIniKg) || 0) * 100) / 100,
    rataRataModalPerKg: Math.round(Number(k.rataRataModalGudangPerKg) || 0),
    nilaiModalAkhir: Math.round(Number(k.nilaiModalReadyGudang) || 0),
  }));

  // Sertakan Kopi Jalan jika ada dan tidak masuk ringkasanHb
  const kopiJalanHb = (db.stokHasilBumi || []).find(
    (h) => h.kode === 'HB-01B' || normalizeText(h.nama).includes('KOPI JALAN')
  );
  if (kopiJalanHb && !rincianKomoditas.some((k) => k.kode === kopiJalanHb.kode)) {
    const qty = Math.round((Number(kopiJalanHb.stok) || 0) * 100) / 100;
    const hrg = Math.round(Number(kopiJalanHb.hargaBeliStandar) || 0);
    rincianKomoditas.push({
      kode: kopiJalanHb.kode,
      nama: kopiJalanHb.nama,
      satuan: kopiJalanHb.satuan || 'Kg',
      stokAwalBulanKg: qty,
      masukBulanIniKg: 0,
      masukBulanIniNominal: 0,
      terjualBulanIniKg: 0,
      terjualBulanIniOmzet: 0,
      labaBulanIni: 0,
      stokAkhirReadyKg: qty,
      rataRataModalPerKg: hrg,
      nilaiModalAkhir: Math.round(qty * hrg),
    });
  }

  const totalStokReadyKg =
    Math.round(rincianKomoditas.reduce((s, k) => s + k.stokAkhirReadyKg, 0) * 100) / 100;
  const totalNilaiModalHb = rincianKomoditas.reduce((s, k) => s + k.nilaiModalAkhir, 0);

  // 3. MODAL PEMBUKA STOK BARANG TOKO (PASCA STOK OPNAME)
  const produkByKode = new Map((db.produk || []).map((p) => [String(p.kode || '').toUpperCase(), p]));
  const seenKodes = new Set<string>();
  const rincianProduk: TutupBukuStokBarangRow[] = [];

  for (const sb of db.stokBarang || []) {
    const key = String(sb.kode || '').toUpperCase();
    const prd = produkByKode.get(key);
    if (isProdukTanpaStok(prd || sb, db.kategoriProduk)) continue;
    seenKodes.add(key);

    const stokAkhir = Math.round((Number(sb.stok) || 0) * 100) / 100;
    const hargaBeli = Math.round(Number(prd?.hargaBeli) || Number(prd?.hargaJual) || 0);
    const hargaJual = Math.round(Number(prd?.hargaJual) || hargaBeli);
    const nama = prd?.nama || sb.namaProduk || sb.kode;
    const kategori = prd?.kategori || sb.kategori || 'UMUM';
    const divisi = classifyProductDivision(kategori, nama, sb.kode);
    rincianProduk.push({
      kode: sb.kode,
      nama,
      kategori,
      satuan: prd?.satuan || sb.satuan || 'Unit',
      divisi,
      stokAkhir,
      hargaBeli,
      hargaJual,
      nilaiModal: Math.round(Math.max(0, stokAkhir) * hargaBeli),
      nilaiJual: Math.round(Math.max(0, stokAkhir) * hargaJual),
    });
  }

  for (const prd of db.produk || []) {
    const key = String(prd.kode || '').toUpperCase();
    if (seenKodes.has(key)) continue;
    if (isProdukTanpaStok(prd, db.kategoriProduk)) continue;
    const hargaBeli = Math.round(Number(prd.hargaBeli) || Number(prd.hargaJual) || 0);
    const hargaJual = Math.round(Number(prd.hargaJual) || hargaBeli);
    const kategori = prd.kategori || 'UMUM';
    const divisi = classifyProductDivision(kategori, prd.nama, prd.kode);
    rincianProduk.push({
      kode: prd.kode,
      nama: prd.nama,
      kategori,
      satuan: prd.satuan || 'Unit',
      divisi,
      stokAkhir: 0,
      hargaBeli,
      hargaJual,
      nilaiModal: 0,
      nilaiJual: 0,
    });
  }

  rincianProduk.sort((a, b) => {
    if (a.kategori !== b.kategori) return a.kategori.localeCompare(b.kategori);
    return a.nama.localeCompare(b.nama);
  });

  const perDivisiNilai = {
    wt: rincianProduk.filter((p) => p.divisi === 'WT').reduce((s, p) => s + p.nilaiModal, 0),
    cvWa: rincianProduk.filter((p) => p.divisi === 'CVWA').reduce((s, p) => s + p.nilaiModal, 0),
    okussa: rincianProduk.filter((p) => p.divisi === 'OKUSSA').reduce((s, p) => s + p.nilaiModal, 0),
    wk: rincianProduk.filter((p) => p.divisi === 'WK').reduce((s, p) => s + p.nilaiModal, 0),
  };
  const totalNilaiModalBarang = rincianProduk.reduce((s, p) => s + p.nilaiModal, 0);
  const totalNilaiJualBarang = rincianProduk.reduce((s, p) => s + p.nilaiJual, 0);
  const totalQtyFisik = Math.round(rincianProduk.reduce((s, p) => s + Math.max(0, p.stokAkhir), 0) * 100) / 100;

  // 4. PIUTANG & TITIPAN MITRA (BUYER VS NON-BUYER)
  const rekapMitra = TransactionService.getRekapMasterMitra();
  const mitraById = new Map((db.mitra || []).map((m) => [m.id, m]));
  const rincianMitra: TutupBukuMitraSaldoRow[] = (rekapMitra.items || [])
    .map((item) => {
      const m = mitraById.get(item.id);
      const role = m?.role || item.role || 'MITRA_TANI';
      const isBuyer = Boolean(item.isMitraBuyer || role === 'MITRA_BUYER');
      const piutangKotor = Math.round(Number(item.totalBonMitra) || 0);
      const saldoTitipan = Math.round(Number(item.totalHutangTitipPanen) || 0);
      const piutangBersih = Math.max(0, piutangKotor - saldoTitipan);
      const titipanBersih = Math.max(0, saldoTitipan - piutangKotor);
      return {
        id: item.id,
        kode: item.kode || m?.kode || item.id,
        nama: item.nama,
        role,
        isBuyer,
        piutangKotor,
        saldoTitipan,
        piutangBersih,
        titipanBersih,
      };
    })
    .filter((r) => r.piutangKotor > 0 || r.saldoTitipan > 0)
    .sort((a, b) => {
      if (a.isBuyer !== b.isBuyer) return a.isBuyer ? -1 : 1;
      return b.piutangBersih - b.titipanBersih - (a.piutangBersih - a.titipanBersih);
    });

  const totalPiutangBuyer = rincianMitra
    .filter((m) => m.isBuyer)
    .reduce((s, m) => s + m.piutangBersih, 0);
  const totalPiutangNonBuyer = rincianMitra
    .filter((m) => !m.isBuyer)
    .reduce((s, m) => s + m.piutangBersih, 0);
  const bon01Acc = (db.rekening || []).find((r) => r.kode === 'BON01');
  const tit01Acc = (db.rekening || []).find((r) => r.kode === 'TIT01');
  const totalPiutangMitra = Math.round(Number(bon01Acc?.saldoSaatIni) || totalPiutangBuyer + totalPiutangNonBuyer);
  const totalHutangTitipanMitra = Math.round(Number(tit01Acc?.saldoSaatIni) || 0);
  const notaSuplayer = Math.round(Number(rekapMitra.totalRekeningMitraNotaSupplier) || 0);
  const totalKasbonUangAktif = (db.kasbonUang || [])
    .filter((k) => k.status !== 'LUNAS')
    .reduce((s, k) => s + Math.max(0, Number(k.sisaKasbon) || 0), 0);

  const totalNilaiBarangKeseluruhan = totalNilaiModalHb + totalNilaiModalBarang;
  const totalModalKerjaPembuka = totalKasPerusahaan + totalNilaiBarangKeseluruhan + notaSuplayer;

  // 5. PERFORMA BULANAN (DIVISI, GAJI, PENGELUARAN, RINGKASAN TRANSAKSI)
  const divisiRows: TutupBukuDivisiRow[] = (rekapEksekutif.divisiMatrix || []).map((d) => ({
    idDivisi: d.idDivisi,
    kodeSingkat: d.kodeSingkat,
    nama: d.nama,
    themeKey: d.themeKey,
    inNominal: d.inNominal,
    outNominal: d.outNominal,
    barangNominal: d.barangNominal,
    labaRugi: d.labaRugi,
  }));

  const gajiRows: TutupBukuGajiRow[] = (rekapEksekutif.gajiList || []).map((g) => ({
    id: g.id,
    nama: g.nama,
    jabatan: g.jabatan,
    gajiHarian: g.gajiHarian,
    gajiBulanan: g.gajiBulanan,
    total: g.total,
  }));

  const pengeluaranRows: TutupBukuPengeluaranRow[] = (rekapEksekutif.pengeluaranList || []).map((p) => ({
    no: p.no,
    kode: p.kode,
    nama: p.nama,
    kelompok: p.kelompok,
    nominal: p.nominal,
    jumlahTrx: p.jumlahTrx,
  }));

  // Ringkasan transaksi bulan ini
  const allUnified = TransactionService.getAllUnifiedTransactions({});
  const monthUnified = (allUnified.transactions || []).filter((tx) => matchesPeriod(tx.tanggal));
  const katMap = new Map<string, TutupBukuRingkasanKategoriTrx>();
  for (const tx of monthUnified) {
    const k = String(tx.jenis || 'LAINNYA').toUpperCase();
    const prev = katMap.get(k) || {
      kategori: k,
      label: KATEGORI_TRX_LABELS[k] || tx.jenisLabel || k,
      jumlahTrx: 0,
      totalMasuk: 0,
      totalKeluar: 0,
      totalNominal: 0,
    };
    prev.jumlahTrx += 1;
    const nom = Math.round(Number(tx.nominal) || 0);
    if (tx.arusUang === 'MASUK') prev.totalMasuk += nom;
    else if (tx.arusUang === 'KELUAR') prev.totalKeluar += nom;
    prev.totalNominal += nom;
    katMap.set(k, prev);
  }
  const ringkasanPerKategori = Array.from(katMap.values()).sort((a, b) => b.totalNominal - a.totalNominal);

  const opnameLogsBulanIni = (db.auditStokLogs || []).filter((log) => matchesPeriod(log.tanggal));

  return {
    id: `TB-${periodeKey}`,
    periodeKey,
    bulan,
    tahun,
    periodeLabel,
    periodeBerikutnyaKey,
    periodeBerikutnyaLabel,
    tanggalPembukaBerikutnya,
    tanggalTutupBuku: wib.tanggal,
    jamTutupBuku: wib.jam,
    closedAt: wib.iso,
    ditutupOleh: (params.ditutupOleh || 'Admin / Kasir Utama').trim() || 'Admin / Kasir Utama',
    catatanTutupBuku: (params.catatanTutupBuku || '').trim(),
    sudahStokOpname:
      typeof params.sudahStokOpname === 'boolean'
        ? params.sudahStokOpname
        : opnameLogsBulanIni.length > 0,
    jumlahLogStokOpnameBulanIni: opnameLogsBulanIni.length,
    modalPembukaKas: {
      totalKasPerusahaan,
      saldoKasTunai,
      saldoBankPerusahaan,
      totalKasTitipKaryawan,
      totalSaldoAnakPerusahaan,
      rincianRekening,
    },
    modalPembukaHasilBumi: {
      totalStokReadyKg,
      totalNilaiModalHb,
      rincianKomoditas,
    },
    modalPembukaStokBarang: {
      totalItemAktif: rincianProduk.length,
      totalQtyFisik,
      totalNilaiModalBarang,
      totalNilaiJualBarang,
      perDivisiNilai,
      rincianProduk,
    },
    modalPembukaPiutangHutang: {
      totalPiutangMitra,
      totalPiutangBuyer,
      totalPiutangNonBuyer,
      totalHutangTitipanMitra,
      notaSuplayer,
      totalKasbonUangAktif,
      jumlahMitraBerpiutang: rincianMitra.filter((m) => m.piutangBersih > 0).length,
      jumlahMitraBertitipan: rincianMitra.filter((m) => m.titipanBersih > 0).length,
      rincianMitra,
    },
    ringkasanModalBaru: {
      totalKasPerusahaan,
      totalModalHasilBumi: totalNilaiModalHb,
      totalModalStokBarang: totalNilaiModalBarang,
      totalNilaiBarangKeseluruhan,
      notaSuplayer,
      totalModalKerjaPembuka,
    },
    rekapDivisi: {
      items: divisiRows,
      totalIn: rekapEksekutif.divisiTotal.inNominal,
      totalOut: rekapEksekutif.divisiTotal.outNominal,
      totalBarang: totalNilaiBarangKeseluruhan,
      totalLabaRugi: rekapEksekutif.divisiTotal.labaRugi,
    },
    rekapGaji: {
      items: gajiRows,
      subTotGajiHarian: rekapEksekutif.subTotGajiHarian,
      subTotGajiBulanan: rekapEksekutif.subTotGajiBulanan,
      totalGaji: rekapEksekutif.totalGaji,
    },
    rekapPengeluaran: {
      items: pengeluaranRows,
      totalInventaris: rekapEksekutif.totalPengeluaranInventaris,
      totalBiasa: rekapEksekutif.totalPengeluaranBiasa,
      totalPengeluaran: rekapEksekutif.totalPengeluaran,
    },
    totalKeluarGabungan: rekapEksekutif.totalKeluarGabungan,
    totalTransaksiBulanIni: monthUnified.length,
    ringkasanPerKategori,
  };
}

export function listTutupBukuSummary() {
  const db = dbManager.get();
  const wib = getWIBDateTime();
  const todayParsed = parseDateDDMMYYYY(wib.tanggal) || { hari: 30, bulan: 11, tahun: 2026 };

  const archives = [...(db.tutupBukuBulanan || [])].sort((a, b) =>
    b.periodeKey.localeCompare(a.periodeKey)
  );

  // Kumpulkan seluruh bulan yang tersedia
  const monthMap = new Map<string, { bulan: number; tahun: number; label: string; isClosed: boolean }>();
  const register = (tahun: number, bulan: number) => {
    if (!tahun || !bulan || bulan < 1 || bulan > 12) return;
    const key = makePeriodeKey(tahun, bulan);
    if (!monthMap.has(key)) {
      monthMap.set(key, {
        bulan,
        tahun,
        label: `${NAMA_BULAN_ID[bulan - 1] || bulan} ${tahun}`,
        isClosed: archives.some((a) => a.periodeKey === key),
      });
    }
  };

  register(todayParsed.tahun, todayParsed.bulan);
  // Pastikan bulan depan (untuk persiapan pembuka buku tanggal 1) dan bulan lalu terdaftar
  const nextM = getNextPeriod(todayParsed.tahun, todayParsed.bulan);
  register(nextM.tahun, nextM.bulan);
  for (const a of archives) register(a.tahun, a.bulan);
  for (const x of db.penjualan || []) {
    const p = parseDateDDMMYYYY(x.tanggal);
    if (p) register(p.tahun, p.bulan);
  }
  for (const x of db.pembelianHasilBumi || []) {
    const p = parseDateDDMMYYYY(x.tanggal);
    if (p) register(p.tahun, p.bulan);
  }
  for (const x of db.penjualanHasilBumi || []) {
    const p = parseDateDDMMYYYY(x.tanggal);
    if (p) register(p.tahun, p.bulan);
  }
  for (const x of db.pengeluaran || []) {
    const p = parseDateDDMMYYYY(x.tanggal);
    if (p) register(p.tahun, p.bulan);
  }

  const availableMonths = Array.from(monthMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([periodeKey, v]) => ({ periodeKey, ...v }));

  return {
    todayWib: wib.tanggal,
    jamWib: wib.jam,
    currentBulan: todayParsed.bulan,
    currentTahun: todayParsed.tahun,
    currentPeriodeKey: makePeriodeKey(todayParsed.tahun, todayParsed.bulan),
    archives,
    availableMonths,
  };
}

export function getTutupBukuPreview(params: { bulan?: number; tahun?: number }) {
  const db = dbManager.get();
  const wib = getWIBDateTime();
  const todayParsed = parseDateDDMMYYYY(wib.tanggal) || { hari: 30, bulan: 11, tahun: 2026 };
  const bulan = Number(params.bulan) || todayParsed.bulan;
  const tahun = Number(params.tahun) || todayParsed.tahun;
  const periodeKey = makePeriodeKey(tahun, bulan);

  const savedArchive = (db.tutupBukuBulanan || []).find((a) => a.periodeKey === periodeKey) || null;
  const liveSnapshot = buildLiveTutupBukuSnapshot({
    bulan,
    tahun,
    ditutupOleh: savedArchive?.ditutupOleh,
    catatanTutupBuku: savedArchive?.catatanTutupBuku,
    sudahStokOpname: savedArchive?.sudahStokOpname,
  });

  // Cari modal pembuka dari tutup buku bulan sebelumnya (jika ada)
  const prevBulan = bulan === 1 ? 12 : bulan - 1;
  const prevTahun = bulan === 1 ? tahun - 1 : tahun;
  const prevPeriodeKey = makePeriodeKey(prevTahun, prevBulan);
  const modalPembukaDariBulanLalu =
    (db.tutupBukuBulanan || []).find((a) => a.periodeKey === prevPeriodeKey) || null;

  return {
    periodeKey,
    bulan,
    tahun,
    isCurrentMonth: bulan === todayParsed.bulan && tahun === todayParsed.tahun,
    isClosed: Boolean(savedArchive),
    savedArchive,
    liveSnapshot,
    modalPembukaDariBulanLalu,
  };
}

export function getArsipTutupBukuLengkapBundle(params: {
  bulan?: number;
  tahun?: number;
  useSavedSnapshot?: boolean;
}): ArsipTutupBukuLengkapBundle {
  const db = dbManager.get();
  const wib = getWIBDateTime();
  const todayParsed = parseDateDDMMYYYY(wib.tanggal) || { hari: 30, bulan: 11, tahun: 2026 };
  const bulan = Number(params.bulan) || todayParsed.bulan;
  const tahun = Number(params.tahun) || todayParsed.tahun;
  const periodeKey = makePeriodeKey(tahun, bulan);

  const matchesPeriod = (tgl?: string): boolean => {
    const p = parseDateDDMMYYYY(tgl);
    if (!p) return false;
    return p.bulan === bulan && p.tahun === tahun;
  };

  const savedArchive = (db.tutupBukuBulanan || []).find((a) => a.periodeKey === periodeKey) || null;
  const useSaved = params.useSavedSnapshot !== false && Boolean(savedArchive);
  const snapshot = useSaved
    ? savedArchive!
    : buildLiveTutupBukuSnapshot({
        bulan,
        tahun,
        ditutupOleh: savedArchive?.ditutupOleh,
        catatanTutupBuku: savedArchive?.catatanTutupBuku,
        sudahStokOpname: savedArchive?.sudahStokOpname,
      });

  const allUnified = TransactionService.getAllUnifiedTransactions({});
  const semuaTransaksiBulanIni = sortTransactionsByDateAsc(
    (allUnified.transactions || []).filter((tx) => matchesPeriod(tx.tanggal))
  );

  const penjualanHasilBumiBulanIni = sortTransactionsByDateAsc(
    (db.penjualanHasilBumi || []).filter((j) => matchesPeriod(j.tanggal))
  );

  const suratJalanBulanIni = sortTransactionsByDateAsc(
    (db.suratJalan || []).filter((sj) => matchesPeriod(sj.tanggal))
  );

  const penggajianBulanIni = sortTransactionsByDateAsc(
    (db.penggajian || []).filter((g) => matchesPeriod(g.tanggal))
  );

  const riwayatStokOpnameBulanIni = sortTransactionsByDateAsc(
    (db.auditStokLogs || []).filter((log) => matchesPeriod(log.tanggal))
  );

  return {
    generatedAt: wib.iso,
    tanggalCetakWIB: wib.tanggal,
    jamCetakWIB: wib.jam,
    statusArsip: savedArchive ? 'RESMI_TERTUTUP' : 'PREVIEW_BELUM_DITUTUP',
    profilPerusahaan: db.profilPerusahaan,
    snapshot,
    penjualanHasilBumiBulanIni,
    suratJalanBulanIni,
    penggajianBulanIni,
    riwayatStokOpnameBulanIni,
    semuaTransaksiBulanIni,
  };
}

/**
 * Menyimpan / memperbarui Arsip Tutup Buku Bulanan secara resmi (100% NON-DESTRUKTIF).
 * Tidak menghapus transaksi, tidak mereset saldo rekening, dan tidak mereset stok.
 * Mengunci snapshot akhir bulan sebagai Modal Pembuka resmi untuk tanggal 1 bulan berikutnya.
 */
export async function simpanTutupBukuBulanan(params: {
  bulan: number;
  tahun: number;
  ditutupOleh?: string;
  catatanTutupBuku?: string;
  sudahStokOpname?: boolean;
}): Promise<ArsipTutupBukuBulanan> {
  const snapshot = buildLiveTutupBukuSnapshot(params);
  const wib = getWIBDateTime();

  await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.tutupBukuBulanan)) {
      db.tutupBukuBulanan = [];
    }
    const existingIdx = db.tutupBukuBulanan.findIndex((a) => a.periodeKey === snapshot.periodeKey);
    const isUpdate = existingIdx >= 0;
    if (isUpdate) {
      db.tutupBukuBulanan[existingIdx] = snapshot;
    } else {
      db.tutupBukuBulanan.push(snapshot);
    }
    db.tutupBukuBulanan.sort((a, b) => b.periodeKey.localeCompare(a.periodeKey));

    db.auditLogs.unshift({
      id: `LOG-TB-${snapshot.periodeKey}-${Date.now()}`,
      timestamp: wib.iso,
      tanggal: wib.tanggal,
      jam: wib.jam,
      user: snapshot.ditutupOleh,
      jenisTransaksi: isUpdate ? 'UPDATE' : 'CREATE',
      idTransaksi: snapshot.id,
      detail: `${isUpdate ? 'Pembaruan' : 'Pengesahan'} Tutup Buku Bulanan ${snapshot.periodeLabel} (Arsip Non-Destruktif). Modal Pembuka ${snapshot.periodeBerikutnyaLabel}: Kas Rp ${snapshot.ringkasanModalBaru.totalKasPerusahaan.toLocaleString('id-ID')}, Modal HB Rp ${snapshot.ringkasanModalBaru.totalModalHasilBumi.toLocaleString('id-ID')}, Stok Barang Rp ${snapshot.ringkasanModalBaru.totalModalStokBarang.toLocaleString('id-ID')}.`,
      nominal: snapshot.ringkasanModalBaru.totalModalKerjaPembuka,
    });
  });

  return snapshot;
}

/**
 * Membatalkan / menghapus arsip Tutup Buku Bulanan tertentu (misal jika salah klik periode bulan).
 * 100% NON-DESTRUKTIF terhadap transaksi, stok, dan saldo rekening.
 */
export async function hapusTutupBukuBulanan(params: {
  periodeKey: string;
  dihapusOleh?: string;
  alasan?: string;
}): Promise<ArsipTutupBukuBulanan> {
  const key = String(params.periodeKey || '').trim();
  if (!/^\d{4}-\d{2}$/.test(key)) {
    throw new Error('Format periode tutup buku tidak valid (harus YYYY-MM)');
  }

  const wib = getWIBDateTime();
  let removed: ArsipTutupBukuBulanan | null = null;

  await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.tutupBukuBulanan)) {
      db.tutupBukuBulanan = [];
    }
    const idx = db.tutupBukuBulanan.findIndex((a) => a.periodeKey === key);
    if (idx < 0) {
      throw new Error(`Arsip tutup buku untuk periode ${key} tidak ditemukan.`);
    }
    removed = db.tutupBukuBulanan[idx];
    db.tutupBukuBulanan.splice(idx, 1);

    const operator = (params.dihapusOleh || 'Admin / Kasir Utama').trim() || 'Admin / Kasir Utama';
    const alasan = (params.alasan || '').trim();
    db.auditLogs.unshift({
      id: `LOG-TB-DEL-${key}-${Date.now()}`,
      timestamp: wib.iso,
      tanggal: wib.tanggal,
      jam: wib.jam,
      user: operator,
      jenisTransaksi: 'VOID',
      idTransaksi: removed.id,
      detail: `Pembatalan / Hapus Arsip Tutup Buku Bulanan ${removed.periodeLabel}${alasan ? ` — Alasan: ${alasan}` : ''}. Data transaksi, stok, & saldo tetap utuh.`,
      nominal: removed.ringkasanModalBaru?.totalModalKerjaPembuka || 0,
    });
  });

  return removed!;
}
