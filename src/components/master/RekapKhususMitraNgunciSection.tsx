import React, { useMemo, useState } from 'react';
import {
  Lock,
  Unlock,
  Search,
  FileText,
  Plus,
  Camera,
  CheckCircle2,
  AlertCircle,
  ArrowRightLeft,
  Printer,
} from 'lucide-react';
import {
  getRoleMitraLabel,
  NotaNgunciDetailItem,
  RekapMasterMitraSummary,
  RekapMitraItem,
} from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import { KaryawanAvatar } from '../karyawan/ModalProfilKaryawan.tsx';
import { FotoNotaPreviewModal } from '../common/FotoNotaPreviewModal.tsx';
import type { InitialCetakMitraPreset } from './CetakListMitraModal.tsx';
import { compareMitraByNameAsc } from '../../utils/mitraSort.ts';

interface RekapMitraViewProps {
  rekapData: RekapMasterMitraSummary | null;
  items: RekapMitraItem[];
  onOpenStatement: (idMitra: string) => void;
  onRequestToggleNgunci: (params: {
    idMitra: string;
    namaMitra: string;
    idNota?: string;
    noNota?: string;
    nominal: number;
    targetNgunci: boolean;
    currentCatatan?: string;
  }) => void;
  onOpenInputNotaLalu: (opts?: { mitraId?: string; defaultNgunci?: boolean }) => void;
  onOpenKliringSilang?: (mitra: RekapMitraItem) => void;
  onPreviewFotoMitra?: (payload: { nama: string; roleLabel?: string; fotoUrl: string }) => void;
  onOpenCetakList?: (preset?: InitialCetakMitraPreset) => void;
  onPrintThermalMitra?: (idMitra: string, namaMitra: string) => void;
  onPrintThermalList?: (
    targetItems?: RekapMitraItem[],
    customLabel?: string,
    modeOverride?: 'PIUTANG' | 'HUTANG' | 'SEMUA' | 'NGUNCI'
  ) => void;
  printingThermalMitraId?: string | null;
}

