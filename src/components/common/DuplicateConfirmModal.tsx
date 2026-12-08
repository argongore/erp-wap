import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import {
  resolveDuplicateConfirmation,
  subscribeDuplicateConfirm,
  type DuplicateConfirmPromptState,
} from '../../api/duplicateGuardSession.ts';
import { formatRupiah } from '../../utils/format.ts';

export const DuplicateConfirmModal: React.FC = () => {
  const [prompt, setPrompt] = useState<DuplicateConfirmPromptState>({
    open: false,
    message: '',
    match: null,
  });
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    return subscribeDuplicateConfirm((next) => {
      setPrompt(next);
      if (next.open) {
        setChecked(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!prompt.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        resolveDuplicateConfirmation(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prompt.open]);

  if (!prompt.open || !prompt.match) return null;

  const { match } = prompt;

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-guard-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-amber-100 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-start justify-between gap-3">
          <div className="flex items-start space-x-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="duplicate-guard-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug"
              >
                Peringatan Potensi Input Ganda
              </h2>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5">
                Sistem menemukan transaksi yang sangat mirip sudah tersimpan di buku.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => resolveDuplicateConfirmation(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-500 dark:text-slate-400">Transaksi Sudah Ada</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{match.id}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Jenis / Tanggal</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {match.jenis} · {match.tanggal} ({match.jam})
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Pihak / Tujuan</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">{match.pihak}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Nominal &amp; Rekening</span>
              <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                {formatRupiah(match.nominal)} ({match.rekening})
              </span>
            </div>
            <div className="pt-1.5 border-t border-slate-200/80 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="text-slate-400 dark:text-slate-500">Ket: </span>
              {match.keterangan}
            </div>
          </div>

          <label className="flex items-start space-x-2.5 p-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Saya sudah memeriksa riwayat di atas dan yakin ini adalah <strong>transaksi baru yang berbeda</strong> (bukan input dobel).
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => resolveDuplicateConfirmation(false)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Batal (Jangan Simpan)
            </button>
            <button
              type="button"
              disabled={!checked}
              onClick={() => resolveDuplicateConfirmation(true)}
              className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Tetap Simpan Transaksi Baru</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
