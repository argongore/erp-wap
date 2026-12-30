import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Plus,
  Trash2,
  Scale,
  Package,
  Wallet,
  Calendar,
  ArrowLeftRight,
  Truck,
  Flame,
  Landmark,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import { RekeningColorPicker, RekeningExtraOption } from './RekeningColorPicker.tsx';
import { SearchableMitraSelect } from './SearchableMitraSelect.tsx';
import {
  DAFTAR_24_ITEM_PENGELUARAN,
  ItemInventaris,
  JenisTransaksiBrilink,
  Karyawan,
  KelompokItemPengeluaran,
  MasterItemPengeluaran,
  Mitra,
  ModeNotaSilang,
  Produk,
  Rekening,
  StokBarang,
  StokHasilBumi,
  getRoleMitraLabel,
  isProdukTanpaStok,
  resolveKelompokItemPengeluaran,
} from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { calculateHbMovingAverage } from '../../utils/hasilBumiMovingAverage.ts';

export interface ModalEditTransaksiUniversalProps {
  isOpen: boolean;
  transactionId: string | null;
  jenisHint?: string;
  onClose: () => void;
  onSuccess: () => void;
}

type JenisTransaksiEdit =
  | 'PENJUALAN'
  | 'NOTA_SILANG'
  | 'PEMBELIAN_BARANG'
  | 'PEMBELIAN_HASIL_BUMI'
  | 'PENJUALAN_HASIL_BUMI'
  | 'KASBON_UANG'
  | 'BAYAR_BON'
  | 'PENCAIRAN_TITIPAN'
  | 'PENGELUARAN_DIVISI'
  | 'UANG_MASUK'
  | 'BRILINK'
  | 'TRANSFER_REKENING'
  | 'UPAH_HARIAN'
  | 'PENGGAJIAN';

interface EditableLineItem {
  kodeProduk: string;
  namaProduk: string;
  satuan: string;
  qty: string;
  hargaSatuan: string;
  hargaBeli?: string;
  markup?: string;
  hargaJual?: string;
}

function dmyToIsoDate(dmy: string): string {
  if (!dmy) return '';
  const clean = dmy.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const parts = clean.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return '';
}

function isoToDmyDate(iso: string): string {
  if (!iso) return '';
  const parts = iso.trim().split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return iso;
}

