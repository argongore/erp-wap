// Types for ERP Wijaya Agro

export type StatusAktif = 'AKTIF' | 'NONAKTIF';

export type RoleMitra =
  | 'SUPPLIER'
  | 'CUSTOMER'
  | 'SUPPLIER_CUSTOMER'
  | 'MITRA_BUYER'
  | 'ANAK_PERUSAHAAN'
  | 'KARYAWAN'
  | 'MITRA_TANI'
  | 'ALL';

export type CanonicalRoleMitra =
  | 'SUPPLIER'
  | 'CUSTOMER'
  | 'SUPPLIER_CUSTOMER'
  | 'MITRA_BUYER'
  | 'ANAK_PERUSAHAAN'
  | 'KARYAWAN';

export const DAFTAR_ROLE_MITRA: Array<{
  value: CanonicalRoleMitra;
  label: string;
  deskripsi: string;
}> = [
  {
    value: 'MITRA_BUYER',
    label: 'Mitra Buyer (Pembeli Hasil Bumi)',
    deskripsi: 'Pabrik / eksportir / pembeli komoditas hasil bumi (kopi, kayu manis, lada, dll.)',
  },
  {
    value: 'SUPPLIER',
    label: 'Supplier',
    deskripsi: 'Pemasok hasil bumi atau barang dagangan ke PT',
  },
  {
    value: 'CUSTOMER',
    label: 'Customer',
    deskripsi: 'Pelanggan pembeli barang toko atau jasa',
  },
  {
    value: 'SUPPLIER_CUSTOMER',
    label: 'Supplier dan Customer',
    deskripsi: 'Mitra tani dua arah (pemasok panen sekaligus pelanggan toko/bon)',
  },
  {
    value: 'ANAK_PERUSAHAAN',
    label: 'Anak Perusahaan',
    deskripsi: 'Unit afiliasi / anak perusahaan terintegrasi (mis. DP Parabot)',
  },
  {
    value: 'KARYAWAN',
    label: 'Karyawan dan Mitra',
    deskripsi: 'Karyawan PT sekaligus akun mitra terpadu (upah, kasbon, & titipan)',
  },
];

export function normalizeRoleMitra(
  role?: string | null,
  opts?: { isAnakPerusahaan?: boolean; isKaryawan?: boolean }
): CanonicalRoleMitra {
  if (opts?.isAnakPerusahaan || role === 'ANAK_PERUSAHAAN') return 'ANAK_PERUSAHAAN';
  if (opts?.isKaryawan || role === 'KARYAWAN' || role === 'KARYAWAN_MITRA') return 'KARYAWAN';
  const r = String(role || '').trim().toUpperCase();
  if (r === 'MITRA_BUYER' || r === 'BUYER' || r === 'PEMBELI_HASIL_BUMI') return 'MITRA_BUYER';
  if (r === 'SUPPLIER') return 'SUPPLIER';
  if (r === 'CUSTOMER') return 'CUSTOMER';
  if (r === 'SUPPLIER_CUSTOMER' || r === 'ALL' || r === 'MITRA_TANI') return 'SUPPLIER_CUSTOMER';
  return 'SUPPLIER_CUSTOMER';
}

export function getRoleMitraLabel(
  role?: string | null,
  opts?: { isAnakPerusahaan?: boolean; isKaryawan?: boolean }
): string {
  const canonical = normalizeRoleMitra(role, opts);
  switch (canonical) {
    case 'MITRA_BUYER':
      return 'Mitra Buyer';
    case 'SUPPLIER':
      return 'Supplier';
    case 'CUSTOMER':
      return 'Customer';
    case 'SUPPLIER_CUSTOMER':
      return 'Supplier dan Customer';
    case 'ANAK_PERUSAHAAN':
      return 'Anak Perusahaan';
    case 'KARYAWAN':
      return 'Karyawan dan Mitra';
  }
}

export interface RiwayatDivisiKaryawan {
  id: string;
  tanggal: string; // DD/MM/YYYY
  periodeBulan?: string; // e.g. "Oktober 2026"
  divisiSebelumnya?: string;
  divisiBaru: string;
  jabatanSebelumnya?: string;
  jabatanBaru?: string;
  catatan?: string;
}

export type MetodePembayaran = 'TUNAI' | 'TRANSFER' | 'KASBON' | 'TITIP' | 'SINKRON';

export type KategoriRekening =
  | 'PERUSAHAAN'
  | 'REKENING_TITIP'
  | 'ANAK_PERUSAHAAN'
  | 'OPERASIONAL_DIVISI'
  | 'VIRTUAL_SISTEM';

export interface Rekening {
  kode: string;          // e.g. "KAS01", "BNI01", "BCA01", "TITIP01", "REK-DPPARABO", "BON01", "TIT01"
  nama: string;          // e.g. "Kas Utama Kasir", "Rekening Titip Operasional Budi", etc.
  atasNama: string;      // e.g. "PT Wijaya Agro" / "Budi Santoso (Pemegang Amanah)"
  nomorRekening: string; // e.g. "0847291048"
  saldoAwal: number;
  saldoSaatIni: number;
  status: StatusAktif;
  isVirtual?: boolean;        // true for BON01 (Kasbon Customer), TIT01 (Titip Panen / Hutang), and SINKRON
  isRekeningTitip?: boolean;  // true for REKENING_TITIP (Dana PT dititipkan ke Karyawan dipercaya untuk transaksi)
  isAnakPerusahaan?: boolean; // true for DP Parabot (Anak Perusahaan PT. Wijaya Agro Perkasa sekaligus Mitra)
  idKaryawanTerkait?: string; // Relasi ke Master Karyawan pemegang Rekening Titip Uang
  namaKaryawanTerkait?: string;
  idMitraTerkait?: string;    // Relasi ke tabel Mitra (e.g. "MTR-DPPARABOT" atau "MTR-KRY-001")
  namaMitraTerkait?: string;  // Nama mitra/karyawan terkait
  keterangan?: string;
  kategori?: KategoriRekening; // PERUSAHAAN, REKENING_TITIP, ANAK_PERUSAHAAN, OPERASIONAL_DIVISI, VIRTUAL_SISTEM
  rekeningIndukPenyimpan?: string; // Rekening perusahaan tempat fisik uang disimpan (untuk OPERASIONAL_DIVISI)
  ledgerStartDate?: string; // Tanggal cut-off / patokan awal hitung saldo riil rekening (DD/MM/YYYY) untuk Tutup Buku Rekening Bulanan
  bolehMinus?: boolean; // Mode Audit sementara: izinkan saldo rekening menjadi minus agar transaksi terus berjalan saat proses rekonsiliasi
}

/**
 * Helper terpadu: Apakah rekening diizinkan memiliki saldo minus saat transaksi keluar?
 * Mengizinkan Anak Perusahaan (misal DP Parabot) serta rekening bertanda `bolehMinus: true` (misal BRI01 Mode Audit),
 * dan tetap melarang minus pada rekening Titip Karyawan maupun rekening perusahaan lainnya.
 */
export function isRekeningBolehMinus(rek?: {
  kode?: string;
  bolehMinus?: boolean;
  isAnakPerusahaan?: boolean;
  isRekeningTitip?: boolean;
  kategori?: string;
}): boolean {
  if (!rek) return false;
  const isTitip = Boolean(rek.isRekeningTitip || rek.kategori === 'REKENING_TITIP');
  if (isTitip) return false;
  const isAnak = Boolean(
    rek.isAnakPerusahaan ||
      rek.kategori === 'ANAK_PERUSAHAAN' ||
      rek.kode === 'REK-DPPARABO'
  );
  return Boolean(rek.bolehMinus || isAnak);
}

export interface AuditMutasiRekeningTitipItem {
  id: string;
  tanggal: string;
  jam: string;
  arah: 'MASUK' | 'BELANJA' | 'KEMBALI';
  jenis: string;
  modulSumber:
    | 'SALDO_AWAL'
    | 'TRANSFER_MASUK'
    | 'TRANSFER_KEMBALI'
    | 'PEMBELIAN_HASIL_BUMI'
    | 'PEMBELIAN_BARANG'
    | 'PENGELUARAN'
    | 'PENGGAJIAN'
    | 'KASBON_UANG'
    | 'PENCAIRAN_TITIPAN'
    | 'UANG_MASUK'
    | 'PENJUALAN'
    | 'BAYAR_BON'
    | 'BRILINK'
    | 'SURAT_JALAN_BAYAR_MITRA';
  pihakAtauRekeningLawan: string; // e.g. "Bank BCA (BCA01)", "Suplayer Kopi - Roni", "Divisi Gudang"
  uraian: string;
  catatan?: string;
  divisi?: string;
  nominalMasuk: number;   // Uang masuk / dititipkan ke Rekening Titip
  nominalKeluar: number;  // Uang dibelanjakan / dikembalikan ke Rekening PT
  saldoSetelah: number;
  detailItems?: RekeningKoranItemDetail[];
  mergedIds?: string[];
  mergedCount?: number;
  createdAt?: string;
}

export interface RekeningTitipAuditSummary {
  kodeRekening: string;
  namaRekening: string;
  nomorRekening: string;
  atasNama: string;
  status: StatusAktif;
  keterangan?: string;
  idKaryawanTerkait?: string;
  namaKaryawanTerkait?: string;
  idMitraTerkait?: string;
  namaMitraTerkait?: string;
  saldoAwal: number;
  totalDititipkanMasuk: number;    // Total dana masuk / dititipkan (Transfer PT + penerimaan lain)
  totalDibelanjakanKeluar: number; // Total belanja / pengeluaran / gaji / kasbon / pencairan via rekening titip
  totalDikembalikanKePt: number;   // Total transfer setor balik sisa dana ke Rekening Perusahaan
  totalKeluarKeseluruhan: number;  // totalDibelanjakanKeluar + totalDikembalikanKePt
  saldoSaatIni: number;            // Saldo aktual di Master Rekening
  saldoTeoritis: number;           // saldoAwal + totalDititipkanMasuk - totalKeluarKeseluruhan
  jumlahTransaksiMasuk: number;
  jumlahTransaksiBelanja: number;
  jumlahTransaksiKembali: number;
  mutasi: AuditMutasiRekeningTitipItem[];
}

export type StatusNotaRekapMitra =
  | 'PIUTANG'
  | 'HUTANG'
  | 'SEIMBANG'
  | 'NOTA_NGUNCI'
  | 'NOTA_AKTIF'
  | 'NOTA_SUPPLIER'
  | 'LUNAS_IMPAS';

export interface NotaNgunciDetailItem {
  idNota: string;
  noNota: string;
  tanggal: string;
  idMitra: string;
  kodeMitra: string;
  namaMitra: string;
  roleMitra: CanonicalRoleMitra;
  alamat: string;
  telepon: string;
  fotoMitra?: string;
  jenisNota: 'NOTA_LALU_PIUTANG' | 'KASBON_UANG' | 'KASBON_BARANG' | 'PIUTANG_HASIL_BUMI';
  jenisNotaLabel: string;
  rincian: string;
  catatanNgunci?: string;
  tanggalNgunci?: string;
  fotoNota?: string;
  attachment_url?: string;
  nominalAwal: number;
  sisaNominalNgunci: number;
}

export interface Mitra {
  id: string;
  kode: string;
  nama: string;
  role: RoleMitra;
  telepon: string;
  alamat: string;
  status: StatusAktif;
  catatan?: string;
  fotoUrl?: string;             // Foto profil mitra / karyawan terhubung
  isAnakPerusahaan?: boolean;   // true jika merupakan Anak Perusahaan PT. Wijaya Agro Perkasa (misal DP Parabot)
  kodeRekeningTerkait?: string; // Relasi 1-ke-1 ke Master Rekening (misal "REK-DPPARABO")
  isKaryawan?: boolean;         // true jika Mitra ini juga terdaftar sebagai Karyawan PT
  idKaryawanTerkait?: string;   // Relasi 1-ke-1 ke Master Karyawan (misal "KRY-001")
  isNotaNgunci?: boolean;       // true jika piutang mitra berstatus NOTA NGUNCI (tidak ada respon & kepastian bayar)
  tanggalNgunci?: string;
  catatanNgunci?: string;
}

export interface RekapMitraItem {
  id: string;
  kode: string;
  nama: string;
  role: RoleMitra;
  telepon: string;
  alamat: string;
  status: StatusAktif;
  catatan?: string;
  fotoUrl?: string;
  isAnakPerusahaan?: boolean;
  kodeRekeningTerkait?: string;
  namaRekeningTerkait?: string;
  kodeDivisiRekeningTerkait?: string;
  namaDivisiTerkait?: string;
  saldoBukuDivisi?: number;
  // Integrasi Karyawan <-> Mitra (1 Akun Terpadu: Karyawan juga bisa jadi Mitra)
  isKaryawan?: boolean;
  idKaryawanTerkait?: string;
  nikKaryawan?: string;
  jabatanKaryawan?: string;
  divisiKaryawan?: string;
  hasTransaksiMitraPanen?: boolean;
  totalTitipPanenMurni?: number;      // Saldo titip hasil panen / pinjaman dana murni belum cair
  totalUpahBelumDibayar?: number;     // Saldo hak gaji / upah kerja karyawan yang belum cair
  totalGajiSudahDibayar?: number;     // Akumulasi gaji karyawan yang sudah dibayar via Slip Gaji
  totalHakMitraGabungan?: number;     // totalTitipPanenMurni + totalUpahBelumDibayar
  // Saldo simpanan/talangan pada Rekening Anak Perusahaan (+ dana PT disimpan di anak perusahaan, - talangan anak perusahaan ke PT)
  saldoRekeningAnakPerusahaan?: number;
  // Posisi bersih gabungan (Titip/Hutang PT - Bon Mitra - Saldo Simpanan Rekening Anak Perusahaan)
  posisiBersihTerpadu?: number;
  // Hutang kita pada mitra (Titip Hasil Bumi + Hak Upah Belum Cair)
  totalHutangTitipPanen: number;
  // Bon mitra (Piutang kita pada mitra)
  totalKasbonBarang: number;
  totalKasbonUang: number;
  totalBonMitra: number;
  // Pemisahan Piutang & Realisasi Penjualan Hasil Bumi (Mitra Buyer)
  isMitraBuyer?: boolean;
  totalPiutangHasilBumi?: number;
  totalPenjualanHasilBumiMasuk?: number;
  jumlahNotaPenjualanHb?: number;
  // Status & Rincian Nota Ngunci (Piutang Macet / Uang Tidak Bisa Kembali)
  isNotaNgunci?: boolean;
  catatanNgunci?: string;
  tanggalNgunci?: string;
  statusNotaLabel?: StatusNotaRekapMitra;
  nominalPiutangAktif?: number;       // 1. Piutang aktif berjalan (Mitra berhutang, TIDAK melibatkan Ngunci)
  nominalNotaNgunci?: number;         // 3. Ngunci (hanya berkurang jika mitra terkait melakukan pembayaran)
  jumlahNotaNgunci?: number;          // Banyaknya lembar nota ngunci pada mitra ini
  hasPiutangAktif?: boolean;          // true jika memiliki 1. Piutang aktif (nominalPiutangAktif > 0)
  hasHutangAktif?: boolean;           // true jika memiliki 2. Hutang PT ke mitra (uang titip / HB titip > 0)
  hasNotaNgunci?: boolean;            // true jika memiliki 3. Ngunci (nominalNotaNgunci > 0)
  isNotaAktif?: boolean;              // true jika memiliki nota aktif berjalan baik Hutang maupun Piutang
  statusRekeningMitra?: 'PIUTANG' | 'HUTANG' | 'SEIMBANG' | 'NGUNCI' | 'LUNAS';
  bisaKliringSilang?: boolean;        // true jika satu mitra memiliki Piutang (>0) sekaligus Hutang (>0)
  potensiKliringSilang?: number;      // Math.min(totalBonMitra, totalHutangTitipPanen)
  // Posisi Bersih: totalHutangTitipPanen - totalBonMitra
  potonganSilangOtomatis?: number;
  sisaBonBersih?: number;
  sisaTitipanBersih?: number;
  uangKitaDiMitraIndividu?: number;   // Rumus: nominalPiutangAktif - totalHutangTitipPanen (TIDAK melibatkan Ngunci)
  totalRekeningMitraIndividu?: number; // Alias eksplisit: Piutang Aktif - Hutang PT ke Mitra
  saldoBersih: number;
  posisiStatus: 'KITA_BERHUTANG' | 'MITRA_BERHUTANG' | 'LUNAS_IMPAS';
  totalTransaksiCount: number;
}

export interface RekapMasterMitraSummary {
  totalMitra: number;
  totalHutangPerusahaanKeMitra: number; // 2. Hutang (PT berhutang): Uang Titip + HB Titip + Hutang Supplier + Hak Upah
  totalTitipPanenMurni?: number;        // Khusus saldo titip panen/pinjaman murni (sinkron ke TIT01)
  totalUpahKaryawanBelumDibayar?: number; // Khusus saldo hak gaji/upah karyawan belum cair
  totalBonMitra: number;                // Total seluruh piutang mitra (Aktif + Nota Ngunci)
  saldoBersihKemitraan: number;         // Total hak mitra - Total bon
  mitraDenganHutangTitipCount: number;  // Jumlah mitra dengan 2. Hutang (PT berhutang)
  mitraDenganBonCount: number;          // Jumlah mitra dengan kewajiban bon keseluruhan
  mitraPiutangAktifCount?: number;      // Jumlah mitra dengan 1. Piutang aktif (di luar Ngunci)
  mitraNotaAktifCount?: number;         // Jumlah mitra dengan Nota Aktif berjalan (baik Piutang maupun Hutang)
  mitraSiapKliringSilangCount?: number; // Jumlah mitra yang punya Piutang & Hutang sekaligus (siap Kliring Silang)
  // Rekap Khusus Total Rekening Mitra / Nota Supplier & Status Nota Ngunci
  totalSeluruhPiutangMitra?: number;       // Total seluruh piutang mitra (Piutang Aktif + Nota Ngunci)
  totalPiutangAktifMitra?: number;         // 1. Piutang (Mitra berhutang) aktif di luar Ngunci
  totalPiutangAktifGlobal?: number;        // Alias kompatibel untuk totalPiutangAktifMitra
  totalNominalNotaNgunci?: number;         // 3. Ngunci (Hanya berguna/berkurang jika mitra terkait melakukan pembayaran)
  mitraNotaNgunciCount?: number;           // Jumlah mitra berstatus 3. Ngunci
  totalLembarNotaNgunci?: number;          // Jumlah lembar nota berstatus Ngunci
  totalNotaSupplierRekeningMitra?: number; // Jumlah Hutang PT ke Mitra (Uang Titip & HB Titip)
  totalRekeningMitraNotaSupplier?: number; // RUMUS UTAMA: Jumlah Piutang Aktif - Jumlah Hutang (TIDAK melibatkan Ngunci)
  uangKitaDiMitra?: number;                // Diselaraskan ke rumus: Jumlah Piutang Aktif - Jumlah Hutang (tanpa Ngunci)
  uangKitaDiMitraEfektif?: number;         // Sama dengan totalRekeningMitraNotaSupplier (Piutang Aktif - Hutang)
  // Pemisahan Piutang Mitra Buyer (Penjualan Hasil Bumi) vs Mitra Tani / Pelanggan / Lainnya
  mitraBuyerCount?: number;
  mitraBuyerPiutangCount?: number;
  totalPiutangAktifMitraBuyer?: number;    // Total piutang aktif dari Mitra Buyer & nota piutang penjualan hasil bumi
  mitraNonBuyerPiutangCount?: number;
  totalPiutangAktifMitraNonBuyer?: number; // Total piutang aktif Mitra Tani / Pelanggan / Karyawan (di luar Buyer HB)
  totalPiutangHasilBumiGlobal?: number;    // Khusus total piutang berjalan dari nota JHB (penjualan hasil bumi)
  totalUangMasukPenjualanHasilBumi?: number; // Total uang riil masuk dari penjualan hasil bumi (Tunai/Transfer + Pencairan/DP + Bayar Bon JHB)
  jumlahTrxMasukPenjualanHasilBumi?: number;
  daftarNotaNgunci?: NotaNgunciDetailItem[];
  items: RekapMitraItem[];
}

export interface RekapKaryawanItem {
  id: string;
  nik: string;
  nama: string;
  jabatan: string;
  divisi?: string;
  departemen: string;
  telepon: string;
  alamat: string;
  status: StatusAktif;
  fotoUrl?: string;
  riwayatDivisi?: RiwayatDivisiKaryawan[];
  divisiTerakhir: NamaDivisi;
  standarGajiPokok: number;
  tunjanganTetap: number;
  totalHariKerja: number;
  totalHakUpahHarian: number;      // Akumulasi seluruh upah harian tercatat
  totalUpahBelumDibayar: number;   // Status TERCATAT (hak upah berjalan)
  totalUpahSudahDibayar: number;   // Status SUDAH_DIBAYAR
  totalKasbonBarang: number;       // Kasbon barang toko dari kasir
  totalKasbonUang: number;         // Kasbon uang dari kasir
  totalBonKaryawan: number;        // Kasbon barang + kasbon uang
  totalTitipHasilPanen?: number;   // Saldo titip hasil panen sebagai Mitra
  totalGajiSudahDibayar?: number;  // Total slip gaji yang telah dibayar
  totalHakGabunganMitraKaryawan?: number; // totalUpahBelumDibayar + totalTitipHasilPanen
  saldoBersih: number;             // totalUpahBelumDibayar - totalBonKaryawan
  saldoBersihTerpaduMitra?: number; // (totalUpahBelumDibayar + totalTitipHasilPanen) - totalBonKaryawan
  posisiStatus: 'PERUSAHAAN_BERHUTANG_UPAH' | 'KARYAWAN_BERHUTANG_BON' | 'LUNAS_IMPAS';
  pekerjaanHarianTerakhir?: string;
  tanggalKerjaTerakhir?: string;
  idMitraTerkait: string;
}

