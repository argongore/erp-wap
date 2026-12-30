import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Truck,
  Search,
  Wallet,
  Banknote,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Users,
  X,
  Camera,
  Pencil,
  Trash2,
  Calendar,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  Mitra,
  Rekening,
  TransaksiPengeluaran,
  TANPA_DIVISI_VALUE,
  isTanpaDivisi,
  isRekeningBolehMinus,
} from '../../server/types.ts';
import { api } from '../../api/client.ts';
import {
  dmyToIsoInput,
  formatRupiah,
  getWIBTodayString,
} from '../../utils/format.ts';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { FotoNotaPreviewModal } from '../common/FotoNotaPreviewModal.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';

interface Props {
  rekeningList: Rekening[];
  mitraList: Mitra[];
  pengeluaranList: TransaksiPengeluaran[];
  onOpenMitraStatement?: (mitraId: string) => void;
  onRefresh: () => void;
}

const DEFAULT_DIVISI = [
  'Wijaya Transport',
  'Gudang Wijaya Agro',
  'Wijaya Karya',
  'PT Wijaya Agro Perkasa',
  'CV Wijaya Agro',
  'Okussa',
  'BRILink',
];

const PRESET_JENIS_SEWA = [
  'SEWA TRUCK MITRA',
  'SEWA DUMP MITRA',
  'SEWA L300 MITRA',
  'SEWA EXCA MITRA',
  'ONGKOS ANGKUT MITRA',
];

