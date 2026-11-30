import React, { useState, useEffect } from 'react';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  Copy,
  Check,
  Printer,
  ChevronRight,
  Building2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Landmark,
  ShieldCheck,
  Scale,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import { formatRupiah, formatRupiahSingkat, formatTanggalIndo, getWIBTodayString } from '../../utils/format.ts';
import { ActiveTab } from '../layout/Sidebar.tsx';

interface Props {
  onNavigate?: (tab: ActiveTab) => void;
  onRefreshParent?: () => void;
}

export const BukuKasHarianBosWidget: React.FC<Props> = ({ onNavigate, onRefreshParent }) => {
  const [selectedDate, setSelectedDate] = useState<string>(getWIBTodayString());
  const [data, setData] = useState<{
    tanggal: string;
    totalUangMasuk: number;
    rincianMasuk: {
      penjualanToko: number;
      bayarBon: number;
      droppingMasuk: number;
      jumlahTransaksi: number;
    };
    totalUangKeluar: number;
    rincianKeluar: {
      pengeluaranDivisi: number;
      beliHasilBumi: number;
      kasbonUang: number;
      kulakanBarang: number;
      pencairanTitipan: number;
      upahGaji: number;
      setorKeBerangkas?: number;
      jumlahTransaksi: number;
    };
    arusKasBersih: number;
    saldoKasFisik: number;
    saldoTotalBank: number;
    totalSaldoRil: number;
    rekapDivisiHariIni: Array<{
      divisi: string;
      total: number;
      count: number;
    }>;
  } | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [copiedWA, setCopiedWA] = useState<boolean>(false);

  const loadData = async (tgl: string, silent = false) => {
    if (!silent && !data) setLoading(true);
    try {
      const res = await api.getRekapHarianKas(tgl);
      setData(res);
    } catch (err) {
      console.warn('Gagal memuat rekap arus kas harian bos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(selectedDate, Boolean(data));
  }, [selectedDate]);

  useEffect(() => {
    const onErpUpdated = () => loadData(selectedDate, true);
    window.addEventListener('erp:data-updated', onErpUpdated);
    return () => window.removeEventListener('erp:data-updated', onErpUpdated);
  }, [selectedDate]);

  const handleCopyWhatsApp = () => {
    if (!data) return;

    const tglTeks = formatTanggalIndo(selectedDate);
    const surplusDefisit = data.arusKasBersih >= 0 ? 'SURPLUS (+)' : 'DEFISIT (-)';

    const divLines =
      data.rekapDivisiHariIni.length > 0
        ? data.rekapDivisiHariIni
            .map((d) => `  • ${d.divisi}: ${formatRupiah(d.total)} (${d.count} trx)`)
            .join('\n')
        : '  • Tidak ada pengeluaran divisi hari ini';

    const msg = `*LAPORAN REKAP HARIAN KAS & ARUS KEUANGAN*
*PT. WIJAYA AGRO PERKASA*
Hari / Tanggal: ${tglTeks}

==============================
🟢 *TOTAL UANG MASUK: ${formatRupiah(data.totalUangMasuk)}*
  • Penjualan Toko: ${formatRupiah(data.rincianMasuk.penjualanToko)}
  • Pelunasan / Bayar Bon: ${formatRupiah(data.rincianMasuk.bayarBon)}
  • Dropping / Kas Lainnya: ${formatRupiah(data.rincianMasuk.droppingMasuk)}
  _Total: ${data.rincianMasuk.jumlahTransaksi} transaksi masuk_

🔴 *TOTAL UANG KELUAR: ${formatRupiah(data.totalUangKeluar)}*
  • Operasional Divisi: ${formatRupiah(data.rincianKeluar.pengeluaranDivisi)}
  • Pembelian Panen Petani: ${formatRupiah(data.rincianKeluar.beliHasilBumi)}
  • Pencairan Kasbon Uang: ${formatRupiah(data.rincianKeluar.kasbonUang)}
  • Kulakan Barang Toko: ${formatRupiah(data.rincianKeluar.kulakanBarang)}
  • Pencairan Titip Panen: ${formatRupiah(data.rincianKeluar.pencairanTitipan)}
  • Beban Upah / Gaji: ${formatRupiah(data.rincianKeluar.upahGaji)}${
      (data.rincianKeluar.setorKeBerangkas || 0) > 0
        ? `\n  • Pengembalian Kasir ke Berangkas: ${formatRupiah(data.rincianKeluar.setorKeBerangkas || 0)}`
        : ''
    }
  _Total: ${data.rincianKeluar.jumlahTransaksi} transaksi keluar_

⚖️ *ARUS KAS BERSIH (${surplusDefisit}): ${formatRupiah(data.arusKasBersih)}*

==============================
📊 *RINCIAN PENGELUARAN DIVISI HARI INI:*
${divLines}

==============================
💰 *POSISI TUTUP KASIR & BANK (${tglTeks}):*
  • Saldo Awal Kasir Pagi: Rp 0 (Per Hari)
  • Saldo Akhir / Selisih Kasir (${tglTeks}): ${formatRupiah(data.saldoKasFisik)}
  • Total Rekening Bank: ${formatRupiah(data.saldoTotalBank)}
  • Total Kas & Bank Riil: ${formatRupiah(data.totalSaldoRil)}

_Laporan otomatis terintegrasi dari ERP PT. WIJAYA AGRO PERKASA_`;

    navigator.clipboard.writeText(msg).then(() => {
      setCopiedWA(true);
      setTimeout(() => setCopiedWA(false), 3000);
    });
  };

  const handlePrintSlip = () => {
    window.print();
  };

  const handleSetQuickToday = () => {
    setSelectedDate(getWIBTodayString());
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs p-5 sm:p-6 space-y-5">
      {/* Header Widget */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/70 rounded-xl text-amber-700 dark:text-amber-300">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Buku Arus Kas Harian (Rekapan Harian Bos)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perhitungan otomatis uang masuk &amp; uang keluar harian sesuai pembukuan kasir tanpa input ganda
              </p>
            </div>
          </div>
        </div>

        {/* Date Selector & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl px-2.5 py-1.5 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-slate-800 dark:text-slate-100 text-xs font-semibold focus:outline-none cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={handleSetQuickToday}
            className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsApp}
            disabled={!data || loading}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl shadow-2xs transition-colors cursor-pointer"
            title="Salin rekap harian ke format teks WhatsApp untuk dilaporkan ke bos"
          >
            {copiedWA ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedWA ? 'Tersalin WA!' : 'Salin Format WA Bos'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSlip}
            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl transition-colors cursor-pointer"
            title="Cetak lembar rekap harian"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              loadData(selectedDate);
              onRefreshParent?.();
            }}
            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-xl transition-colors cursor-pointer"
            title="Segarkan data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="flex items-center justify-center py-10 text-xs text-slate-400">
          <div className="animate-spin w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full mr-2" />
          Menghitung pergerakan arus kas harian...
        </div>
      ) : (
        <div className="space-y-4">
          {/* 3 Large KPI Summary Cards: Uang Masuk, Uang Keluar, Arus Kas Bersih */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {/* Card 1: TOTAL UANG MASUK */}
            <div className="min-w-0 overflow-hidden p-4 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/40 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 min-w-0">
                <span className="flex items-center space-x-1.5 min-w-0 truncate">
                  <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">Uang Masuk (Kas In)</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300 font-semibold shrink-0">
                  {data.rincianMasuk.jumlahTransaksi} Trx
                </span>
              </div>
              <div
                className="text-2xl font-black font-mono tabular-nums text-emerald-950 dark:text-emerald-200 tracking-tight truncate whitespace-nowrap"
                title={formatRupiah(data.totalUangMasuk)}
              >
                {formatRupiahSingkat(data.totalUangMasuk)}
              </div>
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300 space-y-1 pt-1.5 border-t border-emerald-200/60 dark:border-emerald-800/70">
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="truncate">• Penjualan Toko Kasir:</span>
                  <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianMasuk.penjualanToko)}>
                    {formatRupiahSingkat(data.rincianMasuk.penjualanToko)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="truncate">• Setoran Pelunasan Bon:</span>
                  <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianMasuk.bayarBon)}>
                    {formatRupiahSingkat(data.rincianMasuk.bayarBon)}
                  </span>
                </div>
                {data.rincianMasuk.droppingMasuk > 0 && (
                  <div className="flex justify-between gap-2 min-w-0">
                    <span className="truncate">• Dropping Masuk:</span>
                    <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianMasuk.droppingMasuk)}>
                      {formatRupiahSingkat(data.rincianMasuk.droppingMasuk)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: TOTAL UANG KELUAR */}
            <div className="min-w-0 overflow-hidden p-4 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/40 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-rose-800 dark:text-rose-300 min-w-0">
                <span className="flex items-center space-x-1.5 min-w-0 truncate">
                  <ArrowDownRight className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="truncate">Uang Keluar (Kas Out)</span>
                </span>
                <span className="text-[11px] font-mono tabular-nums text-rose-700 dark:text-rose-300 font-semibold shrink-0">
                  {data.rincianKeluar.jumlahTransaksi} Trx
                </span>
              </div>
              <div
                className="text-2xl font-black font-mono tabular-nums text-rose-950 dark:text-rose-200 tracking-tight truncate whitespace-nowrap"
                title={formatRupiah(data.totalUangKeluar)}
              >
                {formatRupiahSingkat(data.totalUangKeluar)}
              </div>
              <div className="text-[11px] text-rose-800/80 dark:text-rose-300 space-y-1 pt-1.5 border-t border-rose-200/60 dark:border-rose-800/70">
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="truncate">• Operasional Divisi:</span>
                  <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.pengeluaranDivisi)}>
                    {formatRupiahSingkat(data.rincianKeluar.pengeluaranDivisi)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="truncate">• Pembelian Panen Petani:</span>
                  <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.beliHasilBumi)}>
                    {formatRupiahSingkat(data.rincianKeluar.beliHasilBumi)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 min-w-0">
                  <span className="truncate">• Pencairan Kasbon Uang:</span>
                  <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.kasbonUang)}>
                    {formatRupiahSingkat(data.rincianKeluar.kasbonUang)}
                  </span>
                </div>
                {data.rincianKeluar.kulakanBarang > 0 && (
                  <div className="flex justify-between gap-2 min-w-0">
                    <span className="truncate">• Kulakan Toko:</span>
                    <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.kulakanBarang)}>
                      {formatRupiahSingkat(data.rincianKeluar.kulakanBarang)}
                    </span>
                  </div>
                )}
                {data.rincianKeluar.pencairanTitipan > 0 && (
                  <div className="flex justify-between gap-2 min-w-0">
                    <span className="truncate">• Cairkan Titip Panen:</span>
                    <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.pencairanTitipan)}>
                      {formatRupiahSingkat(data.rincianKeluar.pencairanTitipan)}
                    </span>
                  </div>
                )}
                {data.rincianKeluar.upahGaji > 0 && (
                  <div className="flex justify-between gap-2 min-w-0">
                    <span className="truncate">• Beban Upah / Gaji:</span>
                    <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.upahGaji)}>
                      {formatRupiahSingkat(data.rincianKeluar.upahGaji)}
                    </span>
                  </div>
                )}
                {(data.rincianKeluar.setorKeBerangkas || 0) > 0 && (
                  <div className="flex justify-between gap-2 min-w-0">
                    <span className="truncate">• Kembali ke Berangkas:</span>
                    <span className="font-semibold font-mono tabular-nums whitespace-nowrap shrink-0" title={formatRupiah(data.rincianKeluar.setorKeBerangkas || 0)}>
                      {formatRupiahSingkat(data.rincianKeluar.setorKeBerangkas || 0)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Card 3: ARUS KAS BERSIH (NET) */}
            <div
              className={`min-w-0 overflow-hidden p-4 rounded-xl border space-y-2 ${
                data.arusKasBersih >= 0
                  ? 'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/40'
                  : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/60 dark:bg-amber-950/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold min-w-0">
                <span className="flex items-center space-x-1.5 text-zinc-800 dark:text-slate-100 min-w-0 truncate">
                  <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="truncate">Arus Kas Bersih Harian</span>
                </span>
                <span
                  className={`text-[11px] font-bold shrink-0 ${
                    data.arusKasBersih === 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : data.arusKasBersih > 0
                      ? 'text-indigo-700 dark:text-indigo-300'
                      : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {data.arusKasBersih === 0 ? 'PAS RP 0' : data.arusKasBersih > 0 ? 'SURPLUS' : 'SELISIH'}
                </span>
              </div>
              <div
                className={`text-2xl font-black font-mono tabular-nums tracking-tight truncate whitespace-nowrap ${
                  data.arusKasBersih >= 0 ? 'text-indigo-950 dark:text-indigo-200' : 'text-amber-950 dark:text-amber-200'
                }`}
                title={`${data.arusKasBersih >= 0 ? '+' : ''}${formatRupiah(data.arusKasBersih)}`}
              >
                {data.arusKasBersih > 0 ? '+' : ''}
                {formatRupiahSingkat(data.arusKasBersih)}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-slate-400 pt-1 border-t border-zinc-200 dark:border-slate-700/80">
                Saldo awal kasir Rp 0 per hari · Tidak menarik transaksi hari lain.
              </p>
              <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-slate-300 font-medium min-w-0">
                <span className="truncate">
                  {data.saldoKasFisik === 0
                    ? 'Kasir Tutup Buku (Pas Rp 0):'
                    : 'Selisih / Sisa Kasir Hari Ini:'}
                </span>
                <span
                  className={`font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    data.saldoKasFisik === 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : data.saldoKasFisik > 0
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                  title={formatRupiah(data.saldoKasFisik)}
                >
                  {data.saldoKasFisik > 0 ? '+' : ''}
                  {formatRupiahSingkat(data.saldoKasFisik)}
                </span>
              </div>
            </div>
          </div>

          {/* Breakdown Pengeluaran per Divisi Hari Ini */}
          {data.rekapDivisiHariIni.length > 0 && (
            <div className="bg-zinc-50 dark:bg-slate-800/60 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-800 dark:text-slate-100 flex items-center space-x-1.5">
                  <Building2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>Rincian Pengeluaran Per Divisi ({data.rekapDivisiHariIni.length} Divisi Bergerak):</span>
                </span>
                {onNavigate && (
                  <button
                    onClick={() => onNavigate('kasir-pengeluaran')}
                    className="text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-rose-300 flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Buka Menu Pengeluaran Divisi</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {data.rekapDivisiHariIni.map((div) => (
                  <div
                    key={div.divisi}
                    className="min-w-0 overflow-hidden p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 text-xs shadow-2xs"
                  >
                    <div className="font-bold text-zinc-900 dark:text-slate-100 truncate text-[11px]">{div.divisi}</div>
                    <div
                      className="font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums text-xs mt-0.5 truncate whitespace-nowrap"
                      title={formatRupiah(div.total)}
                    >
                      {formatRupiahSingkat(div.total)}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 truncate">{div.count} pengeluaran</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bottom Footnote info */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-zinc-500 dark:text-slate-400 pt-1 border-t border-zinc-100 dark:border-slate-800 gap-2">
            <span className="flex items-center space-x-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 inline" />
              <span>Logic pembukuan harian bos ini aktif secara real-time dan terverifikasi dengan buku kasir.</span>
            </span>
            <span>PT. WIJAYA AGRO PERKASA</span>
          </div>
        </div>
      )}
    </div>
  );
};
