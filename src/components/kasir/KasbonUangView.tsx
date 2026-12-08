import React, { useState, useEffect, useCallback } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import {
  HandCoins,
  CheckCircle2,
  AlertCircle,
  Info,
  Landmark,
  History,
  FileText,
  ShoppingBag,
  Wheat,
  Camera,
  Eye,
  Printer,
  Sparkles,
  Search,
  Trash2,
  Pencil,
  PiggyBank,
  Wallet,
  ShieldCheck,
} from 'lucide-react';
import {
  Mitra,
  MitraTitipGajiStatus,
  Rekening,
  TransaksiKasbonUang,
  TransaksiPencairanTitipan,
} from '../../server/types.ts';
import {
  formatRupiah,
  formatTanggalIndo,
  getWIBTodayString,
  dmyToIsoInput,
  normalizeDateToDmy,
} from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { FotoNotaPreviewModal } from '../common/FotoNotaPreviewModal.tsx';
import { ModalBersihkanNotaLalu } from '../common/ModalBersihkanNotaLalu.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import { SearchableMitraSelect } from '../common/SearchableMitraSelect.tsx';

interface Props {
  mitraList: Mitra[];
  rekeningList: Rekening[];
  kasbonUangList: TransaksiKasbonUang[];
  onSuccess: (receipt: ReceiptData) => void;
  onRefresh: () => void;
}

