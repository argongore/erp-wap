import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Filter,
  Info,
  Landmark,
  Layers,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  api,
  type AuditKategoriBreakdown,
  type AuditMutasiResponse,
  type AuditMutasiTargetType,
  type AuditPeriodeMode,
  type RingkasanMutasiSemuaRekeningResponse,
} from '../../api/client.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';

export interface AuditMutasiTarget {
  type: AuditMutasiTargetType;
  kodeOrNama: string;
  label?: string;
  initialPeriodeMode?: AuditPeriodeMode;
  initialMonthKey?: string;
  initialShowAllSummary?: boolean;
}

interface ModalAuditMutasiRekeningProps {
  target: AuditMutasiTarget | null;
  onClose: () => void;
  onSaldoSynced?: () => void;
}

type SortMode = 'TERBARU' | 'TERLAMA' | 'NOMINAL_TERBESAR';
type ArahFilter = 'ALL' | 'MASUK' | 'KELUAR';

function toDateKeyDmy(tgl?: string): number {
  if (!tgl) return 0;
  const parts = String(tgl).trim().split(/[-/]/);
  if (parts.length !== 3) return 0;
  if (parts[0].length === 4) {
    return Number(parts[0]) * 10000 + Number(parts[1]) * 100 + Number(parts[2]);
  }
  return Number(parts[2]) * 10000 + Number(parts[1]) * 100 + Number(parts[0]);
}