export interface RekapMasterKaryawanSummary {
  totalKaryawan: number;
  totalHakUpahBelumDibayar: number;  // Total kewajiban upah perusahaan ke pekerja
  totalBonKaryawan: number;          // Total piutang kasbon karyawan
  saldoBersihPenggajian: number;     // Total upah belum dibayar - Total bon
  karyawanDenganUpahPendingCount: number;
  karyawanDenganBonCount: number;
  items: RekapKaryawanItem[];
}

export interface ItemMutasiUangTitipKaryawan {
  id: string;
  tanggal: string;
  jam: string;
  arah: 'TITIP_MASUK' | 'TITIP_KELUAR';
  kategori:
    | 'TITIP_SISA_GAJI_DANA'
    | 'PINJAMAN_DANA_KE_PT'
    | 'TITIP_HASIL_BUMI'
    | 'HUTANG_SUPPLIER'
    | 'AMBIL_UANG_TITIP'
    | 'KLIRING_POTONG_BON';
  judul: string;
  keterangan: string;
  metode: string;
  rekeningKode: string;
  nominalMasuk: number;
  nominalKeluar: number;
  saldoTitipSetelah: number;
  noReferensi?: string;
  createdAt?: string;
}

export interface RingkasanUangTitipKaryawan {
  totalTitipMasuk: number;
  totalTitipDicairkan: number;
  saldoTitipAktif: number;
  totalBonAktif: number;
  selisihTitipVsBon: number;
  totalHakUpahBelumCair: number;
  saldoBersihTerpadu: number;
}

export interface DetailHarianKaryawanResponse {
  karyawan: RekapKaryawanItem;
  logHarian: CatatanUpahHarian[];
  riwayatGaji: TransaksiPenggajian[];
  riwayatKasbonBarang: any[];
  riwayatKasbonUang: TransaksiKasbonUang[];
  riwayatBayarBon: TransaksiBayarBon[];
  riwayatUangTitip?: ItemMutasiUangTitipKaryawan[];
  ringkasanUangTitip?: RingkasanUangTitipKaryawan;
  rekeningTitipList?: RekeningTitipAuditSummary[];
}

export interface ItemRincianHarianPayroll {
  id: string;
  tanggal: string; // DD/MM/YYYY
  hariTanggal?: string;
  divisi: NamaDivisi;
  divisiKode?: string;
  item?: string;
  kuantiti?: number;
  harga?: number;
  jumlah?: number;
  ket?: 'BON' | 'LUNAS';
  catatan?: string;
  tugas: string;
  upahHarian: number;
  uangMakanLembur: number;
  totalUpah: number;
  status: 'TERCATAT' | 'SUDAH_DIBAYAR';
  refSlipGaji?: string;
  tanggalDibayar?: string;
  isSisaGajiTermin?: boolean;
  asalDariUpahHarian?: boolean;
}

export interface ItemDetailProdukBon {
  kodeProduk: string;
  namaProduk: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
}

export interface ItemBonBarangKaryawan {
  noPenjualan: string;
  tanggal: string;
  jam: string;
  totalNominal: number;
  sisaPiutang: number;
  statusPembayaran: 'BELUM_BAYAR' | 'LUNAS';
  keterangan: string;
  items: ItemDetailProdukBon[];
}

export interface ItemBonUangKaryawan {
  idTransaksi: string;
  tanggal: string;
  jam: string;
  nominal: number;
  sisaKasbon: number;
  keterangan: string;
  rekeningSumber: string;
  status: 'BELUM LUNAS' | 'SEBAGIAN' | 'LUNAS';
}

export interface RincianRekeningPencairanGaji {
  kodeRekening: string;
  namaRekening: string;
  nominal: number;
}

export interface ItemBonusRekapBulanan {
  id: string;
  slipNomor: string;
  idKaryawan: string;
  nikKaryawan: string;
  namaKaryawan: string;
  divisi: string;
  tanggal: string;
  jam: string;
  periodeBulan: string;
  jenisBonus: string;
  nominalBonus: number;
  potonganKasbon: number;
  gajiBersihDibayar: number;
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'SINKRON';
  rekeningSumber: string;
  namaRekeningSumber: string;
  keterangan?: string;
  status: 'SUDAH_CAIR';
  slip: TransaksiPenggajian;
}

export interface ItemRekapPayrollBulanan {
  idKaryawan: string;
  nik: string;
  nama: string;
  jabatan: string;
  departemen: string;
  divisiAktifSaatIni?: string;
  fotoUrl?: string;
  riwayatDivisi?: RiwayatDivisiKaryawan[];
  divisiUtama: NamaDivisi;
  daftarDivisiBekerja: NamaDivisi[];
  totalHariKerja: number;
  totalHariDalamBulan?: number;
  totalHariTidakMasuk?: number;
  totalUpahPokok: number;
  totalUangMakanLembur: number;
  totalGajiKotor: number;
  totalPotonganBon: number;
  totalGajiBersihDibayar: number;
  totalHakUpahPending: number;
  totalBonusBulanIni?: number;
  rincianBonusBulanIni?: ItemBonusRekapBulanan[];
  standarGajiPokok?: number;
  tunjanganTetap?: number;
  totalUpahBelumDibayarSemuaPeriode?: number;
  totalHariBelumDibayarSemuaPeriode?: number;
  totalSisaGajiTermin?: number;
  saldoTitipHasilPanenMitra?: number;
  slipTitipGajiTerbaru?: TransaksiPenggajian;
  totalPencairanCash?: number;
  totalPencairanTransfer?: number;
  rincianPencairanCash?: RincianRekeningPencairanGaji[];
  rincianPencairanTransfer?: RincianRekeningPencairanGaji[];
  idMitraTerkait?: string;
  sisaKasbonBarang: number;
  sisaKasbonUang: number;
  totalSisaBonKaryawan: number;
  saldoBersih: number; // totalHakUpahPending - totalSisaBonKaryawan
  posisiStatus: 'PERUSAHAAN_BERHUTANG_UPAH' | 'KARYAWAN_BERHUTANG_BON' | 'LUNAS_IMPAS';
  rincianHarian: ItemRincianHarianPayroll[];
  rincianBonBarang?: ItemBonBarangKaryawan[];
  rincianBonUang?: ItemBonUangKaryawan[];
}

export interface RekapPayrollBulananSummary {
  periodeBulan: string; // e.g. "September 2026"
  bulan: number;
  tahun: number;
  totalPekerja: number;
  totalHariKerja: number;
  totalGajiKotor: number;
  totalPotonganBon: number;
  totalGajiBersihDibayar: number;
  totalHakUpahPending: number;
  totalSisaBonKaryawan: number;
  totalPencairanCash?: number;
  totalPencairanTransfer?: number;
  totalBonusBulanIni?: number;
  daftarBonusBulanIni?: ItemBonusRekapBulanan[];
  items: ItemRekapPayrollBulanan[];
}

export interface ItemKategoriProduk {
  nama: string;
  deskripsi?: string;
  tanpaStok?: boolean; // true jika kategori produk tanpa stok fisik (seperti kategori Alat)
  createdAt?: string;
}

export const KATEGORI_ALAT_DEFAULT_DESC =
  'Sewa alat & jasa operasional tanpa stok fisik (contoh: Sewa Exca, Sewa Truck)';

export function isKategoriAlatNonStok(kategori?: string | null): boolean {
  const norm = String(kategori || '')
    .trim()
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .toUpperCase();
  if (!norm) return false;
  // ALAT PERTANIAN pada katalog merujuk ke material/barang fisik yang memiliki stok gudang
  if (norm === 'ALAT PERTANIAN') return false;
  return (
    norm === 'ALAT' ||
    norm === 'SEWA ALAT' ||
    norm === 'ALAT SEWA' ||
    norm === 'ALAT BERAT' ||
    norm === 'SEWA ALAT BERAT' ||
    norm === 'JASA SEWA' ||
    norm === 'SEWA JASA' ||
    norm === 'JASA'
  );
}

/**
 * Mengecek apakah suatu produk didefinisikan TANPA STOK (seperti Kategori Alat):
 * - Jika `item.tanpaStok` bernilai boolean eksplisit (`true` / `false`), ikuti nilai tersebut.
 * - Jika belum diset pada produk, cek apakah kategorinya bertanda `tanpaStok: true` di `kategoriList`
 *   atau termasuk kategori Alat/Jasa non-stok bawaan.
 */
export function isProdukTanpaStok(
  item?: { kategori?: string | null; tanpaStok?: boolean } | null,
  kategoriList?: Array<{ nama: string; tanpaStok?: boolean }> | null
): boolean {
  if (!item) return false;
  if (typeof item.tanpaStok === 'boolean') {
    return item.tanpaStok;
  }
  const katNorm = String(item.kategori || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
  if (kategoriList && katNorm) {
    const matchedKat = kategoriList.find(
      (k) => String(k.nama || '').trim().replace(/\s+/g, ' ').toUpperCase() === katNorm
    );
    if (matchedKat && typeof matchedKat.tanpaStok === 'boolean') {
      return matchedKat.tanpaStok;
    }
  }
  return isKategoriAlatNonStok(item.kategori);
}

/**
 * Mengecek apakah suatu produk toko terhubung langsung ke Stok Pembelian Hasil Bumi (misal: KOPI PREMIUM -> HB-01 KOPI).
 * Jika terhubung, penjualan produk ini di menu Penjualan otomatis memotong Stok Hasil Bumi komoditas terkait (bukan stok barang toko).
 */
export function getLinkedHasilBumiKode(
  item?: {
    kode?: string | null;
    nama?: string | null;
    namaProduk?: string | null;
    kategori?: string | null;
    sumberStokHasilBumiKode?: string | null;
  } | null
): string | undefined {
  if (!item) return undefined;
  const explicit = String(item.sumberStokHasilBumiKode || '').trim().toUpperCase();
  if (explicit) return explicit;

  const namaNorm = String(item.nama || item.namaProduk || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
  const katNorm = String(item.kategori || '').trim().toUpperCase();
  if (
    namaNorm === 'KOPI PREMIUM' &&
    (!katNorm || katNorm.includes('OKUSSA'))
  ) {
    return 'HB-01';
  }
  return undefined;
}

export const TANPA_DIVISI_VALUE = 'TANPA_DIVISI';

export function isTanpaDivisi(rawNama?: string | null): boolean {
  const norm = String(rawNama || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!norm) return false;
  const compact = norm.replace(/[^a-z0-9]/g, '');
  return (
    norm === '-' ||
    norm === 'tanpa_divisi' ||
    norm === 'tanpa divisi' ||
    norm === 'non_divisi' ||
    norm === 'non divisi' ||
    norm === 'tidak masuk divisi' ||
    norm === 'tidak masuk arus kas divisi' ||
    compact === 'tanpadivisi' ||
    compact === 'nondivisi' ||
    compact === 'tidakmasukdivisi' ||
    compact === 'rektanpadiv' ||
    compact === 'divtanpadiv'
  );
}

export function isExcludedFromDivisi(rawNama?: string | null): boolean {
  const norm = String(rawNama || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!norm) return false;
  const compact = norm.replace(/[^a-z0-9]/g, '');
  return (
    norm.includes('dp parabot') ||
    compact === 'dpparabot' ||
    compact === 'divdpparabo' ||
    compact === 'divdpparabot' ||
    compact === 'rekdpparabo' ||
    compact === 'rekdpparabot' ||
    compact === 'afiliasidpparabot'
  );
}

export const DAFTAR_ANAK_PERUSAHAAN_KARYAWAN: Array<{
  id: string;
  nama: string;
  kodeRekening: string;
  kodeSingkat: string;
  deskripsi: string;
}> = [
  {
    id: 'ANAK-DPPARABOT',
    nama: 'DP Parabot',
    kodeRekening: 'REK-DPPARABO',
    kodeSingkat: 'DP-PRB',
    deskripsi: 'Anak Perusahaan (Divisi Bayangan — Klasifikasi Karyawan, Non-Transaksi Divisi)',
  },
];

export function getAnakPerusahaanKaryawanOptions(
  rekeningList?: Array<{
    nama?: string;
    kode?: string;
    isAnakPerusahaan?: boolean;
    kategori?: string;
    status?: string;
  }>
): Array<{ nama: string; kodeRekening: string; kodeSingkat: string }> {
  const map = new Map<string, { nama: string; kodeRekening: string; kodeSingkat: string }>();
  for (const def of DAFTAR_ANAK_PERUSAHAAN_KARYAWAN) {
    map.set(def.nama.toLowerCase(), {
      nama: def.nama,
      kodeRekening: def.kodeRekening,
      kodeSingkat: def.kodeSingkat,
    });
  }
  for (const r of rekeningList || []) {
    if (r.status === 'NONAKTIF') continue;
    if (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO') {
      const nama = String(r.nama || '').trim();
      if (!nama) continue;
      const key = nama.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          nama,
          kodeRekening: r.kode || '',
          kodeSingkat: nama.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'ANAK',
        });
      }
    }
  }
  return Array.from(map.values());
}

