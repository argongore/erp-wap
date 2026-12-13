import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Play,
  RotateCcw,
  Bookmark,
  Clock,
  Check,
  X,
  ArrowRight,
  ListChecks,
} from 'lucide-react';
import type { Mitra, RekeningKoranCheckState } from '../../server/types.ts';

export type CheckFilterScope = 'ALL' | 'BELUM_DICEK' | 'PERLU_TINDAK_LANJUT' | 'SUDAH_DICEK';

interface Props {
  sortedMitraList: Mitra[];
  alphaIndexMap: Map<string, number>;
  currentMitraId: string;
  checkState: RekeningKoranCheckState | null;
  filterScope: CheckFilterScope;
  onFilterScopeChange: (scope: CheckFilterScope) => void;
  onSelectMitra: (mitraId: string) => void;
  onMarkStatus: (
    idMitra: string,
    status: 'SUDAH_DICEK' | 'PERLU_TINDAK_LANJUT' | 'UNCHECK',
    catatan?: string
  ) => Promise<void>;
  onResetCycle: () => Promise<void>;
  busy?: boolean;
}

const CATATAN_PRESETS = [
  'Cocok & sesuai nota',
  'Tunggu konfirmasi mitra',
  'Cek ulang bukti nota fisik',
  'Pending istirahat / lanjut nanti',
];