function sanitizeDecimalTypingEdit(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  let hasSep = false;
  let out = '';
  for (const ch of cleaned) {
    if (ch === ',' || ch === '.') {
      if (!hasSep) {
        out += ch;
        hasSep = true;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function parseDecimalEdit(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.round(raw * 10000) / 10000;
  }
  const normalized = String(raw || '').trim().replace(/,/g, '.');
  if (!normalized || normalized === '.') return 0;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 10000) / 10000;
}

const JENIS_LABEL_MAP: Record<JenisTransaksiEdit, string> = {
  NOTA_SILANG: 'Nota Silang (Mitra ⇄ Anak Perusahaan / Sesama Mitra)',
  PEMBELIAN_HASIL_BUMI: 'Pembelian Hasil Bumi (Timbangan / Dana Mitra)',
  PENJUALAN_HASIL_BUMI: 'Penjualan Hasil Bumi Keluar Gudang',
  PEMBELIAN_BARANG: 'Pembelian Barang Dagang (Kulakan Pemasok)',
  PENJUALAN: 'Penjualan Kasir Toko / Saprotan / Pemakaian Stok',
  KASBON_UANG: 'Kasbon Uang & Piutang Nota Lalu',
  BAYAR_BON: 'Pelunasan / Pembayaran Bon Mitra',
  PENCAIRAN_TITIPAN: 'Pencairan Saldo Titipan Hasil Bumi',
  PENGELUARAN_DIVISI: 'Pengeluaran (Hijau Inventaris & Oranye Biasa)',
  UANG_MASUK: 'Transaksi Uang Masuk (+)',
  BRILINK: 'Transaksi Agen BRILink (Admin & Mutasi Pokok)',
  TRANSFER_REKENING: 'Mutasi / Transfer Antar Rekening',
  UPAH_HARIAN: 'Catatan Upah Kerja Harian Karyawan',
  PENGGAJIAN: 'Slip Pencairan Gaji Karyawan',
};

export const ModalEditTransaksiUniversal: React.FC<ModalEditTransaksiUniversalProps> = ({
  isOpen,
  transactionId,
  jenisHint,
  onClose,
  onSuccess,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  const [jenis, setJenis] = useState<JenisTransaksiEdit | null>(null);
  const [resolvedId, setResolvedId] = useState<string>('');
  const [record, setRecord] = useState<any>(null);
  const [masters, setMasters] = useState<{
    rekeningList: Rekening[];
    produkList: Produk[];
    stokBarangList: StokBarang[];
    stokHasilBumiList: StokHasilBumi[];
    mitraList: Mitra[];
    karyawanList?: Karyawan[];
    masterItemPengeluaranList?: MasterItemPengeluaran[];
    inventarisList?: ItemInventaris[];
    divisiList: Array<{ id: string; nama: string; kodeRekening: string }>;
    pembelianHasilBumiList?: any[];
    penjualanHasilBumiList?: any[];
  }>({
    rekeningList: [],
    produkList: [],
    stokBarangList: [],
    stokHasilBumiList: [],
    mitraList: [],
    karyawanList: [],
    masterItemPengeluaranList: [],
    inventarisList: [],
    divisiList: [],
    pembelianHasilBumiList: [],
    penjualanHasilBumiList: [],
  });

  // Common Form Fields
  const [tanggalDmy, setTanggalDmy] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [modePihak, setModePihak] = useState<'MITRA' | 'MANUAL'>('MITRA');
  const [idMitra, setIdMitra] = useState('');
  const [namaMitraManual, setNamaMitraManual] = useState('');

  // Nota Silang Specific Fields
  const [modeNotaSilang, setModeNotaSilang] = useState<ModeNotaSilang>('ANAK_PERUSAHAAN');
  const [idMitraAnakPerusahaan, setIdMitraAnakPerusahaan] = useState('');
  const [noNotaToko, setNoNotaToko] = useState('');

  // Karyawan Specific Fields
  const [idKaryawan, setIdKaryawan] = useState('');
  const [namaKaryawanManual, setNamaKaryawanManual] = useState('');

  // Payment & Account Fields
  const [metode, setMetode] = useState('');
  const [rekeningSumber, setRekeningSumber] = useState('');
  const [rekeningTujuan, setRekeningTujuan] = useState('');
  const [nominalInput, setNominalInput] = useState('');

  // Hasil Bumi Tonase & Harga Fields
  const [komoditasKode, setKomoditasKode] = useState('');
  const [beratKotorInput, setBeratKotorInput] = useState('');
  const [rafaksiInput, setRafaksiInput] = useState('');
  const [useManualNetto, setUseManualNetto] = useState(false);
  const [beratBersihManualInput, setBeratBersihManualInput] = useState('');
  const [hargaPerKgInput, setHargaPerKgInput] = useState('');
  const [isBelumPutusHarga, setIsBelumPutusHarga] = useState(false);
  const [isTitipNonFisik, setIsTitipNonFisik] = useState(false);
  const [noSuratJalan, setNoSuratJalan] = useState('');
  const [noNotaLalu, setNoNotaLalu] = useState('');
  const [rincianBarangNotaLalu, setRincianBarangNotaLalu] = useState('');

  // Multi-item Barang Fields
  const [noFakturSupplier, setNoFakturSupplier] = useState('');
  const [lineItems, setLineItems] = useState<EditableLineItem[]>([]);

  // Pengeluaran / BRILink / Uang Masuk / Upah / Gaji Fields
  const [divisi, setDivisi] = useState('');
  const [kelompokPengeluaran, setKelompokPengeluaran] = useState<KelompokItemPengeluaran>('BIASA');
  const [kategoriBiaya, setKategoriBiaya] = useState('');
  const [arahMutasi, setArahMutasi] = useState<'TAMBAH' | 'KURANG'>('TAMBAH');
  const [qtyPengeluaranInput, setQtyPengeluaranInput] = useState('');
  const [satuanPengeluaranInput, setSatuanPengeluaranInput] = useState('');
  const [hargaSatuanPengeluaranInput, setHargaSatuanPengeluaranInput] = useState('');
  const [idInventaris, setIdInventaris] = useState('');
  const [penerima, setPenerima] = useState('');
  const [tonaseAkhirUmInput, setTonaseAkhirUmInput] = useState('');
  const [hargaPerKgUmInput, setHargaPerKgUmInput] = useState('');
  const [tonaseAkhirJhbInput, setTonaseAkhirJhbInput] = useState('');
  const [modeSisaGudang, setModeSisaGudang] = useState<'NORMAL' | 'SISA_FISIK_AKTUAL' | 'HABIS_MUAT'>('NORMAL');
  const [sisaFisikAktualStr, setSisaFisikAktualStr] = useState('');

  // BRILink Fields
  const [jenisBrilink, setJenisBrilink] = useState<JenisTransaksiBrilink>('TARIK_TUNAI');
  const [nominalPokokInput, setNominalPokokInput] = useState('0');
  const [rekeningAdmin, setRekeningAdmin] = useState('KAS01');
  const [rekeningBank, setRekeningBank] = useState('');

  // Payroll / Upah Fields
  const [itemKerja, setItemKerja] = useState('');
  const [kuantitiUpahInput, setKuantitiUpahInput] = useState('');
  const [hargaSatuanUpahInput, setHargaSatuanUpahInput] = useState('');
  const [uangMakanLemburInput, setUangMakanLemburInput] = useState('');
  const [catatanKerja, setCatatanKerja] = useState('');
  const [ketUpah, setKetUpah] = useState<'BON' | 'LUNAS'>('BON');
  const [gajiPokokInput, setGajiPokokInput] = useState('');
  const [tunjanganInput, setTunjanganInput] = useState('');
  const [bonusInput, setBonusInput] = useState('');
  const [potonganKasbonInput, setPotonganKasbonInput] = useState('');
  const [periodeBulan, setPeriodeBulan] = useState('');

  useEffect(() => {
    if (!isOpen || !transactionId) return;

    let cancelled = false;
    const fetchDetail = async () => {
      setLoading(true);
      setConfirmDeleteOpen(false);
      setLoadError('');
      setSaveError('');
      setSaveSuccess('');
      try {
        const res = await api.getTransactionDetail(transactionId, jenisHint);
        if (cancelled) return;

        const r = res.record;
        const j = res.jenis;
        setJenis(j);
        setResolvedId(res.id || transactionId);
        setRecord(r);
        setMasters(res.masters);

        setTanggalDmy(r.tanggal || r.tanggalKerja || '');
        setKeterangan(r.keterangan || '');

        const partyNameFromRec =
          r.namaMitra || r.namaPengirim || r.namaPelanggan || r.namaDistributorManual || '';
        const hasRegisteredMitra =
          r.idMitra &&
          r.idMitra !== 'UMUM' &&
          r.idMitra !== 'MANUAL-DIST' &&
          res.masters.mitraList.some((m) => m.id === r.idMitra);

        setModePihak(hasRegisteredMitra ? 'MITRA' : 'MANUAL');
        setIdMitra(hasRegisteredMitra ? r.idMitra : res.masters.mitraList[0]?.id || '');
        setNamaMitraManual(partyNameFromRec);

        const defaultTransferBank =
          res.masters.rekeningList.find(
            (rk) =>
              !rk.isVirtual &&
              rk.kategori !== 'OPERASIONAL_DIVISI' &&
              rk.kode !== 'KAS01' &&
              rk.kode !== 'BON01' &&
              rk.kode !== 'TIT01' &&
              rk.kode !== 'SINKRON' &&
              rk.status === 'AKTIF'
          )?.kode || 'BNI01';

        if (j === 'NOTA_SILANG') {
          const resolvedNsMode: ModeNotaSilang =
            r.modeNotaSilang === 'BAYAR_LUNAS_KAS_PT'
              ? 'BAYAR_LUNAS_KAS_PT'
              : r.modeNotaSilang === 'PROYEK_BERSAMA'
              ? 'PROYEK_BERSAMA'
              : r.modeNotaSilang === 'SESAMA_MITRA'
              ? 'SESAMA_MITRA'
              : 'ANAK_PERUSAHAAN';
          const isUmumBuyer = resolvedNsMode === 'BAYAR_LUNAS_KAS_PT' && r.idMitra === 'UMUM';
          setModePihak(isUmumBuyer ? 'MANUAL' : 'MITRA');
          setIdMitra(
            isUmumBuyer
              ? res.masters.mitraList[0]?.id || ''
              : r.idMitra || res.masters.mitraList[0]?.id || ''
          );
          setNamaMitraManual(r.namaMitra || 'Customer Umum');
          setModeNotaSilang(resolvedNsMode);
          setIdMitraAnakPerusahaan(r.idMitraAnakPerusahaan || 'MTR-DPPARABOT');
          setNoNotaToko(r.noNotaToko || '');
          setMetode(
            resolvedNsMode === 'PROYEK_BERSAMA'
              ? r.metode === 'SINKRON'
                ? 'SINKRON'
                : 'KASBON'
              : r.metode === 'TRANSFER'
              ? 'TRANSFER'
              : 'TUNAI'
          );
          setRekeningTujuan(
            r.rekeningTujuan && r.rekeningTujuan !== 'BON01' && r.rekeningTujuan !== 'TIT01'
              ? r.rekeningTujuan
              : 'KAS01'
          );
          setNominalInput(String(Number(r.totalNominal) || 0));
          setLineItems(
            (r.items || []).map((it: any) => {
              const hBeli = it.hargaBeli !== undefined ? Number(it.hargaBeli) : Number(it.harga) || 0;
              const hJual = it.hargaJual !== undefined ? Number(it.hargaJual) : Number(it.harga) || 0;
              const mk = it.markup !== undefined ? Number(it.markup) : Math.max(0, hJual - hBeli);
              return {
                kodeProduk: 'NOTA-SILANG',
                namaProduk: it.namaBarang || it.namaProduk || '',
                satuan: it.satuan || 'PCS',
                qty: String(Number(it.qty) || 1),
                hargaSatuan: String(hJual),
                hargaBeli: String(hBeli),
                markup: String(mk),
                hargaJual: String(hJual),
              };
            })
          );
        } else if (j === 'PEMBELIAN_HASIL_BUMI') {
          setDivisi(r.divisi || 'Gudang Wijaya Agro');
          setKomoditasKode(r.komoditasKode || res.masters.stokHasilBumiList[0]?.kode || '');
          const kotor = Number(r.beratKotor) || 0;
          const raf = Number(r.potonganRafaksi) || 0;
          const bersih = Number(r.beratBersih) || 0;
          const computedNet = Math.round(kotor * (1 - raf / 100) * 100) / 100;
          setBeratKotorInput(String(kotor));
          setRafaksiInput(String(raf));
          const isCustomNet = kotor > 0 && Math.abs(computedNet - bersih) > 0.05;
          setUseManualNetto(isCustomNet);
          setBeratBersihManualInput(String(bersih));
          setHargaPerKgInput(String(Number(r.hargaPerKg) || 0));
          setIsBelumPutusHarga(Boolean(r.isBelumPutusHarga || r.status === 'BELUM_PUTUS_HARGA'));
          setIsTitipNonFisik(Boolean(r.isTitipNonFisik));
          setMetode(r.metodePembayaran || 'TUNAI');
          setRekeningSumber(
            r.rekeningSumber && r.rekeningSumber !== 'TIT01' && r.rekeningSumber !== 'KAS01'
              ? r.rekeningSumber
              : defaultTransferBank
          );
          setNominalInput(String(Number(r.totalNominal) || 0));
          setNoNotaLalu(r.noNotaLalu || '');
        } else if (j === 'PENJUALAN_HASIL_BUMI') {
          setDivisi(r.divisi || 'PT Wijaya Agro Perkasa');
          setKomoditasKode(r.komoditasKode || res.masters.stokHasilBumiList[0]?.kode || '');
          const kotor = Number(r.beratKotor) || 0;
          const raf = Number(r.potonganRafaksi) || 0;
          const bersih = Number(r.beratBersih) || 0;
          const computedNet = Math.round(kotor * (1 - raf / 100) * 100) / 100;
          setBeratKotorInput(String(kotor));
          setRafaksiInput(String(raf));
          const isCustomNet = kotor > 0 && Math.abs(computedNet - bersih) > 0.05;
          setUseManualNetto(isCustomNet);
          setBeratBersihManualInput(String(bersih));
          setTonaseAkhirJhbInput(
            r.tonaseAkhir && Number(r.tonaseAkhir) > 0 ? String(r.tonaseAkhir) : ''
          );
          setHargaPerKgInput(String(Number(r.hargaJualPerKg) || 0));
          setNoSuratJalan(r.noSuratJalan || '');
          setMetode(r.metodePembayaran || 'TUNAI');
          setRekeningTujuan(
            r.rekeningTujuan &&
              r.rekeningTujuan !== 'BON01' &&
              r.rekeningTujuan !== 'KAS01' &&
              r.rekeningTujuan !== 'MENUNGGU_TRANSFER' &&
              r.rekeningTujuan !== 'MENUNGGU_UANG_MASUK'
              ? r.rekeningTujuan
              : defaultTransferBank
          );
          setNominalInput(String(Number(r.totalNominal) || 0));

          const rawSisaFisik = r.sisaFisikAktualKg;
          const hasSisaFisikNum =
            rawSisaFisik !== undefined &&
            rawSisaFisik !== null &&
            rawSisaFisik !== '' &&
            Number.isFinite(Number(rawSisaFisik)) &&
            Number(rawSisaFisik) >= 0;
          if (hasSisaFisikNum && Number(rawSisaFisik) > 0) {
            setModeSisaGudang('SISA_FISIK_AKTUAL');
            setSisaFisikAktualStr(String(rawSisaFisik));
          } else if (Boolean(r.isHabisMuatSusut) || (hasSisaFisikNum && Number(rawSisaFisik) === 0)) {
            setModeSisaGudang('HABIS_MUAT');
            setSisaFisikAktualStr(hasSisaFisikNum ? '0' : '');
          } else {
            setModeSisaGudang('NORMAL');
            setSisaFisikAktualStr('');
          }
        } else if (j === 'PEMBELIAN_BARANG') {
          setDivisi(r.divisi || 'CV Wijaya Agro');
          setNoFakturSupplier(r.noFakturSupplier || '');
          setMetode(r.metodePembayaran || 'TUNAI');
          setRekeningSumber(
            r.rekeningSumber && r.rekeningSumber !== 'TIT01' && r.rekeningSumber !== 'KAS01'
              ? r.rekeningSumber
              : defaultTransferBank
          );
          setNominalInput(String(Number(r.totalNominal) || 0));
          setLineItems(
            (r.items || []).map((it: any) => ({
              kodeProduk: it.kodeProduk || '',
              namaProduk: it.namaProduk || '',
              satuan: it.satuan || 'PCS',
              qty: String(Number(it.qty) || 1),
              hargaSatuan: String(Number(it.hargaBeliSatuan) || 0),
            }))
          );
        } else if (j === 'PENJUALAN') {
          setDivisi(
            r.divisi ||
              (r.metode === 'INTERNAL_PT' ? 'PT Wijaya Agro Perkasa' : 'CV Wijaya Agro')
          );
          setMetode(r.metode || 'TUNAI');
          setKategoriBiaya(r.kategoriPengeluaran || 'SOLAR');
          setIdInventaris(r.idInventaris || '');
          setRekeningTujuan(
            r.rekeningTujuan &&
              r.rekeningTujuan !== 'BON01' &&
              r.rekeningTujuan !== 'KAS01' &&
              r.rekeningTujuan !== 'SINKRON' &&
              r.rekeningTujuan !== 'PENGELUARAN' &&
              r.rekeningTujuan !== 'INTERNAL_PT'
              ? r.rekeningTujuan
              : defaultTransferBank
          );
          setNominalInput(String(Number(r.totalNominal) || 0));
          setLineItems(
            (r.items || []).map((it: any) => ({
              kodeProduk: it.kodeProduk || '',
              namaProduk: it.namaProduk || '',
              satuan: it.satuan || 'PCS',
              qty: String(Number(it.qty) || 1),
              hargaSatuan: String(Number(it.harga) || 0),
            }))
          );
        } else if (j === 'KASBON_UANG') {
          setNominalInput(String(Number(r.nominal) || 0));
          setMetode(r.metode || 'TUNAI');
          setRekeningSumber(
            r.rekeningSumber && r.rekeningSumber !== 'BON01' && r.rekeningSumber !== 'KAS01'
              ? r.rekeningSumber
              : defaultTransferBank
          );
          setNoNotaLalu(r.noNotaLalu || '');
          setRincianBarangNotaLalu(r.rincianBarangNotaLalu || '');
        } else if (j === 'BAYAR_BON') {
          setModePihak('MITRA');
          setIdMitra(r.idMitra || res.masters.mitraList[0]?.id || '');
          setNamaMitraManual(r.namaMitra || '');
          setNominalInput(String(Number(r.nominalBayar) || 0));
          setMetode(r.metode || 'TUNAI');
          setRekeningTujuan(
            r.rekeningTujuan &&
              r.rekeningTujuan !== 'BON01' &&
              r.rekeningTujuan !== 'KAS01' &&
              r.rekeningTujuan !== 'SINKRON'
              ? r.rekeningTujuan
              : defaultTransferBank
          );
        } else if (j === 'PENCAIRAN_TITIPAN') {
          setModePihak('MITRA');
          setIdMitra(r.idMitra || res.masters.mitraList[0]?.id || '');
          setNamaMitraManual(r.namaMitra || '');
          setNominalInput(String(Number(r.nominalPencairan) || 0));
          setMetode(r.metodePembayaran || 'TUNAI');
          setRekeningSumber(
            r.rekeningSumber &&
              r.rekeningSumber !== 'TIT01' &&
              r.rekeningSumber !== 'KAS01' &&
              r.rekeningSumber !== 'SINKRON'
              ? r.rekeningSumber
              : defaultTransferBank
          );
        } else if (j === 'PENGELUARAN_DIVISI') {
          const rawNom = Number(r.nominal) || 0;
          setArahMutasi(r.arahMutasi === 'KURANG' || rawNom < 0 ? 'KURANG' : 'TAMBAH');
          setNominalInput(String(Math.abs(rawNom)));
          setRekeningSumber(r.rekeningSumber || 'KAS01');
          setDivisi(r.divisi || 'Gudang Wijaya Agro');
          const kat = r.kategori || 'SOLAR';
          setKategoriBiaya(kat);
          setKelompokPengeluaran(resolveKelompokItemPengeluaran(kat, r.kelompokPengeluaran));
          setQtyPengeluaranInput(r.qty !== undefined ? String(r.qty) : '');
          setSatuanPengeluaranInput(r.satuan || '');
          setHargaSatuanPengeluaranInput(r.hargaSatuan !== undefined ? String(r.hargaSatuan) : '');
          setIdInventaris(r.idInventaris || '');
          setPenerima(r.penerima || '');
        } else if (j === 'UANG_MASUK') {
          setNominalInput(String(Number(r.nominal) || 0));
          setMetode(r.metode || 'TUNAI');
          setRekeningTujuan(
            r.rekeningTujuan && r.rekeningTujuan !== 'KAS01' && r.rekeningTujuan !== 'SINKRON'
              ? r.rekeningTujuan
              : defaultTransferBank
          );
          setDivisi(r.divisi || 'PT Wijaya Agro Perkasa');
          setKategoriBiaya(r.kategori || 'Penerimaan Operasional');
          setTonaseAkhirUmInput(r.tonaseAkhirKg ? String(r.tonaseAkhirKg) : '');
          const hrgInit = Number(r.hargaDealPerKg) || Number(r.hargaRealisasiPerKg) || 0;
          setHargaPerKgUmInput(hrgInit > 0 ? String(hrgInit) : '');
        } else if (j === 'BRILINK') {
          setJenisBrilink(r.jenisBrilink === 'TUKAR_CASH' ? 'TUKAR_CASH' : 'TARIK_TUNAI');
          setNominalInput(String(Number(r.nominalAdmin) || 0));
          setNominalPokokInput(String(Number(r.nominalPokok) || 0));
          setRekeningAdmin(r.rekeningAdmin || 'KAS01');
          setRekeningBank(r.rekeningBank || defaultTransferBank);
          setDivisi(r.divisi || 'BRILink');
        } else if (j === 'TRANSFER_REKENING') {
          setNominalInput(String(Number(r.nominal) || 0));
          setRekeningSumber(r.rekeningSumber || 'KAS01');
          setRekeningTujuan(r.rekeningTujuan || defaultTransferBank);
        } else if (j === 'UPAH_HARIAN') {
          const qty = r.kuantiti !== undefined ? Number(r.kuantiti) : 1;
          const harga =
            r.harga !== undefined
              ? Number(r.harga)
              : Number(r.upahHarian || r.totalUpahHarian || 0);
          const isBonInit = r.ket === 'BON' || r.status === 'TERCATAT';
          setIdKaryawan(r.idKaryawan || '');
          setNamaKaryawanManual(r.namaKaryawan || '');
          setDivisi(r.divisi || 'Gudang Wijaya Agro');
          setItemKerja(r.item || r.keterangan || '');
          setKuantitiUpahInput(String(qty));
          setHargaSatuanUpahInput(String(harga));
          setUangMakanLemburInput(String(Number(r.uangMakanLembur) || 0));
          setCatatanKerja(r.catatan || '');
          setKetUpah(isBonInit ? 'BON' : 'LUNAS');
        } else if (j === 'PENGGAJIAN') {
          setIdKaryawan(r.idKaryawan || '');
          setNamaKaryawanManual(r.namaKaryawan || '');
          setDivisi(r.divisi || 'Gudang Wijaya Agro');
          setPeriodeBulan(r.periodeBulan || '');
          setGajiPokokInput(String(Number(r.gajiPokok) || 0));
          setTunjanganInput(String(Number(r.tunjangan) || 0));
          setBonusInput(String(Number(r.bonus) || 0));
          setPotonganKasbonInput(String(Number(r.potonganKasbon) || 0));
          setRekeningSumber(r.rekeningSumber || 'KAS01');
          setMetode(r.metodePembayaran || (r.rekeningSumber === 'KAS01' ? 'TUNAI' : 'TRANSFER'));
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err.message || 'Gagal memuat detail transaksi');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [isOpen, transactionId, jenisHint]);

  // ALL HOOKS MUST BE DECLARED UNCONDITIONALLY ABOVE ANY EARLY RETURN!
  const activeRealAccounts = useMemo(
    () =>
      masters.rekeningList.filter(
        (r) => !r.isVirtual && r.kode !== 'BON01' && r.kode !== 'TIT01' && r.status === 'AKTIF'
      ),
    [masters.rekeningList]
  );

  const activeBankAccounts = useMemo(
    () =>
      activeRealAccounts.filter(
        (r) => r.kode !== 'KAS01' && r.kategori !== 'OPERASIONAL_DIVISI' && r.kode !== 'SINKRON'
      ),
    [activeRealAccounts]
  );

  const activeMitras = useMemo(
    () => masters.mitraList.filter((m) => m.status === 'AKTIF'),
    [masters.mitraList]
  );

  const editableMitras = useMemo(() => {
    const map = new Map<string, Mitra>();
    activeMitras.forEach((m) => map.set(m.id, m));
    const currentIds = [idMitra, idMitraAnakPerusahaan, record?.idMitra, record?.idMitraAnakPerusahaan];
    currentIds.forEach((cid) => {
      if (cid && !map.has(cid)) {
        const found = masters.mitraList.find((m) => m.id === cid);
        if (found) map.set(found.id, found);
      }
    });
    return Array.from(map.values());
  }, [activeMitras, masters.mitraList, idMitra, idMitraAnakPerusahaan, record]);

  const anakPerusahaanOptions = useMemo(() => {
    const anak = editableMitras.filter(
      (m) =>
        m.id === 'MTR-DPPARABOT' ||
        Boolean(m.isAnakPerusahaan) ||
        m.role === 'ANAK_PERUSAHAAN' ||
        m.nama.toLowerCase().includes('parabot')
    );
    return anak.length > 0 ? anak : editableMitras;
  }, [editableMitras]);

  const activeKaryawans = useMemo(
    () => (masters.karyawanList || []).filter((k) => k.status === 'AKTIF'),
    [masters.karyawanList]
  );

  const allPengeluaranItems = useMemo(() => {
    const fromMaster = masters.masterItemPengeluaranList || [];
    if (fromMaster.length > 0) return fromMaster;
    return DAFTAR_24_ITEM_PENGELUARAN.map((d) => ({
      id: d.kode,
      kode: d.kode,
      nama: d.nama,
      kelompok: d.kelompok,
      nomorUrut: d.nomorUrut,
      satuanDefault: d.satuanDefault,
      deskripsi: d.deskripsi,
      createdAt: '',
    }));
  }, [masters.masterItemPengeluaranList]);

  const allDivisiOptions = useMemo(() => {
    const names = new Set<string>([
      'Gudang Wijaya Agro',
      'Wijaya Transport',
      'Wijaya Karya',
      'PT Wijaya Agro Perkasa',
      'CV Wijaya Agro',
      'Okussa',
      'BRILink',
    ]);
    masters.divisiList.forEach((d) => {
      if (d.nama) names.add(d.nama);
    });
    if (divisi) names.add(divisi);
    return Array.from(names);
  }, [masters.divisiList, divisi]);

  const isNonPhysicalHasilBumi = useMemo(() => {
    if (jenis !== 'PEMBELIAN_HASIL_BUMI' || !record) return false;
    return (
      record.komoditasKode === 'PINJAMAN_DANA' ||
      record.komoditasKode === 'TITIP_DANA' ||
      Boolean(record.komoditasNama?.toLowerCase().includes('pinjaman uang')) ||
      (Number(record.beratBersih) === 0 && Number(record.beratKotor) === 0)
    );
  }, [jenis, record]);

  const isRekapNotaBarang = useMemo(() => {
    if (jenis !== 'PEMBELIAN_BARANG' || !record) return false;
    return lineItems.length === 1 && lineItems[0]?.kodeProduk === 'REKAP-NOTA';
  }, [jenis, record, lineItems]);

  const computedBeratBersih = useMemo(() => {
    if (useManualNetto) {
      return Math.max(0, Math.round((Number(beratBersihManualInput) || 0) * 100) / 100);
    }
    const kotor = Math.max(0, Number(beratKotorInput) || 0);
    const raf = Math.min(99.9, Math.max(0, Number(rafaksiInput) || 0));
    return Math.round(kotor * (1 - raf / 100) * 100) / 100;
  }, [useManualNetto, beratBersihManualInput, beratKotorInput, rafaksiInput]);

  const selectedKomoditasObj = useMemo(
    () => masters.stokHasilBumiList.find((k) => k.kode === komoditasKode),
    [masters.stokHasilBumiList, komoditasKode]
  );

  const jhbStockPreview = useMemo(() => {
    if (jenis !== 'PENJUALAN_HASIL_BUMI' || !selectedKomoditasObj) return null;
    const targetId = resolvedId || record?.noPenjualan;
    const parsedSisaFisikAktual =
      modeSisaGudang === 'SISA_FISIK_AKTUAL' && sisaFisikAktualStr.trim() !== ''
        ? Math.max(0, Math.round((Number(sisaFisikAktualStr) || 0) * 100) / 100)
        : null;

    const rawPurchases = masters.pembelianHasilBumiList || [];
    const rawSales = masters.penjualanHasilBumiList || [];

    let readySebelumMuatKg = Number(record?.stokGudangSebelum ?? selectedKomoditasObj.stok ?? 0);
    if (rawSales.length > 0 || rawPurchases.length > 0) {
      const probeSales = rawSales.map((j: any) =>
        j.noPenjualan === targetId
          ? {
              ...j,
              komoditasKode: selectedKomoditasObj.kode,
              komoditasNama: selectedKomoditasObj.nama,
              tanggal: tanggalDmy.trim() || j.tanggal,
              beratBersih: computedBeratBersih > 0 ? computedBeratBersih : 0.01,
              stokGudangSetelah: -1,
              isHabisMuatSusut: false,
              sisaFisikAktualKg: undefined,
              biarkanStokMinus: true,
            }
          : j
      );
      const probeRes = calculateHbMovingAverage(selectedKomoditasObj, rawPurchases, probeSales);
      const probeStep = probeRes.steps.find(
        (s) => s.type === 'SELL' && s.refId === targetId
      );
      if (probeStep && probeStep.poolKgBefore !== undefined) {
        readySebelumMuatKg = Math.round(Number(probeStep.poolKgBefore) * 100) / 100;
      }
    }

    const expectedSisaBukuKg = Math.round((readySebelumMuatKg - computedBeratBersih) * 100) / 100;
    const melebihiStok = computedBeratBersih > readySebelumMuatKg;

    let sisaSetelahMuatKg = expectedSisaBukuKg;
    let lebihMuatPreviewKg = 0;
    let susutKurangPreviewKg = 0;

    if (computedBeratBersih > 0) {
      if (modeSisaGudang === 'SISA_FISIK_AKTUAL' && parsedSisaFisikAktual !== null) {
        sisaSetelahMuatKg = parsedSisaFisikAktual;
        const varianceVsBuku = Math.round((parsedSisaFisikAktual - expectedSisaBukuKg) * 100) / 100;
        if (varianceVsBuku > 0) {
          lebihMuatPreviewKg = varianceVsBuku;
        } else if (varianceVsBuku < 0) {
          susutKurangPreviewKg = Math.abs(varianceVsBuku);
        }
      } else if (modeSisaGudang === 'HABIS_MUAT') {
        sisaSetelahMuatKg = 0;
        if (computedBeratBersih > readySebelumMuatKg) {
          lebihMuatPreviewKg = Math.round((computedBeratBersih - readySebelumMuatKg) * 100) / 100;
        } else if (readySebelumMuatKg > computedBeratBersih) {
          susutKurangPreviewKg = Math.round((readySebelumMuatKg - computedBeratBersih) * 100) / 100;
        }
      } else {
        sisaSetelahMuatKg = expectedSisaBukuKg;
        if (computedBeratBersih > readySebelumMuatKg) {
          lebihMuatPreviewKg = Math.round((computedBeratBersih - readySebelumMuatKg) * 100) / 100;
        }
      }
    }

    let estimasiStokReadyTerkiniKg = Math.max(0, sisaSetelahMuatKg);
    if (rawSales.length > 0 || rawPurchases.length > 0) {
      const simulatedSales = rawSales.map((j: any) =>
        j.noPenjualan === targetId
          ? {
              ...j,
              komoditasKode: selectedKomoditasObj.kode,
              komoditasNama: selectedKomoditasObj.nama,
              tanggal: tanggalDmy.trim() || j.tanggal,
              beratBersih: computedBeratBersih > 0 ? computedBeratBersih : j.beratBersih,
              stokGudangSetelah: sisaSetelahMuatKg,
              isHabisMuatSusut:
                modeSisaGudang === 'HABIS_MUAT' ||
                (modeSisaGudang === 'SISA_FISIK_AKTUAL' && parsedSisaFisikAktual === 0),
              sisaFisikAktualKg:
                modeSisaGudang === 'SISA_FISIK_AKTUAL' && parsedSisaFisikAktual !== null
                  ? parsedSisaFisikAktual
                  : undefined,
              biarkanStokMinus: modeSisaGudang === 'NORMAL' && melebihiStok,
            }
          : j
      );
      const afterRes = calculateHbMovingAverage(selectedKomoditasObj, rawPurchases, simulatedSales);
      estimasiStokReadyTerkiniKg = afterRes.stokReadyKg;
    }

    const selisihSetelahMuatKg =
      Math.round((estimasiStokReadyTerkiniKg - sisaSetelahMuatKg) * 100) / 100;

    return {
      readySebelumMuatKg,
      expectedSisaBukuKg,
      melebihiStok,
      parsedSisaFisikAktual,
      sisaSetelahMuatKg,
      lebihMuatPreviewKg,
      susutKurangPreviewKg,
      estimasiStokReadyTerkiniKg,
      selisihSetelahMuatKg,
    };
  }, [
    jenis,
    selectedKomoditasObj,
    resolvedId,
    record,
    masters.pembelianHasilBumiList,
    masters.penjualanHasilBumiList,
    tanggalDmy,
    computedBeratBersih,
    modeSisaGudang,
    sisaFisikAktualStr,
  ]);

  const liveNominalBaru = useMemo(() => {
    if (!jenis) return 0;
    if ((jenis === 'PEMBELIAN_HASIL_BUMI' && !isNonPhysicalHasilBumi) || jenis === 'PENJUALAN_HASIL_BUMI') {
      if (jenis === 'PEMBELIAN_HASIL_BUMI' && isBelumPutusHarga && (Number(hargaPerKgInput) || 0) === 0) {
        return 0;
      }
      if (jenis === 'PENJUALAN_HASIL_BUMI') {
        if (metode === 'BELUM_PUTUS_HARGA') return 0;
        const tAkhirJhb = Math.max(0, Math.round((Number(tonaseAkhirJhbInput) || 0) * 100) / 100);
        const basisKgJhb = tAkhirJhb > 0 ? tAkhirJhb : computedBeratBersih;
        return Math.round(basisKgJhb * (Number(hargaPerKgInput) || 0));
      }
      return Math.round(computedBeratBersih * (Number(hargaPerKgInput) || 0));
    }
    if (
      jenis === 'NOTA_SILANG' ||
      ((jenis === 'PENJUALAN' || jenis === 'PEMBELIAN_BARANG') && !isRekapNotaBarang)
    ) {
      return lineItems.reduce((sum, it) => {
        const q = parseDecimalEdit(it.qty);
        const h = Math.max(0, Number(it.hargaSatuan) || 0);
        return sum + Math.round(q * h);
      }, 0);
    }
    if (jenis === 'UPAH_HARIAN') {
      const q = Math.max(0, parseDecimalEdit(kuantitiUpahInput));
      const h = Math.max(0, Number(hargaSatuanUpahInput) || 0);
      const m = Math.max(0, Number(uangMakanLemburInput) || 0);
      return Math.round(q * h) + Math.round(m);
    }
    if (jenis === 'PENGGAJIAN') {
      const pokok = Math.max(0, Number(gajiPokokInput) || 0);
      const tunj = Math.max(0, Number(tunjanganInput) || 0);
      const bon = Math.max(0, Number(bonusInput) || 0);
      const pot = Math.max(0, Number(potonganKasbonInput) || 0);
      return Math.max(0, pokok + tunj + bon - pot);
    }
    return Math.max(0, Math.round(Number(nominalInput) || 0));
  }, [
    jenis,
    isNonPhysicalHasilBumi,
    isBelumPutusHarga,
    computedBeratBersih,
    tonaseAkhirJhbInput,
    hargaPerKgInput,
    isRekapNotaBarang,
    lineItems,
    kuantitiUpahInput,
    hargaSatuanUpahInput,
    uangMakanLemburInput,
    gajiPokokInput,
    tunjanganInput,
    bonusInput,
    potonganKasbonInput,
    nominalInput,
    metode,
  ]);

  const oldNominal = useMemo(() => {
    if (!record || !jenis) return 0;
    if (jenis === 'BAYAR_BON') return Number(record.nominalBayar) || 0;
    if (jenis === 'PENCAIRAN_TITIPAN') return Number(record.nominalPencairan) || 0;
    if (jenis === 'BRILINK') return Number(record.nominalAdmin) || 0;
    if (jenis === 'PENGELUARAN_DIVISI') return Math.abs(Number(record.nominal) || 0);
    if (jenis === 'UPAH_HARIAN') {
      return Number(record.totalUpahHarian || record.jumlah || record.upahHarian) || 0;
    }
    if (jenis === 'PENGGAJIAN') return Number(record.gajiBersihDibayar) || 0;
    return Number(record.totalNominal ?? record.nominal ?? 0);
  }, [record, jenis]);

  // Early return strictly AFTER all hooks!
  if (!isOpen || !transactionId) return null;

  const handleProductRowChange = (index: number, newKode: string) => {
    if (newKode === 'CUSTOM-ITEM') {
      setLineItems((prev) =>
        prev.map((row, idx) =>
          idx === index
            ? {
                ...row,
                kodeProduk: 'CUSTOM-ITEM',
                namaProduk: row.namaProduk || '',
                satuan: row.satuan || 'PCS',
              }
            : row
        )
      );
      return;
    }
    const prod = masters.produkList.find((p) => p.kode === newKode);
    setLineItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (!prod) return { ...row, kodeProduk: newKode };
        const defaultHarga =
          jenis === 'PEMBELIAN_BARANG'
            ? prod.hargaBeli || 0
            : prod.hargaJual > 0
            ? prod.hargaJual
            : prod.hargaBeli || 0;
        return {
          kodeProduk: prod.kode,
          namaProduk: prod.nama,
          satuan: prod.satuan,
          qty: row.qty || '1',
          hargaSatuan: String(defaultHarga),
        };
      })
    );
  };

  const handleAddLineItem = () => {
    if (jenis === 'NOTA_SILANG') {
      setLineItems((prev) => [
        ...prev,
        {
          kodeProduk: 'NOTA-SILANG',
          namaProduk: '',
          satuan: 'PCS',
          qty: '1',
          hargaSatuan: '0',
        },
      ]);
      return;
    }
    const firstProd = masters.produkList.find((p) => p.status === 'AKTIF') || masters.produkList[0];
    if (!firstProd) {
      setLineItems((prev) => [
        ...prev,
        {
          kodeProduk: 'CUSTOM-ITEM',
          namaProduk: '',
          satuan: 'PCS',
          qty: '1',
          hargaSatuan: '0',
        },
      ]);
      return;
    }
    const defaultHarga =
      jenis === 'PEMBELIAN_BARANG'
        ? firstProd.hargaBeli || 0
        : firstProd.hargaJual > 0
        ? firstProd.hargaJual
        : firstProd.hargaBeli || 0;
    setLineItems((prev) => [
      ...prev,
      {
        kodeProduk: firstProd.kode,
        namaProduk: firstProd.nama,
        satuan: firstProd.satuan,
        qty: '1',
        hargaSatuan: String(defaultHarga),
      },
    ]);
  };

  const handleRemoveLineItem = (index: number) => {
    if (lineItems.length <= 1) return;
    setLineItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handlePengeluaranQtyOrHargaChange = (nextQtyStr: string, nextHargaStr: string) => {
    setQtyPengeluaranInput(nextQtyStr);
    setHargaSatuanPengeluaranInput(nextHargaStr);
    const q = Number(nextQtyStr) || 0;
    const h = Number(nextHargaStr) || 0;
    if (q > 0 && h > 0) {
      setNominalInput(String(Math.round(q * h)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jenis || !record) return;

    setSaveError('');
    setSaveSuccess('');
    setSaving(true);

    try {
      const payload: Parameters<typeof api.editTransactionDetail>[0] = {
        idTransaksi: resolvedId || transactionId,
        jenis,
        tanggal: tanggalDmy.trim() || undefined,
        keterangan,
      };

      // Party updates for mitra-aware transaction types
      if (
        jenis === 'PEMBELIAN_HASIL_BUMI' ||
        jenis === 'PENJUALAN_HASIL_BUMI' ||
        jenis === 'PEMBELIAN_BARANG' ||
        jenis === 'PENJUALAN' ||
        jenis === 'KASBON_UANG' ||
        jenis === 'UANG_MASUK' ||
        jenis === 'BRILINK'
      ) {
        if (modePihak === 'MITRA' && idMitra) {
          payload.idMitra = idMitra;
          if (namaMitraManual.trim()) {
            payload.namaMitraManual = namaMitraManual.trim();
          }
        } else {
          payload.idMitra = jenis === 'PEMBELIAN_BARANG' ? 'MANUAL' : 'UMUM';
          payload.namaMitraManual =
            namaMitraManual.trim() ||
            record.namaMitra ||
            record.namaPengirim ||
            record.namaPelanggan ||
            'Umum';
        }
      } else if (jenis === 'BAYAR_BON' || jenis === 'PENCAIRAN_TITIPAN') {
        if (idMitra) {
          payload.idMitra = idMitra;
        }
        if (namaMitraManual.trim()) {
          payload.namaMitraManual = namaMitraManual.trim();
        }
      }

      if (jenis === 'NOTA_SILANG') {
        const isLunasKasPt = modeNotaSilang === 'BAYAR_LUNAS_KAS_PT';
        const isUmumBuyer = isLunasKasPt && modePihak === 'MANUAL';
        payload.idMitra = isUmumBuyer ? 'UMUM' : idMitra;
        if (isUmumBuyer) {
          payload.namaMitraManual = namaMitraManual.trim() || 'Customer Umum';
        }
        payload.modeNotaSilang = modeNotaSilang;
        payload.idMitraAnakPerusahaan = idMitraAnakPerusahaan;
        payload.noNotaToko = noNotaToko.trim();
        if (isLunasKasPt) {
          payload.metode = metode === 'TRANSFER' ? 'TRANSFER' : 'TUNAI';
          payload.rekeningTujuan = rekeningTujuan || 'KAS01';
        } else if (modeNotaSilang === 'PROYEK_BERSAMA') {
          payload.metode = metode === 'SINKRON' ? 'SINKRON' : 'KASBON';
          payload.rekeningTujuan = metode === 'SINKRON' ? 'SINKRON' : 'BON01';
        }
        payload.items = lineItems.map((it) => {
          const qty = Number(it.qty) || 0;
          const hargaBeli = it.hargaBeli !== undefined ? Math.round(Number(it.hargaBeli)) : Math.round(Number(it.hargaSatuan) || 0);
          const markup = it.markup !== undefined ? Math.round(Number(it.markup)) : 0;
          const hargaJual = it.hargaJual !== undefined ? Math.round(Number(it.hargaJual)) : (hargaBeli + markup);
          return {
            kodeProduk: 'NOTA-SILANG',
            namaProduk: it.namaProduk.trim(),
            satuan: (it.satuan || 'PCS').trim().toUpperCase(),
            qty,
            hargaBeli,
            markup,
            hargaJual,
            harga: hargaJual,
          };
        });
      } else if (jenis === 'PEMBELIAN_HASIL_BUMI') {
        payload.divisi = divisi;
        if (isNonPhysicalHasilBumi) {
          payload.nominal = Math.round(Number(nominalInput) || 0);
          payload.rekeningSumber = rekeningSumber || record.rekeningSumber;
          payload.noNotaLalu = noNotaLalu;
        } else {
          payload.komoditasKode = komoditasKode;
          payload.beratKotor = Number(beratKotorInput) || 0;
          payload.potonganRafaksi = Number(rafaksiInput) || 0;
          if (useManualNetto) {
            payload.beratBersihManual = Number(beratBersihManualInput) || 0;
          }
          payload.isBelumPutusHarga = isBelumPutusHarga;
          payload.isTitipNonFisik = isBelumPutusHarga ? isTitipNonFisik : false;
          payload.hargaPerKg = Number(hargaPerKgInput) || 0;
          payload.metode = isBelumPutusHarga ? 'TITIP' : metode;
          if (metode === 'TRANSFER' && !isBelumPutusHarga) {
            payload.rekeningSumber = rekeningSumber;
          }
          payload.noNotaLalu = noNotaLalu;
        }
      } else if (jenis === 'PENJUALAN_HASIL_BUMI') {
        if (modeSisaGudang === 'SISA_FISIK_AKTUAL') {
          const rawStr = sisaFisikAktualStr.trim();
          const parsedVal = Number(rawStr);
          if (rawStr === '' || Number.isNaN(parsedVal) || parsedVal < 0) {
            throw new Error(
              'Isi Sisa Fisik Aktual di gudang tepat setelah muat (minimal 0 Kg), atau pilih mode Kosongkan Stok / Normal.'
            );
          }
        }
        payload.divisi = divisi;
        payload.komoditasKode = komoditasKode;
        payload.beratKotor = Number(beratKotorInput) || 0;
        payload.potonganRafaksi = Number(rafaksiInput) || 0;
        if (useManualNetto) {
          payload.beratBersihManual = Number(beratBersihManualInput) || 0;
        }
        payload.tonaseAkhirKg =
          tonaseAkhirJhbInput.trim() !== ''
            ? Math.max(0, Math.round((Number(tonaseAkhirJhbInput) || 0) * 100) / 100)
            : 0;
        payload.hargaJualPerKg = Number(hargaPerKgInput) || 0;
        payload.noSuratJalan = noSuratJalan;
        payload.metode = metode;
        if (metode === 'TRANSFER') {
          payload.rekeningTujuan = rekeningTujuan;
        }
        const parsedSisaFisik =
          modeSisaGudang === 'SISA_FISIK_AKTUAL' && sisaFisikAktualStr.trim() !== ''
            ? Math.max(0, Math.round((Number(sisaFisikAktualStr) || 0) * 100) / 100)
            : null;
        payload.modeSisaGudang = modeSisaGudang;
        payload.isHabisMuatSusut =
          modeSisaGudang === 'HABIS_MUAT' ||
          (modeSisaGudang === 'SISA_FISIK_AKTUAL' && parsedSisaFisik === 0);
        if (modeSisaGudang === 'SISA_FISIK_AKTUAL' && parsedSisaFisik !== null) {
          payload.sisaFisikAktualKg = parsedSisaFisik;
        }
        payload.biarkanStokMinus =
          modeSisaGudang === 'NORMAL' && Boolean(jhbStockPreview?.melebihiStok);
      } else if (jenis === 'PEMBELIAN_BARANG') {
        payload.divisi = divisi;
        payload.noFakturSupplier = noFakturSupplier;
        payload.metode = metode;
        if (metode === 'TRANSFER') {
          payload.rekeningSumber = rekeningSumber;
        }
        if (isRekapNotaBarang) {
          payload.nominal = Math.round(Number(nominalInput) || 0);
          payload.items = [
            {
              kodeProduk: 'REKAP-NOTA',
              namaProduk: lineItems[0]?.namaProduk || 'Rekapan Nota Pembelian',
              satuan: lineItems[0]?.satuan || 'Nota',
              qty: Number(lineItems[0]?.qty) || 1,
              hargaBeliSatuan: Math.round(Number(nominalInput) || 0),
            },
          ];
        } else {
          payload.items = lineItems.map((it) => ({
            kodeProduk: it.kodeProduk,
            namaProduk: it.namaProduk,
            satuan: it.satuan,
            qty: parseDecimalEdit(it.qty),
            hargaBeliSatuan: Math.round(Number(it.hargaSatuan) || 0),
          }));
        }
      } else if (jenis === 'PENJUALAN') {
        payload.divisi = divisi;
        payload.metode = metode;
        if (metode === 'TRANSFER') {
          payload.rekeningTujuan = rekeningTujuan;
        } else if (metode === 'PEMAKAIAN_PENGELUARAN') {
          payload.kategoriPengeluaran = kategoriBiaya || 'SOLAR';
          payload.idInventaris = idInventaris || undefined;
        }
        payload.items = lineItems.map((it) => ({
          kodeProduk: it.kodeProduk,
          namaProduk: it.namaProduk,
          satuan: it.satuan,
          qty: parseDecimalEdit(it.qty),
          harga: Math.round(Number(it.hargaSatuan) || 0),
        }));
      } else if (jenis === 'KASBON_UANG') {
        payload.nominal = Math.round(Number(nominalInput) || 0);
        const isNotaLaluRecord = Boolean(record.isNotaLalu || record.rekeningSumber === 'BON01');
        if (!isNotaLaluRecord) {
          payload.metode = metode;
          payload.rekeningSumber =
            metode === 'TUNAI' ? 'KAS01' : metode === 'SINKRON' ? 'SINKRON' : rekeningSumber;
        } else {
          payload.noNotaLalu = noNotaLalu;
          payload.rincianBarangNotaLalu = rincianBarangNotaLalu;
        }
      } else if (jenis === 'BAYAR_BON') {
        payload.nominal = Math.round(Number(nominalInput) || 0);
        const isLockedSpecial =
          record.metode === 'KOMPENSASI_TITIP' ||
          record.metode === 'POTONG_GAJI' ||
          Boolean(record.isKompensasiTitipan) ||
          Boolean(record.isPotongGaji);
        if (!isLockedSpecial) {
          payload.metode = metode;
          payload.rekeningTujuan =
            metode === 'TUNAI'
              ? 'KAS01'
              : metode === 'SINKRON'
              ? 'SINKRON'
              : rekeningTujuan;
        }
      } else if (jenis === 'PENCAIRAN_TITIPAN') {
        payload.nominal = Math.round(Number(nominalInput) || 0);
        const isLockedSpecial =
          record.metodePembayaran === 'KOMPENSASI_BON' || Boolean(record.isKompensasiBon);
        if (!isLockedSpecial) {
          payload.metode = metode;
          payload.rekeningSumber =
            metode === 'TUNAI'
              ? 'KAS01'
              : metode === 'SINKRON'
              ? 'SINKRON'
              : rekeningSumber;
        }
      } else if (jenis === 'PENGELUARAN_DIVISI') {
        payload.nominal = Math.abs(Math.round(Number(nominalInput) || 0));
        payload.arahMutasi = arahMutasi;
        payload.kelompokPengeluaran = kelompokPengeluaran;
        payload.kategori = kategoriBiaya;
        payload.qtyPengeluaran = Number(qtyPengeluaranInput) > 0 ? Number(qtyPengeluaranInput) : 0;
        payload.satuanPengeluaran = satuanPengeluaranInput;
        payload.hargaSatuanPengeluaran =
          Number(hargaSatuanPengeluaranInput) > 0 ? Math.round(Number(hargaSatuanPengeluaranInput)) : 0;
        payload.idInventaris = idInventaris;
        payload.rekeningSumber = rekeningSumber;
        payload.divisi = divisi;
        payload.penerima = penerima;
      } else if (jenis === 'UANG_MASUK') {
        payload.nominal = Math.round(Number(nominalInput) || 0);
        payload.metode = metode;
        payload.rekeningTujuan =
          metode === 'PIUTANG'
            ? 'BON01'
            : metode === 'SINKRON'
            ? 'SINKRON'
            : metode === 'TUNAI'
            ? 'KAS01'
            : rekeningTujuan;
        payload.divisi = divisi;
        payload.kategori = kategoriBiaya;
        if (record?.noPenjualanHasilBumi) {
          const tAkhir = Number(tonaseAkhirUmInput);
          const hKg = Number(hargaPerKgUmInput);
          payload.tonaseAkhirKg = !isNaN(tAkhir) && tAkhir >= 0 ? tAkhir : undefined;
          if (!isNaN(hKg) && hKg > 0) {
            payload.hargaPerKg = Math.round(hKg);
          }
        }
      } else if (jenis === 'BRILINK') {
        payload.jenisBrilink = jenisBrilink;
        payload.nominal = Math.round(Number(nominalInput) || 0);
        payload.nominalPokok = Math.max(0, Math.round(Number(nominalPokokInput) || 0));
        payload.rekeningAdmin = rekeningAdmin;
        payload.rekeningBank = rekeningBank;
        payload.divisi = divisi;
      } else if (jenis === 'TRANSFER_REKENING') {
        payload.nominal = Math.round(Number(nominalInput) || 0);
        payload.rekeningSumber = rekeningSumber;
        payload.rekeningTujuan = rekeningTujuan;
      } else if (jenis === 'UPAH_HARIAN') {
        if (idKaryawan) payload.idKaryawan = idKaryawan;
        if (namaKaryawanManual.trim()) payload.namaKaryawanManual = namaKaryawanManual.trim();
        payload.divisi = divisi;
        payload.itemKerja = itemKerja;
        payload.kuantiti = parseDecimalEdit(kuantitiUpahInput);
        payload.hargaSatuanUpah = Math.round(Number(hargaSatuanUpahInput) || 0);
        payload.uangMakanLembur = Math.round(Number(uangMakanLemburInput) || 0);
        payload.catatanKerja = catatanKerja;
        payload.ket = ketUpah;
        payload.statusUpah = ketUpah === 'LUNAS' ? 'SUDAH_DIBAYAR' : 'TERCATAT';
      } else if (jenis === 'PENGGAJIAN') {
        if (idKaryawan) payload.idKaryawan = idKaryawan;
        if (namaKaryawanManual.trim()) payload.namaKaryawanManual = namaKaryawanManual.trim();
        payload.divisi = divisi;
        payload.periodeBulan = periodeBulan;
        payload.gajiPokok = Math.round(Number(gajiPokokInput) || 0);
        payload.tunjangan = Math.round(Number(tunjanganInput) || 0);
        payload.bonus = Math.round(Number(bonusInput) || 0);
        payload.potonganKasbon = Math.round(Number(potonganKasbonInput) || 0);
        payload.rekeningSumber = rekeningSumber;
        payload.metode = rekeningSumber === 'KAS01' ? 'TUNAI' : 'TRANSFER';
      }

      const res = await api.editTransactionDetail(payload);
      setSaveSuccess(res.message || 'Detail transaksi berhasil diperbarui.');
      window.dispatchEvent(
        new CustomEvent('erp:data-updated', { detail: { jenis, idTransaksi: res.idTransaksi } })
      );
      onSuccess();
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err: any) {
      setSaveError(err.message || 'Gagal menyimpan perubahan transaksi');
    } finally {
      setSaving(false);
    }
  };

  const oldKg = Number(record?.beratBersih) || 0;
  const selisihKgGudang =
    jenis === 'PEMBELIAN_HASIL_BUMI' && !isNonPhysicalHasilBumi
      ? Math.round((computedBeratBersih - oldKg) * 100) / 100
      : jenis === 'PENJUALAN_HASIL_BUMI'
      ? Math.round((oldKg - computedBeratBersih) * 100) / 100
      : 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col text-zinc-900 dark:text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-zinc-900 text-white flex items-start justify-between gap-3 border-b border-zinc-800">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">
              Edit Fleksibel Detail Transaksi (Nama, Qty, Harga, Nominal &amp; Rekening)
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300 mt-0.5">
              <span className="font-mono font-semibold text-amber-300">
                {resolvedId || transactionId}
              </span>
              {jenis && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{JENIS_LABEL_MAP[jenis]}</span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer shrink-0"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="p-10 flex flex-col items-center justify-center space-y-2.5 text-xs text-zinc-600 dark:text-slate-300">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-700 dark:text-emerald-300" />
            <span className="font-semibold">Memuat rincian transaksi &amp; saldo terkait...</span>
          </div>
        ) : loadError ? (
          <div className="p-6 space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Gagal membuka detail transaksi</p>
                <p className="mt-0.5">{loadError}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg font-semibold text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : jenis && record ? (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto flex flex-col">
            <div className="p-5 space-y-4 text-xs flex-1 overflow-y-auto">
              {saveError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}

              {saveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="font-semibold">{saveSuccess}</span>
                </div>
              )}

              {/* Live Comparison Summary Card */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-xl">
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 block">
                    Nominal Awal
                  </span>
                  <div
                    className="text-sm font-bold font-mono tabular-nums text-zinc-700 dark:text-slate-200 truncate whitespace-nowrap mt-0.5"
                    title={formatRupiah(oldNominal)}
                  >
                    {formatRupiahSingkat(oldNominal)}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-slate-400 truncate">
                    {formatRupiah(oldNominal)}
                  </div>
                </div>

                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 block">
                    Nominal Koreksi Baru
                  </span>
                  <div
                    className="text-sm font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300 truncate whitespace-nowrap mt-0.5"
                    title={formatRupiah(liveNominalBaru)}
                  >
                    {formatRupiahSingkat(liveNominalBaru)}
                  </div>
                  <div className="text-[10px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">
                    {formatRupiah(liveNominalBaru)}
                  </div>
                </div>

                {((jenis === 'PEMBELIAN_HASIL_BUMI' && !isNonPhysicalHasilBumi) ||
                  jenis === 'PENJUALAN_HASIL_BUMI') ? (
                  <div className="col-span-2 sm:col-span-1 min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 block">
                      Efek Stok Gudang
                    </span>
                    <div className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100 truncate whitespace-nowrap mt-0.5">
                      {oldKg.toLocaleString('id-ID')} → {computedBeratBersih.toLocaleString('id-ID')} Kg
                    </div>
                    <div
                      className={`text-[10px] font-mono tabular-nums font-semibold ${
                        selisihKgGudang > 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : selisihKgGudang < 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-zinc-500 dark:text-slate-400'
                      }`}
                    >
                      {selisihKgGudang > 0
                        ? `+${selisihKgGudang.toLocaleString('id-ID')} Kg ke Gudang`
                        : selisihKgGudang < 0
                        ? `${selisihKgGudang.toLocaleString('id-ID')} Kg dari Gudang`
                        : 'Tonase tetap'}
                    </div>
                  </div>
                ) : (
                  <div className="col-span-2 sm:col-span-1 min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-slate-400 block">
                      Selisih Nominal
                    </span>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums truncate whitespace-nowrap mt-0.5 ${
                        liveNominalBaru - oldNominal === 0
                          ? 'text-zinc-600 dark:text-slate-300'
                          : liveNominalBaru - oldNominal > 0
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                      title={formatRupiah(liveNominalBaru - oldNominal)}
                    >
                      {liveNominalBaru - oldNominal > 0 ? '+' : ''}
                      {formatRupiahSingkat(liveNominalBaru - oldNominal)}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                      Sinkron otomatis ke buku kas, mitra &amp; stok
                    </div>
                  </div>
                )}
              </div>

              {/* Tanggal & Pihak Terkait */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400" />
                    <span>Tanggal Transaksi</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={dmyToIsoDate(tanggalDmy)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setTanggalDmy(isoToDmyDate(e.target.value));
                        }
                      }}
                      className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <input
                      type="text"
                      value={tanggalDmy}
                      onChange={(e) => setTanggalDmy(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                {(jenis === 'PEMBELIAN_HASIL_BUMI' ||
                  jenis === 'PENJUALAN_HASIL_BUMI' ||
                  jenis === 'PEMBELIAN_BARANG' ||
                  jenis === 'PENJUALAN' ||
                  jenis === 'KASBON_UANG' ||
                  jenis === 'UANG_MASUK' ||
                  jenis === 'BRILINK') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-zinc-700 dark:text-slate-200">
                        Nama Mitra / Pihak Terkait
                      </label>
                      <div className="flex items-center gap-1 p-0.5 bg-zinc-100 dark:bg-slate-800 rounded-md">
                        <button
                          type="button"
                          onClick={() => setModePihak('MITRA')}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                            modePihak === 'MITRA'
                              ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs'
                              : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                          }`}
                        >
                          Mitra Terdaftar
                        </button>
                        <button
                          type="button"
                          onClick={() => setModePihak('MANUAL')}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                            modePihak === 'MANUAL'
                              ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs'
                              : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                          }`}
                        >
                          Ketik Nama Bebas
                        </button>
                      </div>
                    </div>

                    {modePihak === 'MITRA' ? (
                      <SearchableMitraSelect
                        mitras={editableMitras}
                        value={idMitra}
                        onChange={(nextId) => {
                          setIdMitra(nextId);
                          const found = editableMitras.find((m) => m.id === nextId);
                          if (found) setNamaMitraManual(found.nama);
                        }}
                        placeholder="Pilih mitra..."
                        searchPlaceholder="Cari nama mitra, kode, ID, role, atau no HP..."
                        accent="emerald"
                        getRoleLabel={(m) =>
                          getRoleMitraLabel(m.role, {
                            isAnakPerusahaan: m.isAnakPerusahaan,
                            isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                          })
                        }
                        getStatusBadge={(m) =>
                          m.status !== 'AKTIF'
                            ? {
                                label: 'NONAKTIF',
                                className:
                                  'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 border-zinc-300 dark:border-slate-700',
                              }
                            : null
                        }
                      />
                    ) : (
                      <input
                        type="text"
                        value={namaMitraManual}
                        onChange={(e) => setNamaMitraManual(e.target.value)}
                        placeholder="Ketik nama petani / pembeli / pengirim / nasabah..."
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    )}
                  </div>
                )}

                {(jenis === 'BAYAR_BON' || jenis === 'PENCAIRAN_TITIPAN') && (
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                      Nama Mitra Terkait (Dapat Diubah)
                    </label>
                    <SearchableMitraSelect
                      mitras={editableMitras}
                      value={idMitra}
                      onChange={(nextId) => {
                        setIdMitra(nextId);
                        const found = editableMitras.find((m) => m.id === nextId);
                        if (found) setNamaMitraManual(found.nama);
                      }}
                      placeholder="Pilih mitra terkait..."
                      searchPlaceholder="Cari nama mitra, kode, ID, role, atau no HP..."
                      accent="emerald"
                      getRoleLabel={(m) =>
                        getRoleMitraLabel(m.role, {
                          isAnakPerusahaan: m.isAnakPerusahaan,
                          isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                        })
                      }
                      getStatusBadge={(m) =>
                        m.status !== 'AKTIF'
                          ? {
                              label: 'NONAKTIF',
                              className:
                                'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 border-zinc-300 dark:border-slate-700',
                            }
                          : null
                      }
                    />
                  </div>
                )}

                {(jenis === 'UPAH_HARIAN' || jenis === 'PENGGAJIAN') && (
                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                      Nama Karyawan (Dapat Diubah)
                    </label>
                    {activeKaryawans.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={idKaryawan}
                          onChange={(e) => {
                            setIdKaryawan(e.target.value);
                            const found = activeKaryawans.find((k) => k.id === e.target.value);
                            if (found) setNamaKaryawanManual(found.nama);
                          }}
                          className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold text-xs bg-white dark:bg-slate-900"
                        >
                          {activeKaryawans.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.nama} ({k.jabatan})
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={namaKaryawanManual}
                          onChange={(e) => setNamaKaryawanManual(e.target.value)}
                          placeholder="Nama di slip / catatan"
                          className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-medium"
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={namaKaryawanManual}
                        onChange={(e) => setNamaKaryawanManual(e.target.value)}
                        placeholder="Nama karyawan..."
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* =================================================================
                  SECTION 0: NOTA SILANG (MITRA ⇄ ANAK PERUSAHAAN / SESAMA MITRA)
              ================================================================= */}
              {jenis === 'NOTA_SILANG' && (
                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/40 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 dark:border-emerald-800/70 pb-2.5">
                    <div className="flex items-center gap-2 font-bold text-emerald-950 dark:text-emerald-200">
                      <ArrowLeftRight className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                      <span>Koreksi Pihak &amp; Keranjang Nota Silang</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setModeNotaSilang('ANAK_PERUSAHAAN');
                          setModePihak('MITRA');
                          if (anakPerusahaanOptions[0]) {
                            setIdMitraAnakPerusahaan(anakPerusahaanOptions[0].id);
                          }
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          modeNotaSilang === 'ANAK_PERUSAHAAN'
                            ? 'bg-indigo-700 text-white'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Bon: Mitra ⇄ Anak Perusahaan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModeNotaSilang('BAYAR_LUNAS_KAS_PT');
                          if (anakPerusahaanOptions[0]) {
                            setIdMitraAnakPerusahaan(anakPerusahaanOptions[0].id);
                          }
                          if (!rekeningTujuan || rekeningTujuan === 'BON01' || rekeningTujuan === 'SINKRON') {
                            setRekeningTujuan('KAS01');
                          }
                          if (metode !== 'TUNAI' && metode !== 'TRANSFER') {
                            setMetode('TUNAI');
                          }
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          modeNotaSilang === 'BAYAR_LUNAS_KAS_PT'
                            ? 'bg-emerald-700 text-white'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Bayar Lunas → Kas PT
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModeNotaSilang('PROYEK_BERSAMA');
                          setModePihak('MITRA');
                          if (anakPerusahaanOptions[0]) {
                            setIdMitraAnakPerusahaan(anakPerusahaanOptions[0].id);
                          }
                          if (metode !== 'KASBON' && metode !== 'SINKRON') {
                            setMetode('KASBON');
                          }
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          modeNotaSilang === 'PROYEK_BERSAMA'
                            ? 'bg-violet-700 text-white'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Proyek Bersama (Sinkron DP)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setModeNotaSilang('SESAMA_MITRA');
                          setModePihak('MITRA');
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          modeNotaSilang === 'SESAMA_MITRA'
                            ? 'bg-amber-600 text-white'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Opsi: Sesama Mitra
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200">
                          {modeNotaSilang === 'PROYEK_BERSAMA'
                            ? 'Akun Proyek / Bangunan'
                            : modeNotaSilang === 'BAYAR_LUNAS_KAS_PT'
                            ? 'Pembeli Barang (Lunas)'
                            : 'Mitra Pengambil (+Bon ke PT)'}
                        </label>
                        {modeNotaSilang === 'BAYAR_LUNAS_KAS_PT' && (
                          <div className="inline-flex rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setModePihak('MANUAL')}
                              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                                modePihak === 'MANUAL'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-zinc-600 dark:text-slate-300'
                              }`}
                            >
                              Umum
                            </button>
                            <button
                              type="button"
                              onClick={() => setModePihak('MITRA')}
                              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                                modePihak === 'MITRA'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-zinc-600 dark:text-slate-300'
                              }`}
                            >
                              Mitra
                            </button>
                          </div>
                        )}
                      </div>
                      {modeNotaSilang === 'BAYAR_LUNAS_KAS_PT' && modePihak === 'MANUAL' ? (
                        <input
                          type="text"
                          value={namaMitraManual}
                          onChange={(e) => setNamaMitraManual(e.target.value)}
                          placeholder="Nama Customer Umum..."
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                        />
                      ) : (
                        <SearchableMitraSelect
                          mitras={editableMitras}
                          value={idMitra}
                          onChange={(nextId) => setIdMitra(nextId)}
                          placeholder="Pilih mitra..."
                          searchPlaceholder="Cari nama mitra, kode, ID, atau no HP..."
                          accent="emerald"
                          getRoleLabel={(m) =>
                            getRoleMitraLabel(m.role, {
                              isAnakPerusahaan: m.isAnakPerusahaan,
                              isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                            })
                          }
                        />
                      )}
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        {modeNotaSilang === 'PROYEK_BERSAMA'
                          ? 'Anak Perusahaan (Otomatis Lunas Sinkron)'
                          : modeNotaSilang === 'SESAMA_MITRA'
                          ? 'Mitra Penyedia (+Jml Uang/Titip)'
                          : 'Anak Perusahaan (+Jml Uang / Hutang PT)'}
                      </label>
                      <SearchableMitraSelect
                        mitras={
                          modeNotaSilang === 'SESAMA_MITRA'
                            ? editableMitras.filter((m) => m.id !== idMitra)
                            : anakPerusahaanOptions
                        }
                        value={idMitraAnakPerusahaan}
                        onChange={(nextId) => setIdMitraAnakPerusahaan(nextId)}
                        placeholder="Pilih pihak penyedia..."
                        searchPlaceholder="Cari nama mitra, kode, ID, atau no HP..."
                        accent="indigo"
                        getRoleLabel={(m) =>
                          getRoleMitraLabel(m.role, {
                            isAnakPerusahaan: m.isAnakPerusahaan,
                            isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                          })
                        }
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        No. Nota Toko (Opsional)
                      </label>
                      <input
                        type="text"
                        value={noNotaToko}
                        onChange={(e) => setNoNotaToko(e.target.value)}
                        placeholder="Misal: 16581"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono"
                      />
                    </div>
                  </div>

                  {modeNotaSilang === 'PROYEK_BERSAMA' && (
                    <div className="p-3 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 space-y-2">
                      <label className="block font-semibold text-violet-950 dark:text-violet-200">
                        Status Pencatatan di Buku Proyek (Nota DP Otomatis Lunas Sinkron · Rp 0 Hutang)
                      </label>
                      <select
                        value={metode === 'SINKRON' ? 'SINKRON' : 'KASBON'}
                        onChange={(e) => setMetode(e.target.value)}
                        className="w-full px-3 py-2 border border-violet-300 dark:border-violet-700/80 rounded-lg bg-white dark:bg-slate-900 font-bold text-violet-950 dark:text-violet-200"
                      >
                        <option value="KASBON">
                          AKUMULASI BIAYA PROYEK (Masuk Saldo Berjalan bersama Toko WAP)
                        </option>
                        <option value="SINKRON">
                          LANGSUNG LUNAS SINKRON (Rp 0 Piutang · Masuk Rekap Total Biaya)
                        </option>
                      </select>
                    </div>
                  )}

                  {modeNotaSilang === 'BAYAR_LUNAS_KAS_PT' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70">
                      <div>
                        <label className="block font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                          Metode Pembayaran Lunas
                        </label>
                        <select
                          value={metode === 'TRANSFER' ? 'TRANSFER' : 'TUNAI'}
                          onChange={(e) => {
                            const nextM = e.target.value;
                            setMetode(nextM);
                            if (nextM === 'TUNAI') {
                              setRekeningTujuan('KAS01');
                            } else if (rekeningTujuan === 'KAS01' && activeBankAccounts[0]) {
                              setRekeningTujuan(activeBankAccounts[0].kode);
                            }
                          }}
                          className="w-full px-3 py-2 border border-emerald-300 dark:border-emerald-700/80 rounded-lg bg-white dark:bg-slate-900 font-bold"
                        >
                          <option value="TUNAI">TUNAI / CASH KASIR</option>
                          <option value="TRANSFER">TRANSFER BANK PT</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-emerald-900 dark:text-emerald-200 mb-1">
                          Rekening Tujuan Kas / Bank PT
                        </label>
                        <RekeningColorPicker
                          accounts={activeRealAccounts.filter(
                            (r) =>
                              r.kategori !== 'OPERASIONAL_DIVISI' &&
                              r.kode !== 'SINKRON' &&
                              !r.isAnakPerusahaan &&
                              !r.isRekeningTitip &&
                              !r.kode.startsWith('REK-')
                          )}
                          value={rekeningTujuan || 'KAS01'}
                          onChange={(rk) => {
                            setRekeningTujuan(rk);
                            setMetode(rk === 'KAS01' ? 'TUNAI' : 'TRANSFER');
                          }}
                          compact
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="font-bold text-zinc-800 dark:text-slate-100">Rincian Barang Nota Silang</span>
                    <button
                      type="button"
                      onClick={handleAddLineItem}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Item</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {lineItems.map((it, idx) => {
                      const q = Number(it.qty) || 0;
                      const hBeli = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                      const mk = Number(it.markup) || 0;
                      const hJual = Number(it.hargaJual !== undefined ? it.hargaJual : (hBeli + mk)) || (hBeli + mk);
                      const subBeli = Math.round(q * hBeli);
                      const subJual = Math.round(q * hJual);
                      const subMargin = Math.max(0, subJual - subBeli);

                      return (
                        <div
                          key={`nsl-row-${idx}`}
                          className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 space-y-2.5 shadow-xs"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-5">
                              <label className="block text-[10px] font-semibold text-zinc-500 dark:text-slate-400 mb-1">
                                Nama Barang
                              </label>
                              <input
                                type="text"
                                value={it.namaProduk}
                                onChange={(e) =>
                                  setLineItems((prev) =>
                                    prev.map((r, rIdx) =>
                                      rIdx === idx ? { ...r, namaProduk: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder="Contoh: PRIMAKUAT 1 LITER"
                                className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg font-medium text-xs"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-semibold text-zinc-500 dark:text-slate-400 mb-1">
                                Qty &amp; Satuan
                              </label>
                              <div className="flex gap-1">
                                <input
                                  type="number"
                                  step="any"
                                  min="0.01"
                                  value={it.qty}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((r, rIdx) =>
                                        rIdx === idx ? { ...r, qty: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-1/2 px-2 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-right text-xs"
                                />
                                <input
                                  type="text"
                                  value={it.satuan}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((r, rIdx) =>
                                        rIdx === idx ? { ...r, satuan: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-1/2 px-1.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono text-[11px] uppercase text-xs"
                                />
                              </div>
                            </div>
                            <div className="sm:col-span-4 flex items-center justify-end gap-2">
                              {lineItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveLineItem(idx)}
                                  className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg cursor-pointer"
                                  title="Hapus baris"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Dual pricing: Harga Asli DP Parabot vs Markup vs Tagihan Mitra */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-zinc-100 dark:border-slate-800 bg-zinc-50/70 dark:bg-slate-800/60 p-2 rounded-lg">
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-600 dark:text-slate-300 mb-0.5">
                                1. Harga Asli Toko/DPP (Rp)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan}
                                onChange={(e) => {
                                  const newHBeli = Number(e.target.value) || 0;
                                  const currentMk = Number(it.markup) || 0;
                                  const newHJual = newHBeli + currentMk;
                                  setLineItems((prev) =>
                                    prev.map((r, rIdx) =>
                                      rIdx === idx
                                        ? {
                                            ...r,
                                            hargaBeli: e.target.value,
                                            hargaJual: String(newHJual),
                                            hargaSatuan: String(newHJual),
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 border border-zinc-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono font-bold text-zinc-800 dark:text-slate-100 text-xs text-right"
                              />
                              <span className="block text-[9px] text-zinc-500 dark:text-slate-400 mt-0.5">
                                Hutang PT: {formatRupiahSingkat(subBeli)}
                              </span>
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-300 mb-0.5">
                                2. +Markup Margin PT (Rp)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={it.markup !== undefined ? it.markup : '0'}
                                onChange={(e) => {
                                  const newMk = Number(e.target.value) || 0;
                                  const baseHBeli = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                                  const newHJual = baseHBeli + newMk;
                                  setLineItems((prev) =>
                                    prev.map((r, rIdx) =>
                                      rIdx === idx
                                        ? {
                                            ...r,
                                            markup: e.target.value,
                                            hargaJual: String(newHJual),
                                            hargaSatuan: String(newHJual),
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 border border-emerald-300 dark:border-emerald-700/80 rounded bg-emerald-50/50 dark:bg-emerald-950/40 font-mono font-bold text-emerald-800 dark:text-emerald-300 text-xs text-right"
                              />
                              <span className="block text-[9px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-semibold">
                                Laba PT: +{formatRupiahSingkat(subMargin)}
                              </span>
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-blue-700 dark:text-blue-300 mb-0.5">
                                3. =Harga Tagihan Mitra (Rp)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={it.hargaJual !== undefined ? it.hargaJual : it.hargaSatuan}
                                onChange={(e) => {
                                  const newHJual = Number(e.target.value) || 0;
                                  const baseHBeli = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                                  const newMk = Math.max(0, newHJual - baseHBeli);
                                  setLineItems((prev) =>
                                    prev.map((r, rIdx) =>
                                      rIdx === idx
                                        ? {
                                            ...r,
                                            hargaJual: e.target.value,
                                            hargaSatuan: e.target.value,
                                            markup: String(newMk),
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="w-full px-2 py-1 border border-blue-300 dark:border-blue-700/80 rounded bg-blue-50/50 dark:bg-blue-950/40 font-mono font-bold text-blue-900 dark:text-blue-200 text-xs text-right"
                              />
                              <span className="block text-[9px] text-blue-700 dark:text-blue-300 mt-0.5 font-semibold">
                                Piutang Mitra: {formatRupiahSingkat(subJual)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Ringkasan Akuntansi Nota Silang */}
                  <div className="p-2.5 rounded-lg bg-zinc-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-zinc-400 block text-[10px]">Total Hutang ke Toko/DPP:</span>
                      <span className="font-mono font-bold text-amber-300">
                        {formatRupiah(
                          lineItems.reduce((acc, it) => {
                            const q = Number(it.qty) || 0;
                            const h = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                            return acc + Math.round(q * h);
                          }, 0)
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block text-[10px]">Total Laba Margin PT:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        +{formatRupiah(
                          lineItems.reduce((acc, it) => {
                            const q = Number(it.qty) || 0;
                            const hBeli = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                            const mk = Number(it.markup) || 0;
                            const hJual = Number(it.hargaJual !== undefined ? it.hargaJual : (hBeli + mk)) || (hBeli + mk);
                            return acc + Math.max(0, Math.round(q * (hJual - hBeli)));
                          }, 0)
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-400 block text-[10px]">Total Tagihan Mitra (Piutang):</span>
                      <span className="font-mono font-bold text-white text-sm">
                        {formatRupiah(
                          lineItems.reduce((acc, it) => {
                            const q = Number(it.qty) || 0;
                            const hBeli = Number(it.hargaBeli !== undefined ? it.hargaBeli : it.hargaSatuan) || 0;
                            const mk = Number(it.markup) || 0;
                            const hJual = Number(it.hargaJual !== undefined ? it.hargaJual : (hBeli + mk)) || (hBeli + mk);
                            return acc + Math.round(q * hJual);
                          }, 0)
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* =================================================================
                  SECTION A: TIMBANGAN FISIK HASIL BUMI (PEMBELIAN & PENJUALAN)
              ================================================================= */}
              {((jenis === 'PEMBELIAN_HASIL_BUMI' && !isNonPhysicalHasilBumi) ||
                jenis === 'PENJUALAN_HASIL_BUMI') && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-slate-800 pb-2">
                    <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-slate-100">
                      <Scale className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                      <span>Koreksi Tonase Timbangan &amp; Harga Komoditas</span>
                    </div>
                    {selectedKomoditasObj && (
                      <span className="text-[11px] font-mono text-zinc-600 dark:text-slate-300">
                        Stok Gudang Saat Ini: <strong>{selectedKomoditasObj.stok.toLocaleString('id-ID')} Kg</strong>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Komoditas Hasil Bumi
                      </label>
                      <select
                        value={komoditasKode}
                        onChange={(e) => setKomoditasKode(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-semibold bg-white dark:bg-slate-900"
                      >
                        {masters.stokHasilBumiList.map((k) => (
                          <option key={k.kode} value={k.kode}>
                            {k.nama} ({k.kode}) — Ready: {k.stok.toLocaleString('id-ID')} Kg
                          </option>
                        ))}
                      </select>
                    </div>

                    {jenis === 'PENJUALAN_HASIL_BUMI' ? (
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Nomor Surat Jalan / DO (Opsional)
                        </label>
                        <input
                          type="text"
                          value={noSuratJalan}
                          onChange={(e) => setNoSuratJalan(e.target.value)}
                          placeholder="Contoh: DO-WAP-001"
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col justify-end gap-1.5">
                        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 w-full cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isBelumPutusHarga}
                            onChange={(e) => {
                              setIsBelumPutusHarga(e.target.checked);
                              if (e.target.checked) {
                                setMetode('TITIP');
                              } else {
                                setIsTitipNonFisik(false);
                              }
                            }}
                            className="rounded border-amber-400 text-amber-700 dark:text-amber-300"
                          />
                          <span className="text-[11px] font-semibold text-amber-950 dark:text-amber-200">
                            Belum Putus Harga (Titip Timbang Mengambang)
                          </span>
                        </label>
                        {isBelumPutusHarga && (
                          <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-100/70 dark:bg-amber-900/40 w-full cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isTitipNonFisik}
                              onChange={(e) => setIsTitipNonFisik(e.target.checked)}
                              className="rounded border-amber-500 text-amber-800 dark:text-amber-300"
                            />
                            <span className="text-[11px] font-semibold text-amber-950 dark:text-amber-200">
                              Titip Lama / Non-Fisik (Barang fisik sudah tidak ada di gudang)
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Berat Kotor / Bruto (Kg)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={beratKotorInput}
                        onChange={(e) => setBeratKotorInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Potongan Rafaksi (%)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max="99.9"
                        disabled={useManualNetto}
                        value={rafaksiInput}
                        onChange={(e) => setRafaksiInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums disabled:bg-zinc-100 dark:disabled:bg-slate-800 disabled:text-zinc-400 dark:disabled:text-slate-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-zinc-700 dark:text-slate-200">
                          Berat Bersih (Kg)
                        </label>
                        <label className="flex items-center gap-1 text-[10px] text-zinc-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useManualNetto}
                            onChange={(e) => {
                              setUseManualNetto(e.target.checked);
                              if (e.target.checked) {
                                setBeratBersihManualInput(String(computedBeratBersih));
                              }
                            }}
                          />
                          <span>Isi Netto Manual</span>
                        </label>
                      </div>
                      {useManualNetto ? (
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={beratBersihManualInput}
                          onChange={(e) => setBeratBersihManualInput(e.target.value)}
                          className="w-full px-3 py-2 border border-emerald-500 rounded-lg font-mono tabular-nums font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/40"
                        />
                      ) : (
                        <div className="px-3 py-2 bg-zinc-100 dark:bg-slate-800 border border-zinc-200 dark:border-slate-700/80 rounded-lg font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100">
                          {computedBeratBersih.toLocaleString('id-ID')} Kg
                        </div>
                      )}
                    </div>
                  </div>

                  {jenis === 'PENJUALAN_HASIL_BUMI' && (() => {
                    const tAkhirJhb = Math.max(
                      0,
                      Math.round((Number(tonaseAkhirJhbInput) || 0) * 100) / 100
                    );
                    const susutJhb =
                      tAkhirJhb > 0 && computedBeratBersih > 0
                        ? Math.round((computedBeratBersih - tAkhirJhb) * 100) / 100
                        : null;
                    const susutJhbPct =
                      susutJhb !== null && computedBeratBersih > 0
                        ? Math.round((susutJhb / computedBeratBersih) * 10000) / 100
                        : null;
                    return (
                      <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-semibold text-sky-950 dark:text-sky-200">
                                Tonase Akhir Buyer / Pabrik (Kg)
                              </label>
                              <div className="flex items-center gap-2 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => setTonaseAkhirJhbInput(String(computedBeratBersih))}
                                  className="font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                                >
                                  = Muat Awal
                                </button>
                                {tonaseAkhirJhbInput && (
                                  <button
                                    type="button"
                                    onClick={() => setTonaseAkhirJhbInput('')}
                                    className="font-semibold text-zinc-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 hover:underline cursor-pointer"
                                  >
                                    Kosongkan
                                  </button>
                                )}
                              </div>
                            </div>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder={`Kosongkan jika = ${computedBeratBersih.toLocaleString('id-ID')} Kg`}
                              value={tonaseAkhirJhbInput}
                              onChange={(e) => setTonaseAkhirJhbInput(e.target.value)}
                              className="w-full px-3 py-2 border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 rounded-lg font-mono tabular-nums font-bold text-sky-950 dark:text-sky-200 focus:outline-none focus:border-sky-600"
                            />
                          </div>

                          <div>
                            <label className="block font-semibold text-sky-950 dark:text-sky-200 mb-1">
                              Susut / Selisih Perjalanan
                            </label>
                            <div
                              className={`px-3 py-2 rounded-lg border font-mono tabular-nums font-bold ${
                                susutJhb === null
                                  ? 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-400 font-sans font-normal'
                                  : susutJhb > 0
                                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200'
                                    : susutJhb < 0
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 text-emerald-900 dark:text-emerald-200'
                                      : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-700 dark:text-slate-200'
                              }`}
                            >
                              {susutJhb === null
                                ? 'Belum diisi (pakai Berat Bersih Muat Awal)'
                                : susutJhb > 0
                                  ? `Susut -${susutJhb.toLocaleString('id-ID')} Kg (${susutJhbPct}%)`
                                  : susutJhb < 0
                                    ? `Lebih +${Math.abs(susutJhb).toLocaleString('id-ID')} Kg (+${Math.abs(susutJhbPct || 0)}%)`
                                    : 'Pas 0 Kg (0%)'}
                            </div>
                          </div>
                        </div>
                        <p className="text-[10px] text-sky-900 dark:text-sky-200 leading-snug">
                          Jika Tonase Akhir diisi, total tagihan omzet/piutang ke buyer dihitung dari{' '}
                          <strong>Tonase Akhir × Harga Jual/Kg</strong>, sedangkan pengurang stok gudang tetap menggunakan Berat Bersih Muat Awal ({computedBeratBersih.toLocaleString('id-ID')} Kg).
                        </p>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        {jenis === 'PENJUALAN_HASIL_BUMI'
                          ? 'Harga Jual per Kg (Rp)'
                          : 'Harga Beli per Kg (Rp)'}
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={hargaPerKgInput}
                        onChange={(e) => setHargaPerKgInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Total Nilai Transaksi Otomatis{' '}
                        {jenis === 'PENJUALAN_HASIL_BUMI' && Number(tonaseAkhirJhbInput) > 0 && (
                          <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold">
                            (Basis: Tonase Akhir)
                          </span>
                        )}
                      </label>
                      <div className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg font-mono tabular-nums font-bold text-emerald-900 dark:text-emerald-200">
                        {jenis === 'PENJUALAN_HASIL_BUMI' && metode === 'BELUM_PUTUS_HARGA'
                          ? 'Rp 0 (Menunggu Uang Masuk)'
                          : formatRupiah(liveNominalBaru)}
                      </div>
                    </div>
                  </div>

                  {jenis === 'PENJUALAN_HASIL_BUMI' && jhbStockPreview && (
                    <div className="rounded-xl border border-zinc-300 dark:border-slate-700 bg-zinc-50/90 dark:bg-slate-800/60 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-zinc-900 dark:text-slate-100">
                          Kondisi Sisa Stok Gudang Tepat Setelah Muat Tanggal {tanggalDmy || '-'}
                        </span>
                        <span className="text-[10px] font-mono font-semibold text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700 px-2 py-0.5 rounded">
                          Stok Sebelum Muat: {jhbStockPreview.readySebelumMuatKg.toLocaleString('id-ID')} Kg
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setModeSisaGudang('NORMAL')}
                          className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                            modeSisaGudang === 'NORMAL'
                              ? jhbStockPreview.melebihiStok
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-500'
                                : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-600 ring-1 ring-emerald-600'
                              : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-zinc-900 dark:text-slate-100">
                            {jhbStockPreview.melebihiStok
                              ? '1. Biarkan Buku Minus'
                              : '1. Normal (Sisa Buku)'}
                          </div>
                          <div className="text-[10px] text-zinc-600 dark:text-slate-300 mt-0.5 leading-snug">
                            {jhbStockPreview.melebihiStok
                              ? `Sisa buku jadi ${jhbStockPreview.expectedSisaBukuKg.toLocaleString('id-ID')} Kg (tanpa dipaksa 0 Kg).`
                              : `Sisa buku otomatis ${jhbStockPreview.expectedSisaBukuKg.toLocaleString('id-ID')} Kg lanjut ke kloter berikutnya.`}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setModeSisaGudang('SISA_FISIK_AKTUAL');
                            if (sisaFisikAktualStr.trim() === '') {
                              setSisaFisikAktualStr(
                                String(Math.max(0, jhbStockPreview.expectedSisaBukuKg))
                              );
                            }
                          }}
                          className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                            modeSisaGudang === 'SISA_FISIK_AKTUAL'
                              ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-600 ring-1 ring-indigo-600'
                              : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-indigo-950 dark:text-indigo-200">
                            2. Input Sisa Fisik Gudang
                          </div>
                          <div className="text-[10px] text-zinc-600 dark:text-slate-300 mt-0.5 leading-snug">
                            Tulis stok fisik riil yang masih tersisa (mis. 150 Kg). Selisih surplus / susut terhitung otomatis!
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setModeSisaGudang('HABIS_MUAT')}
                          className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                            modeSisaGudang === 'HABIS_MUAT'
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-600 ring-1 ring-rose-600'
                              : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="text-[11px] font-bold text-rose-950 dark:text-rose-200">
                            3. Kosongkan Stok (0 Kg)
                          </div>
                          <div className="text-[10px] text-zinc-600 dark:text-slate-300 mt-0.5 leading-snug">
                            Gudang dikuras habis jadi 0 Kg tepat setelah muat ini. Sisa kurang masuk <strong>SUSUT</strong> (atau Lebih Muat jika surplus).
                          </div>
                        </button>
                      </div>

                      {modeSisaGudang === 'SISA_FISIK_AKTUAL' && (
                        <div className="p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                            <div>
                              <label className="block text-[11px] font-bold text-indigo-950 dark:text-indigo-200 mb-1">
                                Sisa Fisik Aktual di Gudang Tepat Setelah Muat (Kg)
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                placeholder="Contoh: 150 atau 0"
                                value={sisaFisikAktualStr}
                                onChange={(e) => setSisaFisikAktualStr(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-indigo-400 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-indigo-950 dark:text-indigo-200 focus:outline-none focus:border-indigo-700"
                              />
                            </div>
                            <div className="text-[11px] space-y-1 font-mono tabular-nums">
                              {jhbStockPreview.parsedSisaFisikAktual !== null ? (
                                <>
                                  {jhbStockPreview.lebihMuatPreviewKg > 0 ? (
                                    <div className="text-amber-900 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700/80 px-2.5 py-1.5 rounded font-bold">
                                      Surplus / Lebih Muat: +{jhbStockPreview.lebihMuatPreviewKg.toLocaleString('id-ID')} Kg
                                    </div>
                                  ) : jhbStockPreview.susutKurangPreviewKg > 0 ? (
                                    <div className="text-rose-900 dark:text-rose-200 bg-rose-100 dark:bg-rose-900/40 border border-rose-300 dark:border-rose-700/80 px-2.5 py-1.5 rounded font-bold">
                                      Selisih Susut / Kurang Fisik: -{jhbStockPreview.susutKurangPreviewKg.toLocaleString('id-ID')} Kg
                                    </div>
                                  ) : (
                                    <div className="text-emerald-900 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-900/40 border border-emerald-300 dark:border-emerald-700/80 px-2.5 py-1.5 rounded font-bold">
                                      Klop dengan Stok Buku (Selisih 0 Kg)
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div className="text-indigo-800 dark:text-indigo-300 font-sans">
                                  Ketik sisa fisik di gudang tepat setelah muat (contoh: <strong>0</strong> atau <strong>150</strong> Kg).
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono tabular-nums text-zinc-700 dark:text-slate-200">
                          Sebelum: <strong>{jhbStockPreview.readySebelumMuatKg.toLocaleString('id-ID')} Kg</strong>{' '}
                          · Muat: <strong>-{computedBeratBersih.toLocaleString('id-ID')} Kg</strong>{' '}
                          · Sisa Tgl Ini:{' '}
                          <strong
                            className={
                              jhbStockPreview.sisaSetelahMuatKg < 0
                                ? 'text-rose-700 dark:text-rose-300'
                                : jhbStockPreview.sisaSetelahMuatKg === 0
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }
                          >
                            {jhbStockPreview.sisaSetelahMuatKg.toLocaleString('id-ID')} Kg
                          </strong>
                          {jhbStockPreview.susutKurangPreviewKg > 0 && (
                            <span className="text-rose-700 dark:text-rose-300 font-semibold">
                              {' '}
                              (Susut {jhbStockPreview.susutKurangPreviewKg.toLocaleString('id-ID')} Kg)
                            </span>
                          )}
                          {jhbStockPreview.lebihMuatPreviewKg > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 font-semibold">
                              {' '}
                              (Surplus +{jhbStockPreview.lebihMuatPreviewKg.toLocaleString('id-ID')} Kg)
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] font-bold text-sky-800 dark:text-sky-300">
                          Estimasi Ready Saat Ini:{' '}
                          {jhbStockPreview.estimasiStokReadyTerkiniKg.toLocaleString('id-ID')} Kg
                          {jhbStockPreview.selisihSetelahMuatKg !== 0 && (
                            <span className="font-sans font-normal text-[10px] text-zinc-500 dark:text-slate-400">
                              {' '}
                              ({jhbStockPreview.selisihSetelahMuatKg > 0 ? '+' : ''}
                              {jhbStockPreview.selisihSetelahMuatKg.toLocaleString('id-ID')} Kg mutasi setelahnya)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* =================================================================
                  SECTION B: MULTI-ITEM BARANG (PENJUALAN TOKO & KULAKAN BARANG)
              ================================================================= */}
              {(jenis === 'PENJUALAN' || jenis === 'PEMBELIAN_BARANG') && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-slate-800 pb-2">
                    <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-slate-100">
                      <Package className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                      <span>
                        {isRekapNotaBarang
                          ? 'Koreksi Nama & Nominal Rekapan Nota Pembelian'
                          : 'Rincian Item, Nama Barang, Qty & Harga Satuan'}
                      </span>
                    </div>
                    {!isRekapNotaBarang && (
                      <button
                        type="button"
                        onClick={handleAddLineItem}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Barang</span>
                      </button>
                    )}
                  </div>

                  {jenis === 'PEMBELIAN_BARANG' && (
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        No. Faktur / Nota Pemasok
                      </label>
                      <input
                        type="text"
                        value={noFakturSupplier}
                        onChange={(e) => setNoFakturSupplier(e.target.value)}
                        placeholder="Nomor faktur supplier..."
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
                      />
                    </div>
                  )}

                  {isRekapNotaBarang ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Nama / Deskripsi Rekapan Nota
                        </label>
                        <input
                          type="text"
                          value={lineItems[0]?.namaProduk || ''}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((it, idx) =>
                                idx === 0 ? { ...it, namaProduk: e.target.value } : it
                              )
                            )
                          }
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Total Nominal Rekapan (Rp)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={nominalInput}
                          onChange={(e) => setNominalInput(e.target.value)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {lineItems.map((it, idx) => {
                        const rowSub = Math.round(
                          parseDecimalEdit(it.qty) * (Number(it.hargaSatuan) || 0)
                        );
                        const stokRef = masters.stokBarangList.find(
                          (s) =>
                            String(s.kode || '').trim().toUpperCase() ===
                            String(it.kodeProduk || '').trim().toUpperCase()
                        );
                        return (
                          <div
                            key={`${it.kodeProduk}-${idx}`}
                            className="p-3 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-2"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                              <div className="sm:col-span-5">
                                <label className="block text-[10px] font-semibold text-zinc-500 dark:text-slate-400 mb-1">
                                  Pilih Master Produk ({stokRef ? `Stok: ${stokRef.stok} ${stokRef.satuan}` : 'Manual'})
                                </label>
                                <select
                                  value={
                                    masters.produkList.some((p) => p.kode === it.kodeProduk)
                                      ? it.kodeProduk
                                      : 'CUSTOM-ITEM'
                                  }
                                  onChange={(e) => handleProductRowChange(idx, e.target.value)}
                                  className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold text-xs"
                                >
                                  <option value="CUSTOM-ITEM">— Ketik Nama Barang Manual —</option>
                                  {Array.from(
                                    masters.produkList.reduce((acc, p) => {
                                      const cat = String(p.kategori || 'LAINNYA')
                                        .trim()
                                        .toUpperCase()
                                        .replace(/_/g, ' ');
                                      if (!acc.has(cat)) acc.set(cat, []);
                                      acc.get(cat)!.push(p);
                                      return acc;
                                    }, new Map<string, Produk[]>())
                                  ).map(([catLabel, items]) => (
                                    <optgroup key={catLabel} label={`KATEGORI: ${catLabel}`}>
                                      {items.map((p) => {
                                        const stObj = masters.stokBarangList.find(
                                          (s) =>
                                            String(s.kode || '').trim().toUpperCase() ===
                                            String(p.kode || '').trim().toUpperCase()
                                        );
                                        const tanpaStok = Boolean(stObj?.tanpaStok || isProdukTanpaStok(p));
                                        const sisaQty = Math.round((Number(stObj?.stok) || 0) * 10000) / 10000;
                                        return (
                                          <option key={p.kode} value={p.kode}>
                                            {p.nama} — {tanpaStok ? 'Tanpa Stok' : `Sisa: ${sisaQty} ${p.satuan}`}
                                          </option>
                                        );
                                      })}
                                    </optgroup>
                                  ))}
                                </select>
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-semibold text-zinc-500 dark:text-slate-400 mb-1">
                                  Qty ({it.satuan})
                                </label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={it.qty}
                                  onChange={(e) => {
                                    const cleaned = sanitizeDecimalTypingEdit(e.target.value);
                                    setLineItems((prev) =>
                                      prev.map((row, rIdx) =>
                                        rIdx === idx ? { ...row, qty: cleaned } : row
                                      )
                                    );
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-right"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[10px] font-semibold text-zinc-500 dark:text-slate-400 mb-1">
                                  {jenis === 'PEMBELIAN_BARANG'
                                    ? 'Harga Modal / Satuan (Rp)'
                                    : 'Harga Jual / Satuan (Rp)'}
                                </label>
                                <input
                                  type="number"
                                  step="1"
                                  min="0"
                                  value={it.hargaSatuan}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((row, rIdx) =>
                                        rIdx === idx ? { ...row, hargaSatuan: e.target.value } : row
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-right"
                                />
                              </div>

                              <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                                <div className="text-right min-w-0">
                                  <span className="block text-[10px] text-zinc-400">Subtotal</span>
                                  <span
                                    className="font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100 text-[11px] truncate block"
                                    title={formatRupiah(rowSub)}
                                  >
                                    {formatRupiahSingkat(rowSub)}
                                  </span>
                                </div>
                                {lineItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLineItem(idx)}
                                    className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg cursor-pointer"
                                    title="Hapus baris barang"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Editable Nama Barang & Satuan di Nota */}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t border-zinc-200/70 dark:border-slate-700/80">
                              <div className="sm:col-span-9">
                                <input
                                  type="text"
                                  value={it.namaProduk}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((row, rIdx) =>
                                        rIdx === idx ? { ...row, namaProduk: e.target.value } : row
                                      )
                                    )
                                  }
                                  placeholder="Nama barang di nota (fleksibel dapat diubah)..."
                                  className="w-full px-2.5 py-1 border border-zinc-200 dark:border-slate-700/80 rounded-md bg-white dark:bg-slate-900 text-[11px] font-medium"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <input
                                  type="text"
                                  value={it.satuan}
                                  onChange={(e) =>
                                    setLineItems((prev) =>
                                      prev.map((row, rIdx) =>
                                        rIdx === idx ? { ...row, satuan: e.target.value } : row
                                      )
                                    )
                                  }
                                  placeholder="Satuan"
                                  className="w-full px-2.5 py-1 border border-zinc-200 dark:border-slate-700/80 rounded-md bg-white dark:bg-slate-900 text-[11px] font-mono uppercase"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* =================================================================
                  SECTION C: PENGELUARAN (HIJAU INVENTARIS & ORANYE BIASA)
              ================================================================= */}
              {jenis === 'PENGELUARAN_DIVISI' && (
                <div
                  className={`p-4 rounded-xl border space-y-3.5 ${
                    kelompokPengeluaran === 'INVENTARIS'
                      ? 'border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/40'
                      : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/40 dark:bg-amber-950/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 dark:border-slate-700/80 pb-2.5">
                    <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-slate-100">
                      {kelompokPengeluaran === 'INVENTARIS' ? (
                        <Truck className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                      ) : (
                        <Flame className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                      )}
                      <span>
                        {kelompokPengeluaran === 'INVENTARIS'
                          ? 'Pengeluaran Inventaris / Armada (Hijau)'
                          : 'Pengeluaran Biasa / Operasional (Oranye)'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setKelompokPengeluaran('INVENTARIS')}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          kelompokPengeluaran === 'INVENTARIS'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Hijau: Inventaris (1–16)
                      </button>
                      <button
                        type="button"
                        onClick={() => setKelompokPengeluaran('BIASA')}
                        className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                          kelompokPengeluaran === 'BIASA'
                            ? 'bg-amber-500 text-zinc-950'
                            : 'text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Oranye: Biasa (17–24)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Pilih dari 24 Item Pengeluaran
                      </label>
                      <select
                        value={
                          allPengeluaranItems.some(
                            (m) => m.nama.toUpperCase() === kategoriBiaya.trim().toUpperCase()
                          )
                            ? allPengeluaranItems.find(
                                (m) => m.nama.toUpperCase() === kategoriBiaya.trim().toUpperCase()
                              )!.nama
                            : '__CUSTOM__'
                        }
                        onChange={(e) => {
                          if (e.target.value !== '__CUSTOM__') {
                            setKategoriBiaya(e.target.value);
                            setKelompokPengeluaran(resolveKelompokItemPengeluaran(e.target.value));
                          }
                        }}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-bold"
                      >
                        <optgroup label="HIJAU (1-16): PENGELUARAN INVENTARIS">
                          {allPengeluaranItems
                            .filter(
                              (m) =>
                                resolveKelompokItemPengeluaran(m.nama, m.kelompok) === 'INVENTARIS'
                            )
                            .map((m) => (
                              <option key={m.id} value={m.nama}>
                                {m.nomorUrut ? `${m.nomorUrut}. ` : ''}
                                {m.nama}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="ORANYE (17-24): PENGELUARAN BIASA">
                          {allPengeluaranItems
                            .filter(
                              (m) => resolveKelompokItemPengeluaran(m.nama, m.kelompok) === 'BIASA'
                            )
                            .map((m) => (
                              <option key={m.id} value={m.nama}>
                                {m.nomorUrut ? `${m.nomorUrut}. ` : ''}
                                {m.nama}
                              </option>
                            ))}
                        </optgroup>
                        <option value="__CUSTOM__">— Ketik Nama Item Lainnya —</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Nama Item Pengeluaran
                      </label>
                      <input
                        type="text"
                        value={kategoriBiaya}
                        onChange={(e) => setKategoriBiaya(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Arah Pencatatan (+/-)
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setArahMutasi('TAMBAH')}
                          className={`py-2 rounded-lg font-bold text-xs border cursor-pointer ${
                            arahMutasi === 'TAMBAH'
                              ? 'bg-zinc-900 text-white border-zinc-900'
                              : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                          }`}
                        >
                          + Tambah
                        </button>
                        <button
                          type="button"
                          onClick={() => setArahMutasi('KURANG')}
                          className={`py-2 rounded-lg font-bold text-xs border cursor-pointer ${
                            arahMutasi === 'KURANG'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
                          }`}
                        >
                          − Kurangi
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Kalkulator Qty x Harga Satuan Opsional + Nominal */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Qty (Opsional)
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={qtyPengeluaranInput}
                        onChange={(e) =>
                          handlePengeluaranQtyOrHargaChange(e.target.value, hargaSatuanPengeluaranInput)
                        }
                        placeholder="Misal: 2"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Satuan (Opsional)
                      </label>
                      <input
                        type="text"
                        value={satuanPengeluaranInput}
                        onChange={(e) => setSatuanPengeluaranInput(e.target.value)}
                        placeholder="LITER / PCS"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Harga Satuan (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={hargaSatuanPengeluaranInput}
                        onChange={(e) =>
                          handlePengeluaranQtyOrHargaChange(qtyPengeluaranInput, e.target.value)
                        }
                        placeholder="Opsional"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Total Nominal (Rp)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={nominalInput}
                        onChange={(e) => setNominalInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-900 rounded-lg bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Divisi</label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Rekening Sumber Dana
                      </label>
                      <RekeningColorPicker
                        accounts={activeRealAccounts}
                        value={rekeningSumber}
                        onChange={(val) => setRekeningSumber(val)}
                        compact
                        extraOptions={[
                          {
                            value: 'SINKRON',
                            code: 'SINKRON',
                            label: 'SINKRON (Non-Kas / Tanpa Potong Uang)',
                            subtitle: 'Penyesuaian pembukuan tanpa potong kas/bank',
                          },
                          ...(record.rekeningSumber === 'STOK_INTERNAL'
                            ? ([
                                {
                                  value: 'STOK_INTERNAL',
                                  code: 'STOK',
                                  label: 'STOK INTERNAL GUDANG',
                                  subtitle: 'Pemakaian stok barang gudang PT',
                                },
                              ] as RekeningExtraOption[])
                            : []),
                          ...(record.rekeningSumber === 'POTONG_LANGSUNG'
                            ? ([
                                {
                                  value: 'POTONG_LANGSUNG',
                                  code: 'POTONG',
                                  label: 'POTONG LANGSUNG CUSTOMER KE SOPIR (Non-Kas)',
                                  subtitle: 'Dibayar langsung oleh customer ke sopir',
                                },
                              ] as RekeningExtraOption[])
                            : []),
                          ...(record.idMitra || record.rekeningSumber === 'HUTANG_MITRA'
                            ? ([
                                {
                                  value: 'HUTANG_MITRA',
                                  code: 'TIT01',
                                  label: 'KASBON / HUTANG PT KE MITRA (TIT01)',
                                  subtitle: 'Masuk Hutang PT di Rekening Koran Mitra (Non-Kas)',
                                },
                              ] as RekeningExtraOption[])
                            : []),
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Oleh / Driver / Penerima
                      </label>
                      <input
                        type="text"
                        value={penerima}
                        onChange={(e) => setPenerima(e.target.value)}
                        placeholder="Nama sopir / petugas..."
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>

                  {(masters.inventarisList || []).length > 0 && (
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Tautkan ke Unit Master Inventaris PT (Opsional)
                      </label>
                      <select
                        value={idInventaris}
                        onChange={(e) => setIdInventaris(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        <option value="">— Tidak Ditautkan Spesifik —</option>
                        {(masters.inventarisList || []).map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.namaItem} ({inv.nomorPlat})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* =================================================================
                  SECTION C2: UANG MASUK (+) & BRILINK
              ================================================================= */}
              {jenis === 'UANG_MASUK' && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3.5">
                  {record?.noPenjualanHasilBumi && (() => {
                    const beratAwal = Number(record.beratMuatKg) || 0;
                    const tAkhir = Math.max(0, Number(tonaseAkhirUmInput) || 0);
                    const hPerKg = Math.max(0, Math.round(Number(hargaPerKgUmInput) || 0));
                    const susut =
                      tAkhir > 0 && beratAwal > 0
                        ? Math.round((beratAwal - tAkhir) * 100) / 100
                        : null;
                    const susutPct =
                      susut !== null && beratAwal > 0
                        ? Math.round((susut / beratAwal) * 10000) / 100
                        : null;
                    return (
                      <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-sky-950 dark:text-sky-200">
                          <span>
                            Ref Nota Muat Hasil Bumi: {record.noPenjualanHasilBumi}{' '}
                            {record.komoditasNama ? `(${record.komoditasNama})` : ''}
                          </span>
                          <span className="font-mono">
                            Muat Awal: {beratAwal.toLocaleString('id-ID')} Kg
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-sky-950 dark:text-sky-200 mb-1">
                              Tonase Akhir (Kg)
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              placeholder="Kosongkan jika belum ada"
                              value={tonaseAkhirUmInput}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTonaseAkhirUmInput(val);
                                const kg = Math.max(0, Number(val) || 0);
                                const hrg = Math.max(0, Math.round(Number(hargaPerKgUmInput) || 0));
                                if (kg > 0 && hrg > 0) {
                                  setNominalInput(String(Math.round(kg * hrg)));
                                }
                              }}
                              className="w-full px-2.5 py-1.5 border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 rounded-lg font-mono tabular-nums font-bold text-sky-950 dark:text-sky-200"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-sky-950 dark:text-sky-200 mb-1">
                              Harga Deal / Kg (Rp)
                            </label>
                            <input
                              type="number"
                              min="0"
                              placeholder="Harga per Kg"
                              value={hargaPerKgUmInput}
                              onChange={(e) => {
                                const val = e.target.value;
                                setHargaPerKgUmInput(val);
                                const hrg = Math.max(0, Math.round(Number(val) || 0));
                                const kg =
                                  Math.max(0, Number(tonaseAkhirUmInput) || 0) || beratAwal;
                                if (kg > 0 && hrg > 0) {
                                  setNominalInput(String(Math.round(kg * hrg)));
                                }
                              }}
                              className="w-full px-2.5 py-1.5 border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 rounded-lg font-mono tabular-nums font-bold text-emerald-900 dark:text-emerald-200"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-sky-950 dark:text-sky-200 mb-1">
                              Susut Perjalanan
                            </label>
                            <div
                              className={`px-2.5 py-1.5 rounded-lg border font-mono font-bold text-xs ${
                                susut === null
                                  ? 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-400'
                                  : susut > 0
                                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/80 text-amber-900 dark:text-amber-200'
                                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 text-emerald-900 dark:text-emerald-200'
                              }`}
                            >
                              {susut === null
                                ? 'Belum diisi'
                                : susut > 0
                                  ? `Susut -${susut.toLocaleString('id-ID')} Kg (${susutPct}%)`
                                  : susut < 0
                                    ? `Lebih +${Math.abs(susut).toLocaleString('id-ID')} Kg`
                                    : 'Pas 0 Kg'}
                            </div>
                          </div>
                        </div>
                        {hPerKg > 0 && (tAkhir > 0 || beratAwal > 0) && (
                          <div className="text-[11px] font-mono text-sky-900 dark:text-sky-200">
                            Kalkulasi: {(tAkhir > 0 ? tAkhir : beratAwal).toLocaleString('id-ID')} Kg ×{' '}
                            {formatRupiah(hPerKg)}/Kg ={' '}
                            <strong>
                              {formatRupiah(Math.round((tAkhir > 0 ? tAkhir : beratAwal) * hPerKg))}
                            </strong>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Kategori Uang Masuk
                      </label>
                      <input
                        type="text"
                        value={kategoriBiaya}
                        onChange={(e) => setKategoriBiaya(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-medium"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Divisi</label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Nominal Uang Masuk (Rp)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={nominalInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNominalInput(val);
                          if (record?.noPenjualanHasilBumi) {
                            const nom = Math.max(0, Math.round(Number(val) || 0));
                            const kg =
                              Math.max(0, Number(tonaseAkhirUmInput) || 0) ||
                              Number(record.beratMuatKg) ||
                              0;
                            if (kg > 0 && nom > 0) {
                              setHargaPerKgUmInput(String(Math.round(nom / kg)));
                            }
                          }
                        }}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-emerald-900 dark:text-emerald-200"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Metode Penerimaan
                      </label>
                      <select
                        value={metode}
                        onChange={(e) => setMetode(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        <option value="TUNAI">TUNAI (Masuk Kas Tunai KAS01)</option>
                        <option value="TRANSFER">TRANSFER BANK PT</option>
                        <option value="SINKRON">SINKRON (Non-Kas)</option>
                        {(record?.noPenjualanHasilBumi || metode === 'PIUTANG') && (
                          <option value="PIUTANG">
                            PIUTANG BUYER / MITRA (BON01 — Tempo / Belum Bayar)
                          </option>
                        )}
                      </select>
                    </div>
                    {metode === 'TRANSFER' && (
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Rekening Bank Tujuan (Masuk)
                        </label>
                        <RekeningColorPicker
                          accounts={activeBankAccounts}
                          value={rekeningTujuan}
                          onChange={(val) => setRekeningTujuan(val)}
                          compact
                          showQuickUtama={false}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {jenis === 'BRILINK' && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-slate-800 pb-2">
                    <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-slate-100">
                      <Landmark className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                      <span>Koreksi Transaksi BRILink (Admin &amp; Mutasi Pokok)</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Jenis Transaksi BRILink
                      </label>
                      <select
                        value={jenisBrilink}
                        onChange={(e) => setJenisBrilink(e.target.value as JenisTransaksiBrilink)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        <option value="TARIK_TUNAI">Uang Masuk (+) Adm Tarik Tunai</option>
                        <option value="TUKAR_CASH">Uang Keluar (-) Adm Tukar Cash PT</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Nominal Biaya Admin (Rp)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={nominalInput}
                        onChange={(e) => setNominalInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Nominal Dana Pokok (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={nominalPokokInput}
                        onChange={(e) => setNominalPokokInput(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Rekening Biaya Admin
                      </label>
                      <RekeningColorPicker
                        accounts={activeRealAccounts}
                        value={rekeningAdmin}
                        onChange={(val) => setRekeningAdmin(val)}
                        compact
                      />
                    </div>
                    {Number(nominalPokokInput) > 0 && (
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Rekening Bank Mutasi Pokok
                        </label>
                        <RekeningColorPicker
                          accounts={activeBankAccounts}
                          value={rekeningBank}
                          onChange={(val) => setRekeningBank(val)}
                          compact
                          showQuickUtama={false}
                        />
                      </div>
                    )}
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Divisi</label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* =================================================================
                  SECTION C3: UPAH HARIAN & PENGGAJIAN KARYAWAN
              ================================================================= */}
              {jenis === 'UPAH_HARIAN' && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-slate-800">
                    <div>
                      <span className="text-xs font-bold text-zinc-800 dark:text-slate-100">Rincian Upah &amp; Status Kehadiran</span>
                      {record?.idPayrollSettlement && (
                        <span className="ml-2 text-[10px] font-mono text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 px-1.5 py-0.5 rounded">
                          Slip: {record.idPayrollSettlement}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setItemKerja('LIBUR');
                        setKuantitiUpahInput('1');
                        setHargaSatuanUpahInput('0');
                        setUangMakanLemburInput('0');
                        setCatatanKerja('LIBUR');
                        setKeterangan('LIBUR');
                        setKetUpah('LUNAS');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-200 dark:border-sky-800/70 hover:border-sky-600 text-[11px] font-bold transition-colors cursor-pointer"
                      title="Otomatis ubah menjadi LIBUR (Rp 0) dan status LUNAS agar tidak terhitung BON"
                    >
                      Tandai Tidak Masuk / Libur (Rp 0 &amp; LUNAS)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Divisi Kerja</label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Item Pekerjaan</label>
                      <input
                        type="text"
                        value={itemKerja}
                        onChange={(e) => setItemKerja(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Kuantiti / Hari</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={kuantitiUpahInput}
                        onChange={(e) => {
                          const nextVal = sanitizeDecimalTypingEdit(e.target.value);
                          setKuantitiUpahInput(nextVal);
                          const qNext = Math.max(0, parseDecimalEdit(nextVal));
                          const hNow = Math.max(0, Number(hargaSatuanUpahInput) || 0);
                          const mNow = Math.max(0, Number(uangMakanLemburInput) || 0);
                          if (Math.round(qNext * hNow) + Math.round(mNow) === 0 && liveNominalBaru > 0) {
                            setKetUpah('LUNAS');
                          }
                        }}
                        placeholder="Contoh: 1 atau 1,5"
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Tarif Upah Satuan (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={hargaSatuanUpahInput}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setHargaSatuanUpahInput(nextVal);
                          const qNow = Math.max(0, parseDecimalEdit(kuantitiUpahInput));
                          const hNext = Math.max(0, Number(nextVal) || 0);
                          const mNow = Math.max(0, Number(uangMakanLemburInput) || 0);
                          if (Math.round(qNow * hNext) + Math.round(mNow) === 0 && liveNominalBaru > 0) {
                            setKetUpah('LUNAS');
                          }
                        }}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Uang Makan / Lembur (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={uangMakanLemburInput}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setUangMakanLemburInput(nextVal);
                          const qNow = Math.max(0, parseDecimalEdit(kuantitiUpahInput));
                          const hNow = Math.max(0, Number(hargaSatuanUpahInput) || 0);
                          const mNext = Math.max(0, Number(nextVal) || 0);
                          if (Math.round(qNow * hNow) + Math.round(mNext) === 0 && liveNominalBaru > 0) {
                            setKetUpah('LUNAS');
                          }
                        }}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                  </div>

                  {/* Status KET (BON vs LUNAS) */}
                  <div className="p-3 rounded-lg bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-2">
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200">
                      Status Pembayaran / KET (Rekap Gaji)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setKetUpah('BON')}
                        className={`px-3 py-2 rounded-lg border text-xs font-bold transition-all cursor-pointer text-left ${
                          ketUpah === 'BON'
                            ? 'bg-amber-500 text-zinc-950 border-amber-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-zinc-600 dark:text-slate-300 border-zinc-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                        }`}
                      >
                        <div>BON (Belum Cair)</div>
                        <div className={`text-[10px] font-normal mt-0.5 ${ketUpah === 'BON' ? 'text-zinc-900 dark:text-slate-100' : 'text-zinc-500 dark:text-slate-400'}`}>
                          Masuk akumulasi hak upah berjalan
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setKetUpah('LUNAS')}
                        className={`px-3 py-2 rounded-lg border text-xs font-bold transition-all cursor-pointer text-left ${
                          ketUpah === 'LUNAS'
                            ? 'bg-sky-600 text-white border-sky-700 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-zinc-600 dark:text-slate-300 border-zinc-300 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-sky-950/60'
                        }`}
                      >
                        <div>LUNAS (Sudah Cair / Libur Rp 0)</div>
                        <div className={`text-[10px] font-normal mt-0.5 ${ketUpah === 'LUNAS' ? 'text-sky-100' : 'text-zinc-500 dark:text-slate-400'}`}>
                          Tidak dihitung BON / sudah selesai
                        </div>
                      </button>
                    </div>
                    {liveNominalBaru === 0 && ketUpah === 'BON' && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-md px-2.5 py-1.5 font-medium">
                        Total upah bernilai Rp 0 namun status masih <strong>BON</strong>. Pilih <strong>LUNAS</strong> jika karyawan libur / tidak masuk agar tidak terhitung BON.
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Catatan Khusus Kerja</label>
                    <input
                      type="text"
                      value={catatanKerja}
                      onChange={(e) => setCatatanKerja(e.target.value)}
                      placeholder="e.g. MBL ARYA, SAKIT, LIBUR..."
                      className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {jenis === 'PENGGAJIAN' && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Divisi Pembayar</label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Periode Bulan</label>
                      <input
                        type="text"
                        value={periodeBulan}
                        onChange={(e) => setPeriodeBulan(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Gaji Pokok (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={gajiPokokInput}
                        onChange={(e) => setGajiPokokInput(e.target.value)}
                        className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Tunjangan (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={tunjanganInput}
                        onChange={(e) => setTunjanganInput(e.target.value)}
                        className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Bonus (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={bonusInput}
                        onChange={(e) => setBonusInput(e.target.value)}
                        className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Potong Bon (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={potonganKasbonInput}
                        onChange={(e) => setPotonganKasbonInput(e.target.value)}
                        className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Rekening Sumber Pencairan Gaji</label>
                    <RekeningColorPicker
                      accounts={activeRealAccounts}
                      value={rekeningSumber}
                      onChange={(val) => setRekeningSumber(val)}
                      compact
                    />
                  </div>
                </div>
              )}

              {/* =================================================================
                  SECTION D: NOMINAL TUNGGAL (KASBON, BAYAR BON, TITIPAN, TRANSFER, DANA MITRA)
              ================================================================= */}
              {(jenis === 'KASBON_UANG' ||
                jenis === 'BAYAR_BON' ||
                jenis === 'PENCAIRAN_TITIPAN' ||
                jenis === 'TRANSFER_REKENING' ||
                isNonPhysicalHasilBumi) && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3.5">
                  {jenis === 'TRANSFER_REKENING' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Rekening Sumber (Keluar)</label>
                        <RekeningColorPicker
                          accounts={activeRealAccounts}
                          value={rekeningSumber}
                          onChange={(val) => setRekeningSumber(val)}
                          compact
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Rekening Tujuan (Masuk)</label>
                        <RekeningColorPicker
                          accounts={activeRealAccounts}
                          value={rekeningTujuan}
                          onChange={(val) => setRekeningTujuan(val)}
                          compact
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                      Nominal Transaksi (Rp)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={nominalInput}
                      onChange={(e) => setNominalInput(e.target.value)}
                      className="w-full px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono tabular-nums text-sm font-bold text-zinc-900 dark:text-slate-100"
                    />
                  </div>

                  {jenis === 'KASBON_UANG' && Boolean(record.isNotaLalu || record.rekeningSumber === 'BON01') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nomor Nota Fisik Lalu</label>
                        <input
                          type="text"
                          value={noNotaLalu}
                          onChange={(e) => setNoNotaLalu(e.target.value)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Rincian Barang Nota Lalu</label>
                        <input
                          type="text"
                          value={rincianBarangNotaLalu}
                          onChange={(e) => setRincianBarangNotaLalu(e.target.value)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* =================================================================
                  SECTION E: METODE PEMBAYARAN & REKENING KAS/BANK
              ================================================================= */}
              {((jenis === 'PEMBELIAN_HASIL_BUMI' && !isNonPhysicalHasilBumi && !isBelumPutusHarga) ||
                jenis === 'PENJUALAN_HASIL_BUMI' ||
                jenis === 'PEMBELIAN_BARANG' ||
                jenis === 'PENJUALAN' ||
                (jenis === 'KASBON_UANG' && !record.isNotaLalu && record.rekeningSumber !== 'BON01') ||
                (jenis === 'BAYAR_BON' &&
                  record.metode !== 'KOMPENSASI_TITIP' &&
                  record.metode !== 'POTONG_GAJI' &&
                  !record.isKompensasiTitipan &&
                  !record.isPotongGaji) ||
                (jenis === 'PENCAIRAN_TITIPAN' &&
                  record.metodePembayaran !== 'KOMPENSASI_BON' &&
                  !record.isKompensasiBon)) && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-3">
                  <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-slate-100">
                    <Wallet className="w-4 h-4 text-zinc-700 dark:text-slate-200" />
                    <span>Metode Pembayaran &amp; Rekening</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Metode Bayar / Pembukuan</label>
                      <select
                        value={metode}
                        onChange={(e) => setMetode(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        <option value="TUNAI">TUNAI (Kas Tunai KAS01)</option>
                        <option value="TRANSFER">TRANSFER BANK</option>
                        <option value="SINKRON">SINKRON (Buku Seimbang Non-Kas / Potong Saldo Internal)</option>
                        {jenis === 'PEMBELIAN_HASIL_BUMI' && (
                          <option value="TITIP">TITIP DANA PETANI (TIT01)</option>
                        )}
                        {jenis === 'PENJUALAN_HASIL_BUMI' && (
                          <>
                            <option value="PIUTANG">PIUTANG DAGANG (BON01)</option>
                            <option value="BELUM_PUTUS_HARGA">BELUM PUTUS HARGA</option>
                          </>
                        )}
                        {jenis === 'PEMBELIAN_BARANG' && (
                          <option value="HUTANG">HUTANG SUPPLIER (TIT01)</option>
                        )}
                        {jenis === 'PENJUALAN' && (
                          <>
                            <option value="KASBON">KASBON MITRA (BON01)</option>
                            <option value="PEMAKAIAN_PENGELUARAN">LARI KE PENGELUARAN (Misal Solar)</option>
                            <option value="INTERNAL_PT">KEBUTUHAN INTERNAL PT (Rp 0)</option>
                          </>
                        )}
                      </select>
                    </div>

                    {metode === 'TRANSFER' && (
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          {jenis === 'PENJUALAN' ||
                          jenis === 'PENJUALAN_HASIL_BUMI' ||
                          jenis === 'BAYAR_BON'
                            ? 'Rekening Bank Tujuan Uang Riil (Masuk)'
                            : 'Rekening Bank Sumber Uang Riil (Keluar)'}
                        </label>
                        <RekeningColorPicker
                          accounts={activeBankAccounts}
                          value={
                            jenis === 'PENJUALAN' ||
                            jenis === 'PENJUALAN_HASIL_BUMI' ||
                            jenis === 'BAYAR_BON'
                              ? rekeningTujuan
                              : rekeningSumber
                          }
                          onChange={(val) => {
                            if (
                              jenis === 'PENJUALAN' ||
                              jenis === 'PENJUALAN_HASIL_BUMI' ||
                              jenis === 'BAYAR_BON'
                            ) {
                              setRekeningTujuan(val);
                            } else {
                              setRekeningSumber(val);
                            }
                          }}
                          compact
                          showQuickUtama={false}
                        />
                      </div>
                    )}

                    {jenis === 'PENJUALAN' && metode === 'PEMAKAIAN_PENGELUARAN' && (
                      <div>
                        <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                          Item Pengeluaran Tujuan
                        </label>
                        <select
                          value={kategoriBiaya}
                          onChange={(e) => setKategoriBiaya(e.target.value)}
                          className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                        >
                          {allPengeluaranItems.map((m) => (
                            <option key={m.id} value={m.nama}>
                              {m.nomorUrut ? `${m.nomorUrut}. ` : ''}
                              {m.nama}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {(jenis === 'PENJUALAN' ||
                    jenis === 'PENJUALAN_HASIL_BUMI' ||
                    jenis === 'PEMBELIAN_BARANG' ||
                    jenis === 'PEMBELIAN_HASIL_BUMI') && (
                    <div className="pt-2 border-t border-zinc-100 dark:border-slate-800">
                      <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                        Divisi Usaha Terkait
                      </label>
                      <select
                        value={divisi}
                        onChange={(e) => setDivisi(e.target.value)}
                        className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                      >
                        {allDivisiOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {jenis === 'PEMBELIAN_HASIL_BUMI' && (isNonPhysicalHasilBumi || isBelumPutusHarga) && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 space-y-2">
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Divisi Usaha Terkait
                  </label>
                  <select
                    value={divisi}
                    onChange={(e) => setDivisi(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 font-semibold"
                  >
                    {allDivisiOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Keterangan / Catatan */}
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  {jenis === 'UPAH_HARIAN'
                    ? 'Uraian Keterangan Pekerjaan (Tampil di Keterangan / Catatan)'
                    : 'Keterangan / Catatan Transaksi'}
                </label>
                <textarea
                  rows={2}
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Tambahkan catatan koreksi atau keterangan transaksi..."
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {/* Inline Konfirmasi Hapus Transaksi */}
            {confirmDeleteOpen && (
              <div className="px-5 py-3.5 bg-rose-50 dark:bg-rose-950/40 border-t border-rose-200 dark:border-rose-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-bold text-rose-900 dark:text-rose-200">
                    Hapus permanen transaksi <span className="font-mono">{resolvedId || transactionId}</span>?
                  </div>
                  <p className="text-[11px] text-rose-800 dark:text-rose-300">
                    Seluruh mutasi saldo kas/bank, stok gudang, serta piutang/titipan mitra terkait akan dikembalikan otomatis.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-700/80 bg-white dark:bg-slate-900 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-900 dark:text-rose-200 font-semibold text-xs cursor-pointer"
                  >
                    Batal Hapus
                  </button>
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={async () => {
                      const targetId = resolvedId || transactionId || '';
                      if (!targetId) return;
                      setDeleting(true);
                      setSaveError('');
                      try {
                        await api.deleteTransactionUniversal(targetId, jenis || jenisHint);
                        window.dispatchEvent(new CustomEvent('erp:data-updated'));
                        onSuccess();
                        onClose();
                      } catch (err: any) {
                        setSaveError(err.message || 'Gagal menghapus transaksi');
                        setConfirmDeleteOpen(false);
                      } finally {
                        setDeleting(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="px-5 py-3.5 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setConfirmDeleteOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white font-bold text-xs transition-colors disabled:opacity-50 cursor-pointer"
                  title="Hapus transaksi ini dan kembalikan mutasi saldo/stok otomatis"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Transaksi</span>
                </button>
                <span className="hidden md:inline text-[11px] text-zinc-500 dark:text-slate-400">
                  Perubahan/penghapusan otomatis menyinkronkan stok, rekening mitra &amp; saldo kas/bank.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 ml-auto">
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200 font-semibold text-xs cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || deleting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
};
