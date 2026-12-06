import React from 'react';
import {
  TrendingUp,
  Wheat,
  Landmark,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  HandCoins,
  Receipt,
  Scale,
  Calculator,
  Users,
  RefreshCw,
  ShoppingCart,
  Wallet,
  PackagePlus,
  FileText,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { DashboardStatsResponse } from '../../api/client.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { ActiveTab } from '../layout/Sidebar.tsx';
import { BukuKasHarianBosWidget } from './BukuKasHarianBosWidget.tsx';
import { RingkasanHasilBumiBulananWidget } from './RingkasanHasilBumiBulananWidget.tsx';

interface Props {
  stats: DashboardStatsResponse | null;
  loading: boolean;
  onNavigate: (tab: ActiveTab) => void;
  onOpenKontrolKasir?: (subTab: 'kliring' | 'duplikat' | 'opname', mitraId?: string) => void;
  onOpenPinjamUangModal?: () => void;
  onRefresh: () => void;
}

const isTxInflow = (kategori: string): boolean => {
  return (
    kategori === 'PENJUALAN' ||
    kategori === 'PENJUALAN_HASIL_BUMI' ||
    kategori === 'BAYAR_BON' ||
    kategori === 'PINJAM_UANG_MITRA'
  );
};

const isTxTransfer = (kategori: string): boolean => {
  return kategori === 'TRANSFER_REKENING';
};

export const DashboardView: React.FC<Props> = ({
  stats,
  loading,
  onNavigate,
  onOpenKontrolKasir,
  onOpenPinjamUangModal,
  onRefresh,
}) => {
  if (loading || !stats) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 text-sm">
        <div className="animate-spin w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full mr-3" />
        Memuat data dashboard aktual...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Ringkasan Operasional &amp; Keuangan
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau posisi kas riil, perputaran bon mitra, serta jalur uang masuk dan keluar secara langsung
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onNavigate('kasir-transfer')}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100/80 dark:hover:bg-sky-900/60 border border-sky-200/90 dark:border-sky-800/70 rounded-xl transition-colors cursor-pointer"
            title="Pindah buku antar Kas Tunai (KAS01) dan Bank Perusahaan"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>⇄ Mutasi Antar Rekening</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('rekap-semua-transaksi')}
            className="px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/60 border border-emerald-200/80 dark:border-emerald-800/70 rounded-xl transition-colors cursor-pointer"
          >
            Jurnal &amp; Edit Transaksi
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors shadow-2xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Dual-Lane Cash-Flow Gateway: JALAN UANG MASUK (+) vs JALAN UANG KELUAR (−) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Lane 1: JALAN UANG MASUK (+ KAS BERTAMBAH) */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200/90 dark:border-emerald-800/70 p-4 sm:p-5 shadow-2xs flex flex-col justify-between space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-emerald-100 dark:border-emerald-900/60">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200 truncate">
                  Jalan Uang Masuk
                </h2>
                <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300 truncate">
                  Penerimaan dana masuk (+ Kas / Bank PT)
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
              + KAS IN
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('kasir-penjualan')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 hover:border-emerald-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Penjualan Toko</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Jual barang &amp; rekanan</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">+</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-sewa-alat')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-sky-50/50 dark:bg-sky-950/40 hover:bg-sky-50 dark:hover:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 hover:border-sky-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-sky-100/80 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 group-hover:bg-sky-600 group-hover:text-white transition-colors">
                  <Truck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Sewa Alat</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Exca, Dump, Truck &amp; Toing</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300 shrink-0">+</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-bayar-bon')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 hover:border-emerald-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Receipt className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Pelunasan Bon</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Setoran cicilan mitra</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">+</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenPinjamUangModal ? onOpenPinjamUangModal() : onNavigate('master-mitra')
              }
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 hover:border-emerald-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Pinjaman Mitra</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Masuk kas PT (+Titip)</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">+</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stok-hasil-bumi')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 hover:border-emerald-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Wheat className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Jual Hasil Bumi</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Kirim &amp; jual stok gudang</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">+</span>
            </button>
          </div>
        </div>

        {/* Lane 2: JALAN UANG KELUAR (− KAS BERKURANG) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-rose-200/90 dark:border-rose-800/70 p-4 sm:p-5 shadow-2xs flex flex-col justify-between space-y-3.5">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rose-100 dark:border-rose-900/60">
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-rose-950 dark:text-rose-200 truncate">
                  Jalan Uang Keluar
                </h2>
                <p className="text-[11px] text-rose-700/90 dark:text-rose-300 truncate">
                  Pengeluaran pembayaran, kasbon &amp; kulakan (− Kas / Bank PT)
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-extrabold text-rose-700 dark:text-rose-300 shrink-0">
              − KAS OUT
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('kasir-pembelian')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <Wheat className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Beli Hasil Bumi</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Timbangan panen mitra</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-cairkan-titipan')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <HandCoins className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Bayar Titipan</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Cairkan saldo titip</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-kasbon-uang')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <HandCoins className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Kasbon Uang</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Pinjaman tunai mitra</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-pembelian-barang')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <PackagePlus className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Beli Stok Toko</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Kulakan distributor</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('kasir-pengeluaran')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Biaya &amp; Divisi</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Pengeluaran harian</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('master-karyawan')}
              className="flex items-center justify-between gap-2 p-3 rounded-xl bg-rose-50/35 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/70 hover:border-rose-400 transition-all text-left group cursor-pointer"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-rose-100/80 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 group-hover:bg-rose-600 group-hover:text-white transition-colors">
                  <Users className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Upah &amp; Gaji SDM</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">Pencairan gaji pekerja</div>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300 shrink-0">−</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Uang Perusahaan */}
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 mb-2.5 min-w-0">
            <span className="text-xs font-semibold tracking-tight truncate">Total Kas &amp; Bank Riil</span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate whitespace-nowrap"
            title={formatRupiah(stats.totalUangPerusahaan)}
          >
            {formatRupiahSingkat(stats.totalUangPerusahaan)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex justify-between gap-2 min-w-0">
            <span className="truncate font-mono tabular-nums" title={`KAS01: ${formatRupiah(stats.saldoKas)}`}>
              KAS01: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{formatRupiahSingkat(stats.saldoKas)}</strong>
            </span>
            <span className="truncate font-mono tabular-nums text-right" title={`Bank: ${formatRupiah(stats.saldoBank)}`}>
              Bank: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{formatRupiahSingkat(stats.saldoBank)}</strong>
            </span>
          </div>
        </div>

        {/* Total Piutang BON01 */}
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 mb-2.5 min-w-0">
            <span className="text-xs font-semibold tracking-tight truncate">Piutang Aktif (BON01)</span>
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 shrink-0">
              <HandCoins className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate whitespace-nowrap"
            title={formatRupiah(stats.totalBonOutstanding)}
          >
            {formatRupiahSingkat(stats.totalBonOutstanding)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex justify-between gap-2 min-w-0">
            <span className="truncate font-mono tabular-nums" title={`Kasbon Uang: ${formatRupiah(stats.totalKasbonUangAktif)}`}>
              Uang: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{formatRupiahSingkat(stats.totalKasbonUangAktif)}</strong>
            </span>
            <span
              className="truncate font-mono tabular-nums text-right"
              title={`Kasbon Barang: ${formatRupiah(Math.max(0, stats.totalBonOutstanding - stats.totalKasbonUangAktif))}`}
            >
              Barang: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{formatRupiahSingkat(Math.max(0, stats.totalBonOutstanding - stats.totalKasbonUangAktif))}</strong>
            </span>
          </div>
        </div>

        {/* Omzet Penjualan */}
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 mb-2.5 min-w-0">
            <span className="text-xs font-semibold tracking-tight truncate">Omzet Penjualan Toko</span>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate whitespace-nowrap"
            title={formatRupiah(stats.totalPenjualan)}
          >
            {formatRupiahSingkat(stats.totalPenjualan)}
          </div>
          <div
            className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 truncate"
            title={`Nilai Persediaan Toko: ${formatRupiah(stats.nilaiStokBarang)}`}
          >
            Nilai Persediaan:{' '}
            <span className="font-semibold font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {formatRupiahSingkat(stats.nilaiStokBarang)}
            </span>
          </div>
        </div>

        {/* Pembelian Hasil Bumi */}
        <div className="min-w-0 overflow-hidden bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs">
          <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 mb-2.5 min-w-0">
            <span className="text-xs font-semibold tracking-tight truncate">Pembelian Hasil Bumi</span>
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 shrink-0">
              <Wheat className="w-4 h-4" />
            </div>
          </div>
          <div
            className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate whitespace-nowrap"
            title={formatRupiah(stats.totalPembelianHasilBumi)}
          >
            {formatRupiahSingkat(stats.totalPembelianHasilBumi)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex justify-between gap-2 min-w-0">
            <span className="truncate font-mono tabular-nums">
              Ready: <strong className="text-emerald-700 dark:text-emerald-300 font-semibold">{((Number(stats.totalVolumeHasilBumiKg) || 0) / 1000).toFixed(1)} Ton</strong>
            </span>
            <span
              className="truncate font-mono tabular-nums text-right"
              title={`Terjual: ${(Number(stats.totalTerjualHasilBumiKg) || 0).toLocaleString('id-ID')} Kg · Titip: ${formatRupiah(stats.totalTitipOutstanding)}`}
            >
              Terjual: <strong className="text-slate-700 dark:text-slate-200 font-semibold">{((Number(stats.totalTerjualHasilBumiKg) || 0) / 1000).toFixed(1)} Ton</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Pusat Kontrol & Rekonsiliasi Kasir Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 p-5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3.5 mb-3.5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pusat Kliring Silang, Audit Mitra &amp; Cash Opname</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kompensasi otomatis titipan panen vs kasbon mitra, penggabungan akun kembar, dan hitung fisik laci sore
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenKontrolKasir ? onOpenKontrolKasir('kliring') : onNavigate('pusat-kontrol-kasir')
            }
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-300 self-start sm:self-auto cursor-pointer"
          >
            Buka Pusat Kontrol &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() =>
              onOpenKontrolKasir ? onOpenKontrolKasir('kliring') : onNavigate('pusat-kontrol-kasir')
            }
            className="min-w-0 overflow-hidden flex items-start space-x-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 hover:border-emerald-400 bg-slate-50/50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 transition-all text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
              <Scale className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Potong Bon Silang Panen</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                Kompensasi saldo titipan hasil bumi dengan kasbon mitra secara akurat
              </div>
              <div
                className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums truncate"
                title={`Titip ${formatRupiah(stats.totalTitipOutstanding)} · Bon ${formatRupiah(stats.totalBonOutstanding)}`}
              >
                Titip {formatRupiahSingkat(stats.totalTitipOutstanding)} · Bon {formatRupiahSingkat(stats.totalBonOutstanding)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenKontrolKasir ? onOpenKontrolKasir('duplikat') : onNavigate('pusat-kontrol-kasir')
            }
            className="min-w-0 overflow-hidden flex items-start space-x-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 hover:border-amber-400 bg-slate-50/50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 transition-all text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Detektor &amp; Merger Akun Kembar</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                Lacak ejaan nama mirip dan satukan riwayat seluruh nota ke satu akun utama
              </div>
              <div className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-medium truncate">
                Audit kemiripan nama &amp; nomor HP
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenKontrolKasir ? onOpenKontrolKasir('opname') : onNavigate('pusat-kontrol-kasir')
            }
            className="min-w-0 overflow-hidden flex items-start space-x-3 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 hover:border-slate-400 bg-slate-50/50 dark:bg-slate-800/60 hover:bg-white dark:hover:bg-slate-800 transition-all text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 group-hover:bg-slate-800 group-hover:text-white transition-colors">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Cash Opname Laci Kasir (KAS01)</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                Kalkulator lembar uang kertas &amp; logam sore hari beserta Berita Acara cetak
              </div>
              <div
                className="mt-1.5 text-[11px] text-slate-700 dark:text-slate-200 font-mono tabular-nums truncate"
                title={`Buku KAS01: ${formatRupiah(stats.saldoKas)}`}
              >
                Buku KAS01: {formatRupiahSingkat(stats.saldoKas)}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Ringkasan Stok Hasil Bumi Bulanan (Terjual vs Ready di Gudang) */}
      <RingkasanHasilBumiBulananWidget
        onNavigate={onNavigate}
        refreshTrigger={stats}
      />

      {/* Widget Buku Kas & Arus Kas Harian (Logic Rekapan Harian Bos) */}
      <BukuKasHarianBosWidget
        onNavigate={onNavigate}
        onRefreshParent={onRefresh}
      />

      {/* Saldo Rekening Perusahaan Detail Grid */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5 gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center space-x-2">
              <Landmark className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
              <span>Posisi Saldo Rekening Perusahaan</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kas brankas fisik kasir dan seluruh rekening bank resmi perusahaan
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('master-rekening')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-300 self-start sm:self-auto cursor-pointer"
          >
            Buka Master Rekening &rarr;
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {stats.rekeningList
            .filter(
              (r) =>
                (r.kategori === 'PERUSAHAAN' ||
                  (!r.kategori && !r.isVirtual && !r.kode.startsWith('REK-'))) &&
                !r.isRekeningTitip &&
                !r.isAnakPerusahaan
            )
            .map((rek) => (
              <div
                key={rek.kode}
                className={`min-w-0 overflow-hidden p-3.5 rounded-xl border text-xs transition-colors ${
                  rek.kode === 'KAS01'
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/40 border-emerald-200/90 dark:border-emerald-800/70'
                    : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
                  <span className="font-mono font-bold text-slate-700 dark:text-slate-200 truncate">{rek.kode}</span>
                  <span className="text-[10px] text-slate-400 font-medium shrink-0">
                    {rek.kode === 'KAS01' ? 'Kas Tunai' : 'Bank PT'}
                  </span>
                </div>
                <div className="text-slate-500 dark:text-slate-400 text-[11px] truncate mb-1.5">{rek.nama}</div>
                <div
                  className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums truncate whitespace-nowrap"
                  title={formatRupiah(rek.saldoSaatIni)}
                >
                  {formatRupiahSingkat(rek.saldoSaatIni)}
                </div>
              </div>
            ))}
        </div>

        {/* Rekening Titip Uang Karyawan (Backup Transaksi PT) */}
        {(() => {
          const titipAccounts = stats.rekeningList.filter(
            (r) =>
              !r.isVirtual &&
              !r.isAnakPerusahaan &&
              (r.kategori === 'REKENING_TITIP' || r.isRekeningTitip) &&
              r.status === 'AKTIF'
          );
          if (titipAccounts.length === 0) return null;
          return (
            <div className="pt-2 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-1.5 font-bold text-sky-900 dark:text-sky-200">
                  <ShieldCheck className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                  <span>Rekening Titip Uang Karyawan (Dana Amanah Transaksi PT)</span>
                </div>
                <span className="text-[11px] text-sky-700 dark:text-sky-300">
                  Terhubung ke Rekening Koran karyawan untuk audit pembelanjaan
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {titipAccounts.map((rek) => (
                  <div
                    key={rek.kode}
                    className="min-w-0 overflow-hidden p-3.5 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/60 dark:bg-sky-950/40 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
                      <span className="font-mono font-bold text-sky-900 dark:text-sky-200 truncate">{rek.kode}</span>
                      <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold shrink-0">
                        Titip Uang
                      </span>
                    </div>
                    <div className="text-slate-800 dark:text-slate-100 font-semibold text-[11px] truncate">
                      {rek.nama}
                    </div>
                    <div className="text-sky-700 dark:text-sky-300 text-[10px] truncate mb-1.5">
                      Pemegang: {rek.namaKaryawanTerkait || rek.atasNama || '-'}
                    </div>
                    <div
                      className="text-sm font-bold text-sky-950 dark:text-sky-200 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(rek.saldoSaatIni)}
                    >
                      {formatRupiahSingkat(rek.saldoSaatIni)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Division Operational Accounts Note & Mini Ribbon */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-800 dark:text-slate-100">Alokasi Operasional 6 Divisi:</span>
            <span className="text-slate-500 dark:text-slate-400 text-[11px]">
              Pencatatan upah harian &amp; dropping unit bisnis tetap mengacu pada kas fisik perusahaan.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('menu-divisi')}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer shrink-0"
          >
            Lihat Keuangan Divisi &rarr;
          </button>
        </div>
      </div>

      {/* Bottom Section: Recent Transactions & Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Transactions (2 cols) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs overflow-hidden">
          <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Aktivitas Transaksi Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('laporan-transaksi')}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
            >
              Lihat Semua Laporan &rarr;
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-x-auto text-xs">
            {!stats.recentTransactions || stats.recentTransactions.length === 0 ? (
              <div className="p-8 text-center text-slate-400">Belum ada transaksi tercatat</div>
            ) : (
              (stats.recentTransactions || []).map((tx) => {
                const inflow = isTxInflow(tx.kategori);
                const transfer = isTxTransfer(tx.kategori);

                return (
                  <div
                    key={tx.id}
                    className="p-3.5 sm:px-5 flex items-center justify-between hover:bg-slate-50/70 dark:hover:bg-slate-800/80 transition-colors gap-3"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          inflow
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/80 dark:ring-emerald-800/70'
                            : transfer
                            ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 ring-1 ring-sky-200/80 dark:ring-sky-800/70'
                            : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 ring-1 ring-rose-200/80 dark:ring-rose-800/70'
                        }`}
                      >
                        {inflow && <ArrowDownLeft className="w-4 h-4" />}
                        {transfer && <ArrowLeftRight className="w-4 h-4" />}
                        {!inflow && !transfer && <ArrowUpRight className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{tx.label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {tx.pihakTerkait} · Rek: <span className="font-mono text-slate-700 dark:text-slate-200">{tx.rekening}</span>
                          {' · '}
                          <span
                            className={`font-mono font-semibold ${
                              inflow
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : transfer
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {inflow ? 'Uang Masuk' : transfer ? 'Mutasi' : 'Uang Keluar'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-bold font-mono tabular-nums ${
                          inflow
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : transfer
                            ? 'text-sky-700 dark:text-sky-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {inflow ? '+ ' : transfer ? '⇄ ' : '− '}
                        {formatRupiah(tx.nominal)}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-400">
                        {tx.tanggal} · {tx.jam}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Low Stock Warning Box (1 col) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center space-x-2 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Stok Perlu Restok</span>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                {(stats.stokMenipis || []).length} item
              </span>
            </div>

            <div className="mt-3.5 space-y-2 text-xs">
              {!stats.stokMenipis || stats.stokMenipis.length === 0 ? (
                <div className="text-center py-8 text-emerald-700 dark:text-emerald-300 text-xs">
                  Seluruh stok produk saat ini berada di atas batas minimum.
                </div>
              ) : (
                (stats.stokMenipis || []).map((item) => (
                  <div
                    key={item.kode}
                    className="p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/70"
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{item.namaProduk}</div>
                    <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 mt-1 font-mono tabular-nums">
                      <span>
                        Sisa: <strong className="text-amber-800 dark:text-amber-300">{item.stok} {item.satuan}</strong>
                      </span>
                      <span>Min: {item.minimum} {item.satuan}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('stok-barang')}
            className="w-full mt-4 py-2.5 text-xs font-semibold text-center text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
          >
            Buka Manajemen Stok &rarr;
          </button>
        </div>
      </div>
    </div>
  );
};
