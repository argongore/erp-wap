import React, { useState } from 'react';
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
} from 'lucide-react';
import { Mitra, Rekening, TransaksiKasbonUang } from '../../server/types.ts';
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

  const nominal = Number(nominalInput) || 0;
  const nominalNotaLalu = Number(nominalNotaLaluInput) || 0;
  const selectedMitra = activeMitras.find((m) => m.id === selectedMitraId);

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

  // Process standard Kasbon Uang Baru
  const handleProcessSubmitKasbonBaru = async () => {
    setErrorMsg('');
    if (nominal <= 0) {
      setErrorMsg('Nominal kasbon uang harus lebih dari Rp 0');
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

    setSubmitting(true);
    try {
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
      onRefresh();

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
      setErrorMsg(err.message || 'Gagal memproses kasbon uang');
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

              {/* Nominal & Tanggal Kasbon */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Nominal Uang Diberikan (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="Masukkan nominal rupiah..."
                    value={nominalInput}
                    onChange={(e) => setNominalInput(e.target.value)}
                    className="w-full px-3 py-2.5 border border-zinc-300 dark:border-slate-700 rounded-lg text-sm font-mono font-bold focus:ring-1 focus:ring-rose-600"
                  />
                  <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 mt-1">{formatRupiah(nominal)}</div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                    Tanggal Kasbon (Fleksibel)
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
                <div className="space-y-2">
                  <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                    Pilih Rekening Bank Pengirim <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={rekeningSumber}
                    onChange={(e) => setRekeningSumber(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-rose-600 bg-white dark:bg-slate-900"
                  >
                    {availableBanks.map((b) => (
                      <option key={b.kode} value={b.kode}>
                        {b.nama} ({b.kode})
                        {b.isAnakPerusahaan || b.kategori === 'ANAK_PERUSAHAAN' || b.kode === 'REK-DPPARABO'
                          ? ' [Anak Perusahaan & Mitra - 1 Transaksi]'
                          : ''}{' '}
                        - Saldo: {formatRupiah(b.saldoSaatIni)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Keterangan */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Keterangan Kasbon Uang
                </label>
                <input
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Misal: Kasbon uang operasional tanam kopi"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:ring-1 focus:ring-rose-600"
                />
              </div>

              {/* Capture Foto Kuitansi / Bukti Serah Terima Kasbon */}
              <div className="pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <ImageUploadZone
                  label="Sisipkan / Foto Kuitansi Tanda Terima Kasbon"
                  sublabel="Lampirkan foto kuitansi bermaterai, slip penarikan, atau slip serah terima fisik uang kasbon"
                  value={fotoKasbonBaru}
                  onChange={setFotoKasbonBaru}
                />
              </div>

              {/* Submit Button */}
              <button
                type="button"
                disabled={nominal <= 0 || !isBalanceSufficient}
                onClick={() => setShowConfirmModal(true)}
                className="w-full py-2.5 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
              >
                Proses &amp; Konfirmasi Kasbon Uang ({formatRupiah(nominal)})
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

      {/* Confirmation Modal for Standard Kasbon Baru */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-rose-800 text-white font-bold text-sm flex justify-between items-center">
              <span>Konfirmasi Pengeluaran Kasbon Uang Baru</span>
              <button onClick={() => setShowConfirmModal(false)} className="text-rose-200 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Tanggal Kasbon:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                    {normalizeDateToDmy(tanggalKasbon)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Mitra Penerima:</span>
                  <span className="font-bold text-zinc-900 dark:text-slate-100">{selectedMitra?.nama}</span>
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
                <div className="flex justify-between pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                  <span className="text-zinc-500 dark:text-slate-400 font-bold">Nominal Kasbon:</span>
                  <span className="font-bold text-sm text-rose-700 dark:text-rose-300">{formatRupiah(nominal)}</span>
                </div>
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
                    ✅ Lampiran foto fisik kuitansi kasbon siap disimpan
                  </div>
                )}
              </div>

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
                  disabled={submitting}
                  onClick={handleProcessSubmitKasbonBaru}
                  className="px-4 py-1.5 bg-rose-700 text-white font-bold rounded-md hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Memproses...' : 'Konfirmasi & Berikan Uang'}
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
