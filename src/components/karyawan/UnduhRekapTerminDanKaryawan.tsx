import React, { useMemo, useState } from 'react';
import {
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Layers,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';
import { ProfilPerusahaan } from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import {
  exportRekapPencairanGajiToCsv,
  exportRekapPencairanGajiToPdf,
  exportRekapPencairanGajiToXlsx,
  exportRekapPenggajianPerKaryawanToCsv,
  exportRekapPenggajianPerKaryawanToPdf,
  exportRekapPenggajianPerKaryawanToXlsx,
  RekapPencairanExportRow,
  RekapPenggajianKaryawanPayload,
} from '../../utils/exportRekapPencairanGaji.ts';

export interface KaryawanRekapDownloadItem {
  id: string;
  namaKaryawan: string;
  nik: string;
  divisi: string;
  isTermin: boolean;
  jumlahTermin: number;
  sisaBelumCair: number;
  totalDiterima: number;
  payloadPeriode: RekapPenggajianKaryawanPayload;
  payloadSemuaPeriode?: RekapPenggajianKaryawanPayload;
}

interface UnduhRekapTerminButtonProps {
  terminExportRows: RekapPencairanExportRow[];
  karyawanItems: KaryawanRekapDownloadItem[];
  periodeLabel: string;
  divisiLabel: string;
  profilPerusahaan?: ProfilPerusahaan | null;
  onFeedback?: (msg: string) => void;
}

export const UnduhRekapTerminButton: React.FC<UnduhRekapTerminButtonProps> = ({
  terminExportRows,
  karyawanItems,
  periodeLabel,
  divisiLabel,
  profilPerusahaan,
  onFeedback,
}) => {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'TERMIN' | 'PER_KARYAWAN'>('TERMIN');
  const [empSearch, setEmpSearch] = useState('');
  const [onlyTerminEmp, setOnlyTerminEmp] = useState(false);
  const [empScope, setEmpScope] = useState<'PERIODE' | 'SEMUA'>('PERIODE');

  const terminSummary = useMemo(() => {
    let totalSlip = 0;
    let totalDiterima = 0;
    let totalSisa = 0;
    for (const r of terminExportRows) {
      totalSlip += r.terminDetails?.length || 1;
      totalDiterima += (Number(r.uangDiterimaCash) || 0) + (Number(r.uangDiterimaTransfer) || 0);
      totalSisa += Math.max(0, Number(r.sisaBelumCair) || 0);
    }
    return {
      karyawanCount: terminExportRows.length,
      totalSlip,
      totalDiterima,
      totalSisa,
    };
  }, [terminExportRows]);

  const filteredEmps = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return karyawanItems.filter((it) => {
      if (onlyTerminEmp && !it.isTermin) return false;
      if (!q) return true;
      return `${it.namaKaryawan} ${it.nik} ${it.divisi}`.toLowerCase().includes(q);
    });
  }, [karyawanItems, empSearch, onlyTerminEmp]);

  const handleExportTermin = (fmt: 'pdf' | 'xlsx' | 'csv') => {
    if (terminExportRows.length === 0) return;
    const meta = {
      judul: 'Rekap Penggajian Termin Karyawan',
      subjudul:
        'Khusus Karyawan Pengambilan Gaji Secara Termin / Bertahap (Rincian Termin 1..N & Sisa Belum Cair)',
      periodeLabel,
      divisiLabel,
      modeLabel: 'PER_KARYAWAN' as const,
      filePrefix: 'Rekap_Penggajian_Termin',
      profilPerusahaan,
    };
    if (fmt === 'pdf') {
      const res = exportRekapPencairanGajiToPdf(terminExportRows, meta);
      onFeedback?.(
        `PDF Rekap Penggajian Termin (${terminExportRows.length} karyawan, ${res.totalPages} halaman) berhasil diunduh: ${res.fileName}`
      );
    } else if (fmt === 'xlsx') {
      const fn = exportRekapPencairanGajiToXlsx(terminExportRows, meta);
      onFeedback?.(
        `Excel Rekap Penggajian Termin (${terminExportRows.length} karyawan) berhasil diunduh: ${fn}`
      );
    } else {
      const fn = exportRekapPencairanGajiToCsv(terminExportRows, meta);
      onFeedback?.(
        `CSV Rekap Penggajian Termin (${terminExportRows.length} karyawan) berhasil diunduh: ${fn}`
      );
    }
    setOpen(false);
  };

  const handleExportSingleEmp = (
    item: KaryawanRekapDownloadItem,
    fmt: 'pdf' | 'xlsx' | 'csv'
  ) => {
    const payload =
      empScope === 'SEMUA' && item.payloadSemuaPeriode
        ? item.payloadSemuaPeriode
        : item.payloadPeriode;
    if (fmt === 'pdf') {
      const res = exportRekapPenggajianPerKaryawanToPdf(payload);
      onFeedback?.(
        `PDF Rekap Penggajian ${item.namaKaryawan} berhasil diunduh: ${res.fileName}`
      );
    } else if (fmt === 'xlsx') {
      const fn = exportRekapPenggajianPerKaryawanToXlsx(payload);
      onFeedback?.(
        `Excel Rekap Penggajian ${item.namaKaryawan} berhasil diunduh: ${fn}`
      );
    } else {
      const fn = exportRekapPenggajianPerKaryawanToCsv(payload);
      onFeedback?.(
        `CSV Rekap Penggajian ${item.namaKaryawan} berhasil diunduh: ${fn}`
      );
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setActiveTab(terminExportRows.length > 0 ? 'TERMIN' : 'PER_KARYAWAN');
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
        title="Unduh Rekap Penggajian Termin & Rekap Penggajian Per Karyawan (PDF / Excel / CSV)"
      >
        <Layers className="w-3.5 h-3.5" />
        <span>
          Unduh Rekap Termin{terminExportRows.length > 0 ? ` (${terminExportRows.length})` : ''}
        </span>
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 text-left"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden text-zinc-100 flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div className="px-5 py-3.5 bg-zinc-950 border-b border-zinc-800 flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span>Menu Unduh Rekap Penggajian Termin &amp; Per Karyawan</span>
                </h4>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Periode: <strong className="text-zinc-200">{periodeLabel}</strong> · Divisi:{' '}
                  <strong className="text-zinc-200">{divisiLabel}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Tabs */}
            <div className="px-5 pt-3 bg-zinc-900">
              <div className="grid grid-cols-2 gap-1.5 bg-zinc-950 border border-zinc-800 rounded-xl p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('TERMIN')}
                  className={`py-2 px-3 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'TERMIN'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Rekap Semua Termin ({terminSummary.karyawanCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('PER_KARYAWAN')}
                  className={`py-2 px-3 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === 'PER_KARYAWAN'
                      ? 'bg-sky-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Unduh Per Karyawan ({karyawanItems.length})</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
              {activeTab === 'TERMIN' ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                        Karyawan Termin
                      </div>
                      <div className="text-base font-bold font-mono text-indigo-300 mt-1">
                        {terminSummary.karyawanCount} Org
                      </div>
                    </div>
                    <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                        Total Slip Termin
                      </div>
                      <div className="text-base font-bold font-mono text-zinc-100 mt-1">
                        {terminSummary.totalSlip} Slip
                      </div>
                    </div>
                    <div className="bg-zinc-950 border border-emerald-900/50 rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
                        Sudah Cair
                      </div>
                      <div className="text-sm font-bold font-mono text-emerald-400 mt-1">
                        {formatRupiah(terminSummary.totalDiterima)}
                      </div>
                    </div>
                    <div className="bg-zinc-950 border border-sky-900/50 rounded-xl p-3">
                      <div className="text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
                        Sisa Belum Cair
                      </div>
                      <div className="text-sm font-bold font-mono text-sky-300 mt-1">
                        {formatRupiah(terminSummary.totalSisa)}
                      </div>
                    </div>
                  </div>

                  {terminExportRows.length === 0 ? (
                    <div className="p-6 text-center bg-zinc-950/70 border border-zinc-800 rounded-xl text-zinc-400">
                      Tidak ada karyawan dengan penggajian secara termin (bertahap / masih ada sisa termin) pada filter periode &amp; divisi ini.
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('PER_KARYAWAN')}
                          className="text-sky-400 hover:text-sky-300 font-semibold underline underline-offset-2 cursor-pointer"
                        >
                          Buka tab Unduh Per Karyawan →
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-zinc-800 text-[11px] font-bold text-zinc-300">
                          Daftar Karyawan Penggajian Termin yang Akan Diunduh ({terminExportRows.length})
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-zinc-800/70">
                          {terminExportRows.map((r) => (
                            <div
                              key={`${r.nik}-${r.no}`}
                              className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-zinc-100 truncate">
                                  {r.namaKaryawan}{' '}
                                  <span className="font-normal text-zinc-400">({r.divisi})</span>
                                </div>
                                <div className="text-[10px] text-sky-400">
                                  {r.tanggalAtauStatus}
                                </div>
                              </div>
                              <div className="text-right font-mono shrink-0">
                                <div className="text-emerald-400 font-bold">
                                  Cair: {formatRupiah(r.uangDiterimaCash + r.uangDiterimaTransfer)}
                                </div>
                                {(r.sisaBelumCair || 0) > 0 && (
                                  <div className="text-[10px] text-sky-300">
                                    Sisa: {formatRupiah(r.sisaBelumCair || 0)}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Unduh Rekap Penggajian Termin (Termasuk Rincian Termin 1..N &amp; Sisa Belum Cair):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => handleExportTermin('pdf')}
                            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-sm"
                          >
                            <FileDown className="w-4 h-4" />
                            <span>Unduh PDF A4</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportTermin('xlsx')}
                            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shadow-sm"
                          >
                            <FileSpreadsheet className="w-4 h-4" />
                            <span>Unduh Excel (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportTermin('csv')}
                            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 font-bold cursor-pointer"
                          >
                            <FileText className="w-4 h-4 text-zinc-300" />
                            <span>Unduh CSV</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Cari nama karyawan / NIK / divisi..."
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-300 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={onlyTerminEmp}
                        onChange={(e) => setOnlyTerminEmp(e.target.checked)}
                        className="rounded border-zinc-600 accent-indigo-500"
                      />
                      <span>Hanya Karyawan Termin</span>
                    </label>
                  </div>

                  {karyawanItems.some((k) => Boolean(k.payloadSemuaPeriode)) && (
                    <div className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg p-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setEmpScope('PERIODE')}
                        className={`flex-1 py-1.5 px-2.5 rounded-md font-bold cursor-pointer transition-colors ${
                          empScope === 'PERIODE'
                            ? 'bg-sky-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Periode Terpilih ({periodeLabel})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmpScope('SEMUA')}
                        className={`flex-1 py-1.5 px-2.5 rounded-md font-bold cursor-pointer transition-colors ${
                          empScope === 'SEMUA'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Semua Riwayat Periode Karyawan
                      </button>
                    </div>
                  )}

                  <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl overflow-hidden">
                    <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/70">
                      {filteredEmps.length === 0 ? (
                        <div className="p-6 text-center text-zinc-500">
                          Tidak ada karyawan yang sesuai pencarian.
                        </div>
                      ) : (
                        filteredEmps.map((item) => (
                          <div
                            key={item.id}
                            className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-zinc-800/35"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-zinc-100 flex items-center gap-1.5 flex-wrap">
                                <span>{item.namaKaryawan}</span>
                                <span className="font-mono text-[10px] text-zinc-500">
                                  {item.nik}
                                </span>
                                {item.isTermin && (
                                  <span className="text-[10px] font-bold text-indigo-300 bg-indigo-950/80 border border-indigo-700/70 px-1.5 py-0.2 rounded">
                                    {item.jumlahTermin > 1
                                      ? `${item.jumlahTermin} Termin`
                                      : 'Termin Sebagian'}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-zinc-400 mt-0.5">
                                {item.divisi} · Diterima:{' '}
                                <span className="font-mono text-emerald-400 font-semibold">
                                  {formatRupiah(item.totalDiterima)}
                                </span>
                                {item.sisaBelumCair > 0 && (
                                  <>
                                    {' '}· Sisa:{' '}
                                    <span className="font-mono text-sky-300 font-semibold">
                                      {formatRupiah(item.sisaBelumCair)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleExportSingleEmp(item, 'pdf')}
                                className="px-2.5 py-1 rounded-lg bg-sky-600/90 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title={`Unduh PDF Rekap Penggajian ${item.namaKaryawan}`}
                              >
                                <FileDown className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExportSingleEmp(item, 'xlsx')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title={`Unduh Excel Rekap Penggajian ${item.namaKaryawan}`}
                              >
                                <FileSpreadsheet className="w-3 h-3" />
                                <span>Excel</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExportSingleEmp(item, 'csv')}
                                className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-semibold cursor-pointer"
                                title={`Unduh CSV Rekap Penggajian ${item.namaKaryawan}`}
                              >
                                CSV
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface UnduhRekapKaryawanRowButtonProps {
  payloadPeriode: RekapPenggajianKaryawanPayload;
  payloadSemuaPeriode?: RekapPenggajianKaryawanPayload;
  compact?: boolean;
  label?: string;
  onFeedback?: (msg: string) => void;
}

export const UnduhRekapKaryawanRowButton: React.FC<UnduhRekapKaryawanRowButtonProps> = ({
  payloadPeriode,
  payloadSemuaPeriode,
  compact = true,
  label = 'Unduh Rekap',
  onFeedback,
}) => {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<'PERIODE' | 'SEMUA'>('PERIODE');

  const activePayload =
    scope === 'SEMUA' && payloadSemuaPeriode ? payloadSemuaPeriode : payloadPeriode;

  const handleDownload = (fmt: 'pdf' | 'xlsx' | 'csv') => {
    if (fmt === 'pdf') {
      const res = exportRekapPenggajianPerKaryawanToPdf(activePayload);
      onFeedback?.(
        `PDF Rekap Penggajian ${activePayload.namaKaryawan} (${activePayload.periodeLabel}) berhasil diunduh: ${res.fileName}`
      );
    } else if (fmt === 'xlsx') {
      const fn = exportRekapPenggajianPerKaryawanToXlsx(activePayload);
      onFeedback?.(
        `Excel Rekap Penggajian ${activePayload.namaKaryawan} (${activePayload.periodeLabel}) berhasil diunduh: ${fn}`
      );
    } else {
      const fn = exportRekapPenggajianPerKaryawanToCsv(activePayload);
      onFeedback?.(
        `CSV Rekap Penggajian ${activePayload.namaKaryawan} (${activePayload.periodeLabel}) berhasil diunduh: ${fn}`
      );
    }
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setScope('PERIODE');
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1 rounded-lg bg-indigo-950/90 hover:bg-indigo-800 text-indigo-200 border border-indigo-700/80 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
        title={`Unduh Rekap Penggajian & Rincian Termin ${payloadPeriode.namaKaryawan} (PDF / Excel / CSV)`}
      >
        <Download className="w-3 h-3 text-indigo-300 shrink-0" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 text-left"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden text-zinc-100"
          >
            <div className="px-4 py-3 bg-zinc-950 border-b border-zinc-800 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-zinc-100 truncate">
                  Unduh Rekap Penggajian Karyawan
                </div>
                <div className="text-sm text-indigo-300 font-bold truncate mt-0.5">
                  {activePayload.namaKaryawan}{' '}
                  <span className="text-[11px] font-mono text-zinc-400 font-normal">
                    ({activePayload.nik})
                  </span>
                </div>
                <div className="text-[10px] text-zinc-400">
                  {activePayload.divisi} · {activePayload.statusLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              {payloadSemuaPeriode &&
                payloadSemuaPeriode.periodeLabel !== payloadPeriode.periodeLabel && (
                  <div>
                    <span className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                      Cakupan Periode:
                    </span>
                    <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setScope('PERIODE')}
                        className={`py-1.5 px-2 rounded-md font-bold truncate cursor-pointer ${
                          scope === 'PERIODE'
                            ? 'bg-indigo-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {payloadPeriode.periodeLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setScope('SEMUA')}
                        className={`py-1.5 px-2 rounded-md font-bold truncate cursor-pointer ${
                          scope === 'SEMUA'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Semua Periode ({payloadSemuaPeriode.terminList.length} slip)
                      </button>
                    </div>
                  </div>
                )}

              <div className="grid grid-cols-2 gap-2 bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 font-mono text-[11px]">
                <div>
                  <div className="font-sans text-[10px] text-zinc-400">Gaji Kotor</div>
                  <div className="font-bold text-zinc-100">
                    {formatRupiah(activePayload.gajiKotor)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-zinc-400">Jumlah Termin / Slip</div>
                  <div className="font-bold text-indigo-300">
                    {activePayload.terminList.length}{' '}
                    {activePayload.terminList.length > 1 ? 'Termin' : 'Slip'}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-zinc-400">Diterima (Cash + TF)</div>
                  <div className="font-bold text-emerald-400">
                    {formatRupiah(
                      activePayload.uangDiterimaCash + activePayload.uangDiterimaTransfer
                    )}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-zinc-400">Sisa Termin Belum Cair</div>
                  <div className="font-bold text-sky-300">
                    {formatRupiah(activePayload.sisaBelumCair)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <span className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                  Pilih Format Unduhan:
                </span>
                <button
                  type="button"
                  onClick={() => handleDownload('pdf')}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-sky-950/60 hover:bg-sky-900/70 border border-sky-700/70 text-sky-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileDown className="w-4 h-4 text-sky-400" />
                    <span className="font-bold">PDF (.pdf)</span>
                  </span>
                  <span className="text-[10px] text-sky-300/80">
                    Dokumen Resmi A4 + Rincian Termin
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload('xlsx')}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-700/70 text-emerald-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold">Excel (.xlsx)</span>
                  </span>
                  <span className="text-[10px] text-emerald-300/80">
                    2 Sheet (Rincian Termin + Ringkasan)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload('csv')}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-zinc-400" />
                    <span className="font-semibold">CSV (.csv)</span>
                  </span>
                  <span className="text-[10px] text-zinc-400">Data Mentah Tabel</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