export const KasbonUangView: React.FC<Props> = ({
  mitraList,
  rekeningList,
  kasbonUangList,
  onSuccess,
  onRefresh,
}) => {
  const activeMitras = mitraList.filter((m) => m.status === 'AKTIF');
  const availableBanks = rekeningList.filter(
    (r) => !r.isVirtual && r.kode !== 'KAS01' && r.status === 'AKTIF'
  );
  const kas01 = rekeningList.find((r) => r.kode === 'KAS01');

  // Main UI Mode Switcher
  const [activeFormMode, setActiveFormMode] = useState<'KASBON_BARU' | 'NOTA_LALU'>('KASBON_BARU');

  // Common Mitra selection
  const [selectedMitraId, setSelectedMitraId] = useState<string>(activeMitras[0]?.id || '');
  const [mitraCategoryFilter, setMitraCategoryFilter] = useState<'ALL' | 'MITRA' | 'KARYAWAN'>('ALL');
  const [modalBersihkanNotaOpen, setModalBersihkanNotaOpen] = useState(false);

  // State: Kasbon Uang Baru
  const [metode, setMetode] = useState<'TUNAI' | 'TRANSFER' | 'SINKRON'>('TUNAI');
  const [rekeningSumber, setRekeningSumber] = useState<string>('BNI01');
  const [nominalInput, setNominalInput] = useState<string>('');
  const [tanggalKasbon, setTanggalKasbon] = useState<string>(dmyToIsoInput());
  const [keterangan, setKeterangan] = useState<string>('');
  const [fotoKasbonBaru, setFotoKasbonBaru] = useState<string>('');

  // State: Input Saldo Nota Lalu (Piutang Barang / Titip Uang Manual)
  const [subTipeNotaLalu, setSubTipeNotaLalu] = useState<'PIUTANG_BARANG_NOTA_LALU' | 'TITIP_UANG_NOTA_LALU'>(
    'PIUTANG_BARANG_NOTA_LALU'
  );
  const [nominalNotaLaluInput, setNominalNotaLaluInput] = useState<string>('');
  const [noNotaLalu, setNoNotaLalu] = useState<string>('');
  const [tanggalNotaLalu, setTanggalNotaLalu] = useState<string>(dmyToIsoInput());
  const [rincianBarangNotaLalu, setRincianBarangNotaLalu] = useState<string>('');
  const [keteranganNotaLalu, setKeteranganNotaLalu] = useState<string>('');
  const [fotoNotaLalu, setFotoNotaLalu] = useState<string>('');
  const [isNotaNgunci, setIsNotaNgunci] = useState<boolean>(false);
  const [catatanNgunci, setCatatanNgunci] = useState<string>('');

  // History Tab Filter
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'NOTA_LALU' | 'KASBON_BARU'>('ALL');
  const [historySearch, setHistorySearch] = useState<string>('');

  // Modals
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmDuplicateOverride, setConfirmDuplicateOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [editTxId, setEditTxId] = useState<string | null>(null);

  // Photo Lightbox Modal
  const [previewPhoto, setPreviewPhoto] = useState<{
    imageUrl: string;
    title: string;
    nomorBukti?: string;
    namaMitra?: string;
    tanggal?: string;
    nominalText?: string;
    keterangan?: string;
  } | null>(null);

  // State: Cek Saldo Titip Gaji Karyawan sebelum Kasbon / Piutang Uang
  const [titipGajiStatus, setTitipGajiStatus] = useState<MitraTitipGajiStatus | null>(null);
  const [loadingTitipStatus, setLoadingTitipStatus] = useState(false);
  const [opsiPencairanKaryawan, setOpsiPencairanKaryawan] = useState<
    'AMBIL_TITIP_GAJI' | 'PIUTANG_KASBON' | 'GABUNGAN_TITIP_DAN_PIUTANG'
  >('PIUTANG_KASBON');

  const nominal = Number(nominalInput) || 0;
  const nominalNotaLalu = Number(nominalNotaLaluInput) || 0;
  const selectedMitra = activeMitras.find((m) => m.id === selectedMitraId);

  const loadTitipGajiStatus = useCallback(async (mitraId: string) => {
    if (!mitraId) {
      setTitipGajiStatus(null);
      setOpsiPencairanKaryawan('PIUTANG_KASBON');
      return;
    }
    setLoadingTitipStatus(true);
    try {
      const status = await api.getMitraTitipGajiStatus(mitraId);
      setTitipGajiStatus(status);
      if (status && status.saldoTitipGaji > 0) {
        setOpsiPencairanKaryawan('AMBIL_TITIP_GAJI');
      } else {
        setOpsiPencairanKaryawan('PIUTANG_KASBON');
      }
    } catch {
      setTitipGajiStatus(null);
      setOpsiPencairanKaryawan('PIUTANG_KASBON');
    } finally {
      setLoadingTitipStatus(false);
    }
  }, []);

  useEffect(() => {
    loadTitipGajiStatus(selectedMitraId);
  }, [selectedMitraId, loadTitipGajiStatus]);

  const saldoTitipGajiTersedia = Math.max(0, titipGajiStatus?.saldoTitipGaji || 0);
  const hasTitipGajiTersedia = saldoTitipGajiTersedia > 0;
  const effectiveOpsiPencairan: 'AMBIL_TITIP_GAJI' | 'PIUTANG_KASBON' | 'GABUNGAN_TITIP_DAN_PIUTANG' =
    hasTitipGajiTersedia ? opsiPencairanKaryawan : 'PIUTANG_KASBON';
  const isAmbilTitipGajiOverflow =
    effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI' && nominal > saldoTitipGajiTersedia;
  const nominalDariTitipGaji =
    effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
      ? Math.min(nominal, saldoTitipGajiTersedia)
      : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
      ? Math.min(nominal, saldoTitipGajiTersedia)
      : 0;
  const nominalJadiPiutang =
    effectiveOpsiPencairan === 'PIUTANG_KASBON'
      ? nominal
      : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
      ? Math.max(0, nominal - saldoTitipGajiTersedia)
      : 0;

  // Check live balance of chosen source account for Kasbon Baru
  const activeSourceAccount =
    metode === 'SINKRON'
      ? undefined
      : metode === 'TUNAI'
      ? kas01
      : availableBanks.find((b) => b.kode === rekeningSumber);
  const isSourceAnakPerusahaan = Boolean(
    activeSourceAccount &&
      (activeSourceAccount.isAnakPerusahaan ||
        activeSourceAccount.kategori === 'ANAK_PERUSAHAAN' ||
        activeSourceAccount.kode === 'REK-DPPARABO')
  );
  const isBalanceSufficient =
    metode === 'SINKRON'
      ? true
      : activeSourceAccount
      ? isSourceAnakPerusahaan
        ? true
        : activeSourceAccount.saldoSaatIni >= nominal
      : false;

  const parseDmyToMs = (dmy?: string): number => {
    const norm = normalizeDateToDmy(dmy || '');
    const p = norm.split('/');
    if (p.length < 3) return 0;
    return new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0])).getTime();
  };

  // Deteksi potensi input kasbon duplikat: mitra sama + nominal sama dalam rentang ±7 hari
  const suspectedDuplicateKasbons =
    nominal > 0 && selectedMitraId && effectiveOpsiPencairan !== 'AMBIL_TITIP_GAJI'
      ? kasbonUangList.filter((k) => {
          if (k.isNotaLalu) return false;
          if (k.idMitra !== selectedMitraId) return false;
          if (Math.round(Number(k.nominal) || 0) !== Math.round(nominal)) return false;
          const targetMs = parseDmyToMs(tanggalKasbon);
          const existingMs = parseDmyToMs(k.tanggal);
          if (!targetMs || !existingMs) return true;
          const diffDays = Math.abs(targetMs - existingMs) / (1000 * 60 * 60 * 24);
          return diffDays <= 7;
        })
      : [];

  useEffect(() => {
    setConfirmDuplicateOverride(false);
  }, [selectedMitraId, nominalInput, tanggalKasbon, showConfirmModal]);

  // Process standard Kasbon Uang Baru OR Pengambilan Titip Gaji Karyawan (or Gabungan)
  const handleProcessSubmitKasbonBaru = async () => {
    if (submitting) return;
    setErrorMsg('');
    if (suspectedDuplicateKasbons.length > 0 && !confirmDuplicateOverride) {
      setErrorMsg('Centang konfirmasi anti-duplikat terlebih dahulu sebelum menyimpan kasbon dengan nominal sama.');
      return;
    }
    if (nominal <= 0) {
      setErrorMsg('Nominal uang harus lebih dari Rp 0');
      return;
    }

    if (effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI' && nominal > saldoTitipGajiTersedia) {
      setErrorMsg(
        `Nominal pengambilan (${formatRupiah(nominal)}) melebihi Saldo Titip Gaji tersedia (${formatRupiah(
          saldoTitipGajiTersedia
        )}). Sesuaikan nominal atau pilih opsi Gabungan / Piutang Uang.`
      );
      return;
    }

    if (metode !== 'SINKRON') {
      if (!activeSourceAccount) {
        setErrorMsg('Rekening sumber pengeluaran tidak valid');
        return;
      }

      if (!isSourceAnakPerusahaan && activeSourceAccount.saldoSaatIni < nominal) {
        setErrorMsg(
          `Saldo ${activeSourceAccount.nama} (${activeSourceAccount.kode}) tidak mencukupi! Saldo: ${formatRupiah(
            activeSourceAccount.saldoSaatIni
          )}, Nominal: ${formatRupiah(nominal)}`
        );
        return;
      }
    }

    const rekSumberKode =
      metode === 'SINKRON'
        ? 'SINKRON'
        : metode === 'TRANSFER'
        ? rekeningSumber
        : activeSourceAccount?.kode || 'KAS01';

    setSubmitting(true);
    try {
      // CASE 1: AMBIL / TARIK TITIP GAJI (tidak menambah piutang / kasbon)
      if (effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI') {
        const resTitip: TransaksiPencairanTitipan = await api.cairkanTitipan({
          idMitra: selectedMitraId,
          nominal,
          rekeningSumber: rekSumberKode,
          metode,
          tanggal: normalizeDateToDmy(tanggalKasbon),
          potongBonOtomatis: false,
          sumberPencairan: 'TITIP_GAJI',
          keterangan:
            keterangan.trim() ||
            `Pengambilan Titip Gaji Karyawan ${selectedMitra?.nama || ''} (${metode} via ${rekSumberKode})`,
          fotoBukti: fotoKasbonBaru || undefined,
          attachment_url: fotoKasbonBaru || undefined,
        });

        setShowConfirmModal(false);
        setNominalInput('');
        setKeterangan('');
        onRefresh();
        loadTitipGajiStatus(selectedMitraId);

        const receipt: ReceiptData = {
          title: 'BUKTI PENGAMBILAN TITIP GAJI KARYAWAN',
          subtitle: 'Penarikan Saldo Titipan Gaji (Bukan Piutang / Kasbon)',
          nomorTransaksi: resTitip?.idPencairan || `PCT-${Date.now().toString().slice(-4)}`,
          tanggal: resTitip?.tanggal || normalizeDateToDmy(tanggalKasbon),
          jam: resTitip?.jam || '00:00:00',
          mitra: resTitip?.namaMitra || selectedMitra?.nama || 'Karyawan',
          rekening: resTitip?.rekeningSumber || rekSumberKode,
          kategori: 'CAIRKAN_TITIPAN',
          fotoNota: resTitip?.fotoBukti || fotoKasbonBaru || undefined,
          detailRows: [
            { label: 'Karyawan Penerima', value: resTitip?.namaMitra || selectedMitra?.nama || '-' },
            { label: 'Jenis Transaksi', value: 'AMBIL TITIP GAJI (BUKAN PIUTANG)', highlight: true },
            { label: 'Saldo Titip Gaji Awal', value: resTitip?.saldoTitipanSebelum ?? saldoTitipGajiTersedia },
            { label: 'Sisa Titip Gaji Setelahnya', value: resTitip?.saldoTitipanSisa ?? Math.max(0, saldoTitipGajiTersedia - nominal) },
            { label: 'Metode / Rekening', value: metode === 'SINKRON' ? 'SINKRON (Non-Kas)' : `${metode} via ${rekSumberKode}` },
            { label: 'Nominal Titip Gaji Diambil', value: resTitip?.nominalPencairan ?? nominal, isTotal: true },
          ],
          catatan: resTitip?.keterangan || keterangan,
          kasir: 'Kasir Wijaya Agro',
        };

        setFotoKasbonBaru('');
        try {
          onSuccess(receipt);
        } catch (err) {
          console.warn('onSuccess callback error in KasbonUangView:', err);
        }
        return;
      }

      // CASE 2: GABUNGAN (Tarik semua Titip Gaji + sisanya catat Piutang / Kasbon Uang)
      if (effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG' && nominalDariTitipGaji > 0 && nominalJadiPiutang > 0) {
        const resTitip: TransaksiPencairanTitipan = await api.cairkanTitipan({
          idMitra: selectedMitraId,
          nominal: nominalDariTitipGaji,
          rekeningSumber: rekSumberKode,
          metode,
          tanggal: normalizeDateToDmy(tanggalKasbon),
          potongBonOtomatis: false,
          sumberPencairan: 'TITIP_GAJI',
          keterangan:
            keterangan.trim()
              ? `${keterangan.trim()} (Tarik Titip Gaji ${formatRupiah(nominalDariTitipGaji)})`
              : `Pengambilan Titip Gaji Karyawan ${selectedMitra?.nama || ''} (Gabungan dgn Kasbon)`,
          fotoBukti: fotoKasbonBaru || undefined,
          attachment_url: fotoKasbonBaru || undefined,
        });

        const resKasbon: TransaksiKasbonUang = await api.processKasbonUang({
          idMitra: selectedMitraId,
          metode,
          rekeningSumber:
            metode === 'SINKRON'
              ? 'SINKRON'
              : metode === 'TRANSFER'
              ? rekeningSumber
              : undefined,
          nominal: nominalJadiPiutang,
          tanggal: tanggalKasbon,
          keterangan:
            keterangan.trim()
              ? `${keterangan.trim()} (Sisa Kekurangan jadi Piutang Kasbon)`
              : `Kasbon Uang (Selisih setelah tarik penuh Titip Gaji ${formatRupiah(nominalDariTitipGaji)})`,
          fotoNota: fotoKasbonBaru || undefined,
        });

        setShowConfirmModal(false);
        setNominalInput('');
        setKeterangan('');
        onRefresh();
        loadTitipGajiStatus(selectedMitraId);

        const receipt: ReceiptData = {
          title: 'BUKTI AMBIL TITIP GAJI + KASBON UANG',
          subtitle: 'Penarikan Penuh Titip Gaji & Pencatatan Sisa sebagai Piutang',
          nomorTransaksi: `${resTitip.idPencairan} / ${resKasbon.idTransaksi}`,
          tanggal: resKasbon?.tanggal || normalizeDateToDmy(tanggalKasbon),
          jam: resKasbon?.jam || '00:00:00',
          mitra: selectedMitra?.nama || 'Karyawan',
          rekening: rekSumberKode,
          kategori: 'KASBON_UANG',
          fotoNota: fotoKasbonBaru || undefined,
          detailRows: [
            { label: 'Karyawan Penerima', value: selectedMitra?.nama || '-' },
            { label: '1. Tarik Titip Gaji (Lunas)', value: nominalDariTitipGaji },
            { label: 'Sisa Titip Gaji Setelahnya', value: 0 },
            { label: '2. Dicatat Piutang / Kasbon', value: nominalJadiPiutang, highlight: true },
            { label: 'Metode / Rekening', value: metode === 'SINKRON' ? 'SINKRON (Non-Kas)' : `${metode} via ${rekSumberKode}` },
            { label: 'Total Uang Diterima', value: nominal, isTotal: true },
          ],
          catatan: keterangan || 'Gabungan Penarikan Titip Gaji + Kasbon Uang',
          kasir: 'Kasir Wijaya Agro',
        };

        setFotoKasbonBaru('');
        try {
          onSuccess(receipt);
        } catch (err) {
          console.warn('onSuccess callback error in KasbonUangView:', err);
        }
        return;
      }

      // CASE 3: STANDAR PIUTANG / KASBON UANG (BON01)
      const result: TransaksiKasbonUang = await api.processKasbonUang({
        idMitra: selectedMitraId,
        metode,
        rekeningSumber:
          metode === 'SINKRON'
            ? 'SINKRON'
            : metode === 'TRANSFER'
            ? rekeningSumber
            : undefined,
        nominal,
        tanggal: tanggalKasbon,
        keterangan,
        fotoNota: fotoKasbonBaru || undefined,
      });

      setShowConfirmModal(false);
      setNominalInput('');
      setKeterangan('');
      onRefresh();
      loadTitipGajiStatus(selectedMitraId);

      const receipt: ReceiptData = {
        title: 'BUKTI PENGELUARAN KASBON UANG',
        subtitle: 'Pemberian Pinjaman Dana Tunai / Kasbon ke Mitra',
        nomorTransaksi: result?.idTransaksi || `KBU-${Date.now().toString().slice(-4)}`,
        tanggal: result?.tanggal || normalizeDateToDmy(tanggalKasbon),
        jam: result?.jam || '00:00:00',
        mitra: result?.namaMitra || 'Mitra',
        rekening: result?.rekeningSumber || (metode === 'SINKRON' ? 'SINKRON' : rekeningSumber),
        kategori: 'KASBON_UANG',
        fotoNota: result?.fotoNota || fotoKasbonBaru || undefined,
        detailRows: [
          { label: 'Penerima Kasbon', value: result?.namaMitra || 'Mitra' },
          { label: 'Jenis Transaksi', value: 'KASBON UANG' },
          { label: 'Metode Pengeluaran', value: result?.metode || metode },
          {
            label: 'Rekening Sumber Dana',
            value:
              metode === 'SINKRON'
                ? 'SINKRON (Non-Kas / Rp 0 Uang Keluar)'
                : `${result?.rekeningSumber || rekeningSumber} (${activeSourceAccount?.nama || ''})`,
          },
          { label: 'Status Pinjaman', value: result?.status || 'BELUM_LUNAS', highlight: true },
          ...(hasTitipGajiTersedia
            ? [{ label: 'Saldo Titip Gaji (Tetap Utuh)', value: saldoTitipGajiTersedia }]
            : []),
          { label: 'Lampiran Foto Nota', value: (result?.fotoNota || fotoKasbonBaru) ? '✅ Tersimpan' : 'Tidak Ada' },
          { label: 'Nominal Kasbon Uang', value: result?.nominal ?? nominal, isTotal: true },
        ],
        catatan: result?.keterangan || keterangan,
        kasir: 'Kasir Wijaya Agro',
      };

      setFotoKasbonBaru('');
      try {
        onSuccess(receipt);
      } catch (err) {
        console.warn('onSuccess callback error in KasbonUangView:', err);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses transaksi');
    } finally {
      setSubmitting(false);
    }
  };

  // Process Input Nota Lalu (Piutang Barang / Titip Uang Manual)
  const handleProcessSubmitNotaLalu = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedMitraId) {
      setErrorMsg('Pilih mitra / customer / anak buah terlebih dahulu');
      return;
    }

    if (nominalNotaLalu <= 0) {
      setErrorMsg('Nominal nota lalu harus lebih dari Rp 0');
      return;
    }

    setSubmitting(true);
    try {
      const cleanNoNota = noNotaLalu.trim() || `NL-${Date.now().toString().slice(-4)}`;
      const defaultKet =
        subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
          ? `Nota Lalu (Piutang Bon Barang): ${rincianBarangNotaLalu ? rincianBarangNotaLalu.trim() : 'Bon Barang Bertahun-Tahun Lalu'}`
          : `Nota Lalu (Titipan Uang / Hasil Panen): ${rincianBarangNotaLalu ? rincianBarangNotaLalu.trim() : 'Saldo Titip Panen Belum Diambil'}`;

      const isNgunciEffective = subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU' && isNotaNgunci;
      const formattedTglNotaLalu = normalizeDateToDmy(tanggalNotaLalu);
      const res = await api.processInputNotaLalu({
        idMitra: selectedMitraId,
        tipe: subTipeNotaLalu,
        nominal: nominalNotaLalu,
        tanggalNotaLalu: formattedTglNotaLalu,
        noNotaLalu: cleanNoNota,
        rincianBarang: rincianBarangNotaLalu.trim() || undefined,
        fotoNota: fotoNotaLalu || undefined,
        keterangan: keteranganNotaLalu.trim() || defaultKet,
        isNotaNgunci: isNgunciEffective,
        catatanNgunci: isNgunciEffective ? catatanNgunci.trim() || undefined : undefined,
      });

      setNominalNotaLaluInput('');
      setNoNotaLalu('');
      setRincianBarangNotaLalu('');
      setKeteranganNotaLalu('');
      setFotoNotaLalu('');
      setCatatanNgunci('');
      onRefresh();

      const receipt: ReceiptData = {
        title:
          subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
            ? 'BUKTI KONVERSI NOTA LALU (PIUTANG BARANG)'
            : 'BUKTI PENCATATAN NOTA LALU (TITIP UANG / PANEN)',
        subtitle: 'Pencatatan Dokumen Fisik Manual Masa Lalu Sebagai Saldo Awal Sistem',
        nomorTransaksi: res?.record?.idTransaksi || res?.record?.noPembelian || cleanNoNota,
        tanggal: res?.record?.tanggalNotaLalu || res?.record?.tanggal || formattedTglNotaLalu,
        jam: res?.record?.jam || '00:00:00',
        mitra: res?.mitraNama || 'Mitra',
        rekening: subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU' ? 'BON01 (Virtual Piutang)' : 'TIT01 (Virtual Titip)',
        kategori: subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU' ? 'KASBON_UANG' : 'PEMBELIAN_HASIL_BUMI',
        fotoNota: fotoNotaLalu || undefined,
        detailRows: [
          { label: 'Pihak Mitra / Anak Buah', value: res?.mitraNama || 'Mitra' },
          { label: 'No. Dokumen / Nota Manual', value: cleanNoNota },
          { label: 'Tanggal Nota Fisik', value: formattedTglNotaLalu },
          {
            label: 'Tipe Konversi',
            value:
              subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                ? 'Piutang Bon Barang Masuk ke Kasbon Uang'
                : 'Titip Uang Masuk ke Kewajiban Titipan PT',
            highlight: true,
          },
          {
            label: 'Rincian Barang / Komoditas',
            value: rincianBarangNotaLalu || 'Rekapan Bon Barang Bertahun-Tahun Lalu',
          },
          { label: 'Dasar Penguat Foto Fisik', value: fotoNotaLalu ? '✅ Foto Nota Manual Tersimpan' : 'Tidak Dilampirkan' },
          { label: 'Total Nominal Nota Lalu', value: nominalNotaLalu, isTotal: true },
        ],
        catatan: keteranganNotaLalu || defaultKet,
        kasir: 'Kasir Wijaya Agro',
      };

      // Reset fields
      setNoNotaLalu('');
      setRincianBarangNotaLalu('');
      setKeteranganNotaLalu('');
      setFotoNotaLalu('');

      try {
        onSuccess(receipt);
      } catch (err) {
        console.warn('onSuccess callback error in KasbonUangView:', err);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memproses input nota lalu');
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered history list
  const filteredHistory = kasbonUangList.filter((item) => {
    if (historyFilter === 'NOTA_LALU' && !item.isNotaLalu) return false;
    if (historyFilter === 'KASBON_BARU' && item.isNotaLalu) return false;
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      const matchName = item.namaMitra.toLowerCase().includes(q);
      const matchId = item.idTransaksi.toLowerCase().includes(q);
      const matchKet = (item.keterangan || '').toLowerCase().includes(q);
      const matchNoNota = (item.noNotaLalu || '').toLowerCase().includes(q);
      if (!matchName && !matchId && !matchKet && !matchNoNota) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Title Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">Kasir Kasbon Uang &amp; Saldo Nota Lalu</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300">
              MODUL KEUANGAN
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
            Pengeluaran kasbon operasional berjalan dan pencatatan bon barang manual masa lalu (Nota Lalu) dengan bukti capture foto fisik
          </p>
        </div>

        {/* Form Mode Tabs Switcher */}
        <div className="flex items-center bg-zinc-100 dark:bg-slate-800 p-1 rounded-xl border border-zinc-200 dark:border-slate-700/80">
          <button
            type="button"
            onClick={() => {
              setActiveFormMode('KASBON_BARU');
              setErrorMsg('');
            }}
            className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeFormMode === 'KASBON_BARU'
                ? 'bg-rose-700 text-white shadow-xs'
                : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
            }`}
          >
            <HandCoins className="w-4 h-4" />
            <span>Kasbon Uang Baru</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveFormMode('NOTA_LALU');
              setErrorMsg('');
            }}
            className={`flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeFormMode === 'NOTA_LALU'
                ? 'bg-amber-700 text-white shadow-xs'
                : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Input Saldo Nota Lalu</span>
            <span className="ml-1 px-1.5 py-0.2 bg-amber-400 text-amber-950 dark:text-amber-200 rounded text-[10px]">
              Fisik Manual
            </span>
          </button>

          <button
            type="button"
            onClick={() => setModalBersihkanNotaOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-lg text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700/80 transition-colors cursor-pointer"
            title="Bersihkan catatan bukti fisik nota lalu berdasarkan nama atau waktu"
          >
            <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>Bersihkan Bukti Nota</span>
          </button>
        </div>
      </div>

      {/* Info Rules Box */}
      {activeFormMode === 'KASBON_BARU' ? (
        <div className="p-4 bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-950 dark:text-rose-200 space-y-1">
          <div className="flex items-center space-x-2 font-bold text-rose-900 dark:text-rose-200">
            <Info className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>Prinsip Keuangan Kasbon Uang Berjalan:</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            Kasbon Uang berjalan keluar langsung dari <strong>kasir brankas (KAS01)</strong> atau transfer rekening bank perusahaan.{' '}
            <strong>Saldo kas aktual langsung berkurang</strong> dan piutang kasbon mitra bertambah. Rekening virtual BON01
            otomatis bertambah sinkron.
          </p>
        </div>
      ) : (
        <div className="p-4 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-xl text-xs text-amber-950 dark:text-amber-200 space-y-1">
          <div className="flex items-center space-x-2 font-bold text-amber-900 dark:text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Pondasi Nota Lalu (Mitra Sekalian Customer / Anak Buah):</span>
          </div>
          <p className="text-[11px] leading-relaxed">
            Untuk nota-nota fisik yang telah terbentuk bertahun-tahun ke belakang: bon barang lama yang belum lunas dimasukkan ke{' '}
            <strong>Kasbon Uang dengan nama NOTA LALU</strong> dengan nominal sesuai total bon barang fisik. Menggunakan rekening
            virtual kliring <strong>BON01</strong>, sehingga <strong>TIDAK memotong brankas fisik kasir 2026</strong>. Sedangkan
            yang titip uang masuk ke rekening <strong>TIT01</strong>. Dilengkapi capture foto nota manual sebagai dasar penguat!
          </p>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Grid: Left Form, Right History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Form according to mode */}
        <div className="lg:col-span-6 space-y-4">
          {activeFormMode === 'KASBON_BARU' ? (
            /* ============================================================ */
            /* MODE 1: KASBON UANG BARU (OPERASIONAL BERJALAN)               */
            /* ============================================================ */
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-slate-800">
                <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider flex items-center space-x-2">
                  <HandCoins className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>Formulir Pengeluaran Kasbon Uang Baru</span>
                </h2>
                <span className="text-[10px] font-semibold text-zinc-500 dark:text-slate-400">Operasional Berjalan</span>
              </div>

              {/* Select Mitra */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                    Pilih Mitra / Anak Buah / Karyawan <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center space-x-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setMitraCategoryFilter('ALL')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                        mitraCategoryFilter === 'ALL'
                          ? 'bg-zinc-800 text-white'
                          : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Semua ({activeMitras.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMitraCategoryFilter('MITRA')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                        mitraCategoryFilter === 'MITRA'
                          ? 'bg-rose-700 text-white'
                          : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Mitra Tani ({activeMitras.filter((m) => m.role !== 'KARYAWAN').length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMitraCategoryFilter('KARYAWAN')}
                      className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                        mitraCategoryFilter === 'KARYAWAN'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                      }`}
                    >
                      Karyawan ({activeMitras.filter((m) => m.role === 'KARYAWAN').length})
                    </button>
                  </div>
                </div>

                <SearchableMitraSelect
                  mitras={activeMitras.filter((m) => {
                    if (mitraCategoryFilter === 'MITRA') return m.role !== 'KARYAWAN';
                    if (mitraCategoryFilter === 'KARYAWAN') return m.role === 'KARYAWAN';
                    return true;
                  })}
                  value={selectedMitraId}
                  onChange={(id) => setSelectedMitraId(id)}
                  placeholder="Cari & pilih mitra / karyawan..."
                  searchPlaceholder="Ketik nama mitra, karyawan, kode, atau no HP..."
                  accent="rose"
                  showRolePrefix={true}
                />
              </div>

              {/* Pengecekan Otomatis Saldo Titip Gaji Karyawan */}
              {loadingTitipStatus && (
                <div className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 text-[11px] text-zinc-500 dark:text-slate-400 flex items-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin shrink-0" />
                  <span>Mengecek apakah penerima masih memiliki Saldo Titip Gaji...</span>
                </div>
              )}

              {!loadingTitipStatus && hasTitipGajiTersedia && titipGajiStatus && (
                <div className="p-3.5 rounded-xl border-2 border-emerald-400 dark:border-emerald-600/80 bg-emerald-50/70 dark:bg-emerald-950/35 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <div className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0 mt-0.5">
                        <PiggyBank className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
                          {titipGajiStatus.isKaryawan
                            ? 'Karyawan Ini Masih Memiliki Saldo Titip Gaji!'
                            : 'Mitra Ini Masih Memiliki Saldo Titipan Dana!'}
                        </div>
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                          Pilih apakah pencairan diambil dari <strong>Saldo Titip Gaji</strong> atau langsung dicatat sebagai{' '}
                          <strong>Piutang / Kasbon Uang</strong>.
                        </p>
                      </div>
                    </div>
                    <div className="text-right bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/80 shrink-0">
                      <span className="block text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">
                        Saldo Titip Gaji Tersedia
                      </span>
                      <span className="text-base font-black font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                        {formatRupiah(saldoTitipGajiTersedia)}
                      </span>
                    </div>
                  </div>

                  {/* Info ringkas sumber titip gaji & piutang aktif */}
                  {titipGajiStatus.rincianTitipGaji.length > 0 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-zinc-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-1.5">
                      <span className="truncate">
                        Sumber terakhir: <strong>{titipGajiStatus.rincianTitipGaji[0].tanggal}</strong> ·{' '}
                        {titipGajiStatus.rincianTitipGaji[0].keterangan}
                      </span>
                      {titipGajiStatus.totalPiutangAktif > 0 && (
                        <span className="text-[10px] font-mono font-bold text-rose-700 dark:text-rose-300 shrink-0">
                          Piutang Aktif: {formatRupiah(titipGajiStatus.totalPiutangAktif)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* 2 Opsi Pilihan Utama */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setOpsiPencairanKaryawan('AMBIL_TITIP_GAJI')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm ring-2 ring-emerald-400/50'
                          : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 border-emerald-300 dark:border-emerald-700/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold flex items-center gap-1.5">
                          <Wallet className="w-3.5 h-3.5" />
                          <span>1. Ambil Titip Gaji</span>
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                              ? 'bg-emerald-900/60 text-emerald-100'
                              : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          Bukan Hutang
                        </span>
                      </div>
                      <p
                        className={`text-[10px] mt-1 leading-snug ${
                          effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                            ? 'text-emerald-100'
                            : 'text-zinc-500 dark:text-slate-400'
                        }`}
                      >
                        Memotong saldo Titip Gaji (TIT01). Tidak menambah piutang / kasbon karyawan.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpsiPencairanKaryawan('PIUTANG_KASBON')}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        effectiveOpsiPencairan === 'PIUTANG_KASBON'
                          ? 'bg-rose-700 text-white border-rose-700 shadow-sm ring-2 ring-rose-400/50'
                          : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold flex items-center gap-1.5">
                          <HandCoins className="w-3.5 h-3.5" />
                          <span>2. Langsung Piutang Uang</span>
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            effectiveOpsiPencairan === 'PIUTANG_KASBON'
                              ? 'bg-rose-900/60 text-rose-100'
                              : 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          Masuk BON01
                        </span>
                      </div>
                      <p
                        className={`text-[10px] mt-1 leading-snug ${
                          effectiveOpsiPencairan === 'PIUTANG_KASBON'
                            ? 'text-rose-100'
                            : 'text-zinc-500 dark:text-slate-400'
                        }`}
                      >
                        Titip Gaji tetap utuh ({formatRupiah(saldoTitipGajiTersedia)}). Dicatat sebagai kasbon baru.
                      </p>
                    </button>
                  </div>

                  {/* Penanganan cerdas jika nominal diminta melebihi Saldo Titip Gaji */}
                  {isAmbilTitipGajiOverflow && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-[11px] text-amber-950 dark:text-amber-200 space-y-2">
                      <div>
                        Nominal diminta (<strong className="font-mono">{formatRupiah(nominal)}</strong>) melebihi Saldo Titip Gaji (
                        <strong className="font-mono">{formatRupiah(saldoTitipGajiTersedia)}</strong>) sebesar{' '}
                        <strong className="font-mono text-rose-700 dark:text-rose-300">
                          {formatRupiah(nominal - saldoTitipGajiTersedia)}
                        </strong>.
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setNominalInput(String(saldoTitipGajiTersedia))}
                          className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer"
                        >
                          Sesuaikan ke Maks. Titip Gaji ({formatRupiah(saldoTitipGajiTersedia)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpsiPencairanKaryawan('GABUNGAN_TITIP_DAN_PIUTANG')}
                          className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] cursor-pointer"
                        >
                          Gabungan: Tarik Semua Titip Gaji + Piutang {formatRupiah(nominal - saldoTitipGajiTersedia)}
                        </button>
                      </div>
                    </div>
                  )}

                  {effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG' && (
                    <div className="p-2.5 rounded-lg bg-amber-100/80 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-700 text-[11px] text-amber-950 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong>Mode Gabungan Aktif:</strong> Tarik Titip Gaji{' '}
                        <strong className="font-mono text-emerald-800 dark:text-emerald-300">
                          {formatRupiah(nominalDariTitipGaji)}
                        </strong>{' '}
                        + Catat Piutang Kasbon{' '}
                        <strong className="font-mono text-rose-700 dark:text-rose-300">
                          {formatRupiah(nominalJadiPiutang)}
                        </strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOpsiPencairanKaryawan('AMBIL_TITIP_GAJI')}
                        className="text-[10px] font-bold underline cursor-pointer"
                      >
                        Kembali ke Ambil Titip Saja
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!loadingTitipStatus && titipGajiStatus?.isKaryawan && !hasTitipGajiTersedia && (
                <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>
                      Cek Titip Gaji: <strong>{titipGajiStatus.namaMitra}</strong> tidak memiliki saldo Titip Gaji (Rp 0) — dicatat langsung sebagai <strong>Piutang / Kasbon Uang</strong>.
                    </span>
                  </span>
                </div>
              )}

              {/* Nominal & Tanggal Kasbon */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                      {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                        ? 'Nominal Titip Gaji Diambil (Rp)'
                        : 'Nominal Uang Diberikan (Rp)'}{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    {hasTitipGajiTersedia && effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI' && (
                      <button
                        type="button"
                        onClick={() => setNominalInput(String(saldoTitipGajiTersedia))}
                        className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        Ambil Penuh ({formatRupiah(saldoTitipGajiTersedia)})
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="Masukkan nominal rupiah..."
                    value={nominalInput}
                    onChange={(e) => setNominalInput(e.target.value)}
                    className={`w-full px-3 py-2.5 border rounded-lg text-sm font-mono font-bold ${
                      effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                        ? 'border-emerald-400 dark:border-emerald-600 focus:ring-1 focus:ring-emerald-600'
                        : 'border-zinc-300 dark:border-slate-700 focus:ring-1 focus:ring-rose-600'
                    }`}
                  />
                  <div className="flex items-center justify-between mt-1 text-xs">
                    <span
                      className={`font-semibold ${
                        effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {formatRupiah(nominal)}
                    </span>
                    {hasTitipGajiTersedia && effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI' && nominal > 0 && !isAmbilTitipGajiOverflow && (
                      <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                        Sisa Titip Gaji: <strong>{formatRupiah(saldoTitipGajiTersedia - nominal)}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                      ? 'Tanggal Pengambilan'
                      : 'Tanggal Kasbon (Fleksibel)'}
                  </label>
                  <input
                    type="date"
                    value={tanggalKasbon}
                    onChange={(e) => setTanggalKasbon(e.target.value)}
                    className="w-full px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold focus:ring-1 focus:ring-rose-600"
                  />
                </div>
              </div>

              {/* Metode */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Metode Penyerahan Uang <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMetode('TUNAI')}
                    className={`py-2 px-3 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer ${
                      metode === 'TUNAI'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Tunai (KAS01)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetode('TRANSFER')}
                    className={`py-2 px-3 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer ${
                      metode === 'TRANSFER'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Transfer Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetode('SINKRON')}
                    className={`py-2 px-3 text-center rounded-lg font-semibold text-xs border transition-all cursor-pointer ${
                      metode === 'SINKRON'
                        ? 'bg-cyan-700 text-white border-cyan-700 shadow-xs'
                        : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60'
                    }`}
                  >
                    Sinkron (Non-Kas)
                  </button>
                </div>
              </div>

              {/* Account Details based on Method */}
              {metode === 'SINKRON' ? (
                <div className="p-3 bg-cyan-50/80 dark:bg-cyan-950/40 rounded-lg border border-cyan-200 dark:border-cyan-800/70 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-cyan-900 dark:text-cyan-200">Rekening Kliring Sistem:</span>
                    <span className="font-mono font-bold text-cyan-950 dark:text-cyan-200">SINKRON (Non-Kas)</span>
                  </div>
                  <div className="text-[11px] text-cyan-800 dark:text-cyan-300">
                    Kasbon dicatat sebagai piutang aktif (BON01) tanpa mengurangi saldo kas/bank fisik perusahaan.
                  </div>
                </div>
              ) : metode === 'TUNAI' ? (
                <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-600 dark:text-slate-300">Rekening Sumber Otomatis:</span>
                    <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                      {kas01?.nama} ({kas01?.kode})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-600 dark:text-slate-300">Saldo Kas Tunai Saat Ini:</span>
                    <span className={`font-mono font-bold ${isBalanceSufficient ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'}`}>
                      {formatRupiah(kas01?.saldoSaatIni || 0)}
                    </span>
                  </div>
                  {!isBalanceSufficient && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold pt-1">
                      ⚠️ Saldo Kas Tunai tidak mencukupi untuk nominal kasbon ini!
                    </div>
                  )}
                </div>
              ) : (
                <RekeningColorPicker
                  label="Pilih Rekening Bank / Berangkas Pengirim"
                  required
                  value={rekeningSumber}
                  onChange={setRekeningSumber}
                  accounts={availableBanks}
                  compact
                />
              )}

              {/* Keterangan */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                    ? 'Keterangan Pengambilan Titip Gaji'
                    : 'Keterangan Kasbon Uang'}
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder={
                    effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                      ? 'Misal: Pengambilan sebagian titip gaji bulan lalu'
                      : 'Misal: Kasbon uang operasional tanam kopi'
                  }
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:ring-1 focus:ring-rose-600"
                />
              </div>

              {/* Capture Foto Kuitansi / Bukti Serah Terima Kasbon */}
              <div className="pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <ImageUploadZone
                  label={
                    effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                      ? 'Sisipkan / Foto Bukti Pengambilan Titip Gaji'
                      : 'Sisipkan / Foto Kuitansi Tanda Terima Kasbon'
                  }
                  sublabel="Lampirkan foto kuitansi, slip transfer, atau bukti serah terima fisik uang"
                  value={fotoKasbonBaru}
                  onChange={setFotoKasbonBaru}
                />
              </div>

              {/* Peringatan Potensi Duplikat Kasbon */}
              {suspectedDuplicateKasbons.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-400 dark:border-amber-700 rounded-lg text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>
                      Peringatan Potensi Duplikat ({suspectedDuplicateKasbons.length} kasbon serupa ditemukan dalam ±7 hari)
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-800 dark:text-amber-300">
                    {selectedMitra?.nama} sudah memiliki catatan kasbon dengan nominal sama ({formatRupiah(nominal)}):
                  </div>
                  <div className="space-y-1">
                    {suspectedDuplicateKasbons.slice(0, 3).map((dup) => (
                      <div
                        key={dup.idTransaksi}
                        className="px-2.5 py-1.5 bg-white/80 dark:bg-slate-900/80 border border-amber-300/70 dark:border-amber-800 rounded text-[11px] font-mono flex items-center justify-between gap-2"
                      >
                        <span className="text-zinc-800 dark:text-slate-200 truncate">
                          {dup.tanggal} · {dup.idTransaksi} · {dup.metode} ({dup.rekeningSumber})
                        </span>
                        <span className="font-bold text-rose-700 dark:text-rose-300 shrink-0">
                          {formatRupiah(dup.nominal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="button"
                disabled={nominal <= 0 || !isBalanceSufficient || isAmbilTitipGajiOverflow}
                onClick={() => setShowConfirmModal(true)}
                className={`w-full py-2.5 disabled:opacity-50 text-white font-bold text-xs rounded-lg shadow-sm transition-all cursor-pointer ${
                  effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                  ? `Proses & Konfirmasi Ambil Titip Gaji (${formatRupiah(nominal)})`
                  : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                  ? `Proses Gabungan: Titip Gaji ${formatRupiah(nominalDariTitipGaji)} + Piutang ${formatRupiah(nominalJadiPiutang)}`
                  : `Proses & Konfirmasi Kasbon Uang (${formatRupiah(nominal)})`}
              </button>
            </div>
          ) : (
            /* ============================================================ */
            /* MODE 2: INPUT SALDO NOTA LALU (MANUAL FISIK BERTAHUN-TAHUN)  */
            /* ============================================================ */
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800/70 shadow-2xs p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-amber-100 dark:border-amber-900/60">
                <div className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider">
                    Formulir Input Saldo Nota Lalu (Manual)
                  </h2>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                  Saldo Awal Mitra
                </span>
              </div>

              {/* Sub-Type Toggle */}
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider mb-1.5">
                  Kategori Nota Lalu: <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubTipeNotaLalu('PIUTANG_BARANG_NOTA_LALU')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-200 ring-1 ring-rose-500 shadow-xs'
                        : 'border-zinc-200 dark:border-slate-700/80 bg-zinc-50/60 dark:bg-slate-800/60 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <ShoppingBag className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <div>
                        <div className="font-bold text-xs">Piutang Bon Barang</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">Masuk Kasbon (BON01)</div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSubTipeNotaLalu('TITIP_UANG_NOTA_LALU')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      subTipeNotaLalu === 'TITIP_UANG_NOTA_LALU'
                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 text-purple-950 dark:text-purple-200 ring-1 ring-purple-500 shadow-xs'
                        : 'border-zinc-200 dark:border-slate-700/80 bg-zinc-50/60 dark:bg-slate-800/60 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <Wheat className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                      <div>
                        <div className="font-bold text-xs">Titip Uang / Panen</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">Masuk Titipan (TIT01)</div>
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Mitra Selector */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Mitra / Customer / Pasukan / Anak Buah <span className="text-rose-500">*</span>
                </label>
                <SearchableMitraSelect
                  mitras={activeMitras}
                  value={selectedMitraId}
                  onChange={(id) => setSelectedMitraId(id)}
                  placeholder="Cari & pilih mitra..."
                  searchPlaceholder="Ketik nama mitra, kode, atau no HP..."
                  accent="amber"
                  showRolePrefix={true}
                />
              </div>

              {/* Nominal, Tanggal, No Nota */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Nominal Nota (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="Masukkan nominal..."
                    value={nominalNotaLaluInput}
                    onChange={(e) => setNominalNotaLaluInput(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:ring-1 focus:ring-amber-600"
                  />
                  <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 mt-1">{formatRupiah(nominalNotaLalu)}</div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    No. Faktur / Nota Manual
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: NL-2023-018"
                    value={noNotaLalu}
                    onChange={(e) => setNoNotaLalu(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono font-semibold focus:ring-1 focus:ring-amber-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Tanggal Nota (Fleksibel / Bisa Mundur)
                  </label>
                  <input
                    type="date"
                    value={tanggalNotaLalu}
                    onChange={(e) => setTanggalNotaLalu(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono focus:ring-1 focus:ring-amber-600"
                  />
                </div>
              </div>

              {/* Rincian Barang yang Di-bon */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  {subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                    ? 'Rincian Bon Barang di Nota Fisik'
                    : 'Rincian Komoditas / Titipan Panen di Slip'}
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                      ? 'Contoh: Beras Belitang 5 Sak, Pupuk NPK 3 Sak, Solar 1 Drigent'
                      : 'Contoh: Titipan hasil panen kopi 500 Kg tempo hari'
                  }
                  value={rincianBarangNotaLalu}
                  onChange={(e) => setRincianBarangNotaLalu(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:ring-1 focus:ring-amber-600"
                />
              </div>

              {/* Keterangan */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Keterangan Transaksi
                </label>
                <input
                  type="text"
                  placeholder="Keterangan pengingat atau asal nota manual..."
                  value={keteranganNotaLalu}
                  onChange={(e) => setKeteranganNotaLalu(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:ring-1 focus:ring-amber-600"
                />
              </div>

              {/* Status Nota Ngunci (khusus Piutang Barang Nota Lalu) */}
              {subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU' && (
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-zinc-50/70 dark:bg-slate-800/60 space-y-2.5">
                  <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
                    Status Penagihan Nota Lalu:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsNotaNgunci(false)}
                      className={`p-2 rounded-lg border text-left text-xs font-bold transition-colors cursor-pointer ${
                        !isNotaNgunci
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                          : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>Nota Aktif (Normal)</div>
                      <div className="text-[10px] font-normal text-zinc-500 dark:text-slate-400">Masih ada respon bayar</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsNotaNgunci(true)}
                      className={`p-2 rounded-lg border text-left text-xs font-bold transition-colors cursor-pointer ${
                        isNotaNgunci
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-500 text-rose-900 dark:text-rose-200'
                          : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>Status NOTA NGUNCI</div>
                      <div className="text-[10px] font-normal text-zinc-500 dark:text-slate-400">Tak ada respon / macet</div>
                    </button>
                  </div>
                  {isNotaNgunci && (
                    <div>
                      <label className="block text-[11px] font-semibold text-rose-800 dark:text-rose-300 mb-1">
                        Catatan / Kronologi Nota Ngunci (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder="Misal: Sudah ditagih sejak 2023 tidak ada respon / pindah alamat..."
                        value={catatanNgunci}
                        onChange={(e) => setCatatanNgunci(e.target.value)}
                        className="w-full px-3 py-2 border border-rose-300 dark:border-rose-700/80 bg-white dark:bg-slate-900 rounded-lg text-xs focus:ring-1 focus:ring-rose-600"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Dasar Penguat: Capture Foto Fisik Nota Manual */}
              <div className="pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <div className="bg-amber-50/50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 space-y-2">
                  <div className="flex items-center space-x-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                    <Camera className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Dasar Penguat: Capture Foto Detail Nota Lalu (Fisik Manual)</span>
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-slate-300">
                    Ambil foto langsung nota manual fisik kertas melalui kamera atau upload file gambar sebagai bukti dasar penguat yang sah.
                  </p>
                  <ImageUploadZone
                    label="Foto Nota Kertas Manual"
                    sublabel="Lampirkan foto fisik nota manual atau slip lama"
                    value={fotoNotaLalu}
                    onChange={setFotoNotaLalu}
                  />
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="button"
                disabled={nominalNotaLalu <= 0 || submitting}
                onClick={handleProcessSubmitNotaLalu}
                className={`w-full py-2.5 text-white font-bold text-xs rounded-lg shadow-sm transition-all cursor-pointer ${
                  subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-purple-700 hover:bg-purple-800'
                } disabled:opacity-50`}
              >
                {submitting
                  ? 'Menyimpan Transaksi...'
                  : `Simpan ${
                      subTipeNotaLalu === 'PIUTANG_BARANG_NOTA_LALU'
                        ? 'Piutang Bon Barang Nota Lalu'
                        : 'Titip Uang Nota Lalu'
                    } (${formatRupiah(nominalNotaLalu)})`}
              </button>
            </div>
          )}
        </div>

        {/* Right Column: Transaction History */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-slate-800">
              <div className="flex items-center space-x-2">
                <History className="w-4 h-4 text-zinc-500 dark:text-slate-400" />
                <h2 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase tracking-wider">
                  Riwayat Kasbon Uang &amp; Nota Lalu ({filteredHistory.length})
                </h2>
              </div>

              {/* Sub-filter tabs */}
              <div className="flex items-center space-x-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => setHistoryFilter('ALL')}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    historyFilter === 'ALL'
                      ? 'bg-zinc-800 text-white'
                      : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                  }`}
                >
                  Semua ({kasbonUangList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('NOTA_LALU')}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    historyFilter === 'NOTA_LALU'
                      ? 'bg-amber-700 text-white'
                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                  }`}
                >
                  Nota Lalu ({kasbonUangList.filter((k) => k.isNotaLalu).length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFilter('KASBON_BARU')}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    historyFilter === 'KASBON_BARU'
                      ? 'bg-rose-700 text-white'
                      : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                  }`}
                >
                  Kasbon Baru ({kasbonUangList.filter((k) => !k.isNotaLalu).length})
                </button>
              </div>
            </div>

            {/* Search filter */}
            <div className="relative">
              <input
                type="text"
                placeholder="Cari nama mitra, nomor bukti, nota lalu..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 dark:border-slate-700/80 rounded-lg text-xs focus:ring-1 focus:ring-rose-600"
              />
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
            </div>

            {/* List */}
            <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredHistory.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-400 border border-dashed rounded-xl">
                  Belum ada transaksi kasbon yang sesuai filter
                </div>
              ) : (
                filteredHistory.map((k) => (
                  <div
                    key={k.idTransaksi}
                    className={`p-3.5 rounded-xl border text-xs space-y-2 transition-all ${
                      k.isNotaLalu
                        ? 'bg-amber-50/40 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 hover:border-amber-300 dark:hover:border-amber-700/80'
                        : 'bg-zinc-50/60 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700/80 hover:border-zinc-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-zinc-900 dark:text-slate-100 text-[11px]">{k.idTransaksi}</span>
                        {k.isNotaLalu ? (
                          <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80">
                            📑 NOTA LALU {k.noNotaLalu ? `(${k.noNotaLalu})` : ''}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[9px] font-semibold rounded bg-zinc-200 dark:bg-slate-700/80 text-zinc-800 dark:text-slate-100">
                            {k.metode}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 text-[9px] font-semibold rounded ${
                            k.status === 'LUNAS'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : k.status === 'SEBAGIAN'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {k.status}
                        </span>
                      </div>
                      <span className="font-bold text-rose-700 dark:text-rose-300 font-mono">{formatRupiah(k.nominal)}</span>
                    </div>

                    <div className="flex justify-between text-[11px] text-zinc-600 dark:text-slate-300">
                      <span>
                        Penerima: <strong>{k.namaMitra}</strong>
                      </span>
                      <span>
                        Rekening: <strong className="font-mono">{k.rekeningSumber}</strong>
                      </span>
                    </div>

                    <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                      {k.keterangan || (k.isNotaLalu ? 'Piutang Bon Barang Nota Lalu' : '-')}
                    </div>

                    {k.rincianBarangNotaLalu && (
                      <div className="p-2 bg-white/80 dark:bg-slate-900/80 rounded border border-amber-200 dark:border-amber-800/70 text-[10px] text-zinc-700 dark:text-slate-200 font-mono">
                        <span className="font-bold text-amber-900 dark:text-amber-200">Rincian Barang: </span>
                        {k.rincianBarangNotaLalu}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1 border-t border-zinc-200/60 dark:border-slate-700/80">
                      <span>
                        {k.tanggalNotaLalu ? `Tgl Nota: ${k.tanggalNotaLalu}` : `${k.tanggal} · ${k.jam}`}
                      </span>

                      <div className="flex items-center space-x-1.5">
                        {(k.attachment_url || k.fotoNota) && (() => {
                          const photoUrl = (k.attachment_url || k.fotoNota)!;
                          const firstThumb = photoUrl.split('|||')[0]?.trim() || photoUrl;
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPhoto({
                                  imageUrl: photoUrl,
                                  title: `Foto Fisik Nota - ${k.namaMitra}`,
                                  nomorBukti: k.noNotaLalu || k.idTransaksi,
                                  namaMitra: k.namaMitra,
                                  tanggal: k.tanggalNotaLalu || k.tanggal,
                                  nominalText: formatRupiah(k.nominal),
                                  keterangan: k.keterangan,
                                })
                              }
                              className="p-1 pr-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 rounded-lg text-[10px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs group"
                              title="Klik untuk melihat foto fisik nota penuh"
                            >
                              <img
                                src={firstThumb}
                                alt="Capture Nota"
                                className="w-6 h-6 rounded object-cover border border-amber-300 dark:border-amber-700/80 shrink-0 bg-black group-hover:scale-105 transition-transform"
                                loading="lazy"
                              />
                              <span className="flex items-center gap-1">
                                <Camera className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                                <span>Lihat Fisik</span>
                              </span>
                            </button>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={() => setEditTxId(k.idTransaksi)}
                          className="px-2 py-0.5 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-200 dark:border-slate-700/80 font-semibold rounded text-[10px] flex items-center space-x-1 transition-colors cursor-pointer"
                          title="Edit nominal kasbon, rekening, atau keterangan"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit Detail</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const receipt: ReceiptData = {
                              title: k.isNotaLalu
                                ? 'BUKTI KONVERSI NOTA LALU'
                                : 'BUKTI PENGELUARAN KASBON UANG',
                              subtitle: k.isNotaLalu
                                ? 'Dokumen Pencatatan Piutang Masa Lalu'
                                : 'Pemberian Kasbon Operasional ke Mitra',
                              nomorTransaksi: k.idTransaksi,
                              tanggal: k.tanggal,
                              jam: k.jam,
                              mitra: k.namaMitra,
                              rekening: k.rekeningSumber,
                              kategori: 'KASBON_UANG',
                              fotoNota: k.fotoNota,
                              detailRows: [
                                { label: 'Penerima Kasbon', value: k.namaMitra },
                                { label: 'Jenis Transaksi', value: k.isNotaLalu ? 'Nota Lalu (Piutang Barang)' : 'Kasbon Uang' },
                                { label: 'Metode / Rekening', value: `${k.metode} via ${k.rekeningSumber}` },
                                { label: 'Status Pinjaman', value: k.status, highlight: true },
                                { label: 'Dasar Foto Fisik', value: k.fotoNota ? '✅ Tersimpan' : 'Tidak Ada' },
                                { label: 'Nominal Kasbon', value: k.nominal, isTotal: true },
                              ],
                              catatan: k.keterangan,
                              kasir: 'Kasir Wijaya Agro',
                            };
                            onSuccess(receipt);
                          }}
                          className="px-2 py-0.5 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-200 dark:hover:bg-slate-700 text-zinc-700 dark:text-slate-200 font-semibold rounded text-[10px] flex items-center space-x-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Cetak Slip</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Kasbon Baru / Ambil Titip Gaji / Gabungan */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div
              className={`p-4 text-white font-bold text-sm flex justify-between items-center ${
                effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                  ? 'bg-emerald-800'
                  : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                  ? 'bg-amber-700'
                  : 'bg-rose-800'
              }`}
            >
              <span>
                {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                  ? 'Konfirmasi Pengambilan Titip Gaji Karyawan'
                  : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                  ? 'Konfirmasi Gabungan Titip Gaji + Piutang Uang'
                  : 'Konfirmasi Pengeluaran Kasbon Uang Baru'}
              </span>
              <button onClick={() => setShowConfirmModal(false)} className="text-white/80 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Tanggal Transaksi:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                    {normalizeDateToDmy(tanggalKasbon)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Penerima:</span>
                  <span className="font-bold text-zinc-900 dark:text-slate-100">{selectedMitra?.nama}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Skema Pencatatan:</span>
                  <span
                    className={`font-bold ${
                      effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                      ? 'Ambil Titip Gaji (Bukan Piutang)'
                      : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                      ? 'Gabungan (Titip Gaji + Piutang)'
                      : 'Piutang / Kasbon Uang (BON01)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Rekening Sumber Kas:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                    {metode === 'SINKRON'
                      ? 'SINKRON (Non-Kas / Rp 0 Uang Keluar)'
                      : `${activeSourceAccount?.nama} (${activeSourceAccount?.kode})`}
                  </span>
                </div>
                {metode !== 'SINKRON' && (
                  <div className="flex justify-between">
                    <span className="text-zinc-500 dark:text-slate-400">Saldo Sumber Saat Ini:</span>
                    <span className="font-semibold text-zinc-700 dark:text-slate-200">
                      {formatRupiah(activeSourceAccount?.saldoSaatIni || 0)}
                    </span>
                  </div>
                )}

                {effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI' && (
                  <>
                    <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-zinc-500 dark:text-slate-400">Saldo Titip Gaji Awal:</span>
                      <span className="font-mono font-semibold">{formatRupiah(saldoTitipGajiTersedia)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400 font-bold">Nominal Diambil:</span>
                      <span className="font-bold text-sm text-emerald-700 dark:text-emerald-300">{formatRupiah(nominal)}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-emerald-800 dark:text-emerald-300">
                      <span>Sisa Titip Gaji Setelahnya:</span>
                      <span className="font-mono font-bold">
                        {formatRupiah(Math.max(0, saldoTitipGajiTersedia - nominal))}
                      </span>
                    </div>
                  </>
                )}

                {effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG' && (
                  <>
                    <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-emerald-700 dark:text-emerald-300 font-semibold">1. Tarik Titip Gaji (Sisa Rp 0):</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        {formatRupiah(nominalDariTitipGaji)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-rose-700 dark:text-rose-300 font-semibold">2. Catat Piutang / Kasbon (BON01):</span>
                      <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                        {formatRupiah(nominalJadiPiutang)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-zinc-700 dark:text-slate-200 font-bold">Total Uang Diberikan:</span>
                      <span className="font-bold text-sm text-amber-700 dark:text-amber-300">{formatRupiah(nominal)}</span>
                    </div>
                  </>
                )}

                {effectiveOpsiPencairan === 'PIUTANG_KASBON' && (
                  <>
                    <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                      <span className="text-zinc-500 dark:text-slate-400 font-bold">Nominal Kasbon:</span>
                      <span className="font-bold text-sm text-rose-700 dark:text-rose-300">{formatRupiah(nominal)}</span>
                    </div>
                    {hasTitipGajiTersedia && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                        ℹ️ Saldo Titip Gaji ({formatRupiah(saldoTitipGajiTersedia)}) tetap utuh dan tidak dipotong.
                      </div>
                    )}
                  </>
                )}

                {metode !== 'SINKRON' && (
                  <div className="flex justify-between text-[11px] text-zinc-500 dark:text-slate-400">
                    <span>Estimasi Saldo Sumber Setelahnya:</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah((activeSourceAccount?.saldoSaatIni || 0) - nominal)}
                    </span>
                  </div>
                )}
                {fotoKasbonBaru && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                    ✅ Lampiran foto fisik bukti siap disimpan
                  </div>
                )}
              </div>

              {suspectedDuplicateKasbons.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-700 rounded-lg space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Cek Ulang — Sudah Ada Kasbon Serupa!</span>
                  </div>
                  <div className="space-y-1">
                    {suspectedDuplicateKasbons.slice(0, 3).map((dup) => (
                      <div
                        key={dup.idTransaksi}
                        className="text-[11px] font-mono text-amber-900 dark:text-amber-200 bg-white/70 dark:bg-slate-900/70 px-2 py-1 rounded border border-amber-300/70 dark:border-amber-800"
                      >
                        {dup.tanggal} ({dup.jam}) · {dup.idTransaksi} · {dup.metode} {dup.rekeningSumber} · {formatRupiah(dup.nominal)}
                      </div>
                    ))}
                  </div>
                  <label className="flex items-start gap-2 pt-1 cursor-pointer select-none text-[11px] font-semibold text-amber-950 dark:text-amber-100">
                    <input
                      type="checkbox"
                      checked={confirmDuplicateOverride}
                      onChange={(e) => setConfirmDuplicateOverride(e.target.checked)}
                      className="mt-0.5 rounded border-amber-500 text-amber-600 focus:ring-amber-500"
                    />
                    <span>
                      Saya sudah cek mutasi kas/bank dan memastikan ini memang transaksi baru (bukan input duplikat).
                    </span>
                  </label>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-3 py-1.5 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-md font-medium cursor-pointer"
                >
                  Batal / Cek Lagi
                </button>
                <button
                  type="button"
                  disabled={submitting || (suspectedDuplicateKasbons.length > 0 && !confirmDuplicateOverride)}
                  onClick={handleProcessSubmitKasbonBaru}
                  className={`px-4 py-1.5 text-white font-bold rounded-md disabled:opacity-50 cursor-pointer ${
                    effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-rose-700 hover:bg-rose-800'
                  }`}
                >
                  {submitting
                    ? 'Memproses...'
                    : effectiveOpsiPencairan === 'AMBIL_TITIP_GAJI'
                    ? 'Konfirmasi & Cairkan Titip Gaji'
                    : effectiveOpsiPencairan === 'GABUNGAN_TITIP_DAN_PIUTANG'
                    ? 'Konfirmasi Gabungan'
                    : 'Konfirmasi & Berikan Uang'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {previewPhoto && (
        <FotoNotaPreviewModal
          isOpen={Boolean(previewPhoto)}
          onClose={() => setPreviewPhoto(null)}
          imageUrl={previewPhoto.imageUrl}
          title={previewPhoto.title}
          nomorBukti={previewPhoto.nomorBukti}
          namaMitra={previewPhoto.namaMitra}
          tanggal={previewPhoto.tanggal}
          nominalText={previewPhoto.nominalText}
          keterangan={previewPhoto.keterangan}
        />
      )}

      {/* Bersihkan Bukti Nota Lalu Modal */}
      <ModalBersihkanNotaLalu
        isOpen={modalBersihkanNotaOpen}
        onClose={() => setModalBersihkanNotaOpen(false)}
        mitraList={mitraList}
        onSuccess={() => {
          onRefresh();
        }}
      />

      {/* Modal Universal Edit Detail Kasbon Uang / Nota Lalu */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="KASBON_UANG"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          onRefresh();
        }}
      />
    </div>
  );
};