export const RekeningKoranCheckToolbar: React.FC<Props> = ({
  sortedMitraList,
  alphaIndexMap,
  currentMitraId,
  checkState,
  filterScope,
  onFilterScopeChange,
  onSelectMitra,
  onMarkStatus,
  onResetCycle,
  busy = false,
}) => {
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const checkedMap = checkState?.checkedMap || {};

  const stats = useMemo(() => {
    let sudah = 0;
    let pending = 0;
    let belum = 0;
    for (const m of sortedMitraList) {
      const entry = checkedMap[m.id];
      if (entry?.status === 'SUDAH_DICEK') sudah += 1;
      else if (entry?.status === 'PERLU_TINDAK_LANJUT') pending += 1;
      else belum += 1;
    }
    const total = sortedMitraList.length;
    const pctSudah = total > 0 ? Math.round((sudah / total) * 100) : 0;
    const pctPending = total > 0 ? Math.round((pending / total) * 100) : 0;
    return { total, sudah, pending, belum, pctSudah, pctPending };
  }, [sortedMitraList, checkedMap]);

  const scopedList = useMemo(() => {
    if (filterScope === 'ALL') return sortedMitraList;
    if (filterScope === 'SUDAH_DICEK') {
      return sortedMitraList.filter((m) => checkedMap[m.id]?.status === 'SUDAH_DICEK');
    }
    if (filterScope === 'PERLU_TINDAK_LANJUT') {
      return sortedMitraList.filter((m) => checkedMap[m.id]?.status === 'PERLU_TINDAK_LANJUT');
    }
    return sortedMitraList.filter((m) => !checkedMap[m.id]);
  }, [sortedMitraList, checkedMap, filterScope]);

  const currentGlobalIndex = alphaIndexMap.get(currentMitraId) || 0;
  const currentMitra = useMemo(
    () => sortedMitraList.find((m) => m.id === currentMitraId) || null,
    [sortedMitraList, currentMitraId]
  );
  const currentEntry = currentMitraId ? checkedMap[currentMitraId] : undefined;

  // Prev / Next strictly following A-Z order within active filter scope (fallback to full A-Z)
  const navList = scopedList.length > 0 ? scopedList : sortedMitraList;
  const navPos = navList.findIndex((m) => m.id === currentMitraId);
  const prevMitra = navPos > 0 ? navList[navPos - 1] : null;
  const nextMitra =
    navPos >= 0 && navPos < navList.length - 1
      ? navList[navPos + 1]
      : navPos === -1 && navList.length > 0
      ? navList[0]
      : null;

  // Next unchecked mitra in strict A-Z order (starting after current position, wrapping to start)
  const nextUncheckedMitra = useMemo(() => {
    if (sortedMitraList.length === 0) return null;
    const curIdx = sortedMitraList.findIndex((m) => m.id === currentMitraId);
    for (let i = curIdx + 1; i < sortedMitraList.length; i++) {
      const m = sortedMitraList[i];
      if (!checkedMap[m.id]) return m;
    }
    for (let i = 0; i <= curIdx; i++) {
      const m = sortedMitraList[i];
      if (m && m.id !== currentMitraId && !checkedMap[m.id]) return m;
    }
    return null;
  }, [sortedMitraList, currentMitraId, checkedMap]);

  // First unchecked mitra overall in A-Z order (useful for resuming after break)
  const firstUncheckedMitra = useMemo(
    () => sortedMitraList.find((m) => !checkedMap[m.id]) || null,
    [sortedMitraList, checkedMap]
  );

  const lastOpenedMitra = useMemo(() => {
    if (!checkState?.lastOpenedMitraId) return null;
    return sortedMitraList.find((m) => m.id === checkState.lastOpenedMitraId) || null;
  }, [sortedMitraList, checkState?.lastOpenedMitraId]);

  const handleMarkAndAdvance = async (
    status: 'SUDAH_DICEK' | 'PERLU_TINDAK_LANJUT',
    catatan?: string
  ) => {
    if (!currentMitraId || actionBusy || busy) return;
    setActionBusy(true);
    try {
      await onMarkStatus(currentMitraId, status, catatan);
      setNoteOpen(false);
      setNoteText('');
      // Auto-advance to the next unchecked mitra in A-Z order (or next mitra in list)
      if (nextUncheckedMitra && nextUncheckedMitra.id !== currentMitraId) {
        onSelectMitra(nextUncheckedMitra.id);
      } else if (nextMitra && nextMitra.id !== currentMitraId) {
        onSelectMitra(nextMitra.id);
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkStay = async (
    status: 'SUDAH_DICEK' | 'PERLU_TINDAK_LANJUT' | 'UNCHECK',
    catatan?: string
  ) => {
    if (!currentMitraId || actionBusy || busy) return;
    setActionBusy(true);
    try {
      await onMarkStatus(currentMitraId, status, catatan);
      setNoteOpen(false);
      setNoteText('');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    if (actionBusy || busy) return;
    setActionBusy(true);
    try {
      await onResetCycle();
      setConfirmResetOpen(false);
      if (sortedMitraList[0]) {
        onSelectMitra(sortedMitraList[0].id);
      }
    } finally {
      setActionBusy(false);
    }
  };

  const isDisabled = busy || actionBusy;

  return (
    <div className="bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/25 border border-indigo-200/80 dark:border-indigo-800/60 rounded-xl p-3.5 sm:p-4 space-y-3 shadow-2xs">
      {/* Row 1: Header Progress + Resume Button + Cycle Reset */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-950 dark:text-indigo-200">
            <ListChecks className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Checklist Cek Rekening Koran (Urut A–Z)</span>
          </div>
          {checkState?.siklusLabel && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-100/80 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
              {checkState.siklusLabel}
            </span>
          )}
          <span className="text-[10px] text-zinc-500 dark:text-slate-400">
            · Penanda ceklis tidak mengubah transaksi apa pun
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {firstUncheckedMitra && firstUncheckedMitra.id !== currentMitraId && (
            <button
              type="button"
              onClick={() => onSelectMitra(firstUncheckedMitra.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-2xs cursor-pointer"
              title="Langsung lompat ke urutan pertama yang belum dicek (cocok setelah istirahat)"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>
                Lanjut Belum Dicek (#{alphaIndexMap.get(firstUncheckedMitra.id)}{' '}
                {firstUncheckedMitra.nama.length > 18
                  ? `${firstUncheckedMitra.nama.slice(0, 18)}…`
                  : firstUncheckedMitra.nama}
                )
              </span>
            </button>
          )}

          {lastOpenedMitra &&
            lastOpenedMitra.id !== currentMitraId &&
            lastOpenedMitra.id !== firstUncheckedMitra?.id && (
              <button
                type="button"
                onClick={() => onSelectMitra(lastOpenedMitra.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-indigo-800 dark:text-indigo-200 bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-700/70 transition-colors cursor-pointer"
                title={`Terakhir dibuka pada ${checkState?.lastOpenedTanggal || ''} ${checkState?.lastOpenedJam || ''} WIB`}
              >
                <Bookmark className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Terakhir: #{alphaIndexMap.get(lastOpenedMitra.id)} {lastOpenedMitra.nama}
                </span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setConfirmResetOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-zinc-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-zinc-100 dark:hover:bg-slate-700 border border-zinc-200 dark:border-slate-700 transition-colors cursor-pointer"
            title="Mulai siklus pengecekan baru dari huruf A (hanya reset tanda ceklis)"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Siklus Baru</span>
          </button>
        </div>
      </div>

      {/* Inline Reset Confirmation */}
      {confirmResetOpen && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 text-xs">
          <div className="text-amber-950 dark:text-amber-200">
            <strong>Mulai siklus pengecekan baru?</strong> Seluruh tanda{' '}
            <em>Sudah Dicek</em> &amp; <em>Pending</em> akan dikosongkan ke 0 agar Anda bisa cek ulang dari huruf <strong>A</strong>.{' '}
            <span className="underline font-semibold">Transaksi &amp; saldo mitra tidak berubah sama sekali.</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 hover:bg-zinc-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isDisabled}
              onClick={handleConfirmReset}
              className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 cursor-pointer"
            >
              Ya, Mulai dari A
            </button>
          </div>
        </div>
      )}

      {/* Row 2: Progress Bar & Filter Scope Chips */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex-1 h-2 bg-zinc-200 dark:bg-slate-800 rounded-full overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{ width: `${stats.pctSudah}%` }}
            />
            <div
              className="bg-amber-400 h-full transition-all duration-300"
              style={{ width: `${stats.pctPending}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
            {stats.sudah}/{stats.total} ({stats.pctSudah}%)
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onFilterScopeChange('ALL')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                filterScope === 'ALL'
                  ? 'bg-zinc-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-300 border border-zinc-200 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-700'
              }`}
            >
              Semua A–Z ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => onFilterScopeChange('BELUM_DICEK')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                filterScope === 'BELUM_DICEK'
                  ? 'bg-indigo-700 text-white'
                  : 'bg-white dark:bg-slate-800 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/70 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
              }`}
            >
              Belum Diperiksa ({stats.belum})
            </button>
            <button
              type="button"
              onClick={() => onFilterScopeChange('PERLU_TINDAK_LANJUT')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                filterScope === 'PERLU_TINDAK_LANJUT'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-50 dark:hover:bg-amber-950/50'
              }`}
            >
              Pending / Catatan ({stats.pending})
            </button>
            <button
              type="button"
              onClick={() => onFilterScopeChange('SUDAH_DICEK')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                filterScope === 'SUDAH_DICEK'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
              }`}
            >
              Sudah Diperiksa ({stats.sudah})
            </button>
          </div>

          {stats.belum === 0 && stats.total > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/60">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Semua {stats.total} Mitra Sudah Diperiksa!</span>
            </span>
          )}
        </div>
      </div>

      {/* Row 3: Active Mitra Sequence + Prev/Next + One-Click Check-Off Actions */}
      {currentMitra && (
        <div className="pt-2.5 border-t border-indigo-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          {/* Current Mitra Status Info */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-extrabold px-2 py-0.5 rounded bg-indigo-900 dark:bg-indigo-600 text-white text-[11px]">
              #{currentGlobalIndex} / {stats.total}
            </span>
            <span className="font-bold text-zinc-900 dark:text-slate-100">{currentMitra.nama}</span>
            {currentEntry?.status === 'SUDAH_DICEK' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700/70">
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  Sudah Diperiksa ({currentEntry.tanggal} {currentEntry.jam} WIB)
                </span>
              </span>
            ) : currentEntry?.status === 'PERLU_TINDAK_LANJUT' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/70">
                <Flag className="w-3 h-3" />
                <span>
                  Pending ({currentEntry.tanggal} {currentEntry.jam} WIB)
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 border border-zinc-200 dark:border-slate-700">
                <Clock className="w-3 h-3" />
                <span>Belum Diperiksa</span>
              </span>
            )}
            {currentEntry?.catatan && (
              <span className="text-[11px] italic text-zinc-600 dark:text-slate-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-zinc-200 dark:border-slate-700">
                Catatan: &ldquo;{currentEntry.catatan}&rdquo;
              </span>
            )}
          </div>

          {/* Navigation + Mark Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Prev / Next A-Z */}
            <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
              <button
                type="button"
                disabled={!prevMitra || isDisabled}
                onClick={() => prevMitra && onSelectMitra(prevMitra.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer border-r border-zinc-200 dark:border-slate-700"
                title={prevMitra ? `Sebelumnya: #${alphaIndexMap.get(prevMitra.id)} ${prevMitra.nama}` : 'Sudah di urutan pertama'}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </button>
              <button
                type="button"
                disabled={!nextMitra || isDisabled}
                onClick={() => nextMitra && onSelectMitra(nextMitra.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title={nextMitra ? `Berikutnya: #${alphaIndexMap.get(nextMitra.id)} ${nextMitra.nama}` : 'Sudah di urutan terakhir'}
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Primary: Tandai Sudah Diperiksa & Lanjut */}
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => handleMarkAndAdvance('SUDAH_DICEK', currentEntry?.catatan)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
              title="Tandai mitra ini Sudah Diperiksa lalu otomatis buka mitra berikutnya yang belum diperiksa"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Sudah Diperiksa &amp; Lanjut</span>
              <ArrowRight className="w-3 h-3" />
            </button>

            {/* Toggle Stay / Uncheck */}
            {currentEntry?.status === 'SUDAH_DICEK' ? (
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => handleMarkStay('UNCHECK')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 border border-zinc-300 dark:border-slate-700 transition-colors cursor-pointer"
                title="Kembalikan status mitra ini ke Belum Diperiksa"
              >
                <X className="w-3 h-3" />
                <span>Batalkan Tanda</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => handleMarkStay('SUDAH_DICEK', currentEntry?.catatan)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700/70 transition-colors cursor-pointer"
                title="Tandai Sudah Diperiksa tanpa pindah halaman"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Tandai Diperiksa</span>
              </button>
            )}

            {/* Pending / Note Toggle */}
            <button
              type="button"
              onClick={() => {
                setNoteText(currentEntry?.catatan || '');
                setNoteOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                noteOpen || currentEntry?.status === 'PERLU_TINDAK_LANJUT'
                  ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-700'
                  : 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/50'
              }`}
              title="Tandai Pending / Tindak Lanjut dengan catatan pengingat singkat"
            >
              <Flag className="w-3 h-3" />
              <span>Pending / Catatan</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline Pending / Catatan Editor */}
      {noteOpen && currentMitra && (
        <div className="p-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-bold text-amber-900 dark:text-amber-200">
              Catatan Cepat untuk {currentMitra.nama}:
            </span>
            {CATATAN_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNoteText(preset)}
                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
              >
                + {preset}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Tulis catatan pengingat (mis. Tunggu nota fisik, cek setelah istirahat)..."
              className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg text-zinc-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => handleMarkAndAdvance('PERLU_TINDAK_LANJUT', noteText)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                Simpan Pending &amp; Lanjut →
              </button>
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => handleMarkStay('SUDAH_DICEK', noteText)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-emerald-800 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-900/50 hover:bg-emerald-200 border border-emerald-300 dark:border-emerald-700 cursor-pointer"
              >
                Sudah Dicek + Catatan
              </button>
              <button
                type="button"
                onClick={() => setNoteOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