export function isDivisiAnakPerusahaan(
  rawNama?: string | null,
  rekeningList?: Array<{
    nama?: string;
    kode?: string;
    isAnakPerusahaan?: boolean;
    kategori?: string;
  }>
): boolean {
  if (isExcludedFromDivisi(rawNama)) return true;
  const norm = String(rawNama || '').trim().toLowerCase();
  if (!norm) return false;
  return (rekeningList || []).some(
    (r) =>
      (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN') &&
      String(r.nama || '').trim().toLowerCase() === norm
  );
}

export interface Produk {
  kode: string;
  kategori: string;
  nama: string;
  satuan: string;
  hargaBeli: number; // HPP Modal / Harga Kulakan Terakhir
  hargaJual: number; // Sugesti Harga Jual Umum / Eceran
  hargaKhususRekanan?: number; // Sugesti Harga Khusus Mitra / Rekanan
  tanpaStok?: boolean; // true = Tanpa Stok (seperti Kategori Alat), false = Memerlukan Stok Gudang
  sumberStokHasilBumiKode?: string; // Opsional: Kode komoditas Stok Hasil Bumi (misal 'HB-01' untuk KOPI PREMIUM)
  status: StatusAktif;
}

export interface StokBarang {
  kode: string;
  namaProduk: string;
  satuan: string;
  kategori?: string;
  tanpaStok?: boolean;
  sumberStokHasilBumiKode?: string;
  stok: number;
  stokAwal?: number;
  keteranganStokAwal?: string;
  stokFisikTerakhir?: number;
  tanggalAuditTerakhir?: string;
  catatanAuditTerakhir?: string;
  minimum: number;
  updateTerakhir: string;
}

export interface StokHasilBumi {
  kode: string;
  nama: string;
  satuan: string;
  stok: number;
  hargaBeliStandar: number;
  updateTerakhir: string;
  isBelumPutusHarga?: boolean;
  keterangan?: string;
  // Rekap Stok Lama & Rata-rata Pembelian Sebelum Aplikasi
  stokAwal?: number;              // Saldo fisik gudang rekap manual lalu (Kg)
  modalAwalTotal?: number;        // Akumulasi modal uang keluar lama (Rp)
  rataRataModalAwal?: number;     // Rata-rata modal beli lama (Rp/Kg)
  keteranganStokAwal?: string;    // Catatan histori rekap manual lama
  tanggalInputStokAwal?: string;  // Tanggal pencatatan saldo awal
}

export interface ItemPenjualan {
  kodeProduk: string;
  namaProduk: string;
  satuan: string;
  qty: number;
  hargaBeli: number;      // Modal HPP per satuan saat transaksi
  hargaSugesti?: number;  // Harga yang disugestikan sistem sebelum nego
  harga: number;          // Harga deal / nego per satuan
  subtotal: number;       // qty * harga
  labaKotor?: number;     // (harga - hargaBeli) * qty
  sumberStokHasilBumiKode?: string; // Kode komoditas HB yang dipotong otomatis (mis. 'HB-01')
}

export interface TransaksiPenjualan {
  noPenjualan: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;
  namaMitra: string;
  tipePembeli?: 'UMUM' | 'REKANAN'; // Pelanggan Umum atau Mitra Rekanan
  divisi?: string;       // Divisi usaha terkait saat transaksi
  metode: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'KASBON' | 'SINKRON' | 'INTERNAL_PT' | 'PEMAKAIAN_PENGELUARAN';
  rekeningTujuan: string; // KAS01, bank, KAS01+BANK (SPLIT), BON01, SINKRON, INTERNAL_PT, PENGELUARAN
  // Split payment fields (sebagian Cash + sebagian Transfer)
  nominalTunai?: number;
  rekeningTujuanTunai?: string;
  nominalTransfer?: number;
  rekeningTujuanTransfer?: string;
  items: ItemPenjualan[];
  totalModalHpp?: number;  // Akumulasi modal HPP
  totalNominal: number;    // Akumulasi harga jual / omzet
  totalLabaKotor?: number; // totalNominal - totalModalHpp
  statusPembayaran: 'LUNAS' | 'BELUM_BAYAR';
  sisaPiutang: number;   // outstanding balance for KASBON
  // DP / Uang Muka opsional saat penjualan KASBON (sebagian dibayar Tunai/Transfer, sisanya masuk Kasbon)
  dpNominal?: number;
  dpMetode?: 'TUNAI' | 'TRANSFER';
  dpRekeningTujuan?: string; // KAS01 atau kode rekening bank/titip penerima DP
  idBayarBonDp?: string;     // ID transaksi BayarBon otomatis untuk DP ini
  isNotaNgunci?: boolean;
  tanggalNgunci?: string;
  catatanNgunci?: string;
  // Aliran pemakaian stok gudang ke pencatatan Pengeluaran (mis. Solar)
  kategoriPengeluaran?: string;
  idPengeluaranTerkait?: string;
  idInventaris?: string;
  // Potongan Uang Jalan / Biaya Operasional yang dibayar langsung customer ke sopir/operator
  // (mis. Sewa Truck 8 jt, customer bayar 4,5 jt langsung ke sopir -> masuk kas/bank fisik 3,5 jt + otomatis Pengeluaran Non-Kas 4,5 jt)
  potonganUangJalan?: number;
  penerimaUangJalan?: string;
  kategoriUangJalan?: string;
  idPengeluaranUangJalan?: string;
  // Relasi otomatis pemotongan Stok Hasil Bumi (mis. Penjualan Okussa KOPI PREMIUM -> potong HB-01 KOPI)
  linkedPenjualanHasilBumiIds?: string[];
  // Pembukuan Nota Silang (Utama: Mitra ⇄ Anak Perusahaan seperti DP Parabot | Bayar Lunas Masuk Kas PT | Opsi: Sesama Mitra)
  isNotaSilang?: boolean;
  modeNotaSilang?: ModeNotaSilang;
  idMitraAnakPerusahaan?: string;
  namaAnakPerusahaan?: string;
  noNotaToko?: string;
  fotoNota?: string;
  attachment_url?: string;
  keterangan: string;
  createdAt: string;
}

export interface ItemPembelianBarang {
  kodeProduk: string;
  namaProduk: string;
  satuan: string;
  qty: number;
  hargaBeliSatuan: number; // Harga beli kulakan baru
  subtotal: number;
  stokSebelum?: number;
  stokSetelah?: number;
}

export interface TransaksiPembelianBarang {
  noPembelian: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;       // Supplier
  namaMitra: string;
  isDistributorManual?: boolean;
  namaDistributorManual?: string;
  noFakturSupplier?: string;
  fotoNota?: string;     // Base64 data URL / image link of invoice or physical receipt
  attachment_url?: string;
  divisi?: string;       // Divisi usaha terkait saat kulakan
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'HUTANG' | 'SINKRON';
  rekeningSumber: string; // KAS01 for TUNAI, bank for TRANSFER, TIT01 for HUTANG, SINKRON for non-cash sync
  items: ItemPembelianBarang[];
  totalNominal: number;
  status: 'LUNAS' | 'HUTANG_BELUM_LUNAS';
  isSewaJasaMitra?: boolean;        // true jika hutang berasal dari Sewa Truck / Jasa dari Mitra di menu Pengeluaran
  isBonTokoMitra?: boolean;         // true jika hutang berasal dari Bon Toko / Bengkel Mitra (belum dibayar) di menu Pengeluaran
  idPengeluaranTerkait?: string;    // ID TransaksiPengeluaran (EXP...) terkait agar zero double-counting & sinkron edit/hapus
  keterangan: string;
  createdAt: string;
}

export interface LabaRugiProdukItem {
  kodeProduk: string;
  namaProduk: string;
  satuan: string;
  kategori: string;
  totalQtyTerjual: number;
  totalOmzet: number;
  totalHppModal: number;
  totalLabaKotor: number;
  persentaseMargin: number;
  stokSaatIni: number;
  hargaBeliSaatIni: number;
  hargaJualSugesti: number;
  hargaKhususRekanan?: number;
}

export interface LabaRugiDivisiTransaksiRingkas {
  id: string;
  tanggal: string;
  jam: string;
  arus?: 'MASUK' | 'KELUAR';
  kategori:
    | 'PENJUALAN'
    | 'PELUNASAN_PIUTANG'
    | 'MODAL_PEMBELIAN'
    | 'BEBAN_PENGELUARAN'
    | 'GAJI_UPAH';
  keterangan: string;
  pihakTerkait?: string;
  metode?: string;
  nominal: number;
  hppModal?: number;
  labaKotor?: number;
}

export interface LabaRugiDivisiItem {
  idDivisi: string;
  divisi: string;
  kodeRekening: string;
  namaRekening: string;
  penanggungJawab?: string;
  deskripsi?: string;
  logoUrl?: string;
  // Ringkasan Utama Laba Rugi Divisi: Uang Masuk (+), Uang Keluar (-), Laba / Rugi
  uangMasuk: number;
  uangKeluar: number;
  jumlahTransaksiMasuk: number;
  jumlahTransaksiKeluar: number;
  // Detail Pendukung (tetap disediakan untuk kompatibilitas)
  omzetPenjualanToko: number;
  omzetPenjualanHasilBumi: number;
  totalOmzetPenjualan: number;
  penjualanKasMasuk: number;
  piutangPenjualanAktif: number;
  jumlahNotaPenjualan: number;
  modalPembelianBarang: number;
  modalPembelianHasilBumi: number;
  totalModalPembelian: number;
  pembelianKasKeluar: number;
  modalTerpakaiHpp: number;
  sisaModalStokBerjalan: number;
  jumlahNotaPembelian: number;
  labaKotorDagang: number;
  marginKotorPersen: number;
  biayaPengeluaranOperasional: number;
  biayaGajiKaryawan: number;
  totalBebanPengeluaran: number;
  jumlahTransaksiPengeluaran: number;
  labaRugiBersih: number;
  marginBersihPersen: number;
  saldoNilaiBerjalanDivisi: number;
  saldoKasTunaiDivisi: number;
  rincianTransaksi: LabaRugiDivisiTransaksiRingkas[];
}

export interface LabaRugiDivisiSummary {
  periode: string;
  totalDivisi: number;
  totalUangMasukSemuaDivisi: number;
  totalUangKeluarSemuaDivisi: number;
  totalOmzetSemuaDivisi: number;
  totalModalPembelianSemuaDivisi: number;
  totalModalTerpakaiHppSemuaDivisi: number;
  totalSisaModalStokBerjalanSemuaDivisi: number;
  totalLabaKotorSemuaDivisi: number;
  totalPengeluaranOperasionalSemuaDivisi: number;
  totalGajiSemuaDivisi: number;
  totalBebanPengeluaranSemuaDivisi: number;
  totalLabaRugiBersihSemuaDivisi: number;
  marginBersihRataRata: number;
  divisiTeruntung: string;
  items: LabaRugiDivisiItem[];
}

export interface LabaRugiSummary {
  periode: string;
  totalPenjualanTransaksi: number;
  totalOmzet: number;
  totalHppModal: number;
  totalLabaKotor: number;
  persentaseMarginRataRata: number;
  produkTerlaris: string;
  totalPembelianBarangMasuk: number;
  items: LabaRugiProdukItem[];
  perDivisi?: LabaRugiDivisiSummary;
}

export interface TransaksiPembelianHasilBumi {
  noPembelian: string;
  batchId?: string;      // ID gabungan keranjang multi-komoditas 1 petani
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;
  namaMitra: string;
  komoditasKode: string;
  komoditasNama: string;
  beratKotor: number;    // Kg
  potonganRafaksi: number; // %
  beratBersih: number;   // Kg
  hargaPerKg: number;
  totalNominal: number;
  divisi?: string;       // Divisi usaha terkait saat pembelian hasil bumi (otomatis Gudang Wijaya Agro)
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'TITIP' | 'SINKRON';
  rekeningSumber: string; // KAS01 for TUNAI, bank for TRANSFER, KAS01+BANK for SPLIT, TIT01 for TITIP, SINKRON for non-cash sync
  // Split payment fields (sebagian Cash + sebagian Transfer)
  nominalTunai?: number;
  rekeningSumberTunai?: string;
  nominalTransfer?: number;
  rekeningSumberTransfer?: string;
  status: 'LUNAS' | 'BELUM_DIAMBIL' | 'TITIP' | 'BELUM_PUTUS_HARGA';
  isBelumPutusHarga?: boolean;
  isTitipNonFisik?: boolean; // True jika kopi titip lama yang barang fisiknya sudah tidak ada di gudang (tidak menambah stok fisik gudang)
  statusHarga?: 'HARGA_PUTUS' | 'BELUM_PUTUS_HARGA';
  tanggalPutusHarga?: string;
  fotoNota?: string;     // Base64 data URL / image link of weighing receipt or physical slip
  fotoNotaList?: string[]; // Multiple photos of physical slips / notes
  attachment_url?: string;
  driveFileUrl?: string; // Link URL ke Google Drive bukti nota fisik
  driveFileId?: string;  // Google Drive File ID
  driveFolderPath?: string; // e.g. NOTA LALU / HUTANG NOTA LAMA
  driveFileList?: Array<{ url: string; id: string; folderPath: string }>; // Multiple Drive files
  isNotaLalu?: boolean;  // Menandai transaksi titipan panen / saldo titip masa lalu
  noNotaLalu?: string;   // Nomor dokumen fisik / faktur nota lalu manual
  tanggalNotaLalu?: string;
  // Metadata Nota Silang pada sisi Anak Perusahaan (mis. DP Parabot) atau Sesama Mitra Penyedia
  isNotaSilang?: boolean;
  modeNotaSilang?: ModeNotaSilang;
  idNotaSilangRef?: string;
  idMitraPengambil?: string;
  namaMitraPengambil?: string;
  noNotaToko?: string;
  itemsNotaSilang?: Array<{ namaBarang: string; qty: number; satuan?: string; harga: number; subtotal: number }>;
  keterangan: string;
  createdAt: string;
}

export type ModeNotaSilang =
  | 'ANAK_PERUSAHAAN'
  | 'BAYAR_LUNAS_KAS_PT'
  | 'PROYEK_BERSAMA'
  | 'SESAMA_MITRA';

export interface NotaSilangItemInput {
  namaBarang: string;
  qty: number;
  satuan?: string;
  harga: number;
  markup?: number;
}

export interface NotaSilangRecordSummary {
  noNotaSilang: string;
  noRefAnakPerusahaan: string;
  modeNotaSilang?: ModeNotaSilang;
  statusProyek?: 'BON_PROYEK' | 'LUNAS_SINKRON';
  metodeBayarKasPt?: 'TUNAI' | 'TRANSFER';
  rekeningTujuanKasPt?: string;
  rekeningTujuanNama?: string;
  tanggal: string;
  jam: string;
  idMitra: string;
  namaMitra: string;
  idMitraAnakPerusahaan: string;
  namaAnakPerusahaan: string;
  noNotaToko?: string;
  items: Array<{ namaBarang: string; qty: number; satuan: string; harga: number; subtotal: number }>;
  totalNominal: number;
  sisaPiutangMitra: number;
  statusPiutangMitra: 'LUNAS' | 'BELUM_BAYAR';
  keterangan: string;
  fotoNota?: string;
  createdAt: string;
}

export interface TransaksiPenjualanHasilBumi {
  noPenjualan: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;       // 'UMUM' atau ID Mitra (Pabrik / Eksportir / Bandar)
  namaMitra: string;
  komoditasKode: string;
  komoditasNama: string;
  beratKotor: number;    // Kg
  potonganRafaksi: number; // %
  beratBersih: number;   // Kg keluar dari gudang
  tonaseAkhir?: number;  // Kg timbangan akhir pabrik/pembeli saat putus harga / terima barang
  susutPerjalananKg?: number; // Selisih berat muat awal - tonase akhir (Kg; positif = susut)
  modalRataRataPerKg: number; // HPP modal rata-rata beli gudang saat transaksi (Rp/Kg)
  totalModalHpp: number; // beratBersih * modalRataRataPerKg
  nilaiModalPengurangStok?: number; // Nilai pengurang stok menggunakan harga rata-rata pembelian
  hargaJualPerKg: number; // Harga jual deal per Kg (atau acuan modal rata-rata saat belum putus harga)
  totalNominal: number;  // Omzet penjualan langsung (0 jika BELUM_PUTUS_HARGA karena uang masuk dicatat lewat menu Uang Masuk)
  labaKotor: number;     // Realisasi selisih terhadap modal HPP
  divisi?: string;       // Divisi usaha terkait saat penjualan hasil bumi
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'PIUTANG' | 'BELUM_PUTUS_HARGA' | 'SINKRON';
  rekeningTujuan: string; // KAS01, bank, KAS01+BANK (SPLIT), BON01, SINKRON, atau MENUNGGU_UANG_MASUK
  // Split payment fields (sebagian Cash + sebagian Transfer)
  nominalTunai?: number;
  rekeningTujuanTunai?: string;
  nominalTransfer?: number;
  rekeningTujuanTransfer?: string;
  statusPembayaran: 'LUNAS' | 'BELUM_BAYAR' | 'MENUNGGU_UANG_MASUK';
  sisaPiutang: number;
  isBelumPutusHargaJual?: boolean;
  selisihTimbangMuatKg?: number; // Jika berat muat melebihi stok buku gudang (contoh: Stok 3.064,1 Kg -> Muat 3.094,0 Kg -> Selisih 29,9 Kg)
  isHabisMuatSusut?: boolean;    // true jika gudang dikuras habis saat muat & sisa selisih masuk ke SUSUT
  beratSusutKg?: number;         // Tonase susut (kurang muat) saat kloter muat ditutup habis / sisa fisik < buku
  sisaFisikAktualKg?: number;    // Opsional: sisa fisik riil yang masih ada di gudang tepat setelah muat (contoh: 750 Kg saat buku minus/lebih muat)
  biarkanStokMinus?: boolean;    // true jika stok buku dibiarkan minus (tidak dipaksa jadi 0 Kg)
  selisihLebihMuatKg?: number;   // Selisih lebih muat / surplus fisik (+Kg) vs stok buku (indikasi barang masuk dari grade/komoditas lain)
  nominalUangMasukTerkumpul?: number; // Akumulasi uang hasil penjualan yang sudah masuk lewat menu Uang Masuk
  statusUangMasuk?: 'BELUM_MASUK' | 'SEBAGIAN' | 'LUNAS';
  idUangMasukList?: string[];
  isNotaNgunci?: boolean;
  tanggalNgunci?: string;
  catatanNgunci?: string;
  noSuratJalan?: string; // Nomor DO / Surat Jalan / Plat Truk
  rekapCtrId?: string; // Opsional: ID kontrak di Rekap CTR (khusus penjualan masuk kuota kontrak ekspor)
  rekapCtrNoUrut?: number; // Opsional: Nomor urut kontrak CTR terkait
  rekapCtrNoKontrak?: string; // Opsional: Nomor / kode kontrak resmi CTR terkait
  basisCtr?: number; // Opsional: Harga basis buyer untuk CTR & Invoice Surat Jalan (tidak mengubah HPP rata-rata stok)
  rendemenCtr?: number; // Opsional: Rendemen (%) untuk CTR & Invoice Surat Jalan (default 100%)
  stokGudangSebelum: number;
  stokGudangSetelah: number;
  // Flag khusus untuk pemotongan stok HB otomatis dari Penjualan Okussa (misal KOPI PREMIUM -> HB-01 KOPI)
  // Nominal & kas dicatat pada TransaksiPenjualan induk agar tidak terjadi double-counting keuangan
  isAutoPotongDariPenjualanToko?: boolean;
  noPenjualanTokoTerkait?: string;
  keterangan: string;
  fotoNota?: string;
  attachment_url?: string;
  createdAt: string;
}

export interface RingkasanKomoditasBulananItem {
  kode: string;
  nama: string;
  satuan: string;
  isBelumPutusHarga?: boolean;
  // Posisi pada Bulan & Tahun Terpilih
  stokAwalBulanKg: number;
  masukBulanIniKg: number;
  masukBulanIniNominal: number;
  rataHargaBeliBulanIni: number;
  notaBeliBulanIniCount: number;
  terjualBulanIniKg: number;
  terjualBulanIniOmzet: number;
  rataHargaJualBulanIni: number;
  labaBulanIni: number;
  notaJualBulanIniCount: number;
  stokAkhirBulanKg: number;
  // Posisi Realtime di Gudang Saat Ini
  readyGudangSaatIniKg: number;
  rataRataModalGudangPerKg: number;
  nilaiModalReadyGudang: number;
  // Akumulasi Keseluruhan
  totalMasukKumulatifKg: number;
  totalTerjualKumulatifKg: number;
}

export interface RingkasanBulanHasilBumiItem {
  bulan: number; // 1..12
  tahun: number;
  namaBulan: string;
  namaBulanSingkat: string;
  stokAwalKg: number;
  masukKg: number;
  masukNominal: number;
  notaBeliCount: number;
  terjualKg: number;
  terjualOmzet: number;
  terjualLaba: number;
  notaJualCount: number;
  stokAkhirKg: number;
  isCurrentMonth: boolean;
}

export interface RingkasanStokHasilBumiBulananResponse {
  bulan: number;
  tahun: number;
  periodeLabel: string;
  kodeKomoditasFilter: string; // 'ALL' atau kode komoditas
  daftarTahunTersedia: number[];
  // Posisi Ready Gudang Aktual Saat Ini
  totalReadyGudangKg: number;
  totalNilaiModalReadyGudang: number;
  jumlahKomoditasReady: number;
  totalMasukKumulatifKg: number;
  totalTerjualKumulatifKg: number;
  // Ringkasan Periode Bulan Terpilih
  stokAwalBulanKg: number;
  masukBulanIniKg: number;
  masukBulanIniNominal: number;
  jumlahNotaBeliBulanIni: number;
  terjualBulanIniKg: number;
  terjualBulanIniOmzet: number;
  terjualBulanIniModal: number;
  terjualBulanIniLaba: number;
  jumlahNotaJualBulanIni: number;
  stokAkhirBulanKg: number;
  // Rincian
  komoditasItems: RingkasanKomoditasBulananItem[];
  rekapPerBulanTahunIni: RingkasanBulanHasilBumiItem[];
}

export interface TransaksiKasbonUang {
  idTransaksi: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;
  namaMitra: string;
  jenisTransaksi: 'KASBON UANG';
  metode: 'TUNAI' | 'TRANSFER' | 'SINKRON';
  rekeningSumber: string; // KAS01, chosen bank, or SINKRON
  nominal: number;
  sisaKasbon: number;
  keterangan: string;
  status: 'BELUM LUNAS' | 'SEBAGIAN' | 'LUNAS';
  fotoNota?: string;     // Capture foto detail fisik nota lalu / slip kasbon manual
  fotoNotaList?: string[]; // Multiple photos of physical slips / notes
  attachment_url?: string;
  driveFileUrl?: string; // Link URL ke Google Drive bukti nota fisik
  driveFileId?: string;  // Google Drive File ID
  driveFolderPath?: string; // e.g. NOTA LALU / PIUTANG NOTA LAMA
  driveFileList?: Array<{ url: string; id: string; folderPath: string }>; // Multiple Drive files
  isNotaLalu?: boolean;  // Menandai piutang barang / bon masa lalu bertahun-tahun
  noNotaLalu?: string;   // Nomor nota manual lama
  tanggalNotaLalu?: string;
  rincianBarangNotaLalu?: string;
  isNotaNgunci?: boolean; // Status NOTA NGUNCI (piutang macet / tidak ada respon & kepastian bayar)
  tanggalNgunci?: string;
  catatanNgunci?: string;
  createdAt: string;
}

export interface AlokasiPembayaranBon {
  jenis: 'KASBON_BARANG' | 'KASBON_UANG';
  refId: string;
  nominalSebelum: number;
  nominalDibayar: number;
  nominalSisa: number;
  isNotaNgunci?: boolean;
  itemAlokasi?: Array<{ itemIndex: number; nominalDibayar: number }>;
}

export interface TransaksiBayarBon {
  idTransaksi: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;
  namaMitra: string;
  totalBonSebelum: number;
  totalBonAwalKotor?: number;
  nominalPotongTitipanOtomatis?: number;
  nominalBayar: number;
  sisaBonSetelah: number;
  idNotaTarget?: string;
  sisaNotaNgunciSebelum?: number;
  nominalPengurangNotaNgunci?: number;
  sisaNotaNgunciSetelah?: number;
  metode: 'TUNAI' | 'TRANSFER' | 'SINKRON' | 'KOMPENSASI_TITIP' | 'POTONG_GAJI';
  rekeningTujuan: string; // KAS01, chosen bank, SINKRON, KOMPENSASI_TITIP, or POTONG_GAJI
  isKompensasiTitipan?: boolean;
  isPotongGaji?: boolean;
  isSuratJalanPotongBon?: boolean;
  isDpPenjualan?: boolean;
  noPenjualanTerkait?: string;
  alokasi: AlokasiPembayaranBon[];
  keterangan: string;
  fotoBukti?: string;
  fotoNota?: string;
  attachment_url?: string;
  createdAt: string;
}

export interface TransaksiTransferRekening {
  noTransfer: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  rekeningSumber: string;
  rekeningTujuan: string;
  nominal: number;
  keterangan: string;
  status: 'BERHASIL';
  idMitraTerkait?: string;
  namaMitraTerkait?: string;
  idKaryawanTerkait?: string;
  namaKaryawanTerkait?: string;
  tipeMutasiAfiliasi?:
    | 'SIMPAN_KE_ANAK_PERUSAHAAN'
    | 'TARIK_DARI_ANAK_PERUSAHAAN'
    | 'ANTAR_ANAK_PERUSAHAAN'
    | 'TITIP_UANG_KARYAWAN'
    | 'KEMBALIKAN_TITIP_KARYAWAN'
    | 'ANTAR_REKENING_TITIP';
  createdAt: string;
}

export type SumberPerubahanSaldo =
  | 'UBAH_SALDO'
  | 'EDIT_REKENING'
  | 'RESET_KASIR'
  | 'CASH_OPNAME'
  | 'TUTUP_BUKU_REKENING';

export interface AuditLog {
  id: string;
  timestamp: string;     // ISO string
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  user: string;
  jenisTransaksi: 'CREATE' | 'UPDATE' | 'PAYMENT' | 'TRANSFER' | 'VOID' | 'PAYROLL';
  idTransaksi: string;
  detail: string;
  nominal: number;
  rekeningTerkait?: string;
  saldoSebelum?: number;
  saldoSesudah?: number;
  selisihSaldo?: number;
  saldoAwalSebelum?: number;
  saldoAwalSesudah?: number;
  alasanPenyesuaian?: string;
  sumberPerubahanSaldo?: SumberPerubahanSaldo;
}

export interface RiwayatUbahSaldoItem {
  id: string;
  timestamp: string;
  tanggal: string;
  jam: string;
  user: string;
  kodeRekening: string;
  namaRekening: string;
  saldoSebelum: number | null;
  saldoSesudah: number | null;
  selisih: number;
  saldoAwalSebelum?: number;
  saldoAwalSesudah?: number;
  alasan: string;
  detail: string;
  sumber: SumberPerubahanSaldo;
}

export interface RiwayatUbahSaldoResponse {
  items: RiwayatUbahSaldoItem[];
  summary: {
    totalPerubahan: number;
    countNaik: number;
    totalNaik: number;
    countTurun: number;
    totalTurun: number;
    netSelisih: number;
    kas01Count: number;
    kas01NetSelisih: number;
    oldestAuditLogTanggal?: string;
    oldestRiwayatTanggal?: string;
  };
}

export interface TutupBukuRekeningItem {
  id: string;
  periodeKey: string;               // e.g. '2026-12'
  periodeLabel: string;             // e.g. 'Awal Desember 2026 (Cut-off 01/12/2026)'
  kodeRekening: string;
  namaRekening: string;
  tanggalMulaiLama?: string;        // ledgerStartDate sebelumnya
  tanggalMulaiBaru: string;         // ledgerStartDate baru (DD/MM/YYYY)
  saldoAwalLama: number;
  saldoAwalBaru: number;
  saldoSistemSebelum: number;
  saldoHitungMutasiPeriode: number;
  saldoSistemSesudah: number;
  selisihSebelum: number;
  selisihSesudah: number;
  modePenyesuaian: 'IKUT_HITUNG_MUTASI' | 'PERTAHANKAN_SALDO_SISTEM';
  catatan?: string;
  dibuatOleh: string;
  createdAt: string;
  tanggalDibuat: string;
  jamDibuat: string;
}

export interface Karyawan {
  id: string;              // e.g. "KRY-001"
  nik: string;             // e.g. "KRY-001"
  nama: string;
  jabatan: string;         // e.g. "Staff Gudang", "Supir", "Kasir Toko"
  divisi?: string;         // Divisi ERP Wijaya Agro
  departemen: string;      // Divisi / Departemen operasional
  gajiPokok?: number;      // Standar gaji (opsional/fleksibel per penugasan harian)
  tunjanganTetap: number;  // Tunjangan tetap bulanan
  telepon: string;
  alamat: string;
  tanggalMasuk: string;    // DD/MM/YYYY
  status: StatusAktif;
  idMitraTerkait: string;  // ID mitra di tabel Mitra (role: KARYAWAN) agar otomatis bisa transaksi kasbon
  rekeningGajiKode?: string; // e.g. "REK-GAJI-KRY001" (Buku rekening gaji karyawan)
  namaBank?: string;       // e.g. "BCA", "BRI", "Mandiri", "BNI"
  noRekeningBank?: string; // No rekening karyawan untuk transfer
  atasNamaRekening?: string; // Nama pemilik rekening bank
  fotoUrl?: string;        // Foto profil karyawan (Data URL terkompresi / URL)
  riwayatDivisi?: RiwayatDivisiKaryawan[]; // Riwayat mutasi / upgrade divisi & jabatan lintas bulan
  catatan?: string;
}

export interface CatatanUpahHarian {
  id: string;              // e.g. "UPH-260924-001"
  tanggalKerja: string;    // DD/MM/YYYY
  hariTanggal?: string;    // e.g. "SELASA 01 SEP", "RABU 2 SEP", "KAMIS 3 SEP"
  idKaryawan: string;
  nikKaryawan: string;
  namaKaryawan: string;
  jabatan: string;
  divisi: NamaDivisi;      // Divisi penugasan hari ini
  divisiKode?: string;     // e.g. "WIJAYA TRANS", "GWA", "CV WA", "PTWAP", "WIJAYA KARYA", "OKUSSA"
  kategori?: string;       // Default "KELUAR"
  rekening?: string;       // Default "HUTANG"
  jenisDana?: string;      // Default "GAJI"
  item?: string;           // e.g. "KERJA GUDANG", "SURJAL", "DRIVER TRUK", "LEMBUR", "BONGKAR BARANG", "BONGKAR PUPUK", "NGEBAL", "JALAN", "JAJAN"
  kuantiti?: number;       // e.g. 1, 2, 0.5, 0
  harga?: number;          // e.g. 140000, 100000, 75000, 50000, 800000
  jumlah?: number;         // kuantiti * harga
  ket?: 'BON' | 'LUNAS';   // Status pengakuan di lembar keuangan: BON (oranye) / LUNAS (biru)
  catatan?: string;        // e.g. "SAKIT", "LIBUR", "CUTI", "ROSTING", "NGIPAS", "PLUS LEMBUR", "NGEPAK BKF", "ARYA MIN", "MBL ARYA"
  noInv?: string;
  alamat?: string;
  noTelp?: string;
  upahHarian: number;      // Nominal upah harian pokok
  uangMakanLembur: number; // Tunjangan makan/lembur/bonus
  totalUpahHarian: number; // upahHarian + uangMakanLembur (sama dengan jumlah)
  keterangan?: string;
  status: 'TERCATAT' | 'SUDAH_DIBAYAR'; // TERCATAT = akumulasi berjalan di rekening karyawan, SUDAH_DIBAYAR = sudah di-settle di tgl 1
  idPayrollSettlement?: string; // ID transaksi penggajian bulanan saat dicairkan
  tanggalDibayar?: string;
  // Penanda khusus jika baris ini merupakan Sisa Gaji Belum Cair dari pencairan bertahap (Termin 1 -> Termin 2, dst.)
  isSisaGajiTermin?: boolean;
  asalDariUpahHarian?: boolean; // true jika berasal dari catatan upah harian yang sudah dibebankan ke divisi
  isBulanSebelumnya?: boolean;  // true jika berasal dari slip gaji bulan sebelumnya (non-beban divisi bulan berjalan)
  idPayrollAsal?: string;       // ID slip penggajian termin sebelumnya
  slipNomorAsal?: string;       // Nomor slip penggajian termin sebelumnya
  createdAt: string;
}

export type NamaDivisi =
  | 'Gudang Wijaya Agro'
  | 'Wijaya Karya'
  | 'Wijaya Transport'
  | 'CV Wijaya Agro'
  | 'PT Wijaya Agro Perkasa'
  | 'Okussa';

export const DEFAULT_PT_LOGO_URL = '/assets/aistudio/unnamed_cbf747dc.jpg';

export interface ItemDivisi {
  id: string;
  nama: string;
  kodeRekening: string;
  penanggungJawab?: string;
  deskripsi?: string;
  logoUrl?: string;
  isCustom?: boolean;
}

export const DAFTAR_DIVISI: Array<{
  id: string;
  nama: NamaDivisi;
  kodeRekening: string;
  penanggungJawab: string;
  deskripsi: string;
  logoUrl?: string;
}> = [
  {
    id: 'DIV-GWA',
    nama: 'Gudang Wijaya Agro',
    kodeRekening: 'REK-GWA',
    penanggungJawab: 'Koordinator Gudang & Sortasi',
    deskripsi: 'Unit penampungan, pengeringan, sortasi gabah & pergudangan saprotan.',
  },
  {
    id: 'DIV-WK',
    nama: 'Wijaya Karya',
    kodeRekening: 'REK-WK',
    penanggungJawab: 'Pelaksana Proyek & Bengkel',
    deskripsi: 'Pekerjaan konstruksi, perbaikan infrastruktur pabrik, dryer & mesin.',
  },
  {
    id: 'DIV-WT',
    nama: 'Wijaya Transport',
    kodeRekening: 'REK-WT',
    penanggungJawab: 'Kepala Operasional Logistik Truk',
    deskripsi: 'Armada angkutan truk komoditas hasil bumi & ekspedisi pupuk/benih.',
  },
  {
    id: 'DIV-CVA',
    nama: 'CV Wijaya Agro',
    kodeRekening: 'REK-CVA',
    penanggungJawab: 'Manajer Operasional CV',
    deskripsi: 'Entitas perdagangan lokal saprotan kios mitra & suplai tani daerah.',
  },
  {
    id: 'DIV-WAP',
    nama: 'PT Wijaya Agro Perkasa',
    kodeRekening: 'REK-WAP',
    penanggungJawab: 'General Manager Holding WAP',
    deskripsi: 'Perusahaan induk pengolahan gabah skala besar & kemitraan nasional.',
    logoUrl: DEFAULT_PT_LOGO_URL,
  },
  {
    id: 'DIV-OKU',
    nama: 'Okussa',
    kodeRekening: 'REK-OKU',
    penanggungJawab: 'Koordinator Brand & Distribusi Okussa',
    deskripsi: 'Unit bisnis komoditas & produk beras kemasan premium Okussa.',
  },
];

/**
 * Mengubah nama divisi menjadi kode singkat kanonik (contoh: "Wijaya Transport" -> "WT",
 * "Wijaya Karya" -> "WK", "Gudang Wijaya Agro" -> "GWA", "Tanpa Divisi" -> "NON-DIV").
 */
export function resolveDivisiKode(
  divisi?: string | null,
  divisiMaster?: Array<{ nama?: string; kodeRekening?: string }>
): string {
  const clean = (divisi || '').trim();
  if (!clean) return 'GWA';
  if (isTanpaDivisi(clean)) return 'NON-DIV';
  if (isExcludedFromDivisi(clean)) return 'DP-PRB';

  const lower = clean.toLowerCase();
  const builtIn = DAFTAR_DIVISI.find((d) => d.nama.toLowerCase() === lower);
  if (builtIn) return builtIn.kodeRekening.replace(/^REK-/i, '');

  const custom = (divisiMaster || []).find((d) => (d.nama || '').trim().toLowerCase() === lower);
  if (custom?.kodeRekening) return custom.kodeRekening.replace(/^REK-/i, '');

  if (lower.includes('wijaya transport') || lower.includes('wijaya trans')) return 'WT';
  if (lower.includes('wijaya karya')) return 'WK';
  if (lower.includes('gudang wijaya agro')) return 'GWA';
  if (lower.includes('cv wijaya agro')) return 'CVA';
  if (lower.includes('pt wijaya agro') || lower.includes('perkasa')) return 'WAP';
  if (lower.includes('okussa')) return 'OKU';

  return clean.toUpperCase().slice(0, 12);
}

export interface TransaksiPenggajian {
  id: string;              // e.g. "GAJI-260923-001"
  slipNomor: string;       // e.g. "SLIP/WA/2026/09/001"
  tanggal: string;         // DD/MM/YYYY
  jam: string;             // HH:mm:ss
  tanggalKerja?: string;   // DD/MM/YYYY
  idKaryawan: string;
  nikKaryawan: string;
  namaKaryawan: string;
  jabatan: string;
  departemen: string;
  divisi: string;          // Divisi utama / penugasan (atau TANPA_DIVISI)
  tipeGaji: 'HARIAN' | 'BULANAN' | 'BONUS';
  isBonusKaryawan?: boolean;
  jenisBonus?: string;
  periodeBulan: string;    // e.g. "Harian - 24/09/2026" atau "September 2026"
  gajiPokok: number;       // Nominal upah harian / akumulasi pokok
  tunjangan: number;
  bonus: number;           // Uang makan / lembur / bonus
  totalGajiKotor: number;
  totalKasbonAwal: number;
  persentasePotongKasbon: number; // e.g. 100, 50, 25, 0 atau persentase kustom
  potonganKasbon: number;
  sisaKasbonAkhir: number;
  hakGajiSetelahPotongBon?: number; // (totalGajiKotor + nominalPakaiTitipan) - potonganKasbon
  saldoTitipAwal?: number;          // Saldo uang titip karyawan sebelum pencairan gaji ini
  nominalPakaiTitipan?: number;     // Nominal saldo uang titip sebelumnya yang digabungkan/ditarik pada pencairan ini
  idPencairanTitipTerkait?: string; // ID record pencairanTitipan (CTI...) untuk penarikan saldo titipan di slip ini
  nominalDititipkan?: number;       // Nominal sisa gaji yang dititipkan ke Saldo Titipan karyawan/mitra
  saldoTitipAkhir?: number;         // Saldo uang titip karyawan setelah pencairan gaji ini
  idTitipanGajiTerkait?: string;    // ID record pembelianHasilBumi (TTG...) untuk saldo titipan sisa gaji
  // Pencairan Gaji Bertahap (Termin 1, Termin 2, dst. — sisa tetap berstatus Sisa Gaji Belum Cair, bukan Uang Titip)
  totalGajiKotorAsal?: number;      // Total gaji kotor sebelum sisa belum cair dipindahkan ke termin berikutnya
  nominalSisaBelumCair?: number;    // Nominal sisa gaji yang dibiarkan tetap berstatus Sisa Gaji Belum Cair
  idUpahSisaTerkait?: string;       // ID record CatatanUpahHarian carry-over (isSisaGajiTermin=true)
  isPencairanBertahap?: boolean;    // true jika slip ini bagian dari pencairan bertahap
  gajiBersihDibayar: number; // Uang riil yang diambil cash/transfer (hakGajiSetelahPotongBon - nominalDititipkan - nominalSisaBelumCair)
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'SPLIT' | 'SINKRON';
  rekeningSumber: string;  // Rekening kas/bank utama pembayaran (KAS01, REK-GWA, etc.)
  // Split payment fields (jika sebagian cash dan sebagian transfer)
  nominalTunai?: number;
  rekeningSumberTunai?: string;
  nominalTransfer?: number;
  rekeningSumberTransfer?: string;
  detailBankKaryawan?: string;
  // Detail akumulasi hari kerja
  jumlahHariKerja?: number;
  daftarUpahHarianIds?: string[];
  rincianDivisi?: Array<{ divisi: NamaDivisi; hari: number; total: number }>;
  keterangan?: string;
  idBayarBonTerkait?: string;
}

export interface RekapGajiKaryawanBulanan {
  idKaryawan: string;
  nikKaryawan: string;
  namaKaryawan: string;
  jabatan: string;
  departemen: string;
  rekeningGajiKode: string;
  namaBank?: string;
  noRekeningBank?: string;
  atasNamaRekening?: string;
  periodeBulan: string;    // e.g. "September 2026"
  jumlahHariKerja: number;
  totalUpahHarianPokok: number;
  totalUangMakanLembur: number;
  totalGajiKotor: number;
  daftarHariKerja: CatatanUpahHarian[];
  rincianDivisi: Array<{ divisi: NamaDivisi; hari: number; total: number }>;
  // Kasbon sebulan berjalan
  kasbonUangBerjalan: number;
  kasbonBarangBerjalan: number;
  totalKasbonAktif: number;
  // Perhitungan settlement siap bayar
  estimasiPotongKasbon: number;
  estimasiGajiBersih: number;
  statusPembayaran: 'BELUM_DIBAYAR' | 'SUDAH_LUNAS';
  terakhirDibayar?: TransaksiPenggajian;
}

export interface MutasiBukuRekeningKaryawan {
  id: string;
  tanggal: string;
  jam: string;
  jenis: 'UPAH_HARIAN' | 'KASBON_UANG' | 'KASBON_BARANG' | 'BAYAR_GAJI';
  keterangan: string;
  divisi?: NamaDivisi;
  kredit: number; // Menambah saldo hak gaji karyawan (upah harian)
  debet: number;  // Mengurangi saldo / kasbon diambil / gaji telah dibayarkan
  saldoBerjalan: number; // Saldo akumulasi gaji yang belum dibayarkan
  refId: string;
}

export interface BukuRekeningKaryawanSummary {
  karyawan: Karyawan;
  rekeningGajiKode: string;
  periodeAktif: string;
  totalHariKerjaBulanIni: number;
  saldoGajiBerjalan: number; // Hak upah harian yang belum dibayar
  totalKasbonAktif: number;  // Kasbon yang belum lunas
  estimasiGajiBersihSiapBayar: number; // Saldo gaji berjalan - Kasbon
  mutasi: MutasiBukuRekeningKaryawan[];
}

export interface MutasiKeuanganDivisi {
  id: string;
  tanggal: string;
  jam: string;
  jenis:
    | 'PENJUALAN_MASUK'
    | 'PEMBELIAN_KELUAR'
    | 'PENGELUARAN_OPERASIONAL'
    | 'DROPPING_MASUK'
    | 'TRANSFER_KELUAR'
    | 'GAJI_KARYAWAN'
    | 'LAINNYA';
  keterangan: string;
  masuk: number;
  keluar: number;
  saldoSetelah: number;
  refId: string;
  karyawanTerkait?: string;
  pihakTerkait?: string;
  rekeningFisik?: string;
}

export interface PergerakanKeuanganDivisiSummary {
  divisi: string;
  idDivisi: string;
  kodeRekening: string;
  namaRekening: string;
  penanggungJawab?: string;
  deskripsi?: string;
  logoUrl?: string;
  saldoSaatIni: number;
  saldoKasTunaiDivisi?: number;
  totalPenjualanMasuk: number;
  totalOmzetPenjualan?: number;
  totalPembelianKeluar: number;
  totalModalPembelian?: number;
  modalTerpakaiHpp?: number;
  sisaModalStokBerjalan?: number;
  labaKotorDagang?: number;
  totalPengeluaranOperasional: number;
  totalDroppingMasuk: number;
  totalGajiKeluar: number;
  totalBebanPengeluaran?: number;
  labaRugiBersih?: number;
  totalTransferKeluar: number;
  totalArusMasuk: number;
  totalArusKeluar: number;
  totalTransaksiGaji: number;
  daftarKaryawanTerakhir: string[];
  mutasi: MutasiKeuanganDivisi[];
}

export interface RekeningKoranItemDetail {
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
  idTransaksiItem?: string;
  isBelumPutusHarga?: boolean;
  isTitipNonFisik?: boolean;
  tanggalItem?: string;      // DD/MM/YYYY tanggal transaksi anak (Rekap Kasbon Bulanan Karyawan)
  jamItem?: string;          // HH:mm:ss
  jenisItem?: string;        // 'Kasbon Uang' | 'Kasbon Barang' | 'Nota Silang'
  catatanItem?: string;      // Keterangan / catatan per transaksi kasbon
  sisaPiutangItem?: number;  // Sisa piutang nota anak untuk aksi Bayar / Kunci per transaksi
  isNotaNgunciItem?: boolean;
}

export interface RekeningKoranHistoryItem {
  id: string;
  tanggal: string;
  jam: string;
  jenis: string;
  keterangan: string;
  catatanTransaksi?: string;  // Keterangan opsional murni dari inputan kasir/user (misal: "Mama ambil solar 1 drigent yang ngambil supir truck mama")
  qtyDisplay: string;         // e.g. "10 Sak", "200 Kg", "1 (Uang)"
  hargaSatuanDisplay: string; // e.g. "Rp 135.000", "Rp 500.000"
  itemsDetail?: RekeningKoranItemDetail[];
  debet: number;   // Menambah hutang mitra / bon
  kredit: number;  // Mengurangi hutang mitra / bon
  saldoAkumulasi: number;
  nominalMutasiHak?: number;  // Nominal titipan hasil panen / upah kerja / pencairan gaji
  kategoriMutasiHak?: 'TITIP_MASUK' | 'TITIP_CAIR' | 'UPAH_TERCATAT' | 'UPAH_SUDAH_CAIR' | 'SLIP_GAJI';
  fotoNota?: string;
  attachment_url?: string;
  isNotaLalu?: boolean;
  noNotaLalu?: string;
  isNotaNgunci?: boolean;
  catatanNgunci?: string;
  sisaPiutangNota?: number;
  sisaTitipNota?: number;     // Sisa saldo titipan asli pada baris TITIP_MASUK setelah dipotong pencairan FIFO
  isSaldoBerjalan?: boolean;  // true = masih berjalan (piutang belum lunas / titipan & upah belum cair), false = sudah lunas/cair (masuk history)
  piutangBerjalan?: number;   // Sisa nominal piutang berjalan (atau porsi Pencairan Titip siklus berjalan) pada baris ini
  titipBerjalan?: number;     // Sisa nominal titip/hak mitra berjalan pada baris ini (termasuk Bayar Bon siklus berjalan)
  isBayarBonSiklusBerjalan?: boolean; // True jika baris adalah setoran Bayar Bon pada siklus bon aktif yang belum lunas penuh
  isPencairanTitipSiklusBerjalan?: boolean; // True jika baris adalah Pencairan Titipan (Uang Keluar) yang memotong saldo titip aktif yang belum habis penuh
  isNotaSilang?: boolean;
  noNotaToko?: string;
  pihakNotaSilang?: string;
  idTransaksiInduk?: string;      // ID nota induk asli (misal NSL-... atau NSL-...-DPP) saat Nota Silang dipecah per item
  sisaPiutangNotaInduk?: number;  // Sisa piutang keseluruhan pada nota induk asli untuk aksi Bayar / Kunci
  metodePembayaran?: string;      // TUNAI, TRANSFER, SINKRON, KLIRING_SILANG, KASBON, TITIP, NOTA_LALU, dll
  rekeningKode?: string;          // KAS01, BNI01, SINKRON, KOMPENSASI_TITIP, BON01, TIT01, dll
  statusTransaksi?: string;       // LUNAS, BELUM_LUNAS, SEBAGIAN, TITIP, CAIR, KLIRING_SILANG, NGUNCI, PENDING
  nominalTransaksi?: number;      // Nilai pokok transaksi (terutama untuk Tunai/Transfer/Sinkron Lunas yang debet=0 & kredit=0)
  rincianNotaLalu?: string;       // Rincian barang/item asli Nota Lalu
  batchItemIds?: string[];        // Daftar ID anak (misal BHB...-01, -02) saat batch pembelian hasil bumi digabung jadi 1 transaksi
  isBelumPutusHarga?: boolean;    // True jika titip panen / jual hasil bumi masih menunggu penetapan harga putus
  isTitipNonFisik?: boolean;      // True jika titip panen lama yang barang fisiknya sudah tidak ada di gudang
  beratTitipBelumPutusKg?: number; // Total tonase (Kg) titip panen / jual belum putus harga pada baris ini
  isPenjualanHb?: boolean;        // True jika baris adalah transaksi penjualan hasil bumi (JHB-...)
  isDpPenjualanHb?: boolean;      // True jika baris adalah setoran DP untuk penjualan hasil bumi (UMS-...)
  noPenjualanHbTerkait?: string;  // Ref noPenjualan JHB terkait untuk baris DP
  komoditasNamaHb?: string;       // Nama komoditas penjualan hasil bumi
  beratAwalHbKg?: number;         // Tonase awal gudang (Kg)
  tonaseAkhirHbKg?: number;       // Tonase akhir pembeli/pabrik (Kg)
  hargaDealHbPerKg?: number;      // Harga deal per Kg (Rp)
  dpTerkumpulHb?: number;         // Akumulasi DP / uang masuk pada nota JHB ini
  bayarBonTerkumpulHb?: number;   // Akumulasi pelunasan Bayar Bon pada nota JHB ini
  modalHppHb?: number;            // Modal HPP pengurang stok pada nota JHB ini
  noSuratJalanHb?: string;        // Nomor DO / Plat Truk
  canEditTonaseHarga?: boolean;   // True jika baris dapat diedit Tonase Akhir & Harga Deal langsung dari Rekening Koran
  isRekapKasbonBulanan?: boolean; // True jika baris adalah rekap gabungan kasbon barang & uang bulanan khusus Karyawan
  periodeBulanKasbon?: string;    // e.g. 'November 2026'
  periodeKeyKasbon?: string;      // e.g. '2026-11'
  rentangTanggalKasbon?: string;  // e.g. '03/11/2026 – 28/11/2026'
  isCatatPengambilanBahan?: boolean; // True jika pencatatan pengambilan bahan baku (misal KOPI PIXEL Kg Rp 0) tanpa rupiah
  qtyBahanKg?: number;            // Total qty (Kg) bahan baku yang diambil pada baris ini
  isGajiTambang?: boolean;        // True jika baris berasal dari gaji harian karyawan tambang (terpisah dari Payroll PT)
  isGajiBulanBerjalanKosong?: boolean; // True jika baris otomatis akhir bulan untuk karyawan yang belum punya catatan gaji bulan berjalan
  refGajiTambangIds?: string[];   // Daftar ID GajiHarianTambang yang tergabung pada baris ini untuk hapus langsung
}

export interface RekeningKoranMitraSummary {
  idMitra: string;
  kodeMitra: string;
  namaMitra: string;
  role: RoleMitra;
  telepon: string;
  alamat: string;
  status: StatusAktif;
  fotoUrl?: string;
  isKaryawan?: boolean;
  isKaryawanTambang?: boolean;
  idKaryawanTerkait?: string;
  idKaryawanTambangTerkait?: string;
  nikKaryawan?: string;
  jabatanKaryawan?: string;
  divisiKaryawan?: string;
  totalTitipPanenMurni?: number;      // Khusus saldo titip hasil bumi / pinjaman PT belum cair
  totalUpahBelumDibayar?: number;     // Khusus saldo hak gaji / upah kerja karyawan belum cair
  totalGajiSudahDibayar?: number;     // Total slip pembayaran gaji yang sudah dicairkan
  totalHakMitraGabungan?: number;     // totalTitipPanenMurni + totalUpahBelumDibayar
  isAnakPerusahaan?: boolean;
  kodeRekeningTerkait?: string;
  namaRekeningTerkait?: string;
  saldoAwalRekeningAnakPerusahaan?: number;
  saldoRekeningAnakPerusahaan?: number;
  piutangTransferAnakPerusahaan?: number;
  totalSimpanKeAnakPerusahaan?: number;
  totalPakaiDariAnakPerusahaan?: number;
  posisiBersihTerpadu?: number;
  linkedDivisiOperasional?: {
    idDivisi: string;
    namaDivisi: string;
    kodeRekening: string;
    namaRekening: string;
    saldoSaatIni: number;
    totalArusMasuk: number;
    totalArusKeluar: number;
    labaRugiBersih: number;
    jumlahTransaksiDivisi: number;
    jumlahSuratJalanMitra: number;
    mutasiTerbaru: MutasiKeuanganDivisi[];
  };
  rekeningTitipList?: RekeningTitipAuditSummary[];
  profilPerusahaan?: ProfilPerusahaan;
  rekeningUtamaDetail?: {
    kode: string;
    nama: string;
    nomorRekening?: string;
    atasNama?: string;
  };
  totalKasbonBarang: number;     // Total outstanding bon dari penjualan barang
  totalKasbonUang: number;       // Total outstanding kasbon uang
  totalTitip: number;            // Total hak belum cair ke mitra (Titip Hasil Bumi + Upah Kerja Belum Cair)
  totalPembayaranBon: number;    // Total uang pembayaran bon yang sudah disetor mitra
  totalBonKeseluruhan: number;   // totalKasbonBarang + totalKasbonUang (+ piutang transfer anak perusahaan)
  sisaBon: number;               // Sama dengan totalBonKeseluruhan saat ini
  potonganTitipanOtomatis?: number; // min(totalBonKeseluruhan, totalTitip)
  sisaBonBersih?: number;           // max(0, totalBonKeseluruhan - totalTitip) -> bon bersih wajib dibayar mitra
  sisaTitipanBersih?: number;       // max(0, totalTitip - totalBonKeseluruhan) -> sisa bersih wajib dibayar PT ke mitra
  totalBayarBonSiklusBerjalan?: number; // Total pembayaran bon pada siklus piutang aktif yang masih berjalan
  totalPencairanTitipSiklusBerjalan?: number; // Total pencairan titipan (uang keluar) pada siklus titipan aktif yang belum habis penuh
  totalPiutangBerjalanTampil?: number;  // Total kolom PIUTANG/KELUAR pada Rekening Koran Saldo Berjalan
  totalTitipBerjalanTampil?: number;    // Total kolom TITIP/HAK pada Rekening Koran Saldo Berjalan
  totalTitipBelumPutusKg?: number;      // Total tonase (Kg) hasil bumi titip panen mitra yang masih Belum Putus Harga
  jumlahNotaBelumPutusHarga?: number;   // Jumlah nota/transaksi titip panen mitra yang masih Belum Putus Harga
  totalJualBelumPutusKg?: number;       // Total tonase awal (Kg) pengiriman jual hasil bumi yang masih Belum Putus Harga
  jumlahNotaJualBelumPutus?: number;    // Jumlah nota penjualan hasil bumi ke mitra yang masih Belum Putus Harga
  totalDpJualBelumPutus?: number;       // Total DP masuk dari mitra untuk nota penjualan hasil bumi yang belum putus harga
  totalPengambilanBahanKg?: number;     // Total akumulasi Kg pengambilan bahan baku gudang (misal KOPI PIXEL) ke mitra ini
  rekapPengambilanBahan?: Array<{
    namaProduk: string;
    satuan: string;
    totalQty: number;
    jumlahTrx: number;
  }>;
  isNotaNgunci?: boolean;
  catatanNgunci?: string;
  nominalNotaNgunci?: number;
  nominalPiutangAktif?: number;
  history: RekeningKoranHistoryItem[];
  historySaldoBerjalan?: RekeningKoranHistoryItem[];
  historySelesai?: RekeningKoranHistoryItem[];
}

// ==========================================
// MODULAR SPREADSHEET DATABASE TYPES
// ==========================================
export type SpreadsheetCategory =
  | 'karyawan'
  | 'mitra'
  | 'transaksi'
  | 'hasil_bumi'
  | 'barang_saprotan';

export interface SpreadsheetSheetSummary {
  sheetName: string;
  label: string;
  rowCount: number;
  columnCount: number;
  description: string;
  primaryKey: string;
}

export interface SpreadsheetFileInfo {
  id: SpreadsheetCategory;
  fileName: string;
  namaDatabase: string;
  icon: string;
  warnaTema: string;
  deskripsi: string;
  totalSheets: number;
  totalBaris: number;
  ukuranFileKiraKira: string;
  updateTerakhir: string;
  sheets: SpreadsheetSheetSummary[];
}

export interface SpreadsheetOverviewResponse {
  totalFiles: number;
  totalSheets: number;
  totalRecords: number;
  statusSinkronisasi: 'TERHUBUNG_LENGKAP' | 'PERLU_SYNC';
  updateTerakhir: string;
  files: SpreadsheetFileInfo[];
}

export interface SpreadsheetSheetDataResponse {
  category: SpreadsheetCategory;
  fileName: string;
  sheetName: string;
  sheetLabel: string;
  columns: string[];
  rows: Array<Record<string, any>>;
  totalRows: number;
  footerSummary?: Record<string, any>;
}

// ==========================================
// PROFIL PERUSAHAAN
// ==========================================
export interface ProfilPerusahaan {
  namaPerusahaan: string;
  badanHukum: string;
  alamat: string;
  telepon: string;
  email: string;
  penanggungJawab: string;
  rekeningUtama: string;
  catatanHeaderNota: string;
  logoUrl?: string;
  pinBos?: string;
  pinKasir?: string;
  wajibPinPublik?: boolean;
  updateTerakhir?: string;
}

// ==========================================
// PENGELUARAN & BEBAN OPERASIONAL PER DIVISI (24 ITEM: HIJAU INVENTARIS & ORANYE BIASA)
// ==========================================
export type KelompokItemPengeluaran = 'INVENTARIS' | 'BIASA';

export interface DefinisiItemPengeluaran24 {
  nomorUrut: number;
  kode: string;
  nama: string;
  kelompok: KelompokItemPengeluaran;
  satuanDefault?: string;
  deskripsi: string;
}

export const DAFTAR_24_ITEM_PENGELUARAN: readonly DefinisiItemPengeluaran24[] = [
  // WARNA HIJAU (1 - 16): PENGELUARAN UNTUK INVENTARIS / ARMADA
  { nomorUrut: 1, kode: 'EXP-01-L300', nama: 'L300', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit inventaris Pickup L300' },
  { nomorUrut: 2, kode: 'EXP-02-TRAGA', nama: 'TRAGA', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit inventaris Isuzu Traga' },
  { nomorUrut: 3, kode: 'EXP-03-DUMPDUTRO', nama: 'DUMP DUTRO', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit inventaris Dump Truck Dutro' },
  { nomorUrut: 4, kode: 'EXP-04-DUMPGIGA', nama: 'DUMP GIGA', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit inventaris Dump Truck Giga' },
  { nomorUrut: 5, kode: 'EXP-05-EXC02', nama: 'EXC 02', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran alat berat Excavator 02' },
  { nomorUrut: 6, kode: 'EXP-06-EXC01', nama: 'EXC 01', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran alat berat Excavator 01' },
  { nomorUrut: 7, kode: 'EXP-07-B9241UVZ', nama: 'B9241UVZ', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran armada plat B 9241 UVZ' },
  { nomorUrut: 8, kode: 'EXP-08-BE8206AMN', nama: 'BE8206AMN', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran armada plat BE 8206 AMN' },
  { nomorUrut: 9, kode: 'EXP-09-BG8038MY', nama: 'BG8038MY', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran armada plat BG 8038 MY' },
  { nomorUrut: 10, kode: 'EXP-10-PAJERO', nama: 'PAJERO', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran mobil operasional Pajero' },
  { nomorUrut: 11, kode: 'EXP-11-RAIZE', nama: 'RAIZE', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran mobil operasional Raize' },
  { nomorUrut: 12, kode: 'EXP-12-VESPA', nama: 'VESPA', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit motor Vespa' },
  { nomorUrut: 13, kode: 'EXP-13-AEROX', nama: 'AEROX', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit motor Aerox' },
  { nomorUrut: 14, kode: 'EXP-14-SCOPY', nama: 'SCOPY', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit motor Scoopy' },
  { nomorUrut: 15, kode: 'EXP-15-MIO', nama: 'MIO', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit motor Mio' },
  { nomorUrut: 16, kode: 'EXP-16-KING', nama: 'KING', kelompok: 'INVENTARIS', deskripsi: 'Pengeluaran unit motor RX King' },
  // WARNA ORANYE (17 - 24): PENGELUARAN BIASA / OPERASIONAL HARIAN
  { nomorUrut: 17, kode: 'EXP-17-RUMAH', nama: 'RUMAH', kelompok: 'BIASA', deskripsi: 'Pengeluaran kebutuhan rumah tangga / mess kantor' },
  { nomorUrut: 18, kode: 'EXP-18-SOLAR', nama: 'SOLAR', kelompok: 'BIASA', satuanDefault: 'DRIGENT', deskripsi: 'Pengeluaran BBM Solar operasional & pemakaian gudang' },
  { nomorUrut: 19, kode: 'EXP-19-ROKOK', nama: 'ROKOK', kelompok: 'BIASA', satuanDefault: 'BKS', deskripsi: 'Pengeluaran rokok operasional lapangan / pekerja' },
  { nomorUrut: 20, kode: 'EXP-20-AKUA', nama: 'AKUA', kelompok: 'BIASA', satuanDefault: 'DUS', deskripsi: 'Pengeluaran air minum kemasan (Aqua / galon)' },
  { nomorUrut: 21, kode: 'EXP-21-NASI', nama: 'NASI', kelompok: 'BIASA', satuanDefault: 'BKS', deskripsi: 'Pengeluaran konsumsi nasi pekerja & tamu' },
  { nomorUrut: 22, kode: 'EXP-22-TOKEN', nama: 'TOKEN', kelompok: 'BIASA', deskripsi: 'Pengeluaran token listrik PLN kantor & gudang' },
  { nomorUrut: 23, kode: 'EXP-23-SEDEKAH', nama: 'SEDEKAH', kelompok: 'BIASA', deskripsi: 'Pengeluaran sedekah, sumbangan & sosial' },
  { nomorUrut: 24, kode: 'EXP-24-GORENGAN', nama: 'GORENGAN', kelompok: 'BIASA', deskripsi: 'Pengeluaran snack / gorengan konsumsi harian' },
];

export function getNomorUrutItemPengeluaran(nama: string): number | undefined {
  const norm = String(nama || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const compact = norm.replace(/\s+/g, '');
  const found = DAFTAR_24_ITEM_PENGELUARAN.find(
    (d) => d.nama.toUpperCase() === norm || d.nama.replace(/\s+/g, '').toUpperCase() === compact
  );
  return found?.nomorUrut;
}

export function resolveKelompokItemPengeluaran(
  nama: string,
  explicit?: KelompokItemPengeluaran
): KelompokItemPengeluaran {
  if (explicit === 'INVENTARIS' || explicit === 'BIASA') return explicit;
  const norm = String(nama || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const compact = norm.replace(/\s+/g, '');
  const found = DAFTAR_24_ITEM_PENGELUARAN.find(
    (d) => d.nama.toUpperCase() === norm || d.nama.replace(/\s+/g, '').toUpperCase() === compact
  );
  if (found) return found.kelompok;
  if (
    /\b(L300|TRAGA|DUMP|DUTRO|GIGA|EXC|PAJERO|RAIZE|VESPA|AEROX|SCOPY|SCOOPY|MIO|KING|TRUCK|ARMADA|MOBIL|MOTOR|SPAREPART)\b/.test(
      norm
    )
  ) {
    return 'INVENTARIS';
  }
  return 'BIASA';
}

export interface MasterItemPengeluaran {
  id: string;
  kode: string;
  nama: string;          // e.g. "L300", "SOLAR", "RUMAH"
  kelompok?: KelompokItemPengeluaran; // 'INVENTARIS' (Hijau) | 'BIASA' (Oranye)
  nomorUrut?: number;    // 1..24 untuk item baku
  satuanDefault?: string;
  deskripsi?: string;
  divisiDefault?: string;
  isSystemDefault?: boolean;
  createdAt: string;
}

export interface TransaksiPengeluaran {
  idTransaksi: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  divisi: string;        // e.g. "Wijaya Transport", "Gudang Wijaya Agro"
  kategori: string;      // Item pengeluaran, e.g. "L300", "TRAGA", "SOLAR", "RUMAH"
  kelompokPengeluaran?: KelompokItemPengeluaran; // 'INVENTARIS' (Hijau) | 'BIASA' (Oranye)
  qty?: number;
  satuan?: string;
  hargaSatuan?: number;
  keterangan: string;    // e.g. "Pemakaian Solar Gudang 2 Drigent", "Ganti oli dump truck"
  nominal: number;       // Positif untuk TAMBAH pengeluaran, Negatif untuk KURANG/koreksi pengeluaran
  arahMutasi?: 'TAMBAH' | 'KURANG';
  isNonKas?: boolean;    // true jika berasal dari pemakaian stok internal (STOK_INTERNAL) atau SINKRON non-kas
  idPenjualanStok?: string; // No penjualan terkait jika berasal dari pemakaian stok barang (mis. Solar)
  rekeningSumber: string; // KAS01, BNI01, SINKRON, STOK_INTERNAL, HUTANG_MITRA, etc.
  penerima?: string;
  idMitra?: string;                 // Mitra pemilik armada / penyedia jasa saat Sewa Truck / Jasa dari Mitra
  namaMitra?: string;               // Nama Mitra terkait
  isSewaMitra?: boolean;            // true jika dicatat dari form Sewa Truck / Armada / Jasa dari Mitra
  isBonTokoMitra?: boolean;         // true jika dicatat sebagai Bon Toko / Bengkel Mitra (belum dibayar)
  noPembelianHutangTerkait?: string; // No PB-... di db.pembelianBarang jika metode bayar HUTANG_MITRA (Kasbon PT ke Mitra)
  idInventaris?: string;
  fotoKuitansi?: string;
  attachment_url?: string;
  createdAt: string;
}

// ==========================================
// MASTER INVENTARIS KENDARAAN, ARMADA & ASET PT
// ==========================================
export type KategoriInventaris =
  | 'TRUCK_ANGKUTAN'
  | 'PICKUP_L300'
  | 'MOBIL_OPERASIONAL'
  | 'ALAT_BERAT'
  | 'MOTOR'
  | 'MESIN_GUDANG'
  | 'LAINNYA';

export type KondisiInventaris = 'BAIK' | 'SERVIS_RINGAN' | 'PERBAIKAN_BENGKEL' | 'NONAKTIF';

export interface ItemInventaris {
  id: string;                   // e.g. "INV-001"
  kode: string;                 // e.g. "INV-001"
  namaItem: string;             // e.g. "Dump Truck Hino Dutro 130 HD"
  kategori: KategoriInventaris;
  nomorPlat: string;            // e.g. "BE 8206 AMN" (atau nomor seri aset)
  merkTipe?: string;            // e.g. "Hino Dutro 130 HD / Mitsubishi L300"
  tahunKeluaran?: string;       // e.g. "2021"
  warna?: string;               // e.g. "Hijau / Kuning / Hitam"
  driverPenanggungJawab: string;// Nama sopir / operator / penanggung jawab
  idKaryawanDriver?: string;    // ID karyawan PT jika dipilih dari master karyawan
  teleponDriver?: string;       // No. HP / WA driver
  tanggalPajakTahunan?: string; // DD/MM/YYYY atau YYYY-MM-DD (Jatuh tempo pajak STNK tahunan)
  tanggalPajakLimaTahunan?: string; // Ganti plat / STNK 5 tahunan
  tanggalKir?: string;          // Jatuh tempo Uji KIR angkutan
  nomorRangka?: string;
  nomorMesin?: string;
  divisi?: string;              // e.g. "Wijaya Transport", "Gudang Wijaya Agro"
  kondisi: KondisiInventaris;
  nilaiPerolehan?: number;      // Nilai beli aset (opsional)
  tanggalBeli?: string;         // Tanggal beli aset (opsional)
  fotoItem?: string;            // Foto kendaraan (base64 / URL)
  fotoStnk?: string;            // Foto STNK / dokumen pajak (base64 / URL)
  catatan?: string;             // Catatan perawatan, ukuran ban, oli, dll.
  status: StatusAktif;
  createdAt: string;
  updatedAt?: string;
}

// ==========================================
// PENCAIRAN TITIPAN HASIL BUMI DARI PETANI
// ==========================================
export interface TransaksiPencairanTitipan {
  idPencairan: string;
  tanggal: string;       // DD/MM/YYYY
  jam: string;           // HH:mm:ss
  idMitra: string;
  namaMitra: string;
  nominalPencairan: number;
  rekeningSumber: string; // Kas, Bank, SINKRON, atau KOMPENSASI_BON
  saldoTitipanSebelum: number;
  totalTitipanAwalKotor?: number;
  nominalPotongBonOtomatis?: number;
  saldoTitipanSisa: number;
  metodePembayaran: 'TUNAI' | 'TRANSFER' | 'SINKRON' | 'KOMPENSASI_BON';
  isKompensasiBon?: boolean;
  sumberPencairan?: 'TITIP_GAJI' | 'TITIP_UMUM';
  refTitipId?: string; // ID nota TITIP_MASUK tujuan pencairan (misal BHB2612282462)
  keterangan: string;
  fotoNota?: string;
  fotoBukti?: string;
  attachment_url?: string;
  createdAt: string;
}

export interface MitraTitipGajiStatus {
  idMitra: string;
  namaMitra: string;
  isKaryawan: boolean;
  idKaryawan?: string;
  jabatan?: string;
  divisi?: string;
  saldoTitipGaji: number;
  saldoTitipanTotal: number;
  saldoTitipHasilPanen: number;
  totalPiutangAktif: number;
  totalKasbonUang: number;
  totalKasbonBarang: number;
  rincianTitipGaji: Array<{
    id: string;
    tanggal: string;
    judul: string;
    keterangan: string;
    nominal: number;
    noReferensi?: string;
  }>;
}
// ==========================================
// TRANSAKSI AGEN BRILINK (ADM TARIK TUNAI & ADM TUKAR CASH RUPIAH PT)
// ==========================================
export type JenisTransaksiBrilink = 'TARIK_TUNAI' | 'TUKAR_CASH';

export interface TransaksiBrilink {
  idTransaksi: string;           // e.g. "BRI-261031-001"
  tanggal: string;               // DD/MM/YYYY
  jam: string;                   // HH:mm:ss
  jenisBrilink: JenisTransaksiBrilink;
  arusAdmin: 'MASUK' | 'KELUAR'; // MASUK = Adm Tarik Tunai (+), KELUAR = Adm Tukar Cash PT (-)
  idMitra: string;               // 'UMUM' atau ID Mitra terdaftar
  namaPelanggan: string;         // Nama nasabah / agen tempat tukar cash
  teleponPelanggan?: string;
  divisi: string;                // Default "BRILink"
  rekeningAdmin: string;         // Rekening tempat uang masuk/keluar Admin (KAS01 atau Bank PT)
  rekeningBank?: string;         // Rekening Bank PT jika melibatkan mutasi pokok Bank <-> Kas Tunai
  rekeningKasTunai?: string;     // Default "KAS01" jika melibatkan mutasi pokok
  nominalAdmin: number;          // Fokus utama: Uang Masuk Adm Tarik Tunai (+) atau Uang Keluar Adm Tukar Cash (-)
  nominalPokok: number;          // Opsional (0 jika hanya catat admin; >0 jika mutasi pokok Bank <-> KAS01 sekaligus)
  keterangan: string;
  fotoBukti?: string;            // Foto struk EDC / bukti transfer BRILink
  attachment_url?: string;
  status: 'BERHASIL';
  createdAt: string;
}

// ==========================================
// TRANSAKSI UANG MASUK (HASIL PENJUALAN HASIL BUMI & PENERIMAAN DIVISI)
// ==========================================
export interface TransaksiUangMasuk {
  idTransaksi: string;           // e.g. "UMS-261101-001"
  tanggal: string;               // DD/MM/YYYY
  jam: string;                   // HH:mm:ss
  divisi: string;                // Divisi penerima arus kas masuk
  kategori: string;              // e.g. "Penjualan Hasil Bumi", "Penerimaan Operasional", dll.
  namaPengirim: string;          // Nama pembeli / pabrik / bandar / penyetor
  pengirim?: string;             // Alias kompatibel
  idMitra?: string;              // 'UMUM' atau ID Mitra terdaftar
  metode: 'TUNAI' | 'TRANSFER' | 'SINKRON' | 'PIUTANG';
  rekeningTujuan: string;        // KAS01, Rekening Bank PT, SINKRON, atau BON01 (Piutang Buyer)
  nominal: number;               // Nominal uang riil masuk (+) atau nilai piutang yang ditetapkan
  noPenjualanHasilBumi?: string; // Opsional link ke nota muat/jual hasil bumi (JHB-...)
  komoditasNama?: string;
  beratMuatKg?: number;
  tonaseAkhirKg?: number;
  susutKg?: number;
  susutPersen?: number;
  modalRataRataPerKg?: number;
  nilaiModalStok?: number;
  totalModalStok?: number;
  hargaDealPerKg?: number;
  hargaRealisasiPerKg?: number;
  tandaiPutusLunas?: boolean;
  isDpPenjualanHb?: boolean;     // True jika pembayaran DP sebelum ada Tonase Akhir & Harga Deal
  prevJhbIdMitra?: string;
  prevJhbNamaMitra?: string;
  keterangan: string;
  fotoBukti?: string;
  attachment_url?: string;
  status?: 'BERHASIL';
  createdAt: string;
}

// ==========================================
// UNIFIED TRANSACTION JURNAL REKAPITULASI
// ==========================================
export type ArusUangType = 'MASUK' | 'KELUAR' | 'MUTASI' | 'NON_TUNAI';

export interface UnifiedTransactionItemDetail {
  nama: string;
  qty: number;
  satuan: string;
  harga: number;
  subtotal: number;
  idTransaksiItem?: string;
}

export interface UnifiedTransactionItem {
  id: string;
  tanggal: string;
  jam: string;
  timestamp: string;
  jenis:
    | 'PENJUALAN'
    | 'PENJUALAN_HASIL_BUMI'
    | 'PEMBELIAN_HASIL_BUMI'
    | 'PEMBELIAN_BARANG'
    | 'KASBON_UANG'
    | 'BAYAR_BON'
    | 'PENGELUARAN_DIVISI'
    | 'UANG_MASUK'
    | 'PENCAIRAN_TITIPAN'
    | 'UPAH_HARIAN'
    | 'PENGGAJIAN'
    | 'TRANSFER_REKENING'
    | 'BRILINK'
    | 'NOTA_SILANG'
    | 'SURAT_JALAN_BAYAR_MITRA';
  jenisLabel: string;
  arusUang: ArusUangType;
  arusUangLabel: string;
  deskripsi: string;
  pihakTerkait: string;
  kategoriPihak: 'MITRA' | 'KARYAWAN' | 'VENDOR' | 'DIVISI' | 'INTERNAL';
  rekening: string;
  nominal: number;
  nominalMasuk: number;
  nominalKeluar: number;
  // Fokus Arus Kas Kasir (KAS01)
  isArusKasKasir?: boolean;
  arahKasir?: 'MASUK' | 'KELUAR' | 'MUTASI_MASUK' | 'MUTASI_KELUAR' | 'NON_KASIR';
  arahKasirLabel?: string;
  nominalKasirMasuk?: number;
  nominalKasirKeluar?: number;
  metode: string;
  status: string;
  fotoBukti?: string;
  fotoNota?: string;
  attachment_url?: string;
  divisi?: string;
  itemsDetail?: UnifiedTransactionItemDetail[];
  batchItemIds?: string[];
}

export interface RekapSemuaTransaksiResponse {
  summary: {
    tanggalQuery?: string;
    totalTransaksi: number;
    totalUangMasuk: number;
    totalUangKeluar: number;
    arusKasBersih: number;
    totalNonTunai: number;
    rincianArus: {
      masukCount: number;
      keluarCount: number;
      mutasiCount: number;
      nonTunaiCount: number;
    };
  };
  kasirSummary?: {
    kodeKasir: string;
    namaKasir: string;
    tanggalAcuan: string;
    isFilteredSingleDate: boolean;
    saldoAwalKasir: number;
    uangMasukOperasionalKasir: number;
    uangKeluarOperasionalKasir: number;
    mutasiMasukKasir: number;
    mutasiKeluarKasir: number;
    setorKeBerangkasKasir?: number;
    mutasiKeluarNonBerangkasKasir?: number;
    saldoSebelumSetorBerangkas?: number;
    selisihKasirHarian?: number;
    totalMasukKasir: number;
    totalKeluarKasir: number;
    arusBersihKasir: number;
    saldoAkhirKasir: number;
    saldoKasirLiveSaatIni: number;
    totalTransaksiKasir: number;
  };
  transactions: UnifiedTransactionItem[];
  daftarPihakTerkait: string[];
  daftarTanggalTersedia: string[];
}

export interface FullErpDataset {
  rekeningList: Rekening[];
  mitraList: Mitra[];
  karyawanList: Karyawan[];
  upahHarianList: CatatanUpahHarian[];
  penggajianList: TransaksiPenggajian[];
  produkList: Produk[];
  kategoriProdukList?: Array<{
    nama: string;
    deskripsi: string;
    tanpaStok?: boolean;
    jumlahProduk: number;
    isSaved: boolean;
  }>;
  stokList: StokBarang[];
  stokHasilBumiList: StokHasilBumi[];
  pembelianList: TransaksiPembelianHasilBumi[];
  penjualanHasilBumiList?: TransaksiPenjualanHasilBumi[];
  pembelianBarangList: TransaksiPembelianBarang[];
  pencairanTitipanList?: TransaksiPencairanTitipan[];
  penjualanList: TransaksiPenjualan[];
  kasbonUangList: TransaksiKasbonUang[];
  bayarBonList: TransaksiBayarBon[];
  pengeluaranList?: TransaksiPengeluaran[];
  inventarisList?: ItemInventaris[];
  transferList: TransaksiTransferRekening[];
  brilinkList?: TransaksiBrilink[];
  uangMasukList?: TransaksiUangMasuk[];
  auditLogs: AuditLog[];
}

export type FullErpModularDataset = FullErpDataset;

export interface DatabaseIntegrityStatus {
  singleSource: 'SUPABASE_CLOUD' | 'LOCAL_WAITING_CONFIG';
  supabaseConfigured: boolean;
  supabaseUrlMasked: string;
  lastSyncTime: string | null;
  lastSyncStatus: 'SUCCESS' | 'ERROR' | null;
  lastSyncMessage: string | null;
  isHealthy: boolean;
  counts: {
    produk: number;
    kategoriProduk: number;
    stokBarang: number;
    stokHasilBumi: number;
    mitra: number;
    karyawan: number;
    rekening: number;
    penjualan: number;
    pembelianBarang: number;
    pembelianHasilBumi: number;
    penjualanHasilBumi?: number;
    pencairanTitipan: number;
    kasbonUang: number;
    bayarBon: number;
    pengeluaran: number;
    uangMasuk?: number;
    transferRekening: number;
    brilink?: number;
    upahHarian: number;
    penggajian: number;
    auditLogs: number;
    totalRecords: number;
  };
  checks: {
    produkStokMatched: boolean;
    karyawanMitraMatched: boolean;
    anakPerusahaanMitraMatched?: boolean;
    bon01Reconciled: boolean;
    tit01Reconciled: boolean;
    bon01Saldo: number;
    tit01Saldo: number;
  };
}

// ==========================================
// PUSAT KLIRING SILANG, AUDIT DUPLIKAT & CASH OPNAME KASIR
// ==========================================
export interface KandidatKliringMitra {
  idMitra: string;
  kodeMitra: string;
  namaMitra: string;
  role: RoleMitra;
  telepon: string;
  saldoTitipan: number;
  kasbonBarang: number;
  kasbonUang: number;
  totalKasbon: number;
  potensiPotongSilang: number;
  hakBersihMitra: number;
  sisaKurangBon: number;
  jumlahNotaBonAktif: number;
}

export interface PasanganMitraKembar {
  pairKey: string;
  mitraA: RekapMitraItem;
  mitraB: RekapMitraItem;
  similarityScore: number; // 0..100
  alasanKemiripan: string;
  risikoSilang: boolean; // true jika satu punya titipan dan satunya punya kasbon
}

export interface CatatanCashOpname {
  id: string;
  tanggal: string;
  jam: string;
  petugasKasir: string;
  saldoSistemSebelum: number;
  totalFisikLaci: number;
  selisih: number; // totalFisikLaci - saldoSistemSebelum
  statusRekonsiliasi: 'COCOK' | 'SELISIH_LEBIH' | 'SELISIH_KURANG';
  rincianPecahan: Record<string, number>;
  sesuaikanSaldoSistem: boolean;
  catatan: string;
  createdAt: string;
}

export interface SmartControlOverviewResponse {
  kandidatKliring: KandidatKliringMitra[];
  semuaMitraSaldo: KandidatKliringMitra[];
  pasanganKembar: PasanganMitraKembar[];
  cashOpnameLogs: CatatanCashOpname[];
  saldoKas01SaatIni: number;
  ringkasanKasHariIni: {
    tanggal: string;
    masukTunaiKas01: number;
    keluarTunaiKas01: number;
    kompensasiNonTunaiHariIni: number;
  };
}

export interface HasilKliringSilangResponse {
  idReferensiKliring: string;
  tanggal: string;
  jam: string;
  idMitra: string;
  kodeMitra: string;
  namaMitra: string;
  saldoTitipanAwal: number;
  totalKasbonAwal: number;
  nominalPotongSilang: number;
  aksiSisa: 'HANYA_POTONG_SILANG' | 'CAIRKAN_SISA_TITIPAN' | 'TERIMA_PELUNASAN_SISA_BON';
  nominalPenyelesaianFisik: number;
  metodeFisik?: 'TUNAI' | 'TRANSFER';
  rekeningFisik?: string;
  saldoTitipanAkhir: number;
  sisaKasbonAkhir: number;
  alokasiBonLunas: AlokasiPembayaranBon[];
  keterangan: string;
}

// ==========================================
// REKAPAN TRANSAKSI HARIAN BOS, TUTUP KASIR -> BERANGKAS & BARANG MASUK PER KOMODITAS
// ==========================================
export interface ItemDetailArusKasBos {
  id: string;
  tanggal: string;
  jam: string;
  arah: 'MASUK' | 'KELUAR' | 'MUTASI_INTERNAL';
  kategoriKode: string;
  kategoriLabel: string;
  divisi?: string;
  pihak: string;
  deskripsi: string;
  metode: string;
  rekeningKode: string;
  rekeningNama: string;
  nominalTotal: number;
  nominalKasirTunai: number; // Pengaruh ke KAS01 (Kas Utama Kasir)
  nominalBank: number;       // Pengaruh ke Bank PT
  fotoBukti?: string;
}

export interface KesimpulanKasirBerangkasBos {
  kodeKasir: string;
  namaKasir: string;
  kodeBerangkas: string;
  namaBerangkas: string;
  isTanggalHariIni: boolean;
  saldoAwalKasirPagi: number;
  droppingMasukKasirHariIni: number; // Transfer dari Berangkas / Bank ke KAS01
  uangMasukOperasionalKasirHariIni: number;
  uangKeluarOperasionalKasirHariIni: number;
  mutasiPokokBrilinkKasirHariIni: number; // + jika Tukar Cash, - jika Tarik Tunai nasabah
  transferKeluarKeBankLainHariIni: number;
  saldoAkhirKasirSebelumSetorBerangkas: number; // Kesimpulan uang kasir sebelum dikosongkan ke Berangkas
  sudahDisetorKeBerangkasHariIni: number;       // Transfer KAS01 -> BRK01 pada tanggal terpilih
  saldoAkhirKasirPadaTanggal: number;           // Posisi akhir KAS01 setelah dikurangi setoran Berangkas
  saldoKasirSaatIniLive: number;
  saldoBerangkasSaatIniLive: number;
  estimasiSaldoBerangkasSetelahKosongkanKasir: number;
}

export interface BarisKomoditasMasukBos {
  id: string;
  tanggal: string; // DD/MM/YYYY
  jam: string;
  namaMitra: string;
  beratBersihKg: number;
  hargaPerKg: number;
  jumlahRp: number;
  metodePembayaran: string;
  isBelumPutusHarga?: boolean;
  isSaldoAwalMigrasi?: boolean;
}

export interface StokLamaKomoditasBos {
  label: string;          // e.g. "SISA OKTOBER" / "STOK AKHIR OKTOBER" / "STOK LAMA"
  tanggalLabel: string;   // e.g. "1 NOV"
  beratKg: number;        // Stok lama sebelum transaksi periode/hari ini
  hargaRataPerKg: number; // Harga rata-rata lama (Rp/Kg)
  jumlahModalRp: number;  // Jumlah uang modal lama (Rp)
  // Nilai master saldo awal (untuk form input/edit stok lama)
  masterStokAwalKg: number;
  masterHargaRataAwal: number;
  masterModalAwalRp: number;
  masterKeteranganAwal: string;
}

export interface KolomKomoditasMasukBos {
  kode: string;
  nama: string;
  satuan: string;
  stokGudangSaatIniKg: number;
  stokLama: StokLamaKomoditasBos;
  rows: BarisKomoditasMasukBos[];
  // Khusus penambahan barang masuk pada periode / tanggal terpilih
  totalKgPeriode: number;
  rataHargaPerKgPeriode: number;
  totalRpPeriode: number;
  // Total gabungan (Stok Lama + Barang Masuk) seperti baris hijau Excel Bos
  totalStokGabunganKg: number;
  rataHargaGabunganPerKg: number;
  totalModalGabunganRp: number;
}

export interface ItemBarangTokoMasukBos {
  idFaktur: string;
  tanggal: string;
  jam: string;
  namaSupplier: string;
  namaProduk: string;
  kategori: string;
  qty: number;
  satuan: string;
  hargaBeli: number;
  subtotal: number;
  metodePembayaran: string;
  rekeningSumber: string;
}

export interface RekapHarianBosLengkapResponse {
  tanggal: string; // DD/MM/YYYY
  tanggalIso: string; // YYYY-MM-DD
  daftarTanggalTersedia: string[]; // DD/MM/YYYY sorted newest first
  // Ringkasan Arus Kas Operasional (Kasir + Bank PT)
  totalUangMasuk: number;
  totalUangMasukKasirTunai: number;
  totalUangMasukBank: number;
  totalUangKeluar: number;
  totalUangKeluarKasirTunai: number;
  totalUangKeluarBank: number;
  arusKasBersih: number;
  arusKasBersihKasirTunai: number;
  rincianKategoriMasuk: Array<{ label: string; total: number; kasirTunai: number; bank: number; count: number }>;
  rincianKategoriKeluar: Array<{ label: string; total: number; kasirTunai: number; bank: number; count: number }>;
  detailUangMasuk: ItemDetailArusKasBos[];
  detailUangKeluar: ItemDetailArusKasBos[];
  detailMutasiKasirBerangkas: ItemDetailArusKasBos[];
  kesimpulanKasirBerangkas: KesimpulanKasirBerangkasBos;
  // Rekapan Barang Masuk per Hari & Akumulasi per Komoditas
  komoditasHarianList: KolomKomoditasMasukBos[];
  komoditasAkumulasiList: KolomKomoditasMasukBos[];
  totalKgStokLamaHariIni: number;
  totalModalStokLamaHariIni: number;
  totalKgHasilBumiHariIni: number;
  totalRpHasilBumiHariIni: number;
  totalKgStokGabunganHariIni: number;
  totalUangModalHbDikeluarkan: number;
  barangTokoMasukHariIni: ItemBarangTokoMasukBos[];
  totalRpBarangTokoHariIni: number;
}
export interface InvoiceSuratJalanDetailItem {
  id: string;
  deskripsi: string;
  platTruk?: string;
  tonaseAwalKg: number;
  tonaseAkhirKg: number;
  susutKg: number;
  basisMitra: number;
  basisBuyer: number;
  rendemen: number;
  hargaPerKgMitra: number;
  hargaPerKgBuyer: number;
  subtotalMitra: number;
  subtotalBuyer: number;
  keterangan?: string;
}

export interface InvoiceSuratJalanRecord {
  id: string;
  noInvoice: string;
  tanggal: string; // DD/MM/YYYY
  jam?: string;
  idMitra: string;
  namaMitra: string;
  komoditasNama: string;
  kategoriKode?: string;
  platTruk?: string;
  tonaseAwalKg: number;
  tonaseAkhirKg: number;
  susutKg: number;
  basisMitra: number;
  basisBuyer: number;
  rendemen: number;
  hargaPerKgMitra: number;
  hargaPerKgBuyer: number;
  totalPenjualanMitra: number; // Sum of detail subtotals (or Tonase Akhir * hargaPerKgMitra)
  totalPenjualanBuyer: number; // Sum of buyer detail subtotals (or Tonase Akhir * hargaPerKgBuyer)
  detailItems?: InvoiceSuratJalanDetailItem[]; // Multi-partai / multi-detail baris invoice
  catatan?: string;
  marginHargaPt: number; // totalPenjualanBuyer - totalPenjualanMitra
  pajakNominal: number; // 0.25% * totalPenjualanMitra
  komisiNominal: number; // Komisi jasa jual PT WAP
  kasbonNominal: number; // Potongan kasbon / piutang mitra
  potongPiutang: boolean;
  potonganLainLabel?: string;
  potonganLainNominal?: number;
  tambahanLabel?: string;
  tambahanNominal?: number;
  totalKeuntunganPt: number; // marginHargaPt + komisiNominal
  totalPotongan: number;
  jumlahPembayaranMitra: number; // Hak bersih mitra
  rekeningPtKode: string; // e.g. BNI01
  statusPembayaranMitra: 'PENDING' | 'LUNAS'; // Pending Order vs Langsung Bayar
  sumberBarang?: 'MITRA' | 'STOK_HB_PT'; // Titip jual mitra vs penjualan stok barang HB sendiri (PT)
  noPenjualanHasilBumi?: string; // Referensi JHB jika ditarik dari penjualan stok HB
  rekapCtrId?: string; // ID kontrak CTR di Rekap CTR WAP (mencegah salah masuk kontrak saat kontrak berdekatan)
  rekapCtrNoUrut?: number; // No urut kontrak CTR (misal 28, 29)
  rekapCtrNoKontrak?: string; // Nomor/kode kontrak resmi (misal LDC-08/11)
  catatArusKas?: boolean; // false jika hanya arsip administrasi surat jalan tanpa menggandakan kas
  // Tahap 1: Terima Uang Buyer ke Rekening PT (Pass-Through)
  statusUangBuyer?: 'BELUM_DITERIMA' | 'DITERIMA';
  tanggalUangBuyerMasuk?: string;
  jamUangBuyerMasuk?: string;
  nominalUangBuyerMasuk?: number;
  rekeningTerimaBuyerKode?: string;
  catatanUangBuyer?: string;
  // Tahap 2: Pembayaran / Pencairan Hak Bersih ke Mitra
  tanggalBayarMitra?: string;
  jamBayarMitra?: string;
  catatArusKasBayarMitra?: boolean; // true jika pencairan ke mitra memotong saldo rekening bank riil
  rekeningBayarMitraKode?: string;
  nominalBayarMitraAktual?: number;
  idUangMasukBuyer?: string;
  idUangMasukKomisi?: string;
  idPengeluaranBayarMitra?: string;
  idBayarBonMitra?: string;
  createdAt: string;
}

// ==========================================
// AUDIT STOK BARANG TOKO (KULAKAN -> OPNAME -> PENJUALAN -> STOK RIIL)
// ==========================================
export type AuditStokMovementKind =
  | 'STOK_AWAL'
  | 'KULAKAN'
  | 'PENJUALAN'
  | 'PEMAKAIAN'
  | 'INTERNAL_PT'
  | 'KOREKSI_OPNAME'
  | 'SINKRON_SISTEM';

export interface AuditStokMovementItem {
  id: string;
  jenis: AuditStokMovementKind;
  arah: 'AWAL' | 'MASUK' | 'KELUAR' | 'KOREKSI';
  tanggal: string;
  jam: string;
  sortKey: string;
  idReferensi: string;
  noFaktur?: string;
  pihakTerkait: string;
  metode?: string;
  qty: number;
  deltaQty: number;
  hargaSatuan: number;
  hppSatuan?: number;
  subtotal: number;
  labaKotor?: number;
  saldoSebelum: number;
  saldoSetelah: number;
  keterangan: string;
}

export interface AuditStokOpnameLog {
  id: string;
  kodeProduk: string;
  namaProduk: string;
  satuan: string;
  tanggal: string;
  jam: string;
  petugas: string;
  mode: 'OPNAME_FISIK' | 'SINKRON_KE_AUDIT' | 'SET_STOK_AWAL';
  stokSistemSebelum: number;
  stokHitunganSebelum: number;
  stokFisikRiil: number;
  selisihVsAudit: number;
  selisihVsSistem: number;
  catatan: string;
  auditLogId?: string;
  createdAt: string;
}

export interface AuditStokProdukSummary {
  kode: string;
  namaProduk: string;
  kategori: string;
  satuan: string;
  hargaBeli: number;
  hargaJual: number;
  minimum: number;
  stokAwalMaster: number;
  isStokAwalTercatat: boolean;
  keteranganStokAwal?: string;
  stokAwalPeriode: number;
  totalMasukKulakan: number;
  nilaiMasukKulakan: number;
  jumlahNotaKulakan: number;
  totalKeluarPenjualan: number;
  qtyTerjualKomersial: number;
  qtyPemakaianInternal: number;
  nilaiOmzetPenjualan: number;
  nilaiHppPenjualan: number;
  totalLabaKotorPenjualan: number;
  jumlahNotaPenjualan: number;
  totalKoreksiOpname: number;
  jumlahKoreksiOpname: number;
  stokHitunganAudit: number;
  stokSistemSaatIni: number;
  selisihSistemVsAudit: number;
  stokFisikTerakhir?: number;
  tanggalAuditTerakhir?: string;
  catatanAuditTerakhir?: string;
  nilaiAsetStokAudit: number;
  nilaiAsetStokSistem: number;
  statusAudit: 'COCOK' | 'SELISIH' | 'MINUS' | 'BELUM_SET_AWAL';
  updateTerakhir: string;
  movements: AuditStokMovementItem[];
}

export interface AuditStokResponse {
  generatedAt: string;
  periodeLabel: string;
  isFilteredPeriod: boolean;
  summary: {
    totalProdukFisik: number;
    totalProdukTanpaStok: number;
    totalItemCocok: number;
    totalItemSelisih: number;
    totalItemBelumSetAwal: number;
    totalItemStokMenipis: number;
    totalQtyMasukKulakan: number;
    totalNilaiMasukKulakan: number;
    totalQtyKeluarPenjualan: number;
    totalNilaiOmzetPenjualan: number;
    totalLabaKotorPenjualan: number;
    totalNilaiAsetStokAudit: number;
    totalNilaiAsetStokSistem: number;
  };
  items: AuditStokProdukSummary[];
  recentAuditLogs: AuditStokOpnameLog[];
}

export interface RekapCtrPartaiRow {
  id: string;
  basisWap: number;
  basisSuplayer: number;
  namaSuplayer: string;
  idMitra?: string;
  qtySuplayer?: number | null;
  tglMasuk?: string;
  truck?: string;
  qtyAwal?: number | null;
  qtyAkhir: number;
  rendemen: number;
  pajakNominal?: number | null;
  komisiNominal: number;
  cekList: boolean;
  statusPencairan?: 'PENDING' | 'LUNAS';
  highlightYellow?: boolean;
  highlightTglYellow?: boolean;
  highlightQtyAwalYellow?: boolean;
  sourceType?: 'MANUAL' | 'SURAT_JALAN' | 'PENJUALAN_HB';
  sourceRefId?: string;
  isStokHbPt?: boolean;
  hargaBuyerManual?: number | null; // Override harga/kg aktual dari invoice buyer tanpa mengubah basis/rendemen
  hargaSuplayerManual?: number | null; // Override harga/kg mitra tanpa mengubah basis/rendemen
  keterangan?: string;
}

export const KONTRAK_TOLERANSI_MAKS_KG = 1000;
export const NAMA_SUPLAYER_STOK_SENDIRI = 'GUDANG WIJAYA AGRO';

export interface RekapCtrContract {
  id: string;
  noUrut: number;
  noKontrak?: string; // Nomor / kode kontrak resmi pembeda antar kontrak berdekatan (misal LDC-08/11)
  tglCtr: string;
  gudang: string;
  qtyCtr: number;
  toleransiLebihKg?: number; // Toleransi kelebihan tonase (default 1.000 Kg / 1 Ton, maksimal 1.000 Kg)
  statusKontrak?: 'AKTIF' | 'SELESAI'; // Penanda kontrak masih berjalan vs sudah tutup
  openingCumulativeLr?: number;
  rows: RekapCtrPartaiRow[];
}

export function isInternalMilikSendiriSuratJalan(inv?: {
  sumberBarang?: 'MITRA' | 'STOK_HB_PT';
  idMitra?: string;
  namaMitra?: string;
} | null): boolean {
  if (!inv) return false;
  if (inv.sumberBarang === 'STOK_HB_PT' || inv.idMitra === 'STOK_HB_PT') return true;
  const nama = String(inv.namaMitra || '').trim().toUpperCase();
  if (!nama) return false;
  return (
    nama === 'GUDANG WIJAYA AGRO' ||
    nama === 'GWA' ||
    nama === 'PT WIJAYA AGRO PERKASA' ||
    nama === 'PT WAP' ||
    nama === 'CV WIJAYA AGRO' ||
    nama.includes('GUDANG WIJAYA AGRO') ||
    nama.includes('STOK HB (PT WAP)') ||
    nama.includes('STOK HB PT')
  );
}

export interface SuratJalanKeuntunganPtEntry {
  id: string;
  noInvoice: string;
  tanggal: string;
  jam: string;
  namaMitra: string;
  buyerKode: string;
  marginHargaPt: number;
  komisiNominal: number;
  nominal: number;
  rekeningFisik: string;
  statusLabel: string;
  keterangan: string;
  createdAt?: string;
}

/**
 * Menentukan apakah entri db.uangMasuk harus dikecualikan dari pencatatan Arus Kas Divisi & Laba Rugi Divisi:
 * - Mutasi non-riil (SINKRON / PIUTANG / BON01)
 * - Dana titipan pass-through buyer Surat Jalan (SETTLEMENT_BUYER_SJ / PENJUALAN_SURAT_JALAN)
 * - Potongan / Pelunasan Bon Mitra (PELUNASAN_BON / Potong Kasbon dari Invoice) karena bukan pendapatan/arus kas PT
 */
export function isExcludedUangMasukFromDivisiCashflow(um?: {
  kategori?: string;
  metode?: string;
  rekeningTujuan?: string;
  keterangan?: string;
} | null): boolean {
  if (!um) return true;
  if (
    um.metode === 'SINKRON' ||
    um.rekeningTujuan === 'SINKRON' ||
    um.metode === 'PIUTANG' ||
    um.rekeningTujuan === 'BON01'
  ) {
    return true;
  }
  const kat = String(um.kategori || '').trim().toUpperCase();
  if (
    kat === 'SETTLEMENT_BUYER_SJ' ||
    kat === 'PENJUALAN_SURAT_JALAN' ||
    kat === 'PELUNASAN_BON'
  ) {
    return true;
  }
  const ket = String(um.keterangan || '').trim().toLowerCase();
  if (ket.startsWith('potong kasbon dari inv') || ket.startsWith('potong piutang dari')) {
    return true;
  }
  return false;
}

/**
 * Menghitung pencatatan Arus Kas Divisi PT Wijaya Agro Perkasa (REK-WAP)
 * yang berasal dari Keuntungan Surat Jalan: Selisih Basis (Margin PT) + Komisi PT.
 * Otomatis mencegah double-count jika keuntungan/komisi invoice tersebut sudah tercatat di db.uangMasuk.
 */
export function computeSuratJalanKeuntunganPtEntries(
  suratJalan?: InvoiceSuratJalanRecord[],
  uangMasuk?: TransaksiUangMasuk[]
): SuratJalanKeuntunganPtEntry[] {
  const entries: SuratJalanKeuntunganPtEntry[] = [];
  const umList = Array.isArray(uangMasuk) ? uangMasuk : [];

  for (const sj of suratJalan || []) {
    const isOwn = isInternalMilikSendiriSuratJalan(sj);
    const rawMargin = Math.max(
      0,
      Math.round(
        Number(sj.marginHargaPt) ||
          Math.max(
            0,
            (Number(sj.totalPenjualanBuyer) || 0) - (Number(sj.totalPenjualanMitra) || 0)
          )
      )
    );
    const marginPt = isOwn ? 0 : rawMargin;
    const komisiTotal = Math.max(0, Math.round(Number(sj.komisiNominal) || 0));
    const grossKeuntunganPt = marginPt + komisiTotal;
    if (grossKeuntunganPt <= 0) continue;

    // Cek apakah keuntungan/komisi untuk invoice ini sudah pernah dicatat di db.uangMasuk
    // (mis. entri lama KOMISI_SURAT_JALAN yang sudah mencakup gabungan Selisih Basis + Komisi)
    let alreadyInUangMasuk = 0;
    for (const um of umList) {
      if (isExcludedUangMasukFromDivisiCashflow(um)) continue;
      const matchById = Boolean(sj.idUangMasukKomisi && um.idTransaksi === sj.idUangMasukKomisi);
      const matchByInvKomisi = Boolean(
        sj.noInvoice &&
          (um.kategori === 'KOMISI_SURAT_JALAN' || um.kategori === 'JASA_PENJUALAN_PT') &&
          String(um.keterangan || '').includes(sj.noInvoice)
      );
      if (matchById || matchByInvKomisi) {
        alreadyInUangMasuk += Math.max(0, Math.round(Number(um.nominal) || 0));
      }
    }

    const totalNominal = Math.max(0, grossKeuntunganPt - alreadyInUangMasuk);
    if (totalNominal <= 0) continue;

    // Pecah sisa nominal yang belum tercatat menjadi porsi Selisih Basis & Komisi untuk uraian yang akurat
    const komisiCovered = Math.min(komisiTotal, alreadyInUangMasuk);
    const marginCovered = Math.min(marginPt, Math.max(0, alreadyInUangMasuk - komisiCovered));
    const marginNet = Math.max(0, marginPt - marginCovered);
    const komisiNet = Math.max(0, komisiTotal - komisiCovered);

    const rincianParts: string[] = [];
    if (marginNet > 0) {
      rincianParts.push(`Selisih Basis Rp ${marginNet.toLocaleString('id-ID')}`);
    }
    if (komisiNet > 0) {
      rincianParts.push(`Komisi Rp ${komisiNet.toLocaleString('id-ID')}`);
    }

    const statusLabel =
      sj.statusPembayaranMitra === 'LUNAS'
        ? 'Lunas'
        : sj.statusUangBuyer === 'DITERIMA'
        ? 'Dana Buyer Masuk'
        : 'Pending Buyer';

    const buyerKode = (sj.kategoriKode || '').trim().toUpperCase();
    entries.push({
      id: `SJ-PT-${sj.noInvoice || sj.id}`,
      noInvoice: sj.noInvoice || sj.id,
      tanggal: sj.tanggalUangBuyerMasuk || sj.tanggalBayarMitra || sj.tanggal,
      jam: sj.jamUangBuyerMasuk || sj.jamBayarMitra || sj.jam || '00:00:00',
      namaMitra: sj.namaMitra || 'Mitra',
      buyerKode,
      marginHargaPt: marginNet,
      komisiNominal: komisiNet,
      nominal: totalNominal,
      rekeningFisik:
        sj.rekeningTerimaBuyerKode || sj.rekeningBayarMitraKode || sj.rekeningPtKode || 'BNI01',
      statusLabel,
      keterangan: `Keuntungan Surat Jalan ${sj.noInvoice} (${sj.namaMitra}${
        buyerKode ? ` · ${buyerKode}` : ''
      }): ${rincianParts.join(' + ')} [${statusLabel}]`,
      createdAt: sj.createdAt,
    });
  }

  return entries;
}

/**
 * Mengidentifikasi produk/item kategori ALAT atau 6 item sewa armada/alat berat
 * (Sewa Dump, Sewa Truck, Sewa L300, Sewa Towing/Toing, Sewa Exca 1, Sewa Exca 2)
 * yang masuk ke divisi Wijaya Transport.
 */
export function isWijayaTransportAlatItem(kategori?: string, namaProduk?: string): boolean {
  const kat = String(kategori || '').trim().toUpperCase();
  if (kat === 'ALAT') return true;
  const nama = String(namaProduk || '').trim().toUpperCase();
  if (!nama) return false;
  return (
    nama.includes('SEWA DUMP') ||
    nama.includes('SEWA TRUCK') ||
    nama.includes('SEWA TRUK') ||
    nama.includes('SEWA L300') ||
    nama.includes('SEWA TOWING') ||
    nama.includes('SEWA TOING') ||
    nama.includes('SEWA EXCA 1') ||
    nama.includes('SEWA EXCA 2') ||
    nama.includes('SEWA EXCA')
  );
}

/**
 * Menghitung uang fisik bersih yang benar-benar masuk ke Kas/Bank kantor dari transaksi Penjualan / Sewa Alat
 * setelah dikurangi potongan uang jalan yang dibayar langsung oleh customer ke sopir.
 */
export function getPenjualanKasMasukBersih(p?: {
  totalNominal?: number;
  potonganUangJalan?: number;
}): number {
  const gross = Math.max(0, Math.round(Number(p?.totalNominal) || 0));
  const pot = Math.max(0, Math.round(Number(p?.potonganUangJalan) || 0));
  return Math.max(0, gross - pot);
}

/**
 * Menentukan apakah sumber pengeluaran bersifat Non-Kas (tidak mengurangi saldo KAS01/Bank PT):
 * SINKRON, STOK_INTERNAL (pemakaian stok), atau POTONG_LANGSUNG (uang jalan dibayar langsung customer ke sopir).
 */
export function isNonKasRekeningSumber(rekeningSumber?: string, isNonKasFlag?: boolean): boolean {
  if (isNonKasFlag) return true;
  const clean = String(rekeningSumber || '').trim().toUpperCase();
  return (
    clean === 'SINKRON' ||
    clean === 'STOK_INTERNAL' ||
    clean === 'POTONG_LANGSUNG' ||
    clean === 'HUTANG_MITRA'
  );
}

export interface DivisionPayrollOutEntry {
  id: string;
  refId: string;
  source: 'UPAH_HARIAN' | 'PENGGJIAN';
  tanggal: string;
  jam: string;
  namaKaryawan: string;
  divisi?: string;
  rekeningSumber?: string;
  metode: string;
  nominal: number;
  statusLabel: string;
  keterangan: string;
  createdAt?: string;
}

/**
 * Mendeteksi slip penggajian bulan sebelumnya (mis. Gaji Bulan Oktober 2026 yang dicairkan di awal November 2026)
 * agar tidak membebani OUT arus kas divisi bulan berjalan — arus kas divisi fokus ke gaji berjalan bulan aktif.
 */
export function isPreviousMonthPayrollSlip(sl: TransaksiPenggajian): boolean {
  const ket = String(sl.keterangan || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const per = String(sl.periodeBulan || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (ket.includes('BULAN SEBELUMNYA') || ket.includes('BULAN LALU')) return true;
  if (per.includes('BULAN SEBELUMNYA') || per.includes('BULAN LALU')) return true;

  const MONTHS = [
    'JANUARI',
    'FEBRUARI',
    'MARET',
    'APRIL',
    'MEI',
    'JUNI',
    'JULI',
    'AGUSTUS',
    'SEPTEMBER',
    'OKTOBER',
    'NOVEMBER',
    'DESEMBER',
  ];
  const parts = String(sl.tanggal || '').trim().split('/');
  const txMonthIdx = parts.length === 3 ? Number(parts[1]) - 1 : -1;
  for (let i = 0; i < MONTHS.length; i++) {
    const mName = MONTHS[i];
    const mentionedInPer = new RegExp(`\\b${mName}\\b`).test(per);
    const mentionedInKet = new RegExp(`GAJI\\s+(BULAN\\s+)?${mName}\\b`).test(ket);
    if ((mentionedInPer || mentionedInKet) && txMonthIdx >= 0 && i !== txMonthIdx) {
      return true;
    }
  }
  return false;
}

/**
 * Menghitung seluruh beban upah/gaji karyawan per divisi (OUT Arus Kas Divisi) secara akurat tanpa double-count:
 * 1. Seluruh catatan kerja/upah harian (db.upahHarian) — BAIK YANG BELUM DICAIRKAN ('TERCATAT') MAUPUN SUDAH DICAIRKAN ('SUDAH_DIBAYAR') —
 *    dicatat langsung sebagai OUT di divisi & tanggal kerja masing-masing baris (mis. Argon Widodo SURJAL di PT Wijaya Agro Perkasa).
 * 2. Slip pencairan gaji bulan sebelumnya (mis. Gaji Oktober dicairkan di awal November) dikecualikan dari OUT divisi
 *    agar arus kas divisi fokus pada gaji berjalan & IN/OUT bulan aktif (pencairan fisiknya tetap tercatat di KAS01).
 * 3. Slip pencairan (db.penggajian) bulan berjalan yang melunasi catatan upahHarian hanya menambahkan selisih tambahan (bonus/pokok di atas total upahHarian terkait),
 *    sehingga saat nanti gaji dicairkan tidak pernah terjadi double-count atau perpindahan divisi/bulan.
 */
export function computeDivisionPayrollEntries(
  upahHarian?: CatatanUpahHarian[],
  penggajian?: TransaksiPenggajian[]
): DivisionPayrollOutEntry[] {
  const entries: DivisionPayrollOutEntry[] = [];
  const upahById = new Map<string, CatatanUpahHarian>();
  const settledIdsByPayrollId = new Map<string, Set<string>>();

  const addSettledLink = (payrollId: string | undefined, upahId: string) => {
    if (!payrollId) return;
    let set = settledIdsByPayrollId.get(payrollId);
    if (!set) {
      set = new Set<string>();
      settledIdsByPayrollId.set(payrollId, set);
    }
    set.add(upahId);
  };

  for (const u of upahHarian || []) {
    if (!u || !u.id) continue;
    upahById.set(u.id, u);
    const nom = Math.round(Number(u.totalUpahHarian ?? u.jumlah ?? u.upahHarian) || 0);
    if (nom <= 0) continue;

    if (u.status === 'SUDAH_DIBAYAR' && u.idPayrollSettlement) {
      addSettledLink(u.idPayrollSettlement, u.id);
    }

    // Jika baris ini adalah Sisa Gaji Belum Cair (carry-over dari termin sebelumnya) yang berasal dari
    // upah harian (sudah dihitung sebagai beban divisi saat dicatat) atau gaji bulan sebelumnya,
    // jangan push beban divisi duplikat (cukup masuk upahById & settledIdsByPayrollId agar termin berikutnya tidak double-count).
    if (u.isSisaGajiTermin && (u.asalDariUpahHarian || u.isBulanSebelumnya)) {
      continue;
    }

    const isPaid = u.status === 'SUDAH_DIBAYAR';
    const itemLabel = (u.item || 'Kerja Harian').trim();
    const detailKet = (u.keterangan || '').trim();
    const ketSuffix = detailKet && detailKet.toUpperCase() !== itemLabel.toUpperCase() ? ` — ${detailKet}` : '';
    const statusTag = isPaid ? 'Sudah Cair' : 'Belum Cair / Hutang Upah';

    entries.push({
      id: `UPH-OUT-${u.id}`,
      refId: u.id,
      source: 'UPAH_HARIAN',
      tanggal: u.tanggalKerja,
      jam: '00:00:00',
      namaKaryawan: u.namaKaryawan || 'Karyawan',
      divisi: u.divisi,
      rekeningSumber: u.rekening || 'HUTANG',
      metode: isPaid ? 'UPAH_CAIR' : 'HUTANG_UPAH',
      nominal: nom,
      statusLabel: statusTag,
      keterangan: `Upah ${itemLabel}: ${u.namaKaryawan || 'Karyawan'}${ketSuffix} [${statusTag}]`,
      createdAt: u.createdAt,
    });
  }

  for (const g of penggajian || []) {
    if (!g || !g.id) continue;
    for (const uid of g.daftarUpahHarianIds || []) {
      addSettledLink(g.id, uid);
    }
  }

  for (const g of penggajian || []) {
    if (!g || !g.id) continue;
    // Abaikan pencairan gaji bulan sebelumnya (mis. Gaji Oktober dicairkan di awal November) dari OUT divisi
    if (isPreviousMonthPayrollSlip(g)) continue;

    const settledSet = settledIdsByPayrollId.get(g.id);
    let settledUpahSum = 0;
    if (settledSet && settledSet.size > 0) {
      for (const uid of settledSet) {
        const u = upahById.get(uid);
        if (u) {
          settledUpahSum += Math.round(Number(u.totalUpahHarian ?? u.jumlah ?? u.upahHarian) || 0);
        }
      }
    }

    let nominal = 0;
    if (settledUpahSum > 0) {
      const gross = Math.round(Number(g.totalGajiKotor) || Number(g.gajiBersihDibayar) || 0);
      nominal = Math.max(0, gross - settledUpahSum);
    } else {
      nominal = Math.round(Number(g.gajiBersihDibayar) || 0);
    }

    if (nominal <= 0) continue;

    entries.push({
      id: g.id,
      refId: g.slipNomor || g.id,
      source: 'PENGGJIAN',
      tanggal: g.tanggal,
      jam: g.jam || '00:00:00',
      namaKaryawan: g.namaKaryawan || 'Karyawan',
      divisi: g.divisi,
      rekeningSumber: g.rekeningSumber || '-',
      metode: g.metodePembayaran || g.rekeningSumber || 'TUNAI',
      nominal,
      statusLabel: 'Slip Gaji Dicairkan',
      keterangan:
        settledUpahSum > 0
          ? `Tambahan Gaji / Bonus: ${g.namaKaryawan} (${g.periodeBulan || g.tipeGaji})`
          : `Gaji / Upah Karyawan: ${g.namaKaryawan} (${g.periodeBulan || g.tipeGaji})`,
    });
  }

  return entries;
}

/**
 * Mengubah tanggal transaksi bisnis (DD/MM/YYYY, DD-MM-YYYY, atau YYYY-MM-DD) + jam (HH:mm:ss)
 * menjadi epoch milliseconds untuk pengurutan kronologis yang konsisten di seluruh aplikasi.
 */
export function parseTransactionDateTimeMs(item?: {
  tanggal?: string;
  tanggalKerja?: string;
  jam?: string;
  createdAt?: string;
} | null): number {
  if (!item) return 0;
  const rawDate = String(item.tanggal || item.tanggalKerja || '').trim();
  const rawJam = String(item.jam || '00:00:00').trim();
  const [hh, min, ss] = rawJam.split(':').map(Number);

  if (rawDate) {
    const sep = rawDate.includes('/') ? '/' : rawDate.includes('-') ? '-' : '';
    if (sep) {
      const strParts = rawDate.split(sep);
      const numParts = strParts.map(Number);
      if (numParts.length === 3 && numParts.every((n) => !Number.isNaN(n))) {
        if (strParts[0].length === 4) {
          const [yyyy, mm, dd] = numParts;
          return new Date(yyyy, mm - 1, dd, hh || 0, min || 0, ss || 0).getTime();
        }
        const [dd, mm, yyyy] = numParts;
        return new Date(yyyy, mm - 1, dd, hh || 0, min || 0, ss || 0).getTime();
      }
    }
  }
  if (item.createdAt) {
    const ms = new Date(item.createdAt).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

/** Mengurutkan daftar transaksi berdasarkan tanggal & jam terbaru terlebih dahulu (descending). */
export function sortTransactionsByDateDesc<
  T extends { tanggal?: string; tanggalKerja?: string; jam?: string; createdAt?: string }
>(list?: T[] | null): T[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const diff = parseTransactionDateTimeMs(b) - parseTransactionDateTimeMs(a);
    if (diff !== 0) return diff;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

/** Mengurutkan daftar transaksi secara kronologis dari tanggal & jam terlama ke terbaru (ascending). */
export function sortTransactionsByDateAsc<
  T extends { tanggal?: string; tanggalKerja?: string; jam?: string; createdAt?: string }
>(list?: T[] | null): T[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const diff = parseTransactionDateTimeMs(a) - parseTransactionDateTimeMs(b);
    if (diff !== 0) return diff;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

// ==========================================
// DAFTAR TAGIHAN PIUTANG MITRA (MINGGUAN & MUSIMAN)
// ==========================================
export type KlasifikasiTagihanPiutang = 'MINGGUAN' | 'MUSIMAN';

export function normalizeKlasifikasiTagihanPiutang(raw: unknown): KlasifikasiTagihanPiutang {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'MUSIMAN') return 'MUSIMAN';
  return 'MINGGUAN';
}

export interface TagihanPiutangMitraItem {
  id: string;
  idMitra: string;
  namaMitraSnapshot: string;
  klasifikasi?: KlasifikasiTagihanPiutang; // Default backward-compatible: 'MINGGUAN'
  hariTagihan: string; // Default: 'SENIN' untuk MINGGUAN, 'MUSIMAN' untuk MUSIMAN
  catatan?: string;
  nominalTargetMingguan?: number;
  urutan?: number;
  ditambahkanPada: string; // ISO timestamp
  ditambahkanTanggal: string; // DD/MM/YYYY WIB
  ditambahkanOleh?: string;
  updateTerakhir?: string; // ISO timestamp
  ditagihkanPeriode?: string; // Tanggal Senin siklus minggu ditagihkan (DD/MM/YYYY) agar reset otomatis tiap minggu baru
  terakhirDitagihkanPada?: string; // ISO timestamp
  terakhirDitagihkanTanggal?: string; // DD/MM/YYYY WIB
  terakhirDitagihkanJam?: string; // HH:mm:ss WIB
  terakhirDitagihkanFormat?: 'PDF' | 'JPG' | 'PNG' | 'MANUAL';
}

export interface TagihanPiutangMitraLiveRow {
  id: string;
  idMitra: string;
  kodeMitra: string;
  namaMitra: string;
  roleMitra: RoleMitra;
  telepon: string;
  alamat: string;
  fotoMitra?: string;
  klasifikasi: KlasifikasiTagihanPiutang;
  hariTagihan: string;
  catatan: string;
  nominalTargetMingguan: number;
  urutan: number;
  ditambahkanPada: string;
  ditambahkanTanggal: string;
  saldoPiutangSaatIni: number; // Real-time piutang bersih yg perlu ditagihkan = max(0, saldoPiutangKotor - saldoTitipan)
  saldoPiutangKotor: number; // Total bon kotor sebelum dikurangi titipan
  kasbonBarang: number;
  kasbonUang: number;
  nominalNotaNgunci: number;
  saldoTitipan: number;
  statusTagihan: 'LUNAS' | 'BELUM_LUNAS';
  keteranganStatus: string;
  sudahBayarMingguIni: boolean;
  totalBayarMingguIni: number;
  jumlahBayarMingguIni: number;
  sudahDitagihkanMingguIni: boolean;
  terakhirDitagihkanTanggal?: string;
  terakhirDitagihkanJam?: string;
  terakhirDitagihkanFormat?: 'PDF' | 'JPG' | 'PNG' | 'MANUAL';
  pembayaranTerakhir: {
    idTransaksi: string;
    tanggal: string;
    jam: string;
    nominal: number;
    metode: string;
    rekeningTujuan: string;
    keterangan: string;
  } | null;
}

export interface TagihanPiutangMitraSummary {
  generatedAt: string;
  hariIniLabel: string;
  periodeMingguIniLabel: string;
  totalMitraTerdaftar: number;
  jumlahMingguan: number;
  jumlahMusiman: number;
  totalSaldoPiutangMingguan: number;
  totalSaldoPiutangMusiman: number;
  jumlahBelumLunas: number;
  jumlahLunas: number;
  jumlahSudahBayarMingguIni: number;
  jumlahSudahDitagihkanMingguIni: number;
  totalSaldoPiutangTersisa: number;
  totalBayarMingguIni: number;
  items: TagihanPiutangMitraLiveRow[];
}

// ==========================================
// TUTUP BUKU BULANAN & ARSIP LENGKAP BULANAN
// ==========================================
export interface TutupBukuRekeningRow {
  kode: string;
  nama: string;
  nomorRekening: string;
  kategori: KategoriRekening;
  saldoAkhir: number;
}

export interface TutupBukuKomoditasHbRow {
  kode: string;
  nama: string;
  satuan: string;
  stokAwalBulanKg: number;
  masukBulanIniKg: number;
  masukBulanIniNominal: number;
  terjualBulanIniKg: number;
  terjualBulanIniOmzet: number;
  labaBulanIni: number;
  stokAkhirReadyKg: number;
  rataRataModalPerKg: number;
  nilaiModalAkhir: number;
}

export interface TutupBukuStokBarangRow {
  kode: string;
  nama: string;
  kategori: string;
  satuan: string;
  divisi: 'WT' | 'CVWA' | 'OKUSSA' | 'WK';
  stokAkhir: number;
  hargaBeli: number;
  hargaJual: number;
  nilaiModal: number;
  nilaiJual: number;
}

export interface TutupBukuMitraSaldoRow {
  id: string;
  kode: string;
  nama: string;
  role: RoleMitra;
  isBuyer: boolean;
  piutangKotor: number;
  saldoTitipan: number;
  piutangBersih: number;
  titipanBersih: number;
}

export interface TutupBukuDivisiRow {
  idDivisi: string;
  kodeSingkat: string;
  nama: string;
  themeKey: 'WAP' | 'GWA' | 'CVWA' | 'WT' | 'BRILINK' | 'OKUSSA' | 'WK' | 'OTHER';
  inNominal: number;
  outNominal: number;
  barangNominal: number;
  labaRugi: number;
}

export interface TutupBukuGajiRow {
  id: string;
  nama: string;
  jabatan: string;
  gajiHarian: number;
  gajiBulanan: number;
  total: number;
}

export interface TutupBukuPengeluaranRow {
  no: number;
  kode: string;
  nama: string;
  kelompok: KelompokItemPengeluaran;
  nominal: number;
  jumlahTrx: number;
}

export interface TutupBukuRingkasanKategoriTrx {
  kategori: string;
  label: string;
  jumlahTrx: number;
  totalMasuk: number;
  totalKeluar: number;
  totalNominal: number;
}

export interface ArsipTutupBukuBulanan {
  id: string; // "TB-2026-11"
  periodeKey: string; // "2026-11"
  bulan: number; // 1..12
  tahun: number;
  periodeLabel: string; // "NOVEMBER 2026"
  periodeBerikutnyaKey: string; // "2026-12"
  periodeBerikutnyaLabel: string; // "DESEMBER 2026"
  tanggalPembukaBerikutnya: string; // "01/12/2026"
  tanggalTutupBuku: string; // DD/MM/YYYY WIB
  jamTutupBuku: string; // HH:mm:ss WIB
  closedAt: string; // ISO
  ditutupOleh: string;
  catatanTutupBuku: string;
  sudahStokOpname: boolean;
  jumlahLogStokOpnameBulanIni: number;

  // 1. MODAL PEMBUKA BULAN BERIKUTNYA (TANGGAL 1 BULAN DEPAN)
  modalPembukaKas: {
    totalKasPerusahaan: number;
    saldoKasTunai: number;
    saldoBankPerusahaan: number;
    totalKasTitipKaryawan: number;
    totalSaldoAnakPerusahaan: number;
    rincianRekening: TutupBukuRekeningRow[];
  };
  modalPembukaHasilBumi: {
    totalStokReadyKg: number;
    totalNilaiModalHb: number;
    rincianKomoditas: TutupBukuKomoditasHbRow[];
  };
  modalPembukaStokBarang: {
    totalItemAktif: number;
    totalQtyFisik: number;
    totalNilaiModalBarang: number;
    totalNilaiJualBarang: number;
    perDivisiNilai: {
      wt: number;
      cvWa: number;
      okussa: number;
      wk: number;
    };
    rincianProduk: TutupBukuStokBarangRow[];
  };
  modalPembukaPiutangHutang: {
    totalPiutangMitra: number;
    totalPiutangBuyer: number;
    totalPiutangNonBuyer: number;
    totalHutangTitipanMitra: number;
    notaSuplayer: number;
    totalKasbonUangAktif: number;
    jumlahMitraBerpiutang: number;
    jumlahMitraBertitipan: number;
    rincianMitra: TutupBukuMitraSaldoRow[];
  };
  ringkasanModalBaru: {
    totalKasPerusahaan: number;
    totalModalHasilBumi: number;
    totalModalStokBarang: number;
    totalNilaiBarangKeseluruhan: number;
    notaSuplayer: number;
    totalModalKerjaPembuka: number;
  };

  // 2. PERFORMA & ARUS KAS BULAN DITUTUP
  rekapDivisi: {
    items: TutupBukuDivisiRow[];
    totalIn: number;
    totalOut: number;
    totalBarang: number;
    totalLabaRugi: number;
  };
  rekapGaji: {
    items: TutupBukuGajiRow[];
    subTotGajiHarian: number;
    subTotGajiBulanan: number;
    totalGaji: number;
  };
  rekapPengeluaran: {
    items: TutupBukuPengeluaranRow[];
    totalInventaris: number;
    totalBiasa: number;
    totalPengeluaran: number;
  };
  totalKeluarGabungan: number;
  totalTransaksiBulanIni: number;
  ringkasanPerKategori: TutupBukuRingkasanKategoriTrx[];
}

export interface ArsipTutupBukuLengkapBundle {
  generatedAt: string;
  tanggalCetakWIB: string;
  jamCetakWIB: string;
  statusArsip: 'RESMI_TERTUTUP' | 'PREVIEW_BELUM_DITUTUP';
  profilPerusahaan: ProfilPerusahaan;
  snapshot: ArsipTutupBukuBulanan;
  penjualanHasilBumiBulanIni: TransaksiPenjualanHasilBumi[];
  suratJalanBulanIni: InvoiceSuratJalanRecord[];
  penggajianBulanIni: TransaksiPenggajian[];
  riwayatStokOpnameBulanIni: AuditStokOpnameLog[];
  semuaTransaksiBulanIni: UnifiedTransactionItem[];
}

export interface DeletedTransactionArchiveEntry {
  archiveId: string;
  idTransaksi: string;
  tabel: string;
  labelJenis: string;
  tanggalAsli: string;
  pihakTerkait: string;
  nominal: number;
  rekening: string;
  keterangan: string;
  deletedAt: string;
  deletedTanggal: string;
  deletedJam: string;
  deletedBy: string;
  snapshot?: Record<string, any>;
}

export interface DuplicateTransactionMatch {
  jenis: string;
  id: string;
  tanggal: string;
  jam: string;
  pihak: string;
  nominal: number;
  rekening: string;
  keterangan: string;
  selisihHari: number;
}

export type KategoriDokumenPerusahaan =
  | 'LEGALITAS'
  | 'KONTRAK'
  | 'KEUANGAN'
  | 'SDM'
  | 'ARMADA_ASET'
  | 'OPERASIONAL'
  | 'LAINNYA';

export interface DokumenPerusahaan {
  id: string;
  judul: string;
  kategori: KategoriDokumenPerusahaan;
  divisi: string;
  catatan?: string;
  namaFileAsli: string;
  ekstensi: string;
  mimeType: string;
  ukuranByte: number;
  storageMode: 'LOCAL_AND_CLOUD' | 'LOCAL_ONLY' | 'SUPABASE_STORAGE' | 'SUPABASE_CLOUD';
  cloudRowId?: string;
  cloudStoragePath?: string;
  cloudUrl?: string;
  diunggahOleh: string;
  tanggalUnggah: string;
  jamUnggah: string;
  createdAt: string;
  updatedAt: string;
}

export type RekeningKoranCheckStatus = 'SUDAH_DICEK' | 'PERLU_TINDAK_LANJUT';

export interface RekeningKoranCheckEntry {
  idMitra: string;
  namaMitra: string;
  kodeMitra: string;
  status: RekeningKoranCheckStatus;
  catatan?: string;
  petugas?: string;
  tanggal: string;   // DD/MM/YYYY WIB
  jam: string;       // HH:mm WIB
  checkedAt: string; // ISO timestamp
}

export interface RekeningKoranCheckState {
  siklusLabel: string;
  startedAt: string;
  updatedAt: string;
  lastOpenedMitraId?: string;
  lastOpenedMitraNama?: string;
  lastOpenedMitraKode?: string;
  lastOpenedAt?: string;
  lastOpenedTanggal?: string;
  lastOpenedJam?: string;
  checkedMap: Record<string, RekeningKoranCheckEntry>;
}

/** Item detail perbandingan Harga Asli vs Harga Markup pada satu Nota Proyek */
export interface RekeningKoranMarkupItem {
  nama: string;
  qty: number;
  satuan: string;
  hargaAsli: number;
  hargaMarkup: number;
  subtotalAsli: number;
  subtotalMarkup: number;
}

/**
 * Pencatatan markup opsional untuk Nota Proyek di Rekening Koran Mitra.
 * CATATAN PENTING: Tidak mengubah piutang asli / saldo akumulasi / kas;
 * harga asli tetap masuk piutang mitra, harga markup hanya untuk tagihan ke buyer proyek.
 */
export interface RekeningKoranMarkupEntry {
  key: string;                // `${idMitra}__${idTransaksi}`
  idTransaksi: string;        // ID baris rekening koran / nota induk
  idMitra: string;
  namaMitra: string;
  tanggal: string;            // DD/MM/YYYY
  jam?: string;
  noNota?: string;
  jenis?: string;
  namaProyek?: string;
  buyerProyek?: string;
  uraian: string;
  nominalAsli: number;        // Harga asli (tetap masuk piutang mitra)
  nominalMarkup: number;      // Harga markup (untuk ditagihkan ke buyer proyek)
  selisihMarkup: number;      // nominalMarkup - nominalAsli
  items?: RekeningKoranMarkupItem[];
  catatan?: string;
  updatedAt: string;          // ISO timestamp
}

export interface TambangProyekConfig {
  idMitraTambang: string;     // Default 'MTR-274657' (TAMBANG PULAU KEMUNING)
  namaProyek: string;         // Nama proyek bersama tambang
  anggotaMitraIds: string[];  // Daftar ID Mitra yang terdaftar sebagai anggota Proyek Tambang
  updatedAt: string;          // ISO timestamp
}

/**
 * Karyawan khusus operasional Tambang (terpisah dari db.karyawan & penggajian PT).
 */
export interface KaryawanTambang {
  id: string;                 // KTMB-...
  idMitraLink?: string;       // ID Mitra terkait (MTR-KTMB-...) agar otomatis tampil di Kasbon & Nota Lalu + RK Mitra
  kodeMitraLink?: string;     // Kode Mitra (cth: KTMB01)
  nama: string;
  jabatan: string;            // cth: Sopir L300, Kuli Tambang, Operator, Kuli Muat
  tipeGaji?: 'RIT' | 'HARIAN'; // Default 'RIT' (Driver/Sopir per Rit L300). 'HARIAN' untuk Kuli Tambang harian.
  upahHarianDefault: number;  // Tarif default per Rit L300 (Rp/rit) atau Upah Harian (Rp/hari)
  noHp?: string;
  alamat?: string;
  status: 'AKTIF' | 'NONAKTIF';
  keterangan?: string;
  createdAt: string;          // ISO timestamp
  updatedAt: string;          // ISO timestamp
}

/**
 * Pencatatan gaji harian khusus karyawan Tambang (terpisah dari db.upahHarian & db.penggajian PT).
 * - tipeGaji 'RIT' (default, Driver/Sopir): totalUpah = round(jumlahRit * tarifHarian) + bonusLembur - potongan.
 * - tipeGaji 'HARIAN' (Kuli Tambang): totalUpah = round(jumlahHari * tarifHarian) + bonusLembur - potongan.
 */
export interface GajiHarianTambang {
  id: string;                 // GHT-...
  idKaryawanTambang: string;
  namaKaryawanTambang: string;
  tanggal: string;            // DD/MM/YYYY
  tipeGaji?: 'RIT' | 'HARIAN'; // Skema gaji saat entri dicatat (default 'RIT' untuk kompatibilitas data lama)
  jumlahHari: number;         // 'HARIAN': jumlah hari kerja (0.5/1/2/dst). 'RIT': 1 entri pertama tgl tsb, 0 beda material
  jumlahRit?: number;         // 'RIT': jumlah rit L300 yang dikerjakan (pengali tarifHarian per rit)
  tarifHarian: number;        // Rp per Rit L300 ('RIT') atau Rp per Hari ('HARIAN')
  bonusLembur: number;        // Tambahan lembur / uang makan / bonus
  potongan: number;           // Potongan / kasbon tambang
  totalUpah: number;          // round(qty * tarifHarian) + bonusLembur - potongan
  statusBayar: 'BELUM_DIBAYAR' | 'SUDAH_DIBAYAR';
  tanggalBayar?: string;      // DD/MM/YYYY
  dibayarDariKasPt?: boolean; // true jika memotong saldo Kas/Bank PT
  rekeningPembayaran?: string; // 'MANUAL_TAMBANG' atau kode rekening PT (KAS01, dst)
  namaRekeningPembayaran?: string;
  refKasbonTambangId?: string; // ID TransaksiKasbonUang pada Rekening Koran TAMBANG PULAU KEMUNING (MTR-274657)
  keterangan?: string;
  // Tracking angkut material Pulau Kemuning & sinkronisasi stok Master Produk
  tujuanAntar?: 'WIJAYA_KARYA' | 'TEMPAT_LAIN';
  namaTujuanLain?: string;
  jenisMaterial?: 'KORAL' | 'PASIR' | 'SPLIT' | 'BATU';
  kodeProdukMaterial?: string;
  namaProdukMaterial?: string;
  qtyMaterial?: number;
  satuanMaterial?: string;
  stokDitambahkan?: boolean;
  createdAt: string;          // ISO timestamp
  updatedAt: string;          // ISO timestamp
}

/**
 * Mutasi Rekening Koran khusus Karyawan Tambang (Kasbon/Piutang, Cicilan, Potong Gaji).
 * Terpisah 100% dari kasbon PT (db.kasbonUang / db.bayarBon) maupun Rekening Koran Mitra.
 */
export interface MutasiKaryawanTambang {
  id: string;                 // MKT-...
  idKaryawanTambang: string;
  namaKaryawanTambang: string;
  tanggal: string;            // DD/MM/YYYY
  jenis: 'KASBON' | 'BAYAR_KASBON' | 'POTONG_GAJI';
  nominal: number;
  terkaitKasPt?: boolean;     // true jika memotong/menambah saldo rekening Kas/Bank PT
  rekeningKode?: string;      // 'MANUAL_TAMBANG' atau kode rekening PT (KAS01, dll)
  namaRekening?: string;
  refGajiHarianId?: string;   // opsional: ID GajiHarianTambang jika otomatis dari potongan gaji
  keterangan?: string;
  createdAt: string;          // ISO timestamp
  updatedAt: string;          // ISO timestamp
}
