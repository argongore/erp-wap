import React, { useMemo, useState } from 'react';
import {
  X,
  Calendar,
  CheckSquare,
  Square,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  RekeningKoranHistoryItem,
  RekeningKoranMitraSummary,
} from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import {
  buildPeriodeLabel,
  getAvailableMonthsFromRows,
} from '../../utils/rekeningKoranBulan.ts';

export type RekeningKoranExportFormat = 'pdf' | 'jpg' | 'png' | 'xlsx' | 'csv';

interface Props {
  statement: RekeningKoranMitraSummary;
  sourceRows: RekeningKoranHistoryItem[];
  isSaldoBerjalanOnly: boolean;
  scopeTitle: string;
  initialFormat: RekeningKoranExportFormat;
  initialSelectedMonths?: string[];
  isDownloading?: boolean;
  onClose: () => void;
  onConfirmDownload: (params: {
    format: RekeningKoranExportFormat;
    selectedMonths?: string[];
    includeMonthDividers: boolean;
    includeNotaProofs: boolean;
    periodeLabel: string;
  }) => void;
}

export const ModalPilihBulanDownloadRekeningKoran: React.FC<Props> = ({
  statement,
  sourceRows,
  isSaldoBerjalanOnly,
  scopeTitle,
  initialFormat,
  initialSelectedMonths,
  isDownloading = false,
  onClose,
  onConfirmDownload,
}) => {
  const getRowPiutangVal = (row: RekeningKoranHistoryItem) =>
    isSaldoBerjalanOnly
      ? row.piutangBerjalan ?? row.sisaPiutangNota ?? row.debet
      : row.debet;

  const getRowTitipVal = (row: RekeningKoranHistoryItem) =>
    isSaldoBerjalanOnly
      ? row.titipBerjalan ?? (row.kredit === 0 ? row.nominalMutasiHak || 0 : 0)
      : row.kredit > 0
      ? row.kredit
      : row.nominalMutasiHak || (row.debet === 0 ? row.nominalTransaksi || 0 : 0);

  const availableMonths = useMemo(
    () =>
      getAvailableMonthsFromRows(
        sourceRows,
        getRowPiutangVal,
        getRowTitipVal,
        'DESC'
      ),
    [sourceRows, isSaldoBerjalanOnly]
  );

  const allMonthKeys = useMemo(
    () => availableMonths.map((m) => m.key),
    [availableMonths]
  );

  const [format, setFormat] = useState<RekeningKoranExportFormat>(initialFormat);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() => {
    if (initialSelectedMonths && initialSelectedMonths.length > 0) {
      const valid = initialSelectedMonths.filter((k) => allMonthKeys.includes(k));
      if (valid.length > 0) return valid;
    }
    return allMonthKeys;
  });
  const [includeMonthDividers, setIncludeMonthDividers] = useState<boolean>(true);
  const [includeNotaProofs, setIncludeNotaProofs] = useState<boolean>(true);

  const isAllSelected =
    allMonthKeys.length > 0 && selectedKeys.length >= allMonthKeys.length;

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

  const toggleMonth = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectAll = () => setSelectedKeys(allMonthKeys);
  const handleSelectLatestOnly = () => {
    if (availableMonths.length > 0) {
      setSelectedKeys([availableMonths[0].key]);
    }
  };
  const handleClearAll = () => setSelectedKeys([]);

  const selectedSummary = useMemo(() => {
    const picked = availableMonths.filter((m) => selectedSet.has(m.key));
    const totalTrx = picked.reduce((s, m) => s + m.count, 0);
    const totalPiutang = picked.reduce((s, m) => s + m.totalPiutang, 0);
    const totalTitip = picked.reduce((s, m) => s + m.totalTitip, 0);
    const periodeInfo = buildPeriodeLabel(
      availableMonths,
      isAllSelected ? undefined : selectedKeys
    );
    return {
      monthCount: picked.length,
      totalTrx,
      totalPiutang,
      totalTitip,
      periodeLabel: periodeInfo.label,
      isPartial: periodeInfo.isPartial,
    };
  }, [availableMonths, selectedSet, isAllSelected, selectedKeys]);

  const hasNotaProofs = useMemo(
    () =>
      sourceRows.some(
        (r) => Boolean(r.isNotaLalu) && Boolean(r.attachment_url || r.fotoNota)
      ),
    [sourceRows]
  );

  const canDownload =
    !isDownloading &&
    (availableMonths.length === 0 || selectedKeys.length > 0);

  const handleSubmit = () => {
    if (!canDownload) return;
    onConfirmDownload({
      format,
      selectedMonths: isAllSelected ? undefined : selectedKeys,
      includeMonthDividers,
      includeNotaProofs,
      periodeLabel: selectedSummary.periodeLabel,
    });
  };

  const formatButtons: Array<{
    key: RekeningKoranExportFormat;
    label: string;
    icon: React.ReactNode;
    activeClass: string;
  }> = [
    {
      key: 'pdf',
      label: 'PDF',
      icon: <FileDown className="w-3.5 h-3.5" />,
      activeClass: 'bg-rose-700 text-white border-rose-700',
    },
    {
      key: 'jpg',
      label: 'JPG',
      icon: <ImageIcon className="w-3.5 h-3.5" />,
      activeClass: 'bg-sky-600 text-white border-sky-600',
    },
    {
      key: 'png',
      label: 'PNG',
      icon: <ImageIcon className="w-3.5 h-3.5" />,
      activeClass: 'bg-cyan-700 text-white border-cyan-700',
    },
    {
      key: 'xlsx',
      label: 'Excel',
      icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
      activeClass: 'bg-emerald-700 text-white border-emerald-700',
    },
    {
      key: 'csv',
      label: 'CSV',
      icon: <FileText className="w-3.5 h-3.5" />,
      activeClass: 'bg-zinc-800 text-white border-zinc-800',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                Pilih Bulan Download Rekening Koran
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                <strong>{statement.namaMitra}</strong> ({statement.kodeMitra}) · {scopeTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Format File Selector */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
              Format Dokumen Unduhan
            </div>
            <div className="flex flex-wrap gap-1.5">
              {formatButtons.map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onClick={() => setFormat(btn.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    format === btn.key
                      ? btn.activeClass
                      : 'bg-zinc-50 dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-200 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quick Mode Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleSelectAll}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                isAllSelected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/40'
                  : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700 hover:border-zinc-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-zinc-900 dark:text-slate-100">
                  Versi Lengkap (Semua Bulan)
                </span>
                {isAllSelected && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                Unduh seluruh {availableMonths.length} bulan ({sourceRows.length} transaksi) lengkap dengan pembatas per bulan.
              </p>
            </button>

            <button
              type="button"
              onClick={handleSelectLatestOnly}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                !isAllSelected && selectedKeys.length > 0
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-500/40'
                  : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700 hover:border-zinc-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-zinc-900 dark:text-slate-100">
                  Pilih Bulan Tertentu
                </span>
                {!isAllSelected && selectedKeys.length > 0 && (
                  <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                Ceklis 1 atau beberapa bulan di bawah ini sesuai kebutuhan admin.
              </p>
            </button>
          </div>

          {/* Checklist Bulan */}
          <div className="border border-zinc-200 dark:border-slate-700 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-slate-800/80 border-b border-zinc-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-zinc-800 dark:text-slate-100 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Checklist Bulan ({selectedSummary.monthCount}/{availableMonths.length} Bulan Dipilih)
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-600 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold text-zinc-700 dark:text-slate-200 cursor-pointer"
                >
                  Pilih Semua
                </button>
                {availableMonths.length > 1 && (
                  <button
                    type="button"
                    onClick={handleSelectLatestOnly}
                    className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-600 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold text-zinc-700 dark:text-slate-200 cursor-pointer"
                  >
                    Bulan Terbaru
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            {availableMonths.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500 dark:text-slate-400">
                Belum ada data transaksi pada cakupan ini.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-slate-800 max-h-60 overflow-y-auto">
                {availableMonths.map((m) => {
                  const checked = selectedSet.has(m.key);
                  return (
                    <label
                      key={m.key}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors select-none ${
                        checked
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                          : 'bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMonth(m.key)}
                          className="sr-only"
                        />
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-400 dark:text-slate-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                            <span>{m.displayName}</span>
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-slate-700 text-zinc-700 dark:text-slate-200">
                              {m.count} trx
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums shrink-0">
                        <span
                          className={
                            m.totalPiutang > 0
                              ? 'font-bold text-rose-700 dark:text-rose-300'
                              : 'text-zinc-400'
                          }
                          title={`Total Piutang ${m.displayName}: ${formatRupiah(m.totalPiutang)}`}
                        >
                          Piutang: {m.totalPiutang > 0 ? formatRupiahSingkat(m.totalPiutang) : '-'}
                        </span>
                        <span
                          className={
                            m.totalTitip > 0
                              ? 'font-bold text-emerald-700 dark:text-emerald-300'
                              : 'text-zinc-400'
                          }
                          title={`Total Titip/Bayar ${m.displayName}: ${formatRupiah(m.totalTitip)}`}
                        >
                          Titip: {m.totalTitip > 0 ? formatRupiahSingkat(m.totalTitip) : '-'}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Options: Pembatas Bulan & Lampiran Foto */}
          <div className="space-y-2 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700 rounded-xl p-3">
            <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeMonthDividers}
                onChange={(e) => setIncludeMonthDividers(e.target.checked)}
                className="mt-0.5 rounded text-emerald-600 focus:ring-0"
              />
              <div>
                <div className="font-bold text-zinc-900 dark:text-slate-100">
                  Lampirkan Pembatas Bulan di Dalam File Rekening Koran
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                  Menampilkan baris pembatas jelas per bulan (mis. <strong>PERIODE BULAN: NOVEMBER 2026</strong> beserta subtotal Piutang &amp; Titip bulan tersebut) langsung di hasil unduhan.
                </div>
              </div>
            </label>

            {hasNotaProofs && (format === 'pdf' || format === 'jpg' || format === 'png') && (
              <label className="flex items-center gap-2.5 text-xs cursor-pointer select-none pt-2 border-t border-zinc-200 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={includeNotaProofs}
                  onChange={(e) => setIncludeNotaProofs(e.target.checked)}
                  className="rounded text-amber-600 focus:ring-0"
                />
                <span className="font-semibold text-zinc-800 dark:text-slate-200">
                  Sertakan lampiran foto bukti fisik Nota Lalu pada bulan terpilih
                </span>
              </label>
            )}
          </div>

          {availableMonths.length > 0 && selectedKeys.length === 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Pilih minimal 1 bulan pada checklist di atas sebelum mengunduh.</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-zinc-50 dark:bg-slate-800/90 border-t border-zinc-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-zinc-600 dark:text-slate-300">
            <div>
              Periode: <strong className="text-zinc-900 dark:text-white">{selectedSummary.periodeLabel}</strong>
            </div>
            <div className="font-mono text-[10px] text-zinc-500 dark:text-slate-400">
              {selectedSummary.totalTrx} transaksi · Piutang {formatRupiah(selectedSummary.totalPiutang)} · Titip {formatRupiah(selectedSummary.totalTitip)}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-slate-600 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!canDownload}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>
                {isDownloading
                  ? `Membuat ${format.toUpperCase()}...`
                  : `Download ${format.toUpperCase()} Sekarang`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
