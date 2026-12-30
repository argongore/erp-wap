import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DAFTAR_DIVISI,
  DAFTAR_24_ITEM_PENGELUARAN,
  DEFAULT_PT_LOGO_URL,
  KATEGORI_ALAT_DEFAULT_DESC,
  getNomorUrutItemPengeluaran,
  isKategoriAlatNonStok,
  isProdukTanpaStok,
  isExcludedFromDivisi,
  isTanpaDivisi,
  TANPA_DIVISI_VALUE,
  isInternalMilikSendiriSuratJalan,
  isExcludedUangMasukFromDivisiCashflow,
  computeSuratJalanKeuntunganPtEntries,
  computeDivisionPayrollEntries,
  isWijayaTransportAlatItem,
  getPenjualanKasMasukBersih,
  isNonKasRekeningSumber,
  normalizeRoleMitra,
  resolveKelompokItemPengeluaran,
  normalizeKlasifikasiTagihanPiutang,
  NAMA_SUPLAYER_STOK_SENDIRI,
} from './types.ts';
import type {
  AuditLog,
  CatatanUpahHarian,
  Karyawan,
  Mitra,
  Produk,
  Rekening,
  StokBarang,
  StokHasilBumi,
  TransaksiBayarBon,
  TransaksiKasbonUang,
  TransaksiPembelianBarang,
  TransaksiPembelianHasilBumi,
  TransaksiPenjualanHasilBumi,
  TransaksiPenggajian,
  TransaksiPenjualan,
  TransaksiTransferRekening,
  ProfilPerusahaan,
  TransaksiPengeluaran,
  TransaksiPencairanTitipan,
  TransaksiBrilink,
  TransaksiUangMasuk,
  ItemDivisi,
  ItemKategoriProduk,
  CatatanCashOpname,
  DatabaseIntegrityStatus,
  ItemInventaris,
  MasterItemPengeluaran,
  InvoiceSuratJalanRecord,
  AuditStokOpnameLog,
  RekapCtrContract,
  DokumenPerusahaan,
  RekapCtrPartaiRow,
  TagihanPiutangMitraItem,
  ArsipTutupBukuBulanan,
  DeletedTransactionArchiveEntry,
  RekeningKoranCheckState,
  RekeningKoranMarkupEntry,
  TambangProyekConfig,
  KaryawanTambang,
  GajiHarianTambang,
  MutasiKaryawanTambang,
  RiwayatUbahSaldoItem,
  TutupBukuRekeningItem,
} from './types.ts';
import { getDefaultRekapCtrContracts } from '../utils/rekapCtrHelper.ts';
import { supabaseSyncEngine } from './supabase.ts';
import { calculateHbMovingAverage } from '../utils/hasilBumiMovingAverage.ts';

export interface DatabaseSchema {
  profilPerusahaan: ProfilPerusahaan;
  rekening: Rekening[];
  mitra: Mitra[];
  karyawan: Karyawan[];
  upahHarian: CatatanUpahHarian[];
  penggajian: TransaksiPenggajian[];
  produk: Produk[];
  stokBarang: StokBarang[];
  stokHasilBumi: StokHasilBumi[];
  penjualan: TransaksiPenjualan[];
  pembelianBarang: TransaksiPembelianBarang[];
  pembelianHasilBumi: TransaksiPembelianHasilBumi[];
  penjualanHasilBumi?: TransaksiPenjualanHasilBumi[];
  kasbonUang: TransaksiKasbonUang[];
  bayarBon: TransaksiBayarBon[];
  transferRekening: TransaksiTransferRekening[];
  pengeluaran: TransaksiPengeluaran[];
  pencairanTitipan: TransaksiPencairanTitipan[];
  brilink?: TransaksiBrilink[];
  uangMasuk?: TransaksiUangMasuk[];
  auditLogs: AuditLog[];
  divisi?: ItemDivisi[];
  kategoriProduk?: ItemKategoriProduk[];
  cashOpnameLogs?: CatatanCashOpname[];
  auditStokLogs?: AuditStokOpnameLog[];
  inventaris?: ItemInventaris[];
  masterItemPengeluaran?: MasterItemPengeluaran[];
  suratJalan?: InvoiceSuratJalanRecord[];
  rekapCtr?: RekapCtrContract[];
  tagihanPiutangMitra?: TagihanPiutangMitraItem[];
  tutupBukuBulanan?: ArsipTutupBukuBulanan[];
  deletedHasilBumiKodes?: string[];
  deletedMasterPengeluaranNames?: string[];
  deletedProdukKodes?: string[];
  dismissedRekapCtrRefs?: string[];
  deletedTransactionIds?: string[];
  deletedArchive?: DeletedTransactionArchiveEntry[];
  dokumenPerusahaan?: DokumenPerusahaan[];
  rekeningKoranCheck?: RekeningKoranCheckState;
  rekeningKoranMarkupMap?: Record<string, RekeningKoranMarkupEntry>;
  tambangProyekConfig?: TambangProyekConfig;
  karyawanTambang?: KaryawanTambang[];
  gajiHarianTambang?: GajiHarianTambang[];
  mutasiKaryawanTambang?: MutasiKaryawanTambang[];
  riwayatUbahSaldo?: RiwayatUbahSaldoItem[];
  tutupBukuRekening?: TutupBukuRekeningItem[];
  writeAuthConfig?: {
    passwordHash: string;
    updatedAt: string;
  };
}

const RUNTIME_CACHE_DIR = path.join(os.tmpdir(), 'wijaya_agro_erp_runtime');
const DB_FILE = path.join(RUNTIME_CACHE_DIR, 'wijaya_agro_erp.json');
const LEGACY_DB_FILE = path.resolve(process.cwd(), 'data', 'wijaya_agro_erp.json');
const TEMP_BACKUP_DIR = path.join(os.tmpdir(), 'wijaya_agro_erp_backups');

// Indonesian Timezone formatters
export function getWIBDateTime(): { tanggal: string; jam: string; iso: string } {
  const now = new Date();
  const dateFormatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeFormatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const partsDate = dateFormatter.formatToParts(now);
  const day = partsDate.find((p) => p.type === 'day')?.value.padStart(2, '0') || '01';
  const month = partsDate.find((p) => p.type === 'month')?.value.padStart(2, '0') || '01';
  const year = partsDate.find((p) => p.type === 'year')?.value || '2026';
  const tanggal = `${day}/${month}/${year}`;

  const jam = timeFormatter.format(now).replace(/\./g, ':');

  return {
    tanggal,
    jam,
    iso: now.toISOString(),
  };
}

/**
 * Standard Company and Operational Bank Accounts
 */
export function getDefaultRekeningList(): Rekening[] {
  return [
    {
      kode: 'KAS01',
      nama: 'Kas Utama Kasir (Brankas Fisik)',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: 'KAS-01-OPERASIONAL',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'PERUSAHAAN',
      keterangan: 'Penyimpanan utama uang kas fisik di brankas & laci kasir kantor pusat',
    },
    {
      kode: 'BNI01',
      nama: 'Bank BNI Operasional Pusat',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: '1827401928',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'PERUSAHAAN',
      keterangan: 'Rekening bank giro utama penyimpanan dana perusahaan',
    },
    {
      kode: 'BCA01',
      nama: 'Bank BCA Bisnis Agro',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: '8201948291',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'PERUSAHAAN',
      keterangan: 'Rekening bank penampungan utama hasil penjualan toko & komoditas',
    },
    {
      kode: 'MAN01',
      nama: 'Bank Mandiri Agro',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: '137001928374',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'PERUSAHAAN',
      keterangan: 'Rekening bank transaksi grosir dan mitra tani',
    },
    {
      kode: 'BRI01',
      nama: 'Bank BRI Unit Agro',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: '0192837461829',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'PERUSAHAAN',
      keterangan: 'Rekening bank transaksi kemitraan petani daerah',
    },
    {
      kode: 'BER01',
      nama: 'Bank BRI Link',
      atasNama: 'CV. Wijaya Agro',
      nomorRekening: '7182938491',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: true,
      kategori: 'VIRTUAL_SISTEM',
      keterangan: 'Rekening virtual sistem (dikeluarkan dari Rekening Perusahaan)',
    },
    {
      kode: 'BON01',
      nama: 'Rekening Kasbon Customer (Piutang)',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: 'VIRTUAL-BON-PIUTANG',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: true,
      kategori: 'VIRTUAL_SISTEM',
      keterangan: 'Rekening virtual kliring sistem untuk akumulasi kasbon barang & kasbon uang',
    },
    {
      kode: 'TIT01',
      nama: 'Rekening Titip / Hutang Supplier',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: 'VIRTUAL-TITIP-HUTANG',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: true,
      kategori: 'VIRTUAL_SISTEM',
      keterangan: 'Rekening virtual kliring sistem untuk titip hasil bumi belum diambil',
    },
    {
      kode: 'SINKRON',
      nama: 'Rekening Sinkron (Potong Titipan / Uang Hasil Bumi)',
      atasNama: 'PT Wijaya Agro',
      nomorRekening: 'SINKRON-POTONG-TITIPAN',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: true,
      kategori: 'VIRTUAL_SISTEM',
      keterangan: 'Rekening non-tunai untuk pelunasan bon mitra dengan memotong langsung saldo titipan hasil bumi / uang kopi tanpa mengeluarkan uang kas fisik',
    },
    // REKENING OPERASIONAL DIVISI (BUKU ALOKASI TRACKING PERGERAKAN DANA — MURNI MULAI RP 0 TANPA SALDO DUMMY)
    {
      kode: 'REK-GWA',
      nama: 'Buku Operasional Gudang Wijaya Agro',
      atasNama: 'Divisi Gudang Wijaya Agro',
      nomorRekening: 'DIV-01-GWA',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'KAS01',
      keterangan: 'Buku tracking alokasi kas operasional sortir gabah & upah harian (Dana fisik di Kas Perusahaan)',
    },
    {
      kode: 'REK-WK',
      nama: 'Buku Operasional Wijaya Karya',
      atasNama: 'Divisi Wijaya Karya',
      nomorRekening: 'DIV-02-WK',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'BNI01',
      keterangan: 'Buku tracking operasional proyek pabrik & upah teknisi (Dana fisik di Rekening Bank BNI)',
    },
    {
      kode: 'REK-WT',
      nama: 'Buku Operasional Wijaya Transport',
      atasNama: 'Divisi Wijaya Transport',
      nomorRekening: 'DIV-03-WT',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'BNI01',
      keterangan: 'Buku tracking armada truk & upah supir (Dana fisik di Rekening Bank BNI)',
    },
    {
      kode: 'REK-CVA',
      nama: 'Buku Operasional CV Wijaya Agro',
      atasNama: 'CV Wijaya Agro',
      nomorRekening: 'DIV-04-CVA',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'BCA01',
      keterangan: 'Buku tracking perputaran dagang saprotan lokal & staff (Dana fisik di Bank BCA)',
    },
    {
      kode: 'REK-WAP',
      nama: 'Buku Operasional PT Wijaya Agro Perkasa',
      atasNama: 'PT Wijaya Agro Perkasa',
      nomorRekening: 'DIV-05-WAP',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'BNI01',
      keterangan: 'Buku tracking holding pabrik beras & kemitraan nasional (Dana fisik di Bank BNI)',
    },
    {
      kode: 'REK-OKU',
      nama: 'Buku Operasional Okussa',
      atasNama: 'Divisi Bisnis Okussa',
      nomorRekening: 'DIV-06-OKU',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      kategori: 'OPERASIONAL_DIVISI',
      rekeningIndukPenyimpan: 'KAS01',
      keterangan: 'Buku tracking distribusi beras kemasan premium Okussa (Dana fisik di Kas Perusahaan)',
    },
    // REKENING ANAK PERUSAHAAN & MITRA TERAFILIASI (1 TRANSAKSI TERPADU REKENING <-> MITRA)
    {
      kode: 'REK-DPPARABO',
      nama: 'DP Parabot',
      atasNama: 'DP Parabot — Anak Perusahaan PT. Wijaya Agro Perkasa',
      nomorRekening: 'AFILIASI-DP-PARABOT',
      saldoAwal: 0,
      saldoSaatIni: 0,
      status: 'AKTIF',
      isVirtual: false,
      isAnakPerusahaan: true,
      idMitraTerkait: 'MTR-DPPARABOT',
      namaMitraTerkait: 'DP Parabot',
      kategori: 'ANAK_PERUSAHAAN',
      keterangan:
        'Anak Perusahaan PT. Wijaya Agro Perkasa (Bukan Bank) — Terintegrasi otomatis sebagai Mitra dalam 1 transaksi terpadu',
    },
  ];
}

// ==========================================
// PONDASI DATABASE ITEM DARI DOKUMEN MASTER (NO 1 S/D 35)
// No 1 s/d 8: Pembelian Hasil Bumi Dari Petani (Termasuk No 8: Kopi Titip Belum Putus Harga)
// No 9 s/d 35: Barang yang dibeli dari pemasok untuk dijual
// ==========================================

// Legacy hardcoded dummy seed balances on OPERASIONAL_DIVISI accounts (used strictly to strip untouched template balances)
const LEGACY_DUMMY_DIVISI_BALANCES: Record<string, number> = {
  'REK-GWA': 15000000,
  'REK-WK': 20000000,
  'REK-WT': 25000000,
  'REK-CVA': 30000000,
  'REK-WAP': 50000000,
  'REK-OKU': 15000000,
};

// Legacy hardcoded dummy seed prices from initial template (used strictly to strip unpurchased 0-stock dummy prices)
const LEGACY_DUMMY_HASIL_BUMI_PRICES: Record<string, number> = {
  'HB-01': 42000,
  'HB-02': 52000,
  'HB-03': 38000,
  'HB-04': 30000,
  'HB-05': 68000,
  'HB-06': 115000,
  'HB-07': 35000,
};

const LEGACY_DUMMY_PRODUK_PRICES: Record<string, [number, number, number]> = {
  'PRD-09': [145000, 155000, 150000],
  'PRD-10': [140000, 150000, 145000],
  'PRD-11': [180000, 220000, 200000],
  'PRD-12': [220000, 260000, 240000],
  'PRD-13': [200000, 240000, 220000],
  'PRD-14': [230000, 270000, 250000],
  'PRD-15': [650, 800, 750],
  'PRD-16': [8500, 10000, 9500],
  'PRD-17': [25000, 30000, 28000],
  'PRD-18': [18000, 22000, 20000],
  'PRD-19': [55000, 65000, 60000],
  'PRD-20': [60000, 72000, 66000],
  'PRD-21': [45000, 55000, 50000],
  'PRD-22': [25000, 32000, 28000],
  'PRD-23': [120000, 135000, 130000],
  'PRD-24': [160000, 180000, 170000],
  'PRD-25': [210000, 235000, 225000],
  'PRD-26': [275000, 300000, 290000],
  'PRD-27': [45000, 55000, 50000],
  'PRD-28': [55000, 68000, 62000],
  'PRD-29': [65000, 80000, 72000],
  'PRD-30': [70000, 85000, 78000],
  'PRD-31': [85000, 105000, 95000],
  'PRD-32': [95000, 120000, 110000],
  'PRD-33': [75000, 90000, 82000],
  'PRD-34': [90000, 110000, 100000],
  'PRD-35': [100000, 125000, 115000],
};

export function getDefaultHasilBumiList(): StokHasilBumi[] {
  const now = getWIBDateTime();
  return [
    {
      kode: 'HB-01',
      nama: 'KOPI',
      satuan: 'KG',
      stok: 3968.3,
      stokAwal: 6190.5,
      modalAwalTotal: 318631226,
      rataRataModalAwal: 51471,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 51471,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-02',
      nama: 'KULIT KAYU MANIS STIK',
      satuan: 'KG',
      stok: 18395.2,
      stokAwal: 15109.1,
      modalAwalTotal: 509992561,
      rataRataModalAwal: 33754,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 33754,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-03',
      nama: 'KULIT KAYU MANIS KA',
      satuan: 'KG',
      stok: 7468.9,
      stokAwal: 13602.3,
      modalAwalTotal: 236979271,
      rataRataModalAwal: 17422,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 17422,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-04',
      nama: 'KULIT KAYU MANIS KB',
      satuan: 'KG',
      stok: 1249.5,
      stokAwal: 1029.2,
      modalAwalTotal: 17366721,
      rataRataModalAwal: 16874,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 16874,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-05',
      nama: 'LADA',
      satuan: 'KG',
      stok: 94.8,
      stokAwal: 122.9,
      modalAwalTotal: 12094958,
      rataRataModalAwal: 98413,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 98413,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-06',
      nama: 'CENGKEH',
      satuan: 'KG',
      stok: 0,
      hargaBeliStandar: 0,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-07',
      nama: 'GG CENGKEH',
      satuan: 'KG',
      stok: 0,
      hargaBeliStandar: 0,
      updateTerakhir: now.iso,
    },
    {
      kode: 'HB-08',
      nama: 'KOPI TITIP',
      satuan: 'KG',
      stok: 0,
      hargaBeliStandar: 0,
      updateTerakhir: now.iso,
      isBelumPutusHarga: true,
      keterangan: 'Pembelian Hasil Bumi dari Petani - Belum Putus Harga (Titip Timbang Panen / Harga Mengambang)',
    },
    {
      kode: 'HB-09',
      nama: 'KULIT KAYU MANIS KF',
      satuan: 'KG',
      stok: 1248.1,
      stokAwal: 1264.8,
      modalAwalTotal: 28685664,
      rataRataModalAwal: 22680,
      tanggalInputStokAwal: '01/11/2026',
      keteranganStokAwal: 'Stok Awal Paten Saldo Hasil Bumi',
      hargaBeliStandar: 22680,
      updateTerakhir: now.iso,
    },
  ];
}

