import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileText,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Calendar,
  RefreshCw,
  Printer,
  Download,
  Image,
  X,
  CreditCard,
  User,
  Building2,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Layers,
  ChevronDown,
  CheckCircle2,
  Clock,
  Briefcase,
  Package,
  Wheat,
  HandCoins,
  Receipt,
  Eye,
  Share2,
  FileDown,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import { UnifiedTransactionItem, RekapSemuaTransaksiResponse } from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { ShareLinkModal } from '../public/ShareLinkModal.tsx';
import { ExportLaporanPdfModal } from './ExportLaporanPdfModal.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import { extractDateParts, NAMA_BULAN_INDO } from '../../utils/exportRekapTransaksiPdf.ts';
import type { ReceiptData } from '../common/PrintReceiptModal.tsx';

function getTodayDmy(): string {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function getYesterdayDmy(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function toIsoInputDate(dmy: string): string {
  if (!dmy) return '';
  const parts = dmy.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) return dmy;
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return '';
}

function fromIsoInputDate(ymd: string): string {
  if (!ymd) return '';
  const parts = ymd.split('-');
  if (parts.length === 3) {
    return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
  }
  return ymd;
}

interface Props {
  onRefreshParent?: () => void;
  readOnly?: boolean;
  onPrintReceipt?: (receipt: ReceiptData) => void;
}

export const RekapSemuaTransaksiHarianView: React.FC<Props> = ({
  onRefreshParent,
  readOnly = false,
  onPrintReceipt,
}) => {
  const nowInit = new Date();
  const defaultMonth = String(nowInit.getMonth() + 1).padStart(2, '0');
  const defaultYear = String(nowInit.getFullYear());

  // 1. Filter States
  const [selectedDateMode, setSelectedDateMode] = useState<
    'HARI_INI' | 'KEMARIN' | 'PILIH_TANGGAL' | 'BULANAN' | 'SEMUA'
  >('HARI_INI');
  const [customDate, setCustomDate] = useState<string>(getTodayDmy());
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [selectedYear, setSelectedYear] = useState<string>(defaultYear);
  
  // Fokus Mode: KASIR_ONLY (Default: Uang Keluar Masuk Kasir KAS01) vs SEMUA_REKENING
  const [fokusMode, setFokusMode] = useState<'KASIR_ONLY' | 'SEMUA_REKENING'>('KASIR_ONLY');

  // Arus Uang: ALL, MASUK, KELUAR, MUTASI, NON_TUNAI
  const [filterArusUang, setFilterArusUang] = useState<string>('ALL');
  
  // Jenis Transaksi
  const [filterJenis, setFilterJenis] = useState<string>('ALL');
  
  // Pihak Terkait (Nama)
  const [filterNama, setFilterNama] = useState<string>('ALL');
  const [searchQueryNama, setSearchQueryNama] = useState<string>('');
  
  // Search Bar (ID Transaksi, No Nota, Rekening, dll)
  const [searchTransaksi, setSearchTransaksi] = useState<string>('');

  // 2. Data & Loading States
  const [loading, setLoading] = useState<boolean>(true);
  const [rekapData, setRekapData] = useState<RekapSemuaTransaksiResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 3. Lightbox Preview, Share Modal, Export PDF Modal, Edit Transaksi Modal & Progressive Row Limit
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [pdfModalOpen, setPdfModalOpen] = useState<boolean>(false);
  const [editModalTarget, setEditModalTarget] = useState<{ id: string; jenis?: string } | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<{
    id: string;
    jenis: string;
    tanggal: string;
    pihakTerkait: string;
    rincian: string;
    nominal: number;
    batchItemIds?: string[];
  } | null>(null);
  const [deletingTx, setDeletingTx] = useState<boolean>(false);
  const [deleteTxError, setDeleteTxError] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(80);
  const [resetKasirModalOpen, setResetKasirModalOpen] = useState<boolean>(false);
  const [resettingKasir, setResettingKasir] = useState<boolean>(false);
  const [kasirSyncBanner, setKasirSyncBanner] = useState<string>('');

  // Determine active query date for API ('ALL' is fetched for BULANAN & SEMUA)
  const activeTanggalParam = useMemo(() => {
    if (selectedDateMode === 'HARI_INI') return getTodayDmy();
    if (selectedDateMode === 'KEMARIN') return getYesterdayDmy();
    if (selectedDateMode === 'PILIH_TANGGAL') return customDate;
    return 'ALL';
  }, [selectedDateMode, customDate]);

  // Human-readable active period label
  const activePeriodDisplay = useMemo(() => {
    if (selectedDateMode === 'BULANAN') {
      const namaBulan = NAMA_BULAN_INDO[selectedMonth] || selectedMonth;
      return `Bulan ${namaBulan} ${selectedYear}`;
    }
    if (activeTanggalParam === 'ALL') return 'Seluruh Periode';
    return activeTanggalParam;
  }, [selectedDateMode, selectedMonth, selectedYear, activeTanggalParam]);

  // Available years derived from recorded dates + recent years
  const availableYears = useMemo(() => {
    const yearSet = new Set<string>([
      defaultYear,
      String(Number(defaultYear) - 1),
      String(Number(defaultYear) - 2),
    ]);
    rekapData?.daftarTanggalTersedia?.forEach((tgl) => {
      const parts = extractDateParts(tgl);
      if (parts?.year) yearSet.add(parts.year);
    });
    return Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  }, [rekapData?.daftarTanggalTersedia, defaultYear]);

  // Summary of active sub-filters for PDF audit metadata
  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (filterArusUang !== 'ALL') parts.push(`Arus Uang: ${filterArusUang}`);
    if (filterJenis !== 'ALL') parts.push(`Jenis: ${filterJenis}`);
    if (filterNama !== 'ALL') parts.push(`Pihak: ${filterNama}`);
    if (searchQueryNama.trim()) parts.push(`Cari Nama: "${searchQueryNama.trim()}"`);
    if (searchTransaksi.trim()) parts.push(`Kata Kunci: "${searchTransaksi.trim()}"`);
    return parts.length > 0 ? parts.join(' | ') : 'Seluruh Arus Uang, Kategori & Pihak Terkait';
  }, [filterArusUang, filterJenis, filterNama, searchQueryNama, searchTransaksi]);

  const [kas01SaldoLive, setKas01SaldoLive] = useState<number | null>(null);

  // Load Transactions from API
  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      const [res, rekList] = await Promise.all([
        api.getSemuaTransaksi({
          tanggal: activeTanggalParam,
          hanyaKasir: fokusMode === 'KASIR_ONLY',
        }),
        api.getRekening().catch(() => []),
      ]);
      setRekapData(res);
      if (Array.isArray(rekList) && rekList.length > 0) {
        const kas01 = rekList.find((r) => r.kode === 'KAS01');
        if (kas01) {
          setKas01SaldoLive(Math.round(Number(kas01.saldoSaatIni) || 0));
        }
      }
    } catch (err: any) {
      console.error('Error loading all transactions:', err);
      if (!silent) setErrorMsg(err.message || 'Gagal memuat rekapan transaksi');
    } finally {
      setLoading(false);
    }
  }, [activeTanggalParam, fokusMode]);

  useEffect(() => {
    loadData(Boolean(rekapData));
  }, [loadData]);

  useEffect(() => {
    const onErpUpdated = () => loadData(true);
    window.addEventListener('erp:data-updated', onErpUpdated);
    return () => window.removeEventListener('erp:data-updated', onErpUpdated);
  }, [loadData]);

  const handleConfirmResetKasir = async () => {
    setResettingKasir(true);
    setErrorMsg(null);
    try {
      const res = await api.resetSaldoAwalKasir(true);
      setResetKasirModalOpen(false);
      setKasirSyncBanner(res.message || 'Saldo Awal Kasir (KAS01) berhasil diset ke Rp 0 & disinkronkan.');
      setTimeout(() => setKasirSyncBanner(''), 6000);
      await loadData(false);
      onRefreshParent?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyinkronkan Saldo Awal Kasir ke Rp 0');
    } finally {
      setResettingKasir(false);
    }
  };

  // Client-side instant refinement filters
  const filteredTransactions = useMemo(() => {
    if (!rekapData?.transactions) return [];
    let list = rekapData.transactions;

    // Filter Bulanan (Month & Year) when mode is BULANAN
    if (selectedDateMode === 'BULANAN') {
      list = list.filter((tx) => {
        const parts = extractDateParts(tx.tanggal);
        if (!parts) return false;
        return parts.month === selectedMonth && parts.year === selectedYear;
      });
    }

    // Filter Arus Uang
    if (filterArusUang !== 'ALL') {
      if (fokusMode === 'KASIR_ONLY') {
        if (filterArusUang === 'MASUK') {
          list = list.filter((tx) => tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK');
        } else if (filterArusUang === 'KELUAR') {
          list = list.filter((tx) => tx.arahKasir === 'KELUAR' || tx.arahKasir === 'MUTASI_KELUAR');
        } else {
          list = list.filter((tx) => tx.arusUang === filterArusUang);
        }
      } else {
        list = list.filter((tx) => tx.arusUang === filterArusUang);
      }
    }

    // Filter Jenis Transaksi
    if (filterJenis !== 'ALL') {
      list = list.filter((tx) => tx.jenis === filterJenis);
    }

    // Filter Nama (Dropdown selection)
    if (filterNama !== 'ALL') {
      list = list.filter((tx) => tx.pihakTerkait.toLowerCase() === filterNama.toLowerCase());
    }

    // Filter Nama (Search query text)
    if (searchQueryNama.trim()) {
      const q = searchQueryNama.toLowerCase();
      list = list.filter((tx) => tx.pihakTerkait.toLowerCase().includes(q));
    }

    // Filter Transaksi Search (ID Transaksi, No Faktur, Rekening, Deskripsi, Detail Item, Batch IDs)
    if (searchTransaksi.trim()) {
      const q = searchTransaksi.toLowerCase();
      list = list.filter(
        (tx) =>
          tx.id.toLowerCase().includes(q) ||
          tx.deskripsi.toLowerCase().includes(q) ||
          tx.rekening.toLowerCase().includes(q) ||
          tx.metode.toLowerCase().includes(q) ||
          tx.jenisLabel.toLowerCase().includes(q) ||
          (tx.batchItemIds || []).some((cid) => cid.toLowerCase().includes(q)) ||
          (tx.itemsDetail || []).some((it) => it.nama.toLowerCase().includes(q))
      );
    }

    return list;
  }, [
    rekapData,
    selectedDateMode,
    selectedMonth,
    selectedYear,
    filterArusUang,
    filterJenis,
    filterNama,
    searchQueryNama,
    searchTransaksi,
    fokusMode,
  ]);

  useEffect(() => {
    setVisibleLimit(80);
  }, [
    selectedDateMode,
    customDate,
    selectedMonth,
    selectedYear,
    filterArusUang,
    filterJenis,
    filterNama,
    searchQueryNama,
    searchTransaksi,
    fokusMode,
  ]);

  const displayedTransactions = useMemo(
    () => filteredTransactions.slice(0, visibleLimit),
    [filteredTransactions, visibleLimit]
  );

  // Computed Totals for filtered view (Kasir-centric when fokusMode === 'KASIR_ONLY')
  const computedSummary = useMemo(() => {
    const totalTransaksi = filteredTransactions.length;
    if (fokusMode === 'KASIR_ONLY') {
      const totalMasuk = filteredTransactions.reduce(
        (s, tx) => s + (tx.nominalKasirMasuk ?? tx.nominalMasuk ?? 0),
        0
      );
      const totalKeluar = filteredTransactions.reduce(
        (s, tx) => s + (tx.nominalKasirKeluar ?? tx.nominalKeluar ?? 0),
        0
      );
      const netCashflow = totalMasuk - totalKeluar;
      const masukCount = filteredTransactions.filter(
        (tx) =>
          tx.arahKasir === 'MASUK' ||
          tx.arahKasir === 'MUTASI_MASUK' ||
          (tx.nominalKasirMasuk || 0) > 0
      ).length;
      const keluarCount = filteredTransactions.filter(
        (tx) =>
          tx.arahKasir === 'KELUAR' ||
          tx.arahKasir === 'MUTASI_KELUAR' ||
          (tx.nominalKasirKeluar || 0) > 0
      ).length;
      const mutasiCount = filteredTransactions.filter((tx) => tx.arusUang === 'MUTASI').length;
      return {
        totalTransaksi,
        totalMasuk,
        totalKeluar,
        netCashflow,
        totalNonTunai: 0,
        masukCount,
        keluarCount,
        mutasiCount,
        nonTunaiCount: 0,
      };
    }

    const totalMasuk = filteredTransactions.reduce((s, tx) => s + tx.nominalMasuk, 0);
    const totalKeluar = filteredTransactions.reduce((s, tx) => s + tx.nominalKeluar, 0);
    const netCashflow = totalMasuk - totalKeluar;
    const totalNonTunai = filteredTransactions
      .filter((tx) => tx.arusUang === 'NON_TUNAI')
      .reduce((s, tx) => s + tx.nominal, 0);

    const masukCount = filteredTransactions.filter((tx) => tx.arusUang === 'MASUK').length;
    const keluarCount = filteredTransactions.filter((tx) => tx.arusUang === 'KELUAR').length;
    const mutasiCount = filteredTransactions.filter((tx) => tx.arusUang === 'MUTASI').length;
    const nonTunaiCount = filteredTransactions.filter((tx) => tx.arusUang === 'NON_TUNAI').length;

    return {
      totalTransaksi,
      totalMasuk,
      totalKeluar,
      netCashflow,
      totalNonTunai,
      masukCount,
      keluarCount,
      mutasiCount,
      nonTunaiCount,
    };
  }, [filteredTransactions, fokusMode]);

  // Ringkasan Rekonsiliasi Kasir (KAS01) Murni Per Hari: Saldo Awal Kasir = Rp 0, mengejar balik Rp 0 saat kembali ke Berangkas
  const activeKasirSummary = useMemo(() => {
    if (activeTanggalParam !== 'ALL' && rekapData?.kasirSummary) {
      const ks = rekapData.kasirSummary;
      const setorKeBerangkas =
        ks.setorKeBerangkasKasir !== undefined ? ks.setorKeBerangkasKasir : ks.mutasiKeluarKasir;
      const mutasiKeluarNonBerangkas =
        ks.mutasiKeluarNonBerangkasKasir !== undefined
          ? ks.mutasiKeluarNonBerangkasKasir
          : Math.max(0, ks.mutasiKeluarKasir - setorKeBerangkas);
      const saldoSebelumSetor =
        ks.saldoSebelumSetorBerangkas !== undefined
          ? ks.saldoSebelumSetorBerangkas
          : ks.totalMasukKasir - (ks.uangKeluarOperasionalKasir + mutasiKeluarNonBerangkas);
      const selisihHarian =
        ks.selisihKasirHarian !== undefined ? ks.selisihKasirHarian : ks.saldoAkhirKasir;

      return {
        saldoAwalKasir: 0,
        uangMasukOperasionalKasir: ks.uangMasukOperasionalKasir,
        mutasiMasukKasir: ks.mutasiMasukKasir,
        uangKeluarOperasionalKasir: ks.uangKeluarOperasionalKasir,
        mutasiKeluarNonBerangkasKasir: mutasiKeluarNonBerangkas,
        setorKeBerangkasKasir: setorKeBerangkas,
        totalMasukKasir: ks.totalMasukKasir,
        totalKeluarKasir: ks.totalKeluarKasir,
        saldoSebelumSetorBerangkas: saldoSebelumSetor,
        saldoAkhirKasir: ks.saldoAkhirKasir,
        selisihKasirHarian: selisihHarian,
      };
    }

    // Mode BULANAN / SEMUA: tetap mulai dari Saldo Awal = Rp 0 pada periode tersebut tanpa terdistorsi filter teks
    let periodRows = (rekapData?.transactions || []).filter((tx) => Boolean(tx.isArusKasKasir));
    if (selectedDateMode === 'BULANAN') {
      periodRows = periodRows.filter((tx) => {
        const parts = extractDateParts(tx.tanggal);
        return Boolean(parts && parts.month === selectedMonth && parts.year === selectedYear);
      });
    }
    const uangMasukOperasionalKasir = periodRows
      .filter((tx) => tx.jenis !== 'TRANSFER_REKENING')
      .reduce((s, tx) => s + (tx.nominalKasirMasuk || 0), 0);
    const mutasiMasukKasir = periodRows
      .filter((tx) => tx.jenis === 'TRANSFER_REKENING')
      .reduce((s, tx) => s + (tx.nominalKasirMasuk || 0), 0);
    const uangKeluarOperasionalKasir = periodRows
      .filter((tx) => tx.jenis !== 'TRANSFER_REKENING')
      .reduce((s, tx) => s + (tx.nominalKasirKeluar || 0), 0);
    const transferKeluarRows = periodRows.filter(
      (tx) => tx.jenis === 'TRANSFER_REKENING' && (tx.nominalKasirKeluar || 0) > 0
    );
    const setorKeBerangkasKasir = transferKeluarRows
      .filter((tx) => /berangkas|brankas|brk01/i.test(`${tx.jenisLabel} ${tx.rekening}`))
      .reduce((s, tx) => s + (tx.nominalKasirKeluar || 0), 0);
    const mutasiKeluarKasir = transferKeluarRows.reduce(
      (s, tx) => s + (tx.nominalKasirKeluar || 0),
      0
    );
    const mutasiKeluarNonBerangkasKasir = Math.max(0, mutasiKeluarKasir - setorKeBerangkasKasir);
    const totalMasukKasir = uangMasukOperasionalKasir + mutasiMasukKasir;
    const totalKeluarKasir = uangKeluarOperasionalKasir + mutasiKeluarKasir;
    const saldoSebelumSetorBerangkas =
      totalMasukKasir - (uangKeluarOperasionalKasir + mutasiKeluarNonBerangkasKasir);
    const saldoAkhirKasir = saldoSebelumSetorBerangkas - setorKeBerangkasKasir;

    return {
      saldoAwalKasir: 0,
      uangMasukOperasionalKasir,
      mutasiMasukKasir,
      uangKeluarOperasionalKasir,
      mutasiKeluarNonBerangkasKasir,
      setorKeBerangkasKasir,
      totalMasukKasir,
      totalKeluarKasir,
      saldoSebelumSetorBerangkas,
      saldoAkhirKasir,
      selisihKasirHarian: saldoAkhirKasir,
    };
  }, [activeTanggalParam, rekapData, selectedDateMode, selectedMonth, selectedYear]);

  // Print Action
  const handlePrint = () => {
    window.print();
  };

  // Export CSV Action
  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) return;
    const headers = [
      'No Transaksi',
      'Tanggal',
      'Jam',
      'Jenis Transaksi',
      'Arus Uang',
      'Pihak Terkait (Nama)',
      'Deskripsi / Rincian',
      'Rekening Terkait',
      'Nominal (Rp)',
      'Nominal Masuk (Rp)',
      'Nominal Keluar (Rp)',
      'Metode',
      'Status',
    ];

    const rows = filteredTransactions.map((tx) => [
      `"${tx.id}"`,
      `"${tx.tanggal}"`,
      `"${tx.jam}"`,
      `"${tx.jenisLabel}"`,
      `"${tx.arusUangLabel}"`,
      `"${tx.pihakTerkait.replace(/"/g, '""')}"`,
      `"${tx.deskripsi.replace(/"/g, '""')}"`,
      `"${tx.rekening}"`,
      tx.nominal,
      tx.nominalMasuk,
      tx.nominalKeluar,
      `"${tx.metode}"`,
      `"${tx.status}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Rekap_Transaksi_${activePeriodDisplay.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="no-print p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 text-xs font-medium flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-600 dark:text-rose-400 hover:text-rose-900 dark:hover:text-rose-300 font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Printable Letterhead (Visible ONLY during window.print) */}
      <div className="hidden print:block border-b-2 border-zinc-900 pb-3 mb-4 text-zinc-900 dark:text-slate-100">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-black tracking-tight uppercase">PT. WIJAYA AGRO PERKASA</h1>
            <p className="text-xs text-zinc-700 dark:text-slate-200">Sentra Agrobisnis, Pergudangan Hasil Bumi &amp; Perdagangan</p>
            <p className="text-xs font-semibold text-zinc-900 dark:text-slate-100 mt-0.5">
              LAPORAN JURNAL REKAPITULASI TRANSAKSI KEUANGAN
            </p>
          </div>
          <div className="text-right text-xs">
            <div className="font-bold">
              Periode: {activePeriodDisplay}
            </div>
            <div className="text-zinc-500 dark:text-slate-400 text-[10px]">Dicetak: {new Date().toLocaleString('id-ID')} WIB</div>
            <div className="text-zinc-600 dark:text-slate-300 font-mono text-[10px]">
              Total Transaksi: {filteredTransactions.length} Record
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-xs border border-zinc-300 dark:border-slate-700 p-2.5 rounded bg-zinc-50 dark:bg-slate-800/60">
          <div>
            <div className="text-zinc-500 dark:text-slate-400 text-[10px] uppercase font-bold">Total Uang Masuk</div>
            <div className="font-bold text-emerald-700 dark:text-emerald-300 font-mono">+{formatRupiah(computedSummary.totalMasuk)}</div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-slate-400 text-[10px] uppercase font-bold">Total Uang Keluar</div>
            <div className="font-bold text-rose-700 dark:text-rose-300 font-mono">-{formatRupiah(computedSummary.totalKeluar)}</div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-slate-400 text-[10px] uppercase font-bold">Arus Kas Bersih</div>
            <div className="font-bold text-blue-800 dark:text-blue-300 font-mono">
              {computedSummary.netCashflow >= 0 ? '+' : ''}
              {formatRupiah(computedSummary.netCashflow)}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-slate-400 text-[10px] uppercase font-bold">Total Piutang / Bon</div>
            <div className="font-bold text-purple-800 dark:text-purple-300 font-mono">{formatRupiah(computedSummary.totalNonTunai)}</div>
          </div>
        </div>
      </div>

      {/* 1. Header & Actions Bar (Hidden during print) */}
      <div className="no-print flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-2 border-b border-zinc-200 dark:border-slate-700/80">
        <div>
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-700 text-white shadow-md">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-slate-100 tracking-tight">
                  {fokusMode === 'KASIR_ONLY'
                    ? 'Rekapan Arus Kas Kasir Harian (KAS01)'
                    : 'Rekapan Semua Transaksi Harian'}
                </h1>
                <span className="text-xs font-semibold text-zinc-500 dark:text-slate-400">
                  · {fokusMode === 'KASIR_ONLY' ? 'Saldo Awal Rp 0 Per Hari' : 'Semua Rekening & Non-Tunai'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
                {fokusMode === 'KASIR_ONLY'
                  ? 'Saldo awal kasir dimulai dari Rp 0 setiap hari (mandiri per tanggal, tidak menarik hari lain). Saat uang dikembalikan ke Berangkas, saldo kasir mengejar kembali ke Rp 0.'
                  : 'Pusat rekapan lengkap seluruh transaksi kasir, transfer bank, kulakan supplier, hasil bumi, nota silang, kasbon & biaya divisi.'}
              </p>
            </div>
          </div>
        </div>

        {/* Top Control Buttons */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              loadData();
              if (onRefreshParent) onRefreshParent();
            }}
            disabled={loading}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            title="Muat ulang seluruh data transaksi"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-600 dark:text-cyan-400' : 'text-zinc-500 dark:text-slate-400'}`} />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredTransactions.length === 0}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
            title="Download file CSV"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setPdfModalOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer"
            title="Unduh Laporan Bulanan / Harian dalam format PDF untuk arsip fisik atau audit eksternal"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF (Bulanan / Audit)</span>
          </button>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-2 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 rounded-lg text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            title="Bagikan link laporan ke user lain (Hanya Baca / Read-Only)"
          >
            <Share2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Bagikan Link</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-cyan-700 hover:bg-cyan-800 text-white rounded-lg text-xs font-bold shadow-sm transition-colors cursor-pointer"
            title="Cetak tampilan rekapan ke printer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Rekap</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher: Fokus Arus Kas Kasir (KAS01) vs Semua Rekening */}
      <div className="no-print bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="text-xs text-emerald-950 dark:text-emerald-200">
          <div className="font-bold">
            Mode Tampilan Rekapan:{' '}
            {fokusMode === 'KASIR_ONLY'
              ? 'Fokus Arus Kas Kasir (KAS01 — Uang Masuk & Keluar Kasir)'
              : 'Seluruh Rekening (Kasir + Bank + Non-Tunai)'}
          </div>
          <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300">
            {fokusMode === 'KASIR_ONLY'
              ? 'Hanya menampilkan transaksi yang benar-benar menambah atau mengurangi uang tunai di laci Kasir (KAS01).'
              : 'Menampilkan seluruh transaksi termasuk Transfer Bank, Kasbon/Piutang, Titipan Panen, dan Nota Silang.'}
          </div>
        </div>
        <div className="inline-flex p-1 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 shadow-2xs shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setFokusMode('KASIR_ONLY');
              if (filterArusUang === 'NON_TUNAI') setFilterArusUang('ALL');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              fokusMode === 'KASIR_ONLY'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
            }`}
          >
            Fokus Arus Kas Kasir (KAS01)
          </button>
          <button
            type="button"
            onClick={() => setFokusMode('SEMUA_REKENING')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              fokusMode === 'SEMUA_REKENING'
                ? 'bg-zinc-900 text-white shadow-2xs'
                : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
            }`}
          >
            Semua Rekening &amp; Non-Tunai
          </button>
        </div>
      </div>

      {/* 2. Top Summary KPI Cards for Active Date */}
      <div
        className={`grid grid-cols-2 ${
          fokusMode === 'KASIR_ONLY' ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
        } gap-3`}
      >
        {/* Card 1: Uang di Laci (KAS01) / Total Transaksi */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 text-zinc-500 dark:text-slate-400 text-xs min-w-0">
            <span className="font-semibold truncate">
              {fokusMode === 'KASIR_ONLY'
                ? 'Uang di Laci (KAS01)'
                : 'Total Transaksi'}
            </span>
            <Receipt className="w-4 h-4 text-zinc-400 shrink-0" />
          </div>
          <div className="mt-2 min-w-0">
            {fokusMode === 'KASIR_ONLY' ? (
              <>
                <div
                  className="text-lg sm:text-xl font-black text-zinc-900 dark:text-slate-100 font-mono tabular-nums truncate whitespace-nowrap"
                  title="Sisa uang fisik riil di laci kasir (KAS01) yang sedang berjalan"
                >
                  {formatRupiah(
                    activeTanggalParam !== 'ALL'
                      ? activeKasirSummary.selisihKasirHarian
                      : (kas01SaldoLive ?? activeKasirSummary.saldoAkhirKasir)
                  )}
                </div>
                <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
                  {activeKasirSummary.setorKeBerangkasKasir > 0
                    ? `Sisa laci (setor ${formatRupiahSingkat(activeKasirSummary.setorKeBerangkasKasir)} ke Berangkas)`
                    : `Uang fisik berjalan di laci (${computedSummary.totalTransaksi} mutasi ${activePeriodDisplay})`}
                </div>
              </>
            ) : (
              <>
                <div className="text-2xl font-black text-zinc-900 dark:text-slate-100 font-mono tabular-nums truncate whitespace-nowrap">
                  {computedSummary.totalTransaksi}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
                  {activePeriodDisplay}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Card 2: Uang Masuk */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-gradient-to-b from-white dark:from-slate-900 to-emerald-50/30 dark:to-emerald-950/50 shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5 text-emerald-700 dark:text-emerald-300 text-xs min-w-0">
            <span className="font-semibold flex items-center space-x-1 min-w-0 truncate">
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {fokusMode === 'KASIR_ONLY' ? 'Uang Masuk Kasir (+)' : 'Uang Masuk (Kas & Bank)'}
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
              {computedSummary.masukCount} tx
            </span>
          </div>
          <div className="mt-2 min-w-0">
            <div
              className="text-lg sm:text-xl font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate whitespace-nowrap"
              title={`+${formatRupiah(computedSummary.totalMasuk)}`}
            >
              +{formatRupiahSingkat(computedSummary.totalMasuk)}
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
              {fokusMode === 'KASIR_ONLY'
                ? activeKasirSummary.mutasiMasukKasir > 0
                  ? `Dropping ${formatRupiahSingkat(activeKasirSummary.mutasiMasukKasir)} · Tunai ${formatRupiahSingkat(activeKasirSummary.uangMasukOperasionalKasir)}`
                  : 'Tunai masuk laci kasir (KAS01)'
                : 'Penjualan tunai, pelunasan bon'}
            </div>
          </div>
        </div>

        {/* Card 3: Uang Keluar */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-gradient-to-b from-white dark:from-slate-900 to-rose-50/30 dark:to-rose-950/50 shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-1.5 text-rose-700 dark:text-rose-300 text-xs min-w-0">
            <span className="font-semibold flex items-center space-x-1 min-w-0 truncate">
              <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span className="truncate">
                {fokusMode === 'KASIR_ONLY' ? 'Uang Keluar Kasir (−)' : 'Uang Keluar (Belanja & Biaya)'}
              </span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-rose-800 dark:text-rose-300 font-semibold shrink-0">
              {computedSummary.keluarCount} tx
            </span>
          </div>
          <div className="mt-2 min-w-0">
            <div
              className="text-lg sm:text-xl font-black text-rose-700 dark:text-rose-300 font-mono tabular-nums truncate whitespace-nowrap"
              title={`-${formatRupiah(Math.abs(computedSummary.totalKeluar))}`}
            >
              -{formatRupiahSingkat(Math.abs(computedSummary.totalKeluar))}
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
              {fokusMode === 'KASIR_ONLY'
                ? activeKasirSummary.setorKeBerangkasKasir > 0
                  ? `Operasional ${formatRupiahSingkat(activeKasirSummary.uangKeluarOperasionalKasir)} · Ke Berangkas ${formatRupiahSingkat(activeKasirSummary.setorKeBerangkasKasir)}`
                  : 'Beli HB tunai, biaya & pengembalian berangkas'
                : 'Beli HB, kulakan, bon, biaya divisi'}
            </div>
          </div>
        </div>

        {/* Card 4: Net Cashflow (only in SEMUA_REKENING mode; in KASIR_ONLY mode Card 4 is Selisih below) */}
        {fokusMode !== 'KASIR_ONLY' && (
          <div
            className={`bg-white dark:bg-slate-900 p-4 rounded-xl border shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden ${
              computedSummary.netCashflow >= 0
                ? 'border-blue-200 dark:border-blue-800/70 bg-gradient-to-b from-white dark:from-slate-900 to-blue-50/30 dark:to-blue-950/50'
                : 'border-amber-200 dark:border-amber-800/70 bg-gradient-to-b from-white dark:from-slate-900 to-amber-50/30 dark:to-amber-950/50'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-zinc-600 dark:text-slate-300 text-xs min-w-0">
              <span className="font-semibold flex items-center space-x-1 min-w-0 truncate">
                {computedSummary.netCashflow >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span className="truncate">Arus Kas Bersih (Net)</span>
              </span>
              <span
                className={`text-[10px] font-bold shrink-0 ${
                  computedSummary.netCashflow >= 0 ? 'text-blue-700 dark:text-blue-300' : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {computedSummary.netCashflow >= 0 ? 'SURPLUS' : 'DEFISIT'}
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div
                className={`text-lg sm:text-xl font-black font-mono tabular-nums truncate whitespace-nowrap ${
                  computedSummary.netCashflow >= 0 ? 'text-blue-700 dark:text-blue-300' : 'text-amber-700 dark:text-amber-300'
                }`}
                title={`${computedSummary.netCashflow >= 0 ? '+' : ''}${formatRupiah(computedSummary.netCashflow)}`}
              >
                {computedSummary.netCashflow >= 0 ? '+' : ''}
                {formatRupiahSingkat(computedSummary.netCashflow)}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
                Selisih masuk dikurangi keluar
              </div>
            </div>
          </div>
        )}

        {/* Card 5: Saldo Akhir / Selisih Kasir Target Rp 0 (when KASIR_ONLY) or Non-Tunai / Bon Piutang */}
        {fokusMode === 'KASIR_ONLY' ? (
          <div
            className={`col-span-2 lg:col-span-1 p-4 rounded-xl border shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden ${
              activeKasirSummary.selisihKasirHarian === 0
                ? 'bg-emerald-900 text-white border-emerald-800'
                : activeKasirSummary.selisihKasirHarian > 0
                ? 'bg-teal-950 text-white border-teal-800'
                : 'bg-rose-950 text-white border-rose-800'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-xs min-w-0">
              <span className="font-bold truncate text-white/90">
                Sisa Kas Berjalan di Laci
              </span>
              <span className={`text-[10px] font-mono font-bold shrink-0 px-1.5 py-0.5 rounded ${
                activeKasirSummary.selisihKasirHarian === 0
                  ? 'bg-emerald-800 text-emerald-100'
                  : activeKasirSummary.selisihKasirHarian > 0
                  ? 'bg-teal-800 text-teal-100'
                  : 'bg-rose-800 text-rose-100'
              }`}>
                {activeKasirSummary.selisihKasirHarian === 0
                  ? 'PAS RP 0'
                  : activeKasirSummary.selisihKasirHarian > 0
                  ? 'BERJALAN DI KASIR'
                  : 'SELISIH KURANG'}
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div
                className="text-lg sm:text-xl font-black text-white font-mono tabular-nums truncate whitespace-nowrap"
                title={formatRupiah(activeKasirSummary.selisihKasirHarian)}
              >
                {activeKasirSummary.selisihKasirHarian > 0 ? '+' : ''}
                {formatRupiah(activeKasirSummary.selisihKasirHarian)}
              </div>
              <div className="text-[10px] text-white/85 mt-0.5 truncate">
                {activeKasirSummary.selisihKasirHarian === 0
                  ? 'Tutup buku pas Rp 0 · Seluruhnya telah disetor ke Berangkas'
                  : activeKasirSummary.selisihKasirHarian > 0
                  ? 'Uang fisik tersimpan di laci kasir (belum disetor ke Berangkas)'
                  : 'Selisih lebih setor / pengeluaran melebihi uang masuk'}
              </div>
            </div>
          </div>
        ) : (
          <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs flex flex-col justify-between min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-1.5 text-zinc-600 dark:text-slate-300 text-xs min-w-0">
              <span className="font-semibold flex items-center space-x-1 min-w-0 truncate">
                <HandCoins className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span className="truncate">Piutang / Kasbon Baru</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-purple-800 dark:text-purple-300 font-semibold shrink-0">
                {computedSummary.nonTunaiCount} tx
              </span>
            </div>
            <div className="mt-2 min-w-0">
              <div
                className="text-lg sm:text-xl font-black text-purple-700 dark:text-purple-300 font-mono tabular-nums truncate whitespace-nowrap"
                title={formatRupiah(computedSummary.totalNonTunai)}
              >
                {formatRupiahSingkat(computedSummary.totalNonTunai)}
              </div>
              <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate">
                Bon barang toko &amp; hutang tempo
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bar Rumus Rekonsiliasi Tutup Kasir Harian ke Berangkas (Khusus Mode KASIR_ONLY) */}
      {fokusMode === 'KASIR_ONLY' && (
        <div className="no-print bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-700 dark:text-slate-200">
            <span className="font-bold text-zinc-900 dark:text-slate-100">
              Rekonsiliasi Kasir ({activePeriodDisplay}):
            </span>
            <span>
              Saldo Awal <strong className="font-mono tabular-nums text-zinc-900 dark:text-slate-100">Rp 0</strong>
            </span>
            <span aria-hidden="true">+</span>
            <span>
              Masuk Kasir{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatRupiah(activeKasirSummary.totalMasukKasir)}
              </strong>
            </span>
            <span aria-hidden="true">−</span>
            <span>
              Keluar Operasional{' '}
              <strong className="font-mono tabular-nums text-rose-700 dark:text-rose-300">
                {formatRupiah(
                  activeKasirSummary.uangKeluarOperasionalKasir +
                    activeKasirSummary.mutasiKeluarNonBerangkasKasir
                )}
              </strong>
            </span>
            <span aria-hidden="true">=</span>
            <span>
              Sebelum Berangkas{' '}
              <strong className="font-mono tabular-nums text-blue-800 dark:text-blue-300">
                {formatRupiah(activeKasirSummary.saldoSebelumSetorBerangkas)}
              </strong>
            </span>
            <span aria-hidden="true">−</span>
            <span>
              Dikembalikan ke Berangkas{' '}
              <strong className="font-mono tabular-nums text-zinc-900 dark:text-slate-100">
                {formatRupiah(activeKasirSummary.setorKeBerangkasKasir)}
              </strong>
            </span>
            <span aria-hidden="true">=</span>
            <span>
              Selisih{' '}
              <strong
                className={`font-mono tabular-nums ${
                  activeKasirSummary.selisihKasirHarian === 0
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : activeKasirSummary.selisihKasirHarian > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {activeKasirSummary.selisihKasirHarian > 0 ? '+' : ''}
                {formatRupiah(activeKasirSummary.selisihKasirHarian)}
              </strong>
            </span>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setResetKasirModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 border border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 text-[11px] font-semibold shrink-0 self-start lg:self-auto cursor-pointer transition-colors"
              title="Sinkronkan ulang saldo berjalan master KAS01 dari titik Rp 0"
            >
              <RotateCcw className="w-3 h-3 text-emerald-700 dark:text-emerald-300" />
              <span>Sinkronkan Master KAS01</span>
            </button>
          )}
        </div>
      )}

      {/* 3. MULTI-LEVEL FILTER CONTROLS (Hari, Arus Uang, Jenis Transaksi, Nama, Pencarian Transaksi) */}
      <div className="no-print bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 shadow-sm p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-slate-800 pb-2">
          <div className="flex items-center space-x-2 text-xs font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider">
            <Filter className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>Panel Filter &amp; Pencarian Terpadu</span>
          </div>
          {(selectedDateMode !== 'HARI_INI' ||
            filterArusUang !== 'ALL' ||
            filterJenis !== 'ALL' ||
            filterNama !== 'ALL' ||
            searchQueryNama !== '' ||
            searchTransaksi !== '') && (
            <button
              type="button"
              onClick={() => {
                setSelectedDateMode('HARI_INI');
                setCustomDate(getTodayDmy());
                setFilterArusUang('ALL');
                setFilterJenis('ALL');
                setFilterNama('ALL');
                setSearchQueryNama('');
                setSearchTransaksi('');
              }}
              className="text-[11px] text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 font-semibold cursor-pointer"
            >
              Reset Semua Filter
            </button>
          )}
        </div>

        {/* Row 1: Filter Berdasarkan Hari / Bulan / Tanggal */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-zinc-700 dark:text-slate-200 flex items-center justify-between">
            <span className="flex items-center space-x-1.5">
              <Calendar className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>1. Filter Berdasarkan Periode (Harian / Bulanan / Arsip):</span>
            </span>
            <span className="text-[11px] font-mono font-bold text-cyan-700 dark:text-cyan-300">
              Aktif: {activePeriodDisplay}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDateMode('HARI_INI')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                selectedDateMode === 'HARI_INI'
                  ? 'bg-cyan-700 text-white shadow-xs'
                  : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700'
              }`}
            >
              Hari Ini ({getTodayDmy()})
            </button>

            <button
              type="button"
              onClick={() => setSelectedDateMode('KEMARIN')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                selectedDateMode === 'KEMARIN'
                  ? 'bg-cyan-700 text-white shadow-xs'
                  : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700'
              }`}
            >
              Kemarin ({getYesterdayDmy()})
            </button>

            <div className="flex items-center space-x-1.5 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 px-2 py-1 rounded-lg">
              <label htmlFor="custom-tx-date" className="text-[11px] text-zinc-600 dark:text-slate-300 font-medium whitespace-nowrap">
                Pilih Tanggal:
              </label>
              <input
                id="custom-tx-date"
                type="date"
                value={toIsoInputDate(customDate)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) {
                    setCustomDate(fromIsoInputDate(val));
                    setSelectedDateMode('PILIH_TANGGAL');
                  }
                }}
                className="text-xs font-mono bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded px-2 py-0.5 text-zinc-800 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-cyan-500 cursor-pointer"
              />
            </div>

            {/* Filter Laporan Bulanan */}
            <div
              className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border transition-all ${
                selectedDateMode === 'BULANAN'
                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700/80 ring-1 ring-rose-500/30'
                  : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700/80'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedDateMode('BULANAN')}
                className={`text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  selectedDateMode === 'BULANAN' ? 'text-rose-800 dark:text-rose-300' : 'text-zinc-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300'
                }`}
              >
                Laporan Bulanan:
              </button>
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setSelectedDateMode('BULANAN');
                }}
                aria-label="Pilih Bulan Laporan"
                className="text-xs bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded px-2 py-0.5 text-zinc-800 dark:text-slate-100 font-semibold focus:outline-hidden focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                {Object.entries(NAMA_BULAN_INDO).map(([kode, nama]) => (
                  <option key={kode} value={kode}>
                    {nama}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(e.target.value);
                  setSelectedDateMode('BULANAN');
                }}
                aria-label="Pilih Tahun Laporan"
                className="text-xs font-mono bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded px-2 py-0.5 text-zinc-800 dark:text-slate-100 font-bold focus:outline-hidden focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {selectedDateMode === 'BULANAN' && (
                <button
                  type="button"
                  onClick={() => setPdfModalOpen(true)}
                  className="inline-flex items-center space-x-1 px-2 py-0.5 bg-rose-700 hover:bg-rose-800 text-white rounded text-[11px] font-bold transition-colors cursor-pointer"
                  title="Unduh PDF Laporan Bulanan ini"
                >
                  <FileDown className="w-3 h-3" />
                  <span>PDF</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedDateMode('SEMUA')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                selectedDateMode === 'SEMUA'
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700'
              }`}
            >
              Semua Hari (Arsip Total)
            </button>

            {/* Quick dropdown for dates recorded in database */}
            {rekapData?.daftarTanggalTersedia && rekapData.daftarTanggalTersedia.length > 0 && (
              <div className="flex items-center space-x-1 text-xs">
                <span className="text-zinc-400">Atau pilih dari riwayat:</span>
                <select
                  value={selectedDateMode === 'PILIH_TANGGAL' ? customDate : 'ALL'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'ALL') {
                      setSelectedDateMode('SEMUA');
                    } else {
                      setCustomDate(val);
                      setSelectedDateMode('PILIH_TANGGAL');
                    }
                  }}
                  className="text-xs border border-zinc-300 dark:border-slate-700 rounded px-2 py-1 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100"
                >
                  <option value="ALL">-- Pilih Tanggal Tersedia --</option>
                  {rekapData.daftarTanggalTersedia.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Filter Berdasarkan Arus Uang (Masuk atau Keluar) */}
        <div className="space-y-1.5 pt-2 border-t border-zinc-100 dark:border-slate-800">
          <div className="text-xs font-semibold text-zinc-700 dark:text-slate-200 flex items-center justify-between">
            <span className="flex items-center space-x-1.5">
              <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>2. Filter Berdasarkan Arus Uang (Uang Masuk / Keluar / Mutasi):</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterArusUang('ALL')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                filterArusUang === 'ALL'
                  ? 'bg-zinc-900 text-white'
                  : 'bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700'
              }`}
            >
              Semua Arus Uang ({rekapData?.transactions.length || 0})
            </button>

            <button
              type="button"
              onClick={() => setFilterArusUang('MASUK')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center space-x-1.5 ${
                filterArusUang === 'MASUK'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Uang Masuk / Penerimaan (+)</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterArusUang('KELUAR')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center space-x-1.5 ${
                filterArusUang === 'KELUAR'
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Uang Keluar / Biaya &amp; Belanja (-)</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterArusUang('MUTASI')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center space-x-1.5 ${
                filterArusUang === 'MUTASI'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800/70'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Mutasi Antar Rekening</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterArusUang('NON_TUNAI')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center space-x-1.5 ${
                filterArusUang === 'NON_TUNAI'
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800/70'
              }`}
            >
              <HandCoins className="w-3.5 h-3.5" />
              <span>Non-Tunai / Bon Piutang</span>
            </button>
          </div>
        </div>

        {/* Row 3: Filter Berdasarkan Jenis Transaksi, Berdasarkan Nama, dan Pencarian Transaksi */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-zinc-100 dark:border-slate-800">
          {/* 3.1 Jenis Transaksi */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-700 dark:text-slate-200 flex items-center space-x-1">
              <Layers className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>3. Filter Jenis Transaksi:</span>
            </label>
            <select
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value)}
              className="w-full text-xs border border-zinc-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100 focus:ring-1 focus:ring-cyan-500"
            >
              <option value="ALL">-- Semua Jenis Transaksi --</option>
              <option value="PENJUALAN">Penjualan Toko / Nego (Toko)</option>
              <option value="PENJUALAN_HASIL_BUMI">Penjualan Hasil Bumi (Keluar Gudang)</option>
              <option value="PEMBELIAN_HASIL_BUMI">Pembelian Hasil Bumi (Sawit/TBS/Kopi)</option>
              <option value="PEMBELIAN_BARANG">Kulakan Supplier / Distributor</option>
              <option value="KASBON_UANG">Kasbon Uang &amp; Pinjaman Tunai</option>
              <option value="BAYAR_BON">Pembayaran Bon (Pelunasan Piutang)</option>
              <option value="PENGELUARAN_DIVISI">Biaya &amp; Beban Operasional Divisi</option>
              <option value="PENCAIRAN_TITIPAN">Pencairan Titipan Hasil Bumi</option>
              <option value="UANG_MASUK">Uang Masuk (+) &amp; Pencairan Hasil Bumi</option>
              <option value="BRILINK">Agen BRILink (Admin &amp; Mutasi Pokok)</option>
              <option value="UPAH_HARIAN">Upah Harian Karyawan</option>
              <option value="PENGGAJIAN">Gaji Bulanan Karyawan</option>
              <option value="TRANSFER_REKENING">Transfer Antar Rekening</option>
            </select>
          </div>

          {/* 3.2 Filter Berdasarkan Nama */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-700 dark:text-slate-200 flex items-center space-x-1">
              <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>4. Filter Berdasarkan Nama (Mitra/Karyawan/Vendor):</span>
            </label>
            <div className="flex space-x-1.5">
              <select
                value={filterNama}
                onChange={(e) => {
                  setFilterNama(e.target.value);
                  setSearchQueryNama('');
                }}
                className="w-1/2 text-xs border border-zinc-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-900 text-zinc-800 dark:text-slate-100 focus:ring-1 focus:ring-cyan-500"
              >
                <option value="ALL">Semua Nama</option>
                {rekapData?.daftarPihakTerkait.map((nama) => (
                  <option key={nama} value={nama}>
                    {nama}
                  </option>
                ))}
              </select>
              <div className="relative w-1/2">
                <input
                  type="text"
                  placeholder="Ketik nama..."
                  value={searchQueryNama}
                  onChange={(e) => {
                    setSearchQueryNama(e.target.value);
                    if (e.target.value) setFilterNama('ALL');
                  }}
                  className="w-full text-xs pl-7 pr-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-zinc-800 dark:text-slate-100 placeholder-zinc-400 dark:placeholder-slate-500 focus:ring-1 focus:ring-cyan-500"
                />
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2 top-2.5" />
              </div>
            </div>
          </div>

          {/* 3.3 Pencarian Berdasarkan Transaksi */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-700 dark:text-slate-200 flex items-center space-x-1">
              <Search className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>5. Cari Transaksi (ID, Faktur, Rekening, Rincian):</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Cari ID transaksi, no nota, rekening..."
                value={searchTransaksi}
                onChange={(e) => setSearchTransaksi(e.target.value)}
                className="w-full text-xs pl-8 pr-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-zinc-800 dark:text-slate-100 placeholder-zinc-400 dark:placeholder-slate-500 focus:ring-1 focus:ring-cyan-500"
              />
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
              {searchTransaksi && (
                <button
                  type="button"
                  onClick={() => setSearchTransaksi('')}
                  className="absolute right-2 top-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. TRANSACTIONS TABLE */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 shadow-sm overflow-hidden">
        {/* Table Title Bar */}
        <div className="p-4 bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-zinc-900 dark:text-slate-100 text-sm">
                Daftar Jurnal Transaksi
              </span>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-slate-700/80 text-zinc-800 dark:text-slate-100">
                {filteredTransactions.length} baris transaksi
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-slate-400 mt-0.5">
              Periode:{' '}
              <span className="font-semibold text-zinc-700 dark:text-slate-200">
                {activePeriodDisplay}
              </span>
              {filterArusUang !== 'ALL' && ` · Arus: ${filterArusUang}`}
              {filterJenis !== 'ALL' && ` · Jenis: ${filterJenis}`}
              {filterNama !== 'ALL' && ` · Nama: ${filterNama}`}
            </div>
          </div>

          <div className="text-right text-xs">
            <span className="text-zinc-500 dark:text-slate-400">Total Perputaran Uang Terfilter: </span>
            <span className="font-bold text-zinc-900 dark:text-slate-100 font-mono text-sm">
              {formatRupiah(computedSummary.totalMasuk + computedSummary.totalKeluar)}
            </span>
          </div>
        </div>

        {/* Table Body */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-zinc-100 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-200 dark:border-slate-700/80">
              <tr>
                <th className="py-3 px-3.5 whitespace-nowrap">NO &amp; ID TRANSAKSI</th>
                <th className="py-3 px-3.5 whitespace-nowrap">WAKTU (WIB)</th>
                <th className="py-3 px-3.5 whitespace-nowrap">JENIS TRANSAKSI</th>
                <th className="py-3 px-3.5">NAMA / PIHAK TERKAIT</th>
                <th className="py-3 px-3.5 min-w-[200px]">DESKRIPSI &amp; RINCIAN</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">ARUS UANG</th>
                <th className="py-3 px-3.5 whitespace-nowrap">REKENING TERLIBAT</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">NOMINAL (RP)</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">BUKTI NOTA</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap">STATUS</th>
                {!readOnly && (
                  <th className="py-3 px-3.5 text-center whitespace-nowrap">AKSI</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80 text-zinc-800 dark:text-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={readOnly ? 10 : 11} className="py-12 text-center text-zinc-500 dark:text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-cyan-600 dark:text-cyan-400" />
                      <span className="text-xs font-semibold">Memuat jurnal transaksi...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={readOnly ? 10 : 11} className="py-12 text-center text-zinc-400">
                    <div className="flex flex-col items-center justify-center space-y-2 max-w-sm mx-auto">
                      <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-slate-800 flex items-center justify-center text-zinc-400">
                        <Search className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-bold text-zinc-600 dark:text-slate-300">Tidak ada transaksi ditemukan</span>
                      <p className="text-[11px] text-zinc-400">
                        Tidak ada catatan transaksi yang cocok untuk periode {activePeriodDisplay} dan kriteria filter yang dipilih. Coba ganti filter periode atau klik "Semua Hari".
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                displayedTransactions.map((tx, idx) => {
                  const detailItems = tx.itemsDetail || [];
                  const isMultiDetail = detailItems.length > 1;
                  const isHasilBumiLike =
                    tx.jenis === 'PEMBELIAN_HASIL_BUMI' ||
                    tx.jenis === 'PENJUALAN_HASIL_BUMI' ||
                    tx.jenis === 'SURAT_JALAN_BAYAR_MITRA';
                  const hasPerItemIds = !readOnly && detailItems.some((it) => Boolean(it.idTransaksiItem));
                  const allSameUnit =
                    isMultiDetail &&
                    detailItems.every(
                      (it) => (it.satuan || '').toLowerCase() === (detailItems[0]?.satuan || '').toLowerCase()
                    );
                  const totalDetailQty = isMultiDetail
                    ? Number(detailItems.reduce((s, it) => s + (Number(it.qty) || 0), 0).toFixed(2))
                    : 0;
                  const totalDetailSubtotal = isMultiDetail
                    ? detailItems.reduce((s, it) => s + (Number(it.subtotal) || 0), 0)
                    : 0;

                  return (
                    <tr
                      key={`${tx.id}-${idx}`}
                      className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 transition-colors align-top"
                    >
                      {/* No & ID */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-zinc-900 dark:text-slate-100 text-xs">{tx.id}</div>
                        <div className="text-[10px] text-zinc-400 font-mono flex items-center gap-1.5 mt-0.5">
                          <span>#{idx + 1}</span>
                          {isMultiDetail && (
                            <span className="font-sans font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 px-1.5 py-0.2 rounded">
                              {detailItems.length} {isHasilBumiLike ? 'Komoditas' : 'Item'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Tanggal & Jam */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-medium text-zinc-800 dark:text-slate-100">{tx.tanggal}</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400 font-mono flex items-center space-x-1">
                          <Clock className="w-3 h-3 text-zinc-400 inline" />
                          <span>{tx.jam} WIB</span>
                        </div>
                      </td>

                      {/* Jenis Transaksi */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            tx.jenis === 'PENJUALAN'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80'
                              : tx.jenis === 'PENJUALAN_HASIL_BUMI'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 border border-emerald-400'
                              : tx.jenis === 'PEMBELIAN_HASIL_BUMI'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80'
                              : tx.jenis === 'PEMBELIAN_BARANG'
                              ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700/80'
                              : tx.jenis === 'KASBON_UANG'
                              ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700/80'
                              : tx.jenis === 'BAYAR_BON'
                              ? 'bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-700/80'
                              : tx.jenis === 'PENGELUARAN_DIVISI'
                              ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-700/80'
                              : tx.jenis === 'PENCAIRAN_TITIPAN'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/80'
                              : tx.jenis === 'UANG_MASUK'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80'
                              : tx.jenis === 'BRILINK'
                              ? tx.arusUang === 'MASUK'
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80'
                                : tx.arusUang === 'KELUAR'
                                ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700/80'
                                : 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700/80'
                              : tx.jenis === 'UPAH_HARIAN' || tx.jenis === 'PENGGAJIAN'
                              ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-700/80'
                              : 'bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700/80'
                          }`}
                        >
                          <span>{tx.jenisLabel}</span>
                        </span>
                      </td>

                      {/* Pihak Terkait (Nama) */}
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs flex items-center space-x-1">
                          <User className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span>{tx.pihakTerkait}</span>
                        </div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400 font-semibold uppercase">
                          {tx.kategoriPihak}
                          {tx.divisi && ` · ${tx.divisi}`}
                        </div>
                      </td>

                      {/* Deskripsi / Kotak Rincian Multi-Item */}
                      <td className="py-3 px-3.5 text-zinc-700 dark:text-slate-200 min-w-[290px]">
                        {isMultiDetail ? (
                          <div className="rounded-lg border border-zinc-200/90 dark:border-slate-700/80 bg-zinc-50/75 dark:bg-slate-800/60 overflow-hidden">
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="bg-zinc-100/90 dark:bg-slate-800/90 text-[9.5px] text-zinc-500 dark:text-slate-400 uppercase tracking-wider border-b border-zinc-200/80 dark:border-slate-700/80">
                                  <th className="py-1 px-2 text-left font-bold">
                                    {isHasilBumiLike ? 'Komoditas' : 'Nama Barang'}
                                  </th>
                                  <th className="py-1 px-1.5 text-right font-bold whitespace-nowrap">Qty</th>
                                  <th className="py-1 px-1.5 text-right font-bold whitespace-nowrap">Harga</th>
                                  <th className="py-1 px-2 text-right font-bold whitespace-nowrap">Subtotal</th>
                                  {hasPerItemIds && <th className="py-1 px-1.5 text-center font-bold w-12 no-print">Item</th>}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200/60 dark:divide-slate-700/80 bg-white/80 dark:bg-slate-900/80">
                                {detailItems.map((it, itemIdx) => (
                                  <tr key={`${tx.id}-it-${itemIdx}`} className="hover:bg-amber-50/35 dark:hover:bg-amber-950/60">
                                    <td className="py-1 px-2 font-semibold text-zinc-800 dark:text-slate-100 leading-snug">
                                      {it.nama}
                                    </td>
                                    <td className="py-1 px-1.5 text-right font-mono tabular-nums text-zinc-700 dark:text-slate-200 whitespace-nowrap">
                                      {Number(it.qty || 0).toLocaleString('id-ID')} {it.satuan}
                                    </td>
                                    <td className="py-1 px-1.5 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                                      {formatRupiah(it.harga)}
                                    </td>
                                    <td className="py-1 px-2 text-right font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100 whitespace-nowrap">
                                      {formatRupiah(it.subtotal)}
                                    </td>
                                    {hasPerItemIds && (
                                      <td className="py-1 px-1.5 text-center whitespace-nowrap no-print">
                                        {it.idTransaksiItem ? (
                                          <div className="inline-flex items-center gap-0.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setEditModalTarget({ id: it.idTransaksiItem!, jenis: tx.jenis })
                                              }
                                              className="p-0.5 rounded text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-slate-100 hover:bg-zinc-200/80 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                              title={`Edit ${it.nama} (${it.idTransaksiItem})`}
                                            >
                                              <Pencil className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingTx}
                                              onClick={() => {
                                                setDeleteTxError('');
                                                setDeleteTxTarget({
                                                  id: it.idTransaksiItem!,
                                                  jenis: tx.jenis,
                                                  tanggal: tx.tanggal,
                                                  pihakTerkait: tx.pihakTerkait,
                                                  rincian: `${it.nama} (${it.qty} ${it.satuan})`,
                                                  nominal: it.subtotal,
                                                });
                                              }}
                                              className="p-0.5 rounded text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors cursor-pointer"
                                              title={`Hapus item ${it.nama} (${it.idTransaksiItem})`}
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        ) : null}
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-zinc-100/95 dark:bg-slate-800/95 border-t border-zinc-200 dark:border-slate-700/80 text-[10.5px] font-bold text-zinc-900 dark:text-slate-100">
                                  <td className="py-1 px-2">
                                    Total ({detailItems.length} {isHasilBumiLike ? 'Komoditas' : 'Item'})
                                  </td>
                                  <td className="py-1 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                    {allSameUnit
                                      ? `${totalDetailQty.toLocaleString('id-ID')} ${detailItems[0]?.satuan || ''}`
                                      : `${detailItems.length} item`}
                                  </td>
                                  <td className="py-1 px-1.5 text-right text-[9.5px] uppercase tracking-wider text-zinc-500 dark:text-slate-400 font-semibold">
                                    Akhir
                                  </td>
                                  <td className="py-1 px-2 text-right font-mono tabular-nums font-extrabold text-zinc-950 dark:text-slate-50 whitespace-nowrap">
                                    {formatRupiah(totalDetailSubtotal || tx.nominal)}
                                  </td>
                                  {hasPerItemIds && <td className="no-print" />}
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        ) : (
                          <div className="text-xs font-medium leading-relaxed">{tx.deskripsi}</div>
                        )}
                        <div className="text-[10px] text-zinc-400 mt-1">
                          Metode: {tx.metode}
                          {tx.divisi ? ` · ${tx.divisi}` : ''}
                        </div>
                      </td>

                      {/* Arus Uang */}
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        {fokusMode === 'KASIR_ONLY' && tx.arahKasir && tx.arahKasir !== 'NON_KASIR' ? (
                          <span
                            className={`inline-flex items-center space-x-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK'
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'bg-rose-600 text-white shadow-2xs'
                            }`}
                          >
                            {tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK' ? (
                              <>
                                <ArrowDownLeft className="w-3 h-3" />
                                <span>{tx.arahKasirLabel || 'MASUK KASIR (+)'}</span>
                              </>
                            ) : (
                              <>
                                <ArrowUpRight className="w-3 h-3" />
                                <span>{tx.arahKasirLabel || 'KELUAR KASIR (-)'}</span>
                              </>
                            )}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center space-x-1 text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              tx.arusUang === 'MASUK'
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : tx.arusUang === 'KELUAR'
                                ? 'bg-rose-600 text-white shadow-2xs'
                                : tx.arusUang === 'MUTASI'
                                ? 'bg-sky-600 text-white'
                                : 'bg-purple-600 text-white'
                            }`}
                          >
                            {tx.arusUang === 'MASUK' ? (
                              <>
                                <ArrowDownLeft className="w-3 h-3" />
                                <span>MASUK (+)</span>
                              </>
                            ) : tx.arusUang === 'KELUAR' ? (
                              <>
                                <ArrowUpRight className="w-3 h-3" />
                                <span>KELUAR (-)</span>
                              </>
                            ) : tx.arusUang === 'MUTASI' ? (
                              <>
                                <ArrowLeftRight className="w-3 h-3" />
                                <span>MUTASI</span>
                              </>
                            ) : (
                              <>
                                <HandCoins className="w-3 h-3" />
                                <span>BON / TITIP</span>
                              </>
                            )}
                          </span>
                        )}
                      </td>

                      {/* Rekening Terlibat */}
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono text-zinc-600 dark:text-slate-300 text-xs">
                        {tx.rekening}
                      </td>

                      {/* Nominal */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        {fokusMode === 'KASIR_ONLY' && tx.arahKasir && tx.arahKasir !== 'NON_KASIR' ? (
                          <div
                            className={`font-mono font-bold text-xs ${
                              tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK' ? '+' : '-'}
                            {formatRupiah(
                              tx.arahKasir === 'MASUK' || tx.arahKasir === 'MUTASI_MASUK'
                                ? tx.nominalKasirMasuk || tx.nominal
                                : tx.nominalKasirKeluar || tx.nominal
                            )}
                          </div>
                        ) : (
                          <div
                            className={`font-mono font-bold text-xs ${
                              tx.arusUang === 'MASUK'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : tx.arusUang === 'KELUAR'
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-zinc-900 dark:text-slate-100'
                            }`}
                          >
                            {tx.arusUang === 'MASUK' ? '+' : tx.arusUang === 'KELUAR' ? '-' : ''}
                            {formatRupiah(tx.nominal)}
                          </div>
                        )}
                      </td>

                      {/* Bukti Nota */}
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        {tx.fotoBukti ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                src: tx.fotoBukti!,
                                title: `Bukti Fisik Transaksi ${tx.id} (${tx.pihakTerkait})`,
                              })
                            }
                            className="inline-flex items-center space-x-1 px-2.5 py-1 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/70 rounded-md font-bold text-[10px] cursor-pointer transition-colors shadow-2xs"
                            title="Klik untuk membuka foto bukti nota fisik"
                          >
                            <Image className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                            <span>Lihat Nota</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-zinc-400 italic">Tidak ada foto</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            tx.status === 'LUNAS' || tx.status === 'BERHASIL' || tx.status === 'SELESAI' || tx.status === 'DIBAYAR'
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : tx.status === 'SEBAGIAN'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </td>

                      {/* Aksi Cetak Struk, Edit & Hapus (Hanya Kasir) */}
                      {!readOnly && (
                        <td className="py-3 px-3.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-center">
                            {onPrintReceipt && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const baseReceipt: ReceiptData = {
                                    title: tx.jenisLabel || tx.jenis.replace(/_/g, ' '),
                                    subtitle: tx.divisi ? `Divisi ${tx.divisi}` : undefined,
                                    nomorTransaksi: tx.id,
                                    tanggal: tx.tanggal,
                                    jam: tx.jam,
                                    mitra: tx.pihakTerkait,
                                    rekening: tx.rekening,
                                    total: tx.nominal,
                                    items:
                                      detailItems.length > 0
                                        ? detailItems.map((it) => ({
                                            nama: it.nama,
                                            qty: Number(it.qty) || 1,
                                            satuan: it.satuan || 'Pcs',
                                            harga: Number(it.harga) || 0,
                                            subtotal: Number(it.subtotal) || 0,
                                          }))
                                        : undefined,
                                    detailRows: [
                                      { label: 'Pihak / Mitra', value: tx.pihakTerkait || '-' },
                                      { label: 'Metode / Rekening', value: `${tx.metode || '-'} (${tx.rekening || '-'})` },
                                      ...(tx.divisi ? [{ label: 'Divisi', value: tx.divisi }] : []),
                                      { label: 'Status', value: tx.status || '-' },
                                      { label: 'TOTAL TRANSAKSI', value: tx.nominal, isTotal: true },
                                    ],
                                    catatan: tx.deskripsi || undefined,
                                    fotoNota: tx.fotoBukti || undefined,
                                  };
                                  if (!(tx.batchItemIds && tx.batchItemIds.length > 1)) {
                                    try {
                                      const detail = await api.getTransactionDetail(tx.id, tx.jenis);
                                      const rec: any = detail?.record;
                                      if (rec && Array.isArray(rec.items) && rec.items.length > 0) {
                                        baseReceipt.items = rec.items.map((it: any) => ({
                                          nama: it.namaProduk || it.namaBarang || it.nama || '-',
                                          qty: Number(it.qty) || 1,
                                          satuan: it.satuan || 'Pcs',
                                          harga: Number(it.harga ?? it.hargaBeliSatuan) || 0,
                                          subtotal: Number(it.subtotal) || 0,
                                        }));
                                      }
                                      if (rec?.komoditasNama && rec?.beratBersih) {
                                        baseReceipt.items = [
                                          {
                                            nama: `${rec.komoditasNama}${rec.jenisTransaksi ? ` (${rec.jenisTransaksi})` : ''}`,
                                            qty: Number(rec.beratBersih) || 0,
                                            satuan: 'Kg',
                                            harga: Number(rec.hargaPerKg) || 0,
                                            subtotal: Number(rec.totalNominal) || tx.nominal,
                                          },
                                        ];
                                      }
                                      if (rec?.keterangan) {
                                        baseReceipt.catatan = rec.keterangan;
                                      }
                                    } catch {
                                      // Fallback cleanly to summary receipt
                                    }
                                  }
                                  onPrintReceipt(baseReceipt);
                                }}
                                className="inline-flex items-center space-x-1 px-2 py-1 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-300 dark:border-amber-700/80 hover:border-amber-600 rounded-md font-semibold text-[11px] transition-colors cursor-pointer"
                                title="Cetak ulang struk thermal 80mm untuk transaksi ini"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Struk</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditModalTarget({
                                  id: (
                                    tx.batchItemIds && tx.batchItemIds.length > 0
                                      ? tx.batchItemIds[0]
                                      : tx.id
                                  ).replace(/^(BRI[A-Z0-9]+)-POKOK$/i, '$1'),
                                  jenis: tx.jenis,
                                })
                              }
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 text-zinc-800 dark:text-slate-100 hover:text-white border border-zinc-300 dark:border-slate-700 hover:border-zinc-900 rounded-md font-semibold text-[11px] transition-colors cursor-pointer"
                              title={
                                tx.batchItemIds && tx.batchItemIds.length > 1
                                  ? 'Edit item pertama batch (atau klik ikon pensil di tiap baris komoditas di dalam kotak)'
                                  : 'Edit detail nominal, tonase, qty, harga, rekening, atau tanggal transaksi'
                              }
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingTx}
                              onClick={() => {
                                setDeleteTxError('');
                                setDeleteTxTarget({
                                  id: tx.id.replace(/^(BRI[A-Z0-9]+)-POKOK$/i, '$1'),
                                  jenis: tx.jenis,
                                  tanggal: tx.tanggal,
                                  pihakTerkait: tx.pihakTerkait,
                                  rincian: tx.deskripsi || tx.jenisLabel,
                                  nominal: tx.nominal,
                                  batchItemIds: tx.batchItemIds,
                                });
                              }}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-700 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70 hover:border-rose-700 rounded-md font-semibold text-[11px] transition-colors cursor-pointer"
                              title={
                                tx.batchItemIds && tx.batchItemIds.length > 1
                                  ? `Hapus seluruh ${tx.batchItemIds.length} item dalam transaksi batch ini`
                                  : 'Hapus transaksi ini (otomatis kembalikan mutasi saldo & stok)'
                              }
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {/* Table Footer Summary */}
            {filteredTransactions.length > 0 && (
              <tfoot className="bg-zinc-100 dark:bg-slate-800 border-t-2 border-zinc-300 dark:border-slate-700 font-bold text-xs text-zinc-900 dark:text-slate-100">
                <tr>
                  <td colSpan={5} className="py-3 px-3.5 text-left">
                    TOTAL KESELURUHAN ({filteredTransactions.length} Transaksi Terfilter)
                  </td>
                  <td className="py-3 px-3.5 text-center">
                    <span className="text-[10px] bg-zinc-200 dark:bg-slate-700/80 text-zinc-800 dark:text-slate-100 px-2 py-0.5 rounded">
                      Rekap Arus
                    </span>
                  </td>
                  <td className="py-3 px-3.5 text-right text-zinc-500 dark:text-slate-400 font-normal">
                    Masuk: +{formatRupiah(computedSummary.totalMasuk)} | Keluar: -{formatRupiah(computedSummary.totalKeluar)}
                  </td>
                  <td className="py-3 px-3.5 text-right font-mono text-xs font-black text-blue-900 dark:text-blue-200">
                    Net: {computedSummary.netCashflow >= 0 ? '+' : ''}
                    {formatRupiah(computedSummary.netCashflow)}
                  </td>
                  <td colSpan={readOnly ? 2 : 3}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {filteredTransactions.length > visibleLimit && (
          <div className="px-4 py-3 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-slate-300">
            <span>
              Menampilkan <strong>{displayedTransactions.length}</strong> dari{' '}
              <strong>{filteredTransactions.length}</strong> transaksi
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 100)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 border border-zinc-300 dark:border-slate-700 font-semibold text-zinc-800 dark:text-slate-100 cursor-pointer"
              >
                Tampilkan +100 Baris
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filteredTransactions.length)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white font-semibold cursor-pointer"
              >
                Tampilkan Semua
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. LIGHTBOX PREVIEW MODAL FOR FOTO BUKTI NOTA */}
      {previewImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-zinc-200 dark:border-slate-700/80 animate-in fade-in zoom-in duration-150">
            <div className="p-3.5 bg-zinc-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Image className="w-4 h-4 text-purple-400" />
                <span className="font-bold text-xs truncate max-w-md">{previewImage.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-md cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-zinc-950 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewImage.src}
                alt="Foto Nota Bukti Fisik"
                className="max-h-[70vh] w-auto object-contain rounded-lg border border-zinc-800"
              />
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-between text-xs text-zinc-600 dark:text-slate-300">
              <span>Bukti fisik nota terverifikasi tersimpan di sistem ERP Wijaya Agro.</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-lg font-bold text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Bagikan Link Rekap */}
      <ShareLinkModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title="Bagikan Rekapitulasi Transaksi"
        subtitle="Tautan publik resmi khusus penerima (Hanya Baca / Read-Only)"
        shareType="rekap-harian"
        targetDate={activeTanggalParam}
        targetName={`Rekap Transaksi ${activePeriodDisplay}`}
      />

      {/* Modal Ekspor Laporan PDF (Bulanan / Arsip Fisik / Audit Eksternal) */}
      <ExportLaporanPdfModal
        isOpen={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        currentFilteredTransactions={filteredTransactions}
        currentPeriodLabel={activePeriodDisplay}
        currentFilterSummary={activeFilterSummary}
        initialMonth={selectedMonth}
        initialYear={selectedYear}
        availableYears={availableYears}
      />

      {/* Modal Universal Edit Detail Setiap Transaksi (Hanya Kasir) */}
      {!readOnly && (
        <ModalEditTransaksiUniversal
          isOpen={Boolean(editModalTarget)}
          transactionId={editModalTarget?.id || null}
          jenisHint={editModalTarget?.jenis}
          onClose={() => setEditModalTarget(null)}
          onSuccess={() => {
            loadData();
            onRefreshParent?.();
          }}
        />
      )}

      {kasirSyncBanner && (
        <div className="fixed bottom-4 right-4 z-40 max-w-md bg-emerald-900 text-white px-4 py-3 rounded-xl shadow-xl border border-emerald-700 text-xs flex items-center justify-between gap-3">
          <span>{kasirSyncBanner}</span>
          <button
            type="button"
            onClick={() => setKasirSyncBanner('')}
            className="text-emerald-200 hover:text-white font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {resetKasirModalOpen && !readOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs">
            <div className="p-4 bg-zinc-900 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-4 h-4 text-emerald-400" />
                <span>Set Saldo Awal Kasir (KAS01) = Rp 0</span>
              </div>
              <button
                type="button"
                disabled={resettingKasir}
                onClick={() => setResetKasirModalOpen(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-zinc-700 dark:text-slate-200">
              <p className="leading-relaxed">
                Mengatur <strong>Saldo Awal Kasir (KAS01) menjadi Rp 0</strong> dan menghitung ulang saldo berjalan kasir murni berdasarkan seluruh mutasi uang masuk &amp; keluar riil sehingga tidak ada selisih saldo awal.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  disabled={resettingKasir}
                  onClick={() => setResetKasirModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={resettingKasir}
                  onClick={handleConfirmResetKasir}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {resettingKasir ? 'Menyinkronkan...' : 'Ya, Set Saldo Awal = Rp 0'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {deleteTxTarget && !readOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs">
            <div className="p-4 bg-rose-900 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Trash2 className="w-4 h-4 text-rose-200" />
                <span>Konfirmasi Hapus Transaksi</span>
              </div>
              <button
                type="button"
                disabled={deletingTx}
                onClick={() => setDeleteTxTarget(null)}
                className="text-rose-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-zinc-700 dark:text-slate-200">
              <p className="leading-relaxed">
                {deleteTxTarget.batchItemIds && deleteTxTarget.batchItemIds.length > 1
                  ? `Yakin ingin menghapus permanen seluruh ${deleteTxTarget.batchItemIds.length} item komoditas dalam 1 transaksi batch berikut?`
                  : 'Yakin ingin menghapus permanen transaksi berikut?'}
              </p>
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-slate-400">
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{deleteTxTarget.id}</span>
                  <span className="font-mono tabular-nums">{deleteTxTarget.tanggal}</span>
                </div>
                <div className="font-bold text-zinc-900 dark:text-slate-100">{deleteTxTarget.pihakTerkait}</div>
                <div className="text-[11px] text-zinc-600 dark:text-slate-300 line-clamp-3">{deleteTxTarget.rincian}</div>
                <div className="pt-1.5 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Nominal Total:</span>
                  <span className="font-mono tabular-nums font-extrabold text-rose-800 dark:text-rose-300 text-sm">
                    {formatRupiah(deleteTxTarget.nominal)}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 leading-relaxed">
                Seluruh mutasi saldo Kas/Bank, piutang/titipan mitra, serta stok gudang akan dikembalikan secara otomatis.
              </p>
              {deleteTxError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 font-semibold text-[11px]">
                  {deleteTxError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="px-4 py-2 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={async () => {
                    if (!deleteTxTarget) return;
                    setDeletingTx(true);
                    setDeleteTxError('');
                    try {
                      if (deleteTxTarget.batchItemIds && deleteTxTarget.batchItemIds.length > 0) {
                        for (const childId of deleteTxTarget.batchItemIds) {
                          await api.deleteTransactionUniversal(childId, deleteTxTarget.jenis);
                        }
                        const deletedLabel = `${deleteTxTarget.id} (${deleteTxTarget.batchItemIds.length} item)`;
                        setDeleteTxTarget(null);
                        setKasirSyncBanner(
                          `Transaksi batch ${deletedLabel} berhasil dihapus & seluruh saldo rekening/stok telah disinkronkan.`
                        );
                      } else {
                        const res = await api.deleteTransactionUniversal(deleteTxTarget.id, deleteTxTarget.jenis);
                        setDeleteTxTarget(null);
                        setKasirSyncBanner(
                          `Transaksi ${res.idTransaksi} berhasil dihapus & seluruh saldo rekening/stok telah disinkronkan.`
                        );
                      }
                      await loadData();
                      window.dispatchEvent(new CustomEvent('erp:data-updated'));
                      onRefreshParent?.();
                    } catch (err: any) {
                      setDeleteTxError(err.message || 'Gagal menghapus transaksi');
                    } finally {
                      setDeletingTx(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingTx ? 'Menghapus...' : 'Ya, Hapus Transaksi'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
