import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  History,
  Landmark,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  api,
  type TutupBukuRekeningAccountPreview,
  type TutupBukuRekeningPreviewResponse,
} from '../../api/client.ts';
import type { TutupBukuRekeningItem } from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';

interface ModalTutupBukuRekeningProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

type ActiveModalTab = 'FORM' | 'ARCHIVE';

function dmyToYmd(dmy?: string): string {
  if (!dmy) return '';
  const parts = String(dmy).trim().split('/');
  if (parts.length !== 3) return '';
  return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
}

function ymdToDmy(ymd?: string): string {
  if (!ymd) return '';
  const parts = String(ymd).trim().split('-');
  if (parts.length !== 3) return '';
  return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
}

function formatInputRibuan(val: string | number): string {
  const str = String(val ?? '').trim();
  if (!str) return '';
  if (str === '-') return '-';
  const isNegative = str.startsWith('-');
  const digits = str.replace(/[^0-9]/g, '');
  if (!digits) return isNegative ? '-' : '';
  const num = Number(digits);
  if (!Number.isFinite(num)) return '';
  return (isNegative ? '-' : '') + num.toLocaleString('id-ID');
}

function parseInputNominal(val: string): number {
  const str = String(val ?? '').trim();
  if (!str || str === '-') return 0;
  const isNegative = str.startsWith('-');
  const digits = str.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  return Number(digits) * (isNegative ? -1 : 1);
}