function toDateKeyYmd(ymd?: string): number {
  if (!ymd) return 0;
  const parts = ymd.split('-');
  if (parts.length !== 3) return 0;
  return Number(parts[0]) * 10000 + Number(parts[1]) * 100 + Number(parts[2]);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const ModalAuditMutasiRekening: React.FC<ModalAuditMutasiRekeningProps> = ({
  target,
  onClose,
  onSaldoSynced,
}) => {
  const [activeKodeOrNama, setActiveKodeOrNama] = useState<string>('');
  const [periodeMode, setPeriodeMode] = useState<AuditPeriodeMode>('CUTOFF_AKTIF');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('');
  const [showAllSummary, setShowAllSummary] = useState<boolean>(false);
  const [ringkasanAll, setRingkasanAll] = useState<RingkasanMutasiSemuaRekeningResponse | null>(null);
  const [loadingRingkasan, setLoadingRingkasan] = useState<boolean>(false);

  const [data, setData] = useState<AuditMutasiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [confirmSync, setConfirmSync] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [arahFilter, setArahFilter] = useState<ArahFilter>('ALL');
  const [kategoriFilter, setKategoriFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('TERBARU');
  const [showBreakdown, setShowBreakdown] = useState(true);

  const loadRingkasan = useCallback(
    async (mode: AuditPeriodeMode, mk: string) => {
      if (!target || target.type !== 'REKENING_KAS') return;
      setLoadingRingkasan(true);
      try {
        const res = await api.getRingkasanMutasiRekeningPerusahaan({
          periodeMode: mode,
          monthKey: mode === 'BULAN' ? mk : undefined,
        });
        setRingkasanAll(res);
      } catch {
        // non-blocking for switcher
      } finally {
        setLoadingRingkasan(false);
      }
    },
    [target]
  );

  const loadAudit = useCallback(
    async (overrideKode?: string, overrideMode?: AuditPeriodeMode, overrideMonth?: string) => {
      if (!target) return;
      const kodeToLoad = overrideKode || activeKodeOrNama || target.kodeOrNama;
      const modeToUse =
        overrideMode ??
        (target.type === 'DIVISI' && periodeMode === 'CUTOFF_AKTIF'
          ? 'SEMUA_HISTORI'
          : periodeMode);
      const monthToUse = overrideMonth ?? selectedMonthKey;

      setLoading(true);
      setError('');
      setConfirmSync(false);
      try {
        const res =
          target.type === 'DIVISI'
            ? await api.getAuditMutasiDivisi(kodeToLoad, {
                periodeMode: modeToUse,
                monthKey: modeToUse === 'BULAN' ? monthToUse : undefined,
              })
            : await api.getAuditMutasiRekening(kodeToLoad, {
                periodeMode: modeToUse,
                monthKey: modeToUse === 'BULAN' ? monthToUse : undefined,
              });
        setData(res);
      } catch (err: any) {
        setError(err?.message || 'Gagal memuat data mutasi audit.');
      } finally {
        setLoading(false);
      }
    },
    [target, activeKodeOrNama, periodeMode, selectedMonthKey]
  );

  useEffect(() => {
    if (!target) {
      setData(null);
      setRingkasanAll(null);
      setSyncMessage('');
      setConfirmSync(false);
      return;
    }
    const initMode: AuditPeriodeMode =
      target.initialPeriodeMode ||
      (target.type === 'DIVISI' ? 'SEMUA_HISTORI' : 'CUTOFF_AKTIF');
    const initMonth = target.initialMonthKey || '';
    const initShowSummary = Boolean(target.initialShowAllSummary && target.type === 'REKENING_KAS');

    setActiveKodeOrNama(target.kodeOrNama);
    setPeriodeMode(initMode);
    setSelectedMonthKey(initMonth);
    setShowAllSummary(initShowSummary);
    setSearchQuery('');
    setArahFilter('ALL');
    setKategoriFilter('ALL');
    setStartDate('');
    setEndDate('');
    setSortMode('TERBARU');
    setSyncMessage('');

    void loadAudit(target.kodeOrNama, initMode, initMonth);
    if (target.type === 'REKENING_KAS') {
      void loadRingkasan(initMode, initMonth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    arahFilter !== 'ALL' ||
    kategoriFilter !== 'ALL' ||
    startDate !== '' ||
    endDate !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setArahFilter('ALL');
    setKategoriFilter('ALL');
    setStartDate('');
    setEndDate('');
  };

  const filteredRows = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    const minKey = toDateKeyYmd(startDate);
    const maxKey = toDateKeyYmd(endDate);

    const list = data.mutasi.filter((row) => {
      if (arahFilter === 'MASUK' && row.masuk <= 0) return false;
      if (arahFilter === 'KELUAR' && row.keluar <= 0) return false;
      if (kategoriFilter !== 'ALL' && row.kategori !== kategoriFilter) return false;

      if (minKey > 0 || maxKey > 0) {
        const rk = toDateKeyDmy(row.tanggal);
        if (minKey > 0 && rk < minKey) return false;
        if (maxKey > 0 && rk > maxKey) return false;
      }

      if (q) {
        const nominalStr = String(row.masuk > 0 ? row.masuk : row.keluar);
        const hay = [
          row.refId,
          row.tanggal,
          row.kategoriLabel,
          row.uraian,
          row.pihakTerkait,
          row.divisi,
          row.rekeningTerkait,
          row.metode,
          nominalStr,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === 'TERLAMA') {
      return list; // data.mutasi is already chronological ascending
    }
    if (sortMode === 'NOMINAL_TERBESAR') {
      return [...list].sort((a, b) => {
        const magA = Math.max(a.masuk, a.keluar);
        const magB = Math.max(b.masuk, b.keluar);
        if (magB !== magA) return magB - magA;
        return b.timestampMs - a.timestampMs;
      });
    }
    // TERBARU (reverse chronological)
    return [...list].reverse();
  }, [data, searchQuery, arahFilter, kategoriFilter, startDate, endDate, sortMode]);

  const filteredTotals = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const r of filteredRows) {
      masuk += r.masuk;
      keluar += r.keluar;
    }
    return { masuk, keluar, net: masuk - keluar };
  }, [filteredRows]);

  const topOutflowCategories = useMemo<AuditKategoriBreakdown[]>(() => {
    if (!data) return [];
    return [...data.ringkasanKategori]
      .filter((k) => k.totalKeluar > 0)
      .sort((a, b) => b.totalKeluar - a.totalKeluar)
      .slice(0, 3);
  }, [data]);

  const handleSinkronSaldo = async () => {
    if (!data || data.targetType !== 'REKENING_KAS') return;
    setSyncing(true);
    setError('');
    try {
      const res = await api.sinkronSaldoRekeningKeMutasi(data.kode);
      setSyncMessage(
        res.message ||
          `Saldo ${res.nama} (${res.kode}) disinkronkan ke ${formatRupiah(res.saldoSesudah)}.`
      );
      setConfirmSync(false);
      await loadAudit();
      onSaldoSynced?.();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
    } catch (err: any) {
      setError(err?.message || 'Gagal menyinkronkan saldo sistem.');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const headers = [
      'No',
      'Tanggal',
      'Jam',
      'No Ref',
      'Kategori',
      'Uraian',
      'Pihak Terkait',
      'Divisi',
      'Rekening Terkait',
      'Metode',
      'Masuk (Rp)',
      'Keluar (Rp)',
      'Saldo Berjalan (Rp)',
    ];
    const rows: Array<Array<string | number>> = [
      [
        0,
        data.ledgerStartDate || '-',
        '-',
        'SALDO-AWAL',
        'Saldo Awal',
        `Saldo awal ${data.nama} (${data.kode})`,
        '-',
        '-',
        data.kode,
        '-',
        data.saldoAwal >= 0 ? data.saldoAwal : 0,
        data.saldoAwal < 0 ? Math.abs(data.saldoAwal) : 0,
        data.saldoAwal,
      ],
      ...filteredRows.map((r, idx) => [
        idx + 1,
        r.tanggal,
        r.jam,
        r.refId,
        r.kategoriLabel,
        r.uraian,
        r.pihakTerkait,
        r.divisi,
        r.rekeningTerkait,
        r.metode,
        r.masuk,
        r.keluar,
        r.saldoBerjalan,
      ]),
    ];

    const csvLines = [headers, ...rows].map((line) => line.map(escapeCsvCell).join(','));
    const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const periodTag =
      data.periodeMode === 'BULAN' && data.activeMonthKey
        ? `_${data.activeMonthKey}`
        : data.periodeMode === 'SEMUA_HISTORI'
        ? '_SEMUA_HISTORI'
        : '';
    const safeName = `${data.targetType}_${data.kode}${periodTag}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.href = url;
    link.download = `MUTASI_AUDIT_${safeName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSelectPeriode = (nextMode: AuditPeriodeMode, nextMonthKey: string = '') => {
    setPeriodeMode(nextMode);
    setSelectedMonthKey(nextMonthKey);
    setKategoriFilter('ALL');
    setStartDate('');
    setEndDate('');
    setSyncMessage('');
    void loadAudit(activeKodeOrNama || target?.kodeOrNama, nextMode, nextMonthKey);
    if (target?.type === 'REKENING_KAS') {
      void loadRingkasan(nextMode, nextMonthKey);
    }
  };

  const handleSwitchRekening = (nextKode: string) => {
    if (!nextKode) return;
    setActiveKodeOrNama(nextKode);
    setKategoriFilter('ALL');
    setSyncMessage('');
    void loadAudit(nextKode, periodeMode, selectedMonthKey);
  };

  if (!target) return null;

  const isDivisi = (data?.targetType || target.type) === 'DIVISI';
  const availableMonths =
    (ringkasanAll?.availableMonths && ringkasanAll.availableMonths.length > 0
      ? ringkasanAll.availableMonths
      : data?.availableMonths) || [];
  const showSelisihBanner =
    data &&
    data.targetType === 'REKENING_KAS' &&
    !data.isHistoricalPreview &&
    Math.abs(data.selisihAudit) > 0;
  const showMinusDiagnostic = data && !data.isHistoricalPreview && data.saldoHitungMutasi < 0;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-[1380px] max-h-[94vh] flex flex-col overflow-hidden print:max-h-none print:max-w-none print:shadow-none print:border-0 print:rounded-none">
        {/* Header Bar */}
        <header className="px-5 py-3.5 bg-slate-900 text-white border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0 print:bg-white print:text-slate-950 print:border-slate-300">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 print:hidden">
              {isDivisi ? (
                <Building2 className="w-4.5 h-4.5 text-amber-400" />
              ) : (
                <Landmark className="w-4.5 h-4.5 text-emerald-400" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                {data?.nama || target.label || target.kodeOrNama}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300 print:text-slate-600">
                <span>{isDivisi ? 'Audit Mutasi Divisi' : 'Audit Mutasi Rekening Kas & Bank'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{data?.kode || target.kodeOrNama}</span>
                {data?.nomorRekening && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">No. Rek {data.nomorRekening}</span>
                  </>
                )}
                {data?.atasNama && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>a.n. {data.atasNama}</span>
                  </>
                )}
                {data?.activePeriodeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-300 font-semibold print:text-slate-800">
                      {data.activePeriodeLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 print:hidden">
            {!isDivisi && (
              <button
                type="button"
                onClick={() => {
                  const next = !showAllSummary;
                  setShowAllSummary(next);
                  if (next && !ringkasanAll) {
                    void loadRingkasan(periodeMode, selectedMonthKey);
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showAllSummary
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                }`}
                title="Lihat rekap mutasi seluruh rekening perusahaan untuk periode yang dipilih"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Rekap Semua Rekening</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data || loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="Unduh mutasi sebagai file CSV / Excel"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={!data || loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="Cetak laporan mutasi audit"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>

            <button
              type="button"
              onClick={() => {
                void loadAudit();
                if (!isDivisi) void loadRingkasan(periodeMode, selectedMonthKey);
              }}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="Muat ulang data mutasi"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Tutup Audit Mutasi (Esc)"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/70 dark:bg-slate-800/60 print:bg-white print:p-2 print:overflow-visible">
          {/* Bar Filter Periode & Pindah Rekening Perusahaan */}
          {data && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg p-3.5 space-y-2.5 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 mr-1">
                    <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Periode Mutasi:</span>
                  </span>

                  {!isDivisi && (
                    <button
                      type="button"
                      onClick={() => handleSelectPeriode('CUTOFF_AKTIF')}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        periodeMode === 'CUTOFF_AKTIF'
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-700 dark:border-emerald-700'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Cut-off Aktif
                      {data.cutoffResmiRekening ? ` (${data.cutoffResmiRekening})` : ''}
                    </button>
                  )}

                  {availableMonths.map((m) => {
                    const active = periodeMode === 'BULAN' && selectedMonthKey === m.monthKey;
                    return (
                      <button
                        key={m.monthKey}
                        type="button"
                        onClick={() => handleSelectPeriode('BULAN', m.monthKey)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-2xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                        }`}
                      >
                        {m.label}{' '}
                        <span
                          className={`font-mono text-[10px] ${
                            active ? 'text-indigo-100' : 'text-slate-400'
                          }`}
                        >
                          ({m.jumlahTrx})
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handleSelectPeriode('SEMUA_HISTORI')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      periodeMode === 'SEMUA_HISTORI'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                    }`}
                  >
                    Semua Histori (Sejak Awal)
                  </button>
                </div>
              </div>

              {!isDivisi && ringkasanAll && ringkasanAll.accounts.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                    Rekening Perusahaan:
                  </span>
                  {ringkasanAll.accounts.map((acc) => {
                    const isActive = acc.kode.toUpperCase() === data.kode.toUpperCase();
                    return (
                      <button
                        key={acc.kode}
                        type="button"
                        onClick={() => handleSwitchRekening(acc.kode)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                          isActive
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        <span className="font-mono font-bold">{acc.kode}</span>
                        <span className="hidden sm:inline">{acc.nama}</span>
                        <span
                          className={`font-mono text-[10px] ${
                            isActive ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          ({acc.jumlahTransaksi})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Panel Ringkasan Semua Rekening Perusahaan pada Periode Aktif */}
          {!isDivisi && showAllSummary && ringkasanAll && (
            <section className="bg-white dark:bg-slate-900 border-2 border-indigo-300/80 dark:border-indigo-700/80 rounded-lg overflow-hidden print:hidden">
              <div className="px-4 py-2.5 bg-indigo-50/80 dark:bg-indigo-950/40 border-b border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-950 dark:text-indigo-200">
                  <Layers className="w-4 h-4 text-indigo-700 dark:text-indigo-300" />
                  <span>
                    Ringkasan Mutasi Tiap Rekening Perusahaan · {ringkasanAll.activePeriodeLabel}
                  </span>
                  {loadingRingkasan && <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />}
                </div>
                <span className="text-[11px] text-indigo-800 dark:text-indigo-300">
                  Klik baris rekening untuk melihat daftar rincian mutasi di bawah
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                      <th className="py-2 px-3 text-left font-semibold">Rekening Perusahaan</th>
                      <th className="py-2 px-3 text-right font-semibold">Jml Trx</th>
                      <th className="py-2 px-3 text-right font-semibold">Saldo Awal Periode</th>
                      <th className="py-2 px-3 text-right font-semibold">Total Masuk (+)</th>
                      <th className="py-2 px-3 text-right font-semibold">Total Keluar (−)</th>
                      <th className="py-2 px-3 text-right font-semibold">Net Periode</th>
                      <th className="py-2 px-3 text-right font-semibold">Saldo Sistem Skrg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ringkasanAll.accounts.map((acc) => {
                      const active = data?.kode.toUpperCase() === acc.kode.toUpperCase();
                      return (
                        <tr
                          key={acc.kode}
                          onClick={() => handleSwitchRekening(acc.kode)}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-50/80 dark:bg-emerald-950/40 font-semibold'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono font-bold text-[11px] mr-2">
                              {acc.kode}
                            </span>
                            <span className="text-slate-900 dark:text-slate-100">{acc.nama}</span>
                            {acc.cutoffResmiRekening && (
                              <span className="ml-2 text-[10px] text-slate-400 font-mono">
                                (Cut-off {acc.cutoffResmiRekening})
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {acc.jumlahTransaksi} trx
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {acc.isHistoricalPreview && acc.saldoAwal === 0
                              ? '-'
                              : formatRupiah(acc.saldoAwal)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300 font-semibold">
                            {acc.totalMasuk > 0 ? `+${formatRupiah(acc.totalMasuk)}` : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300 font-semibold">
                            {acc.totalKeluar > 0 ? `−${formatRupiah(acc.totalKeluar)}` : '-'}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                              acc.netMutasi > 0
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : acc.netMutasi < 0
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-slate-500'
                            }`}
                          >
                            {acc.netMutasi > 0
                              ? `+${formatRupiah(acc.netMutasi)}`
                              : acc.netMutasi < 0
                              ? `−${formatRupiah(Math.abs(acc.netMutasi))}`
                              : 'Rp 0'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-slate-50">
                            {formatRupiah(acc.saldoTercatatSistem)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 font-bold text-slate-900 dark:text-slate-100">
                      <td className="py-2 px-3">Total Semua Rekening Perusahaan</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {ringkasanAll.totals.totalTransaksi} trx
                      </td>
                      <td className="py-2 px-3 text-right font-mono">-</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                        +{formatRupiahSingkat(ringkasanAll.totals.totalMasuk)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300">
                        −{formatRupiahSingkat(ringkasanAll.totals.totalKeluar)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {ringkasanAll.totals.netMutasi >= 0
                          ? `+${formatRupiahSingkat(ringkasanAll.totals.netMutasi)}`
                          : `−${formatRupiahSingkat(Math.abs(ringkasanAll.totals.netMutasi))}`}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatRupiah(ringkasanAll.totals.totalSaldoSistemSaatIni)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {loading && !data ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg p-8 space-y-3">
              <div className="h-4 w-56 bg-slate-200 dark:bg-slate-700/80 rounded animate-pulse" />
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div key={n} className="h-16 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700/80 animate-pulse" />
                ))}
              </div>
              <div className="h-48 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700/80 animate-pulse" />
            </div>
          ) : error && !data ? (
            <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 rounded-lg p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => void loadAudit()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Coba Muat Ulang
              </button>
            </div>
          ) : data ? (
            <>
              {/* Info banner when browsing historical month / all history */}
              {data.isHistoricalPreview && (
                <div className="px-4 py-2.5 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-lg flex items-center justify-between gap-3 text-xs text-indigo-950 dark:text-indigo-200">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>
                      Sedang meninjau arsip <strong>{data.activePeriodeLabel}</strong> (
                      <strong className="font-mono">{data.jumlahTransaksi}</strong> transaksi tercatat utuh di sistem).
                      {data.cutoffResmiRekening
                        ? ` Saldo sistem saat ini mengikuti cut-off aktif mulai ${data.cutoffResmiRekening}.`
                        : ''}
                    </span>
                  </div>
                  {data.cutoffResmiRekening && (
                    <button
                      type="button"
                      onClick={() => handleSelectPeriode('CUTOFF_AKTIF')}
                      className="px-2.5 py-1 rounded bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-bold shrink-0 cursor-pointer print:hidden"
                    >
                      Kembali ke Cut-off Aktif
                    </button>
                  )}
                </div>
              )}

              {/* Success / Error Inline Feedback */}
              {syncMessage && (
                <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{syncMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSyncMessage('')}
                    className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-300 font-semibold cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              )}

              {error && (
                <div className="px-4 py-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg flex items-center gap-2 text-xs text-rose-800 dark:text-rose-300 font-medium">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* 5-Column Reconciliation Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-700/80 overflow-hidden">
                <div className="p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Saldo Awal</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                    {formatRupiah(data.saldoAwal)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {data.ledgerStartDate ? `Mulai ${data.ledgerStartDate}` : 'Saldo pembukaan'}
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Masuk (+)</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-emerald-700 dark:text-emerald-300">
                    +{formatRupiah(data.totalMasuk)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {data.mutasi.filter((m) => m.masuk > 0).length} transaksi masuk
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Keluar (−)</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-rose-700 dark:text-rose-300">
                    −{formatRupiah(data.totalKeluar)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {data.mutasi.filter((m) => m.keluar > 0).length} transaksi keluar
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50/70 dark:bg-slate-800/60">
                  <div className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
                    {isDivisi ? 'Saldo Hitung Divisi' : 'Saldo Hitung Mutasi'}
                  </div>
                  <div
                    className={`mt-1 font-mono tabular-nums text-base font-extrabold ${
                      data.saldoHitungMutasi < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-950 dark:text-slate-50'
                    }`}
                  >
                    {formatRupiah(data.saldoHitungMutasi)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Saldo Awal + Masuk − Keluar
                  </div>
                </div>

                <div className="p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="text-slate-500 dark:text-slate-400">Saldo Sistem Saat Ini</span>
                    <span
                      className={`font-semibold ${
                        data.statusRekonsiliasi === 'KLOP' ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {data.statusRekonsiliasi === 'KLOP' ? 'Klop' : 'Ada Selisih'}
                    </span>
                  </div>
                  <div
                    className={`mt-1 font-mono tabular-nums text-base font-extrabold ${
                      data.saldoTercatatSistem < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-950 dark:text-slate-50'
                    }`}
                  >
                    {formatRupiah(data.saldoTercatatSistem)}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {data.selisihAudit === 0
                      ? 'Selisih: Rp 0 (Sinkron)'
                      : `Selisih: ${data.selisihAudit > 0 ? '+' : ''}${formatRupiah(data.selisihAudit)}`}
                  </div>
                </div>
              </section>

              {/* Reconciliation Alert Banner (when physical cash/bank system balance drifts from ledger) */}
              {showSelisihBanner && (
                <section className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-950 dark:text-amber-200 space-y-1">
                      <div className="font-bold text-sm">
                        Terdeteksi Selisih Antara Saldo Sistem dan Mutasi Riil sebesar{' '}
                        <span className="font-mono tabular-nums underline">
                          {data.selisihAudit > 0 ? '+' : ''}
                          {formatRupiah(data.selisihAudit)}
                        </span>
                      </div>
                      <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                        Saldo tercatat di Master Rekening adalah{' '}
                        <strong className="font-mono">{formatRupiah(data.saldoTercatatSistem)}</strong>,
                        sedangkan perhitungan ulang seluruh riwayat mutasi (Saldo Awal + Masuk − Keluar)
                        menghasilkan{' '}
                        <strong className="font-mono">{formatRupiah(data.saldoHitungMutasi)}</strong>.
                        Selisih ini biasanya muncul akibat transaksi lama yang pernah dihapus/diedit atau
                        penyesuaian manual sebelumnya.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 print:hidden">
                    {!confirmSync ? (
                      <button
                        type="button"
                        onClick={() => setConfirmSync(true)}
                        className="px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Sinkronkan Saldo ke Hasil Mutasi
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 rounded-lg px-3 py-1.5">
                        <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                          Ubah ke {formatRupiah(data.saldoHitungMutasi)}?
                        </span>
                        <button
                          type="button"
                          onClick={handleSinkronSaldo}
                          disabled={syncing}
                          className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {syncing ? 'Menyimpan...' : 'Ya, Sinkronkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSync(false)}
                          disabled={syncing}
                          className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Minus Balance Diagnostic Banner */}
              {showMinusDiagnostic && (
                <section className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-rose-900 dark:text-rose-200 font-bold text-xs sm:text-sm">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>
                        Analisa Penyebab Saldo Minus ({formatRupiah(data.saldoHitungMutasi)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setArahFilter('KELUAR');
                        setSortMode('NOMINAL_TERBESAR');
                      }}
                      className="text-xs font-semibold text-rose-800 dark:text-rose-300 hover:text-rose-950 dark:hover:text-rose-300 underline cursor-pointer print:hidden"
                    >
                      Urutkan Pengeluaran Terbesar
                    </button>
                  </div>

                  <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                    Saldo mutasi menjadi minus karena total uang keluar (
                    <strong className="font-mono">{formatRupiah(data.totalKeluar)}</strong>) lebih besar
                    dari saldo awal + uang masuk (
                    <strong className="font-mono">{formatRupiah(data.saldoAwal + data.totalMasuk)}</strong>).
                    Periksa apakah <strong>Saldo Awal rekening</strong> atau{' '}
                    <strong>Uang Masuk / Pelunasan Buyer</strong> belum diinput, atau cek pos pengeluaran
                    terbesar berikut:
                  </p>

                  {topOutflowCategories.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-rose-950 dark:text-rose-200">
                      {topOutflowCategories.map((cat, idx) => (
                        <button
                          key={cat.kategori}
                          type="button"
                          onClick={() => {
                            setKategoriFilter(
                              kategoriFilter === cat.kategori ? 'ALL' : cat.kategori
                            );
                            setArahFilter('KELUAR');
                            setSortMode('NOMINAL_TERBESAR');
                          }}
                          className="text-left hover:underline cursor-pointer"
                        >
                          <span className="font-semibold">
                            {idx + 1}. {cat.kategoriLabel}:
                          </span>{' '}
                          <span className="font-mono tabular-nums font-bold">
                            −{formatRupiah(cat.totalKeluar)}
                          </span>{' '}
                          <span className="text-rose-700 dark:text-rose-300">({cat.jumlahTrx} trx)</span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Category Breakdown Table (Interactive Audit Summary) */}
              {data.ringkasanKategori.length > 0 && (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Ringkasan Mutasi Per Kategori Transaksi</span>
                      <span className="text-slate-400 font-normal">
                        · Klik baris kategori untuk langsung memfilter daftar mutasi
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBreakdown((v) => !v)}
                      className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer print:hidden"
                    >
                      {showBreakdown ? 'Sembunyikan' : 'Tampilkan'}
                    </button>
                  </div>

                  {showBreakdown && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 text-[11px]">
                            <th className="py-2 px-4 text-left font-semibold">Kategori Transaksi</th>
                            <th className="py-2 px-3 text-right font-semibold w-24">Jumlah</th>
                            <th className="py-2 px-3 text-right font-semibold w-40">Total Masuk (+)</th>
                            <th className="py-2 px-3 text-right font-semibold w-40">Total Keluar (−)</th>
                            <th className="py-2 px-4 text-right font-semibold w-44">Dampak Bersih</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {data.ringkasanKategori.map((kat) => {
                            const active = kategoriFilter === kat.kategori;
                            return (
                              <tr
                                key={kat.kategori}
                                onClick={() =>
                                  setKategoriFilter(active ? 'ALL' : kat.kategori)
                                }
                                className={`cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 font-semibold'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/80'
                                }`}
                              >
                                <td className="py-2 px-4 text-slate-900 dark:text-slate-100">
                                  <span>{kat.kategoriLabel}</span>
                                  {active && (
                                    <span className="ml-2 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                                      (Filter aktif)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  {kat.jumlahTrx} trx
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                  {kat.totalMasuk > 0 ? `+${formatRupiah(kat.totalMasuk)}` : '-'}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-300">
                                  {kat.totalKeluar > 0 ? `−${formatRupiah(kat.totalKeluar)}` : '-'}
                                </td>
                                <td
                                  className={`py-2 px-4 text-right font-mono tabular-nums font-bold ${
                                    kat.net > 0
                                      ? 'text-emerald-700 dark:text-emerald-300'
                                      : kat.net < 0
                                      ? 'text-rose-700 dark:text-rose-300'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {kat.net > 0 ? '+' : ''}
                                  {formatRupiah(kat.net)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* Filter & Sort Controls */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg p-3.5 space-y-3 print:hidden">
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Search Input */}
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari no. ref, uraian, mitra, divisi, atau nominal..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500"
                    />
                  </div>

                  {/* Arah Segmented Control */}
                  <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-lg text-xs">
                    {(
                      [
                        { key: 'ALL', label: 'Semua' },
                        { key: 'MASUK', label: 'Masuk (+)' },
                        { key: 'KELUAR', label: 'Keluar (−)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setArahFilter(opt.key)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          arahFilter === opt.key
                            ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-50 shadow-xs font-semibold'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Category Dropdown */}
                  <div className="flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <select
                      aria-label="Filter Kategori"
                      value={kategoriFilter}
                      onChange={(e) => setKategoriFilter(e.target.value)}
                      className="text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-slate-500 cursor-pointer"
                    >
                      <option value="ALL">Semua Kategori ({data.ringkasanKategori.length})</option>
                      {data.ringkasanKategori.map((k) => (
                        <option key={k.kategori} value={k.kategori}>
                          {k.kategoriLabel} ({k.jumlahTrx})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Date Range */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <input
                      type="date"
                      aria-label="Dari Tanggal"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="px-2 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-500"
                    />
                    <span className="text-slate-400">s/d</span>
                    <input
                      type="date"
                      aria-label="Sampai Tanggal"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="px-2 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-slate-500"
                    />
                  </div>

                  {/* Sort Mode */}
                  <select
                    aria-label="Urutkan Mutasi"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    className="text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-800 dark:text-slate-100 font-semibold focus:outline-none focus:border-slate-500 cursor-pointer"
                  >
                    <option value="TERBARU">Urutan: Terbaru di Atas</option>
                    <option value="TERLAMA">Urutan: Kronologis (Saldo Berjalan)</option>
                    <option value="NOMINAL_TERBESAR">Urutan: Nominal Terbesar</option>
                  </select>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* Filtered Summary Line */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    Menampilkan <strong className="text-slate-900 dark:text-slate-100 font-mono">{filteredRows.length}</strong>{' '}
                    dari <strong className="text-slate-900 dark:text-slate-100 font-mono">{data.jumlahTransaksi}</strong>{' '}
                    mutasi tercatat
                    {sortMode !== 'TERLAMA' && (
                      <span className="text-slate-400">
                        {' '}
                        · Kolom Saldo Berjalan selalu menunjukkan posisi saldo tepat setelah transaksi tsb
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                      Masuk: +{formatRupiah(filteredTotals.masuk)}
                    </span>
                    <span className="text-rose-700 dark:text-rose-300 font-semibold">
                      Keluar: −{formatRupiah(filteredTotals.keluar)}
                    </span>
                    <span
                      className={`font-bold ${
                        filteredTotals.net < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      Net: {filteredTotals.net >= 0 ? '+' : ''}
                      {formatRupiah(filteredTotals.net)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Main Chronological Ledger Table */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 text-[11px]">
                        <th className="py-2.5 px-3 text-center font-bold w-10">No</th>
                        <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap w-28">
                          Tanggal &amp; Jam
                        </th>
                        <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap w-32">
                          No. Ref
                        </th>
                        <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap w-40">
                          Kategori
                        </th>
                        <th className="py-2.5 px-3 text-left font-bold">
                          Uraian &amp; Pihak Terkait
                        </th>
                        <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap w-36">
                          {isDivisi ? 'Rekening' : 'Divisi'}
                        </th>
                        <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap w-36">
                          Masuk (+)
                        </th>
                        <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap w-36">
                          Keluar (−)
                        </th>
                        <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap w-40">
                          Saldo Berjalan
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {/* Anchor Row: Saldo Awal (shown at top in chronological mode) */}
                      {!hasActiveFilters && sortMode === 'TERLAMA' && (
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400">0</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {data.ledgerStartDate || 'Awal'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">SALDO-AWAL</td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-200">Saldo Awal</td>
                          <td className="py-2.5 px-3 text-slate-800 dark:text-slate-100">
                            Saldo pembukaan {data.nama} ({data.kode})
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">-</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            -
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            -
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-slate-50">
                            {formatRupiah(data.saldoAwal)}
                          </td>
                        </tr>
                      )}

                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 px-4 text-center text-slate-500 dark:text-slate-400">
                            {data.jumlahTransaksi === 0
                              ? `Belum ada riwayat mutasi transaksi yang tercatat pada ${data.nama}.`
                              : 'Tidak ada mutasi yang cocok dengan filter pencarian saat ini.'}
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row, index) => {
                          const isMasuk = row.masuk > 0;
                          const isBig = Math.max(row.masuk, row.keluar) >= 50_000_000;
                          return (
                            <tr
                              key={row.id}
                              className={`transition-colors ${
                                isBig ? 'bg-amber-50/40 dark:bg-amber-950/40 hover:bg-amber-50/80 dark:hover:bg-amber-950/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800/80'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-400">
                                {index + 1}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-slate-900 dark:text-slate-100">{row.tanggal}</div>
                                <div className="text-[11px] text-slate-400">
                                  {row.jam ? row.jam.slice(0, 8) : '-'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                {row.refId}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-100 font-medium">
                                  {isMasuk ? (
                                    <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  ) : (
                                    <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                  )}
                                  <span>{row.kategoriLabel}</span>
                                </div>
                                <div className="text-[11px] text-slate-400 pl-5">{row.metode}</div>
                              </td>
                              <td className="py-2.5 px-3 max-w-[360px]">
                                <div className="text-slate-900 dark:text-slate-100 font-medium leading-snug">
                                  {row.uraian}
                                </div>
                                {row.pihakTerkait && row.pihakTerkait !== '-' && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    Pihak: {row.pihakTerkait}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[160px] truncate">
                                {isDivisi ? row.rekeningTerkait || '-' : row.divisi || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {row.masuk > 0 ? (
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                    +{formatRupiah(row.masuk)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {row.keluar > 0 ? (
                                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                                    −{formatRupiah(row.keluar)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                  row.saldoBerjalan < 0 ? 'text-rose-700 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-950/40' : 'text-slate-950 dark:text-slate-50'
                                }`}
                              >
                                {formatRupiah(row.saldoBerjalan)}
                              </td>
                            </tr>
                          );
                        })
                      )}

                      {/* Anchor Row: Saldo Awal (shown at bottom in newest-first mode) */}
                      {!hasActiveFilters && sortMode === 'TERBARU' && (
                        <tr className="bg-slate-50 dark:bg-slate-800/60 font-semibold border-t border-slate-200 dark:border-slate-700/80">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400">0</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {data.ledgerStartDate || 'Awal'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400">SALDO-AWAL</td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-200">Saldo Awal</td>
                          <td className="py-2.5 px-3 text-slate-800 dark:text-slate-100">
                            Saldo pembukaan {data.nama} ({data.kode})
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">-</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            -
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            -
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-slate-50">
                            {formatRupiah(data.saldoAwal)}
                          </td>
                        </tr>
                      )}
                    </tbody>

                    <tfoot>
                      <tr className="bg-slate-100 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-700 font-bold text-slate-950 dark:text-slate-50">
                        <td colSpan={6} className="py-2.5 px-3 text-right">
                          {hasActiveFilters
                            ? `Total Filter (${filteredRows.length} transaksi)`
                            : `Total Mutasi Keseluruhan (${data.jumlahTransaksi} transaksi)`}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                          +{formatRupiah(hasActiveFilters ? filteredTotals.masuk : data.totalMasuk)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300 whitespace-nowrap">
                          −{formatRupiah(hasActiveFilters ? filteredTotals.keluar : data.totalKeluar)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                            data.saldoHitungMutasi < 0 ? 'text-rose-800 dark:text-rose-300' : 'text-slate-950 dark:text-slate-50'
                          }`}
                        >
                          {formatRupiah(data.saldoHitungMutasi)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