export const RekapMitraPosisiUangSection: React.FC<RekapMitraViewProps> = ({
  rekapData,
  items,
  onOpenStatement,
  onRequestToggleNgunci,
  onOpenInputNotaLalu,
  onOpenKliringSilang,
  onPreviewFotoMitra,
  onOpenCetakList,
  onPrintThermalMitra,
  onPrintThermalList,
  printingThermalMitraId,
}) => {
  const [search, setSearch] = useState('');
  const [roleGroupFilter, setRoleGroupFilter] = useState<'ALL' | 'BUYER' | 'NON_BUYER'>('ALL');
  const [statusFilter, setStatusFilter] = useState<
    'SEMUA' | 'NOTA_AKTIF' | 'PIUTANG' | 'HUTANG' | 'SIAP_KLIRING' | 'NGUNCI'
  >('SEMUA');

  const isBuyerItem = (m: RekapMitraItem): boolean =>
    Boolean(m.isMitraBuyer || m.role === 'MITRA_BUYER' || (m.totalPiutangHasilBumi || 0) > 0);

  const totalSeluruhPiutangKotor =
    rekapData?.totalSeluruhPiutangMitra ?? rekapData?.totalBonMitra ?? 0;
  const totalNotaNgunci = rekapData?.totalNominalNotaNgunci ?? 0;
  const totalPiutangAktif =
    rekapData?.totalPiutangAktifGlobal ??
    rekapData?.totalPiutangAktifMitra ??
    Math.max(0, totalSeluruhPiutangKotor - totalNotaNgunci);
  const totalHutangPt =
    rekapData?.totalNotaSupplierRekeningMitra ??
    rekapData?.totalHutangPerusahaanKeMitra ??
    0;
  // Rumus Resmi: Jumlah Piutang Aktif dikurangi Jumlah Hutang PT (TIDAK melibatkan Status Nota Ngunci)
  const totalRekeningMitraNotaSupplier =
    rekapData?.totalRekeningMitraNotaSupplier ?? totalPiutangAktif - totalHutangPt;

  const counts = useMemo(() => {
    let notaAktif = 0;
    let piutang = 0;
    let hutang = 0;
    let siapKliring = 0;
    let ngunci = 0;
    for (const m of items) {
      const pTotal = m.totalBonMitra || 0;
      const nKunci = m.nominalNotaNgunci || 0;
      const pAktif = m.nominalPiutangAktif ?? Math.max(0, pTotal - nKunci);
      const hPt = m.totalHutangTitipPanen || 0;
      const pBanding = pAktif;
      const isKunci = Boolean(m.isNotaNgunci || nKunci > 0);
      if (pBanding > hPt) piutang += 1;
      if (hPt > pBanding) hutang += 1;
      if (pTotal > 0 && hPt > 0) siapKliring += 1;
      if (pAktif > 0 || hPt > 0) notaAktif += 1;
      if (isKunci) ngunci += 1;
    }
    return { notaAktif, piutang, hutang, siapKliring, ngunci };
  }, [items]);

  const groupCounts = useMemo(() => {
    let buyer = 0;
    let nonBuyer = 0;
    for (const m of items) {
      if (isBuyerItem(m)) buyer += 1;
      else nonBuyer += 1;
    }
    return { buyer, nonBuyer };
  }, [items]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((m) => {
      if (roleGroupFilter === 'BUYER' && !isBuyerItem(m)) return false;
      if (roleGroupFilter === 'NON_BUYER' && isBuyerItem(m)) return false;

      const piutangTotal = m.totalBonMitra || 0;
      const nominalNgunci = m.nominalNotaNgunci || 0;
      const piutangAktif = m.nominalPiutangAktif ?? Math.max(0, piutangTotal - nominalNgunci);
      const hutangPt = m.totalHutangTitipPanen || 0;
      const piutangBanding = piutangAktif;
      const isNgunci = Boolean(m.isNotaNgunci || nominalNgunci > 0);
      const isNotaAktif = piutangAktif > 0 || hutangPt > 0;

      if (statusFilter === 'NOTA_AKTIF' && !isNotaAktif) return false;
      if (statusFilter === 'PIUTANG' && !(piutangBanding > hutangPt)) return false;
      if (statusFilter === 'HUTANG' && !(hutangPt > piutangBanding)) return false;
      if (statusFilter === 'SIAP_KLIRING' && !(piutangTotal > 0 && hutangPt > 0)) return false;
      if (statusFilter === 'NGUNCI' && !isNgunci) return false;

      if (!q) return true;
      return (
        m.nama.toLowerCase().includes(q) ||
        m.kode.toLowerCase().includes(q) ||
        (m.alamat || '').toLowerCase().includes(q) ||
        (m.telepon || '').toLowerCase().includes(q)
      );
    }).sort(compareMitraByNameAsc);
  }, [items, search, statusFilter, roleGroupFilter]);

  const filteredSumPiutangAktif = useMemo(
    () =>
      filteredRows.reduce((s, r) => {
        const pTotal = r.totalBonMitra || 0;
        const nKunci = r.nominalNotaNgunci || 0;
        const pAktif = r.nominalPiutangAktif ?? Math.max(0, pTotal - nKunci);
        return s + pAktif;
      }, 0),
    [filteredRows]
  );
  const filteredSumHutangPt = useMemo(
    () => filteredRows.reduce((s, r) => s + (r.totalHutangTitipPanen || 0), 0),
    [filteredRows]
  );
  const filteredSumSelisihRekening = filteredSumPiutangAktif - filteredSumHutangPt;

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-zinc-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              2. Rekap Mitra &amp; Total Rekening Mitra / Nota Supplier
            </h2>
            <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              <strong>Nota Aktif</strong> adalah nota yang masih berjalan baik <strong>1. Piutang (Mitra Berhutang)</strong> maupun <strong>2. Hutang (PT Berhutang: Uang Titip &amp; HB Titip)</strong>. Rumus Total Rekening Mitra / Nota Supplier hanya mengurangkan Jumlah Piutang dengan Jumlah Hutang <strong>tanpa melibatkan 3. Ngunci</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onPrintThermalList && (
              <button
                type="button"
                onClick={() => {
                  const mode =
                    statusFilter === 'PIUTANG'
                      ? 'PIUTANG'
                      : statusFilter === 'HUTANG'
                      ? 'HUTANG'
                      : statusFilter === 'NGUNCI'
                      ? 'NGUNCI'
                      : 'SEMUA';
                  const label =
                    statusFilter === 'PIUTANG'
                      ? 'Daftar Piutang Aktif Mitra'
                      : statusFilter === 'HUTANG'
                      ? 'Daftar Hutang PT ke Mitra'
                      : statusFilter === 'NGUNCI'
                      ? 'Daftar Nota Ngunci Mitra'
                      : statusFilter === 'SIAP_KLIRING'
                      ? 'Mitra Siap Kliring Silang'
                      : statusFilter === 'NOTA_AKTIF'
                      ? 'Daftar Nota Aktif (Piutang & Hutang)'
                      : 'Semua Rekap Piutang & Hutang';
                  onPrintThermalList(filteredRows, label, mode);
                }}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 rounded-lg transition-colors cursor-pointer disabled:opacity-45"
                title="Cetak daftar Piutang / Hutang Mitra sesuai filter ke printer thermal 80mm / 58mm"
              >
                <Printer className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                <span>Cetak Thermal</span>
              </button>
            )}
            {onOpenCetakList && (
              <button
                type="button"
                onClick={() => {
                  const preset: InitialCetakMitraPreset =
                    statusFilter === 'PIUTANG'
                      ? 'PIUTANG_ONLY'
                      : statusFilter === 'HUTANG'
                      ? 'HUTANG_ONLY'
                      : statusFilter === 'NGUNCI'
                      ? 'NGUNCI_ONLY'
                      : statusFilter === 'SIAP_KLIRING'
                      ? 'KLIRING_ONLY'
                      : statusFilter === 'NOTA_AKTIF'
                      ? 'ALL_ACTIVE'
                      : 'ALL_ACTIVE';
                  onOpenCetakList(preset);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-zinc-900 dark:text-slate-100 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-200 dark:hover:bg-slate-700 border border-zinc-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
                title="Cetak atau Download PDF List Mitra sesuai filter Hutang / Piutang / Ngunci"
              >
                <Printer className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                <span>Cetak / PDF List Mitra</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenInputNotaLalu({ defaultNgunci: false })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Input Nota Lalu Mitra</span>
            </button>
          </div>
        </div>

        {/* Pemisahan Kelompok Mitra Buyer (Hasil Bumi) vs Mitra Tani/Non-Buyer */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs pb-2 border-b border-zinc-100 dark:border-slate-800">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-slate-400 mr-1">
            Kelompok Piutang:
          </span>
          <button
            type="button"
            onClick={() => setRoleGroupFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
              roleGroupFilter === 'ALL'
                ? 'bg-zinc-900 text-white'
                : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
            }`}
          >
            Semua Kelompok ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setRoleGroupFilter('BUYER')}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
              roleGroupFilter === 'BUYER'
                ? 'bg-cyan-700 text-white'
                : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100 dark:hover:bg-cyan-900/60'
            }`}
          >
            Khusus Mitra Buyer Hasil Bumi ({groupCounts.buyer})
          </button>
          <button
            type="button"
            onClick={() => setRoleGroupFilter('NON_BUYER')}
            className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
              roleGroupFilter === 'NON_BUYER'
                ? 'bg-amber-700 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 hover:bg-amber-100 dark:hover:bg-amber-900/60'
            }`}
          >
            Mitra Tani / Pelanggan / Karyawan ({groupCounts.nonBuyer})
          </button>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'SEMUA', label: `Semua (${items.length})` },
              {
                id: 'NOTA_AKTIF',
                label: `Nota Aktif: Piutang & Hutang (${counts.notaAktif})`,
              },
              {
                id: 'PIUTANG',
                label: `Status Piutang (${counts.piutang})`,
              },
              {
                id: 'HUTANG',
                label: `Status Hutang (${counts.hutang})`,
              },
              {
                id: 'SIAP_KLIRING',
                label: `Siap Kliring Silang (${counts.siapKliring})`,
              },
              {
                id: 'NGUNCI',
                label: `3. Ngunci (${counts.ngunci})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? tab.id === 'NGUNCI'
                      ? 'bg-rose-700 text-white'
                      : tab.id === 'PIUTANG'
                      ? 'bg-amber-800 text-white'
                      : tab.id === 'HUTANG'
                      ? 'bg-purple-800 text-white'
                      : tab.id === 'SIAP_KLIRING'
                      ? 'bg-indigo-700 text-white'
                      : tab.id === 'NOTA_AKTIF'
                      ? 'bg-emerald-800 text-white'
                      : 'bg-zinc-900 text-white'
                    : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full xl:w-72">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cari nama, alamat, nomor HP, kode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-zinc-900 text-zinc-800 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Main Rekap Mitra Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-3 w-10 text-center">NO</th>
                <th className="py-3 px-3">STATUS NOTA</th>
                <th className="py-3 px-4">NAMA MITRA</th>
                <th className="py-3 px-4">ALAMAT</th>
                <th className="py-3 px-3">NOMOR HP</th>
                <th className="py-3 px-4 text-right">
                  1. PIUTANG (MITRA BERHUTANG)
                  <div className="text-[9px] font-normal text-amber-700 dark:text-amber-300 normal-case">
                    (Piutang Aktif Berjalan)
                  </div>
                </th>
                <th className="py-3 px-4 text-right">
                  2. HUTANG (PT BERHUTANG)
                  <div className="text-[9px] font-normal text-purple-700 dark:text-purple-300 normal-case">
                    (Uang Titip + HB Titip + Supplier)
                  </div>
                </th>
                <th className="py-3 px-4 text-right">
                  REKENING MITRA / NOTA SUPPLIER
                  <div className="text-[9px] font-normal text-emerald-700 dark:text-emerald-300 normal-case">
                    (Piutang − Hutang, Tanpa Ngunci)
                  </div>
                </th>
                <th className="py-3 px-3 text-center">AKSI NOTA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-zinc-500 dark:text-slate-400">
                    Tidak ada data mitra yang sesuai dengan filter atau pencarian.
                  </td>
                </tr>
              ) : (
                filteredRows.map((m, idx) => {
                  const piutangTotal = m.totalBonMitra || 0;
                  const nominalNgunci = m.nominalNotaNgunci || 0;
                  const nominalAktif = m.nominalPiutangAktif ?? Math.max(0, piutangTotal - nominalNgunci);
                  const hutangSupplier = m.totalHutangTitipPanen || 0;
                  const isNgunci = Boolean(m.isNotaNgunci || nominalNgunci > 0);
                  const isNotaAktif = nominalAktif > 0 || hutangSupplier > 0;
                  const rekeningIndividu = nominalAktif - hutangSupplier;
                  const roleLabel = getRoleMitraLabel(m.role, {
                    isAnakPerusahaan: m.isAnakPerusahaan,
                    isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                  });

                  return (
                    <tr
                      key={m.id}
                      onClick={() => onOpenStatement(m.id)}
                      title={`Klik baris untuk membuka Pop-Up Rekening Koran ${m.nama}`}
                      className={`cursor-pointer hover:bg-indigo-50/45 dark:hover:bg-slate-800/80 transition-colors ${
                        isNgunci && !isNotaAktif ? 'bg-rose-50/30 dark:bg-rose-950/40' : ''
                      }`}
                    >
                      <td className="py-3 px-3 text-center font-mono text-zinc-400 tabular-nums">
                        {idx + 1}
                      </td>

                      {/* Status Rekening Mitra (Disesuaikan: Piutang > Hutang -> PIUTANG, Hutang > Piutang -> HUTANG) */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {(() => {
                          const pBanding = nominalAktif;
                          const adaDuaSisi = nominalAktif > 0 && hutangSupplier > 0;
                          return (
                            <div className="space-y-0.5">
                              {pBanding > hutangSupplier ? (
                                <div className="text-xs font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                                  PIUTANG
                                  <span className="block text-[10px] font-normal text-zinc-500 dark:text-slate-400 normal-case">
                                    {adaDuaSisi ? 'Piutang > Hutang' : '1. Mitra Berhutang'}
                                  </span>
                                </div>
                              ) : hutangSupplier > pBanding ? (
                                <div className="text-xs font-extrabold uppercase tracking-wide text-purple-800 dark:text-purple-300">
                                  HUTANG
                                  <span className="block text-[10px] font-normal text-zinc-500 dark:text-slate-400 normal-case">
                                    {adaDuaSisi ? 'Hutang > Piutang' : '2. PT Berhutang (Titip)'}
                                  </span>
                                </div>
                              ) : pBanding > 0 && hutangSupplier > 0 ? (
                                <div className="text-xs font-extrabold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                                  SEIMBANG
                                  <span className="block text-[10px] font-normal text-zinc-500 dark:text-slate-400 normal-case">
                                    Piutang = Hutang
                                  </span>
                                </div>
                              ) : isNgunci ? (
                                <div className="text-xs font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-300 flex items-center gap-1">
                                  <Lock className="w-3 h-3 text-rose-700 dark:text-rose-300 shrink-0" />
                                  <span>NGUNCI</span>
                                </div>
                              ) : (
                                <span className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                                  LUNAS
                                </span>
                              )}
                              {adaDuaSisi && (
                                <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  Ada Piutang &amp; Hutang
                                </div>
                              )}
                              {isNgunci && isNotaAktif && (
                                <div className="text-[10px] text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                                  + Ngunci: {formatRupiah(nominalNgunci)}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Nama Mitra */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div
                            onClick={m.fotoUrl && onPreviewFotoMitra ? (e) => e.stopPropagation() : undefined}
                            className="shrink-0"
                          >
                            <KaryawanAvatar
                              nama={m.nama}
                              fotoUrl={m.fotoUrl}
                              size="sm"
                              onClick={
                                m.fotoUrl && onPreviewFotoMitra
                                  ? () =>
                                      onPreviewFotoMitra({
                                        nama: m.nama,
                                        roleLabel,
                                        fotoUrl: m.fotoUrl!,
                                      })
                                  : undefined
                              }
                            />
                          </div>
                          <div>
                            <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs sm:text-sm">
                              {m.nama}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                              <span className="font-mono">{m.kode}</span> · {roleLabel}
                            </div>
                            {isNgunci && m.catatanNgunci && (
                              <div className="text-[10px] text-rose-700 dark:text-rose-300 mt-0.5 max-w-xs truncate" title={m.catatanNgunci}>
                                Ket: {m.catatanNgunci}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Alamat */}
                      <td className="py-3 px-4 text-zinc-700 dark:text-slate-200 max-w-xs">
                        <div className="line-clamp-2 text-xs">
                          {m.alamat && m.alamat !== '-' ? m.alamat : '-'}
                        </div>
                      </td>

                      {/* Nomor HP */}
                      <td className="py-3 px-3 font-mono text-zinc-700 dark:text-slate-200 whitespace-nowrap">
                        {m.telepon && m.telepon !== '-' ? m.telepon : '-'}
                      </td>

                      {/* 1. Piutang Aktif Mitra */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {nominalAktif > 0 ? (
                          <div>
                            <div className="font-mono font-bold text-sm text-amber-800 dark:text-amber-300 tabular-nums">
                              {formatRupiah(nominalAktif)}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400">1. Piutang berjalan</div>
                          </div>
                        ) : (
                          <span className="font-mono text-zinc-400">Rp 0</span>
                        )}
                        {nominalNgunci > 0 && (
                          <div className="text-[10px] font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-0.5">
                            3. Ngunci: {formatRupiah(nominalNgunci)}
                          </div>
                        )}
                      </td>

                      {/* 2. Hutang PT Berhutang (Uang Titip & HB Titip) */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {hutangSupplier > 0 ? (
                          <div>
                            <div className="font-mono font-bold text-sm text-purple-800 dark:text-purple-300 tabular-nums">
                              {formatRupiah(hutangSupplier)}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                              {(m.totalTitipPanenMurni || 0) > 0 && (m.totalUpahBelumDibayar || 0) > 0
                                ? `Titip/HB ${formatRupiah(m.totalTitipPanenMurni || 0)} · Upah ${formatRupiah(
                                    m.totalUpahBelumDibayar || 0
                                  )}`
                                : (m.totalUpahBelumDibayar || 0) > 0
                                ? 'Hak upah kerja belum cair'
                                : 'Uang titip & HB titip'}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-zinc-400">Rp 0</span>
                        )}
                      </td>

                      {/* Total Rekening Mitra / Nota Supplier Individu */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {rekeningIndividu !== 0 ? (
                          <div>
                            <div
                              className={`font-mono font-bold text-sm tabular-nums ${
                                rekeningIndividu > 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-purple-800 dark:text-purple-300'
                              }`}
                            >
                              {rekeningIndividu < 0
                                ? `-${formatRupiah(Math.abs(rekeningIndividu))}`
                                : formatRupiah(rekeningIndividu)}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                              {rekeningIndividu > 0
                                ? 'Selisih piutang aktif'
                                : 'Selisih hutang PT'}
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-zinc-400">Rp 0</span>
                        )}
                      </td>

                      {/* Aksi */}
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {piutangTotal > 0 && hutangSupplier > 0 && onOpenKliringSilang && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenKliringSilang(m);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-white bg-indigo-700 hover:bg-indigo-800 transition-colors cursor-pointer"
                              title="Kliring Silang Otomatis Piutang vs Hutang Mitra"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Kliring Silang</span>
                            </button>
                          )}

                          {piutangTotal > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestToggleNgunci({
                                  idMitra: m.id,
                                  namaMitra: m.nama,
                                  nominal: piutangTotal,
                                  targetNgunci: !isNgunci,
                                  currentCatatan: m.catatanNgunci,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                                isNgunci
                                  ? 'bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/80'
                                  : 'bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                              }`}
                              title={
                                isNgunci
                                  ? 'Pulihkan status nota mitra ini menjadi 1. Piutang (Nota Aktif)'
                                  : 'Tandai piutang mitra ini sebagai 3. Ngunci'
                              }
                            >
                              {isNgunci ? (
                                <>
                                  <Unlock className="w-3 h-3" />
                                  <span>Aktifkan</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" />
                                  <span>Set Ngunci</span>
                                </>
                              )}
                            </button>
                          )}

                          {onPrintThermalMitra && (
                            <button
                              type="button"
                              disabled={printingThermalMitraId === m.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPrintThermalMitra(m.id, m.nama);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 transition-colors cursor-pointer disabled:opacity-50"
                              title="Cetak rincian Piutang & Hutang mitra ini ke printer thermal 80mm / 58mm"
                            >
                              <Printer className="w-3 h-3" />
                              <span>{printingThermalMitraId === m.id ? '...' : 'Thermal'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenStatement(m.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-zinc-800 dark:text-slate-100 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Buku Nota</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot className="bg-zinc-50 dark:bg-slate-800/60 border-t-2 border-zinc-300 dark:border-slate-700 text-xs font-bold">
                <tr>
                  <td colSpan={5} className="py-3.5 px-4 text-right text-zinc-700 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    Subtotal Baris Ditampilkan ({filteredRows.length} Mitra):
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm text-amber-900 dark:text-amber-200 tabular-nums whitespace-nowrap">
                    {formatRupiah(filteredSumPiutangAktif)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm text-purple-900 dark:text-purple-200 tabular-nums whitespace-nowrap">
                    {formatRupiah(filteredSumHutangPt)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm text-emerald-900 dark:text-emerald-200 tabular-nums whitespace-nowrap">
                    {filteredSumSelisihRekening < 0
                      ? `-${formatRupiah(Math.abs(filteredSumSelisihRekening))}`
                      : formatRupiah(filteredSumSelisihRekening)}
                  </td>
                  <td className="py-3.5 px-3"></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* BAGIAN BAWAH: REKAPITULASI TOTAL REKENING MITRA / NOTA SUPPLIER (TANPA NOTA NGUNCI) */}
      <div className="bg-zinc-900 text-white rounded-2xl p-5 sm:p-6 border border-zinc-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-zinc-800">
          <div>
            <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
              Total Rekening Mitra / Nota Supplier (Seluruh Master Mitra)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Rumus Resmi:{' '}
              <span className="text-zinc-200 font-semibold">
                Jumlah Piutang (1. Mitra Berhutang) − Jumlah Hutang (2. PT Berhutang: Uang Titip &amp; HB Titip)
              </span>{' '}
              — <strong className="text-amber-300">TIDAK melibatkan Status Nota Ngunci</strong>
            </p>
          </div>
          <span className="text-[11px] font-mono text-zinc-400">
            Total {rekapData?.totalMitra ?? items.length} Mitra Terdaftar
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Komponen 1: Jumlah Piutang Aktif (Mitra Berhutang) */}
          <div className="p-4 rounded-xl bg-zinc-800/80 border border-zinc-700/80 space-y-1.5">
            <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
              1. Piutang (Mitra Berhutang)
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white">
              {formatRupiah(totalPiutangAktif)}
            </div>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-700/70">
              Nota piutang aktif berjalan ({counts.piutang} mitra, tidak termasuk Ngunci)
            </div>
          </div>

          {/* Komponen 2: Jumlah Hutang PT (Uang Titip & HB Titip) */}
          <div className="p-4 rounded-xl bg-zinc-800/80 border border-zinc-700/80 space-y-1.5">
            <div className="text-[11px] font-semibold text-purple-300 uppercase tracking-wider">
              2. Hutang (PT Berhutang: Uang Titip &amp; HB Titip)
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white">
              {formatRupiah(totalHutangPt)}
            </div>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-700/70">
              Termasuk uang titip, HB titip &amp; hutang supplier ({counts.hutang} mitra)
            </div>
          </div>

          {/* Hasil Rumus: Total Rekening Mitra / Nota Supplier */}
          <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-700/70 space-y-1.5">
            <div className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider">
              Total Rekening Mitra / Nota Supplier
            </div>
            <div
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${
                totalRekeningMitraNotaSupplier >= 0 ? 'text-emerald-300' : 'text-purple-300'
              }`}
            >
              {totalRekeningMitraNotaSupplier < 0
                ? `-${formatRupiah(Math.abs(totalRekeningMitraNotaSupplier))}`
                : formatRupiah(totalRekeningMitraNotaSupplier)}
            </div>
            <div className="text-[11px] text-emerald-100/80 font-mono tabular-nums pt-1 border-t border-emerald-800/70">
              {formatRupiah(totalPiutangAktif)} − {formatRupiah(totalHutangPt)}
            </div>
          </div>
        </div>

        {/* Catatan Khusus Status Nota 3. Ngunci */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-zinc-800 text-xs text-zinc-300">
          <div>
            <strong>3. Status Nota Ngunci ({counts.ngunci} mitra):</strong> Tidak dilibatkan dalam pengurangan Total Rekening Mitra / Nota Supplier. Hanya berguna apabila mitra terkait melakukan pembayaran (otomatis mengurangi nominal Ngunci).
          </div>
          <div className="font-mono font-bold tabular-nums text-sm text-rose-300 shrink-0">
            Nominal Ngunci: {formatRupiah(totalNotaNgunci)}
          </div>
        </div>
      </div>
    </div>
  );
};

export const KhususNotaNgunciSection: React.FC<RekapMitraViewProps> = ({
  rekapData,
  items,
  onOpenStatement,
  onRequestToggleNgunci,
  onOpenInputNotaLalu,
  onPreviewFotoMitra,
  onOpenCetakList,
  onPrintThermalMitra,
  onPrintThermalList,
  printingThermalMitraId,
}) => {
  const [search, setSearch] = useState('');
  const [modeTabel, setModeTabel] = useState<'PER_MITRA' | 'PER_NOTA'>('PER_MITRA');
  const [previewFotoNota, setPreviewFotoNota] = useState<{
    imageUrl: string;
    title: string;
    nomorBukti?: string;
    namaMitra?: string;
    tanggal?: string;
    nominalText?: string;
    keterangan?: string;
  } | null>(null);

  const totalUangTidakBisaKembali = rekapData?.totalNominalNotaNgunci ?? 0;
  const totalSeluruhPiutang =
    rekapData?.totalSeluruhPiutangMitra ?? rekapData?.totalBonMitra ?? 0;
  const persenMacet =
    totalSeluruhPiutang > 0 ? (totalUangTidakBisaKembali / totalSeluruhPiutang) * 100 : 0;

  const mitraNgunciList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((m) => Boolean(m.isNotaNgunci || (m.nominalNotaNgunci || 0) > 0))
      .filter((m) => {
        if (!q) return true;
        return (
          m.nama.toLowerCase().includes(q) ||
          m.kode.toLowerCase().includes(q) ||
          (m.alamat || '').toLowerCase().includes(q) ||
          (m.telepon || '').toLowerCase().includes(q) ||
          (m.catatanNgunci || '').toLowerCase().includes(q)
        );
      })
      .sort(compareMitraByNameAsc);
  }, [items, search]);

  const daftarNotaNgunci: NotaNgunciDetailItem[] = useMemo(() => {
    const raw = [...(rekapData?.daftarNotaNgunci || [])].sort((a, b) =>
      String(a.namaMitra || '').trim().localeCompare(String(b.namaMitra || '').trim(), 'id', {
        sensitivity: 'base',
        numeric: true,
      })
    );
    const q = search.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (n) =>
        n.namaMitra.toLowerCase().includes(q) ||
        n.kodeMitra.toLowerCase().includes(q) ||
        n.noNota.toLowerCase().includes(q) ||
        (n.alamat || '').toLowerCase().includes(q) ||
        (n.telepon || '').toLowerCase().includes(q) ||
        (n.rincian || '').toLowerCase().includes(q) ||
        (n.catatanNgunci || '').toLowerCase().includes(q)
    );
  }, [rekapData?.daftarNotaNgunci, search]);

  return (
    <div className="space-y-5">
      {/* Executive Summary Banner: Nominal Uang Tidak Bisa Kembali */}
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-slate-800">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider">
              <Lock className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300" />
              <span>Rekap Khusus Status Nota Kunci / Ngunci (Piutang Macet)</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              Daftar Mitra &amp; Nota Kunci yang Uangnya Tidak Bisa Kembali
            </h2>
            <p className="text-xs text-zinc-500 dark:text-slate-400 max-w-2xl">
              Menampilkan mitra berstatus Nota Kunci (tidak ada respon/kepastian membayar). Apabila mitra melakukan cicilan atau pelunasan di Rekening Mitra maupun Pelunasan Bon, nominal uang tidak bisa kembali di bawah otomatis langsung berkurang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onPrintThermalList && (
              <button
                type="button"
                disabled={mitraNgunciList.length === 0}
                onClick={() =>
                  onPrintThermalList(mitraNgunciList, 'Daftar Nota Ngunci Mitra', 'NGUNCI')
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 rounded-lg transition-colors cursor-pointer disabled:opacity-45"
                title="Cetak Daftar Mitra Nota Ngunci ke printer thermal 80mm / 58mm"
              >
                <Printer className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                <span>Thermal Ngunci</span>
              </button>
            )}
            {onOpenCetakList && (
              <button
                type="button"
                onClick={() => onOpenCetakList('NGUNCI_ONLY')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700/80 rounded-lg transition-colors cursor-pointer"
                title="Cetak atau Download PDF Daftar Mitra Nota Ngunci"
              >
                <Printer className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300" />
                <span>Cetak / PDF List Ngunci</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenInputNotaLalu({ defaultNgunci: true })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Input Migrasi Nota Ngunci</span>
            </button>
          </div>
        </div>

        {/* 3 Core Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 space-y-1">
            <div className="text-[11px] font-semibold text-rose-900 dark:text-rose-200 uppercase tracking-wider">
              Total Nominal Uang Tidak Bisa Kembali
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-rose-800 dark:text-rose-300">
              {formatRupiah(totalUangTidakBisaKembali)}
            </div>
            <div className="text-[11px] text-rose-900/75 dark:text-rose-200">
              Otomatis berkurang saat mitra Nota Kunci membayar
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-1">
            <div className="text-[11px] font-semibold text-zinc-600 dark:text-slate-300 uppercase tracking-wider">
              Jumlah Mitra &amp; Lembar Nota Ngunci
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100">
              {rekapData?.mitraNotaNgunciCount || 0} Mitra{' '}
              <span className="text-sm font-normal text-zinc-500 dark:text-slate-400">
                · {rekapData?.totalLembarNotaNgunci || 0} Nota
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-slate-400">
              Mitra tanpa respon / kepastian pelunasan
            </div>
          </div>

          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-1">
            <div className="text-[11px] font-semibold text-zinc-600 dark:text-slate-300 uppercase tracking-wider">
              Rasio Terhadap Seluruh Piutang Mitra
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-slate-100">
              {persenMacet.toFixed(1)}%
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-slate-400 font-mono tabular-nums">
              Dari total piutang {formatRupiah(totalSeluruhPiutang)}
            </div>
          </div>
        </div>

        {/* Mode Toggle & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-slate-800 rounded-xl self-start text-xs">
            <button
              type="button"
              onClick={() => setModeTabel('PER_MITRA')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                modeTabel === 'PER_MITRA'
                  ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              Rekap Per Mitra Ngunci ({mitraNgunciList.length})
            </button>
            <button
              type="button"
              onClick={() => setModeTabel('PER_NOTA')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                modeTabel === 'PER_NOTA'
                  ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              Rincian Per Lembar Nota ({daftarNotaNgunci.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cari nama mitra, alamat, HP, no nota..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-rose-600 text-zinc-800 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* TABLE MODE 1: REKAP PER MITRA NGUNCI */}
      {modeTabel === 'PER_MITRA' ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-3 w-10 text-center">NO</th>
                  <th className="py-3 px-3">STATUS NOTA</th>
                  <th className="py-3 px-4">NAMA MITRA</th>
                  <th className="py-3 px-4">ALAMAT</th>
                  <th className="py-3 px-3">NOMOR HP</th>
                  <th className="py-3 px-4">KRONOLOGI / CATATAN NGUNCI</th>
                  <th className="py-3 px-4 text-right">
                    NOMINAL UANG TIDAK BISA KEMBALI
                  </th>
                  <th className="py-3 px-3 text-center">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                {mitraNgunciList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-zinc-500 dark:text-slate-400">
                      <div className="max-w-md mx-auto space-y-2">
                        <div className="font-bold text-sm text-zinc-800 dark:text-slate-100">
                          Belum Ada Mitra dengan Status Nota Ngunci (Rp 0)
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-slate-400">
                          Saat Anda memigrasikan Nota Lalu yang piutangnya macet / tidak ada kepastian bayar, pilih{' '}
                          <strong>Status NOTA NGUNCI</strong> atau klik tombol di bawah.
                        </p>
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenInputNotaLalu({ defaultNgunci: true })}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ Input Migrasi Nota Ngunci</span>
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  mitraNgunciList.map((m, idx) => {
                    const nominalNgunci = m.nominalNotaNgunci || m.totalBonMitra || 0;
                    const roleLabel = getRoleMitraLabel(m.role, {
                      isAnakPerusahaan: m.isAnakPerusahaan,
                      isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                    });
                    return (
                      <tr
                        key={m.id}
                        onClick={() => onOpenStatement(m.id)}
                        title={`Klik baris untuk membuka Pop-Up Rekening Koran ${m.nama}`}
                        className="cursor-pointer hover:bg-rose-50/45 dark:hover:bg-rose-950/60 transition-colors"
                      >
                        <td className="py-3 px-3 text-center font-mono text-zinc-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 dark:text-rose-300">
                            <Lock className="w-3 h-3 text-rose-700 dark:text-rose-300" />
                            <span>NOTA NGUNCI</span>
                          </div>
                          <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                            {m.jumlahNotaNgunci || 1} lembar nota
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div
                              onClick={m.fotoUrl && onPreviewFotoMitra ? (e) => e.stopPropagation() : undefined}
                              className="shrink-0"
                            >
                              <KaryawanAvatar
                                nama={m.nama}
                                fotoUrl={m.fotoUrl}
                                size="sm"
                                onClick={
                                  m.fotoUrl && onPreviewFotoMitra
                                    ? () =>
                                        onPreviewFotoMitra({
                                          nama: m.nama,
                                          roleLabel,
                                          fotoUrl: m.fotoUrl!,
                                        })
                                    : undefined
                                }
                              />
                            </div>
                            <div>
                              <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs sm:text-sm">
                                {m.nama}
                              </div>
                              <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                                <span className="font-mono">{m.kode}</span> · {roleLabel}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-zinc-700 dark:text-slate-200 max-w-xs">
                          {m.alamat && m.alamat !== '-' ? m.alamat : '-'}
                        </td>
                        <td className="py-3 px-3 font-mono text-zinc-700 dark:text-slate-200 whitespace-nowrap">
                          {m.telepon && m.telepon !== '-' ? m.telepon : '-'}
                        </td>
                        <td className="py-3 px-4 text-zinc-600 dark:text-slate-300 max-w-xs">
                          <div>
                            {m.catatanNgunci ||
                              'Mitra memiliki piutang namun sudah tidak ada respon & kepastian membayar'}
                          </div>
                          {m.tanggalNgunci && (
                            <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                              Ditandai: {m.tanggalNgunci}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-sm text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
                          {formatRupiah(nominalNgunci)}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestToggleNgunci({
                                  idMitra: m.id,
                                  namaMitra: m.nama,
                                  nominal: nominalNgunci,
                                  targetNgunci: false,
                                  currentCatatan: m.catatanNgunci,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer"
                              title="Pulihkan ke Nota Aktif apabila mitra merespon / membayar"
                            >
                              <Unlock className="w-3 h-3" />
                              <span>Pulihkan Aktif</span>
                            </button>
                            {onPrintThermalMitra && (
                              <button
                                type="button"
                                disabled={printingThermalMitraId === m.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPrintThermalMitra(m.id, m.nama);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 transition-colors cursor-pointer disabled:opacity-50"
                                title="Cetak rincian Nota Ngunci & Piutang mitra ini ke printer thermal 80mm / 58mm"
                              >
                                <Printer className="w-3 h-3" />
                                <span>{printingThermalMitraId === m.id ? '...' : 'Thermal'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenStatement(m.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-zinc-800 dark:text-slate-100 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                              title="Buka Rekening Mitra untuk kelola status Nota Kunci atau terima pembayaran"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Rekening &amp; Terima Bayar</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {mitraNgunciList.length > 0 && (
                <tfoot className="bg-rose-50/80 dark:bg-rose-950/40 border-t-2 border-rose-300 dark:border-rose-700/80 font-bold">
                  <tr>
                    <td colSpan={6} className="py-3.5 px-4 text-right uppercase tracking-wider text-[11px] text-rose-950 dark:text-rose-200">
                      Total Nominal Uang yang Tidak Bisa Kembali ({mitraNgunciList.length} Mitra):
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-base text-rose-800 dark:text-rose-300 tabular-nums whitespace-nowrap">
                      {formatRupiah(
                        mitraNgunciList.reduce(
                          (s, m) => s + (m.nominalNotaNgunci || m.totalBonMitra || 0),
                          0
                        )
                      )}
                    </td>
                    <td className="py-3.5 px-3"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ) : (
        /* TABLE MODE 2: RINCIAN PER LEMBAR NOTA NGUNCI */
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-3">NO. NOTA &amp; TANGGAL</th>
                  <th className="py-3 px-4">NAMA MITRA</th>
                  <th className="py-3 px-4">ALAMAT &amp; NO. HP</th>
                  <th className="py-3 px-4">RINCIAN BARANG &amp; KRONOLOGI NGUNCI</th>
                  <th className="py-3 px-4 text-right">UANG TIDAK BISA KEMBALI</th>
                  <th className="py-3 px-3 text-center">AKSI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
                {daftarNotaNgunci.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-zinc-500 dark:text-slate-400">
                      Belum ada lembar nota berstatus Nota Ngunci.
                    </td>
                  </tr>
                ) : (
                  daftarNotaNgunci.map((n) => (
                    <tr
                      key={`${n.idMitra}-${n.idNota}`}
                      onClick={() => onOpenStatement(n.idMitra)}
                      title={`Klik baris untuk membuka Pop-Up Rekening Koran ${n.namaMitra}`}
                      className="cursor-pointer hover:bg-rose-50/45 dark:hover:bg-rose-950/60 transition-colors"
                    >
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 font-mono font-bold text-rose-800 dark:text-rose-300">
                          <Lock className="w-3 h-3" />
                          <span>{n.noNota}</span>
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400 mt-0.5">
                          Tgl Nota: {n.tanggal}
                        </div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">{n.jenisNotaLabel}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-zinc-900 dark:text-slate-100">{n.namaMitra}</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          <span className="font-mono">{n.kodeMitra}</span> ·{' '}
                          {getRoleMitraLabel(n.roleMitra)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-zinc-700 dark:text-slate-200">{n.alamat || '-'}</div>
                        <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400 mt-0.5">
                          HP: {n.telepon || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <div className="font-medium text-zinc-900 dark:text-slate-100">{n.rincian}</div>
                        {n.catatanNgunci && (
                          <div className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                            Kronologi: {n.catatanNgunci}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-sm text-rose-700 dark:text-rose-300 tabular-nums whitespace-nowrap">
                        {formatRupiah(n.sisaNominalNgunci)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {(n.attachment_url || n.fotoNota) && (() => {
                            const photoUrl = (n.attachment_url || n.fotoNota)!;
                            const firstThumb = photoUrl.split('|||')[0]?.trim() || photoUrl;
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewFotoNota({
                                    imageUrl: photoUrl,
                                    title: `Bukti Nota Ngunci — ${n.noNota}`,
                                    nomorBukti: n.noNota,
                                    namaMitra: n.namaMitra,
                                    tanggal: n.tanggal,
                                    nominalText: formatRupiah(n.sisaNominalNgunci),
                                    keterangan: n.rincian,
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 p-1 pr-2 rounded-lg text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 cursor-pointer shadow-2xs group"
                                title="Klik untuk memperbesar bukti fisik nota"
                              >
                                <img
                                  src={firstThumb}
                                  alt="Nota"
                                  className="w-6 h-6 rounded object-cover border border-amber-300 dark:border-amber-700/80 bg-black shrink-0 group-hover:scale-105 transition-transform"
                                  loading="lazy"
                                />
                                <span className="flex items-center gap-1">
                                  <Camera className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                                  <span>Fisik Nota</span>
                                </span>
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestToggleNgunci({
                                idMitra: n.idMitra,
                                namaMitra: n.namaMitra,
                                idNota: n.idNota,
                                noNota: n.noNota,
                                nominal: n.sisaNominalNgunci,
                                targetNgunci: false,
                                currentCatatan: n.catatanNgunci,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80 cursor-pointer"
                          >
                            <Unlock className="w-3 h-3" />
                            <span>Pulihkan</span>
                          </button>
                          {onPrintThermalMitra && (
                            <button
                              type="button"
                              disabled={printingThermalMitraId === n.idMitra}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPrintThermalMitra(n.idMitra, n.namaMitra);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 border border-amber-300 dark:border-amber-700/80 cursor-pointer disabled:opacity-50"
                              title="Cetak rincian Piutang / Nota Ngunci mitra ini ke printer thermal"
                            >
                              <Printer className="w-3 h-3" />
                              <span>{printingThermalMitraId === n.idMitra ? '...' : 'Thermal'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenStatement(n.idMitra);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-zinc-800 dark:text-slate-100 bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 hover:text-white cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Buku</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {daftarNotaNgunci.length > 0 && (
                <tfoot className="bg-rose-50/80 dark:bg-rose-950/40 border-t-2 border-rose-300 dark:border-rose-700/80 font-bold">
                  <tr>
                    <td colSpan={4} className="py-3.5 px-4 text-right uppercase tracking-wider text-[11px] text-rose-950 dark:text-rose-200">
                      Total Nominal Nota Ngunci ({daftarNotaNgunci.length} Lembar Nota):
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-base text-rose-800 dark:text-rose-300 tabular-nums whitespace-nowrap">
                      {formatRupiah(
                        daftarNotaNgunci.reduce((s, n) => s + (n.sisaNominalNgunci || 0), 0)
                      )}
                    </td>
                    <td className="py-3.5 px-3"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {previewFotoNota && (
        <FotoNotaPreviewModal
          isOpen={true}
          onClose={() => setPreviewFotoNota(null)}
          imageUrl={previewFotoNota.imageUrl}
          title={previewFotoNota.title}
          nomorBukti={previewFotoNota.nomorBukti}
          namaMitra={previewFotoNota.namaMitra}
          tanggal={previewFotoNota.tanggal}
          nominalText={previewFotoNota.nominalText}
          keterangan={previewFotoNota.keterangan}
        />
      )}
    </div>
  );
};

interface ModalToggleNotaNgunciProps {
  target: {
    idMitra: string;
    namaMitra: string;
    idNota?: string;
    noNota?: string;
    nominal: number;
    targetNgunci: boolean;
    currentCatatan?: string;
  } | null;
  submitting: boolean;
  errorMsg?: string;
  onClose: () => void;
  onConfirm: (catatanNgunci: string) => void;
}

export const ModalToggleNotaNgunci: React.FC<ModalToggleNotaNgunciProps> = ({
  target,
  submitting,
  errorMsg,
  onClose,
  onConfirm,
}) => {
  const [catatan, setCatatan] = useState(target?.currentCatatan || '');

  React.useEffect(() => {
    setCatatan(target?.currentCatatan || '');
  }, [target]);

  if (!target) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
        <div
          className={`p-4 text-white font-bold text-sm flex items-center justify-between ${
            target.targetNgunci ? 'bg-rose-800' : 'bg-emerald-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {target.targetNgunci ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            <span>
              {target.targetNgunci
                ? 'Ubah Status Piutang Menjadi NOTA KUNCI'
                : 'Pulihkan ke Status NOTA PIUTANG AKTIF'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-white/80 hover:text-white cursor-pointer px-1"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-zinc-700 dark:text-slate-200">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="p-3.5 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-xl space-y-1">
            <div className="text-zinc-500 dark:text-slate-400">
              Mitra: <strong className="text-zinc-900 dark:text-slate-100">{target.namaMitra}</strong>
              {target.noNota ? (
                <>
                  {' '}
                  · Nota: <strong className="font-mono text-zinc-900 dark:text-slate-100">{target.noNota}</strong>
                </>
              ) : null}
            </div>
            <div className="font-mono text-base font-bold text-zinc-900 dark:text-slate-100 tabular-nums">
              Nominal Piutang: {formatRupiah(target.nominal)}
            </div>
          </div>

          {target.targetNgunci ? (
            <>
              <p className="leading-relaxed text-zinc-600 dark:text-slate-300">
                Piutang ini akan diubah menjadi status{' '}
                <strong className="text-rose-800 dark:text-rose-300">NOTA KUNCI / NGUNCI (Uang Tidak Bisa Kembali)</strong>. Apabila ke depannya mitra melakukan pembayaran sebagian maupun lunas, nominal uang tidak bisa kembali akan otomatis langsung berkurang.
              </p>
              <div>
                <label className="block font-semibold text-zinc-800 dark:text-slate-100 mb-1">
                  Catatan / Alasan Nota Ngunci (Opsional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Contoh: Sudah ditagih berkali-kali tidak ada respon / nomor WA mati..."
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-rose-600"
                />
              </div>
            </>
          ) : (
            <p className="leading-relaxed text-zinc-600 dark:text-slate-300">
              Status nota akan dikembalikan menjadi <strong className="text-emerald-800 dark:text-emerald-300">NOTA AKTIF</strong>{' '}
              dan dikeluarkan dari daftar uang tidak bisa kembali.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => onConfirm(catatan)}
              className={`px-4 py-2 text-white rounded-lg font-bold cursor-pointer disabled:opacity-50 ${
                target.targetNgunci
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              }`}
            >
              {submitting
                ? 'Menyimpan...'
                : target.targetNgunci
                ? 'Simpan Jadi NOTA KUNCI'
                : 'Ya, Pulihkan ke Nota Aktif'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