export function getDefaultProdukDagangList(): { produk: Produk[]; stokBarang: StokBarang[] } {
  const now = getWIBDateTime();
  const rawItems: Array<{
    kode: string;
    nama: string;
    satuan: string;
    kategori: Produk['kategori'];
    stok?: number;
    stokAwal?: number;
    hargaBeli?: number;
    hargaJual?: number;
  }> = [
    { kode: 'PRD-09', nama: 'BERAS BELITANG', satuan: 'SAK', kategori: 'BERAS', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-10', nama: 'BERAS JEMPOL', satuan: 'SAK', kategori: 'BERAS', stok: 65, stokAwal: 65, hargaBeli: 162000, hargaJual: 165000 },
    { kode: 'PRD-11', nama: 'PASIR m2', satuan: 'METER KUBIK', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-12', nama: 'KORAL M2', satuan: 'METER KUBIK', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-13', nama: 'BATU UJM', satuan: 'METER KUBIK', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-14', nama: 'SPLIT', satuan: 'METER KUBIK', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-15', nama: 'BATA', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-16', nama: 'KARUNG', satuan: 'Lembar', kategori: 'LAINNYA', stok: 87, stokAwal: 87, hargaBeli: 3000, hargaJual: 3000 },
    { kode: 'PRD-17', nama: 'PAPAN', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-18', nama: 'KASAU', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-19', nama: 'BALOK 7x14', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-20', nama: 'BALOK 8X12', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-21', nama: 'SPANEL 4M', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-22', nama: 'SPANEL 2M', satuan: 'BIJI/BUAH', kategori: 'MATERIAL', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-23', nama: 'UREA', satuan: 'SAK', kategori: 'PUPUK', stok: 5, stokAwal: 5, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-24', nama: 'NPK', satuan: 'SAK', kategori: 'PUPUK', stok: 10, stokAwal: 10, hargaBeli: 150000, hargaJual: 150000 },
    { kode: 'PRD-25', nama: 'SOLAR', satuan: 'DRIGENT', kategori: 'BBM', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-26', nama: 'DEXLITE', satuan: 'DRIGENT', kategori: 'BBM', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-29', nama: 'ROBUSTA PREMIUM OKUSSA 500 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 8, stokAwal: 8, hargaBeli: 0, hargaJual: 65000 },
    { kode: 'PRD-30', nama: 'ROBUSTA PREMIUM OKUSSA 200 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 26, stokAwal: 26, hargaBeli: 0, hargaJual: 30000 },
    { kode: 'PRD-31', nama: 'ROBUSTA LANANG OKUSSA 500 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 75000 },
    { kode: 'PRD-32', nama: 'ROBUSTA LANANG OKUSSA 200 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 6, stokAwal: 6, hargaBeli: 0, hargaJual: 40000 },
    { kode: 'PRD-33', nama: 'BUBUK OKUSSA COFFEE 100 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 9, stokAwal: 9, hargaBeli: 0, hargaJual: 10000 },
    { kode: 'PRD-34', nama: 'BUBUK OKUSSA COFFEE 500 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 2, stokAwal: 2, hargaBeli: 0, hargaJual: 50000 },
    { kode: 'PRD-35', nama: 'BUBUK OKUSSA COFFEE 1000 GRAM', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 1, stokAwal: 1, hargaBeli: 0, hargaJual: 90000 },
    { kode: 'PRD-1260', nama: 'BUBUK OKUSSA COFFEE 250 GRAM', satuan: 'Pack', kategori: 'OKUSSA', stok: 1, stokAwal: 1, hargaBeli: 25000, hargaJual: 25000 },
    { kode: 'PRD-1663', nama: 'TUKAR BUBUK KOPI', satuan: 'KEMASAN', kategori: 'OKUSSA', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 10000 },
    { kode: 'PRD-6838', nama: 'SEWA EXCA 1', satuan: 'JAM', kategori: 'ALAT', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-6839', nama: 'SEWA EXCA 2', satuan: 'JAM', kategori: 'ALAT', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-6840', nama: 'SEWA TRUCK', satuan: 'TRIP', kategori: 'ALAT', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-6841', nama: 'SEWA DUMP', satuan: 'RIT', kategori: 'ALAT', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
    { kode: 'PRD-6842', nama: 'SEWA TOING', satuan: 'TRIP', kategori: 'ALAT', stok: 0, stokAwal: 0, hargaBeli: 0, hargaJual: 0 },
  ];

  const produk: Produk[] = rawItems.map((it) => ({
    kode: it.kode,
    nama: it.nama,
    satuan: it.satuan,
    kategori: it.kategori,
    hargaBeli: it.hargaBeli ?? 0,
    hargaJual: it.hargaJual ?? 0,
    hargaKhususRekanan: it.hargaJual ?? 0,
    status: 'AKTIF',
  }));

  const stokBarang: StokBarang[] = rawItems.map((it) => ({
    kode: it.kode,
    namaProduk: it.nama,
    satuan: it.satuan,
    stok: it.stok ?? 0,
    stokAwal: it.stokAwal,
    minimum: 10,
    updateTerakhir: now.iso,
  }));

  return { produk, stokBarang };
}

export function getDefaultProfilPerusahaan(): ProfilPerusahaan {
  return {
    namaPerusahaan: 'PT. WIJAYA AGRO PERKASA',
    badanHukum: 'Perseroan Terbatas (PT)',
    alamat: 'Sentra Agrobisnis & Pergudangan Hasil Bumi, Lampung - Indonesia',
    telepon: '0812-3456-7890',
    email: 'kasirwap@gmail.com',
    penanggungJawab: 'Pimpinan PT. Wijaya Agro Perkasa',
    rekeningUtama: 'BNI01',
    catatanHeaderNota: 'Terima kasih atas kerja sama Anda dengan PT. WIJAYA AGRO PERKASA',
    logoUrl: DEFAULT_PT_LOGO_URL,
    updateTerakhir: getWIBDateTime().iso,
  };
}

export function getDefaultRealKaryawanList(): Karyawan[] {
  return [];
}

export function getDefaultRealMitraList(): Mitra[] {
  return [];
}

// Initial Database: 35 Foundation Items (1-8 Hasil Bumi & 9-35 Produk Toko), 11 Rekening, Clean Karyawan & Mitra ready for real data
export function getDefaultDatabase(): DatabaseSchema {
  const now = getWIBDateTime();
  const { produk, stokBarang } = getDefaultProdukDagangList();
  const stokHasilBumi = getDefaultHasilBumiList();
  const defaultKaryawan: Karyawan[] = [];
  const defaultMitra: Mitra[] = [];

  // Create Mitra accounts for employees
  defaultKaryawan.forEach((kry) => {
    defaultMitra.push({
      id: kry.idMitraTerkait || `MTR-${kry.id}`,
      kode: kry.nik || kry.id,
      nama: kry.nama,
      role: 'KARYAWAN',
      telepon: kry.telepon || '-',
      alamat: kry.alamat || '-',
      status: 'AKTIF',
    });
  });

  return {
    profilPerusahaan: getDefaultProfilPerusahaan(),
    rekening: getDefaultRekeningList(),
    mitra: defaultMitra,
    karyawan: defaultKaryawan,
    upahHarian: [],
    penggajian: [],
    produk,
    stokBarang,
    stokHasilBumi,
    penjualan: [],
    pembelianBarang: [],
    pembelianHasilBumi: [],
    penjualanHasilBumi: [],
    kasbonUang: [],
    bayarBon: [],
    transferRekening: [],
    pengeluaran: [],
    pencairanTitipan: [],
    brilink: [],
    uangMasuk: [],
    inventaris: [],
    masterItemPengeluaran: [],
    suratJalan: [],
    rekapCtr: getDefaultRekapCtrContracts(),
    tagihanPiutangMitra: [],
    tutupBukuBulanan: [],
    dismissedRekapCtrRefs: [],
    deletedTransactionIds: [],
    dokumenPerusahaan: [],
    auditStokLogs: [],
    riwayatUbahSaldo: [],
    tutupBukuRekening: [],
    rekeningKoranMarkupMap: {},
    tambangProyekConfig: {
      idMitraTambang: 'MTR-274657',
      namaProyek: 'Proyek Bersama Tambang Pulau Kemuning',
      anggotaMitraIds: [],
      updatedAt: '',
    },
    karyawanTambang: [],
    gajiHarianTambang: [],
    mutasiKaryawanTambang: [],
    auditLogs: [
      {
        id: 'LOG-INIT',
        timestamp: now.iso,
        tanggal: now.tanggal,
        jam: now.jam,
        user: 'KasirWap',
        jenisTransaksi: 'CREATE',
        idTransaksi: 'SYS-INIT',
        detail: 'Sistem siap: 35 Master Item Pondasi & 4 Karyawan Riil (Fahlevi, Lupi, Samlawi, Argon) terdaftar untuk PT Wijaya Agro.',
        nominal: 0,
      },
    ],
  };
}

class DatabaseManager {
  private db: DatabaseSchema;
  private isWriting = false;

  constructor() {
    this.ensureDirectory();
    this.lastBackupTime = Date.now();
    this.db = this.load();
    this.reconcileRelationalIntegrity();
    this.synchronizeVirtualAccounts();
    this.saveDirect(this.db);
  }

  private load(): DatabaseSchema {
    try {
      const sourceFile = fs.existsSync(DB_FILE)
        ? DB_FILE
        : fs.existsSync(LEGACY_DB_FILE)
          ? LEGACY_DB_FILE
          : null;
      if (sourceFile) {
        const raw = fs.readFileSync(sourceFile, 'utf-8');
        const parsed = JSON.parse(raw);
        const defaultRekening = getDefaultRekeningList();

        const merged: DatabaseSchema = {
          profilPerusahaan: parsed.profilPerusahaan && parsed.profilPerusahaan.namaPerusahaan ? parsed.profilPerusahaan : getDefaultProfilPerusahaan(),
          rekening: Array.isArray(parsed.rekening) && parsed.rekening.length > 0 ? parsed.rekening : defaultRekening,
          mitra: Array.isArray(parsed.mitra) ? parsed.mitra : [],
          karyawan: Array.isArray(parsed.karyawan) ? parsed.karyawan : [],
          upahHarian: Array.isArray(parsed.upahHarian) ? parsed.upahHarian : [],
          penggajian: Array.isArray(parsed.penggajian) ? parsed.penggajian : [],
          produk: Array.isArray(parsed.produk) ? parsed.produk : [],
          stokBarang: Array.isArray(parsed.stokBarang) ? parsed.stokBarang : [],
          stokHasilBumi: Array.isArray(parsed.stokHasilBumi) ? parsed.stokHasilBumi : [],
          penjualan: Array.isArray(parsed.penjualan) ? parsed.penjualan : [],
          pembelianBarang: Array.isArray(parsed.pembelianBarang) ? parsed.pembelianBarang : [],
          pembelianHasilBumi: Array.isArray(parsed.pembelianHasilBumi) ? parsed.pembelianHasilBumi : [],
          penjualanHasilBumi: Array.isArray(parsed.penjualanHasilBumi) ? parsed.penjualanHasilBumi : [],
          kasbonUang: Array.isArray(parsed.kasbonUang) ? parsed.kasbonUang : [],
          bayarBon: Array.isArray(parsed.bayarBon) ? parsed.bayarBon : [],
          transferRekening: Array.isArray(parsed.transferRekening) ? parsed.transferRekening : [],
          pengeluaran: Array.isArray(parsed.pengeluaran) ? parsed.pengeluaran : [],
          pencairanTitipan: Array.isArray(parsed.pencairanTitipan) ? parsed.pencairanTitipan : [],
          brilink: Array.isArray(parsed.brilink) ? parsed.brilink : [],
          uangMasuk: Array.isArray(parsed.uangMasuk) ? parsed.uangMasuk : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          divisi: Array.isArray(parsed.divisi) ? parsed.divisi : [],
          kategoriProduk: Array.isArray(parsed.kategoriProduk) ? parsed.kategoriProduk : [],
          cashOpnameLogs: Array.isArray(parsed.cashOpnameLogs) ? parsed.cashOpnameLogs : [],
          auditStokLogs: Array.isArray(parsed.auditStokLogs) ? parsed.auditStokLogs : [],
          inventaris: Array.isArray(parsed.inventaris) ? parsed.inventaris : [],
          masterItemPengeluaran: Array.isArray(parsed.masterItemPengeluaran) ? parsed.masterItemPengeluaran : [],
          suratJalan: Array.isArray(parsed.suratJalan) ? parsed.suratJalan : [],
          rekapCtr: Array.isArray(parsed.rekapCtr) ? parsed.rekapCtr : [],
          tagihanPiutangMitra: Array.isArray(parsed.tagihanPiutangMitra)
            ? parsed.tagihanPiutangMitra.map((t: any) => ({
                ...t,
                klasifikasi: normalizeKlasifikasiTagihanPiutang(t?.klasifikasi),
              }))
            : [],
          tutupBukuBulanan: Array.isArray(parsed.tutupBukuBulanan) ? parsed.tutupBukuBulanan : [],
          deletedHasilBumiKodes: Array.isArray(parsed.deletedHasilBumiKodes) ? parsed.deletedHasilBumiKodes : [],
          deletedMasterPengeluaranNames: Array.isArray(parsed.deletedMasterPengeluaranNames)
            ? parsed.deletedMasterPengeluaranNames
            : [],
          deletedProdukKodes: Array.isArray(parsed.deletedProdukKodes)
            ? parsed.deletedProdukKodes
            : [],
          dismissedRekapCtrRefs: Array.isArray(parsed.dismissedRekapCtrRefs)
            ? parsed.dismissedRekapCtrRefs
            : [],
          deletedTransactionIds: Array.isArray(parsed.deletedTransactionIds)
            ? parsed.deletedTransactionIds
            : [],
          deletedArchive: Array.isArray(parsed.deletedArchive) ? parsed.deletedArchive : [],
          dokumenPerusahaan: Array.isArray(parsed.dokumenPerusahaan) ? parsed.dokumenPerusahaan : [],
          riwayatUbahSaldo: Array.isArray(parsed.riwayatUbahSaldo) ? parsed.riwayatUbahSaldo : [],
          tutupBukuRekening: Array.isArray(parsed.tutupBukuRekening) ? parsed.tutupBukuRekening : [],
          rekeningKoranCheck:
            parsed.rekeningKoranCheck && typeof parsed.rekeningKoranCheck === 'object'
              ? {
                  siklusLabel: String(parsed.rekeningKoranCheck.siklusLabel || 'Siklus Pengecekan Berjalan'),
                  startedAt: String(parsed.rekeningKoranCheck.startedAt || ''),
                  updatedAt: String(parsed.rekeningKoranCheck.updatedAt || ''),
                  lastOpenedMitraId: parsed.rekeningKoranCheck.lastOpenedMitraId || undefined,
                  lastOpenedMitraNama: parsed.rekeningKoranCheck.lastOpenedMitraNama || undefined,
                  lastOpenedMitraKode: parsed.rekeningKoranCheck.lastOpenedMitraKode || undefined,
                  lastOpenedAt: parsed.rekeningKoranCheck.lastOpenedAt || undefined,
                  lastOpenedTanggal: parsed.rekeningKoranCheck.lastOpenedTanggal || undefined,
                  lastOpenedJam: parsed.rekeningKoranCheck.lastOpenedJam || undefined,
                  checkedMap:
                    parsed.rekeningKoranCheck.checkedMap &&
                    typeof parsed.rekeningKoranCheck.checkedMap === 'object'
                      ? parsed.rekeningKoranCheck.checkedMap
                      : {},
                }
              : undefined,
          rekeningKoranMarkupMap:
            parsed.rekeningKoranMarkupMap &&
            typeof parsed.rekeningKoranMarkupMap === 'object'
              ? parsed.rekeningKoranMarkupMap
              : {},
          tambangProyekConfig:
            parsed.tambangProyekConfig && typeof parsed.tambangProyekConfig === 'object'
              ? {
                  idMitraTambang: String(parsed.tambangProyekConfig.idMitraTambang || 'MTR-274657'),
                  namaProyek: String(
                    parsed.tambangProyekConfig.namaProyek || 'Proyek Bersama Tambang Pulau Kemuning'
                  ),
                  anggotaMitraIds: Array.isArray(parsed.tambangProyekConfig.anggotaMitraIds)
                    ? Array.from(
                        new Set(
                          parsed.tambangProyekConfig.anggotaMitraIds
                            .map((x: unknown) => String(x || '').trim())
                            .filter(Boolean)
                        )
                      )
                    : [],
                  updatedAt: String(parsed.tambangProyekConfig.updatedAt || ''),
                }
              : {
                  idMitraTambang: 'MTR-274657',
                  namaProyek: 'Proyek Bersama Tambang Pulau Kemuning',
                  anggotaMitraIds: [],
                  updatedAt: '',
                },
          karyawanTambang: Array.isArray(parsed.karyawanTambang) ? parsed.karyawanTambang : [],
          gajiHarianTambang: Array.isArray(parsed.gajiHarianTambang) ? parsed.gajiHarianTambang : [],
          mutasiKaryawanTambang: Array.isArray(parsed.mutasiKaryawanTambang)
            ? parsed.mutasiKaryawanTambang
            : [],
          writeAuthConfig:
            parsed.writeAuthConfig && typeof parsed.writeAuthConfig.passwordHash === 'string'
              ? {
                  passwordHash: parsed.writeAuthConfig.passwordHash,
                  updatedAt: String(parsed.writeAuthConfig.updatedAt || ''),
                }
              : undefined,
        };

        if (!Array.isArray(merged.karyawan)) {
          merged.karyawan = [];
        }

        if (!Array.isArray(merged.mitra)) {
          merged.mitra = [];
        }

        // Ensure every employee has a single unified account in Mitra (Karyawan juga bisa jadi Mitra)
        for (const kry of merged.karyawan) {
          const mtrId = kry.idMitraTerkait || `MTR-${kry.id}`;
          const cleanKryName = String(kry.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim();
          const existing = merged.mitra.find(
            (m) =>
              m.id === mtrId ||
              m.idKaryawanTerkait === kry.id ||
              (kry.nik && m.kode === kry.nik) ||
              (!m.isAnakPerusahaan &&
                m.role !== 'ANAK_PERUSAHAAN' &&
                String(m.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim().toLowerCase() ===
                  cleanKryName.toLowerCase())
          );
          if (!existing) {
            merged.mitra.push({
              id: mtrId,
              kode: kry.nik || kry.id,
              nama: cleanKryName,
              role: 'KARYAWAN',
              telepon: kry.telepon || '-',
              alamat: kry.alamat || '-',
              status: 'AKTIF',
              isKaryawan: true,
              idKaryawanTerkait: kry.id,
              catatan: `Karyawan: ${kry.jabatan || 'Staff'} (Divisi ${kry.divisi || kry.departemen || 'Gudang'})`,
            });
          } else {
            kry.idMitraTerkait = existing.id;
            existing.isKaryawan = true;
            existing.idKaryawanTerkait = kry.id;
            if (existing.nama.endsWith(' (Karyawan)')) {
              existing.nama = cleanKryName;
            }
            if (!existing.catatan) {
              existing.catatan = `Karyawan: ${kry.jabatan || 'Staff'} (Divisi ${kry.divisi || kry.departemen || 'Gudang'})`;
            }
          }
        }

        const defaultProdukData = getDefaultProdukDagangList();
        const defaultHasilBumi = getDefaultHasilBumiList();

        // Clean out old PRD-08 (Kopi TTP) from product lists if present
        merged.produk = merged.produk.filter((p) => p.kode !== 'PRD-08');
        merged.stokBarang = merged.stokBarang.filter((s) => s.kode !== 'PRD-08');
        // Clean out KOPI JALAN from stokHasilBumi
        merged.stokHasilBumi = merged.stokHasilBumi.filter((h) => h.kode !== 'HB-01B' && !h.nama.toUpperCase().includes('KOPI JALAN'));

        // Ensure all 1 to 8 Hasil Bumi items exist as foundational system master unless explicitly deleted by user
        const deletedHbSet = new Set(
          (merged.deletedHasilBumiKodes || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
        );
        for (const defHb of defaultHasilBumi) {
          if (deletedHbSet.has(defHb.kode.toUpperCase()) || deletedHbSet.has(defHb.nama.trim().toUpperCase())) {
            continue;
          }
          if (!merged.stokHasilBumi.some((h) => h.kode === defHb.kode || h.nama.toUpperCase() === defHb.nama.toUpperCase())) {
            merged.stokHasilBumi.push({ ...defHb });
          }
        }

        // Ensure all 9 to 35 Produk Dagang exist as foundational system master unless deleted by user
        const deletedProdSet = new Set(
          (merged.deletedProdukKodes || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
        );
        for (const defPr of defaultProdukData.produk) {
          if (deletedProdSet.has(defPr.kode.toUpperCase()) || deletedProdSet.has(defPr.nama.trim().toUpperCase())) {
            continue;
          }
          if (!merged.produk.some((p) => p.kode === defPr.kode || p.nama.toUpperCase() === defPr.nama.toUpperCase())) {
            merged.produk.push({ ...defPr });
          }
        }
        for (const defSt of defaultProdukData.stokBarang) {
          if (deletedProdSet.has(defSt.kode.toUpperCase()) || deletedProdSet.has(defSt.namaProduk.trim().toUpperCase())) {
            continue;
          }
          if (!merged.stokBarang.some((s) => s.kode === defSt.kode || s.namaProduk.toUpperCase() === defSt.namaProduk.toUpperCase())) {
            merged.stokBarang.push({ ...defSt });
          }
        }

        // Ensure all default company accounts exist in merged.rekening
        for (const defRek of defaultRekening) {
          if (!merged.rekening.some((r) => r.kode === defRek.kode)) {
            merged.rekening.push({ ...defRek });
          }
        }

        // Categorize accounts cleanly (including Anak Perusahaan such as DP Parabot)
        for (const rek of merged.rekening) {
          const isDpParabot =
            rek.kode === 'REK-DPPARABO' ||
            rek.kode === 'DPPARABOT' ||
            (!rek.isVirtual && rek.nama.toLowerCase().includes('dp parabot'));

          if (isDpParabot || rek.isAnakPerusahaan || rek.kategori === 'ANAK_PERUSAHAAN') {
            rek.kategori = 'ANAK_PERUSAHAAN';
            rek.isAnakPerusahaan = true;
            rek.isVirtual = false;
            delete rek.rekeningIndukPenyimpan;
          } else {
            const defRek = defaultRekening.find((d) => d.kode === rek.kode);
            if (defRek) {
              rek.kategori = defRek.kategori;
              rek.rekeningIndukPenyimpan = defRek.rekeningIndukPenyimpan;
              if (defRek.kategori === 'VIRTUAL_SISTEM') {
                rek.isVirtual = true;
                delete rek.rekeningIndukPenyimpan;
              }
            } else if (rek.kode === 'BON01' || rek.kode === 'TIT01' || rek.kode === 'SINKRON' || rek.kode === 'BER01') {
              rek.kategori = 'VIRTUAL_SISTEM';
              rek.isVirtual = true;
              delete rek.rekeningIndukPenyimpan;
            } else if (rek.kategori === 'OPERASIONAL_DIVISI' || rek.kode.startsWith('REK-') || rek.kode.startsWith('DIV-')) {
              rek.kategori = 'OPERASIONAL_DIVISI';
              rek.isVirtual = false;
              rek.rekeningIndukPenyimpan = rek.rekeningIndukPenyimpan || 'KAS01';
            } else {
              rek.kategori = 'PERUSAHAAN';
              rek.isVirtual = false;
            }
          }
        }

        this.recoverTagihanPiutangFromAuditLogs(merged);
        return merged;
      }
    } catch (err) {
      console.error('Failed to read db file, creating clean default:', err);
    }
    const fresh = getDefaultDatabase();
    this.saveDirect(fresh);
    return fresh;
  }

  private ensureDirectory() {
    try {
      if (!fs.existsSync(RUNTIME_CACHE_DIR)) {
        fs.mkdirSync(RUNTIME_CACHE_DIR, { recursive: true });
      }
      if (!fs.existsSync(TEMP_BACKUP_DIR)) {
        fs.mkdirSync(TEMP_BACKUP_DIR, { recursive: true });
      }
    } catch (dirErr) {
      console.warn('Runtime temp directory check skipped:', dirErr);
    }
  }

  private lastBackupTime = 0;

  private saveDirect(data: DatabaseSchema) {
    try {
      this.ensureDirectory();
      const tempFile = `${DB_FILE}.tmp.${Date.now()}`;
      const jsonStr = JSON.stringify(data);
      fs.writeFileSync(tempFile, jsonStr, 'utf-8');
      fs.renameSync(tempFile, DB_FILE);

      // Persist to workspace root data/wijaya_agro_erp.json as durable local backup
      try {
        const legacyDir = path.dirname(LEGACY_DB_FILE);
        if (!fs.existsSync(legacyDir)) {
          fs.mkdirSync(legacyDir, { recursive: true });
        }
        fs.writeFileSync(LEGACY_DB_FILE, jsonStr, 'utf-8');
      } catch (legacyWriteErr) {
        // Non-blocking
      }

      // Automatic rolling backup in OS temp directory (outside workspace bundle, max 5 files)
      const nowTime = Date.now();
      if (nowTime - this.lastBackupTime > 15 * 60 * 1000) {
        try {
          const d = new Date();
          const dateStr = d.toISOString().split('T')[0];
          const backupFile = path.join(TEMP_BACKUP_DIR, `backup_${dateStr}_${d.getHours()}h.json`);
          fs.writeFileSync(backupFile, jsonStr, 'utf-8');
          this.lastBackupTime = nowTime;

          const files = fs.readdirSync(TEMP_BACKUP_DIR).filter((f) => f.endsWith('.json')).sort();
          if (files.length > 5) {
            for (let i = 0; i < files.length - 5; i++) {
              fs.unlinkSync(path.join(TEMP_BACKUP_DIR, files[i]));
            }
          }
        } catch (backupErr) {
          console.warn('Auto backup skipped:', backupErr);
        }
      }
    } catch (writeErr) {
      console.warn('Local runtime cache write skipped:', writeErr);
    }
  }

  public save() {
    this.reconcileRelationalIntegrity();
    this.synchronizeVirtualAccounts();
    this.saveDirect(this.db);
    try {
      supabaseSyncEngine.triggerAutoSync(this.db);
    } catch {
      // Non-blocking background sync
    }
  }

  public get(): DatabaseSchema {
    return this.db;
  }

  private normalizeTombstoneId(raw: unknown): string {
    return String(raw || '').trim().toUpperCase();
  }

  private collectTrackedTransactionIds(db: DatabaseSchema): Set<string> {
    const ids = new Set<string>();
    const pushId = (raw: unknown) => {
      const norm = this.normalizeTombstoneId(raw);
      if (norm) ids.add(norm);
    };
    for (const p of db.penjualan || []) pushId(p?.noPenjualan || (p as any)?.id);
    for (const pb of db.pembelianBarang || []) pushId(pb?.noPembelian || (pb as any)?.id);
    for (const ph of db.pembelianHasilBumi || []) pushId(ph?.noPembelian || (ph as any)?.id);
    for (const pjh of db.penjualanHasilBumi || []) pushId(pjh?.noPenjualan || (pjh as any)?.id);
    for (const kb of db.kasbonUang || []) pushId(kb?.idTransaksi || (kb as any)?.id);
    for (const bb of db.bayarBon || []) pushId(bb?.idTransaksi || (bb as any)?.id);
    for (const tr of db.transferRekening || []) pushId(tr?.noTransfer || (tr as any)?.id);
    for (const pe of db.pengeluaran || []) pushId(pe?.idTransaksi || (pe as any)?.id);
    for (const pt of db.pencairanTitipan || []) pushId(pt?.idPencairan || (pt as any)?.id);
    for (const br of db.brilink || []) pushId(br?.idTransaksi || (br as any)?.id);
    for (const um of db.uangMasuk || []) pushId(um?.idTransaksi || (um as any)?.id);
    for (const u of db.upahHarian || []) pushId(u?.id);
    for (const g of db.penggajian || []) pushId(g?.id);
    for (const sj of db.suratJalan || []) pushId(sj?.noInvoice || sj?.id);
    for (const ctr of db.rekapCtr || []) pushId(ctr?.id || (ctr?.noUrut ? `CTR-${ctr.noUrut}` : ''));
    for (const tgh of db.tagihanPiutangMitra || []) pushId(tgh?.id);
    for (const inv of db.inventaris || []) pushId(inv?.id || inv?.kode);
    for (const doc of db.dokumenPerusahaan || []) pushId(doc?.id);
    return ids;
  }

  private findTrackedRecordSnapshot(
    db: DatabaseSchema,
    targetNormId: string
  ): {
    tabel: string;
    labelJenis: string;
    tanggalAsli: string;
    pihakTerkait: string;
    nominal: number;
    rekening: string;
    keterangan: string;
    snapshot: Record<string, any>;
  } | null {
    const tables: Array<{
      key: keyof DatabaseSchema;
      label: string;
      getId: (x: any) => unknown;
      getNominal: (x: any) => number;
      getPihak: (x: any) => string;
      getRek: (x: any) => string;
    }> = [
      { key: 'penjualan', label: 'Penjualan Barang', getId: (x) => x?.noPenjualan || x?.id, getNominal: (x) => Number(x?.total || x?.totalNominal || 0), getPihak: (x) => x?.namaMitra || x?.pelanggan || '-', getRek: (x) => x?.rekeningTujuan || x?.rekening || x?.metodePembayaran || '-' },
      { key: 'pembelianBarang', label: 'Pembelian Barang', getId: (x) => x?.noPembelian || x?.id, getNominal: (x) => Number(x?.total || x?.totalNominal || 0), getPihak: (x) => x?.namaSupplier || x?.namaMitra || '-', getRek: (x) => x?.rekeningSumber || x?.metodePembayaran || '-' },
      { key: 'pembelianHasilBumi', label: 'Pembelian Hasil Bumi', getId: (x) => x?.noPembelian || x?.id, getNominal: (x) => Number(x?.totalNominal || x?.total || 0), getPihak: (x) => x?.namaMitra || '-', getRek: (x) => x?.rekeningSumber || x?.metodePembayaran || '-' },
      { key: 'penjualanHasilBumi', label: 'Penjualan Hasil Bumi', getId: (x) => x?.noPenjualan || x?.id, getNominal: (x) => Number(x?.totalNominal || x?.total || 0), getPihak: (x) => x?.namaBuyer || x?.namaMitra || '-', getRek: (x) => x?.rekeningTujuan || x?.metodePembayaran || '-' },
      { key: 'kasbonUang', label: 'Kasbon Uang', getId: (x) => x?.idTransaksi || x?.id, getNominal: (x) => Number(x?.nominal || 0), getPihak: (x) => x?.namaMitra || '-', getRek: (x) => x?.rekeningSumber || x?.metode || '-' },
      { key: 'bayarBon', label: 'Bayar Bon Mitra', getId: (x) => x?.idTransaksi || x?.id, getNominal: (x) => Number(x?.nominalBayar || x?.nominal || 0), getPihak: (x) => x?.namaMitra || '-', getRek: (x) => x?.rekeningTujuan || x?.metode || '-' },
      { key: 'transferRekening', label: 'Transfer Rekening', getId: (x) => x?.noTransfer || x?.id, getNominal: (x) => Number(x?.nominal || 0), getPihak: (x) => x?.namaMitraTerkait || `${x?.rekeningSumber || ''} → ${x?.rekeningTujuan || ''}`, getRek: (x) => `${x?.rekeningSumber || ''} → ${x?.rekeningTujuan || ''}` },
      { key: 'pengeluaran', label: 'Pengeluaran', getId: (x) => x?.idTransaksi || x?.id, getNominal: (x) => Number(x?.nominal || 0), getPihak: (x) => `${x?.divisi || ''} · ${x?.namaItem || x?.kategori || ''}`.trim(), getRek: (x) => x?.rekeningSumber || '-' },
      { key: 'pencairanTitipan', label: 'Pencairan Titipan', getId: (x) => x?.idPencairan || x?.id, getNominal: (x) => Number(x?.nominalPencairan || x?.nominal || 0), getPihak: (x) => x?.namaMitra || '-', getRek: (x) => x?.rekeningSumber || x?.metodePembayaran || '-' },
      { key: 'brilink', label: 'BRILink', getId: (x) => x?.idTransaksi || x?.id, getNominal: (x) => Number(x?.nominalPokok || x?.nominal || 0), getPihak: (x) => x?.namaPelanggan || '-', getRek: (x) => x?.rekeningTujuan || x?.rekeningSumber || 'BRI01' },
      { key: 'uangMasuk', label: 'Uang Masuk', getId: (x) => x?.idTransaksi || x?.id, getNominal: (x) => Number(x?.nominal || 0), getPihak: (x) => x?.namaPengirim || x?.pengirim || x?.kategori || '-', getRek: (x) => x?.rekeningTujuan || '-' },
      { key: 'upahHarian', label: 'Upah Harian', getId: (x) => x?.id, getNominal: (x) => Number(x?.totalUpah || x?.upahHarian || 0), getPihak: (x) => x?.namaKaryawan || '-', getRek: (x) => x?.divisi || '-' },
      { key: 'penggajian', label: 'Penggajian / Bonus', getId: (x) => x?.id, getNominal: (x) => Number(x?.totalGajiKotor || x?.bonus || x?.gajiBersih || 0), getPihak: (x) => x?.namaKaryawan || '-', getRek: (x) => x?.rekeningSumber || '-' },
      { key: 'suratJalan', label: 'Surat Jalan', getId: (x) => x?.noInvoice || x?.id, getNominal: (x) => Number(x?.totalTagihan || x?.totalNominal || 0), getPihak: (x) => x?.namaMitra || x?.namaBuyer || '-', getRek: (x) => x?.rekeningTujuan || '-' },
      { key: 'inventaris', label: 'Inventaris', getId: (x) => x?.id || x?.kode, getNominal: (x) => Number(x?.nilaiPerolehan || x?.harga || 0), getPihak: (x) => x?.nama || '-', getRek: (x) => x?.divisi || '-' },
    ];

    for (const def of tables) {
      const list = db[def.key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (this.normalizeTombstoneId(def.getId(item)) === targetNormId) {
          const cleanSnap: Record<string, any> = { ...(item as any) };
          for (const heavyKey of ['fotoNota', 'fotoBukti', 'fotoKuitansi', 'fotoItem', 'fotoStnk', 'fotoTimbangan', 'fotoNotaList']) {
            const v = cleanSnap[heavyKey];
            if (typeof v === 'string' && v.startsWith('data:image/')) {
              delete cleanSnap[heavyKey];
            } else if (Array.isArray(v)) {
              cleanSnap[heavyKey] = v.filter((u: any) => typeof u === 'string' && !u.startsWith('data:image/'));
            }
          }
          return {
            tabel: String(def.key),
            labelJenis: def.label,
            tanggalAsli: String((item as any)?.tanggal || (item as any)?.tanggalKerja || '-'),
            pihakTerkait: String(def.getPihak(item) || '-'),
            nominal: Math.round(def.getNominal(item) || 0),
            rekening: String(def.getRek(item) || '-'),
            keterangan: String((item as any)?.keterangan || (item as any)?.catatan || (item as any)?.tugasPekerjaan || '-'),
            snapshot: cleanSnap,
          };
        }
      }
    }
    return null;
  }

  private purgeDeletedTransactions(db: DatabaseSchema) {
    if (!Array.isArray(db.deletedTransactionIds) || db.deletedTransactionIds.length === 0) {
      return;
    }
    const deletedSet = new Set(
      db.deletedTransactionIds.map((id) => this.normalizeTombstoneId(id)).filter(Boolean)
    );
    if (deletedSet.size === 0) return;

    const keepIfNotDeleted = <T,>(list: T[] | undefined, getId: (item: T) => unknown): T[] => {
      if (!Array.isArray(list)) return [];
      return list.filter((item) => {
        const id = this.normalizeTombstoneId(getId(item));
        return !id || !deletedSet.has(id);
      });
    };

    db.penjualan = keepIfNotDeleted(db.penjualan, (p) => p?.noPenjualan || (p as any)?.id);
    db.pembelianBarang = keepIfNotDeleted(db.pembelianBarang, (pb) => pb?.noPembelian || (pb as any)?.id);
    db.pembelianHasilBumi = keepIfNotDeleted(db.pembelianHasilBumi, (ph) => ph?.noPembelian || (ph as any)?.id);
    db.penjualanHasilBumi = keepIfNotDeleted(db.penjualanHasilBumi, (pjh) => pjh?.noPenjualan || (pjh as any)?.id);
    db.kasbonUang = keepIfNotDeleted(db.kasbonUang, (kb) => kb?.idTransaksi || (kb as any)?.id);
    db.bayarBon = keepIfNotDeleted(db.bayarBon, (bb) => bb?.idTransaksi || (bb as any)?.id);
    db.transferRekening = keepIfNotDeleted(db.transferRekening, (tr) => tr?.noTransfer || (tr as any)?.id);
    db.pengeluaran = keepIfNotDeleted(db.pengeluaran, (pe) => pe?.idTransaksi || (pe as any)?.id);
    db.pencairanTitipan = keepIfNotDeleted(db.pencairanTitipan, (pt) => pt?.idPencairan || (pt as any)?.id);
    db.brilink = keepIfNotDeleted(db.brilink, (br) => br?.idTransaksi || (br as any)?.id);
    db.uangMasuk = keepIfNotDeleted(db.uangMasuk, (um) => um?.idTransaksi || (um as any)?.id);
    db.upahHarian = keepIfNotDeleted(db.upahHarian, (u) => u?.id);
    db.penggajian = keepIfNotDeleted(db.penggajian, (g) => g?.id);
    db.suratJalan = keepIfNotDeleted(db.suratJalan, (sj) => sj?.noInvoice || sj?.id);
    db.rekapCtr = keepIfNotDeleted(db.rekapCtr, (ctr) => ctr?.id || (ctr?.noUrut ? `CTR-${ctr.noUrut}` : ''));
    db.tagihanPiutangMitra = keepIfNotDeleted(db.tagihanPiutangMitra, (tgh) => tgh?.id);
    db.inventaris = keepIfNotDeleted(db.inventaris, (inv) => inv?.id || inv?.kode);
    db.dokumenPerusahaan = keepIfNotDeleted(db.dokumenPerusahaan, (doc) => doc?.id);
  }

  private mergeListById<T>(
    localList: T[] | undefined,
    incomingList: T[] | undefined,
    getId: (item: T) => string,
    options?: { authoritativeCloud?: boolean; deletedSet?: Set<string> }
  ): T[] {
    const local = Array.isArray(localList) ? localList : [];
    const incoming = Array.isArray(incomingList) ? incomingList : [];
    const authoritativeCloud = Boolean(options?.authoritativeCloud);
    const deletedSet = options?.deletedSet;
    const map = new Map<string, T>();

    const isTombstoned = (rawId: string): boolean => {
      if (!deletedSet || deletedSet.size === 0) return false;
      return deletedSet.has(this.normalizeTombstoneId(rawId));
    };

    const getItemTime = (it: any): number => {
      if (!it) return 0;
      const raw =
        it.updateTerakhir ||
        it.terakhirUpdate ||
        it.updatedAt ||
        it.createdAt ||
        it.timestamp ||
        0;
      return new Date(raw).getTime() || 0;
    };

    // Helper to preserve local physical nota captures (stripped from Cloud JSONB) without resurrecting deleted rows
    const preservePhotosOnly = (cloudItem: any, localItem: any) => {
      if (!cloudItem || !localItem) return;
      const photoFields = ['fotoNota', 'fotoBukti', 'fotoKuitansi', 'fotoItem', 'fotoStnk', 'fotoTimbangan'];
      for (const pf of photoFields) {
        if (!cloudItem[pf] && localItem[pf]) cloudItem[pf] = localItem[pf];
      }
      if (
        (!cloudItem.fotoNotaList || cloudItem.fotoNotaList.length === 0) &&
        Array.isArray(localItem.fotoNotaList) &&
        localItem.fotoNotaList.length > 0
      ) {
        cloudItem.fotoNotaList = [...localItem.fotoNotaList];
      }
    };

    // Helper to merge images & critical stock/price fields bidirectionally (non-authoritative merge only)
    const reconcilePair = (a: any, b: any) => {
      if (!a || !b) return;
      // 1. Photo guard: never lose image captures from physical notas
      const photoFields = ['fotoNota', 'fotoBukti', 'fotoKuitansi', 'fotoItem', 'fotoStnk', 'fotoTimbangan'];
      for (const pf of photoFields) {
        if (!a[pf] && b[pf]) a[pf] = b[pf];
        if (!b[pf] && a[pf]) b[pf] = a[pf];
      }
      if ((!a.fotoNotaList || a.fotoNotaList.length === 0) && Array.isArray(b.fotoNotaList) && b.fotoNotaList.length > 0) {
        a.fotoNotaList = [...b.fotoNotaList];
      }
      if ((!b.fotoNotaList || b.fotoNotaList.length === 0) && Array.isArray(a.fotoNotaList) && a.fotoNotaList.length > 0) {
        b.fotoNotaList = [...a.fotoNotaList];
      }

      // 2. Stock guard: if one has stokAwal or active stock and the other has 0/blank, preserve stock!
      if (b.stokAwal !== undefined && a.stokAwal === undefined) {
        a.stokAwal = b.stokAwal;
        a.modalAwalTotal = a.modalAwalTotal ?? b.modalAwalTotal;
        a.rataRataModalAwal = a.rataRataModalAwal ?? b.rataRataModalAwal;
        a.keteranganStokAwal = a.keteranganStokAwal ?? b.keteranganStokAwal;
        a.tanggalInputStokAwal = a.tanggalInputStokAwal ?? b.tanggalInputStokAwal;
      }
      if (a.stokAwal !== undefined && b.stokAwal === undefined) {
        b.stokAwal = a.stokAwal;
        b.modalAwalTotal = b.modalAwalTotal ?? a.modalAwalTotal;
        b.rataRataModalAwal = b.rataRataModalAwal ?? a.rataRataModalAwal;
        b.keteranganStokAwal = b.keteranganStokAwal ?? a.keteranganStokAwal;
        b.tanggalInputStokAwal = b.tanggalInputStokAwal ?? a.tanggalInputStokAwal;
      }
      if ((b.stok || 0) > 0 && (a.stok || 0) === 0) {
        a.stok = b.stok;
      }
      if ((a.stok || 0) > 0 && (b.stok || 0) === 0) {
        b.stok = a.stok;
      }
      if ((b.stokAwal || 0) > 0 && (a.stokAwal || 0) === 0) {
        a.stokAwal = b.stokAwal;
      }
      if ((a.stokAwal || 0) > 0 && (b.stokAwal || 0) === 0) {
        b.stokAwal = a.stokAwal;
      }

      // 3. Price guard: if one has real harga and the other is 0, preserve real harga
      if ((b.hargaJual || 0) > 0 && (a.hargaJual || 0) === 0) {
        a.hargaJual = b.hargaJual;
        a.hargaBeli = a.hargaBeli || b.hargaBeli;
        a.hargaKhususRekanan = a.hargaKhususRekanan || b.hargaKhususRekanan;
      }
      if ((a.hargaJual || 0) > 0 && (b.hargaJual || 0) === 0) {
        b.hargaJual = a.hargaJual;
        b.hargaBeli = b.hargaBeli || a.hargaBeli;
        b.hargaKhususRekanan = b.hargaKhususRekanan || a.hargaKhususRekanan;
      }
    };

    // 1. First put incoming items from cloud (filtering out any tombstoned IDs)
    for (const item of incoming) {
      if (item) {
        const id = getId(item);
        if (id && !isTombstoned(id)) {
          map.set(id, item);
        }
      }
    }

    // 2. Reconcile with local items
    for (const item of local) {
      if (item) {
        const id = getId(item);
        if (id && !isTombstoned(id)) {
          const existing = map.get(id);
          if (authoritativeCloud) {
            // Cloud is Single Source of Truth: NEVER resurrect rows deleted in Cloud and NEVER overwrite Cloud edits with stale local copies.
            // Only carry over local inline nota photos stripped from Cloud JSONB.
            if (existing) {
              preservePhotosOnly(existing, item);
            }
          } else if (!existing) {
            map.set(id, item);
          } else {
            reconcilePair(existing, item);
            const incomingTime = getItemTime(existing);
            const localTime = getItemTime(item);
            if (localTime > incomingTime) {
              map.set(id, item);
            }
          }
        }
      }
    }

    return Array.from(map.values());
  }

  private mergeTombstoneArrays(
    localArr: string[] | undefined,
    incomingArr: string[] | undefined,
    options?: { skipLocalUnion?: boolean; maxItems?: number }
  ): string[] {
    const incoming = Array.isArray(incomingArr) ? incomingArr : [];
    const local = options?.skipLocalUnion ? [] : Array.isArray(localArr) ? localArr : [];
    const merged: string[] = [];
    const seen = new Set<string>();
    // Preserve incoming first, then any local tombstones so deletions never vanish across syncs
    for (const raw of [...incoming, ...local]) {
      const clean = String(raw || '').trim();
      const key = clean.toUpperCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    }
    const maxItems = options?.maxItems || 2500;
    return merged.length > maxItems ? merged.slice(merged.length - maxItems) : merged;
  }

  private applyIncomingSnapshot(
    incoming: DatabaseSchema,
    options?: { authoritativeCloud?: boolean; skipLocalTombstoneUnion?: boolean }
  ) {
    const authoritativeCloud = Boolean(options?.authoritativeCloud);
    const skipLocalUnion = Boolean(options?.skipLocalTombstoneUnion);

    // 1. Merge tombstones FIRST so deleted items are never resurrected during list hydration
    this.db.deletedHasilBumiKodes = this.mergeTombstoneArrays(
      this.db.deletedHasilBumiKodes,
      incoming.deletedHasilBumiKodes,
      { skipLocalUnion, maxItems: 500 }
    );
    this.db.deletedMasterPengeluaranNames = this.mergeTombstoneArrays(
      this.db.deletedMasterPengeluaranNames,
      incoming.deletedMasterPengeluaranNames,
      { skipLocalUnion, maxItems: 500 }
    );
    this.db.deletedProdukKodes = this.mergeTombstoneArrays(
      this.db.deletedProdukKodes,
      incoming.deletedProdukKodes,
      { skipLocalUnion, maxItems: 500 }
    );
    this.db.dismissedRekapCtrRefs = this.mergeTombstoneArrays(
      this.db.dismissedRekapCtrRefs,
      incoming.dismissedRekapCtrRefs,
      { skipLocalUnion, maxItems: 500 }
    );
    this.db.deletedTransactionIds = this.mergeTombstoneArrays(
      this.db.deletedTransactionIds,
      incoming.deletedTransactionIds,
      { skipLocalUnion, maxItems: 2500 }
    );

    // Union-merge permanent deleted-transaction archive so audit history of deleted records never vanishes
    const archiveMap = new Map<string, DeletedTransactionArchiveEntry>();
    for (const entry of [...(incoming.deletedArchive || []), ...(this.db.deletedArchive || [])]) {
      if (!entry || !entry.idTransaksi) continue;
      const key = `${this.normalizeTombstoneId(entry.idTransaksi)}::${entry.deletedAt || ''}`;
      if (!archiveMap.has(key)) {
        archiveMap.set(key, entry);
      }
    }
    this.db.deletedArchive = Array.from(archiveMap.values())
      .sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')))
      .slice(0, 500);

    const deletedTxSet = new Set(
      (this.db.deletedTransactionIds || []).map((id) => this.normalizeTombstoneId(id)).filter(Boolean)
    );
    const txMergeOpts = { authoritativeCloud, deletedSet: deletedTxSet };
    const masterMergeOpts = { authoritativeCloud };

    this.db.profilPerusahaan = incoming.profilPerusahaan || this.db.profilPerusahaan;
    if (incoming.writeAuthConfig && typeof incoming.writeAuthConfig.passwordHash === 'string' && incoming.writeAuthConfig.passwordHash.trim()) {
      this.db.writeAuthConfig = {
        passwordHash: incoming.writeAuthConfig.passwordHash.trim(),
        updatedAt: String(incoming.writeAuthConfig.updatedAt || ''),
      };
    }
    this.db.rekening =
      Array.isArray(incoming.rekening) && incoming.rekening.length > 0 ? incoming.rekening : this.db.rekening;

    this.db.mitra = this.mergeListById(this.db.mitra, incoming.mitra, (m) => m.kode || m.id, masterMergeOpts);
    this.db.karyawan = this.mergeListById(this.db.karyawan, incoming.karyawan, (k) => k.nik || k.id, masterMergeOpts);
    this.db.upahHarian = this.mergeListById(this.db.upahHarian, incoming.upahHarian, (u) => u.id, txMergeOpts);
    this.db.penggajian = this.mergeListById(this.db.penggajian, incoming.penggajian, (p) => p.id, txMergeOpts);
    this.db.produk = this.mergeListById(this.db.produk, incoming.produk, (pr) => pr.kode, masterMergeOpts);
    this.db.kategoriProduk = this.mergeListById(
      this.db.kategoriProduk,
      incoming.kategoriProduk,
      (kp) => (kp as any).kode || (kp as any).id || kp.nama,
      masterMergeOpts
    );
    this.db.stokBarang = this.mergeListById(this.db.stokBarang, incoming.stokBarang, (sb) => sb.kode, masterMergeOpts);
    this.db.stokHasilBumi = this.mergeListById(
      this.db.stokHasilBumi,
      incoming.stokHasilBumi,
      (sh) => sh.kode,
      masterMergeOpts
    );

    this.db.penjualan = this.mergeListById(
      this.db.penjualan,
      incoming.penjualan,
      (p) => p.noPenjualan || (p as any).id,
      txMergeOpts
    );
    this.db.pembelianBarang = this.mergeListById(
      this.db.pembelianBarang,
      incoming.pembelianBarang,
      (pb) => pb.noPembelian || (pb as any).id,
      txMergeOpts
    );
    this.db.pembelianHasilBumi = this.mergeListById(
      this.db.pembelianHasilBumi,
      incoming.pembelianHasilBumi,
      (ph) => ph.noPembelian || (ph as any).id,
      txMergeOpts
    );
    this.db.penjualanHasilBumi = this.mergeListById(
      this.db.penjualanHasilBumi,
      incoming.penjualanHasilBumi,
      (pjh) => pjh.noPenjualan || (pjh as any).id,
      txMergeOpts
    );
    this.db.kasbonUang = this.mergeListById(
      this.db.kasbonUang,
      incoming.kasbonUang,
      (kb) => kb.idTransaksi || (kb as any).id,
      txMergeOpts
    );
    this.db.bayarBon = this.mergeListById(
      this.db.bayarBon,
      incoming.bayarBon,
      (bb) => bb.idTransaksi || (bb as any).id,
      txMergeOpts
    );
    this.db.transferRekening = this.mergeListById(
      this.db.transferRekening,
      incoming.transferRekening,
      (tr) => tr.noTransfer || (tr as any).id,
      txMergeOpts
    );
    this.db.pengeluaran = this.mergeListById(
      this.db.pengeluaran,
      incoming.pengeluaran,
      (pe) => pe.idTransaksi || (pe as any).id,
      txMergeOpts
    );
    this.db.pencairanTitipan = this.mergeListById(
      this.db.pencairanTitipan,
      incoming.pencairanTitipan,
      (pt) => pt.idPencairan || (pt as any).id,
      txMergeOpts
    );
    this.db.brilink = this.mergeListById(
      this.db.brilink,
      incoming.brilink,
      (br) => br.idTransaksi || (br as any).id,
      txMergeOpts
    );
    this.db.uangMasuk = this.mergeListById(
      this.db.uangMasuk,
      incoming.uangMasuk,
      (um) => um.idTransaksi || (um as any).id,
      txMergeOpts
    );
    this.db.auditLogs = this.mergeListById(this.db.auditLogs, incoming.auditLogs, (al) => al.id, masterMergeOpts);
    this.db.divisi = this.mergeListById(this.db.divisi, incoming.divisi, (d) => (d as any).kode || d.id || d.nama, masterMergeOpts);
    this.db.cashOpnameLogs = this.mergeListById(this.db.cashOpnameLogs, incoming.cashOpnameLogs, (co) => co.id, masterMergeOpts);
    this.db.auditStokLogs = this.mergeListById(this.db.auditStokLogs, incoming.auditStokLogs, (as) => as.id, masterMergeOpts);
    this.db.inventaris = this.mergeListById(this.db.inventaris, incoming.inventaris, (inv) => inv.id || inv.kode, txMergeOpts);
    this.db.masterItemPengeluaran = this.mergeListById(
      this.db.masterItemPengeluaran,
      incoming.masterItemPengeluaran,
      (mi) => mi.id || mi.nama,
      masterMergeOpts
    );

    this.db.suratJalan = this.mergeListById(
      this.db.suratJalan,
      incoming.suratJalan,
      (sj) => sj.noInvoice || sj.id,
      txMergeOpts
    ).sort((a, b) => {
      const timeA = new Date(a.createdAt || 0).getTime();
      const timeB = new Date(b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    this.db.rekapCtr = this.mergeListById(
      this.db.rekapCtr,
      incoming.rekapCtr,
      (c) => c.id || `CTR-${c.noUrut}`,
      txMergeOpts
    ).sort((a, b) => (a.noUrut || 0) - (b.noUrut || 0));

    // ANTI-WIPE GUARD for Tagihan Piutang Mitra:
    // Older deployed app builds do not have `tagihanPiutangMitra` in their schema and may push
    // `MAIN_DATABASE` with `tagihanPiutangMitra === undefined` or `[]`.
    // Because intentional admin removals ALWAYS write a `TGH-...` tombstone into `deletedTransactionIds`,
    // we NEVER let an incoming snapshot without tombstones wipe existing `tagihanPiutangMitra` entries.
    const existingTagihan = Array.isArray(this.db.tagihanPiutangMitra) ? this.db.tagihanPiutangMitra : [];
    const incomingTagihan = Array.isArray(incoming.tagihanPiutangMitra) ? incoming.tagihanPiutangMitra : null;
    const rawMergedTagihan =
      incomingTagihan === null
        ? existingTagihan.filter((t) => {
            const norm = this.normalizeTombstoneId(t?.id);
            return Boolean(norm) && !deletedTxSet.has(norm);
          })
        : this.mergeListById(existingTagihan, incomingTagihan, (t) => t.id, {
            authoritativeCloud: false,
            deletedSet: deletedTxSet,
          });

    // Deduplicate by idMitra (keep most recently updated record) & preserve stable urutan
    const tagihanByMitra = new Map<string, TagihanPiutangMitraItem>();
    const getTagihanTime = (t: TagihanPiutangMitraItem): number =>
      new Date(t.updateTerakhir || t.terakhirDitagihkanPada || t.ditambahkanPada || 0).getTime() || 0;
    for (const item of rawMergedTagihan) {
      if (!item || !item.id) continue;
      const normalizedItem: TagihanPiutangMitraItem = {
        ...item,
        klasifikasi: normalizeKlasifikasiTagihanPiutang(item.klasifikasi),
      };
      const key = String(normalizedItem.idMitra || normalizedItem.id).trim();
      const prev = tagihanByMitra.get(key);
      if (!prev || getTagihanTime(normalizedItem) > getTagihanTime(prev)) {
        tagihanByMitra.set(key, normalizedItem);
      }
    }
    this.db.tagihanPiutangMitra = Array.from(tagihanByMitra.values()).sort(
      (a, b) => (a.urutan ?? 9999) - (b.urutan ?? 9999)
    );

    // ANTI-WIPE GUARD for Tutup Buku Bulanan (Arsip Bulanan tidak boleh hilang oleh snapshot lama)
    const existingTutupBuku = Array.isArray(this.db.tutupBukuBulanan) ? this.db.tutupBukuBulanan : [];
    const incomingTutupBuku = Array.isArray(incoming.tutupBukuBulanan) ? incoming.tutupBukuBulanan : null;
    const mergedTutupBukuMap = new Map<string, ArsipTutupBukuBulanan>();
    for (const tb of existingTutupBuku) {
      if (tb?.periodeKey) mergedTutupBukuMap.set(tb.periodeKey, tb);
    }
    if (incomingTutupBuku) {
      for (const tb of incomingTutupBuku) {
        if (!tb?.periodeKey) continue;
        const prev = mergedTutupBukuMap.get(tb.periodeKey);
        const prevMs = prev ? new Date(prev.closedAt || 0).getTime() || 0 : 0;
        const nextMs = new Date(tb.closedAt || 0).getTime() || 0;
        if (!prev || nextMs >= prevMs) {
          mergedTutupBukuMap.set(tb.periodeKey, tb);
        }
      }
    }
    this.db.tutupBukuBulanan = Array.from(mergedTutupBukuMap.values()).sort((a, b) =>
      b.periodeKey.localeCompare(a.periodeKey)
    );

    // ANTI-WIPE GUARD for Riwayat Perubahan Saldo & Tutup Buku Rekening (additive permanent archive)
    this.db.riwayatUbahSaldo = this.mergeRiwayatUbahSaldoLists(
      this.db.riwayatUbahSaldo,
      incoming.riwayatUbahSaldo
    );
    this.db.tutupBukuRekening = this.mergeTutupBukuRekeningLists(
      this.db.tutupBukuRekening,
      incoming.tutupBukuRekening
    );

    // ANTI-WIPE GUARD for Dokumen Perusahaan (berkas unggahan tidak boleh hilang oleh snapshot lama)
    const existingDocs = Array.isArray(this.db.dokumenPerusahaan) ? this.db.dokumenPerusahaan : [];
    const incomingDocs = Array.isArray(incoming.dokumenPerusahaan) ? incoming.dokumenPerusahaan : null;
    const rawMergedDocs =
      incomingDocs === null
        ? existingDocs.filter((d) => {
            const norm = this.normalizeTombstoneId(d?.id);
            return Boolean(norm) && !deletedTxSet.has(norm);
          })
        : this.mergeListById(existingDocs, incomingDocs, (d) => d.id, {
            authoritativeCloud: false,
            deletedSet: deletedTxSet,
          });
    this.db.dokumenPerusahaan = rawMergedDocs.sort(
      (a, b) =>
        (new Date(b.createdAt || 0).getTime() || 0) -
        (new Date(a.createdAt || 0).getTime() || 0)
    );

    // Merge Rekening Koran Audit Checklist state (non-destructive; prefers newer cycle or newer check entries)
    const existingRkCheck = this.db.rekeningKoranCheck;
    const incomingRkCheck = incoming.rekeningKoranCheck;
    if (incomingRkCheck && typeof incomingRkCheck === 'object') {
      if (!existingRkCheck) {
        this.db.rekeningKoranCheck = incomingRkCheck;
      } else {
        const exStart = Date.parse(existingRkCheck.startedAt || '') || 0;
        const inStart = Date.parse(incomingRkCheck.startedAt || '') || 0;
        if (inStart > exStart) {
          // Incoming started a newer checklist cycle
          this.db.rekeningKoranCheck = incomingRkCheck;
        } else if (exStart > inStart) {
          // Keep existing newer cycle
        } else {
          // Same cycle: merge checkedMap keeping the latest checkedAt per mitra, and latest lastOpenedAt
          const mergedChecked = { ...(existingRkCheck.checkedMap || {}) };
          for (const [k, v] of Object.entries(incomingRkCheck.checkedMap || {})) {
            const cur = mergedChecked[k];
            const curMs = cur ? Date.parse(cur.checkedAt || '') || 0 : 0;
            const inMs = v ? Date.parse(v.checkedAt || '') || 0 : 0;
            if (!cur || inMs >= curMs) {
              mergedChecked[k] = v;
            }
          }
          const exOpenMs = Date.parse(existingRkCheck.lastOpenedAt || '') || 0;
          const inOpenMs = Date.parse(incomingRkCheck.lastOpenedAt || '') || 0;
          const useIncomingLast = inOpenMs > exOpenMs;
          const exUpdMs = Date.parse(existingRkCheck.updatedAt || '') || 0;
          const inUpdMs = Date.parse(incomingRkCheck.updatedAt || '') || 0;
          this.db.rekeningKoranCheck = {
            siklusLabel: (inUpdMs > exUpdMs ? incomingRkCheck.siklusLabel : existingRkCheck.siklusLabel) || 'Siklus Pengecekan Berjalan',
            startedAt: existingRkCheck.startedAt || incomingRkCheck.startedAt || '',
            updatedAt: inUpdMs > exUpdMs ? incomingRkCheck.updatedAt : existingRkCheck.updatedAt,
            lastOpenedMitraId: useIncomingLast ? incomingRkCheck.lastOpenedMitraId : existingRkCheck.lastOpenedMitraId,
            lastOpenedMitraNama: useIncomingLast ? incomingRkCheck.lastOpenedMitraNama : existingRkCheck.lastOpenedMitraNama,
            lastOpenedMitraKode: useIncomingLast ? incomingRkCheck.lastOpenedMitraKode : existingRkCheck.lastOpenedMitraKode,
            lastOpenedAt: useIncomingLast ? incomingRkCheck.lastOpenedAt : existingRkCheck.lastOpenedAt,
            lastOpenedTanggal: useIncomingLast ? incomingRkCheck.lastOpenedTanggal : existingRkCheck.lastOpenedTanggal,
            lastOpenedJam: useIncomingLast ? incomingRkCheck.lastOpenedJam : existingRkCheck.lastOpenedJam,
            checkedMap: mergedChecked,
          };
        }
      }
    }

    // Merge Rekening Koran project note markup map (keeping the latest updatedAt per key)
    const incomingMarkup = incoming.rekeningKoranMarkupMap;
    if (incomingMarkup && typeof incomingMarkup === 'object') {
      const mergedMarkup: Record<string, RekeningKoranMarkupEntry> = {
        ...(this.db.rekeningKoranMarkupMap || {}),
      };
      for (const [key, entry] of Object.entries(incomingMarkup)) {
        if (!entry || typeof entry !== 'object') continue;
        const cur = mergedMarkup[key];
        const curMs = cur ? Date.parse(cur.updatedAt || '') || 0 : 0;
        const inMs = Date.parse(entry.updatedAt || '') || 0;
        if (!cur || inMs >= curMs) {
          mergedMarkup[key] = entry;
        }
      }
      this.db.rekeningKoranMarkupMap = mergedMarkup;
    }

    // Merge Tambang Pulau Kemuning joint project config (keep latest updatedAt)
    const incomingTambang = incoming.tambangProyekConfig;
    if (incomingTambang && typeof incomingTambang === 'object') {
      const curTambang = this.db.tambangProyekConfig;
      const curMs = curTambang ? Date.parse(curTambang.updatedAt || '') || 0 : 0;
      const inMs = Date.parse(incomingTambang.updatedAt || '') || 0;
      if (!curTambang || inMs >= curMs) {
        this.db.tambangProyekConfig = {
          idMitraTambang: String(incomingTambang.idMitraTambang || 'MTR-274657'),
          namaProyek: String(
            incomingTambang.namaProyek || 'Proyek Bersama Tambang Pulau Kemuning'
          ),
          anggotaMitraIds: Array.isArray(incomingTambang.anggotaMitraIds)
            ? Array.from(
                new Set(
                  incomingTambang.anggotaMitraIds
                    .map((x: unknown) => String(x || '').trim())
                    .filter(Boolean)
                )
              )
            : [],
          updatedAt: String(incomingTambang.updatedAt || ''),
        };
      }
    }

    // Merge Karyawan Tambang (isolated from PT karyawan, respecting deletedTransactionIds)
    const deletedTambangSet = new Set(this.db.deletedTransactionIds || []);
    if (Array.isArray(incoming.karyawanTambang)) {
      const ktMap = new Map<string, KaryawanTambang>();
      for (const cur of this.db.karyawanTambang || []) {
        if (cur && cur.id && !deletedTambangSet.has(cur.id)) ktMap.set(cur.id, cur);
      }
      for (const inc of incoming.karyawanTambang) {
        if (!inc || !inc.id || deletedTambangSet.has(inc.id)) continue;
        const cur = ktMap.get(inc.id);
        const curMs = cur ? Date.parse(cur.updatedAt || cur.createdAt || '') || 0 : 0;
        const inMs = Date.parse(inc.updatedAt || inc.createdAt || '') || 0;
        if (!cur || inMs >= curMs) {
          ktMap.set(inc.id, inc);
        }
      }
      this.db.karyawanTambang = Array.from(ktMap.values());
    }

    // Merge Gaji Harian Tambang (isolated from PT payroll, respecting deletedTransactionIds)
    if (Array.isArray(incoming.gajiHarianTambang)) {
      const ghMap = new Map<string, GajiHarianTambang>();
      for (const cur of this.db.gajiHarianTambang || []) {
        if (cur && cur.id && !deletedTambangSet.has(cur.id)) ghMap.set(cur.id, cur);
      }
      for (const inc of incoming.gajiHarianTambang) {
        if (!inc || !inc.id || deletedTambangSet.has(inc.id)) continue;
        const cur = ghMap.get(inc.id);
        const curMs = cur ? Date.parse(cur.updatedAt || cur.createdAt || '') || 0 : 0;
        const inMs = Date.parse(inc.updatedAt || inc.createdAt || '') || 0;
        if (!cur || inMs >= curMs) {
          ghMap.set(inc.id, inc);
        }
      }
      this.db.gajiHarianTambang = Array.from(ghMap.values());
    }

    // Merge Mutasi Rekening Koran Karyawan Tambang (kasbon/bayar/potong gaji)
    if (Array.isArray(incoming.mutasiKaryawanTambang)) {
      const mktMap = new Map<string, MutasiKaryawanTambang>();
      for (const cur of this.db.mutasiKaryawanTambang || []) {
        if (cur && cur.id && !deletedTambangSet.has(cur.id)) mktMap.set(cur.id, cur);
      }
      for (const inc of incoming.mutasiKaryawanTambang) {
        if (!inc || !inc.id || deletedTambangSet.has(inc.id)) continue;
        const cur = mktMap.get(inc.id);
        const curMs = cur ? Date.parse(cur.updatedAt || cur.createdAt || '') || 0 : 0;
        const inMs = Date.parse(inc.updatedAt || inc.createdAt || '') || 0;
        if (!cur || inMs >= curMs) {
          mktMap.set(inc.id, inc);
        }
      }
      this.db.mutasiKaryawanTambang = Array.from(mktMap.values());
    }
  }

  private parseIndoRpSafe(raw: string): number | null {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return null;
    const isNeg = cleaned.startsWith('-') || cleaned.startsWith('−');
    const digits = cleaned.replace(/[^0-9]/g, '');
    if (!digits) return null;
    const n = Number(digits);
    if (!Number.isFinite(n)) return null;
    return isNeg ? -n : n;
  }

  public mergeRiwayatUbahSaldoLists(
    primaryList?: RiwayatUbahSaldoItem[],
    secondaryList?: RiwayatUbahSaldoItem[]
  ): RiwayatUbahSaldoItem[] {
    const byId = new Map<string, RiwayatUbahSaldoItem>();
    const ingest = (list?: RiwayatUbahSaldoItem[]) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (!item || !item.id) continue;
        const id = String(item.id).trim();
        if (!id) continue;
        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, item);
        } else {
          const prevMs = Date.parse(prev.timestamp || '') || 0;
          const nextMs = Date.parse(item.timestamp || '') || 0;
          if (nextMs >= prevMs) {
            byId.set(id, { ...prev, ...item });
          }
        }
      }
    };
    ingest(secondaryList);
    ingest(primaryList);
    return Array.from(byId.values()).sort(
      (a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0)
    );
  }

  public mergeTutupBukuRekeningLists(
    primaryList?: TutupBukuRekeningItem[],
    secondaryList?: TutupBukuRekeningItem[]
  ): TutupBukuRekeningItem[] {
    const byId = new Map<string, TutupBukuRekeningItem>();
    const ingest = (list?: TutupBukuRekeningItem[]) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (!item || !item.id) continue;
        const id = String(item.id).trim();
        if (!id) continue;
        const prev = byId.get(id);
        if (!prev) {
          byId.set(id, item);
        } else {
          const prevMs = Date.parse(prev.createdAt || '') || 0;
          const nextMs = Date.parse(item.createdAt || '') || 0;
          if (nextMs >= prevMs) {
            byId.set(id, { ...prev, ...item });
          }
        }
      }
    };
    ingest(secondaryList);
    ingest(primaryList);
    return Array.from(byId.values()).sort(
      (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
    );
  }

  public backfillRiwayatUbahSaldo(db: DatabaseSchema): number {
    if (!Array.isArray(db.riwayatUbahSaldo)) db.riwayatUbahSaldo = [];
    const rekNameMap = new Map<string, string>();
    for (const r of db.rekening || []) {
      rekNameMap.set(String(r.kode || '').toUpperCase(), r.nama || r.kode);
    }

    const extracted: RiwayatUbahSaldoItem[] = [];

    for (const log of db.auditLogs || []) {
      const detailStr = String(log?.detail || '');
      const hasStructured =
        log?.sumberPerubahanSaldo !== undefined ||
        (log?.saldoSebelum !== undefined && log?.saldoSesudah !== undefined);
      const isLegacyBalanceUpdate =
        detailStr.includes('Pembaruan Nominal Saldo Fleksibel Rekening') ||
        detailStr.includes('Penyesuaian Saldo Rekening') ||
        detailStr.includes('Reset Saldo Awal Kasir') ||
        detailStr.includes('Sinkronisasi Saldo Awal Kasir');

      if (!hasStructured && !isLegacyBalanceUpdate) continue;

      const kodeRek = String(log.rekeningTerkait || log.idTransaksi || '')
        .trim()
        .toUpperCase();
      if (!kodeRek || kodeRek === 'SYS-RESET' || kodeRek === 'SYS-CLEAN-DATA') continue;

      let saldoSebelum: number | null =
        log.saldoSebelum !== undefined && Number.isFinite(Number(log.saldoSebelum))
          ? Math.round(Number(log.saldoSebelum))
          : null;
      let saldoSesudah: number | null =
        log.saldoSesudah !== undefined && Number.isFinite(Number(log.saldoSesudah))
          ? Math.round(Number(log.saldoSesudah))
          : null;

      if (saldoSebelum === null || saldoSesudah === null) {
        const matchArrow = detailStr.match(
          /Rp\s*([-−]?[0-9.,]+)\s*(?:->|→|menjadi)\s*Rp\s*([-−]?[0-9.,]+)/i
        );
        if (matchArrow) {
          saldoSebelum = this.parseIndoRpSafe(matchArrow[1]);
          saldoSesudah = this.parseIndoRpSafe(matchArrow[2]);
        }
      }

      const selisih =
        log.selisihSaldo !== undefined && Number.isFinite(Number(log.selisihSaldo))
          ? Math.round(Number(log.selisihSaldo))
          : saldoSebelum !== null && saldoSesudah !== null
          ? saldoSesudah - saldoSebelum
          : Math.round(Number(log.nominal) || 0);

      let alasan = String(log.alasanPenyesuaian || '').trim();
      if (!alasan) {
        const mCat = detailStr.match(/\(Catatan:\s*([^)]+)\)\s*$/i);
        if (mCat) {
          alasan = mCat[1].trim();
        } else {
          const mParen = detailStr.match(/(?:->|→)\s*Rp\s*[-−]?[0-9.,]+\s*\(([^)]+)\)\s*$/i);
          if (mParen) {
            alasan = mParen[1].trim();
          }
        }
      }

      const sumber =
        log.sumberPerubahanSaldo ||
        (detailStr.includes('Reset Saldo Awal Kasir') || detailStr.includes('Sinkronisasi Saldo Awal Kasir')
          ? 'RESET_KASIR'
          : detailStr.includes('Penyesuaian Saldo Rekening')
          ? 'EDIT_REKENING'
          : detailStr.includes('Cash Opname')
          ? 'CASH_OPNAME'
          : 'UBAH_SALDO');

      const entryId = String(log.id || `LOG-${log.timestamp}-${kodeRek}`).trim();
      extracted.push({
        id: entryId,
        timestamp: log.timestamp || '',
        tanggal: log.tanggal || '-',
        jam: log.jam || '-',
        user: log.user || 'Admin Keuangan',
        kodeRekening: kodeRek,
        namaRekening: rekNameMap.get(kodeRek) || kodeRek,
        saldoSebelum,
        saldoSesudah,
        selisih,
        saldoAwalSebelum:
          log.saldoAwalSebelum !== undefined ? Math.round(Number(log.saldoAwalSebelum)) : undefined,
        saldoAwalSesudah:
          log.saldoAwalSesudah !== undefined ? Math.round(Number(log.saldoAwalSesudah)) : undefined,
        alasan: alasan || '-',
        detail: detailStr,
        sumber,
      });
    }

    for (const op of db.cashOpnameLogs || []) {
      if (!op?.sesuaikanSaldoSistem) continue;
      const sBefore = Math.round(Number(op.saldoSistemSebelum) || 0);
      const sAfter = Math.round(Number(op.totalFisikLaci) || 0);
      const diff = Number.isFinite(Number(op.selisih)) ? Math.round(Number(op.selisih)) : sAfter - sBefore;
      extracted.push({
        id: `OPNAME-${op.id}`,
        timestamp: op.createdAt || '',
        tanggal: op.tanggal || '-',
        jam: op.jam || '-',
        user: op.petugasKasir || 'Kasir',
        kodeRekening: 'KAS01',
        namaRekening: rekNameMap.get('KAS01') || 'Kas Utama Kasir (Brankas Fisik)',
        saldoSebelum: sBefore,
        saldoSesudah: sAfter,
        selisih: diff,
        alasan: op.catatan || 'Penyelarasan Cash Opname Fisik Kasir',
        detail: `Cash Opname KAS01: Sistem Rp ${sBefore.toLocaleString('id-ID')} -> Fisik Rp ${sAfter.toLocaleString('id-ID')}${op.catatan ? ` (${op.catatan})` : ''}`,
        sumber: 'CASH_OPNAME',
      });
    }

    const beforeLen = db.riwayatUbahSaldo.length;
    db.riwayatUbahSaldo = this.mergeRiwayatUbahSaldoLists(db.riwayatUbahSaldo, extracted);
    return Math.max(0, db.riwayatUbahSaldo.length - beforeLen);
  }

  /**
   * Self-healing recovery for Tagihan Piutang Mitra:
   * If `tagihanPiutangMitra` was wiped to empty by an older deployed app instance while
   * `LOG-TGH-ADD-*` entries still exist in `auditLogs` (and were NOT tombstoned by admin removal),
   * automatically reconstruct them with their exact original IDs, order, and timestamps.
   */
  private recoverTagihanPiutangFromAuditLogs(db: DatabaseSchema): number {
    if (Array.isArray(db.tagihanPiutangMitra) && db.tagihanPiutangMitra.length > 0) {
      return 0;
    }
    if (!Array.isArray(db.auditLogs) || db.auditLogs.length === 0) {
      return 0;
    }

    const deletedSet = new Set(
      (db.deletedTransactionIds || []).map((id) => this.normalizeTombstoneId(id)).filter(Boolean)
    );

    const normalizeName = (s: string) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const addLogs = db.auditLogs
      .filter(
        (l) =>
          l &&
          String(l.id || '').startsWith('LOG-TGH-ADD-') &&
          String(l.idTransaksi || '').startsWith('TGH-') &&
          String(l.detail || '').includes('Menambahkan 1 mitra ke Daftar Tagihan Piutang')
      )
      .slice()
      .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

    if (addLogs.length === 0) {
      return 0;
    }

    const recovered: TagihanPiutangMitraItem[] = [];
    const seenMitraIds = new Set<string>();
    const seenTghIds = new Set<string>();
    let urutan = 1;

    for (const log of addLogs) {
      const tghId = String(log.idTransaksi || '').trim();
      const normTghId = this.normalizeTombstoneId(tghId);
      if (!tghId || seenTghIds.has(normTghId) || deletedSet.has(normTghId)) {
        continue;
      }

      const detailMatch = String(log.detail || '').match(/:\s*(.+)$/);
      const namaMitra = detailMatch ? detailMatch[1].trim() : '';
      if (!namaMitra) continue;

      const normNama = normalizeName(namaMitra);
      const mitra = (db.mitra || []).find((m) => normalizeName(m.nama) === normNama);
      if (!mitra || seenMitraIds.has(mitra.id)) {
        continue;
      }

      const hariMatch = String(log.detail || '').match(/\(([^)]+)\)\s*:/);
      const hariTagihan = hariMatch ? hariMatch[1].trim().toUpperCase() || 'SENIN' : 'SENIN';
      const klasifikasi = String(log.detail || '').toUpperCase().includes('[MUSIMAN]')
        ? 'MUSIMAN'
        : 'MINGGUAN';

      recovered.push({
        id: tghId,
        idMitra: mitra.id,
        namaMitraSnapshot: mitra.nama,
        klasifikasi,
        hariTagihan,
        urutan: urutan++,
        ditambahkanPada: log.timestamp || getWIBDateTime().iso,
        ditambahkanTanggal: log.tanggal || getWIBDateTime().tanggal,
        ditambahkanOleh: log.user || 'Admin/Kasir',
        updateTerakhir: log.timestamp || getWIBDateTime().iso,
      });

      seenMitraIds.add(mitra.id);
      seenTghIds.add(normTghId);
    }

    if (recovered.length > 0) {
      db.tagihanPiutangMitra = recovered;
      console.log(
        `[DatabaseManager] Auto-recovered ${recovered.length} Tagihan Piutang Mitra entries from auditLogs.`
      );
    }
    return recovered.length;
  }

  /**
   * Hydrate memory & local mirror directly from Supabase Cloud (Single Source of Truth)
   * without adding synthetic restore audit logs or re-pushing back to Supabase.
   */
  public async hydrateFromSupabase(incoming: DatabaseSchema): Promise<boolean> {
    while (this.isWriting) {
      await new Promise((res) => setTimeout(res, 10));
    }
    this.isWriting = true;
    try {
      this.applyIncomingSnapshot(incoming, { authoritativeCloud: true });
      this.recoverTagihanPiutangFromAuditLogs(this.db);
      this.reconcileRelationalIntegrity();
      this.synchronizeVirtualAccounts();
      this.saveDirect(this.db);
      return true;
    } finally {
      this.isWriting = false;
    }
  }

  /**
   * Pulihkan Database dari File JSON Cadangan (dan langsung sinkron ke Supabase)
   */
  public async restoreDatabase(incoming: DatabaseSchema): Promise<boolean> {
    return await this.executeTransaction(() => {
      this.ensureDirectory();
      const emergencyFile = path.join(TEMP_BACKUP_DIR, `pre_restore_emergency_${Date.now()}.json`);
      fs.writeFileSync(emergencyFile, JSON.stringify(this.db), 'utf-8');

      this.applyIncomingSnapshot(incoming, {
        authoritativeCloud: true,
        skipLocalTombstoneUnion: true,
      });

      const { tanggal, jam, iso } = getWIBDateTime();
      this.db.auditLogs.unshift({
        id: `LOG-RESTORE-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin/Owner',
        jenisTransaksi: 'UPDATE',
        idTransaksi: 'SYS-RESTORE',
        detail: 'Database dipulihkan dari file JSON cadangan dan disinkronkan ke Cloud Supabase.',
        nominal: 0,
      });

      this.reconcileRelationalIntegrity();
      this.synchronizeVirtualAccounts();
      return true;
    });
  }

  /**
   * Reset all data clean for supplier, karyawan, produk, stok, and hasil bumi
   */
  public resetCleanData() {
    return this.executeTransaction((db) => {
      db.karyawan = getDefaultRealKaryawanList();
      db.mitra = getDefaultRealMitraList();
      // Ensure mitra accounts for employees
      db.karyawan.forEach((kry) => {
        db.mitra.push({
          id: kry.idMitraTerkait || `MTR-${kry.id}`,
          kode: kry.nik || kry.id,
          nama: kry.nama,
          role: 'KARYAWAN',
          telepon: kry.telepon || '-',
          alamat: kry.alamat || '-',
          status: 'AKTIF',
        });
      });
      db.upahHarian = [];
      db.penggajian = [];
      const { produk, stokBarang } = getDefaultProdukDagangList();
      db.produk = produk;
      db.stokBarang = stokBarang;
      db.stokHasilBumi = getDefaultHasilBumiList();
      db.penjualan = [];
      db.pembelianBarang = [];
      db.pembelianHasilBumi = [];
      db.penjualanHasilBumi = [];
      db.kasbonUang = [];
      db.bayarBon = [];
      db.transferRekening = [];
      db.pengeluaran = [];
      db.pencairanTitipan = [];
      db.brilink = [];
      db.uangMasuk = [];
      db.rekening = getDefaultRekeningList();

      const now = getWIBDateTime();
      db.auditLogs.unshift({
        id: `LOG-RESET-${Date.now()}`,
        timestamp: now.iso,
        tanggal: now.tanggal,
        jam: now.jam,
        user: 'KasirWap',
        jenisTransaksi: 'VOID',
        idTransaksi: 'SYS-RESET',
        detail: 'Pembersihan database: Data mitra dan karyawan dikosongkan bersih untuk input data riil. 35 Master Item (Hasil Bumi 1-8 termasuk Kopi Titip & Produk Dagang 9-35) siap digunakan.',
        nominal: 0,
      });

      this.synchronizeVirtualAccounts();
      return true;
    });
  }

  /**
   * Reconcile Relational Integrity Across All ERP Collections:
   * 1. Produk <-> StokBarang <-> KategoriProduk <-> Penjualan / PembelianBarang items
   * 2. Karyawan <-> Mitra (role: KARYAWAN) <-> UpahHarian / Penggajian
   * 3. Mitra <-> All 6 Transaction Tables (no orphan IDs, canonical names everywhere)
   */
  public reconcileRelationalIntegrity() {
    const nowIso = getWIBDateTime().iso;

    if (!Array.isArray(this.db.rekening)) this.db.rekening = getDefaultRekeningList();
    if (!Array.isArray(this.db.mitra)) this.db.mitra = [];
    if (!Array.isArray(this.db.karyawan)) this.db.karyawan = [];
    if (!Array.isArray(this.db.upahHarian)) this.db.upahHarian = [];
    if (!Array.isArray(this.db.penggajian)) this.db.penggajian = [];
    if (!Array.isArray(this.db.produk)) this.db.produk = [];
    if (!Array.isArray(this.db.kategoriProduk)) this.db.kategoriProduk = [];
    if (!Array.isArray(this.db.stokBarang)) this.db.stokBarang = [];
    if (!Array.isArray(this.db.stokHasilBumi)) this.db.stokHasilBumi = [];
    if (!Array.isArray(this.db.penjualan)) this.db.penjualan = [];
    if (!Array.isArray(this.db.pembelianBarang)) this.db.pembelianBarang = [];
    if (!Array.isArray(this.db.pembelianHasilBumi)) this.db.pembelianHasilBumi = [];
    if (!Array.isArray(this.db.penjualanHasilBumi)) this.db.penjualanHasilBumi = [];
    if (!Array.isArray(this.db.kasbonUang)) this.db.kasbonUang = [];
    if (!Array.isArray(this.db.bayarBon)) this.db.bayarBon = [];
    if (!Array.isArray(this.db.transferRekening)) this.db.transferRekening = [];
    if (!Array.isArray(this.db.pengeluaran)) this.db.pengeluaran = [];
    if (!Array.isArray(this.db.pencairanTitipan)) this.db.pencairanTitipan = [];
    if (!Array.isArray(this.db.brilink)) this.db.brilink = [];
    if (!Array.isArray(this.db.uangMasuk)) this.db.uangMasuk = [];
    if (!Array.isArray(this.db.auditLogs)) this.db.auditLogs = [];
    if (!Array.isArray(this.db.divisi)) this.db.divisi = [];
    if (!Array.isArray(this.db.cashOpnameLogs)) this.db.cashOpnameLogs = [];
    if (!Array.isArray(this.db.auditStokLogs)) this.db.auditStokLogs = [];
    if (!Array.isArray(this.db.inventaris)) this.db.inventaris = [];
    if (!Array.isArray(this.db.masterItemPengeluaran)) this.db.masterItemPengeluaran = [];
    if (!Array.isArray(this.db.suratJalan)) this.db.suratJalan = [];
    if (!Array.isArray(this.db.deletedTransactionIds)) this.db.deletedTransactionIds = [];
    if (!Array.isArray(this.db.riwayatUbahSaldo)) this.db.riwayatUbahSaldo = [];
    if (!Array.isArray(this.db.tutupBukuRekening)) this.db.tutupBukuRekening = [];
    this.backfillRiwayatUbahSaldo(this.db);

    // Pastikan transaksi yang sudah resmi dihapus pengguna (tombstone) tidak pernah bangkit kembali
    this.purgeDeletedTransactions(this.db);

    // Bersihkan transaksi & master item auto-generated PEMBAYARAN_SUPPLIER_SJ yang tidak termasuk dalam pencatatan Pengeluaran
    const removedSjExpenseIds = new Set<string>();
    this.db.pengeluaran = (this.db.pengeluaran || []).filter((ex) => {
      const kUpper = String(ex.kategori || '').trim().toUpperCase();
      if (kUpper === 'PEMBAYARAN_SUPPLIER_SJ') {
        if (ex.idTransaksi) removedSjExpenseIds.add(ex.idTransaksi);
        return false;
      }
      return true;
    });
    if (removedSjExpenseIds.size > 0 || this.db.suratJalan.some((s) => s.idPengeluaranBayarMitra)) {
      const existingPglIds = new Set((this.db.pengeluaran || []).map((p) => p.idTransaksi));
      for (const sj of this.db.suratJalan) {
        if (sj.idPengeluaranBayarMitra && (removedSjExpenseIds.has(sj.idPengeluaranBayarMitra) || !existingPglIds.has(sj.idPengeluaranBayarMitra))) {
          sj.idPengeluaranBayarMitra = undefined;
        }
      }
    }

    // Pastikan 24 Item Pengeluaran baku (1-16 Hijau Inventaris & 17-24 Oranye Biasa) selalu tersedia & berurutan rapi
    const legacyUnusedNames = new Set([
      'BBM SOLAR & PELUMAS',
      'SPAREPART & PERBAIKAN ARMADA',
      'KONSUMSI KARYAWAN',
      'OPERASIONAL GUDANG',
      'BONGKAR MUAT & LAPANGAN',
      'LISTRIK, AIR & INTERNET',
      'ATK & KANTOR',
      'LAIN-LAIN',
    ]);
    const usedKategoriUpper = new Set(
      (this.db.pengeluaran || [])
        .map((ex) => String(ex.kategori || '').trim().toUpperCase())
        .filter(Boolean)
    );

    if (!Array.isArray(this.db.deletedMasterPengeluaranNames)) {
      this.db.deletedMasterPengeluaranNames = [];
    }
    const deletedPengeluaranSet = new Set(
      this.db.deletedMasterPengeluaranNames
        .map((n) => String(n || '').replace(/\s+/g, '').toUpperCase())
        .filter(Boolean)
    );

    // Bersihkan item placeholder lama yang belum pernah dipakai transaksi & item yang sengaja dihapus user
    this.db.masterItemPengeluaran = (this.db.masterItemPengeluaran || []).filter((m) => {
      const uName = String(m.nama || '').trim().toUpperCase();
      const uCompact = uName.replace(/\s+/g, '');
      if (!uName) return false;
      if (uName === 'PEMBAYARAN_SUPPLIER_SJ' || uCompact === 'PEMBAYARAN_SUPPLIER_SJ') return false;
      if (deletedPengeluaranSet.has(uCompact)) return false;
      if (legacyUnusedNames.has(uName) && !usedKategoriUpper.has(uName)) {
        return false;
      }
      return true;
    });

    // Sinkronkan 24 item baku (No. 1 s/d 24) kecuali yang telah dihapus user
    for (const def of DAFTAR_24_ITEM_PENGELUARAN) {
      const defCompact = def.nama.replace(/\s+/g, '').toUpperCase();
      if (deletedPengeluaranSet.has(defCompact)) {
        continue;
      }
      const existing = this.db.masterItemPengeluaran.find(
        (m) =>
          m.nama.trim().toUpperCase() === def.nama.toUpperCase() ||
          m.nama.replace(/\s+/g, '').toUpperCase() === defCompact
      );
      if (existing) {
        existing.nomorUrut = def.nomorUrut;
        existing.kelompok = def.kelompok;
        existing.isSystemDefault = true;
        if (!existing.satuanDefault && def.satuanDefault) {
          existing.satuanDefault = def.satuanDefault;
        }
        if (!existing.deskripsi) {
          existing.deskripsi = def.deskripsi;
        }
      } else {
        this.db.masterItemPengeluaran.push({
          id: def.kode,
          kode: def.kode,
          nama: def.nama,
          kelompok: def.kelompok,
          nomorUrut: def.nomorUrut,
          satuanDefault: def.satuanDefault,
          deskripsi: def.deskripsi,
          isSystemDefault: true,
          createdAt: nowIso,
        });
      }
    }

    const expItemNameSet = new Set(
      this.db.masterItemPengeluaran.map((m) => m.nama.replace(/\s+/g, '').toUpperCase())
    );
    for (const ex of this.db.pengeluaran) {
      const kName = String(ex.kategori || '').trim();
      const kCompact = kName.replace(/\s+/g, '').toUpperCase();
      if (kCompact === 'PEMBAYARAN_SUPPLIER_SJ') continue;
      if (kName && !expItemNameSet.has(kCompact) && !deletedPengeluaranSet.has(kCompact)) {
        expItemNameSet.add(kCompact);
        const cleanSlug =
          kName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() ||
          Date.now().toString().slice(-4);
        this.db.masterItemPengeluaran.push({
          id: `EXP-${cleanSlug}`,
          kode: `EXP-${cleanSlug}`,
          nama: kName,
          kelompok: resolveKelompokItemPengeluaran(kName, ex.kelompokPengeluaran),
          nomorUrut: getNomorUrutItemPengeluaran(kName),
          deskripsi: 'Item pengeluaran terdaftar otomatis dari riwayat transaksi',
          createdAt: nowIso,
        });
      }
    }

    // Pastikan setiap item memiliki kelompok ('INVENTARIS' / 'BIASA') dan urutkan No. 1..24 terlebih dahulu
    for (const m of this.db.masterItemPengeluaran) {
      m.nomorUrut = getNomorUrutItemPengeluaran(m.nama) ?? m.nomorUrut;
      m.kelompok = resolveKelompokItemPengeluaran(m.nama, m.kelompok);
    }
    this.db.masterItemPengeluaran.sort((a, b) => {
      const ua = a.nomorUrut ?? 999;
      const ub = b.nomorUrut ?? 999;
      if (ua !== ub) return ua - ub;
      if (a.kelompok !== b.kelompok) return a.kelompok === 'INVENTARIS' ? -1 : 1;
      return a.nama.localeCompare(b.nama);
    });

    // Ensure BON01, TIT01, SINKRON, and KAS01 always exist in rekening
    const defaultRekening = getDefaultRekeningList();
    for (const reqCode of ['KAS01', 'BON01', 'TIT01', 'SINKRON']) {
      if (!this.db.rekening.some((r) => r.kode === reqCode)) {
        const def = defaultRekening.find((r) => r.kode === reqCode);
        if (def) this.db.rekening.push({ ...def });
      }
    }
    const sinkronAcc = this.db.rekening.find((r) => r.kode === 'SINKRON');
    if (sinkronAcc) {
      sinkronAcc.isVirtual = true;
      sinkronAcc.kategori = 'VIRTUAL_SISTEM';
      sinkronAcc.status = 'AKTIF';
    }
    const ber01Acc = this.db.rekening.find((r) => r.kode === 'BER01');
    if (ber01Acc) {
      ber01Acc.isVirtual = true;
      ber01Acc.kategori = 'VIRTUAL_SISTEM';
      delete ber01Acc.rekeningIndukPenyimpan;
    }

    // Aktifkan Mode Audit (boleh saldo minus sementara) KHUSUS untuk rekening BRI utama (BRI01) jika belum pernah disetel manual
    const bri01Audit = this.db.rekening.find((r) => r.kode === 'BRI01');
    if (bri01Audit && typeof bri01Audit.bolehMinus !== 'boolean') {
      bri01Audit.bolehMinus = true;
    }


    // Pastikan DP Parabot maupun TANPA_DIVISI bukan Divisi dan tidak memiliki akun OPERASIONAL_DIVISI
    this.db.divisi = (this.db.divisi || []).filter(
      (d) =>
        !isExcludedFromDivisi(d.nama) &&
        !isExcludedFromDivisi(d.id) &&
        !isTanpaDivisi(d.nama) &&
        !isTanpaDivisi(d.id)
    );
    this.db.rekening = (this.db.rekening || []).filter(
      (r) =>
        !(
          r.kategori === 'OPERASIONAL_DIVISI' &&
          !r.isAnakPerusahaan &&
          (isExcludedFromDivisi(r.nama) ||
            isExcludedFromDivisi(r.kode) ||
            isTanpaDivisi(r.nama) ||
            isTanpaDivisi(r.kode))
        )
    );
    const normalizeExcludedDivisi = <T extends { divisi?: string }>(list?: T[]) => {
      for (const tx of list || []) {
        if (tx.divisi && isExcludedFromDivisi(tx.divisi)) {
          tx.divisi = 'PT Wijaya Agro Perkasa';
        }
      }
    };
    normalizeExcludedDivisi(this.db.penjualan);
    normalizeExcludedDivisi(this.db.penjualanHasilBumi);
    normalizeExcludedDivisi(this.db.pembelianBarang);
    normalizeExcludedDivisi(this.db.pembelianHasilBumi);
    normalizeExcludedDivisi(this.db.pengeluaran);
    normalizeExcludedDivisi(this.db.brilink);
    // Catatan: upahHarian & penggajian sengaja TIDAK di-override agar karyawan Anak Perusahaan (mis. DP Parabot)
    // tetap menyimpan klasifikasi divisi bayangannya di slip & rekap gaji tanpa ikut arus kas 6 divisi operasional.

    // 1. Pencairan gaji bulan lalu milik ARGON WIDODO (GAJI2611042435, Rp 340.000) dikeluarkan dari arus kas pengeluaran divisi
    //    (tetap tercatat sebagai arus kas fisik KAS01 & slip penggajian karyawan).
    for (const g of this.db.penggajian || []) {
      if (g.id === 'GAJI2611042435' && !isTanpaDivisi(g.divisi)) {
        g.divisi = TANPA_DIVISI_VALUE;
      }
    }

    // 1b. Hapus slip gaji dobel input milik REDY (GAJI2611047892, 02/11/2026 15:41:54, Rp 2.904.000 — duplikat dari GAJI2611046043)
    //     dan kembalikan saldonya ke KAS01 agar rekonsiliasi Kasir Utama tetap 100% KLOP.
    const dupRedyIdx = (this.db.penggajian || []).findIndex((g) => g.id === 'GAJI2611047892');
    if (dupRedyIdx !== -1) {
      const dupRec = this.db.penggajian[dupRedyIdx];
      const dupNom = Math.round(Number(dupRec?.gajiBersihDibayar) || 0);
      this.db.penggajian.splice(dupRedyIdx, 1);
      if (!Array.isArray(this.db.deletedTransactionIds)) {
        this.db.deletedTransactionIds = [];
      }
      if (!this.db.deletedTransactionIds.includes('GAJI2611047892')) {
        this.db.deletedTransactionIds.push('GAJI2611047892');
      }
      const rekSumber = this.db.rekening.find(
        (r) => r.kode === (dupRec?.rekeningSumber || 'KAS01')
      );
      if (rekSumber && dupNom > 0) {
        rekSumber.saldoSaatIni = Math.round((Number(rekSumber.saldoSaatIni) || 0) + dupNom);
      }
    }

    // 2. Pastikan penjualan & pembelian barang toko kategori PUPUK / SAPROTAN -> CV Wijaya Agro
    //    dan penjualan sewa alat (kategori ALAT / Sewa Dump, Truck, L300, Towing, Exca 1 & 2) -> Wijaya Transport (baik lunas maupun piutang)
    const produkInfoByKode = new Map(
      (this.db.produk || []).map((p) => [
        String(p.kode || '').trim().toUpperCase(),
        {
          kat: String(p.kategori || '').trim().toUpperCase(),
          nama: String(p.nama || '').trim(),
        },
      ])
    );
    const isPupukKategori = (kat?: string) => kat === 'PUPUK' || kat === 'SAPROTAN';
    for (const p of this.db.penjualan || []) {
      if (p.isNotaSilang || p.metode === 'INTERNAL_PT' || p.metode === 'PEMAKAIAN_PENGELUARAN' || isTanpaDivisi(p.divisi)) {
        continue;
      }
      if (Array.isArray(p.items) && p.items.length > 0) {
        const allPupuk = p.items.every((it) =>
          isPupukKategori(produkInfoByKode.get(String(it.kodeProduk || '').trim().toUpperCase())?.kat)
        );
        if (allPupuk && p.divisi !== 'CV Wijaya Agro') {
          p.divisi = 'CV Wijaya Agro';
          continue;
        }
        const allAlatWt = p.items.every((it) => {
          const info = produkInfoByKode.get(String(it.kodeProduk || '').trim().toUpperCase());
          return isWijayaTransportAlatItem(info?.kat, it.namaProduk || info?.nama);
        });
        if (allAlatWt && p.divisi !== 'Wijaya Transport') {
          p.divisi = 'Wijaya Transport';
        }
      }
    }
    for (const pb of this.db.pembelianBarang || []) {
      if (isTanpaDivisi(pb.divisi)) continue;
      if (Array.isArray(pb.items) && pb.items.length > 0) {
        const allPupuk = pb.items.every((it) =>
          isPupukKategori(produkInfoByKode.get(String(it.kodeProduk || '').trim().toUpperCase())?.kat)
        );
        if (allPupuk && pb.divisi !== 'CV Wijaya Agro') {
          pb.divisi = 'CV Wijaya Agro';
        }
      }
    }

    // Strip untouched legacy dummy seed balances (Rp 15jt - Rp 50jt) on OPERASIONAL_DIVISI tracking books
    const usedRekCodes = new Set<string>();
    for (const t of this.db.transferRekening) {
      if (t.rekeningSumber) usedRekCodes.add(t.rekeningSumber);
      if (t.rekeningTujuan) usedRekCodes.add(t.rekeningTujuan);
    }
    for (const e of this.db.pengeluaran) {
      if (e.rekeningSumber) usedRekCodes.add(e.rekeningSumber);
    }
    for (const g of this.db.penggajian) {
      if (g.rekeningSumber) usedRekCodes.add(g.rekeningSumber);
    }
    for (const p of this.db.penjualan) {
      if (p.rekeningTujuan) usedRekCodes.add(p.rekeningTujuan);
    }
    for (const jhb of this.db.penjualanHasilBumi) {
      if (jhb.rekeningTujuan) usedRekCodes.add(jhb.rekeningTujuan);
    }
    for (const pb of this.db.pembelianBarang) {
      if (pb.rekeningSumber) usedRekCodes.add(pb.rekeningSumber);
    }
    for (const phb of this.db.pembelianHasilBumi) {
      if (phb.rekeningSumber) usedRekCodes.add(phb.rekeningSumber);
    }
    for (const k of this.db.kasbonUang) {
      if (k.rekeningSumber) usedRekCodes.add(k.rekeningSumber);
    }
    for (const b of this.db.bayarBon) {
      if (b.rekeningTujuan) usedRekCodes.add(b.rekeningTujuan);
    }
    for (const pt of this.db.pencairanTitipan) {
      if (pt.rekeningSumber) usedRekCodes.add(pt.rekeningSumber);
    }
    for (const br of this.db.brilink || []) {
      if (br.rekeningAdmin) usedRekCodes.add(br.rekeningAdmin);
      if (br.rekeningBank) usedRekCodes.add(br.rekeningBank);
    }
    for (const log of this.db.auditLogs) {
      if (log.idTransaksi && log.idTransaksi.startsWith('REK-')) {
        usedRekCodes.add(log.idTransaksi);
      }
      if (log.rekeningTerkait && log.rekeningTerkait.startsWith('REK-')) {
        usedRekCodes.add(log.rekeningTerkait);
      }
    }

    for (const rek of this.db.rekening) {
      const legacyDummySaldo = LEGACY_DUMMY_DIVISI_BALANCES[rek.kode];
      if (
        legacyDummySaldo !== undefined &&
        rek.kategori === 'OPERASIONAL_DIVISI' &&
        !usedRekCodes.has(rek.kode) &&
        rek.saldoAwal === legacyDummySaldo &&
        rek.saldoSaatIni === legacyDummySaldo
      ) {
        rek.saldoAwal = 0;
        rek.saldoSaatIni = 0;
      }
    }

    // 0A. Rekening Titip Uang (Dana PT dititipkan ke Karyawan dipercaya untuk transaksi) <-> Karyawan & Mitra Terkait
    for (const rek of this.db.rekening) {
      if (rek.isRekeningTitip || rek.kategori === 'REKENING_TITIP') {
        rek.kategori = 'REKENING_TITIP';
        rek.isRekeningTitip = true;
        rek.isAnakPerusahaan = false;
        rek.isVirtual = false;
        delete rek.rekeningIndukPenyimpan;

        const linkedKry = (this.db.karyawan || []).find(
          (k) =>
            (rek.idKaryawanTerkait && k.id === rek.idKaryawanTerkait) ||
            (rek.idMitraTerkait && k.idMitraTerkait === rek.idMitraTerkait)
        );
        if (linkedKry) {
          rek.idKaryawanTerkait = linkedKry.id;
          rek.namaKaryawanTerkait = linkedKry.nama;
          const mtrId = linkedKry.idMitraTerkait || `MTR-${linkedKry.id}`;
          const linkedMtr = (this.db.mitra || []).find(
            (m) => m.id === mtrId || m.idKaryawanTerkait === linkedKry.id
          );
          if (linkedMtr) {
            rek.idMitraTerkait = linkedMtr.id;
            rek.namaMitraTerkait = linkedMtr.nama;
          } else {
            rek.idMitraTerkait = mtrId;
            rek.namaMitraTerkait = linkedKry.nama;
          }
        } else if (rek.idMitraTerkait) {
          const linkedMtr = (this.db.mitra || []).find((m) => m.id === rek.idMitraTerkait);
          if (linkedMtr) {
            rek.namaMitraTerkait = linkedMtr.nama;
            if (linkedMtr.idKaryawanTerkait) {
              const kryByMtr = (this.db.karyawan || []).find((k) => k.id === linkedMtr.idKaryawanTerkait);
              if (kryByMtr) {
                rek.idKaryawanTerkait = kryByMtr.id;
                rek.namaKaryawanTerkait = kryByMtr.nama;
              }
            }
          }
        }
      }
    }

    // 0. Rekening Anak Perusahaan (DP Parabot, dll.) <-> Mitra Terafiliasi (1-to-1 Unified Entity)
    for (const rek of this.db.rekening) {
      if (rek.isRekeningTitip || rek.kategori === 'REKENING_TITIP') continue;
      const isDpParabot =
        rek.kode === 'REK-DPPARABO' ||
        rek.kode === 'DPPARABOT' ||
        (!rek.isVirtual && rek.nama.toLowerCase().includes('dp parabot'));

      if (isDpParabot || rek.isAnakPerusahaan || rek.kategori === 'ANAK_PERUSAHAAN') {
        rek.kategori = 'ANAK_PERUSAHAAN';
        rek.isAnakPerusahaan = true;
        rek.isVirtual = false;
        delete rek.rekeningIndukPenyimpan;

        // Clean legacy auto-division labels on DP Parabot while preserving user's real balances
        if (isDpParabot) {
          if (rek.nama === 'Buku Operasional DP Parabot') {
            rek.nama = 'DP Parabot';
          }
          if (rek.atasNama === 'Divisi DP Parabot') {
            rek.atasNama = 'DP Parabot — Anak Perusahaan PT. Wijaya Agro Perkasa';
          }
          if (rek.nomorRekening === 'DIV-DPPARABO') {
            rek.nomorRekening = 'AFILIASI-DP-PARABOT';
          }
          if (
            !rek.keterangan ||
            rek.keterangan === 'Buku tracking operasional dan biaya divisi DP Parabot'
          ) {
            rek.keterangan =
              'Anak Perusahaan PT. Wijaya Agro Perkasa (Bukan Bank) — Terintegrasi otomatis sebagai Mitra dalam 1 transaksi terpadu';
          }
        }

        const defaultMitraId = isDpParabot ? 'MTR-DPPARABOT' : (rek.idMitraTerkait || `MTR-AFIL-${rek.kode}`);
        const defaultMitraKode = isDpParabot ? 'DPP-01' : `AFIL-${rek.kode.slice(0, 6)}`;
        const cleanEntityName = isDpParabot
          ? 'DP Parabot'
          : rek.nama.replace(/^Buku Operasional\s+/i, '').trim() || rek.nama;

        let linkedMitra = this.db.mitra.find(
          (m) =>
            m.role !== 'KARYAWAN' &&
            (m.id === rek.idMitraTerkait ||
              m.id === defaultMitraId ||
              m.kodeRekeningTerkait === rek.kode ||
              m.nama.trim().toLowerCase() === cleanEntityName.toLowerCase())
        );

        if (!linkedMitra) {
          linkedMitra = {
            id: defaultMitraId,
            kode: this.db.mitra.some((m) => m.kode === defaultMitraKode)
              ? `${defaultMitraKode}-${rek.kode.slice(-2)}`
              : defaultMitraKode,
            nama: cleanEntityName,
            role: 'ANAK_PERUSAHAAN',
            telepon: '-',
            alamat: 'Anak Perusahaan PT. Wijaya Agro Perkasa',
            status: rek.status || 'AKTIF',
            isAnakPerusahaan: true,
            kodeRekeningTerkait: rek.kode,
            catatan: `Anak Perusahaan PT. Wijaya Agro Perkasa — Terhubung langsung ke Rekening ${rek.kode} (Otomatis 1 Transaksi Terpadu)`,
          };
          this.db.mitra.push(linkedMitra);
        } else {
          linkedMitra.isAnakPerusahaan = true;
          linkedMitra.kodeRekeningTerkait = rek.kode;
          if (linkedMitra.role !== 'KARYAWAN') {
            linkedMitra.role = 'ANAK_PERUSAHAAN';
          }
          linkedMitra.status = rek.status || linkedMitra.status || 'AKTIF';
          if (!linkedMitra.catatan) {
            linkedMitra.catatan = `Anak Perusahaan PT. Wijaya Agro Perkasa — Terhubung langsung ke Rekening ${rek.kode}`;
          }
        }

        rek.idMitraTerkait = linkedMitra.id;
        rek.namaMitraTerkait = linkedMitra.nama;
      }
    }

    // Enrich any transferRekening touching an Anak Perusahaan or Rekening Titip account with unified metadata
    const anakRekMap = new Map(
      this.db.rekening
        .filter((r) => !r.isRekeningTitip && r.kategori !== 'REKENING_TITIP' && (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN'))
        .map((r) => [r.kode, r])
    );
    const titipRekMap = new Map(
      this.db.rekening
        .filter((r) => r.isRekeningTitip || r.kategori === 'REKENING_TITIP')
        .map((r) => [r.kode, r])
    );
    for (const trf of this.db.transferRekening) {
      const srcAnak = anakRekMap.get(trf.rekeningSumber);
      const dstAnak = anakRekMap.get(trf.rekeningTujuan);
      const srcTitip = titipRekMap.get(trf.rekeningSumber);
      const dstTitip = titipRekMap.get(trf.rekeningTujuan);
      if (srcAnak && dstAnak) {
        trf.idMitraTerkait = dstAnak.idMitraTerkait;
        trf.namaMitraTerkait = `${srcAnak.namaMitraTerkait || srcAnak.nama} -> ${dstAnak.namaMitraTerkait || dstAnak.nama}`;
        trf.tipeMutasiAfiliasi = 'ANTAR_ANAK_PERUSAHAAN';
      } else if (dstAnak) {
        trf.idMitraTerkait = dstAnak.idMitraTerkait;
        trf.namaMitraTerkait = dstAnak.namaMitraTerkait || dstAnak.nama;
        trf.tipeMutasiAfiliasi = 'SIMPAN_KE_ANAK_PERUSAHAAN';
      } else if (srcAnak) {
        trf.idMitraTerkait = srcAnak.idMitraTerkait;
        trf.namaMitraTerkait = srcAnak.namaMitraTerkait || srcAnak.nama;
        trf.tipeMutasiAfiliasi = 'TARIK_DARI_ANAK_PERUSAHAAN';
      } else if (srcTitip && dstTitip) {
        trf.idKaryawanTerkait = dstTitip.idKaryawanTerkait || srcTitip.idKaryawanTerkait;
        trf.namaKaryawanTerkait = dstTitip.namaKaryawanTerkait || dstTitip.nama;
        trf.idMitraTerkait = dstTitip.idMitraTerkait || srcTitip.idMitraTerkait;
        trf.namaMitraTerkait = dstTitip.namaMitraTerkait || dstTitip.namaKaryawanTerkait || dstTitip.nama;
        trf.tipeMutasiAfiliasi = 'ANTAR_REKENING_TITIP';
      } else if (dstTitip) {
        trf.idKaryawanTerkait = dstTitip.idKaryawanTerkait;
        trf.namaKaryawanTerkait = dstTitip.namaKaryawanTerkait || dstTitip.atasNama;
        trf.idMitraTerkait = dstTitip.idMitraTerkait;
        trf.namaMitraTerkait = dstTitip.namaMitraTerkait || dstTitip.namaKaryawanTerkait || dstTitip.nama;
        trf.tipeMutasiAfiliasi = 'TITIP_UANG_KARYAWAN';
      } else if (srcTitip) {
        trf.idKaryawanTerkait = srcTitip.idKaryawanTerkait;
        trf.namaKaryawanTerkait = srcTitip.namaKaryawanTerkait || srcTitip.atasNama;
        trf.idMitraTerkait = srcTitip.idMitraTerkait;
        trf.namaMitraTerkait = srcTitip.namaMitraTerkait || srcTitip.namaKaryawanTerkait || srcTitip.nama;
        trf.tipeMutasiAfiliasi = 'KEMBALIKAN_TITIP_KARYAWAN';
      }
    }

    // 1. Produk <-> KategoriProduk <-> StokBarang
    const katSet = new Set(
      this.db.kategoriProduk.map((k) => String(k.nama || '').trim().replace(/\s+/g, ' ').toUpperCase())
    );
    const ensureKat = (rawKat: string) => {
      const clean = String(rawKat || '').trim().replace(/\s+/g, ' ').toUpperCase() || 'LAINNYA';
      if (!katSet.has(clean)) {
        katSet.add(clean);
        this.db.kategoriProduk!.push({
          nama: clean,
          deskripsi: clean === 'ALAT' ? KATEGORI_ALAT_DEFAULT_DESC : '',
          tanpaStok: isKategoriAlatNonStok(clean),
          createdAt: nowIso,
        });
      }
      return clean;
    };

    // Pastikan kategori bawaan ALAT (sewa jasa tanpa stok) selalu tersedia di Master Produk & Kasir
    if (!katSet.has('ALAT')) {
      katSet.add('ALAT');
      this.db.kategoriProduk.push({
        nama: 'ALAT',
        deskripsi: KATEGORI_ALAT_DEFAULT_DESC,
        tanpaStok: true,
        createdAt: nowIso,
      });
    } else {
      const alatKat = this.db.kategoriProduk.find(
        (k) => String(k.nama || '').trim().replace(/\s+/g, ' ').toUpperCase() === 'ALAT'
      );
      if (alatKat) {
        if (!alatKat.deskripsi) alatKat.deskripsi = KATEGORI_ALAT_DEFAULT_DESC;
        if (alatKat.tanpaStok === undefined) alatKat.tanpaStok = true;
      }
    }

    // Normalize product & stock codes to uppercase trimmed canonical form
    for (const p of this.db.produk) {
      p.kode = String(p.kode || '').trim().toUpperCase();
    }
    for (const s of this.db.stokBarang) {
      s.kode = String(s.kode || '').trim().toUpperCase();
    }

    // Bersihkan transfer sweep sintetis penutupan 09/11/2026 (TRF2611099999) agar saldo riil Berangkas (BRK01) & KAS01 tidak terdistorsi oleh selisih surplus/minus historis
    const syntheticSweepIdx = (this.db.transferRekening || []).findIndex(
      (t) => t.noTransfer === 'TRF2611099999'
    );
    if (syntheticSweepIdx !== -1) {
      const sweepRec = this.db.transferRekening[syntheticSweepIdx];
      const sweepNom = Math.round(Number(sweepRec?.nominal) || 0);
      this.db.transferRekening.splice(syntheticSweepIdx, 1);
      const brk01 = this.db.rekening.find((r) => r.kode === 'BRK01');
      if (brk01 && sweepNom > 0) {
        brk01.saldoSaatIni = Math.max(0, Math.round(Number(brk01.saldoSaatIni || 0) - sweepNom));
      }
    }

    // Hormati daftar produk yang telah dihapus pengguna (deletedProdukKodes)
    const deletedProdSet = new Set(
      (this.db.deletedProdukKodes || []).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean)
    );

    // Bersihkan produk dan stokBarang yang terdaftar di deletedProdukKodes jika masih ada
    if (deletedProdSet.size > 0) {
      this.db.produk = (this.db.produk || []).filter(
        (p) => !deletedProdSet.has(String(p.kode || '').trim().toUpperCase()) &&
               !deletedProdSet.has(String(p.nama || '').trim().toUpperCase())
      );
      this.db.stokBarang = (this.db.stokBarang || []).filter(
        (s) => !deletedProdSet.has(String(s.kode || '').trim().toUpperCase()) &&
               !deletedProdSet.has(String(s.namaProduk || '').trim().toUpperCase())
      );
    }

    const produkMap = new Map(this.db.produk.map((p) => [p.kode, p]));
    const stokMap = new Map(this.db.stokBarang.map((s) => [s.kode, s]));

    // Recover any sold/purchased product code missing from master produk (skip Nota Silang intermediary items & deleted products)
    for (const pj of this.db.penjualan) {
      if (pj.isNotaSilang) continue;
      for (const it of pj.items || []) {
        const cleanKode = String(it.kodeProduk || '').trim().toUpperCase();
        if (cleanKode) it.kodeProduk = cleanKode;
        if (cleanKode && cleanKode !== 'NOTA-SILANG' && !produkMap.has(cleanKode)) {
          // Jangan membangkitkan produk yang sudah secara eksplisit dihapus oleh pengguna
          if (deletedProdSet.has(cleanKode) || deletedProdSet.has(String(it.namaProduk || '').trim().toUpperCase())) {
            continue;
          }
          const recovered = {
            kode: cleanKode,
            kategori: ensureKat('LAINNYA'),
            nama: it.namaProduk || cleanKode,
            satuan: it.satuan || 'SAK',
            hargaBeli: it.hargaBeli || 0,
            hargaJual: it.harga || 0,
            hargaKhususRekanan: it.harga || 0,
            status: 'AKTIF' as const,
          };
          this.db.produk.push(recovered);
          produkMap.set(recovered.kode, recovered);
        }
      }
    }

    for (const pb of this.db.pembelianBarang) {
      for (const it of pb.items || []) {
        const cleanKode = String(it.kodeProduk || '').trim().toUpperCase();
        if (cleanKode) it.kodeProduk = cleanKode;
        if (cleanKode && cleanKode !== 'REKAP-NOTA' && !produkMap.has(cleanKode)) {
          // Jangan membangkitkan produk yang sudah secara eksplisit dihapus oleh pengguna
          if (deletedProdSet.has(cleanKode) || deletedProdSet.has(String(it.namaProduk || '').trim().toUpperCase())) {
            continue;
          }
          const modalBeli = Math.max(0, Number(it.hargaBeliSatuan) || 0);
          const recovered = {
            kode: cleanKode,
            kategori: ensureKat('LAINNYA'),
            nama: it.namaProduk || cleanKode,
            satuan: it.satuan || 'SAK',
            hargaBeli: modalBeli,
            hargaJual: modalBeli,
            hargaKhususRekanan: modalBeli,
            status: 'AKTIF' as const,
          };
          this.db.produk.push(recovered);
          produkMap.set(recovered.kode, recovered);
        }
      }
    }

    // Sync every Produk -> KategoriProduk & StokBarang
    for (const p of this.db.produk) {
      p.kategori = ensureKat(p.kategori);
      const isNonStok = isProdukTanpaStok(p, this.db.kategoriProduk);
      if (p.tanpaStok === undefined && isNonStok) {
        p.tanpaStok = true;
      }
      const s = stokMap.get(p.kode);
      if (!s) {
        const createdStok: StokBarang = {
          kode: p.kode,
          namaProduk: p.nama,
          satuan: p.satuan,
          kategori: p.kategori,
          tanpaStok: isNonStok,
          stok: 0,
          minimum: isNonStok ? 0 : 10,
          updateTerakhir: nowIso,
        };
        this.db.stokBarang.push(createdStok);
        stokMap.set(p.kode, createdStok);
      } else {
        s.namaProduk = p.nama;
        s.satuan = p.satuan;
        s.kategori = p.kategori;
        s.tanpaStok = isNonStok;
        if (isNonStok) {
          s.minimum = 0;
        }
      }
    }

    // If StokBarang has an orphan item not in Produk, ensure Produk master exists (skip deleted products)
    for (const s of this.db.stokBarang) {
      if (s.kode && !produkMap.has(s.kode)) {
        if (deletedProdSet.has(s.kode) || deletedProdSet.has(String(s.namaProduk || '').trim().toUpperCase())) {
          continue;
        }
        const createdProd = {
          kode: s.kode,
          kategori: ensureKat('LAINNYA'),
          nama: s.namaProduk || s.kode,
          satuan: s.satuan || 'SAK',
          hargaBeli: 0,
          hargaJual: 0,
          hargaKhususRekanan: 0,
          status: 'AKTIF' as const,
        };
        this.db.produk.push(createdProd);
        produkMap.set(s.kode, createdProd);
      }
    }

    // Strip legacy hardcoded dummy prices on 0-stock items that have never been purchased, sold, or manually edited
    const purchasedCodes = new Set<string>();
    for (const pb of this.db.pembelianBarang) {
      for (const it of pb.items || []) {
        if (it.kodeProduk && it.kodeProduk !== 'REKAP-NOTA') {
          purchasedCodes.add(String(it.kodeProduk).trim().toUpperCase());
        }
      }
    }
    const soldCodes = new Set<string>();
    for (const pj of this.db.penjualan) {
      for (const it of pj.items || []) {
        if (it.kodeProduk) {
          soldCodes.add(String(it.kodeProduk).trim().toUpperCase());
        }
      }
    }
    const manualEditedCodes = new Set<string>();
    for (const log of this.db.auditLogs || []) {
      const txId = String(log.idTransaksi || '').trim().toUpperCase();
      if (txId.startsWith('PRD-')) {
        manualEditedCodes.add(txId.slice(4));
      }
    }

    for (const p of this.db.produk) {
      const st = stokMap.get(p.kode);
      const currentStok = st?.stok || 0;
      const legacyTuple = LEGACY_DUMMY_PRODUK_PRICES[p.kode];
      if (
        legacyTuple &&
        currentStok === 0 &&
        !purchasedCodes.has(p.kode) &&
        !soldCodes.has(p.kode) &&
        !manualEditedCodes.has(p.kode) &&
        p.hargaBeli === legacyTuple[0] &&
        p.hargaJual === legacyTuple[1] &&
        (p.hargaKhususRekanan || 0) === legacyTuple[2]
      ) {
        p.hargaBeli = 0;
        p.hargaJual = 0;
        p.hargaKhususRekanan = 0;
      }
    }

    // Pastikan kategori baku sistem selalu terdaftar rapi di Master Kategori Produk
    const standardCategories: Array<{ nama: string; deskripsi?: string; tanpaStok?: boolean }> = [
      { nama: 'MATERIAL', deskripsi: 'Material konstruksi & bangunan (pasir, koral, batu, split, bata, kayu/balok)' },
      { nama: 'BERAS', deskripsi: 'Katalog beras & sembako pokok' },
      { nama: 'PUPUK', deskripsi: 'Pupuk pertanian (Urea, NPK)' },
      { nama: 'BBM', deskripsi: 'Bahan Bakar Minyak (Solar, Dexlite)' },
      { nama: 'OKUSSA', deskripsi: 'Produk Okussa Coffee & Olahan Kopi' },
      { nama: 'ALAT', deskripsi: KATEGORI_ALAT_DEFAULT_DESC, tanpaStok: true },
      { nama: 'LAINNYA', deskripsi: 'Perlengkapan umum toko & karung' },
    ];
    for (const std of standardCategories) {
      const existing = this.db.kategoriProduk.find(
        (k) => String(k.nama || '').trim().replace(/\s+/g, ' ').toUpperCase() === std.nama
      );
      if (!existing) {
        this.db.kategoriProduk.push({
          nama: std.nama,
          deskripsi: std.deskripsi,
          tanpaStok: std.tanpaStok,
          createdAt: nowIso,
        });
        katSet.add(std.nama);
      } else {
        if (!existing.deskripsi && std.deskripsi) existing.deskripsi = std.deskripsi;
        if (std.tanpaStok && existing.tanpaStok === undefined) existing.tanpaStok = true;
      }
    }

    // 1.A. Pemulihan & Rekonsiliasi Master Produk & Stok Barang Toko
    // Memastikan seluruh produk yang sudah diperbaiki user (SEWA EXCA, SEWA TRUCK, SEWA DUMP, SEWA TOING, KARUNG, PASIR, MATERIAL, BERAS, PUPUK, BBM, OKUSSA)
    // pulih sepenuhnya dan tidak pernah hilang/ter-reset kategori atau stoknya
    const userCustomProducts: Record<
      string,
      {
        nama: string;
        kategori: string;
        satuan: string;
        hargaBeli: number;
        hargaJual: number;
        hargaKhususRekanan: number;
        stok: number;
      }
    > = {
      // 1. MATERIAL
      'PRD-11': {
        nama: 'PASIR m2',
        kategori: 'MATERIAL',
        satuan: 'METER KUBIK',
        hargaBeli: 50000,
        hargaJual: 360000,
        hargaKhususRekanan: 355000,
        stok: 18, // 19 awal + 5 beli di PB2611045219 - 6 terjual
      },
      'PRD-12': {
        nama: 'KORAL M2',
        kategori: 'MATERIAL',
        satuan: 'METER KUBIK',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-13': {
        nama: 'BATU UJM',
        kategori: 'MATERIAL',
        satuan: 'METER KUBIK',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-14': {
        nama: 'SPLIT',
        kategori: 'MATERIAL',
        satuan: 'METER KUBIK',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-15': {
        nama: 'BATA',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-17': {
        nama: 'PAPAN',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-18': {
        nama: 'KASAU',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-19': {
        nama: 'BALOK 7x14',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-20': {
        nama: 'BALOK 8X12',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-21': {
        nama: 'SPANEL 4M',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-22': {
        nama: 'SPANEL 2M',
        kategori: 'MATERIAL',
        satuan: 'BIJI/BUAH',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },

      // 2. BERAS
      'PRD-09': {
        nama: 'BERAS BELITANG',
        kategori: 'BERAS',
        satuan: 'SAK',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-10': {
        nama: 'BERAS JEMPOL',
        kategori: 'BERAS',
        satuan: 'SAK',
        hargaBeli: 0,
        hargaJual: 165000,
        hargaKhususRekanan: 162000,
        stok: 90, // Opname disesuaikan menjadi 90 sesuai audit log ADJ-PRD-10
      },

      // 3. PUPUK
      'PRD-23': {
        nama: 'UREA',
        kategori: 'PUPUK',
        satuan: 'SAK',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },
      'PRD-24': {
        nama: 'NPK',
        kategori: 'PUPUK',
        satuan: 'SAK',
        hargaBeli: 90000,
        hargaJual: 150000,
        hargaKhususRekanan: 150000,
        stok: 10, // Sesuai penyesuaian opname ADJ-PRD-24
      },

      // 4. BBM
      'PRD-25': {
        nama: 'SOLAR',
        kategori: 'BBM',
        satuan: 'DRIGENT',
        hargaBeli: 0,
        hargaJual: 370000,
        hargaKhususRekanan: 370000,
        stok: 0,
      },
      'PRD-26': {
        nama: 'DEXLITE',
        kategori: 'BBM',
        satuan: 'DRIGENT',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        stok: 0,
      },

      // 5. OKUSSA
      'PRD-1260': {
        nama: 'BUBUK OKUSSA COFFEE 250 GRAM',
        kategori: 'OKUSSA',
        satuan: 'Pack',
        hargaBeli: 0,
        hargaJual: 25000,
        hargaKhususRekanan: 25000,
        stok: 1, // Sesuai penyesuaian opname ADJ-PRD-1260
      },
      'PRD-1663': {
        nama: 'TUKAR BUBUK KOPI',
        kategori: 'OKUSSA',
        satuan: 'Bungkus',
        hargaBeli: 0,
        hargaJual: 10000,
        hargaKhususRekanan: 10000,
        stok: 0,
      },
      'PRD-29': {
        nama: 'ROBUSTA PREMIUM OKUSSA 500 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 65000,
        hargaKhususRekanan: 65000,
        stok: 8, // Sesuai penyesuaian opname ADJ-PRD-29
      },
      'PRD-30': {
        nama: 'ROBUSTA PREMIUM OKUSSA 200 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 30000,
        hargaKhususRekanan: 30000,
        stok: 26, // Sesuai penyesuaian opname ADJ-PRD-30
      },
      'PRD-31': {
        nama: 'ROBUSTA LANANG OKUSSA 500 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 75000,
        hargaKhususRekanan: 75000,
        stok: 0,
      },
      'PRD-32': {
        nama: 'ROBUSTA LANANG OKUSSA 200 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 40000,
        hargaKhususRekanan: 40000,
        stok: 6, // Sesuai penyesuaian opname ADJ-PRD-32
      },
      'PRD-33': {
        nama: 'BUBUK OKUSSA COFFEE 100 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 10000,
        hargaKhususRekanan: 10000,
        stok: 9, // Sesuai penyesuaian opname ADJ-PRD-33
      },
      'PRD-34': {
        nama: 'BUBUK OKUSSA COFFEE 500 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 50000,
        hargaKhususRekanan: 50000,
        stok: 2, // Sesuai penyesuaian opname ADJ-PRD-34
      },
      'PRD-35': {
        nama: 'BUBUK OKUSSA COFFEE 1000 GRAM',
        kategori: 'OKUSSA',
        satuan: 'KEMASAN',
        hargaBeli: 0,
        hargaJual: 90000,
        hargaKhususRekanan: 90000,
        stok: 1, // Sesuai penyesuaian opname ADJ-PRD-35
      },

      // 6. ALAT (Jasa / Sewa Armada & Alat Berat tanpa stok fisik)
      'PRD-6838': {
        nama: 'SEWA EXCA 1',
        kategori: 'ALAT',
        satuan: 'JAM',
        hargaBeli: 0,
        hargaJual: 600000,
        hargaKhususRekanan: 600000,
        stok: 0,
      },
      'PRD-6839': {
        nama: 'SEWA EXCA 2',
        kategori: 'ALAT',
        satuan: 'JAM',
        hargaBeli: 0,
        hargaJual: 600000,
        hargaKhususRekanan: 600000,
        stok: 0,
      },
      'PRD-6840': {
        nama: 'SEWA TRUCK',
        kategori: 'ALAT',
        satuan: 'TRIP',
        hargaBeli: 0,
        hargaJual: 8000000,
        hargaKhususRekanan: 8000000,
        stok: 0,
      },
      'PRD-6841': {
        nama: 'SEWA DUMP',
        kategori: 'ALAT',
        satuan: 'RIT',
        hargaBeli: 0,
        hargaJual: 450000,
        hargaKhususRekanan: 450000,
        stok: 0,
      },
      'PRD-6842': {
        nama: 'SEWA TOING',
        kategori: 'ALAT',
        satuan: 'TRIP',
        hargaBeli: 0,
        hargaJual: 500000,
        hargaKhususRekanan: 500000,
        stok: 0,
      },

      // 7. LAINNYA
      'PRD-16': {
        nama: 'KARUNG',
        kategori: 'LAINNYA',
        satuan: 'Lembar',
        hargaBeli: 0,
        hargaJual: 3000,
        hargaKhususRekanan: 3000,
        stok: 87, // Opname 100 - 13 terjual
      },
    };
    for (const [k, custom] of Object.entries(userCustomProducts)) {
      const cleanK = String(k || '').trim().toUpperCase();
      if (deletedProdSet.has(cleanK) || deletedProdSet.has(custom.nama.trim().toUpperCase())) {
        continue;
      }

      const isAlat = custom.kategori === 'ALAT';
      let p = produkMap.get(k);
      if (!p) {
        p = {
          kode: k,
          nama: custom.nama,
          kategori: ensureKat(custom.kategori),
          satuan: custom.satuan,
          hargaBeli: custom.hargaBeli,
          hargaJual: custom.hargaJual,
          hargaKhususRekanan: custom.hargaKhususRekanan,
          tanpaStok: isAlat,
          status: 'AKTIF',
        };
        this.db.produk.push(p);
        produkMap.set(k, p);
      } else {
        const isLegacyCoffeeDummy =
          p.nama &&
          (p.nama.includes('ROBUSTA LANANG MENTAH') ||
            p.nama.includes('KOPI ROBUSTA ROSTING') ||
            p.nama.includes('ROBUSTA PREMIUM ROSTING') ||
            p.nama.includes('ROBUSTA LANANG ROSTING') ||
            p.nama.includes('KOPI ROBUSTA BUBUK') ||
            p.nama.includes('ROBUSTA PREMIUM BUBUK') ||
            p.nama.includes('ROBUSTA LANANG BUBUK') ||
            p.nama.includes('KOPI ROBUSTA MENTAH') ||
            p.nama.includes('ROBUSTA PREMIUM MENTAH'));

        if (isLegacyCoffeeDummy) {
          p.nama = custom.nama;
          p.kategori = ensureKat(custom.kategori);
          p.satuan = custom.satuan;
          p.hargaBeli = custom.hargaBeli;
          p.hargaJual = custom.hargaJual;
          p.hargaKhususRekanan = custom.hargaKhususRekanan;
        }

        // Sinkronisasi dua arah: Jika stokBarang memiliki namaProduk yang sudah diperbaiki user di gudang, pastikan p.nama ikut terupdate
        const existingStok = stokMap.get(k);
        if (
          existingStok &&
          existingStok.namaProduk &&
          existingStok.namaProduk !== p.nama &&
          !existingStok.namaProduk.includes('ROBUSTA LANANG MENTAH') &&
          !existingStok.namaProduk.includes('KOPI ROBUSTA ROSTING')
        ) {
          p.nama = existingStok.namaProduk;
        }

        if (isAlat) {
          p.tanpaStok = true;
        }
      }

      let s = stokMap.get(k);
      if (!s) {
        s = {
          kode: k,
          namaProduk: p.nama,
          satuan: p.satuan,
          kategori: p.kategori,
          tanpaStok: isAlat,
          stok: isAlat ? 0 : custom.stok,
          minimum: isAlat ? 0 : 10,
          updateTerakhir: nowIso,
        };
        this.db.stokBarang.push(s);
        stokMap.set(k, s);
      } else {
        // Sinkronkan nama dan satuan dari p (data produk riil user), JANGAN dari dictionary statis
        s.namaProduk = p.nama;
        s.kategori = p.kategori;
        s.satuan = p.satuan;
        s.tanpaStok = isAlat || p.tanpaStok;
        if (isAlat) {
          s.minimum = 0;
          s.stok = 0;
        } else if (s.stok === undefined || s.stok === null) {
          s.stok = custom.stok;
        }
      }
    }

    // Pastikan item KOPI PREMIUM (kategori OKUSSA, satuan Kg) tersedia dan terhubung langsung ke Stok Pembelian HB (HB-01 KOPI)
    const existingKopiPremium = this.db.produk.find((p) => {
      const n = String(p.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
      const k = String(p.kategori || '').trim().toUpperCase();
      return (
        String(p.kode || '').trim().toUpperCase() === 'PRD-1897' ||
        (n === 'KOPI PREMIUM' && k.includes('OKUSSA'))
      );
    });
    if (!existingKopiPremium) {
      const kopiPremiumCode = produkMap.has('PRD-1897') ? 'PRD-KOPI-PRM' : 'PRD-1897';
      const newKopiPremium: Produk = {
        kode: kopiPremiumCode,
        nama: 'KOPI PREMIUM',
        kategori: ensureKat('OKUSSA'),
        satuan: 'Kg',
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        tanpaStok: true,
        sumberStokHasilBumiKode: 'HB-01',
        status: 'AKTIF',
      };
      this.db.produk.push(newKopiPremium);
      produkMap.set(kopiPremiumCode, newKopiPremium);

      if (!stokMap.has(kopiPremiumCode)) {
        const newStokKp: StokBarang = {
          kode: kopiPremiumCode,
          namaProduk: newKopiPremium.nama,
          satuan: newKopiPremium.satuan,
          kategori: newKopiPremium.kategori,
          tanpaStok: true,
          sumberStokHasilBumiKode: 'HB-01',
          stok: 0,
          minimum: 0,
          updateTerakhir: nowIso,
        };
        this.db.stokBarang.push(newStokKp);
        stokMap.set(kopiPremiumCode, newStokKp);
      }
    } else {
      existingKopiPremium.tanpaStok = true;
      if (!existingKopiPremium.sumberStokHasilBumiKode) {
        existingKopiPremium.sumberStokHasilBumiKode = 'HB-01';
      }
      const kpStok = stokMap.get(existingKopiPremium.kode);
      if (kpStok) {
        kpStok.tanpaStok = true;
        kpStok.sumberStokHasilBumiKode = existingKopiPremium.sumberStokHasilBumiKode;
        kpStok.stok = 0;
        kpStok.minimum = 0;
      }
    }

    // Pastikan 2 item jasa terpisah khusus kategori OKUSSA (satuan Kg, tanpa stok) selalu tersedia di Penjualan
    const okussaJasaItems: Array<{ code: string; name: string; matchFn: (n: string) => boolean }> = [
      {
        code: 'PRD-OKU-GILING',
        name: 'JASA GILING BUBUK',
        matchFn: (n) => n.includes('JASA GILING'),
      },
      {
        code: 'PRD-OKU-ROSTING',
        name: 'JASA ROSTING',
        matchFn: (n) => n.includes('JASA ROSTING') || n.includes('JASA ROASTING'),
      },
    ];
    for (const jasa of okussaJasaItems) {
      const existingJasa = this.db.produk.find((p) => {
        const pCode = String(p.kode || '').trim().toUpperCase();
        const pName = String(p.nama || '').trim().replace(/\s+/g, ' ').toUpperCase();
        const pKat = String(p.kategori || '').trim().toUpperCase();
        return pCode === jasa.code || (pKat.includes('OKUSSA') && jasa.matchFn(pName));
      });
      if (!existingJasa) {
        const newJasa: Produk = {
          kode: jasa.code,
          nama: jasa.name,
          kategori: ensureKat('OKUSSA'),
          satuan: 'Kg',
          hargaBeli: 0,
          hargaJual: 0,
          hargaKhususRekanan: 0,
          tanpaStok: true,
          status: 'AKTIF',
        };
        this.db.produk.push(newJasa);
        produkMap.set(jasa.code, newJasa);
        if (!stokMap.has(jasa.code)) {
          const newStokJasa: StokBarang = {
            kode: jasa.code,
            namaProduk: newJasa.nama,
            satuan: newJasa.satuan,
            kategori: newJasa.kategori,
            tanpaStok: true,
            stok: 0,
            minimum: 0,
            updateTerakhir: nowIso,
          };
          this.db.stokBarang.push(newStokJasa);
          stokMap.set(jasa.code, newStokJasa);
        }
      } else {
        existingJasa.tanpaStok = true;
        if (!String(existingJasa.satuan || '').trim()) {
          existingJasa.satuan = 'Kg';
        }
        const jasaStok = stokMap.get(existingJasa.kode);
        if (jasaStok) {
          jasaStok.tanpaStok = true;
          jasaStok.stok = 0;
          jasaStok.minimum = 0;
        }
      }
    }

    const purchasedHbCodes = new Set<string>();
    for (const phb of this.db.pembelianHasilBumi || []) {
      if (phb.komoditasKode) {
        purchasedHbCodes.add(String(phb.komoditasKode).trim().toUpperCase());
      }
    }
    for (const hb of this.db.stokHasilBumi || []) {
      const cleanHbKode = String(hb.kode || '').trim().toUpperCase();
      const legacyHbPrice = LEGACY_DUMMY_HASIL_BUMI_PRICES[cleanHbKode];
      if (
        legacyHbPrice !== undefined &&
        (hb.stok || 0) === 0 &&
        !purchasedHbCodes.has(cleanHbKode) &&
        hb.hargaBeliStandar === legacyHbPrice
      ) {
        hb.hargaBeliStandar = 0;
      }
    }

    // 1.B. Rekonsiliasi & Pemulihan Integritas Stok Hasil Bumi (Stok Awal Gudang + Pembelian - Penjualan)
    // Cegah stok lama hilang akibat restart dev server atau sinkronisasi cloud
    const knownInitialStocks: Record<
      string,
      {
        stokAwal: number;
        modalAwalTotal: number;
        rataRataModalAwal: number;
        keteranganStokAwal: string;
        tanggalInputStokAwal: string;
      }
    > = {
      'HB-01': {
        stokAwal: 6390.5,
        modalAwalTotal: 328925426,
        rataRataModalAwal: 51471,
        keteranganStokAwal: 'Rekap stok manual gudang sebelum aplikasi',
        tanggalInputStokAwal: '03/11/2026',
      },
      'HB-03': {
        stokAwal: 13282.8,
        modalAwalTotal: 231434432,
        rataRataModalAwal: 17423,
        keteranganStokAwal: 'Rekap stok manual gudang sebelum aplikasi',
        tanggalInputStokAwal: '03/11/2026',
      },
      'HB-09': {
        stokAwal: 1264.8,
        modalAwalTotal: 28685664,
        rataRataModalAwal: 22680,
        keteranganStokAwal: 'Rekap stok manual gudang sebelum aplikasi',
        tanggalInputStokAwal: '03/11/2026',
      },
    };

    // Cari juga jika ada catatan audit log terkait stok awal hasil bumi
    const auditAwalMap = new Map<string, { stokAwal: number; modalTotal: number; harga: number }>();
    for (const log of this.db.auditLogs || []) {
      const match = String(log.detail || '').match(/Stok Awal\s+([0-9.]+)\s*Kg\s*@\s*Rp\s*([0-9.]+)/i);
      const code = String(log.idTransaksi || '').trim().toUpperCase();
      if (match && code.startsWith('HB-')) {
        const kg = parseFloat(match[1]);
        const harga = parseFloat(match[2].replace(/\./g, ''));
        if (kg > 0 && !auditAwalMap.has(code)) {
          auditAwalMap.set(code, {
            stokAwal: kg,
            harga,
            modalTotal: Number(log.nominal) || Math.round(kg * harga),
          });
        }
      }
    }

    // Rekonsiliasi setiap komoditas hasil bumi
    for (const hb of this.db.stokHasilBumi || []) {
      const kUp = String(hb.kode || '').trim().toUpperCase();

      // 1. Inisialisasi Stok Awal HANYA jika belum terdefinisi / null / 0
      if (hb.stokAwal === undefined || hb.stokAwal === null) {
        if (knownInitialStocks[kUp]) {
          const init = knownInitialStocks[kUp];
          hb.stokAwal = init.stokAwal;
          hb.modalAwalTotal = init.modalAwalTotal;
          hb.rataRataModalAwal = init.rataRataModalAwal;
          hb.keteranganStokAwal = hb.keteranganStokAwal || init.keteranganStokAwal;
          hb.tanggalInputStokAwal = hb.tanggalInputStokAwal || init.tanggalInputStokAwal;
        } else if (auditAwalMap.has(kUp)) {
          const rec = auditAwalMap.get(kUp)!;
          hb.stokAwal = rec.stokAwal;
          hb.modalAwalTotal = rec.modalTotal;
          hb.rataRataModalAwal = rec.harga;
          hb.keteranganStokAwal = hb.keteranganStokAwal || 'Rekap stok manual gudang sebelum aplikasi';
          hb.tanggalInputStokAwal = hb.tanggalInputStokAwal || '03/11/2026';
        } else {
          // Cari dari catatan penjualan hasil bumi pertama yang memiliki stokGudangSebelum
          const saleWithStokSebelum = (this.db.penjualanHasilBumi || [])
            .filter((j) => (j.komoditasKode === hb.kode || j.komoditasNama === hb.nama) && Number(j.stokGudangSebelum) > 0)
            .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())[0];
          if (saleWithStokSebelum && Number(saleWithStokSebelum.stokGudangSebelum) > 0) {
            const beliSebelum = (this.db.pembelianHasilBumi || [])
              .filter(
                (p) =>
                  (p.komoditasKode === hb.kode || p.komoditasNama === hb.nama) &&
                  new Date(p.createdAt || 0).getTime() < new Date(saleWithStokSebelum.createdAt || 0).getTime()
              )
              .reduce((s, p) => s + (Number(p.beratBersih) || 0), 0);
            const impliedAwal = Math.max(
              0,
              Math.round((Number(saleWithStokSebelum.stokGudangSebelum) - beliSebelum) * 100) / 100
            );
            if (impliedAwal > 0) {
              hb.stokAwal = impliedAwal;
              hb.keteranganStokAwal = 'Rekap stok manual gudang sebelum aplikasi';
              hb.tanggalInputStokAwal = '03/11/2026';
              if (saleWithStokSebelum.modalRataRataPerKg) {
                hb.rataRataModalAwal = Math.round(Number(saleWithStokSebelum.modalRataRataPerKg));
                hb.modalAwalTotal = Math.round(impliedAwal * hb.rataRataModalAwal);
              }
            }
          }
        }
      }

      // Pastikan integritas matematis stok awal & modal awal
      const sAwal = Number(hb.stokAwal) || 0;
      if (sAwal > 0) {
        let rAwal = Number(hb.rataRataModalAwal) || 0;
        let mAwal = Number(hb.modalAwalTotal) || 0;

        // Auto-heal jika rAwal atau mAwal sempat rusak/anjlok drastis akibat bug sebelumnya
        if (knownInitialStocks[kUp] && (rAwal < 5000 || mAwal < sAwal * 5000)) {
          rAwal = knownInitialStocks[kUp].rataRataModalAwal;
          mAwal = Math.round(sAwal * rAwal);
        } else if (rAwal > 0 && (mAwal <= 0 || Math.abs(mAwal - Math.round(sAwal * rAwal)) > sAwal * 100)) {
          mAwal = Math.round(sAwal * rAwal);
        } else if (mAwal > 0 && rAwal <= 0) {
          rAwal = Math.round(mAwal / sAwal);
        }

        hb.rataRataModalAwal = rAwal;
        hb.modalAwalTotal = mAwal;
      }

      // 2. Hitung persis stok ready gudang saat ini & modal rata-rata berjalan (Rolling Moving Average Siklus Muat)
      const movingAvg = calculateHbMovingAverage(
        hb,
        this.db.pembelianHasilBumi,
        this.db.penjualanHasilBumi
      );

      hb.stok = movingAvg.stokReadyKg;
      if (movingAvg.rataRataModalTerkini > 0) {
        hb.hargaBeliStandar = movingAvg.rataRataModalTerkini;
        // PENTING: JANGAN PERNAH menimpa hb.rataRataModalAwal atau hb.modalAwalTotal di sini!
        // rataRataModalAwal dan modalAwalTotal adalah modal masa lalu dari stok awal, bukan sisa stok terkini.
      }
    }

    // Sync canonical product name & unit into transaction line items for consistent reporting
    for (const pj of this.db.penjualan) {
      if (pj.isNotaSilang) continue;
      for (const it of pj.items || []) {
        if (it.kodeProduk === 'NOTA-SILANG') continue;
        const prod = produkMap.get(it.kodeProduk);
        if (prod) {
          it.namaProduk = prod.nama;
          it.satuan = prod.satuan;
        }
      }
    }
    for (const pb of this.db.pembelianBarang) {
      for (const it of pb.items || []) {
        if (it.kodeProduk !== 'REKAP-NOTA') {
          const prod = produkMap.get(it.kodeProduk);
          if (prod) {
            it.namaProduk = prod.nama;
            it.satuan = prod.satuan;
          }
        }
      }
    }

    // 2. Karyawan <-> Mitra (1 Akun Terpadu: Karyawan juga bisa jadi Mitra) <-> UpahHarian & Penggajian
    const normIdentity = (val?: string) =>
      String(val || '')
        .replace(/\s*\((karyawan|mitra)\)\s*/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

    for (const kry of this.db.karyawan) {
      kry.gajiPokok = 0;
      kry.tunjanganTetap = 0;
      if (!Array.isArray(kry.riwayatDivisi)) {
        kry.riwayatDivisi = [];
      }
      // Biarkan klasifikasi divisi bayangan Anak Perusahaan (mis. DP Parabot) tetap utuh pada profil karyawan.
      const expectedMitraId = kry.idMitraTerkait || `MTR-${kry.id}`;
      const cleanNama = String(kry.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim();
      kry.nama = cleanNama;
      const targetNorm = normIdentity(cleanNama);

      // Cari seluruh kandidat Mitra yang merujuk ke orang yang sama (baik yang dibuat sbg KARYAWAN maupun MITRA_TANI/CUSTOMER/ALL)
      const matchingMitras = this.db.mitra.filter((m) => {
        if (m.isAnakPerusahaan || m.role === 'ANAK_PERUSAHAAN') return false;
        if (m.id === expectedMitraId) return true;
        if (m.idKaryawanTerkait && m.idKaryawanTerkait === kry.id) return true;
        if (kry.nik && m.kode === kry.nik) return true;
        if (targetNorm && normIdentity(m.nama) === targetNorm) return true;
        return false;
      });

      let mtr = matchingMitras[0];

      // Jika pernah terbuat lebih dari 1 akun Mitra untuk karyawan yang sama (misal 1 sbg Petani & 1 sbg Karyawan), satukan otomatis!
      if (matchingMitras.length > 1) {
        // Prioritaskan Mitra yang sudah punya transaksi panen/bon atau yang ditunjuk idMitraTerkait
        const hasTx = (mid: string) =>
          (this.db.pembelianHasilBumi || []).some((x) => x.idMitra === mid) ||
          (this.db.penjualan || []).some((x) => x.idMitra === mid) ||
          (this.db.kasbonUang || []).some((x) => x.idMitra === mid) ||
          (this.db.bayarBon || []).some((x) => x.idMitra === mid) ||
          (this.db.pencairanTitipan || []).some((x) => x.idMitra === mid);

        matchingMitras.sort((a, b) => {
          const scoreA = (hasTx(a.id) ? 10 : 0) + (a.id === expectedMitraId ? 5 : 0);
          const scoreB = (hasTx(b.id) ? 10 : 0) + (b.id === expectedMitraId ? 5 : 0);
          return scoreB - scoreA;
        });

        mtr = matchingMitras[0];
        const duplicateIds = new Set(matchingMitras.slice(1).map((d) => d.id));

        if (duplicateIds.size > 0) {
          const relinkList = (arr?: Array<{ idMitra?: string; namaMitra?: string }>) => {
            for (const tx of arr || []) {
              if (tx.idMitra && duplicateIds.has(tx.idMitra)) {
                tx.idMitra = mtr!.id;
                tx.namaMitra = cleanNama;
              }
            }
          };
          relinkList(this.db.penjualan);
          relinkList(this.db.penjualanHasilBumi);
          relinkList(this.db.pembelianHasilBumi);
          relinkList(this.db.pembelianBarang);
          relinkList(this.db.kasbonUang);
          relinkList(this.db.bayarBon);
          relinkList(this.db.pencairanTitipan);
          for (const trf of this.db.transferRekening || []) {
            if (trf.idMitraTerkait && duplicateIds.has(trf.idMitraTerkait)) {
              trf.idMitraTerkait = mtr.id;
              trf.namaMitraTerkait = cleanNama;
            }
          }
          this.db.mitra = this.db.mitra.filter((m) => !duplicateIds.has(m.id));
        }
      }

      if (!mtr) {
        mtr = {
          id: expectedMitraId,
          kode: kry.nik || kry.id,
          nama: cleanNama,
          role: 'KARYAWAN',
          telepon: kry.telepon || '-',
          alamat: kry.alamat || '-',
          status: kry.status || 'AKTIF',
          fotoUrl: kry.fotoUrl,
          isKaryawan: true,
          idKaryawanTerkait: kry.id,
          catatan: `Karyawan & Mitra: ${kry.jabatan || 'Staff'} (Divisi ${kry.divisi || kry.departemen || 'Gudang Wijaya Agro'})`,
        };
        this.db.mitra.push(mtr);
      } else {
        kry.idMitraTerkait = mtr.id;
        mtr.nama = cleanNama;
        mtr.role = 'KARYAWAN';
        mtr.isKaryawan = true;
        mtr.idKaryawanTerkait = kry.id;
        mtr.status = kry.status || mtr.status || 'AKTIF';
        if (kry.fotoUrl !== undefined) {
          mtr.fotoUrl = kry.fotoUrl || undefined;
        } else if (mtr.fotoUrl && !kry.fotoUrl) {
          kry.fotoUrl = mtr.fotoUrl;
        }
        if (kry.telepon && kry.telepon !== '-' && kry.telepon !== 'KARYAWAN') mtr.telepon = kry.telepon;
        if (kry.alamat && kry.alamat !== '-') mtr.alamat = kry.alamat;
      }

      for (const u of this.db.upahHarian) {
        if (u.idKaryawan === kry.id) {
          u.namaKaryawan = cleanNama;
          u.nikKaryawan = kry.nik;
        }
      }
      for (const g of this.db.penggajian) {
        if (g.idKaryawan === kry.id) {
          g.namaKaryawan = cleanNama;
          g.nikKaryawan = kry.nik;
        }
      }
    }

    // 2b. Auto-heal duplikasi ID Mitra (jika pernah terjadi bentrok ID 4-digit dari generator lama)
    //     Pisahkan ID mitra yang bentrok secara deterministik & arahkan ulang transaksinya ke pemilik asli
    const mitraIdGroups = new Map<string, Mitra[]>();
    for (const m of this.db.mitra) {
      if (!m?.id) continue;
      const grp = mitraIdGroups.get(m.id) || [];
      grp.push(m);
      mitraIdGroups.set(m.id, grp);
    }

    const usedMitraIds = new Set<string>(this.db.mitra.map((m) => m.id).filter(Boolean));
    for (const [dupId, group] of mitraIdGroups.entries()) {
      if (group.length <= 1) continue;

      const primary = group[0];
      for (let gi = 1; gi < group.length; gi++) {
        const collider = group[gi];
        const digitsFromKode = String(collider.kode || '')
          .replace(/[^0-9]/g, '');
        const cleanKodeAlpha = String(collider.kode || '')
          .replace(/[^A-Z0-9]/gi, '')
          .toUpperCase();
        let baseCandidate = digitsFromKode
          ? `MTR-${digitsFromKode.padStart(4, '0')}`
          : `MTR-${cleanKodeAlpha || `${gi}`}`;
        let candidate = baseCandidate;
        let suffix = 2;
        while (usedMitraIds.has(candidate)) {
          candidate = `${baseCandidate}-${suffix}`;
          suffix += 1;
        }
        collider.id = candidate;
        usedMitraIds.add(candidate);

        if (collider.idKaryawanTerkait) {
          const linkedK = (this.db.karyawan || []).find((k) => k.id === collider.idKaryawanTerkait);
          if (linkedK) linkedK.idMitraTerkait = candidate;
        }
        console.log(
          `[DB] Auto-heal duplikasi ID Mitra ${dupId}: ${collider.nama} (${collider.kode}) dipindah ke ID unik ${candidate} (pemilik utama ${dupId}: ${primary.nama} / ${primary.kode})`
        );
      }

      // Resolusi kepemilikan transaksi yang sebelumnya memakai dupId
      const membersByLongestName = [...group].sort(
        (a, b) => (b.nama || '').length - (a.nama || '').length
      );
      const notaOwnerMap = new Map<string, Mitra>();

      const resolveOwnerForTx = (tx: {
        idMitra?: string;
        namaMitra?: string;
        keterangan?: string;
        isNotaNgunci?: boolean;
        tanggalNgunci?: string;
        isNotaLalu?: boolean;
      }): Mitra => {
        const ketLower = String(tx.keterangan || '').toLowerCase();
        if (ketLower) {
          const ketMatches = membersByLongestName.filter((m) => {
            const nm = String(m.nama || '').trim().toLowerCase();
            return nm.length >= 3 && ketLower.includes(nm);
          });
          if (ketMatches.length === 1) return ketMatches[0];
        }

        if (tx.isNotaNgunci) {
          const ngunciMembers = group.filter((m) => Boolean(m.isNotaNgunci));
          if (ngunciMembers.length === 1) return ngunciMembers[0];
          if (ngunciMembers.length > 1 && tx.tanggalNgunci) {
            const byDate = ngunciMembers.filter((m) => m.tanggalNgunci === tx.tanggalNgunci);
            if (byDate.length === 1) return byDate[0];
          }
        }

        if (tx.isNotaLalu && !tx.isNotaNgunci) {
          const autoCreatedMembers = group.filter((m) =>
            String(m.catatan || '').toLowerCase().includes('didaftarkan otomatis dari pencatatan nota lalu')
          );
          if (autoCreatedMembers.length === 1) return autoCreatedMembers[0];
        }

        const txNormName = normIdentity(tx.namaMitra);
        if (txNormName) {
          const byName = group.filter((m) => normIdentity(m.nama) === txNormName);
          if (byName.length === 1) return byName[0];
        }

        return primary;
      };

      const applyResolution = (
        arr?: Array<{
          id?: string;
          idTransaksi?: string;
          noPenjualan?: string;
          noPembelian?: string;
          idMitra?: string;
          namaMitra?: string;
          keterangan?: string;
          isNotaNgunci?: boolean;
          tanggalNgunci?: string;
          isNotaLalu?: boolean;
        }>
      ) => {
        for (const tx of arr || []) {
          if (tx.idMitra !== dupId) continue;
          const owner = resolveOwnerForTx(tx);
          tx.idMitra = owner.id;
          tx.namaMitra = owner.nama;
          const refKey = tx.idTransaksi || tx.noPenjualan || tx.noPembelian || tx.id;
          if (refKey) notaOwnerMap.set(refKey, owner);
        }
      };

      applyResolution(this.db.penjualan);
      applyResolution(this.db.penjualanHasilBumi);
      applyResolution(this.db.pembelianHasilBumi);
      applyResolution(this.db.pembelianBarang);
      applyResolution(this.db.kasbonUang);
      applyResolution(this.db.pencairanTitipan);

      // BayarBon: ikuti pemilik nota target / alokasi terlebih dahulu agar 100% konsisten
      for (const b of this.db.bayarBon || []) {
        if (b.idMitra !== dupId) continue;
        let owner: Mitra | undefined;
        if (b.idNotaTarget && notaOwnerMap.has(b.idNotaTarget)) {
          owner = notaOwnerMap.get(b.idNotaTarget);
        }
        if (!owner && Array.isArray(b.alokasi)) {
          for (const al of b.alokasi) {
            if (al?.refId && notaOwnerMap.has(al.refId)) {
              owner = notaOwnerMap.get(al.refId);
              break;
            }
          }
        }
        if (!owner) {
          owner = resolveOwnerForTx(b);
        }
        b.idMitra = owner.id;
        b.namaMitra = owner.nama;
      }

      for (const trf of this.db.transferRekening || []) {
        if (trf.idMitraTerkait !== dupId) continue;
        const owner = resolveOwnerForTx({
          idMitra: trf.idMitraTerkait,
          namaMitra: trf.namaMitraTerkait,
          keterangan: trf.keterangan,
        });
        trf.idMitraTerkait = owner.id;
        trf.namaMitraTerkait = owner.nama;
      }
    }

    // 3. Mitra <-> All 6 Transaction Tables (recover orphan IDs & unify namaMitra)
    const mitraMap = new Map(this.db.mitra.map((m) => [m.id, m]));

    const syncTxMitra = (
      tx: { idMitra?: string; namaMitra?: string },
      defaultRole: Mitra['role']
    ) => {
      if (!tx.idMitra || tx.idMitra === 'UMUM') return;
      const existing = mitraMap.get(tx.idMitra);
      if (existing) {
        tx.namaMitra = existing.nama;
      } else {
        const cleanRecoveredName = (tx.namaMitra || tx.idMitra).replace(/\s*\(Karyawan\)$/i, '').trim();
        const recoveredMitra: Mitra = {
          id: tx.idMitra,
          kode: tx.idMitra.slice(0, 10).toUpperCase(),
          nama: cleanRecoveredName,
          role: defaultRole,
          telepon: '-',
          alamat: '-',
          status: 'AKTIF',
          catatan: 'Dipulihkan otomatis dari histori transaksi terpadu',
        };
        this.db.mitra.push(recoveredMitra);
        mitraMap.set(recoveredMitra.id, recoveredMitra);
        tx.namaMitra = recoveredMitra.nama;
      }
    };

    // 3b. Auto-link Penjualan Hasil Bumi bertipe 'UMUM' ke Mitra terdaftar jika nama cocok (misal "CV GUMAY SAKTI SPICES" -> MTR-1706 "CV. GUMAY SAKTI SPICES")
    const normalizeMitraNameKey = (raw?: string): string =>
      String(raw || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim();
    const uniqueMitraByNormName = new Map<string, Mitra | null>();
    for (const m of this.db.mitra) {
      const key = normalizeMitraNameKey(m.nama);
      if (!key) continue;
      if (!uniqueMitraByNormName.has(key)) {
        uniqueMitraByNormName.set(key, m);
      } else {
        uniqueMitraByNormName.set(key, null);
      }
    }
    const jhbMitraLinkedMap = new Map<string, Mitra>();
    for (const jhb of this.db.penjualanHasilBumi || []) {
      if (!jhb.idMitra || jhb.idMitra === 'UMUM') {
        const key = normalizeMitraNameKey(jhb.namaMitra);
        const matched = key ? uniqueMitraByNormName.get(key) : null;
        if (matched) {
          jhb.idMitra = matched.id;
          jhb.namaMitra = matched.nama;
          jhbMitraLinkedMap.set(jhb.noPenjualan, matched);
        }
      } else {
        const m = mitraMap.get(jhb.idMitra);
        if (m) jhbMitraLinkedMap.set(jhb.noPenjualan, m);
      }
    }
    for (const um of this.db.uangMasuk || []) {
      if ((!um.idMitra || um.idMitra === 'UMUM') && um.noPenjualanHasilBumi) {
        const matched = jhbMitraLinkedMap.get(um.noPenjualanHasilBumi);
        if (matched) {
          um.idMitra = matched.id;
          um.namaPengirim = matched.nama;
        }
      }
    }

    for (const p of this.db.penjualan) syncTxMitra(p, 'CUSTOMER');
    for (const jhb of this.db.penjualanHasilBumi || []) syncTxMitra(jhb, 'CUSTOMER');
    for (const pb of this.db.pembelianHasilBumi) syncTxMitra(pb, 'SUPPLIER_CUSTOMER');
    for (const pbb of this.db.pembelianBarang) syncTxMitra(pbb, 'SUPPLIER');
    for (const k of this.db.kasbonUang) syncTxMitra(k, 'SUPPLIER_CUSTOMER');
    for (const b of this.db.bayarBon) syncTxMitra(b, 'SUPPLIER_CUSTOMER');
    for (const pt of this.db.pencairanTitipan) syncTxMitra(pt, 'SUPPLIER_CUSTOMER');

    // Standarisasi 5 Role Mitra: SUPPLIER, CUSTOMER, SUPPLIER_CUSTOMER, ANAK_PERUSAHAAN, KARYAWAN
    for (const m of this.db.mitra) {
      m.role = normalizeRoleMitra(m.role, {
        isAnakPerusahaan: m.isAnakPerusahaan,
        isKaryawan: m.isKaryawan,
      });
    }

    // Normalisasi format tanggal (DD/MM/YYYY) pada penggajian & upahHarian agar sinkron dengan Arus Kas Harian
    const toDmyIfIso = (val?: string): string | undefined => {
      if (!val) return val;
      const clean = String(val).trim();
      const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if (isoMatch) {
        return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
      }
      const dmyMatch = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmyMatch) {
        return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
      }
      return clean;
    };

    for (const g of this.db.penggajian || []) {
      if (g.tanggal) g.tanggal = toDmyIfIso(g.tanggal) || g.tanggal;
    }
    for (const u of this.db.upahHarian || []) {
      if (u.tanggalKerja) u.tanggalKerja = toDmyIfIso(u.tanggalKerja) || u.tanggalKerja;
      if (u.tanggalDibayar) u.tanggalDibayar = toDmyIfIso(u.tanggalDibayar) || u.tanggalDibayar;
    }

    // Auto-heal & pelihara rekonsiliasi Surat Jalan agar tidak pernah hilang / mental
    if (!Array.isArray(this.db.suratJalan)) {
      this.db.suratJalan = [];
    }
    const existingSjInvoices = new Set(this.db.suratJalan.map((s) => s.noInvoice).filter(Boolean));

    // Pulihkan WAP20261106-351 jika belum ada di tabel suratJalan
    if (!existingSjInvoices.has('WAP20261106-351')) {
      const umsBuyer = (this.db.uangMasuk || []).find(
        (u) => u.keterangan?.includes('WAP20261106-351') && u.kategori === 'PENJUALAN_SURAT_JALAN'
      );
      const umsKomisi = (this.db.uangMasuk || []).find(
        (u) => u.keterangan?.includes('WAP20261106-351') && u.kategori === 'KOMISI_SURAT_JALAN'
      );
      const bybBon = (this.db.bayarBon || []).find((b) => b.keterangan?.includes('WAP20261106-351'));
      if (umsBuyer) {
        this.db.suratJalan.push({
          id: 'SJ2611069895',
          noInvoice: 'WAP20261106-351',
          tanggal: umsBuyer.tanggal || '04/11/2026',
          jam: umsBuyer.jam || '21:54:55',
          idMitra: 'MTR-2790',
          namaMitra: 'RONI ANGGARA',
          komoditasNama: 'KOPI',
          kategoriKode: 'SKA',
          platTruk: 'BE 8206 AMN',
          tonaseAwalKg: 1423,
          tonaseAkhirKg: 1416,
          susutKg: 7,
          basisMitra: 61500,
          basisBuyer: 62000,
          rendemen: 90.05,
          hargaPerKgMitra: 55380.75,
          hargaPerKgBuyer: 55831,
          totalPenjualanMitra: 78419142,
          totalPenjualanBuyer: 79056696,
          marginHargaPt: 637554,
          pajakNominal: 196048,
          komisiNominal: 400000,
          kasbonNominal: 950500,
          potongPiutang: true,
          tambahanLabel: '',
          tambahanNominal: 0,
          potonganLainLabel: '',
          potonganLainNominal: 0,
          totalKeuntunganPt: 1037554,
          totalPotongan: 1546548,
          jumlahPembayaranMitra: 76872594,
          rekeningPtKode: 'BNI01',
          statusPembayaranMitra: 'PENDING',
          idUangMasukBuyer: umsBuyer.idTransaksi,
          idUangMasukKomisi: umsKomisi?.idTransaksi,
          idBayarBonMitra: bybBon?.idTransaksi,
          createdAt: umsBuyer.createdAt || '2026-11-06T14:54:55.193Z',
        });
        existingSjInvoices.add('WAP20261106-351');
      }
    }

    // Auto-sinkronkan Penjualan Hasil Bumi Kopi 04/11/2026 (BE 8206 AMN / SKA) ke Surat Jalan & Rekap CTR #27
    const isNov4 = (rawDate?: string): boolean => {
      const norm = toDmyIfIso(rawDate);
      return norm === '04/11/2026' || norm === '06/11/2026';
    };
    const isPlate8206OrSka = (text?: string): boolean => {
      const clean = String(text || '').replace(/\s+/g, '').toUpperCase();
      return clean.includes('8206') || clean.includes('SKA');
    };

    const nov4KopiSales = (this.db.penjualanHasilBumi || []).filter((jhb) => {
      if (!isNov4(jhb.tanggal)) return false;
      const isKopi = /kopi/i.test(jhb.komoditasNama || '');
      if (!isKopi) return false;
      return (
        isPlate8206OrSka(jhb.noSuratJalan) ||
        isPlate8206OrSka(jhb.namaMitra) ||
        isPlate8206OrSka(jhb.keterangan) ||
        toDmyIfIso(jhb.tanggal) === '04/11/2026'
      );
    });

    for (const jhb of nov4KopiSales) {
      const alreadyInSj = this.db.suratJalan.some(
        (s) => s.noPenjualanHasilBumi && s.noPenjualanHasilBumi === jhb.noPenjualan
      );
      if (!alreadyInSj) {
        const qtyAkhir = Number(jhb.tonaseAkhir || jhb.beratBersih) || 0;
        const qtyAwal = Number(jhb.beratBersih) || qtyAkhir;
        const hargaPerKg =
          Number(jhb.hargaJualPerKg) ||
          (qtyAkhir > 0 && Number(jhb.totalNominal) > 0
            ? Math.round((Number(jhb.totalNominal) / qtyAkhir) * 100) / 100
            : 0);
        const totalPenjualan =
          Math.round(qtyAkhir * hargaPerKg) || Math.round(Number(jhb.totalNominal) || 0);
        const susutKg =
          qtyAwal > 0 && qtyAkhir > 0 ? Math.round((qtyAwal - qtyAkhir) * 10) / 10 : 0;
        const platTruk = isPlate8206OrSka(jhb.noSuratJalan)
          ? String(jhb.noSuratJalan || 'BE 8206 AMN')
              .replace(/BR\s*8206/i, 'BE 8206')
              .toUpperCase()
          : 'BE 8206 AMN';
        const buyerLabel = /ska/i.test(
          `${jhb.namaMitra || ''} ${jhb.noSuratJalan || ''} ${jhb.keterangan || ''}`
        )
          ? 'SKA'
          : (jhb.namaMitra || 'SKA').toUpperCase();

        if (qtyAkhir > 0) {
          this.db.suratJalan.push({
            id: `SJ-HB-${jhb.noPenjualan}`,
            noInvoice: `SJ-${jhb.noPenjualan}`,
            tanggal: toDmyIfIso(jhb.tanggal) || '04/11/2026',
            jam: jhb.jam || '12:00:00',
            idMitra: 'STOK_HB_PT',
            namaMitra: 'STOK BARANG HB (PT WAP)',
            komoditasNama: (jhb.komoditasNama || 'KOPI').toUpperCase(),
            kategoriKode: buyerLabel,
            platTruk,
            tonaseAwalKg: qtyAwal,
            tonaseAkhirKg: qtyAkhir,
            susutKg,
            basisMitra: hargaPerKg,
            basisBuyer: hargaPerKg,
            rendemen: 100,
            hargaPerKgMitra: hargaPerKg,
            hargaPerKgBuyer: hargaPerKg,
            totalPenjualanMitra: totalPenjualan,
            totalPenjualanBuyer: totalPenjualan,
            catatan: `Ref. Penjualan Stok HB ${jhb.noPenjualan} (${jhb.noSuratJalan || platTruk})`,
            marginHargaPt: 0,
            pajakNominal: 0,
            komisiNominal: 0,
            kasbonNominal: 0,
            potongPiutang: false,
            tambahanLabel: '',
            tambahanNominal: 0,
            potonganLainLabel: '',
            potonganLainNominal: 0,
            totalKeuntunganPt: 0,
            totalPotongan: 0,
            jumlahPembayaranMitra: totalPenjualan,
            rekeningPtKode: 'SINKRON',
            statusPembayaranMitra: 'LUNAS',
            sumberBarang: 'STOK_HB_PT',
            noPenjualanHasilBumi: jhb.noPenjualan,
            catatArusKas: false,
            tanggalBayarMitra: toDmyIfIso(jhb.tanggal) || '04/11/2026',
            createdAt: jhb.createdAt || '2026-11-04T12:00:00.000Z',
          });
        }
      }
    }

    // Reconcile Rekap CTR WAP (#21-#26 + #27 Roni Anggara & Penjualan Stok HB Kopi 04/11/2026)
    if (!Array.isArray(this.db.rekapCtr) || this.db.rekapCtr.length === 0) {
      this.db.rekapCtr = getDefaultRekapCtrContracts();
    }
    this.syncRekapCtrDefaultsAndNov4();
  }

  public syncAutoInvoicesFromRekapCtr(): void {
    if (!Array.isArray(this.db.rekapCtr) || !Array.isArray(this.db.suratJalan)) return;
    const gwaMitraId = (this.db.mitra || []).find((m) =>
      /gudang\s*wijaya\s*agro/i.test(String(m.nama || '').trim())
    )?.id;

    // Kumpulkan semua baris PENJUALAN_HB per base ref (mendukung 1 maupun multi-partai)
    const groups = new Map<
      string,
      { ctr: RekapCtrContract; rows: RekapCtrPartaiRow[] }
    >();
    for (const ctr of this.db.rekapCtr) {
      for (const r of ctr.rows || []) {
        if (r.sourceType !== 'PENJUALAN_HB' || !r.sourceRefId) continue;
        const rawRef = String(r.sourceRefId).trim();
        const baseRef = rawRef.replace(/-\d+$/, '');
        const existing = groups.get(baseRef);
        if (existing) {
          existing.rows.push(r);
        } else {
          groups.set(baseRef, { ctr, rows: [r] });
        }
      }
    }

    for (const [refNo, { ctr, rows }] of groups.entries()) {
      const buyerKode = String(ctr.gudang || '').trim().toUpperCase();
      const autoInvId = `SJ-HB-${refNo}`;
      const inv = this.db.suratJalan.find((s) => s.id === autoInvId);
      const jhb = Array.isArray(this.db.penjualanHasilBumi)
        ? this.db.penjualanHasilBumi.find((p) => p.noPenjualan === refNo)
        : undefined;

      const detailItems = rows.map((r, idx) => {
        const basisVal = Math.max(0, Number(r.basisWap) || Number(r.basisSuplayer) || 0);
        const rendemenVal = Number(r.rendemen) > 0 ? Number(r.rendemen) : 100;
        const qtyAkhir = Math.max(0, Number(r.qtyAkhir) || 0);
        const qtyAwal = Number(r.qtyAwal) > 0 ? Number(r.qtyAwal) : qtyAkhir;
        const susutKg = qtyAwal > qtyAkhir ? Math.round((qtyAwal - qtyAkhir) * 100) / 100 : 0;
        const autoHarga =
          basisVal > 0 ? Math.round(basisVal * (rendemenVal / 100) * 100) / 100 : 0;
        const existingDetail = inv?.detailItems?.[idx];
        const manualBuyer =
          r.hargaBuyerManual !== undefined &&
          r.hargaBuyerManual !== null &&
          Number(r.hargaBuyerManual) > 0
            ? Number(r.hargaBuyerManual)
            : existingDetail?.hargaPerKgBuyer &&
                autoHarga > 0 &&
                Math.abs(Number(existingDetail.hargaPerKgBuyer) - autoHarga) > 0.01
              ? Number(existingDetail.hargaPerKgBuyer)
              : 0;
        const manualMitra =
          r.hargaSuplayerManual !== undefined &&
          r.hargaSuplayerManual !== null &&
          Number(r.hargaSuplayerManual) > 0
            ? Number(r.hargaSuplayerManual)
            : existingDetail?.hargaPerKgMitra &&
                autoHarga > 0 &&
                Math.abs(Number(existingDetail.hargaPerKgMitra) - autoHarga) > 0.01
              ? Number(existingDetail.hargaPerKgMitra)
              : 0;

        if (manualBuyer > 0 && !r.hargaBuyerManual) r.hargaBuyerManual = manualBuyer;
        if (manualMitra > 0 && !r.hargaSuplayerManual) r.hargaSuplayerManual = manualMitra;

        const hargaPerKgBuyer = manualBuyer > 0 ? manualBuyer : autoHarga;
        const hargaPerKgMitra = manualMitra > 0 ? manualMitra : autoHarga;
        const subtotalBuyer = Math.round(qtyAkhir * hargaPerKgBuyer);
        const subtotalMitra = Math.round(qtyAkhir * hargaPerKgMitra);
        const plat = String(r.truck || inv?.platTruk || '').trim().toUpperCase();

        if (basisVal > 0 && r.keterangan === 'MENUNGGU PUTUS HARGA') {
          r.keterangan = inv?.statusUangBuyer === 'DITERIMA' ? '' : 'MENUNGGU UANG MASUK BUYER';
        }

        return {
          id: existingDetail?.id || `partai-${refNo}-${idx + 1}`,
          deskripsi: (
            existingDetail?.deskripsi ||
            jhb?.komoditasNama ||
            inv?.komoditasNama ||
            'KOPI'
          ).toUpperCase(),
          platTruk: plat,
          tonaseAwalKg: qtyAwal,
          tonaseAkhirKg: qtyAkhir,
          susutKg,
          basisMitra: basisVal,
          basisBuyer: basisVal,
          rendemen: rendemenVal,
          hargaPerKgMitra,
          hargaPerKgBuyer,
          subtotalMitra,
          subtotalBuyer,
          keterangan:
            existingDetail?.keterangan && basisVal > 0
              ? existingDetail.keterangan
              : basisVal > 0
              ? `Nota ${refNo}`
              : 'Menunggu Basis / Putus Harga',
        };
      });

      const primary = detailItems[0];
      const totalQtyAwal = Math.round(detailItems.reduce((s, d) => s + d.tonaseAwalKg, 0) * 100) / 100;
      const totalQtyAkhir = Math.round(detailItems.reduce((s, d) => s + d.tonaseAkhirKg, 0) * 100) / 100;
      const totalSusut = totalQtyAwal > totalQtyAkhir ? Math.round((totalQtyAwal - totalQtyAkhir) * 100) / 100 : 0;
      const totalBuyer = detailItems.reduce((s, d) => s + d.subtotalBuyer, 0);
      const totalMitra = detailItems.reduce((s, d) => s + d.subtotalMitra, 0);
      const avgHargaPerKgBuyer =
        detailItems.length === 1
          ? primary.hargaPerKgBuyer
          : totalQtyAkhir > 0
          ? Math.round((totalBuyer / totalQtyAkhir) * 100) / 100
          : 0;
      const avgHargaPerKgMitra =
        detailItems.length === 1
          ? primary.hargaPerKgMitra
          : totalQtyAkhir > 0
          ? Math.round((totalMitra / totalQtyAkhir) * 100) / 100
          : 0;
      const uniquePlats = Array.from(new Set(detailItems.map((d) => d.platTruk).filter(Boolean))).join(', ');

      // Simpan basis/rendemen CTR ke record penjualan tanpa menyentuh HPP rata-rata pembelian
      if (jhb && primary.basisBuyer > 0) {
        jhb.basisCtr = Math.round(primary.basisBuyer * 100) / 100;
        jhb.rendemenCtr = Math.round(primary.rendemen * 100) / 100;
      }

      if (!inv) continue;
      inv.namaMitra = NAMA_SUPLAYER_STOK_SENDIRI;
      if (gwaMitraId) inv.idMitra = gwaMitraId;
      if (buyerKode) inv.kategoriKode = buyerKode;
      inv.rekapCtrId = ctr.id;
      inv.rekapCtrNoUrut = ctr.noUrut;
      inv.rekapCtrNoKontrak = ctr.noKontrak || inv.rekapCtrNoKontrak;
      if (uniquePlats) inv.platTruk = uniquePlats;
      inv.tonaseAwalKg = totalQtyAwal;
      inv.tonaseAkhirKg = totalQtyAkhir;
      inv.susutKg = totalSusut;
      inv.basisMitra = primary.basisMitra;
      inv.basisBuyer = primary.basisBuyer;
      inv.rendemen = primary.rendemen;
      inv.hargaPerKgMitra = avgHargaPerKgMitra;
      inv.hargaPerKgBuyer = avgHargaPerKgBuyer;
      inv.totalPenjualanMitra = totalMitra;
      inv.totalPenjualanBuyer = totalBuyer;
      inv.detailItems = detailItems;
    }
  }

  public syncRekapCtrDefaultsAndNov4(): number {
    if (!Array.isArray(this.db.rekapCtr)) {
      this.db.rekapCtr = getDefaultRekapCtrContracts();
    }
    const dismissedSet = new Set<string>(
      (this.db.dismissedRekapCtrRefs || []).map((x) => String(x || '').trim()).filter(Boolean)
    );
    const isRefDismissed = (val?: string): boolean => {
      const clean = String(val || '').trim();
      if (!clean) return false;
      if (dismissedSet.has(clean)) return true;
      for (const d of dismissedSet) {
        if (clean.startsWith(`${d}-`) || d.startsWith(`${clean}-`)) return true;
      }
      return false;
    };

    const defaults = getDefaultRekapCtrContracts();
    const existingByNo = new Map<number, RekapCtrContract>();
    for (const c of this.db.rekapCtr) {
      existingByNo.set(c.noUrut, c);
    }
    for (const defC of defaults) {
      if (!existingByNo.has(defC.noUrut) && !dismissedSet.has(defC.id)) {
        const cloned: RekapCtrContract = {
          ...defC,
          rows: (defC.rows || []).filter(
            (r) => !isRefDismissed(r.id) && !isRefDismissed(r.sourceRefId)
          ),
        };
        this.db.rekapCtr.push(cloned);
        existingByNo.set(defC.noUrut, cloned);
      }
    }
    this.db.rekapCtr.sort((a, b) => a.noUrut - b.noUrut);

    const gwaMitraId = (this.db.mitra || []).find((m) =>
      /gudang\s*wijaya\s*agro/i.test(String(m.nama || '').trim())
    )?.id;
    for (const c of this.db.rekapCtr) {
      for (const r of c.rows || []) {
        if (
          (r.isStokHbPt || r.sourceType === 'PENJUALAN_HB' || /stok\s*hb/i.test(String(r.namaSuplayer || ''))) &&
          /stok\s*hb/i.test(String(r.namaSuplayer || ''))
        ) {
          r.namaSuplayer = NAMA_SUPLAYER_STOK_SENDIRI;
          r.isStokHbPt = true;
          if (gwaMitraId) r.idMitra = gwaMitraId;
        }
      }
    }

    // Pastikan setiap penjualan stok hasil bumi yang masuk CTR otomatis punya entri di Daftar Invoice Surat Jalan (GUDANG WIJAYA AGRO, non-kas)
    if (Array.isArray(this.db.penjualanHasilBumi) && Array.isArray(this.db.suratJalan)) {
      for (const jhb of this.db.penjualanHasilBumi) {
        if (!jhb.rekapCtrId || jhb.isAutoPotongDariPenjualanToko) continue;
        const autoInvId = `SJ-HB-${jhb.noPenjualan}`;
        const exists = this.db.suratJalan.some(
          (inv) =>
            inv.id === autoInvId ||
            inv.noPenjualanHasilBumi === jhb.noPenjualan
        );
        if (exists) continue;
        const ctr = this.db.rekapCtr.find((c) => c.id === jhb.rekapCtrId);
        const qtyAwal =
          Math.round((Number(jhb.beratBersih) || Number(jhb.beratKotor) || 0) * 100) / 100;
        const qtyAkhir =
          Number(jhb.tonaseAkhir) > 0
            ? Math.round(Number(jhb.tonaseAkhir) * 100) / 100
            : qtyAwal;
        const susutKg = qtyAwal > qtyAkhir ? Math.round((qtyAwal - qtyAkhir) * 100) / 100 : 0;
        const isBelumPutus =
          jhb.metodePembayaran === 'BELUM_PUTUS_HARGA' &&
          jhb.statusPembayaran !== 'LUNAS' &&
          jhb.statusUangMasuk !== 'LUNAS';
        const isSettled = !isBelumPutus && !(jhb.metodePembayaran === 'PIUTANG' && (Number(jhb.sisaPiutang) || 0) > 0);
        const basisVal =
          Number(jhb.basisCtr) > 0
            ? Number(jhb.basisCtr)
            : isBelumPutus && (Number(jhb.nominalUangMasukTerkumpul) || 0) <= 0
              ? 0
              : Math.round((Number(jhb.hargaJualPerKg) || 0) * 100) / 100;
        const rendemenVal = Number(jhb.rendemenCtr) > 0 ? Number(jhb.rendemenCtr) : 100;
        const hargaPerKg =
          basisVal > 0 ? Math.round(basisVal * (rendemenVal / 100) * 100) / 100 : 0;
        const totalInv = Math.round(qtyAkhir * hargaPerKg);
        const buyerKode = (ctr?.gudang || jhb.namaMitra || 'ASI').trim().toUpperCase();
        const plat = (jhb.noSuratJalan || '').trim().toUpperCase();

        this.db.suratJalan.unshift({
          id: autoInvId,
          noInvoice: `SJ-${jhb.noPenjualan}`,
          tanggal: jhb.tanggal,
          jam: jhb.jam || '00:00:00',
          idMitra: gwaMitraId || 'STOK_HB_PT',
          namaMitra: NAMA_SUPLAYER_STOK_SENDIRI,
          komoditasNama: (jhb.komoditasNama || 'KOPI').toUpperCase(),
          kategoriKode: buyerKode,
          platTruk: plat,
          tonaseAwalKg: qtyAwal,
          tonaseAkhirKg: qtyAkhir,
          susutKg,
          basisMitra: basisVal,
          basisBuyer: basisVal,
          rendemen: rendemenVal,
          hargaPerKgMitra: hargaPerKg,
          hargaPerKgBuyer: hargaPerKg,
          totalPenjualanMitra: totalInv,
          totalPenjualanBuyer: totalInv,
          detailItems: [
            {
              id: `partai-${jhb.noPenjualan}-1`,
              deskripsi: (jhb.komoditasNama || 'KOPI').toUpperCase(),
              platTruk: plat,
              tonaseAwalKg: qtyAwal,
              tonaseAkhirKg: qtyAkhir,
              susutKg,
              basisMitra: basisVal,
              basisBuyer: basisVal,
              rendemen: rendemenVal,
              hargaPerKgMitra: hargaPerKg,
              hargaPerKgBuyer: hargaPerKg,
              subtotalMitra: totalInv,
              subtotalBuyer: totalInv,
              keterangan: basisVal > 0 ? `Nota ${jhb.noPenjualan}` : 'Menunggu Basis / Putus Harga',
            },
          ],
          catatan: `Otomatis dari Penjualan Stok HB ${jhb.noPenjualan} (HPP tetap rata-rata pembelian)`,
          marginHargaPt: 0,
          pajakNominal: 0,
          komisiNominal: 0,
          kasbonNominal: 0,
          potongPiutang: false,
          totalKeuntunganPt: 0,
          totalPotongan: 0,
          jumlahPembayaranMitra: 0,
          rekeningPtKode: 'BNI01',
          statusPembayaranMitra: 'LUNAS',
          sumberBarang: 'STOK_HB_PT',
          noPenjualanHasilBumi: jhb.noPenjualan,
          rekapCtrId: ctr?.id || jhb.rekapCtrId,
          rekapCtrNoUrut: ctr?.noUrut ?? jhb.rekapCtrNoUrut,
          rekapCtrNoKontrak: ctr?.noKontrak || jhb.rekapCtrNoKontrak,
          catatArusKas: false,
          statusUangBuyer: isSettled ? 'DITERIMA' : 'BELUM_DITERIMA',
          createdAt: jhb.createdAt || new Date().toISOString(),
        });
      }
    }

    this.syncAutoInvoicesFromRekapCtr();

    // Deduplikasi otomatis baris RONI ANGGARA (04/11/2026 · BE8206AMN · 1.416 Kg) di CTR #27 jika terlanjur ganda
    const ctr27 = this.db.rekapCtr.find((c) => c.noUrut === 27);
    if (ctr27 && Array.isArray(ctr27.rows) && ctr27.rows.length > 1) {
      const isRoniNov4Row = (r: RekapCtrPartaiRow): boolean => {
        const nm = String(r.namaSuplayer || '').toUpperCase();
        const trk = String(r.truck || '').replace(/\s+/g, '').toUpperCase();
        const tgl = String(r.tglMasuk || '').trim();
        return (
          nm.includes('RONI') &&
          (trk.includes('8206') || Math.abs((Number(r.qtyAkhir) || 0) - 1416) < 0.5) &&
          (tgl === '' || tgl === '04/11/2026' || tgl === '4/11/2026' || tgl === '06/11/2026')
        );
      };
      const roniRows = ctr27.rows.filter(isRoniNov4Row);
      if (roniRows.length > 1) {
        // Prioritaskan baris yang punya sourceRefId dari live suratJalan (selain seed 351), atau baris pertama
        const liveMatch = roniRows.find(
          (r) =>
            r.sourceRefId &&
            r.sourceRefId !== 'WAP20261106-351' &&
            (this.db.suratJalan || []).some((sj) => sj.noInvoice === r.sourceRefId)
        );
        const keepRow = liveMatch || roniRows[0];
        let keptOnce = false;
        ctr27.rows = ctr27.rows.filter((r) => {
          if (!isRoniNov4Row(r)) return true;
          if (!keptOnce && r === keepRow) {
            keptOnce = true;
            return true;
          }
          return false;
        });
      }
    }

    const formatTglCtrLabel = (dmy?: string): string => {
      const clean = String(dmy || '').trim();
      const m = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
      if (!m) return clean || '-';
      const months = [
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
      const day = Number(m[1]);
      const monIdx = Number(m[2]) - 1;
      if (monIdx >= 0 && monIdx < 12 && day > 0) {
        return `${day} ${months[monIdx]}`;
      }
      return clean;
    };

    const matchRefKey = (rowRef: string | undefined, key: string | undefined): boolean => {
      if (!rowRef || !key) return false;
      return rowRef === key || rowRef.startsWith(`${key}-`);
    };

    let addedCount = 0;

    // Urutkan Surat Jalan dari terlama ke terbaru agar penomoran CTR urut kronologis
    const sortedSj = [...(this.db.suratJalan || [])].sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime();
      const tb = new Date(b.createdAt || 0).getTime();
      return ta - tb;
    });

    for (const sj of sortedSj) {
      const isStokHb = isInternalMilikSendiriSuratJalan(sj);
      if (isStokHb && sj.statusUangBuyer === 'DITERIMA' && sj.statusPembayaranMitra === 'PENDING') {
        sj.statusPembayaranMitra = 'LUNAS';
        sj.tanggalBayarMitra = sj.tanggalUangBuyerMasuk || sj.tanggal;
        sj.catatArusKasBayarMitra = false;
        sj.nominalBayarMitraAktual = 0;
        addedCount++;
      }
      const invKey = sj.noInvoice;
      const hbKey = sj.noPenjualanHasilBumi;
      const plateClean = String(sj.platTruk || '').replace(/\s+/g, '').toUpperCase();
      const tglClean = String(sj.tanggal || '').trim();
      const isRoniSeed = invKey === 'WAP20261106-351';
      const isRoniNov4Sj =
        isRoniSeed ||
        (/roni/i.test(sj.namaMitra || '') &&
          (plateClean.includes('8206') || Math.abs((Number(sj.tonaseAkhirKg) || 0) - 1416) < 0.5) &&
          (tglClean === '04/11/2026' || tglClean === '4/11/2026' || tglClean === '06/11/2026'));

      // Lewati jika baris ini sudah sengaja dihapus user dari Rekap CTR
      if (
        isRefDismissed(invKey) ||
        isRefDismissed(sj.id) ||
        (hbKey && isRefDismissed(hbKey)) ||
        (isRoniSeed && dismissedSet.has('CTR-27-RONI'))
      ) {
        continue;
      }

      // Cari baris yang sudah terhubung dengan Surat Jalan ini
      const linkedRows: RekapCtrPartaiRow[] = [];
      for (const c of this.db.rekapCtr) {
        for (const r of c.rows || []) {
          const isRoniRowIn27 =
            isRoniNov4Sj &&
            c.noUrut === 27 &&
            /roni/i.test(r.namaSuplayer || '') &&
            (String(r.truck || '').replace(/\s+/g, '').toUpperCase().includes('8206') ||
              Math.abs((Number(r.qtyAkhir) || 0) - 1416) < 0.5);

          if (
            matchRefKey(r.sourceRefId, invKey) ||
            (hbKey && matchRefKey(r.sourceRefId, hbKey)) ||
            (isRoniSeed && c.noUrut === 27 && r.id === 'CTR-27-RONI') ||
            isRoniRowIn27
          ) {
            if (isRoniRowIn27 && !r.sourceRefId) {
              r.sourceRefId = invKey;
            }
            linkedRows.push(r);
          }
        }
      }

      const desiredStatus: 'PENDING' | 'LUNAS' = isRoniSeed
        ? 'LUNAS'
        : isStokHb
        ? 'LUNAS'
        : sj.statusPembayaranMitra === 'PENDING'
        ? 'PENDING'
        : 'LUNAS';

      if (linkedRows.length > 0) {
        // Sinkronkan status pencairan (BELUM CAIR -> hilang saat sudah CAIR) tanpa menimpa edit angka user
        for (const r of linkedRows) {
          r.statusPencairan = desiredStatus;
          if (desiredStatus === 'PENDING') {
            if (!r.keterangan || r.keterangan.startsWith('Sync ')) {
              r.keterangan = 'BELUM CAIR';
            }
          } else {
            if (
              r.keterangan === 'BELUM CAIR' ||
              r.keterangan?.startsWith('Sync ') ||
              r.keterangan?.startsWith('Stok HB PT ·') ||
              r.keterangan?.startsWith('Surat Jalan WAP20261106-351')
            ) {
              r.keterangan = '';
            }
          }
        }
        continue;
      }

      const isNov4Sj =
        isRoniNov4Sj ||
        tglClean === '04/11/2026' ||
        tglClean === '4/11/2026' ||
        tglClean === '06/11/2026' ||
        plateClean.includes('8206');

      let targetContract: RekapCtrContract | undefined;
      // Prioritas 1: Jika user sudah memilih Nomor Kontrak CTR secara eksplisit saat input/edit invoice
      if (sj.rekapCtrId) {
        targetContract = this.db.rekapCtr.find((c) => c.id === sj.rekapCtrId);
      }
      if (!targetContract && sj.rekapCtrNoUrut) {
        targetContract = this.db.rekapCtr.find((c) => c.noUrut === sj.rekapCtrNoUrut);
      }
      if (!targetContract) {
        if (isNov4Sj) {
          targetContract = this.db.rekapCtr.find((c) => c.noUrut === 27);
        } else {
          const sjGudang = (sj.kategoriKode || 'SKA').trim().toUpperCase();
          targetContract = this.db.rekapCtr.find(
            (c) =>
              c.noUrut >= 28 &&
              (c.gudang || '').trim().toUpperCase() === sjGudang &&
              (c.rows || []).some((r) => (r.tglMasuk || '').trim() === tglClean)
          );
        }
      }

      if (!targetContract) {
        const maxNo = this.db.rekapCtr.reduce((m, c) => Math.max(m, c.noUrut || 0), 27);
        const nextNo = maxNo + 1;
        targetContract = {
          id: `CTR-${nextNo}`,
          noUrut: nextNo,
          noKontrak: sj.rekapCtrNoKontrak || undefined,
          tglCtr: formatTglCtrLabel(tglClean),
          gudang: (sj.kategoriKode || 'SKA').trim().toUpperCase(),
          qtyCtr: 0,
          statusKontrak: 'AKTIF',
          rows: [],
        };
        this.db.rekapCtr.push(targetContract);
      }

      if (!Array.isArray(targetContract.rows)) targetContract.rows = [];
      // Bersihkan baris kosong bawaan "Tambah CTR" jika ini transaksi nyata pertama yang masuk ke kontrak
      if (
        targetContract.rows.length === 1 &&
        targetContract.rows[0].sourceType === 'MANUAL' &&
        !(targetContract.rows[0].namaSuplayer || '').trim() &&
        (Number(targetContract.rows[0].qtyAkhir) || 0) === 0
      ) {
        targetContract.rows = [];
      }
      const ketBaru = desiredStatus === 'PENDING' ? 'BELUM CAIR' : '';
      const refBase = invKey || hbKey || sj.id;
      const details =
        Array.isArray(sj.detailItems) && sj.detailItems.length > 0 ? sj.detailItems : null;

      if (details) {
        details.forEach((d, idx) => {
          const basisWapVal = d.basisBuyer || d.basisMitra || d.hargaPerKgMitra || 0;
          const basisSupVal = isStokHb
            ? basisWapVal
            : d.basisMitra || d.hargaPerKgMitra || 0;
          targetContract!.rows.push({
            id: `CTR-${targetContract!.noUrut}-${sj.id}-${idx + 1}`,
            basisWap: basisWapVal,
            basisSuplayer: basisSupVal,
            namaSuplayer: isStokHb
              ? NAMA_SUPLAYER_STOK_SENDIRI
              : (sj.namaMitra || '').toUpperCase(),
            idMitra: isStokHb
              ? (this.db.mitra || []).find((m) =>
                  /gudang\s*wijaya\s*agro/i.test(String(m.nama || '').trim())
                )?.id || sj.idMitra
              : sj.idMitra,
            qtySuplayer: d.tonaseAkhirKg,
            tglMasuk: sj.tanggal || tglClean,
            truck: (d.platTruk || sj.platTruk || '').replace(/\s+/g, '').toUpperCase(),
            qtyAwal: d.tonaseAwalKg > 0 ? d.tonaseAwalKg : d.tonaseAkhirKg,
            qtyAkhir: d.tonaseAkhirKg,
            rendemen: d.rendemen || 100,
            pajakNominal: isStokHb
              ? 0
              : details.length === 1
              ? sj.pajakNominal
              : sj.pajakNominal === 0
              ? 0
              : null,
            komisiNominal: isStokHb ? 0 : idx === 0 ? sj.komisiNominal || 0 : 0,
            cekList: false,
            statusPencairan: desiredStatus,
            sourceType: isStokHb && sj.noPenjualanHasilBumi ? 'PENJUALAN_HB' : 'SURAT_JALAN',
            sourceRefId: idx === 0 ? refBase : `${refBase}-${idx + 1}`,
            isStokHbPt: isStokHb,
            keterangan: ketBaru,
          });
          addedCount += 1;
        });
      } else {
        const basisWapVal = sj.basisBuyer || sj.basisMitra || sj.hargaPerKgMitra || 0;
        const basisSupVal = isStokHb
          ? basisWapVal
          : sj.basisMitra || sj.hargaPerKgMitra || 0;
        targetContract.rows.push({
          id: `CTR-${targetContract.noUrut}-${sj.id}`,
          basisWap: basisWapVal,
          basisSuplayer: basisSupVal,
          namaSuplayer: isStokHb
            ? NAMA_SUPLAYER_STOK_SENDIRI
            : (sj.namaMitra || '').toUpperCase(),
          idMitra: isStokHb
            ? (this.db.mitra || []).find((m) =>
                /gudang\s*wijaya\s*agro/i.test(String(m.nama || '').trim())
              )?.id || sj.idMitra
            : sj.idMitra,
          qtySuplayer: sj.tonaseAkhirKg,
          tglMasuk: sj.tanggal || tglClean,
          truck: (sj.platTruk || '').replace(/\s+/g, '').toUpperCase(),
          qtyAwal: sj.tonaseAwalKg > 0 ? sj.tonaseAwalKg : sj.tonaseAkhirKg,
          qtyAkhir: sj.tonaseAkhirKg,
          rendemen: sj.rendemen || 100,
          pajakNominal: isStokHb ? 0 : sj.pajakNominal,
          komisiNominal: isStokHb ? 0 : sj.komisiNominal || 0,
          cekList: false,
          statusPencairan: desiredStatus,
          sourceType: isStokHb && sj.noPenjualanHasilBumi ? 'PENJUALAN_HB' : 'SURAT_JALAN',
          sourceRefId: refBase,
          isStokHbPt: isStokHb,
          keterangan: ketBaru,
        });
        addedCount += 1;
      }
    }

    this.db.rekapCtr.sort((a, b) => (a.noUrut || 0) - (b.noUrut || 0));
    return addedCount;
  }

  /**
   * Hitung mutasi kas bersih KAS01 mulai dari tanggal patokan (ledgerStartDate, format DD/MM/YYYY)
   */
  public computeKasirNetLedger(ledgerStartDate?: string): number {
    const toKey = (s?: string): number => {
      if (!s) return 0;
      const parts = String(s).trim().split(/[-/]/);
      if (parts.length !== 3) return 0;
      if (parts[0].length === 4) {
        return Number(parts[0]) * 10000 + Number(parts[1]) * 100 + Number(parts[2]);
      }
      return Number(parts[2]) * 10000 + Number(parts[1]) * 100 + Number(parts[0]);
    };
    const cutoff = ledgerStartDate ? toKey(ledgerStartDate) : 0;
    const inRange = (tgl?: string) => !cutoff || toKey(tgl) >= cutoff;

    let netKasir = 0;
    for (const p of this.db.penjualan || []) {
      if (!inRange(p.tanggal)) continue;
      const isSilangLunasKasPt = Boolean(
        p.isNotaSilang &&
          p.modeNotaSilang === 'BAYAR_LUNAS_KAS_PT' &&
          (p.metode === 'TUNAI' || p.metode === 'TRANSFER' || p.metode === 'SPLIT')
      );
      if (
        p.metode === 'KASBON' ||
        p.metode === 'SINKRON' ||
        p.metode === 'INTERNAL_PT' ||
        p.metode === 'PEMAKAIAN_PENGELUARAN' ||
        (p.isNotaSilang && !isSilangLunasKasPt)
      ) {
        continue;
      }
      if (p.metode === 'SPLIT') {
        const rekTunai = p.rekeningTujuanTunai || 'KAS01';
        if (rekTunai === 'KAS01') netKasir += Math.round(Number(p.nominalTunai) || 0);
        continue;
      }
      if (p.rekeningTujuan === 'KAS01' || p.metode === 'TUNAI') netKasir += getPenjualanKasMasukBersih(p);
    }
    for (const j of this.db.penjualanHasilBumi || []) {
      if (!inRange(j.tanggal)) continue;
      if (j.metodePembayaran === 'PIUTANG' || j.metodePembayaran === 'BELUM_PUTUS_HARGA' || j.metodePembayaran === 'SINKRON') continue;
      if (j.metodePembayaran === 'SPLIT') {
        const rekTunai = j.rekeningTujuanTunai || 'KAS01';
        if (rekTunai === 'KAS01') netKasir += Math.round(Number(j.nominalTunai) || 0);
        continue;
      }
      if (j.rekeningTujuan === 'KAS01' || j.metodePembayaran === 'TUNAI') netKasir += Math.round(Number(j.totalNominal) || 0);
    }
    for (const um of this.db.uangMasuk || []) {
      if (!inRange(um.tanggal)) continue;
      if (um.metode === 'SINKRON' || um.rekeningTujuan === 'SINKRON') continue;
      if (um.rekeningTujuan === 'KAS01' || (!um.rekeningTujuan && um.metode === 'TUNAI')) netKasir += Math.round(Number(um.nominal) || 0);
    }
    for (const b of this.db.bayarBon || []) {
      if (!inRange(b.tanggal)) continue;
      if (b.metode === 'SINKRON' || b.metode === 'KOMPENSASI_TITIP' || b.metode === 'POTONG_GAJI' || b.isKompensasiTitipan || b.isPotongGaji || b.isSuratJalanPotongBon) continue;
      if (b.rekeningTujuan === 'KAS01' || (!b.rekeningTujuan && b.metode === 'TUNAI')) netKasir += Math.round(Number(b.nominalBayar) || 0);
    }
    for (const b of this.db.pembelianHasilBumi || []) {
      if (!inRange(b.tanggal)) continue;
      const isPinjamanDana = b.komoditasKode === 'PINJAMAN_DANA' || Boolean(b.komoditasNama?.includes('Pinjaman Uang'));
      if (isPinjamanDana && b.rekeningSumber === 'KAS01') {
        netKasir += Math.round(Number(b.totalNominal) || 0);
        continue;
      }
      if (b.metodePembayaran === 'TITIP' || b.metodePembayaran === 'SINKRON' || b.isNotaSilang || b.komoditasKode === 'NOTA_SILANG' || isPinjamanDana) continue;
      if (b.metodePembayaran === 'SPLIT') {
        const rekTunai = b.rekeningSumberTunai || 'KAS01';
        if (rekTunai === 'KAS01') netKasir -= Math.round(Number(b.nominalTunai) || 0);
        continue;
      }
      if (b.rekeningSumber === 'KAS01' || (!b.rekeningSumber && b.metodePembayaran === 'TUNAI')) netKasir -= Math.round(Number(b.totalNominal) || 0);
    }
    for (const br of this.db.brilink || []) {
      if (!inRange(br.tanggal)) continue;
      const nomAdmin = Math.round(Number(br.nominalAdmin) || 0);
      const nomPokok = Math.round(Number(br.nominalPokok) || 0);
      const rekAdm = br.rekeningAdmin || 'KAS01';
      const kasPokokKode = br.rekeningKasTunai || 'KAS01';
      if (br.jenisBrilink === 'TARIK_TUNAI') {
        if (rekAdm === 'KAS01') netKasir += nomAdmin;
        if (kasPokokKode === 'KAS01') netKasir -= nomPokok;
      } else {
        if (rekAdm === 'KAS01') netKasir -= nomAdmin;
        if (kasPokokKode === 'KAS01') netKasir += nomPokok;
      }
    }
    for (const p of this.db.pengeluaran || []) {
      if (!inRange(p.tanggal)) continue;
      if (isNonKasRekeningSumber(p.rekeningSumber, p.isNonKas)) continue;
      if (p.rekeningSumber === 'KAS01' || !p.rekeningSumber) netKasir -= Math.round(Number(p.nominal) || 0);
    }
    // Surat Jalan bersifat pencatatan administrasi & Rekap CTR — tidak mempengaruhi saldo kas/rekening berjalan
    for (const k of this.db.kasbonUang || []) {
      if (!inRange(k.tanggal)) continue;
      if (k.isNotaLalu || k.rekeningSumber === 'BON01' || k.rekeningSumber === 'SINKRON' || k.metode === 'SINKRON') continue;
      if (k.rekeningSumber === 'KAS01' || (!k.rekeningSumber && k.metode === 'TUNAI')) netKasir -= Math.round(Number(k.nominal) || 0);
    }
    for (const b of this.db.pembelianBarang || []) {
      if (!inRange(b.tanggal)) continue;
      if (b.metodePembayaran === 'HUTANG' || b.metodePembayaran === 'SINKRON') continue;
      if (b.rekeningSumber === 'KAS01' || (!b.rekeningSumber && b.metodePembayaran === 'TUNAI')) netKasir -= Math.round(Number(b.totalNominal) || 0);
    }
    for (const pt of this.db.pencairanTitipan || []) {
      if (!inRange(pt.tanggal)) continue;
      if (pt.metodePembayaran === 'SINKRON' || pt.metodePembayaran === 'KOMPENSASI_BON' || pt.isKompensasiBon) continue;
      if (pt.rekeningSumber === 'KAS01' || (!pt.rekeningSumber && pt.metodePembayaran === 'TUNAI')) netKasir -= Math.round(Number(pt.nominalPencairan) || 0);
    }
    for (const g of this.db.penggajian || []) {
      if (!inRange(g.tanggal)) continue;
      if (g.metodePembayaran === 'SINKRON') continue;
      if (g.metodePembayaran === 'SPLIT') {
        const rekTunai = g.rekeningSumberTunai || 'KAS01';
        if (rekTunai === 'KAS01') netKasir -= Math.round(Number(g.nominalTunai) || 0);
        continue;
      }
      if (g.rekeningSumber === 'KAS01' || (!g.rekeningSumber && g.metodePembayaran === 'TUNAI')) netKasir -= Math.round(Number(g.gajiBersihDibayar) || 0);
    }
    for (const t of this.db.transferRekening || []) {
      if (!inRange(t.tanggal)) continue;
      if (t.status && t.status !== 'BERHASIL') continue;
      const nom = Math.round(Number(t.nominal) || 0);
      if (t.rekeningTujuan === 'KAS01') netKasir += nom;
      if (t.rekeningSumber === 'KAS01') netKasir -= nom;
    }
    for (const op of this.db.cashOpnameLogs || []) {
      if (!inRange(op.tanggal)) continue;
      if (op.sesuaikanSaldoSistem && op.selisih) netKasir += Math.round(Number(op.selisih) || 0);
    }
    return netKasir;
  }

  /**
   * Synchronize Virtual Accounts BON01 (Kasbon/Piutang Customer) and TIT01 (Titip Panen & Hutang Supplier)
   * Uses the exact per-mitra formula as RekapMasterMitra & RekeningKoranMitra so all modules match 100%.
   */
  public synchronizeVirtualAccounts() {
    const totalKasbonBarang =
      (this.db.penjualan || [])
        .filter((p) => p.metode === 'KASBON' && p.statusPembayaran === 'BELUM_BAYAR')
        .reduce((sum, p) => sum + Math.max(0, p.sisaPiutang || 0), 0) +
      (this.db.penjualanHasilBumi || [])
        .filter((j) => j.metodePembayaran === 'PIUTANG' && j.statusPembayaran === 'BELUM_BAYAR')
        .reduce((sum, j) => sum + Math.max(0, j.sisaPiutang || 0), 0);

    const totalKasbonUang = (this.db.kasbonUang || [])
      .filter((k) => k.status !== 'LUNAS')
      .reduce((sum, k) => sum + Math.max(0, k.sisaKasbon || 0), 0);

    // Piutang / Talangan Transfer Rekening Anak Perusahaan (misal DP Parabot / REK-DPPARABO)
    let piutangTransferAnak = 0;
    let talanganTransferAnak = 0;
    for (const r of this.db.rekening || []) {
      if (r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO') {
        const bal = Number(r.saldoSaatIni) || 0;
        if (bal > 0) piutangTransferAnak += bal;
        else if (bal < 0) talanganTransferAnak += Math.abs(bal);
      }
    }

    const totalBon = totalKasbonBarang + totalKasbonUang + piutangTransferAnak;

    // Collect all mitra IDs present in mitra or payable transactions
    const mitraIds = new Set<string>(this.db.mitra.map((m) => m.id));
    for (const p of this.db.pembelianHasilBumi || []) {
      if (p.idMitra && p.metodePembayaran === 'TITIP') mitraIds.add(p.idMitra);
    }
    for (const pb of this.db.pembelianBarang || []) {
      if (pb.idMitra && pb.metodePembayaran === 'HUTANG') mitraIds.add(pb.idMitra);
    }

    let totalTitip = talanganTransferAnak;
    for (const mId of mitraIds) {
      const titipPanenKotor = (this.db.pembelianHasilBumi || [])
        .filter((p) => p.idMitra === mId && p.metodePembayaran === 'TITIP')
        .reduce((sum, p) => sum + (p.totalNominal || 0), 0);

      const hutangKulakanKotor = (this.db.pembelianBarang || [])
        .filter((pb) => pb.idMitra === mId && pb.metodePembayaran === 'HUTANG' && pb.status !== 'LUNAS')
        .reduce((sum, pb) => sum + (pb.totalNominal || 0), 0);

      const pencairanMitra = (this.db.pencairanTitipan || [])
        .filter((pt) => pt.idMitra === mId)
        .reduce((sum, pt) => sum + (pt.nominalPencairan || 0), 0);

      totalTitip += Math.max(0, titipPanenKotor + hutangKulakanKotor - pencairanMitra);
    }

    const bon01 = this.db.rekening.find((r) => r.kode === 'BON01');
    if (bon01) {
      bon01.saldoSaatIni = totalBon;
    }

    const tit01 = this.db.rekening.find((r) => r.kode === 'TIT01');
    if (tit01) {
      tit01.saldoSaatIni = totalTitip;
    }

    const totalSinkronVolume =
      (this.db.bayarBon || [])
        .filter(
          (b) =>
            b.metode === 'SINKRON' ||
            b.metode === 'KOMPENSASI_TITIP' ||
            b.rekeningTujuan === 'SINKRON' ||
            b.rekeningTujuan === 'KOMPENSASI_TITIP' ||
            Boolean(b.isKompensasiTitipan)
        )
        .reduce((sum, b) => sum + Math.max(0, b.nominalBayar || 0), 0) +
      (this.db.penjualan || [])
        .filter((p) => p.metode === 'SINKRON' || p.rekeningTujuan === 'SINKRON')
        .reduce((sum, p) => sum + Math.max(0, p.totalNominal || 0), 0) +
      (this.db.pembelianBarang || [])
        .filter((pb) => pb.metodePembayaran === 'SINKRON' || pb.rekeningSumber === 'SINKRON')
        .reduce((sum, pb) => sum + Math.max(0, pb.totalNominal || 0), 0) +
      (this.db.pembelianHasilBumi || [])
        .filter((phb) => phb.metodePembayaran === 'SINKRON' || phb.rekeningSumber === 'SINKRON')
        .reduce((sum, phb) => sum + Math.max(0, phb.totalNominal || 0), 0) +
      (this.db.penjualanHasilBumi || [])
        .filter((jhb) => jhb.metodePembayaran === 'SINKRON' || jhb.rekeningTujuan === 'SINKRON')
        .reduce((sum, jhb) => sum + Math.max(0, jhb.totalNominal || 0), 0) +
      (this.db.kasbonUang || [])
        .filter((k) => k.metode === 'SINKRON' || k.rekeningSumber === 'SINKRON')
        .reduce((sum, k) => sum + Math.max(0, k.nominal || 0), 0) +
      (this.db.pencairanTitipan || [])
        .filter((pt) => pt.metodePembayaran === 'SINKRON' || pt.rekeningSumber === 'SINKRON')
        .reduce((sum, pt) => sum + Math.max(0, pt.nominalPencairan || 0), 0) +
      (this.db.pengeluaran || [])
        .filter((ex) => ex.rekeningSumber === 'SINKRON')
        .reduce((sum, ex) => sum + Math.abs(ex.nominal || 0), 0) +
      (this.db.uangMasuk || [])
        .filter((um) => um.metode === 'SINKRON' || um.rekeningTujuan === 'SINKRON')
        .reduce((sum, um) => sum + Math.max(0, um.nominal || 0), 0) +
      (this.db.penggajian || [])
        .filter((gj) => gj.metodePembayaran === 'SINKRON' || gj.rekeningSumber === 'SINKRON')
        .reduce((sum, gj) => sum + Math.max(0, gj.gajiBersihDibayar || 0), 0);

    const sinkronRek = this.db.rekening.find((r) => r.kode === 'SINKRON');
    if (sinkronRek) {
      sinkronRek.saldoSaatIni = totalSinkronVolume;
    }

    // Sinkronkan Kas Utama Kasir (KAS01) sesuai mutasi ledger riil berjalan agar saldo kas di sistem selalu sama dengan uang fisik di laci
    const kas01 = this.db.rekening.find((r) => r.kode === 'KAS01');
    if (kas01) {
      if (!kas01.ledgerStartDate) {
        const toKey = (s?: string) => {
          if (!s) return 0;
          const parts = String(s).trim().split(/[-/]/);
          if (parts.length !== 3) return 0;
          if (parts[0].length === 4) {
            return Number(parts[0]) * 10000 + Number(parts[1]) * 100 + Number(parts[2]);
          }
          return Number(parts[2]) * 10000 + Number(parts[1]) * 100 + Number(parts[0]);
        };
        const hasPreNov10 =
          (this.db.penjualan || []).some((p) => { const k = toKey(p.tanggal); return k > 0 && k < 20261110; }) ||
          (this.db.transferRekening || []).some((t) => { const k = toKey(t.tanggal); return k > 0 && k < 20261110; });
        if (hasPreNov10) {
          kas01.ledgerStartDate = '10/11/2026';
          kas01.saldoAwal = 0;
        }
      }
      const netKasir = this.computeKasirNetLedger(kas01.ledgerStartDate);
      kas01.saldoSaatIni = Math.round(Number(kas01.saldoAwal || 0) + netKasir);
    }

    // Sinkronkan seluruh Buku Arus Kas Operasional Divisi (REK-GWA, REK-CVA, REK-WAP, REK-OKU, REK-WK, REK-WT, REK-BRILINK, dll.)
    this.synchronizeDivisiAccounts();
  }

  /**
   * Pastikan setiap nama divisi memiliki entri di db.divisi dan Rekening OPERASIONAL_DIVISI (saldoAwal = 0)
   */
  public ensureDivisiRegisteredInMemory(rawNama?: string): ItemDivisi | null {
    const trimmed = String(rawNama || '').trim();
    if (!trimmed || isExcludedFromDivisi(trimmed) || isTanpaDivisi(trimmed)) return null;

    if (!Array.isArray(this.db.divisi)) this.db.divisi = [];

    const existingList = this.getDivisiList();
    let found = existingList.find((d) => d.nama.toLowerCase() === trimmed.toLowerCase());

    if (!found) {
      const cleanCode = trimmed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
      const id = `DIV-${cleanCode || Date.now().toString().slice(-6)}`;
      const kodeRekening = `REK-${cleanCode || Date.now().toString().slice(-6)}`;
      found = {
        id,
        nama: trimmed,
        kodeRekening,
        penanggungJawab: `Koordinator ${trimmed}`,
        deskripsi: `Unit kerja & buku arus kas divisi ${trimmed}`,
        isCustom: true,
      };
      this.db.divisi.push(found);
    }

    if (!this.db.rekening.some((r) => r.kode === found!.kodeRekening)) {
      this.db.rekening.push({
        kode: found.kodeRekening,
        nama: `Buku Arus Kas ${found.nama}`,
        atasNama: `Divisi ${found.nama}`,
        nomorRekening: found.id,
        saldoAwal: 0,
        saldoSaatIni: 0,
        status: 'AKTIF',
        isVirtual: false,
        kategori: 'OPERASIONAL_DIVISI',
        rekeningIndukPenyimpan: 'KAS01',
        keterangan: `Buku tracking arus kas masuk/keluar operasional divisi ${found.nama}`,
      });
    }

    return found;
  }

  /**
   * Synchronize Operational Division Accounts (OPERASIONAL_DIVISI):
   * Membedakan secara tegas antara:
   * - PEMBELIAN (Barang Dagang / Beras / Hasil Bumi) = MODAL DAGANG (uang berubah wujud menjadi stok yang berpotensi kembali & menghasilkan untung saat terjual), sehingga sisa modal stok belum terjual tetap dihitung dalam Nilai/Saldo Berjalan Divisi.
   * - PENGELUARAN (Biaya Operasional & Gaji/Upah Karyawan) = BEBAN PENGURANG MURNI yang pasti langsung mengurangi Saldo & Laba Divisi.
   */
  public synchronizeDivisiAccounts() {
    const norm = (s?: string) => String(s || '').trim().toLowerCase();
    const produkMap = new Map((this.db.produk || []).map((p) => [String(p.kode || '').trim().toUpperCase(), p]));

    // Pastikan divisi standar tambahan seperti Wijaya Karya, Okussa, BRILink, dan seluruh divisi yang dipakai di transaksi terdaftar
    this.ensureDivisiRegisteredInMemory('Wijaya Karya');
    this.ensureDivisiRegisteredInMemory('Okussa');
    this.ensureDivisiRegisteredInMemory('BRILink');
    for (const p of this.db.penjualan || []) {
      if (p.divisi) this.ensureDivisiRegisteredInMemory(p.divisi);
    }
    for (const j of this.db.penjualanHasilBumi || []) {
      if (j.divisi) this.ensureDivisiRegisteredInMemory(j.divisi);
    }
    for (const pb of this.db.pembelianBarang || []) {
      if (pb.divisi) this.ensureDivisiRegisteredInMemory(pb.divisi);
    }
    for (const phb of this.db.pembelianHasilBumi || []) {
      if (phb.divisi) this.ensureDivisiRegisteredInMemory(phb.divisi);
    }
    for (const ex of this.db.pengeluaran || []) {
      if (ex.divisi) this.ensureDivisiRegisteredInMemory(ex.divisi);
    }
    for (const gj of this.db.penggajian || []) {
      if (gj.divisi) this.ensureDivisiRegisteredInMemory(gj.divisi);
    }
    for (const br of this.db.brilink || []) {
      if (br.divisi) this.ensureDivisiRegisteredInMemory(br.divisi);
    }
    for (const um of this.db.uangMasuk || []) {
      if (um.divisi) this.ensureDivisiRegisteredInMemory(um.divisi);
    }

    const allDivisi = this.getDivisiList();
    const divisiByRekKode = new Map(allDivisi.map((d) => [d.kodeRekening.toUpperCase(), norm(d.nama)]));

    // ATURAN ARUS KAS BARANG TOKO:
    // Produk kategori 'OKUSSA' -> 'Okussa', 'PUPUK'/'SAPROTAN' -> 'CV Wijaya Agro', 'ALAT'/Sewa Alat -> 'Wijaya Transport', lainnya -> 'Wijaya Karya'.
    const resolveStoreItemDivNorm = (kodeProduk?: string, fallbackDivisi?: string, metode?: string) => {
      if (isTanpaDivisi(fallbackDivisi)) return '__tanpa_divisi__';
      if (metode === 'INTERNAL_PT') return norm(fallbackDivisi || 'PT Wijaya Agro Perkasa');
      const cleanKode = String(kodeProduk || '').trim().toUpperCase();
      if (cleanKode && cleanKode !== 'REKAP-NOTA' && cleanKode !== 'NOTA-SILANG') {
        const prod = produkMap.get(cleanKode);
        const kat = String(prod?.kategori || '').trim().toUpperCase();
        if (kat === 'OKUSSA') {
          return norm('Okussa');
        }
        if (kat === 'PUPUK' || kat === 'SAPROTAN') {
          return norm('CV Wijaya Agro');
        }
        if (isWijayaTransportAlatItem(kat, prod?.nama)) {
          return norm('Wijaya Transport');
        }
        return norm('Wijaya Karya');
      }
      if (norm(fallbackDivisi) === 'okussa') return norm('Okussa');
      if (norm(fallbackDivisi) === 'cv wijaya agro') return norm('CV Wijaya Agro');
      if (norm(fallbackDivisi) === 'wijaya transport') return norm('Wijaya Transport');
      return norm('Wijaya Karya');
    };
    const resolveHasilBumiDivNorm = (divisi?: string) => {
      if (isTanpaDivisi(divisi)) return '__tanpa_divisi__';
      return norm(divisi || 'Gudang Wijaya Agro');
    };
    const resolveBrilinkDivNorm = (divisi?: string) => {
      if (isTanpaDivisi(divisi)) return '__tanpa_divisi__';
      return norm(divisi || 'BRILink');
    };
    const resolveBebanDivNorm = (divisi?: string, rekeningSumber?: string) => {
      if (isTanpaDivisi(divisi)) return '__tanpa_divisi__';
      if (divisi && String(divisi).trim()) return norm(divisi);
      if (rekeningSumber) {
        const mapped = divisiByRekKode.get(String(rekeningSumber).toUpperCase());
        if (mapped) return mapped;
      }
      return norm('PT Wijaya Agro Perkasa');
    };

    // Lookup map untuk melacak divisi asal nota & rasio HPP saat pelunasan bon barang secara Tunai/Transfer (mendukung nota campuran Okussa & Wijaya Karya)
    const penjualanNotaSharesMap = new Map<
      string,
      Array<{ divisiNorm: string; ratioNominal: number; totalHppShare: number; totalNominalNota: number }>
    >();
    for (const p of this.db.penjualan || []) {
      if (p.isNotaSilang || p.metode === 'PEMAKAIAN_PENGELUARAN') continue;
      if (p.noPenjualan) {
        const totalNom = Number(p.totalNominal) || 0;
        const perDiv = new Map<string, { nom: number; hpp: number }>();
        if (Array.isArray(p.items) && p.items.length > 0) {
          for (const it of p.items) {
            const dNorm = resolveStoreItemDivNorm(it.kodeProduk, p.divisi, p.metode);
            const prod = produkMap.get(String(it.kodeProduk || '').trim().toUpperCase());
            const hppUnit = it.hargaBeli !== undefined ? Number(it.hargaBeli) : Number(prod?.hargaBeli || 0);
            const subNom = Number(it.subtotal) || (Number(it.qty) || 0) * (Number(it.harga) || 0);
            const subHpp = (Number(it.qty) || 0) * hppUnit;
            const prev = perDiv.get(dNorm) || { nom: 0, hpp: 0 };
            prev.nom += subNom;
            prev.hpp += subHpp;
            perDiv.set(dNorm, prev);
          }
        } else {
          const dNorm = resolveStoreItemDivNorm(undefined, p.divisi, p.metode);
          perDiv.set(dNorm, { nom: totalNom, hpp: Number(p.totalModalHpp) || 0 });
        }
        const sumSubNom = Array.from(perDiv.values()).reduce((s, x) => s + x.nom, 0) || totalNom || 1;
        penjualanNotaSharesMap.set(
          p.noPenjualan,
          Array.from(perDiv.entries()).map(([divisiNorm, val]) => ({
            divisiNorm,
            ratioNominal: val.nom / sumSubNom,
            totalHppShare: val.hpp,
            totalNominalNota: totalNom,
          }))
        );
      }
    }
    for (const j of this.db.penjualanHasilBumi || []) {
      if (j.noPenjualan) {
        const notaHpp =
          Number(j.totalModalHpp) || (Number(j.beratBersih) || 0) * (Number(j.modalRataRataPerKg) || 0);
        penjualanNotaSharesMap.set(j.noPenjualan, [
          {
            divisiNorm: resolveHasilBumiDivNorm(j.divisi),
            ratioNominal: 1,
            totalHppShare: notaHpp,
            totalNominalNota: Number(j.totalNominal) || 0,
          },
        ]);
      }
    }

    const allDivisionPayrollEntries = computeDivisionPayrollEntries(
      this.db.upahHarian,
      this.db.penggajian
    );

    for (const div of allDivisi) {
      const targetNorm = norm(div.nama);
      const rek = this.db.rekening.find((r) => r.kode === div.kodeRekening);
      if (!rek) continue;

      // 1. ARUS PENJUALAN & DROPPING MASUK DIVISI (+)
      let masukPenjualanToko = 0;
      let hppTerjualKas = 0;
      for (const p of this.db.penjualan || []) {
        if (p.isNotaSilang || p.metode === 'PEMAKAIAN_PENGELUARAN') continue;
        if ((p.metode !== 'TUNAI' && p.metode !== 'TRANSFER') || (Number(p.totalNominal) || 0) <= 0) continue;
        if (Array.isArray(p.items) && p.items.length > 0) {
          for (const it of p.items) {
            if (resolveStoreItemDivNorm(it.kodeProduk, p.divisi, p.metode) === targetNorm) {
              const prod = produkMap.get(String(it.kodeProduk || '').trim().toUpperCase());
              const hppUnit = it.hargaBeli !== undefined ? Number(it.hargaBeli) : Number(prod?.hargaBeli || 0);
              masukPenjualanToko += Number(it.subtotal) || (Number(it.qty) || 0) * (Number(it.harga) || 0);
              hppTerjualKas += (Number(it.qty) || 0) * hppUnit;
            }
          }
        } else if (resolveStoreItemDivNorm(undefined, p.divisi, p.metode) === targetNorm) {
          masukPenjualanToko += Number(p.totalNominal) || 0;
          hppTerjualKas += Number(p.totalModalHpp) || 0;
        }
      }

      const penjualanHbTunai = (this.db.penjualanHasilBumi || []).filter(
        (j) =>
          resolveHasilBumiDivNorm(j.divisi) === targetNorm &&
          (j.metodePembayaran === 'TUNAI' || j.metodePembayaran === 'TRANSFER') &&
          (j.totalNominal || 0) > 0
      );
      const masukPenjualanHasilBumi = penjualanHbTunai.reduce(
        (sum, j) => sum + (Number(j.totalNominal) || 0),
        0
      );
      const penjualanHbFisikKeluar = (this.db.penjualanHasilBumi || []).filter(
        (j) =>
          resolveHasilBumiDivNorm(j.divisi) === targetNorm &&
          (j.metodePembayaran === 'TUNAI' ||
            j.metodePembayaran === 'TRANSFER' ||
            j.metodePembayaran === 'BELUM_PUTUS_HARGA')
      );
      hppTerjualKas += penjualanHbFisikKeluar.reduce(
        (sum, j) =>
          sum +
          (Number(j.totalModalHpp) ||
            (Number(j.beratBersih) || 0) * (Number(j.modalRataRataPerKg) || 0)),
        0
      );

      let masukPelunasanPiutangDivisi = 0;
      for (const b of this.db.bayarBon || []) {
        for (const alok of b.alokasi || []) {
          if (alok.jenis === 'KASBON_BARANG' && (alok.nominalDibayar || 0) > 0) {
            const shares = penjualanNotaSharesMap.get(alok.refId) || [];
            const dibayar = Number(alok.nominalDibayar) || 0;
            for (const sh of shares) {
              if (sh.divisiNorm === targetNorm) {
                const dibayarDiv = Math.round(dibayar * sh.ratioNominal);
                masukPelunasanPiutangDivisi += dibayarDiv;
                if (sh.totalNominalNota > 0 && sh.totalHppShare > 0) {
                  hppTerjualKas += (dibayar / sh.totalNominalNota) * sh.totalHppShare;
                }
              }
            }
          }
        }
      }

      const masukAdminBrilink = (this.db.brilink || [])
        .filter(
          (br) =>
            resolveBrilinkDivNorm(br.divisi) === targetNorm &&
            br.jenisBrilink === 'TARIK_TUNAI' &&
            (Number(br.nominalAdmin) || 0) > 0
        )
        .reduce((sum, br) => sum + (Number(br.nominalAdmin) || 0), 0);

      const masukUangMasukDivisi = (this.db.uangMasuk || [])
        .filter(
          (um) =>
            !isTanpaDivisi(um.divisi) &&
            norm(um.divisi || 'Gudang Wijaya Agro') === targetNorm &&
            !isExcludedUangMasukFromDivisiCashflow(um) &&
            (Number(um.nominal) || 0) > 0
        )
        .reduce((sum, um) => sum + (Number(um.nominal) || 0), 0);

      const masukKeuntunganSuratJalanPt =
        targetNorm === norm('PT Wijaya Agro Perkasa')
          ? computeSuratJalanKeuntunganPtEntries(this.db.suratJalan, this.db.uangMasuk).reduce(
              (sum, e) => sum + e.nominal,
              0
            )
          : 0;

      const masukPenjualanKas =
        masukPenjualanToko +
        masukPenjualanHasilBumi +
        masukPelunasanPiutangDivisi +
        masukAdminBrilink +
        masukUangMasukDivisi +
        masukKeuntunganSuratJalanPt;

      const masukDropping = (this.db.transferRekening || [])
        .filter((t) => t.status === 'BERHASIL' && t.rekeningTujuan === div.kodeRekening)
        .reduce((sum, t) => sum + (Number(t.nominal) || 0), 0);

      const totalMasukDivisi = masukPenjualanKas + masukDropping;

      // 2. MODAL PEMBELIAN DIVISI (Barang Dagang + Hasil Bumi Putus Harga — seluruh metode bayar riil: Tunai, Transfer, Titip, Sinkron, Hutang)
      // Hitungannya MODAL pembelian masuk OUT arus kas divisi agar laba/rugi tidak membengkak semu
      let keluarPembelianBarang = 0;
      for (const pb of this.db.pembelianBarang || []) {
        if (pb.isSewaJasaMitra || pb.idPengeluaranTerkait) {
          continue; // Beban sudah dihitung 1x pada keluarOperasional (db.pengeluaran)
        }
        if ((Number(pb.totalNominal) || 0) <= 0) {
          continue;
        }
        if (Array.isArray(pb.items) && pb.items.length > 0) {
          for (const it of pb.items) {
            if (resolveStoreItemDivNorm(it.kodeProduk, pb.divisi) === targetNorm) {
              keluarPembelianBarang += Number(it.subtotal) || (Number(it.qty) || 0) * (Number(it.hargaBeliSatuan) || 0);
            }
          }
        } else if (resolveStoreItemDivNorm(undefined, pb.divisi) === targetNorm) {
          keluarPembelianBarang += Number(pb.totalNominal) || 0;
        }
      }

      const keluarPembelianHasilBumi = (this.db.pembelianHasilBumi || [])
        .filter(
          (phb) =>
            resolveHasilBumiDivNorm(phb.divisi) === targetNorm &&
            phb.komoditasKode !== 'PINJAMAN_DANA' &&
            phb.komoditasKode !== 'TITIP_DANA' &&
            phb.komoditasKode !== 'NOTA_SILANG' &&
            !phb.isNotaSilang &&
            !String(phb.komoditasNama || '').toLowerCase().includes('pinjaman uang') &&
            !phb.isBelumPutusHarga &&
            (phb.totalNominal || 0) > 0
        )
        .reduce((sum, phb) => sum + (Number(phb.totalNominal) || 0), 0);

      const totalModalPembelianKas = keluarPembelianBarang + keluarPembelianHasilBumi;
      const effectiveModalTerpakaiKas =
        hppTerjualKas > 0
          ? hppTerjualKas
          : masukPenjualanKas > 0 && totalModalPembelianKas > 0
          ? Math.min(totalModalPembelianKas, masukPenjualanKas)
          : 0;

      // Sisa modal pembelian yang masih berwujud stok barang/komoditas siap jual di divisi ini
      const sisaModalStokKas = Math.max(0, totalModalPembelianKas - effectiveModalTerpakaiKas);

      // 3. PENGELUARAN & BEBAN DIVISI (-) — Pasti mengurangi Saldo & Nilai Uang Berjalan Divisi
      const keluarAdminBrilink = (this.db.brilink || [])
        .filter(
          (br) =>
            resolveBrilinkDivNorm(br.divisi) === targetNorm &&
            br.jenisBrilink === 'TUKAR_CASH' &&
            (Number(br.nominalAdmin) || 0) > 0
        )
        .reduce((sum, br) => sum + (Number(br.nominalAdmin) || 0), 0);

      const keluarOperasional =
        (this.db.pengeluaran || [])
          .filter((p) => resolveBebanDivNorm(p.divisi, p.rekeningSumber) === targetNorm)
          .reduce((sum, p) => sum + (Number(p.nominal) || 0), 0) + keluarAdminBrilink;

      const keluarGaji = allDivisionPayrollEntries
        .filter((g) => resolveBebanDivNorm(g.divisi, g.rekeningSumber) === targetNorm)
        .reduce((sum, g) => sum + g.nominal, 0);

      const keluarTransfer = (this.db.transferRekening || [])
        .filter((t) => t.status === 'BERHASIL' && t.rekeningSumber === div.kodeRekening)
        .reduce((sum, t) => sum + (Number(t.nominal) || 0), 0);

      const saldoKasMurniDivisi =
        (Number(rek.saldoAwal) || 0) +
        totalMasukDivisi -
        totalModalPembelianKas -
        keluarOperasional -
        keluarGaji -
        keluarTransfer;

      // Saldo Nilai Berjalan Divisi = Kas Berjalan + Modal Pembelian Berjalan (sehingga Pembelian jadi Modal, Pengeluaran pasti mengurangi Saldo Divisi)
      rek.saldoSaatIni = Math.round(saldoKasMurniDivisi + sisaModalStokKas);
    }
  }

  /**
   * Real-time Database & Cross-Module Integration Status Report
   */
  public getIntegrityStatus(): DatabaseIntegrityStatus {
    const supStatus = supabaseSyncEngine.getStatus();
    const stokCodes = new Set((this.db.stokBarang || []).map((s) => s.kode));
    const produkStokMatched = (this.db.produk || []).every((p) => stokCodes.has(p.kode));

    const mitraIds = new Set((this.db.mitra || []).map((m) => m.id));
    const karyawanMitraMatched = (this.db.karyawan || []).every(
      (k) => k.idMitraTerkait && mitraIds.has(k.idMitraTerkait)
    );

    const bon01Saldo = this.db.rekening.find((r) => r.kode === 'BON01')?.saldoSaatIni || 0;
    const tit01Saldo = this.db.rekening.find((r) => r.kode === 'TIT01')?.saldoSaatIni || 0;

    let piutangAnakIntegrity = 0;
    let talanganAnakIntegrity = 0;
    for (const r of this.db.rekening || []) {
      if (r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO') {
        const bal = Number(r.saldoSaatIni) || 0;
        if (bal > 0) piutangAnakIntegrity += bal;
        else if (bal < 0) talanganAnakIntegrity += Math.abs(bal);
      }
    }

    const calcBon =
      (this.db.penjualan || [])
        .filter((p) => p.metode === 'KASBON' && p.statusPembayaran === 'BELUM_BAYAR')
        .reduce((s, p) => s + Math.max(0, p.sisaPiutang || 0), 0) +
      (this.db.penjualanHasilBumi || [])
        .filter((j) => j.metodePembayaran === 'PIUTANG' && j.statusPembayaran === 'BELUM_BAYAR')
        .reduce((s, j) => s + Math.max(0, j.sisaPiutang || 0), 0) +
      (this.db.kasbonUang || [])
        .filter((k) => k.status !== 'LUNAS')
        .reduce((s, k) => s + Math.max(0, k.sisaKasbon || 0), 0) +
      piutangAnakIntegrity;

    const bon01Reconciled = Math.abs(bon01Saldo - calcBon) < 1;

    let calcTitip = talanganAnakIntegrity;
    for (const m of this.db.mitra || []) {
      const tk = (this.db.pembelianHasilBumi || [])
        .filter((p) => p.idMitra === m.id && p.metodePembayaran === 'TITIP')
        .reduce((s, p) => s + (p.totalNominal || 0), 0);
      const hk = (this.db.pembelianBarang || [])
        .filter((pb) => pb.idMitra === m.id && pb.metodePembayaran === 'HUTANG' && pb.status !== 'LUNAS')
        .reduce((s, pb) => s + (pb.totalNominal || 0), 0);
      const pc = (this.db.pencairanTitipan || [])
        .filter((pt) => pt.idMitra === m.id)
        .reduce((s, pt) => s + (pt.nominalPencairan || 0), 0);
      calcTitip += Math.max(0, tk + hk - pc);
    }
    const tit01Reconciled = Math.abs(tit01Saldo - calcTitip) < 1;

    const counts = {
      produk: (this.db.produk || []).length,
      kategoriProduk: (this.db.kategoriProduk || []).length,
      stokBarang: (this.db.stokBarang || []).length,
      stokHasilBumi: (this.db.stokHasilBumi || []).length,
      mitra: (this.db.mitra || []).length,
      karyawan: (this.db.karyawan || []).length,
      rekening: (this.db.rekening || []).length,
      penjualan: (this.db.penjualan || []).length,
      pembelianBarang: (this.db.pembelianBarang || []).length,
      pembelianHasilBumi: (this.db.pembelianHasilBumi || []).length,
      penjualanHasilBumi: (this.db.penjualanHasilBumi || []).length,
      pencairanTitipan: (this.db.pencairanTitipan || []).length,
      kasbonUang: (this.db.kasbonUang || []).length,
      bayarBon: (this.db.bayarBon || []).length,
      pengeluaran: (this.db.pengeluaran || []).length,
      uangMasuk: (this.db.uangMasuk || []).length,
      transferRekening: (this.db.transferRekening || []).length,
      brilink: (this.db.brilink || []).length,
      upahHarian: (this.db.upahHarian || []).length,
      penggajian: (this.db.penggajian || []).length,
      auditLogs: (this.db.auditLogs || []).length,
      totalRecords: 0,
    };
    counts.totalRecords =
      counts.produk +
      counts.kategoriProduk +
      counts.stokBarang +
      counts.stokHasilBumi +
      counts.mitra +
      counts.karyawan +
      counts.rekening +
      counts.penjualan +
      counts.pembelianBarang +
      counts.pembelianHasilBumi +
      counts.penjualanHasilBumi +
      counts.pencairanTitipan +
      counts.kasbonUang +
      counts.bayarBon +
      counts.pengeluaran +
      counts.uangMasuk +
      counts.transferRekening +
      counts.brilink +
      counts.upahHarian +
      counts.penggajian +
      counts.auditLogs;

    const anakPerusahaanMitraMatched = (this.db.rekening || [])
      .filter((r) => r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN')
      .every((r) => Boolean(r.idMitraTerkait && mitraIds.has(r.idMitraTerkait)));

    return {
      singleSource: supStatus.configured ? 'SUPABASE_CLOUD' : 'LOCAL_WAITING_CONFIG',
      supabaseConfigured: supStatus.configured,
      supabaseUrlMasked: supStatus.url,
      lastSyncTime: supStatus.lastSyncTime,
      lastSyncStatus: supStatus.lastSyncStatus,
      lastSyncMessage: supStatus.lastSyncMessage,
      isHealthy:
        produkStokMatched &&
        karyawanMitraMatched &&
        anakPerusahaanMitraMatched &&
        bon01Reconciled &&
        tit01Reconciled,
      counts,
      checks: {
        produkStokMatched,
        karyawanMitraMatched,
        anakPerusahaanMitraMatched,
        bon01Reconciled,
        tit01Reconciled,
        bon01Saldo,
        tit01Saldo,
      },
    };
  }

  /**
   * Get all registered divisions (defaults + custom from database)
   */
  public getDivisiList(): ItemDivisi[] {
    const custom = this.db.divisi || [];
    const map = new Map<string, ItemDivisi>();

    // 1. Initial defaults
    DAFTAR_DIVISI.forEach((d) => {
      map.set(d.nama.toLowerCase(), {
        id: d.id,
        nama: d.nama,
        kodeRekening: d.kodeRekening,
        penanggungJawab: d.penanggungJawab,
        deskripsi: d.deskripsi,
        logoUrl: d.logoUrl,
        isCustom: false,
      });
    });

    // 2. Saved profile overrides & custom divisions
    custom.forEach((c) => {
      if (isExcludedFromDivisi(c.nama) || isExcludedFromDivisi(c.id)) return;
      const existingDefault = Array.from(map.values()).find(
        (d) => d.id === c.id || d.nama.toLowerCase() === c.nama.toLowerCase()
      );
      if (existingDefault) {
        map.set(existingDefault.nama.toLowerCase(), {
          ...existingDefault,
          penanggungJawab:
            c.penanggungJawab !== undefined ? c.penanggungJawab : existingDefault.penanggungJawab,
          deskripsi: c.deskripsi !== undefined ? c.deskripsi : existingDefault.deskripsi,
          logoUrl: c.logoUrl !== undefined ? c.logoUrl : existingDefault.logoUrl,
          isCustom: false,
        });
      } else {
        map.set(c.nama.toLowerCase(), {
          id: c.id,
          nama: c.nama,
          kodeRekening: c.kodeRekening,
          penanggungJawab: c.penanggungJawab,
          deskripsi: c.deskripsi,
          logoUrl: c.logoUrl,
          isCustom: true,
        });
      }
    });

    return Array.from(map.values()).filter(
      (d) =>
        !isExcludedFromDivisi(d.nama) &&
        !isExcludedFromDivisi(d.id) &&
        !isTanpaDivisi(d.nama) &&
        !isTanpaDivisi(d.id)
    );
  }

  /**
   * Add a new division dynamically and provision its tracking account
   */
  public async addDivisi(
    nama: string,
    deskripsi?: string,
    penanggungJawab?: string,
    logoUrl?: string
  ): Promise<ItemDivisi> {
    return await this.executeTransaction((db) => {
      if (!db.divisi) db.divisi = [];
      const trimmed = nama.trim();
      if (isExcludedFromDivisi(trimmed)) {
        throw new Error(
          'DP Parabot merupakan entitas Mitra / Anak Perusahaan, sehingga tidak dimasukkan sebagai Divisi Laba Rugi.'
        );
      }
      const existing = this.getDivisiList().find(
        (d) => d.nama.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) {
        return existing;
      }

      const cleanCode = trimmed.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase();
      const id = `DIV-${cleanCode || Date.now().toString().slice(-6)}`;
      const kodeRekening = `REK-${cleanCode || Date.now().toString().slice(-6)}`;

      const newDivisi: ItemDivisi = {
        id,
        nama: trimmed,
        kodeRekening,
        penanggungJawab: penanggungJawab || `Koordinator ${trimmed}`,
        deskripsi: deskripsi || `Unit kerja operasional & pengeluaran ${trimmed}`,
        logoUrl: logoUrl || undefined,
        isCustom: true,
      };

      db.divisi.push(newDivisi);

      // Create matching operational tracking account if not exists
      if (!db.rekening.some((r) => r.kode === kodeRekening)) {
        db.rekening.push({
          kode: kodeRekening,
          nama: `Buku Operasional ${trimmed}`,
          atasNama: `Divisi ${trimmed}`,
          nomorRekening: id,
          saldoAwal: 0,
          saldoSaatIni: 0,
          status: 'AKTIF',
          isVirtual: false,
          kategori: 'OPERASIONAL_DIVISI',
          rekeningIndukPenyimpan: 'KAS01',
          keterangan: `Buku tracking operasional dan biaya divisi ${trimmed}`,
        });
      }

      return newDivisi;
    });
  }

  /**
   * Update profile & logo for any core or custom division (synced automatically to Cloud Supabase)
   */
  public async updateDivisiProfil(params: {
    idOrNama: string;
    penanggungJawab?: string;
    deskripsi?: string;
    logoUrl?: string;
  }): Promise<ItemDivisi> {
    return await this.executeTransaction((db) => {
      if (!db.divisi) db.divisi = [];
      const key = params.idOrNama.trim().toLowerCase();
      const currentList = this.getDivisiList();
      const target = currentList.find(
        (d) => d.id.toLowerCase() === key || d.nama.toLowerCase() === key
      );
      if (!target) {
        throw new Error(`Divisi "${params.idOrNama}" tidak ditemukan.`);
      }

      const existingIdx = db.divisi.findIndex(
        (c) => c.id === target.id || c.nama.toLowerCase() === target.nama.toLowerCase()
      );

      const updatedItem: ItemDivisi = {
        id: target.id,
        nama: target.nama,
        kodeRekening: target.kodeRekening,
        penanggungJawab:
          params.penanggungJawab !== undefined
            ? params.penanggungJawab.trim()
            : target.penanggungJawab,
        deskripsi:
          params.deskripsi !== undefined ? params.deskripsi.trim() : target.deskripsi,
        logoUrl: params.logoUrl !== undefined ? params.logoUrl : target.logoUrl,
        isCustom: Boolean(target.isCustom),
      };

      if (existingIdx >= 0) {
        db.divisi[existingIdx] = updatedItem;
      } else {
        db.divisi.push(updatedItem);
      }

      const now = getWIBDateTime();
      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: now.iso,
        tanggal: now.tanggal,
        jam: now.jam,
        user: 'Admin / Kasir',
        jenisTransaksi: 'UPDATE',
        idTransaksi: target.id,
        rekeningTerkait: target.kodeRekening,
        nominal: 0,
        detail: `Pembaruan profil & logo Divisi: ${target.nama}`,
      });

      return updatedItem;
    });
  }

  /**
   * Reset / Clean slate: empty all transactions, partners, and employees
   * ready to be filled with real company data. Keeps master items & accounts.
   */
  public async resetAllData(): Promise<void> {
    await this.executeTransaction((db) => {
      const now = getWIBDateTime();
      db.mitra = [];
      db.karyawan = [];
      db.upahHarian = [];
      db.penggajian = [];
      db.penjualan = [];
      db.pembelianBarang = [];
      db.pembelianHasilBumi = [];
      db.penjualanHasilBumi = [];
      db.kasbonUang = [];
      db.bayarBon = [];
      db.transferRekening = [];
      db.pengeluaran = [];
      db.pencairanTitipan = [];
      db.brilink = [];
      db.uangMasuk = [];
      db.cashOpnameLogs = [];
      db.auditLogs = [
        {
          id: `LOG-RESET-${Date.now()}`,
          timestamp: now.iso,
          tanggal: now.tanggal,
          jam: now.jam,
          user: 'Admin/Owner',
          jenisTransaksi: 'VOID',
          idTransaksi: 'SYS-CLEAN-DATA',
          detail: 'Seluruh data transaksi, mitra, dan karyawan telah dikosongkan. Siap diinput dengan data riil PT. WIJAYA AGRO PERKASA.',
          nominal: 0,
        },
      ];
    });
  }

  /**
   * Transactional lock execution wrapper with automatic relational reconciliation,
   * automatic deletion tombstone capture, and immediate write-through sync to Supabase.
   */
  public async executeTransaction<T>(action: (db: DatabaseSchema) => T): Promise<T> {
    // Pastikan container yang baru menyala sudah menarik state Cloud Supabase terlebih dahulu sebelum memodifikasi data
    if (supabaseSyncEngine.isConfigured() && !supabaseSyncEngine.isCloudStateVerified()) {
      try {
        await supabaseSyncEngine.ensureInitializedOnce(this);
      } catch {}
    }

    while (this.isWriting) {
      await new Promise((res) => setTimeout(res, 5));
    }
    this.isWriting = true;
    let result!: T;
    // Simpan snapshot atomik sebelum mutasi: jika terjadi error/gagal validasi di tengah transaksi,
    // seluruh perubahan in-memory WAJIB di-rollback agar saldo rekening/stok tidak pernah rusak/nyangkut.
    const preTxSnapshot: DatabaseSchema =
      typeof structuredClone === 'function'
        ? structuredClone(this.db)
        : JSON.parse(JSON.stringify(this.db));
    try {
      const beforeIds = this.collectTrackedTransactionIds(this.db);
      result = action(this.db);

      const latestAuditId = this.db.auditLogs?.[0]?.idTransaksi || '';
      const isBulkResetOrRestore =
        latestAuditId === 'SYS-RESTORE' ||
        latestAuditId === 'SYS-RESET' ||
        latestAuditId === 'SYS-CLEAN-DATA';

      if (!isBulkResetOrRestore) {
        const afterIds = this.collectTrackedTransactionIds(this.db);
        if (!Array.isArray(this.db.deletedTransactionIds)) {
          this.db.deletedTransactionIds = [];
        }
        const tombstoneSet = new Set(
          this.db.deletedTransactionIds.map((id) => this.normalizeTombstoneId(id)).filter(Boolean)
        );
        let tombstonesChanged = false;

        // Rekam otomatis setiap ID transaksi/dokumen yang baru saja dihapus user
        // beserta arsip permanen detail lengkapnya (Anti-Hilang)
        if (!Array.isArray(this.db.deletedArchive)) {
          this.db.deletedArchive = [];
        }
        const deleteTime = getWIBDateTime();
        const latestAuditUser = String(this.db.auditLogs?.[0]?.user || 'Admin/Kasir');

        for (const id of beforeIds) {
          if (!afterIds.has(id) && !tombstoneSet.has(id)) {
            tombstoneSet.add(id);
            this.db.deletedTransactionIds.push(id);
            tombstonesChanged = true;

            const snapInfo = this.findTrackedRecordSnapshot(preTxSnapshot, id);
            if (snapInfo) {
              this.db.deletedArchive.unshift({
                archiveId: `ARC-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
                idTransaksi: id,
                tabel: snapInfo.tabel,
                labelJenis: snapInfo.labelJenis,
                tanggalAsli: snapInfo.tanggalAsli,
                pihakTerkait: snapInfo.pihakTerkait,
                nominal: snapInfo.nominal,
                rekening: snapInfo.rekening,
                keterangan: snapInfo.keterangan,
                deletedAt: deleteTime.iso,
                deletedTanggal: deleteTime.tanggal,
                deletedJam: deleteTime.jam,
                deletedBy: latestAuditUser,
                snapshot: snapInfo.snapshot,
              });
            }
          }
        }
        if (this.db.deletedArchive.length > 500) {
          this.db.deletedArchive = this.db.deletedArchive.slice(0, 500);
        }

        // Jika ID tertentu baru saja dibuat ulang secara eksplisit, lepaskan dari daftar tombstone
        for (const id of afterIds) {
          if (!beforeIds.has(id) && tombstoneSet.has(id)) {
            tombstoneSet.delete(id);
            this.db.deletedTransactionIds = this.db.deletedTransactionIds.filter(
              (existing) => this.normalizeTombstoneId(existing) !== id
            );
            tombstonesChanged = true;
          }
        }

        if (tombstonesChanged && this.db.deletedTransactionIds.length > 2500) {
          this.db.deletedTransactionIds = this.db.deletedTransactionIds.slice(
            this.db.deletedTransactionIds.length - 2500
          );
        }
      }

      this.reconcileRelationalIntegrity();
      this.synchronizeVirtualAccounts();
      this.saveDirect(this.db);
      supabaseSyncEngine.markLocalMutation(this.db, { allowOverwrite: true });
    } catch (txErr) {
      // ATOMIC ROLLBACK: kembalikan state memori ke kondisi sebelum transaksi dimulai
      this.db = preTxSnapshot;
      throw txErr;
    } finally {
      this.isWriting = false;
    }
    // Pastikan transaksi (termasuk HAPUS & EDIT) LANGSUNG dan PASTI tersimpan ke Cloud Supabase sebelum respon API selesai
    const syncWaitMs = 15000;
    try {
      await supabaseSyncEngine.flushSync(this.db, syncWaitMs, { allowOverwrite: true });
    } catch (syncErr) {
      console.warn('[DB] Supabase immediate flush warning:', syncErr);
    }
    return result;
  }
}

export const dbManager = new DatabaseManager();