export const ModalTutupBukuRekening: React.FC<ModalTutupBukuRekeningProps> = ({
  open,
  onClose,
  onSaved,
}) => {
  const [activeTab, setActiveTab] = useState<ActiveModalTab>('FORM');
  const [cutoffDmy, setCutoffDmy] = useState<string>('');
  const [modePenyesuaian, setModePenyesuaian] = useState<
    'IKUT_HITUNG_MUTASI' | 'PERTAHANKAN_SALDO_SISTEM'
  >('IKUT_HITUNG_MUTASI');
  const [catatanUmum, setCatatanUmum] = useState<string>('');
  const [preview, setPreview] = useState<TutupBukuRekeningPreviewResponse | null>(null);
  const [saldoInputs, setSaldoInputs] = useState<Record<string, string>>({});
  const [selectedKodes, setSelectedKodes] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadPreview = useCallback(
    async (targetDmy?: string, preserveInputs: boolean = false) => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await api.getTutupBukuRekeningPreview(targetDmy);
        setPreview(res);
        if (!targetDmy) {
          setCutoffDmy(res.tanggalMulaiDefault);
        } else {
          setCutoffDmy(res.tanggalMulaiDefault);
        }
        setSaldoInputs((prev) => {
          const next: Record<string, string> = {};
          for (const acc of res.accounts) {
            if (preserveInputs && prev[acc.kode] !== undefined) {
              next[acc.kode] = prev[acc.kode];
            } else {
              next[acc.kode] = formatInputRibuan(acc.saldoAwalLama);
            }
          }
          return next;
        });
      } catch (err: any) {
        setErrorMsg(err?.message || 'Gagal memuat pratinjau tutup buku rekening.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    setActiveTab('FORM');
    setErrorMsg('');
    setSuccessMsg('');
    setSelectedKodes({});
    setModePenyesuaian('IKUT_HITUNG_MUTASI');
    setCatatanUmum('');
    void loadPreview(undefined, false);
  }, [open, loadPreview]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const accounts = preview?.accounts || [];
  const archives = preview?.archives || [];

  const selectedAccounts = useMemo(
    () => accounts.filter((a) => Boolean(selectedKodes[a.kode])),
    [accounts, selectedKodes]
  );

  if (!open) return null;

  const handleChangeCutoffYmd = (ymd: string) => {
    const nextDmy = ymdToDmy(ymd);
    if (!nextDmy) return;
    setCutoffDmy(nextDmy);
    setSuccessMsg('');
    void loadPreview(nextDmy, true);
  };

  const handleToggleAccount = (kode: string) => {
    setSelectedKodes((prev) => ({
      ...prev,
      [kode]: !prev[kode],
    }));
  };

  const handleToggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const acc of accounts) {
      next[acc.kode] = checked;
    }
    setSelectedKodes(next);
  };

  const handleSaldoInputChange = (kode: string, rawVal: string) => {
    setSaldoInputs((prev) => ({
      ...prev,
      [kode]: formatInputRibuan(rawVal),
    }));
    setSelectedKodes((prev) => ({
      ...prev,
      [kode]: true,
    }));
  };

  const handleUseCurrentClosingAsOpening = (acc: TutupBukuRekeningAccountPreview) => {
    setSaldoInputs((prev) => ({
      ...prev,
      [acc.kode]: formatInputRibuan(acc.saldoSaatIniSekarang),
    }));
    setSelectedKodes((prev) => ({
      ...prev,
      [acc.kode]: true,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAccounts.length === 0) {
      setErrorMsg('Centang minimal 1 rekening yang akan ditetapkan saldo awal periode barunya.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const entries = selectedAccounts.map((acc) => ({
        kodeRekening: acc.kode,
        saldoAwalBaru: parseInputNominal(saldoInputs[acc.kode] ?? '0'),
        tanggalMulaiBaru: cutoffDmy,
        modePenyesuaian: acc.isKasir ? 'IKUT_HITUNG_MUTASI' : modePenyesuaian,
        catatan: catatanUmum.trim() || undefined,
      }));
      const res = await api.simpanTutupBukuRekening({
        tanggalMulaiBaru: cutoffDmy,
        modePenyesuaian,
        catatanUmum: catatanUmum.trim() || undefined,
        dibuatOleh: 'Admin Keuangan',
        entries,
      });
      const msg =
        res.message ||
        `Tutup Buku Rekening cut-off ${cutoffDmy} berhasil disimpan untuk ${res.updatedCount} rekening.`;
      setSuccessMsg(msg);
      setSelectedKodes({});
      await loadPreview(cutoffDmy, false);
      onSaved?.(msg);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menerapkan tutup buku rekening.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-indigo-900 via-slate-900 to-emerald-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <BookOpenCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black tracking-tight truncate">
                Tutup Buku Rekening Bulanan (Cut-off Saldo Awal Bank &amp; Kas)
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Tetapkan saldo awal resmi per tanggal cut-off bulanan tanpa mengubah histori transaksi yang sudah masuk
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-5 py-2.5 bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('FORM')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'FORM'
                  ? 'bg-indigo-700 text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 hover:bg-zinc-100'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Terapkan Tutup Buku Periode</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ARCHIVE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'ARCHIVE'
                  ? 'bg-amber-700 text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 hover:bg-zinc-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Arsip Tutup Buku ({archives.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadPreview(cutoffDmy || undefined, activeTab === 'FORM')}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 text-xs font-semibold text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Hitung Ulang</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'FORM' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Info Banner */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 text-[11px] text-indigo-950 dark:text-indigo-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    Cara Kerja Cut-off Saldo Awal Bulanan (Aman untuk Semua Transaksi Berjalan)
                  </div>
                  <p className="text-indigo-900/90 dark:text-indigo-200/90 leading-relaxed">
                    Saat Anda menetapkan <strong>Tanggal Cut-off</strong> (misal{' '}
                    <strong>01/12/2026</strong>) dan memasukkan <strong>Saldo Awal Baru</strong>{' '}
                    sesuai saldo riil awal bulan pada m-banking, seluruh transaksi di bawah tanggal
                    tersebut tidak lagi mengacaukan audit mutasi periode baru, dan seluruh transaksi
                    sejak tanggal cut-off tetap utuh tanpa terhapus sedikit pun.
                  </p>
                </div>
              </div>

              {/* Control Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-xl bg-zinc-50 dark:bg-slate-800/50 border border-zinc-200 dark:border-slate-700/80">
                <div>
                  <label className="block font-bold text-zinc-800 dark:text-slate-100 mb-1">
                    Tanggal Cut-off Mulai Periode
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={dmyToYmd(cutoffDmy)}
                      onChange={(e) => handleChangeCutoffYmd(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold text-zinc-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-1">
                    Mutasi dihitung mulai tanggal <strong>{cutoffDmy || '-'}</strong> s/d hari ini.
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-zinc-800 dark:text-slate-100 mb-1">
                    Mode Saldo Berjalan (Saat Ini)
                  </label>
                  <select
                    value={modePenyesuaian}
                    onChange={(e) => setModePenyesuaian(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-zinc-800 dark:text-slate-100"
                  >
                    <option value="IKUT_HITUNG_MUTASI">
                      Hitung Ulang Otomatis (Saldo Awal Baru + Mutasi Periode)
                    </option>
                    <option value="PERTAHANKAN_SALDO_SISTEM">
                      Simpan Saldo Awal Saja (Biarkan Selisih Terlihat untuk Audit)
                    </option>
                  </select>
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-1">
                    {modePenyesuaian === 'IKUT_HITUNG_MUTASI'
                      ? 'Saldo saat ini otomatis disesuaikan agar 100% KLOP dengan mutasi sejak cut-off.'
                      : 'Saldo saat ini di bank tidak diubah (kecuali KAS01) agar selisih bisa ditelusuri.'}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-zinc-800 dark:text-slate-100 mb-1">
                    Catatan Tutup Buku (Arsip Audit)
                  </label>
                  <input
                    type="text"
                    value={catatanUmum}
                    onChange={(e) => setCatatanUmum(e.target.value)}
                    placeholder="Misal: Tutup Buku Awal Desember 2026"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100"
                  />
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-1">
                    Otomatis tercatat ke Arsip Tutup Buku &amp; Log Riwayat Perubahan Saldo.
                  </div>
                </div>
              </div>

              {/* Accounts Table */}
              <div className="rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900">
                <div className="px-3.5 py-2.5 bg-zinc-100/80 dark:bg-slate-800/80 border-b border-zinc-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-zinc-800 dark:text-slate-100">
                    <Landmark className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>Pilih Rekening &amp; Masukkan Saldo Awal per {cutoffDmy}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleAll(true)}
                      className="px-2 py-1 rounded border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-zinc-50 text-[11px] font-semibold cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAll(false)}
                      className="px-2 py-1 rounded border border-zinc-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-zinc-50 text-[11px] font-semibold cursor-pointer"
                    >
                      Kosongkan Pilihan
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700 text-[10px] uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 px-3 text-center w-10">Pilih</th>
                        <th className="py-2.5 px-3">Rekening</th>
                        <th className="py-2.5 px-3 text-right">Saldo Lama &amp; Sistem Skrg</th>
                        <th className="py-2.5 px-3 text-right">Mutasi Sejak {cutoffDmy}</th>
                        <th className="py-2.5 px-3 min-w-[200px]">Saldo Awal Baru (Rp)</th>
                        <th className="py-2.5 px-3 text-right">Pratinjau Saldo Sesudah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                      {accounts.map((acc) => {
                        const checked = Boolean(selectedKodes[acc.kode]);
                        const inputVal = saldoInputs[acc.kode] ?? formatInputRibuan(acc.saldoAwalLama);
                        const saldoAwalBaru = parseInputNominal(inputVal);
                        const saldoHitungBaru = Math.round(saldoAwalBaru + acc.netPeriode);
                        const effectiveMode = acc.isKasir ? 'IKUT_HITUNG_MUTASI' : modePenyesuaian;
                        const saldoSesudah =
                          effectiveMode === 'PERTAHANKAN_SALDO_SISTEM'
                            ? acc.saldoSaatIniSekarang
                            : saldoHitungBaru;
                        const selisihVsSekarang = saldoSesudah - acc.saldoSaatIniSekarang;
                        const selisihAuditSesudah = saldoSesudah - saldoHitungBaru;

                        return (
                          <tr
                            key={acc.kode}
                            className={`transition-colors ${
                              checked
                                ? 'bg-indigo-50/50 dark:bg-indigo-950/30'
                                : 'hover:bg-zinc-50/70 dark:hover:bg-slate-800/30'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleAccount(acc.kode)}
                                className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 border border-zinc-300 dark:border-slate-700 font-mono font-bold text-[11px]">
                                  {acc.kode}
                                </span>
                                <span className="font-bold text-zinc-900 dark:text-slate-100">
                                  {acc.nama}
                                </span>
                              </div>
                              <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5">
                                Cut-off aktif:{' '}
                                <span className="font-mono font-semibold text-zinc-700 dark:text-slate-300">
                                  {acc.ledgerStartDateLama || 'Semua histori'}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                                Awal Lama: <span className="font-mono">{formatRupiah(acc.saldoAwalLama)}</span>
                              </div>
                              <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                                Skrg: {formatRupiah(acc.saldoSaatIniSekarang)}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUseCurrentClosingAsOpening(acc)}
                                className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer mt-0.5"
                              >
                                Pakai saldo skrg sbg awal
                              </button>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono">
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                                +{formatRupiahSingkat(acc.masukPeriode)} /{' '}
                                <span className="text-rose-700 dark:text-rose-300">
                                  −{formatRupiahSingkat(acc.keluarPeriode)}
                                </span>
                              </div>
                              <div
                                className={`font-bold ${
                                  acc.netPeriode > 0
                                    ? 'text-emerald-800 dark:text-emerald-300'
                                    : acc.netPeriode < 0
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : 'text-zinc-500'
                                }`}
                              >
                                {acc.netPeriode >= 0
                                  ? `+${formatRupiah(acc.netPeriode)}`
                                  : `−${formatRupiah(Math.abs(acc.netPeriode))}`}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {acc.jumlahTransaksiPeriode} transaksi
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="relative">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-zinc-500">
                                  Rp
                                </span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={inputVal}
                                  onChange={(e) => handleSaldoInputChange(acc.kode, e.target.value)}
                                  className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border font-mono font-bold text-right text-xs focus:outline-none focus:ring-2 ${
                                    checked
                                      ? 'border-indigo-500 bg-white dark:bg-slate-900 focus:ring-indigo-500 text-indigo-950 dark:text-indigo-100'
                                      : 'border-zinc-300 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800/70 focus:ring-indigo-400 text-zinc-700 dark:text-slate-200'
                                  }`}
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="font-mono font-black text-zinc-900 dark:text-slate-100">
                                {formatRupiah(saldoSesudah)}
                              </div>
                              <div className="text-[10px] font-mono">
                                {selisihVsSekarang === 0 ? (
                                  <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                                    Saldo skrg tetap sama
                                  </span>
                                ) : (
                                  <span
                                    className={
                                      selisihVsSekarang > 0
                                        ? 'text-emerald-700 dark:text-emerald-300 font-bold'
                                        : 'text-amber-700 dark:text-amber-300 font-bold'
                                    }
                                  >
                                    {selisihVsSekarang > 0
                                      ? `+${formatRupiah(selisihVsSekarang)}`
                                      : `−${formatRupiah(Math.abs(selisihVsSekarang))}`}{' '}
                                    vs skrg
                                  </span>
                                )}
                              </div>
                              {selisihAuditSesudah !== 0 && (
                                <div className="text-[10px] font-mono text-rose-700 dark:text-rose-300 font-bold">
                                  Selisih Audit:{' '}
                                  {selisihAuditSesudah > 0
                                    ? `+${formatRupiah(selisihAuditSesudah)}`
                                    : `−${formatRupiah(Math.abs(selisihAuditSesudah))}`}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                  <strong>{selectedAccounts.length}</strong> rekening dipilih untuk ditetapkan cut-off{' '}
                  <strong>{cutoffDmy}</strong>.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="submit"
                    disabled={saving || selectedAccounts.length === 0}
                    className="px-5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {saving ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BookOpenCheck className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {saving
                        ? 'Menyimpan...'
                        : `Simpan Tutup Buku (${selectedAccounts.length} Rekening)`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-slate-800/70 border-b border-zinc-200 dark:border-slate-700 text-[10px] uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3">Waktu Dibuat</th>
                      <th className="py-2.5 px-3">Periode &amp; Cut-off</th>
                      <th className="py-2.5 px-3">Rekening</th>
                      <th className="py-2.5 px-3 text-right">Saldo Awal (Lama → Baru)</th>
                      <th className="py-2.5 px-3 text-right">Saldo Sistem (Sblm → Ssdh)</th>
                      <th className="py-2.5 px-3 text-right">Selisih Audit (Sblm → Ssdh)</th>
                      <th className="py-2.5 px-3">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                    {archives.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-zinc-500 dark:text-slate-400"
                        >
                          Belum ada arsip Tutup Buku Rekening Bulanan yang tersimpan.
                        </td>
                      </tr>
                    ) : (
                      archives.map((item: TutupBukuRekeningItem) => (
                        <tr
                          key={item.id}
                          className="hover:bg-zinc-50/70 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                              {item.tanggalDibuat}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400">
                              {item.jamDibuat} · {item.dibuatOleh}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-bold text-indigo-900 dark:text-indigo-200">
                              {item.periodeLabel}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                              Cut-off lama: {item.tanggalMulaiLama || 'Semua histori'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 border border-zinc-200 dark:border-slate-700 font-mono font-bold text-[11px]">
                              {item.kodeRekening}
                            </span>
                            <div className="text-[10px] text-zinc-600 dark:text-slate-300 mt-0.5">
                              {item.namaRekening}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            <div className="text-[10px] text-zinc-500">
                              {formatRupiah(item.saldoAwalLama)} →
                            </div>
                            <div className="font-bold text-zinc-900 dark:text-slate-100">
                              {formatRupiah(item.saldoAwalBaru)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            <div className="text-[10px] text-zinc-500">
                              {formatRupiah(item.saldoSistemSebelum)} →
                            </div>
                            <div className="font-bold text-emerald-800 dark:text-emerald-300">
                              {formatRupiah(item.saldoSistemSesudah)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            <div className="text-[10px] text-zinc-500">
                              {item.selisihSebelum === 0
                                ? 'Rp 0'
                                : formatRupiah(item.selisihSebelum)}{' '}
                              →
                            </div>
                            <div
                              className={`font-bold ${
                                item.selisihSesudah === 0
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {item.selisihSesudah === 0
                                ? 'Rp 0 (KLOP)'
                                : formatRupiah(item.selisihSesudah)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            <div className="text-zinc-800 dark:text-slate-200">
                              {item.catatan || '-'}
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              {item.modePenyesuaian === 'IKUT_HITUNG_MUTASI'
                                ? 'Hitung Ulang Mutasi'
                                : 'Pertahankan Saldo Sistem'}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