function extractYearMonth(tanggal?: string): string {
  const s = String(tanggal || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  const parts = s.split('/');
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}`;
  }
  return '';
}

export const SewaTruckMitraView: React.FC<Props> = ({
  rekeningList,
  mitraList,
  pengeluaranList,
  onOpenMitraStatement,
  onRefresh,
}) => {
  const [localList, setLocalList] = useState<TransaksiPengeluaran[]>(pengeluaranList || []);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Form states
  const [mitraId, setMitraId] = useState<string>('');
  const [mitraSearch, setMitraSearch] = useState<string>('');
  const [mitraDropdownOpen, setMitraDropdownOpen] = useState<boolean>(false);
  const [kategori, setKategori] = useState<string>('SEWA TRUCK MITRA');
  const [divisi, setDivisi] = useState<string>('Wijaya Transport');
  const [metode, setMetode] = useState<'HUTANG_MITRA' | 'TUNAI' | 'TRANSFER'>('HUTANG_MITRA');
  const [bankRekening, setBankRekening] = useState<string>('');
  const [qty, setQty] = useState<string>('1');
  const [satuan, setSatuan] = useState<string>('RIT');
  const [hargaSatuan, setHargaSatuan] = useState<string>('');
  const [nominal, setNominal] = useState<string>('');
  const [keterangan, setKeterangan] = useState<string>('');
  const [tanggal, setTanggal] = useState<string>(() => dmyToIsoInput(getWIBTodayString()));
  const [fotoKuitansi, setFotoKuitansi] = useState<string>('');

  // Filter states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterMetode, setFilterMetode] = useState<'ALL' | 'HUTANG_MITRA' | 'TUNAI' | 'TRANSFER'>('ALL');
  const [filterBulan, setFilterBulan] = useState<string>('ALL');

  // Modals
  const [editTxId, setEditTxId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransaksiPengeluaran | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [previewPhoto, setPreviewPhoto] = useState<{
    imageUrl: string;
    title: string;
    nomorBukti?: string;
    namaMitra?: string;
    tanggal?: string;
    nominalText?: string;
    keterangan?: string;
  } | null>(null);

  useEffect(() => {
    setLocalList(pengeluaranList || []);
  }, [pengeluaranList]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getPengeluaran();
      setLocalList(data || []);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, []);

  const activeCashAccounts = useMemo(
    () =>
      rekeningList.filter(
        (r) => !r.isVirtual && r.kategori !== 'OPERASIONAL_DIVISI' && r.status === 'AKTIF'
      ),
    [rekeningList]
  );

  const activeBankAccounts = useMemo(
    () => activeCashAccounts.filter((r) => r.kode !== 'KAS01'),
    [activeCashAccounts]
  );

  useEffect(() => {
    if (metode === 'TRANSFER' && !bankRekening && activeBankAccounts.length > 0) {
      setBankRekening(activeBankAccounts[0].kode);
    }
  }, [metode, bankRekening, activeBankAccounts]);

  const sortedMitraList = useMemo(
    () => [...(mitraList || [])].sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id-ID')),
    [mitraList]
  );

  const filteredMitraOptions = useMemo(() => {
    const q = mitraSearch.trim().toLowerCase();
    if (!q) return sortedMitraList.slice(0, 50);
    return sortedMitraList
      .filter(
        (m) =>
          (m.nama || '').toLowerCase().includes(q) ||
          (m.kode || '').toLowerCase().includes(q) ||
          (m.telepon || '').toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [sortedMitraList, mitraSearch]);

  const selectedMitraObj = useMemo(
    () => sortedMitraList.find((m) => m.id === mitraId) || null,
    [sortedMitraList, mitraId]
  );

  const allDivisiList = useMemo(() => {
    const set = new Set<string>(DEFAULT_DIVISI);
    (localList || []).forEach((item) => {
      if (item.divisi && !isTanpaDivisi(item.divisi)) set.add(item.divisi);
    });
    set.delete(TANPA_DIVISI_VALUE);
    return Array.from(set);
  }, [localList]);

  // All Sewa Truck / Jasa Mitra records
  const sewaMitraRecords = useMemo(() => {
    return (localList || []).filter(
      (item) =>
        Boolean(item.isSewaMitra) ||
        item.rekeningSumber === 'HUTANG_MITRA' ||
        Boolean(item.idMitra) ||
        String(item.kategori || '').toUpperCase().includes('SEWA') ||
        String(item.kategori || '').toUpperCase().includes('ONGKOS ANGKUT')
    );
  }, [localList]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    sewaMitraRecords.forEach((item) => {
      const ym = extractYearMonth(item.tanggal);
      if (ym) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sewaMitraRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sewaMitraRecords.filter((item) => {
      if (filterBulan !== 'ALL' && extractYearMonth(item.tanggal) !== filterBulan) return false;
      if (filterMetode === 'HUTANG_MITRA' && item.rekeningSumber !== 'HUTANG_MITRA') return false;
      if (filterMetode === 'TUNAI' && item.rekeningSumber !== 'KAS01') return false;
      if (
        filterMetode === 'TRANSFER' &&
        (item.rekeningSumber === 'HUTANG_MITRA' ||
          item.rekeningSumber === 'KAS01' ||
          item.rekeningSumber === 'SINKRON')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (item.namaMitra || '').toLowerCase().includes(q) ||
        (item.penerima || '').toLowerCase().includes(q) ||
        (item.kategori || '').toLowerCase().includes(q) ||
        (item.keterangan || '').toLowerCase().includes(q) ||
        (item.divisi || '').toLowerCase().includes(q) ||
        (item.idTransaksi || '').toLowerCase().includes(q)
      );
    });
  }, [sewaMitraRecords, filterBulan, filterMetode, searchQuery]);

  const stats = useMemo(() => {
    let totalAll = 0;
    let totalHutang = 0;
    let countHutang = 0;
    let totalTunai = 0;
    let totalTransfer = 0;

    for (const item of filteredRecords) {
      const nom = Math.abs(Number(item.nominal) || 0);
      totalAll += nom;
      if (item.rekeningSumber === 'HUTANG_MITRA') {
        totalHutang += nom;
        countHutang += 1;
      } else if (item.rekeningSumber === 'KAS01') {
        totalTunai += nom;
      } else if (!item.isNonKas) {
        totalTransfer += nom;
      }
    }
    return { totalAll, totalHutang, countHutang, totalTunai, totalTransfer };
  }, [filteredRecords]);

  const handleQtyOrHargaChange = (nextQty: string, nextHarga: string) => {
    setQty(nextQty);
    setHargaSatuan(nextHarga);
    const q = Number(nextQty);
    const h = Number(nextHarga);
    if (q > 0 && nextHarga.trim() !== '' && !Number.isNaN(h) && h >= 0) {
      setNominal(String(Math.round(q * h)));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedMitraObj) {
      setErrorMsg('Pilih Mitra pemilik truck / penyedia jasa terlebih dahulu.');
      return;
    }

    const rawNominal = nominal.trim();
    const absNominal = Math.abs(Number(rawNominal));
    if (rawNominal === '' || Number.isNaN(absNominal) || Number(rawNominal) < 0) {
      setErrorMsg('Total nominal sewa tidak valid (isi angka >= Rp 0).');
      return;
    }

    const cleanKat = kategori.trim().toUpperCase() || 'SEWA TRUCK MITRA';
    let rekSumberFinal = 'HUTANG_MITRA';
    if (metode === 'TUNAI') {
      rekSumberFinal = 'KAS01';
    } else if (metode === 'TRANSFER') {
      if (!bankRekening) {
        setErrorMsg('Pilih rekening Bank sumber dana untuk pembayaran Transfer.');
        return;
      }
      rekSumberFinal = bankRekening;
    }

    const isNonKas = metode === 'HUTANG_MITRA';
    if (!isNonKas) {
      const selectedRek = rekeningList.find((r) => r.kode === rekSumberFinal);
      const isBolehMinus = isRekeningBolehMinus(selectedRek);
      if (selectedRek && !isBolehMinus && selectedRek.saldoSaatIni < absNominal) {
        setErrorMsg(
          `Saldo rekening ${selectedRek.nama} tidak mencukupi (Tersedia: ${formatRupiah(
            selectedRek.saldoSaatIni
          )}).`
        );
        return;
      }
    }

    const qtyNum = Number(qty) > 0 ? Number(qty) : undefined;
    const satClean = satuan.trim().toUpperCase() || 'RIT';
    const hargaNum =
      hargaSatuan.trim() !== '' && !Number.isNaN(Number(hargaSatuan)) && Number(hargaSatuan) >= 0
        ? Number(hargaSatuan)
        : undefined;
    const keteranganFinal =
      keterangan.trim() ||
      `${cleanKat} dari Mitra ${selectedMitraObj.nama}${qtyNum ? ` (${qtyNum} ${satClean})` : ''}`;

    setSubmitting(true);
    try {
      await api.createPengeluaran({
        divisi,
        kategori: cleanKat,
        kelompokPengeluaran: 'BIASA',
        keterangan: keteranganFinal,
        nominal: absNominal,
        qty: qtyNum,
        satuan: qtyNum ? satClean : undefined,
        hargaSatuan: hargaNum,
        arahMutasi: 'TAMBAH',
        isNonKas,
        rekeningSumber: rekSumberFinal,
        penerima: selectedMitraObj.nama,
        idMitra: selectedMitraObj.id,
        namaMitra: selectedMitraObj.nama,
        isSewaMitra: true,
        tanggal,
        fotoKuitansi: fotoKuitansi || undefined,
      });

      setQty('1');
      setHargaSatuan('');
      setNominal('');
      setKeterangan('');
      setFotoKuitansi('');
      await loadData();
      onRefresh();
      setSuccessMsg(
        metode === 'HUTANG_MITRA'
          ? `${cleanKat} dari ${selectedMitraObj.nama} sebesar ${formatRupiah(
              absNominal
            )} berhasil dicatat sebagai KASBON / HUTANG PT KE MITRA (otomatis tampil di Rekening Koran Mitra & siap dilunasi / Kliring Silang).`
          : `${cleanKat} dari ${selectedMitraObj.nama} sebesar ${formatRupiah(
              absNominal
            )} (${metode === 'TUNAI' ? 'Bayar Tunai KAS01' : `Transfer ${rekSumberFinal}`}) berhasil disimpan.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menyimpan transaksi Sewa Truck / Jasa Mitra');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMsg('');
    try {
      await api.deletePengeluaran(deleteTarget.idTransaksi);
      setSuccessMsg(
        deleteTarget.rekeningSumber === 'HUTANG_MITRA'
          ? 'Catatan Sewa Truck / Jasa Mitra & Kasbon/Hutang PT ke Mitra berhasil dibatalkan.'
          : 'Catatan Sewa Truck / Jasa Mitra berhasil dihapus dan saldo kas dipulihkan.'
      );
      setDeleteTarget(null);
      await loadData();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus catatan');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-zinc-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
            <Truck className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>Sewa Truck / Armada / Jasa dari Mitra</span>
          </h1>
          <p className="text-xs text-zinc-600 dark:text-slate-300 mt-0.5 leading-relaxed">
            Catat biaya sewa truck, dump, alat berat, atau ongkos angkut milik <strong>Mitra</strong>. Pilih <strong>Kasbon / Hutang PT ke Mitra</strong> (otomatis masuk Rekening Koran Mitra &amp; Kliring Silang), <strong>Bayar Tunai</strong>, atau <strong>Transfer Bank</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            loadData();
            onRefresh();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800 border border-zinc-200 dark:border-slate-700 rounded-xl text-zinc-700 dark:text-slate-200 cursor-pointer self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
            Total Sewa Truck / Jasa Mitra
          </div>
          <div className="text-lg font-black font-mono tabular-nums text-zinc-900 dark:text-slate-100 mt-1">
            {formatRupiah(stats.totalAll)}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-slate-400 mt-0.5">
            {filteredRecords.length} transaksi tercatat
          </div>
        </div>

        <div className="bg-indigo-50/80 dark:bg-indigo-950/40 rounded-2xl border border-indigo-200 dark:border-indigo-800/70 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            Kasbon / Hutang PT ke Mitra
          </div>
          <div className="text-lg font-black font-mono tabular-nums text-indigo-950 dark:text-indigo-100 mt-1">
            {formatRupiah(stats.totalHutang)}
          </div>
          <div className="text-[11px] text-indigo-700/90 dark:text-indigo-300 mt-0.5">
            {stats.countHutang} nota masuk Rekening Koran (TIT01)
          </div>
        </div>

        <div className="bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Langsung Bayar Tunai (KAS01)
          </div>
          <div className="text-lg font-black font-mono tabular-nums text-emerald-950 dark:text-emerald-100 mt-1">
            {formatRupiah(stats.totalTunai)}
          </div>
          <div className="text-[11px] text-emerald-700/90 dark:text-emerald-300 mt-0.5">
            Potong kas tunai langsung
          </div>
        </div>

        <div className="bg-sky-50/70 dark:bg-sky-950/30 rounded-2xl border border-sky-200 dark:border-sky-800/70 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
            Langsung Bayar Transfer Bank
          </div>
          <div className="text-lg font-black font-mono tabular-nums text-sky-950 dark:text-sky-100 mt-1">
            {formatRupiah(stats.totalTransfer)}
          </div>
          <div className="text-[11px] text-sky-700/90 dark:text-sky-300 mt-0.5">
            Potong rekening bank PT langsung
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-700 dark:text-rose-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* FORM INPUT SEWA TRUCK / JASA MITRA */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-indigo-500 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 bg-indigo-700 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Truck className="w-5 h-5 text-indigo-200 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight">
                Input Sewa Truck / Armada / Jasa dari Mitra
              </h2>
              <p className="text-[11px] text-indigo-100">
                Otomatis masuk Pengeluaran Divisi, Laba Rugi, dan Rekening Koran Mitra (tanpa dobel hitung)
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-white/15 text-[11px] font-bold text-white shrink-0">
            Support Kasbon PT · Tunai · Transfer
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs bg-indigo-50/20 dark:bg-indigo-950/10">
          {/* Row 1: Mitra + Jenis Sewa + Divisi */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Searchable Mitra Picker */}
            <div className="md:col-span-5 relative">
              <label className="block font-bold text-indigo-950 dark:text-indigo-200 mb-1">
                Mitra Pemilik Truck / Penyedia Jasa <span className="text-rose-500">*</span>
              </label>
              {selectedMitraObj ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border-2 border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50">
                  <div className="min-w-0">
                    <div className="font-bold text-indigo-950 dark:text-indigo-100 truncate">
                      {selectedMitraObj.nama}
                    </div>
                    <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-mono">
                      {selectedMitraObj.kode}
                      {selectedMitraObj.telepon ? ` · ${selectedMitraObj.telepon}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onOpenMitraStatement && (
                      <button
                        type="button"
                        onClick={() => onOpenMitraStatement(selectedMitraObj.id)}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                        title="Lihat Rekening Koran Mitra ini"
                      >
                        Rek. Koran
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMitraId('');
                        setMitraSearch('');
                        setMitraDropdownOpen(true);
                      }}
                      className="p-1 rounded-md text-indigo-700 dark:text-indigo-300 hover:bg-indigo-200/70 dark:hover:bg-indigo-900/60 cursor-pointer"
                      title="Ganti Mitra"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={mitraSearch}
                    onFocus={() => setMitraDropdownOpen(true)}
                    onChange={(e) => {
                      setMitraSearch(e.target.value);
                      setMitraDropdownOpen(true);
                    }}
                    placeholder="Ketik nama / kode mitra pemilik truck..."
                    className="w-full pl-8 pr-3 py-2 border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 rounded-xl font-semibold text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600"
                  />
                  {mitraDropdownOpen && (
                    <div className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto bg-white dark:bg-slate-900 border border-indigo-200 dark:border-slate-700 rounded-xl shadow-lg divide-y divide-zinc-100 dark:divide-slate-800">
                      {filteredMitraOptions.length === 0 ? (
                        <div className="px-3 py-3 text-center text-zinc-500 dark:text-slate-400">
                          Mitra "{mitraSearch}" tidak ditemukan.
                        </div>
                      ) : (
                        filteredMitraOptions.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setMitraId(m.id);
                              setMitraSearch(m.nama);
                              setMitraDropdownOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-zinc-900 dark:text-slate-100 truncate">
                                {m.nama}
                              </div>
                              <div className="text-[10px] text-zinc-500 dark:text-slate-400 font-mono">
                                {m.kode}
                                {m.telepon ? ` · ${m.telepon}` : ''}
                              </div>
                            </div>
                            <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          </button>
                        ))
                      )}
                      <div className="p-1.5 bg-zinc-50 dark:bg-slate-800/60 text-right">
                        <button
                          type="button"
                          onClick={() => setMitraDropdownOpen(false)}
                          className="text-[10px] font-semibold text-zinc-500 hover:text-zinc-800 dark:text-slate-400 px-2 py-0.5 cursor-pointer"
                        >
                          Tutup daftar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Jenis Sewa / Jasa */}
            <div className="md:col-span-4">
              <label className="block font-bold text-indigo-950 dark:text-indigo-200 mb-1">
                Jenis Sewa / Jasa <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={kategori}
                onChange={(e) => setKategori(e.target.value.toUpperCase())}
                placeholder="SEWA TRUCK MITRA"
                className="w-full px-3 py-2 border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 rounded-xl font-bold uppercase text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-indigo-600"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {PRESET_JENIS_SEWA.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setKategori(preset)}
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                      kategori === preset
                        ? 'bg-indigo-600 text-white border-indigo-700'
                        : 'bg-white dark:bg-slate-900 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                    }`}
                  >
                    {preset.replace(' MITRA', '')}
                  </button>
                ))}
              </div>
            </div>

            {/* Divisi Pemakai */}
            <div className="md:col-span-3">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Divisi Pemakai <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={divisi}
                onChange={(e) => setDivisi(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl font-semibold text-zinc-900 dark:text-slate-100"
              >
                {allDivisiList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
                <option value={TANPA_DIVISI_VALUE}>Tanpa Divisi (Umum / Non-Divisi)</option>
              </select>
            </div>
          </div>

          {/* Row 2: 3 Metode Pembayaran */}
          <div>
            <label className="block font-bold text-indigo-950 dark:text-indigo-200 mb-1.5">
              Metode Pembayaran ke Mitra <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setMetode('HUTANG_MITRA')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  metode === 'HUTANG_MITRA'
                    ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100 border-zinc-300 dark:border-slate-700 hover:border-indigo-400'
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs">
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span>KASBON / HUTANG PT KE MITRA</span>
                </div>
                <div
                  className={`text-[10px] mt-1 leading-snug ${
                    metode === 'HUTANG_MITRA' ? 'text-indigo-100' : 'text-zinc-500 dark:text-slate-400'
                  }`}
                >
                  Dicatat sebagai kasbon/hutang PT · Masuk Rekening Koran Mitra &amp; bisa Kliring Silang atau Bayar Titipan nanti
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMetode('TUNAI')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  metode === 'TUNAI'
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100 border-zinc-300 dark:border-slate-700 hover:border-emerald-400'
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs">
                  <Banknote className="w-4 h-4 shrink-0" />
                  <span>BAYAR TUNAI (KAS01)</span>
                </div>
                <div
                  className={`text-[10px] mt-1 leading-snug ${
                    metode === 'TUNAI' ? 'text-emerald-100' : 'text-zinc-500 dark:text-slate-400'
                  }`}
                >
                  Langsung lunas tunai · Memotong saldo Kas Tunai KAS01 sekarang
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMetode('TRANSFER')}
                className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  metode === 'TRANSFER'
                    ? 'bg-sky-600 text-white border-sky-700 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100 border-zinc-300 dark:border-slate-700 hover:border-sky-400'
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs">
                  <CreditCard className="w-4 h-4 shrink-0" />
                  <span>BAYAR TRANSFER BANK</span>
                </div>
                <div
                  className={`text-[10px] mt-1 leading-snug ${
                    metode === 'TRANSFER' ? 'text-sky-100' : 'text-zinc-500 dark:text-slate-400'
                  }`}
                >
                  Langsung lunas via transfer · Memotong saldo rekening Bank pilihan
                </div>
              </button>
            </div>

            {metode === 'TRANSFER' && (
              <div className="mt-3">
                <RekeningColorPicker
                  label="Pilih Rekening Bank Sumber Transfer *"
                  value={bankRekening}
                  onChange={setBankRekening}
                  accounts={activeBankAccounts}
                  compact
                />
              </div>
            )}

            {metode === 'HUTANG_MITRA' && (
              <div className="mt-3 p-3 rounded-xl bg-indigo-100/75 dark:bg-indigo-950/50 border border-indigo-300 dark:border-indigo-800 text-[11px] text-indigo-950 dark:text-indigo-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Kas/Bank belum terpotong sekarang:</strong> Nominal otomatis menambah saldo <strong>Hutang PT / Hak Mitra</strong> pada <strong>Rekening Koran {selectedMitraObj ? selectedMitraObj.nama : 'Mitra'}</strong>. Nanti tinggal dilunasi di menu <strong>Pembayaran PT ke Mitra</strong> atau otomatis <strong>Kliring Silang</strong> jika Mitra punya Bon ke PT.
                </span>
              </div>
            )}
          </div>

          {/* Row 3: Qty x Satuan x Tarif + Total Nominal */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-2">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Qty / Rit
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={qty}
                onChange={(e) => handleQtyOrHargaChange(e.target.value, hargaSatuan)}
                placeholder="1"
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl font-mono tabular-nums text-zinc-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Satuan
              </label>
              <input
                type="text"
                value={satuan}
                onChange={(e) => setSatuan(e.target.value.toUpperCase())}
                placeholder="RIT"
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl font-mono uppercase text-zinc-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Tarif Per Rit / Hari (Opsional)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={hargaSatuan}
                onChange={(e) => handleQtyOrHargaChange(qty, e.target.value)}
                placeholder="Otomatis hitung total"
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl font-mono tabular-nums text-zinc-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block font-bold text-indigo-950 dark:text-indigo-200 mb-1">
                Total Nominal Sewa (Rp) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 font-bold text-zinc-400">Rp</span>
                <input
                  type="number"
                  required
                  min="0"
                  value={nominal}
                  onChange={(e) => setNominal(e.target.value)}
                  placeholder="0"
                  className="w-full pl-9 pr-3 py-2 border-2 border-indigo-400 bg-white dark:bg-slate-900 rounded-xl font-mono tabular-nums font-bold text-sm text-zinc-950 dark:text-slate-50 focus:outline-none focus:border-indigo-700"
                />
              </div>
            </div>
          </div>

          {/* Row 4: Catatan + Tanggal + Submit */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
            <div className="md:col-span-6">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Catatan (Nopol Truck / Rute / Muatan / Sopir)
              </label>
              <input
                type="text"
                value={keterangan}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Cth: Sewa Truck BE 8123 XX angkut kopi dari kebun ke gudang"
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl text-zinc-900 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                Tanggal Transaksi
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl font-mono tabular-nums font-semibold text-zinc-800 dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={
                  submitting ||
                  !selectedMitraObj ||
                  nominal.trim() === '' ||
                  Number.isNaN(Number(nominal)) ||
                  Number(nominal) < 0
                }
                className={`w-full py-2.5 px-4 disabled:opacity-50 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  metode === 'HUTANG_MITRA'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : metode === 'TUNAI'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {submitting
                    ? 'Menyimpan...'
                    : metode === 'HUTANG_MITRA'
                    ? 'Simpan Kasbon / Hutang PT'
                    : metode === 'TUNAI'
                    ? 'Simpan Bayar Tunai'
                    : 'Simpan Bayar Transfer'}
                </span>
              </button>
            </div>
          </div>

          <ImageUploadZone
            label="Foto Nota / Surat Jalan Sewa Truck (Opsional)"
            sublabel="Bukti sewa armada atau tanda terima dari mitra"
            value={fotoKuitansi}
            onChange={setFotoKuitansi}
          />
        </form>
      </div>

      {/* RIWAYAT SEWA TRUCK / JASA MITRA */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div className="p-4 border-b border-zinc-200 dark:border-slate-700/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-zinc-900 dark:text-slate-100">
              Riwayat Sewa Truck / Armada / Jasa dari Mitra ({filteredRecords.length})
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-slate-400">
              Seluruh transaksi sewa truck/jasa mitra yang tercatat (Kasbon/Hutang PT, Tunai, maupun Transfer)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama mitra / nopol / catatan..."
                className="pl-8 pr-3 py-1.5 w-56 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-zinc-900 dark:text-slate-100"
              />
            </div>

            <select
              value={filterMetode}
              onChange={(e) => setFilterMetode(e.target.value as any)}
              className="px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-semibold text-zinc-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Metode</option>
              <option value="HUTANG_MITRA">Kasbon / Hutang PT ke Mitra</option>
              <option value="TUNAI">Bayar Tunai (KAS01)</option>
              <option value="TRANSFER">Bayar Transfer Bank</option>
            </select>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-zinc-400" />
              <select
                value={filterBulan}
                onChange={(e) => setFilterBulan(e.target.value)}
                className="bg-transparent font-semibold text-zinc-800 dark:text-slate-100 focus:outline-none"
              >
                <option value="ALL">Semua Bulan</option>
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {ym}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 dark:bg-slate-800/70 text-[11px] uppercase tracking-wider text-zinc-600 dark:text-slate-300 border-b border-zinc-200 dark:border-slate-700/80">
              <tr>
                <th className="py-2.5 px-3">Tanggal &amp; ID</th>
                <th className="py-2.5 px-3">Mitra Pemilik Truck</th>
                <th className="py-2.5 px-3">Jenis &amp; Divisi</th>
                <th className="py-2.5 px-3">Rincian / Catatan</th>
                <th className="py-2.5 px-3 text-right">Nominal</th>
                <th className="py-2.5 px-3">Metode Pembayaran</th>
                <th className="py-2.5 px-3 text-center">Nota</th>
                <th className="py-2.5 px-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500 dark:text-slate-400">
                    Belum ada catatan Sewa Truck / Jasa Mitra pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((item) => {
                  const isHutang = item.rekeningSumber === 'HUTANG_MITRA';
                  const isTunai = item.rekeningSumber === 'KAS01';
                  return (
                    <tr
                      key={item.idTransaksi}
                      className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {item.tanggal}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400">
                          {item.idTransaksi}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-zinc-900 dark:text-slate-100">
                          {item.namaMitra || item.penerima || '-'}
                        </div>
                        {item.idMitra && onOpenMitraStatement && (
                          <button
                            type="button"
                            onClick={() => onOpenMitraStatement(item.idMitra!)}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline mt-0.5 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Buka Rekening Koran</span>
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-zinc-900 dark:text-slate-100">
                          {item.kategori}
                        </div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          {isTanpaDivisi(item.divisi) ? 'Tanpa Divisi' : item.divisi}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="font-medium text-zinc-800 dark:text-slate-200">
                          {item.keterangan}
                        </div>
                        {item.qty && item.qty > 0 ? (
                          <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400 mt-0.5">
                            {item.qty} {item.satuan || 'RIT'}
                            {item.hargaSatuan && item.hargaSatuan > 0
                              ? ` × ${formatRupiah(item.hargaSatuan)}`
                              : ''}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                        {formatRupiah(Math.abs(Number(item.nominal) || 0))}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {isHutang ? (
                          <span className="inline-flex flex-col px-2 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-700 text-indigo-900 dark:text-indigo-200 font-bold text-[10px]">
                            <span>KASBON / HUTANG PT</span>
                            <span className="font-normal opacity-80">Rek. Koran Mitra (TIT01)</span>
                          </span>
                        ) : isTunai ? (
                          <span className="inline-flex flex-col px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-bold text-[10px]">
                            <span>LUNAS TUNAI</span>
                            <span className="font-normal font-mono opacity-80">KAS01</span>
                          </span>
                        ) : (
                          <span className="inline-flex flex-col px-2 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 font-bold text-[10px]">
                            <span>LUNAS TRANSFER</span>
                            <span className="font-normal font-mono opacity-80">
                              {item.rekeningSumber}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {item.fotoKuitansi ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPhoto({
                                imageUrl: item.fotoKuitansi!,
                                title: `${item.kategori} — ${item.namaMitra || item.penerima || ''}`,
                                nomorBukti: item.idTransaksi,
                                namaMitra: item.namaMitra || item.penerima || item.divisi,
                                tanggal: item.tanggal,
                                nominalText: formatRupiah(Math.abs(Number(item.nominal) || 0)),
                                keterangan: item.keterangan,
                              })
                            }
                            className="p-1.5 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Lihat Foto Nota"
                          >
                            <Camera className="w-3.5 h-3.5 mx-auto" />
                          </button>
                        ) : (
                          <span className="text-zinc-300 dark:text-slate-600">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditTxId(item.idTransaksi)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-700 dark:text-slate-200 hover:text-white border border-zinc-200 dark:border-slate-700 text-[10px] font-semibold transition-colors cursor-pointer"
                            title="Edit transaksi"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition-colors cursor-pointer"
                            title="Batalkan & Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredRecords.length > 0 && (
              <tfoot className="bg-zinc-50 dark:bg-slate-800/80 border-t-2 border-zinc-200 dark:border-slate-700 font-bold text-zinc-900 dark:text-slate-100">
                <tr>
                  <td colSpan={4} className="py-2.5 px-3 text-right uppercase text-[11px]">
                    Total ({filteredRecords.length} Transaksi)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300 whitespace-nowrap">
                    {formatRupiah(stats.totalAll)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Preview Foto Nota */}
      {previewPhoto && (
        <FotoNotaPreviewModal
          isOpen={true}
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

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-800/70">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-zinc-900 dark:text-slate-100">
                Hapus Catatan Sewa Mitra?
              </h3>
              <p className="text-xs text-zinc-600 dark:text-slate-300 leading-relaxed">
                Yakin membatalkan{' '}
                <strong className="text-zinc-900 dark:text-slate-100">
                  "{deleteTarget.keterangan}"
                </strong>
                ?{' '}
                {deleteTarget.rekeningSumber === 'HUTANG_MITRA'
                  ? 'Catatan Kasbon / Hutang PT ke Mitra di Rekening Koran juga akan ikut dibatalkan.'
                  : 'Saldo Kas/Bank PT akan dipulihkan otomatis.'}
              </p>
            </div>
            <div className="flex items-center space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="flex-1 py-2 px-3 rounded-xl border border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 font-semibold text-xs hover:bg-zinc-50 dark:hover:bg-slate-800/80 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="flex-1 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs cursor-pointer"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Edit Modal */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(editTxId)}
        transactionId={editTxId}
        jenisHint="PENGELUARAN_DIVISI"
        onClose={() => setEditTxId(null)}
        onSuccess={() => {
          loadData();
          onRefresh();
        }}
      />
    </div>
  );
};
