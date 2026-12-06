import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookOpenCheck,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Lock,
  Package,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
  Wheat,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  FileJson,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import type { ArsipTutupBukuBulanan } from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { exportArsipTutupBukuToPdf } from '../../utils/exportArsipTutupBukuPdf.ts';
import { exportArsipTutupBukuToExcel } from '../../utils/exportArsipTutupBukuExcel.ts';

interface Props {
  onNavigateToAuditStok?: () => void;
  onNavigateToBillboard?: () => void;
  onRefreshParent?: () => void;
}

type PreviewSubTab = 'ringkasan' | 'hasil-bumi' | 'stok-barang' | 'piutang-mitra' | 'riwayat-arsip';

function qtyFmt(val: number): string {
  const n = Number(val) || 0;
  if (n === 0) return '0';
  return Number.isInteger(n)
    ? n.toLocaleString('id-ID')
    : n.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export const TutupBukuBulananView: React.FC<Props> = ({
  onNavigateToAuditStok,
  onNavigateToBillboard,
  onRefreshParent,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingType, setDownloadingType] = useState<'PDF' | 'EXCEL' | 'JSON' | null>(null);
  const [downloadingArchiveKey, setDownloadingArchiveKey] = useState<string | null>(null);

  const [todayWib, setTodayWib] = useState('');
  const [availableMonths, setAvailableMonths] = useState<
    Array<{ periodeKey: string; bulan: number; tahun: number; label: string; isClosed: boolean }>
  >([]);
  const [archives, setArchives] = useState<ArsipTutupBukuBulanan[]>([]);
  const [selectedBulan, setSelectedBulan] = useState<number | null>(null);
  const [selectedTahun, setSelectedTahun] = useState<number | null>(null);

  const [previewData, setPreviewData] = useState<{
    periodeKey: string;
    bulan: number;
    tahun: number;
    isCurrentMonth: boolean;
    isClosed: boolean;
    savedArchive: ArsipTutupBukuBulanan | null;
    liveSnapshot: ArsipTutupBukuBulanan;
    modalPembukaDariBulanLalu: ArsipTutupBukuBulanan | null;
  } | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<PreviewSubTab>('ringkasan');
  const [ditutupOleh, setDitutupOleh] = useState('Admin / Kasir Utama');
  const [catatanTutupBuku, setCatatanTutupBuku] = useState('');
  const [sudahStokOpname, setSudahStokOpname] = useState(true);
  const [produkSearch, setProdukSearch] = useState('');
  const [produkDivFilter, setProdukDivFilter] = useState<'ALL' | 'WT' | 'CVWA' | 'OKUSSA' | 'WK'>('ALL');
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [confirmDeleteArchive, setConfirmDeleteArchive] = useState<ArsipTutupBukuBulanan | null>(null);
  const [deletingArchive, setDeletingArchive] = useState(false);

  const loadListAndPreview = useCallback(
    async (targetBulan?: number, targetTahun?: number) => {
      setLoading(true);
      try {
        const listRes = await api.getTutupBukuList();
        setTodayWib(listRes.todayWib);
        setAvailableMonths(listRes.availableMonths);
        setArchives(listRes.archives);

        let defaultBulan = listRes.currentBulan;
        let defaultTahun = listRes.currentTahun;

        // Jika baru awal bulan (tgl 1–7) dan bulan sebelumnya belum ditutup,
        // otomatis arahkan default ke bulan sebelumnya agar tidak salah tutup buku bulan berjalan!
        if (targetBulan === undefined && selectedBulan === null) {
          const dayNum = Number(String(listRes.todayWib || '').split('/')[0]) || 0;
          if (dayNum >= 1 && dayNum <= 7) {
            const prevB = listRes.currentBulan === 1 ? 12 : listRes.currentBulan - 1;
            const prevT = listRes.currentBulan === 1 ? listRes.currentTahun - 1 : listRes.currentTahun;
            const prevKey = `${prevT}-${String(prevB).padStart(2, '0')}`;
            const prevEntry = listRes.availableMonths.find((m) => m.periodeKey === prevKey);
            if (prevEntry && !prevEntry.isClosed) {
              defaultBulan = prevB;
              defaultTahun = prevT;
            }
          }
        }

        const useBulan = targetBulan ?? selectedBulan ?? defaultBulan;
        const useTahun = targetTahun ?? selectedTahun ?? defaultTahun;
        setSelectedBulan(useBulan);
        setSelectedTahun(useTahun);

        const prevRes = await api.getTutupBukuPreview({ bulan: useBulan, tahun: useTahun });
        setPreviewData(prevRes);
        if (prevRes.savedArchive) {
          setDitutupOleh(prevRes.savedArchive.ditutupOleh || 'Admin / Kasir Utama');
          setCatatanTutupBuku(prevRes.savedArchive.catatanTutupBuku || '');
          setSudahStokOpname(prevRes.savedArchive.sudahStokOpname);
        } else {
          setCatatanTutupBuku('');
          setSudahStokOpname(prevRes.liveSnapshot.jumlahLogStokOpnameBulanIni > 0);
        }
      } catch (err: any) {
        setNotice({ type: 'error', text: err?.message || 'Gagal memuat data Tutup Buku Bulanan' });
      } finally {
        setLoading(false);
      }
    },
    [selectedBulan, selectedTahun]
  );

  useEffect(() => {
    void loadListAndPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeMonth = (val: string) => {
    const [thnStr, blnStr] = val.split('-');
    const thn = Number(thnStr);
    const bln = Number(blnStr);
    if (thn && bln) {
      setSelectedBulan(bln);
      setSelectedTahun(thn);
      setNotice(null);
      setConfirmCloseOpen(false);
      void loadListAndPreview(bln, thn);
    }
  };

  // Cek apakah bulan sebelumnya masih belum ditutup (sebagai peringatan keras di pop-up konfirmasi)
  const prevUnclosedMonth = useMemo(() => {
    if (!previewData) return null;
    const prevB = previewData.bulan === 1 ? 12 : previewData.bulan - 1;
    const prevT = previewData.bulan === 1 ? previewData.tahun - 1 : previewData.tahun;
    const prevKey = `${prevT}-${String(prevB).padStart(2, '0')}`;
    const found = availableMonths.find((m) => m.periodeKey === prevKey);
    if (found && !found.isClosed) return found;
    return null;
  }, [previewData, availableMonths]);

  // Gunakan liveSnapshot untuk bulan berjalan (agar perubahan stok opname langsung terbaca sebelum dikunci ulang),
  // dan gunakan savedArchive untuk bulan lampau yang sudah resmi ditutup.
  const activeSnapshot: ArsipTutupBukuBulanan | null = useMemo(() => {
    if (!previewData) return null;
    if (!previewData.isCurrentMonth && previewData.savedArchive) {
      return previewData.savedArchive;
    }
    return previewData.liveSnapshot;
  }, [previewData]);

  const handleSimpanTutupBuku = async () => {
    if (!previewData) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await api.simpanTutupBukuBulanan({
        bulan: previewData.bulan,
        tahun: previewData.tahun,
        ditutupOleh: ditutupOleh.trim() || 'Admin / Kasir Utama',
        catatanTutupBuku: catatanTutupBuku.trim(),
        sudahStokOpname,
      });
      setConfirmCloseOpen(false);
      setNotice({ type: 'success', text: res.message });
      await loadListAndPreview(previewData.bulan, previewData.tahun);
      onRefreshParent?.();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Gagal menyimpan tutup buku bulanan' });
    } finally {
      setSaving(false);
    }
  };

  const handleHapusTutupBuku = async () => {
    if (!confirmDeleteArchive) return;
    setDeletingArchive(true);
    setNotice(null);
    try {
      const res = await api.hapusTutupBukuBulanan(confirmDeleteArchive.periodeKey, {
        dihapusOleh: ditutupOleh.trim() || 'Admin / Kasir Utama',
        alasan: 'Pembatalan tutup buku oleh operator melalui menu Tutup Buku Bulanan',
      });
      setConfirmDeleteArchive(null);
      setNotice({ type: 'info', text: res.message });
      await loadListAndPreview(selectedBulan ?? undefined, selectedTahun ?? undefined);
      onRefreshParent?.();
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Gagal membatalkan tutup buku bulanan' });
    } finally {
      setDeletingArchive(false);
    }
  };

  const handleDownloadArsip = async (
    format: 'PDF' | 'EXCEL' | 'JSON',
    overrideBulan?: number,
    overrideTahun?: number,
    useSaved = true
  ) => {
    const b = overrideBulan ?? previewData?.bulan;
    const t = overrideTahun ?? previewData?.tahun;
    if (!b || !t) return;

    const keyTag = `${t}-${String(b).padStart(2, '0')}-${format}`;
    setDownloadingType(overrideBulan ? null : format);
    setDownloadingArchiveKey(overrideBulan ? keyTag : null);
    setNotice(null);
    try {
      const bundle = await api.getTutupBukuArsipLengkap({
        bulan: b,
        tahun: t,
        useSavedSnapshot: useSaved,
      });

      if (format === 'PDF') {
        const result = exportArsipTutupBukuToPdf(bundle, {
          namaStafKeuangan: bundle.snapshot.ditutupOleh || ditutupOleh,
        });
        setNotice({
          type: 'success',
          text: `Arsip PDF Lengkap ${bundle.snapshot.periodeLabel} berhasil diunduh: ${result.fileName} (${result.totalPages} halaman A4 · ${result.totalTransactions.toLocaleString('id-ID')} transaksi lengkap).`,
        });
      } else if (format === 'EXCEL') {
        const result = exportArsipTutupBukuToExcel(bundle);
        setNotice({
          type: 'success',
          text: `Arsip Excel Lengkap ${bundle.snapshot.periodeLabel} berhasil diunduh: ${result.fileName} (${result.sheetCount} sheet · ${result.totalTransactions.toLocaleString('id-ID')} transaksi).`,
        });
      } else {
        const safeSlug = bundle.snapshot.periodeLabel.replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '');
        const fileName = `ARSIP_TUTUP_BUKU_${safeSlug}_${bundle.snapshot.periodeKey}.json`;
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setNotice({
          type: 'success',
          text: `Cadangan JSON Lengkap ${bundle.snapshot.periodeLabel} berhasil diunduh (${fileName}).`,
        });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || `Gagal mengunduh arsip ${format}` });
    } finally {
      setDownloadingType(null);
      setDownloadingArchiveKey(null);
    }
  };

  const filteredProduk = useMemo(() => {
    const list = activeSnapshot?.modalPembukaStokBarang.rincianProduk || [];
    const q = produkSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (produkDivFilter !== 'ALL' && p.divisi !== produkDivFilter) return false;
      if (!q) return true;
      return (
        p.nama.toLowerCase().includes(q) ||
        p.kode.toLowerCase().includes(q) ||
        p.kategori.toLowerCase().includes(q)
      );
    });
  }, [activeSnapshot, produkSearch, produkDivFilter]);

  const currentSelectValue =
    selectedTahun && selectedBulan ? `${selectedTahun}-${String(selectedBulan).padStart(2, '0')}` : '';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2.5">
              <Archive className="w-6 h-6 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Tutup Buku &amp; Arsip Bulanan</span>
            </h1>
            {previewData?.isClosed ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-2.5 py-0.5 rounded-md">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Arsip Resmi Tersimpan</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 px-2.5 py-0.5 rounded-md">
                <Lock className="w-3.5 h-3.5" />
                <span>Siap Tutup Buku</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Arsipkan 100% pembukuan bulanan (cetak PDF multi-halaman &amp; Excel) dan kunci saldo akhir Kas, Stok HB, &amp; Stok Barang sebagai Modal Pembuka tanggal 1 bulan berikutnya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl px-3 py-2 text-xs shadow-2xs">
            <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <select
              value={currentSelectValue}
              onChange={(e) => handleChangeMonth(e.target.value)}
              className="bg-transparent font-bold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              {availableMonths.map((m) => (
                <option key={m.periodeKey} value={m.periodeKey} className="bg-white dark:bg-slate-900">
                  {m.label} {m.isClosed ? '✓ (Tertutup)' : ''}
                </option>
              ))}
            </select>
          </div>

          {onNavigateToAuditStok && (
            <button
              type="button"
              onClick={onNavigateToAuditStok}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/70 text-xs font-semibold transition-colors cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Input Stok Opname</span>
            </button>
          )}

          {onNavigateToBillboard && (
            <button
              type="button"
              onClick={onNavigateToBillboard}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Tv className="w-4 h-4 text-emerald-400" />
              <span>Layar Monitor</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadListAndPreview(selectedBulan ?? undefined, selectedTahun ?? undefined)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-start gap-2.5 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
              : notice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
              : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/70 text-sky-900 dark:text-sky-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          )}
          <span className="leading-relaxed">{notice.text}</span>
        </div>
      )}

      {/* Non-Destructive Safety & Month Rollover Info Banner */}
      {activeSnapshot && (
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 sm:p-5 border border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-8 space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Fitur Arsip Non-Destruktif · Pembuka Buku {activeSnapshot.tanggalPembukaBerikutnya}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              Tutup buku <strong>tidak menghapus atau mereset data transaksi lama</strong>. Pada tanggal{' '}
              <strong className="text-emerald-300">{activeSnapshot.tanggalPembukaBerikutnya}</strong>, Layar Monitor &amp;
              rekap transaksi bulanan <strong>{activeSnapshot.periodeBerikutnyaLabel}</strong> otomatis dimulai dari{' '}
              <strong className="text-amber-300">Rp 0</strong>, sedangkan seluruh{' '}
              <strong>Kas Perusahaan, Stok &amp; Modal Hasil Bumi, serta Stok Barang Toko</strong> otomatis menjadi{' '}
              <strong>Catatan Modal Pembuka {activeSnapshot.periodeBerikutnyaLabel}</strong>.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-2">
            <button
              type="button"
              disabled={downloadingType !== null}
              onClick={() =>
                void handleDownloadArsip('PDF', previewData?.bulan, previewData?.tahun, !previewData?.isCurrentMonth)
              }
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>
                {downloadingType === 'PDF'
                  ? 'Menyusun PDF Lengkap...'
                  : `Unduh Arsip Lengkap ${activeSnapshot.periodeLabel} (PDF)`}
              </span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={downloadingType !== null}
                onClick={() =>
                  void handleDownloadArsip('EXCEL', previewData?.bulan, previewData?.tahun, !previewData?.isCurrentMonth)
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>{downloadingType === 'EXCEL' ? 'Proses...' : 'Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                disabled={downloadingType !== null}
                onClick={() =>
                  void handleDownloadArsip('JSON', previewData?.bulan, previewData?.tahun, !previewData?.isCurrentMonth)
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <FileJson className="w-3.5 h-3.5 text-sky-400" />
                <span>{downloadingType === 'JSON' ? 'Proses...' : 'JSON Arsip'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Opening Capital from Previous Month Banner (misal saat membuka Desember 2026) */}
      {previewData?.modalPembukaDariBulanLalu && (
        <div className="bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
              <BookOpenCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                Catatan Modal Pembuka {activeSnapshot?.periodeLabel} (Dari Tutup Buku Resmi{' '}
                {previewData.modalPembukaDariBulanLalu.periodeLabel} · {previewData.modalPembukaDariBulanLalu.tanggalTutupBuku})
              </span>
            </div>
            <span className="font-mono text-xs font-bold text-emerald-800 dark:text-emerald-300">
              Total Modal Kerja Awal: {formatRupiah(previewData.modalPembukaDariBulanLalu.ringkasanModalBaru.totalModalKerjaPembuka)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-white/90 dark:bg-slate-900/80 rounded-lg px-3 py-2 border border-emerald-200/70 dark:border-emerald-800/60">
              <div className="text-[10px] text-slate-500">Modal Kas Awal</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {formatRupiah(previewData.modalPembukaDariBulanLalu.ringkasanModalBaru.totalKasPerusahaan)}
              </div>
            </div>
            <div className="bg-white/90 dark:bg-slate-900/80 rounded-lg px-3 py-2 border border-emerald-200/70 dark:border-emerald-800/60">
              <div className="text-[10px] text-slate-500">Modal HB Awal</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {formatRupiah(previewData.modalPembukaDariBulanLalu.ringkasanModalBaru.totalModalHasilBumi)}
              </div>
            </div>
            <div className="bg-white/90 dark:bg-slate-900/80 rounded-lg px-3 py-2 border border-emerald-200/70 dark:border-emerald-800/60">
              <div className="text-[10px] text-slate-500">Modal Stok Toko Awal</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {formatRupiah(previewData.modalPembukaDariBulanLalu.ringkasanModalBaru.totalModalStokBarang)}
              </div>
            </div>
            <div className="bg-white/90 dark:bg-slate-900/80 rounded-lg px-3 py-2 border border-emerald-200/70 dark:border-emerald-800/60">
              <div className="text-[10px] text-slate-500">Nota Suplayer Awal</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {formatRupiah(previewData.modalPembukaDariBulanLalu.ringkasanModalBaru.notaSuplayer)}
              </div>
            </div>
          </div>
        </div>
      )}

      {loading && !activeSnapshot ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-10 text-center text-sm text-slate-400">
          Menyusun rekap pembukuan dan posisi aset akhir bulan...
        </div>
      ) : activeSnapshot ? (
        <>
          {/* 4 KPI Cards — Modal Pembuka Bulan Berikutnya */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
                <span className="text-xs font-semibold">Total Kas Perusahaan</span>
                <Landmark className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate"
                title={formatRupiah(activeSnapshot.ringkasanModalBaru.totalKasPerusahaan)}
              >
                {formatRupiah(activeSnapshot.ringkasanModalBaru.totalKasPerusahaan)}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 flex justify-between">
                <span>Kas: {formatRupiahSingkat(activeSnapshot.modalPembukaKas.saldoKasTunai)}</span>
                <span>Bank: {formatRupiahSingkat(activeSnapshot.modalPembukaKas.saldoBankPerusahaan)}</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
                <span className="text-xs font-semibold">Stok &amp; Modal Hasil Bumi</span>
                <Wheat className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate"
                title={formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalHasilBumi)}
              >
                {formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalHasilBumi)}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 flex justify-between">
                <span>Ready: {qtyFmt(activeSnapshot.modalPembukaHasilBumi.totalStokReadyKg)} Kg</span>
                <span>{activeSnapshot.modalPembukaHasilBumi.rincianKomoditas.length} Komoditas</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
                <span className="text-xs font-semibold">Stok &amp; Modal Barang Toko</span>
                <Package className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              </div>
              <div
                className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 truncate"
                title={formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalStokBarang)}
              >
                {formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalStokBarang)}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 flex justify-between">
                <span>{activeSnapshot.modalPembukaStokBarang.totalItemAktif} Produk Fisik</span>
                <span>Jual Est: {formatRupiahSingkat(activeSnapshot.modalPembukaStokBarang.totalNilaiJualBarang)}</span>
              </div>
            </div>

            <div className="bg-emerald-950 text-white rounded-2xl border border-emerald-800 p-4 shadow-2xs">
              <div className="flex items-center justify-between text-emerald-300 mb-2">
                <span className="text-xs font-semibold">Modal Baru {activeSnapshot.tanggalPembukaBerikutnya}</span>
                <Wallet className="w-4 h-4 text-emerald-400" />
              </div>
              <div
                className="text-xl font-bold font-mono tabular-nums text-white truncate"
                title={formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalKerjaPembuka)}
              >
                {formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalKerjaPembuka)}
              </div>
              <div className="mt-2 pt-2 border-t border-emerald-800/80 text-[11px] text-emerald-200 flex justify-between">
                <span>Nota Sup: {formatRupiahSingkat(activeSnapshot.ringkasanModalBaru.notaSuplayer)}</span>
                <span>{activeSnapshot.totalTransaksiBulanIni.toLocaleString('id-ID')} Trx</span>
              </div>
            </div>
          </div>

          {/* Form Kunci / Simpan Tutup Buku Bulanan */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-5 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    Pengesahan &amp; Penguncian Tutup Buku {activeSnapshot.periodeLabel} → Pembuka{' '}
                    {activeSnapshot.periodeBerikutnyaLabel}
                  </span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lakukan setelah selesai input Stok Opname Barang Penjualan. Jika ada tambahan opname malam ini, tombol dapat diklik ulang untuk memperbarui snapshot arsip.
                </p>
              </div>
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Hari ini (WIB): <strong className="text-slate-800 dark:text-slate-200">{todayWib}</strong>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Penanggung Jawab / Kasir
                </label>
                <input
                  type="text"
                  value={ditutupOleh}
                  onChange={(e) => setDitutupOleh(e.target.value)}
                  placeholder="Admin / Kasir Utama"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Catatan Tutup Buku &amp; Stok Opname (Opsional)
                </label>
                <input
                  type="text"
                  value={catatanTutupBuku}
                  onChange={(e) => setCatatanTutupBuku(e.target.value)}
                  placeholder="Misal: Stok opname akhir November selesai, siap pembuka buku 1 Desember 2026"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="md:col-span-4 flex flex-col gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sudahStokOpname}
                    onChange={(e) => setSudahStokOpname(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    Stok opname barang sudah dicek ({activeSnapshot.jumlahLogStokOpnameBulanIni} log tercatat)
                  </span>
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmCloseOpen(true)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <BookOpenCheck className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Menyimpan Arsip & Sinkron Cloud...'
                      : previewData?.isClosed
                      ? `Perbarui Arsip Tutup Buku ${activeSnapshot.periodeLabel}`
                      : `Simpan & Kunci Tutup Buku ${activeSnapshot.periodeLabel}`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {previewData?.savedArchive && (
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Terakhir dikunci pada <strong>{previewData.savedArchive.tanggalTutupBuku}</strong> pukul{' '}
                  <strong>{previewData.savedArchive.jamTutupBuku} WIB</strong> oleh{' '}
                  <strong>{previewData.savedArchive.ditutupOleh}</strong> · Tersimpan permanen &amp; tersinkron Cloud.
                </span>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold">ID: {previewData.savedArchive.id}</span>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteArchive(previewData.savedArchive)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-semibold transition-colors cursor-pointer"
                    title={`Batalkan tutup buku ${previewData.savedArchive.periodeLabel}`}
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Batalkan Tutup Buku</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Preview Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700/80 pb-2">
            {(
              [
                { id: 'ringkasan', label: 'Ringkasan, Divisi & Kas', icon: Building2 },
                { id: 'hasil-bumi', label: `Stok & Modal HB (${activeSnapshot.modalPembukaHasilBumi.rincianKomoditas.length})`, icon: Wheat },
                { id: 'stok-barang', label: `Stok Barang Opname (${activeSnapshot.modalPembukaStokBarang.totalItemAktif})`, icon: Package },
                { id: 'piutang-mitra', label: `Piutang Buyer & Mitra (${activeSnapshot.modalPembukaPiutangHutang.rincianMitra.length})`, icon: Users },
                { id: 'riwayat-arsip', label: `Riwayat Arsip Tersimpan (${archives.length})`, icon: Archive },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-emerald-700'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUBTAB 1: RINGKASAN, DIVISI & KAS */}
          {activeSubTab === 'ringkasan' && (
            <div className="space-y-5">
              {/* Divisi Performance Table */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                    Rekap Performa Divisi — {activeSnapshot.periodeLabel}
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    Total Keluar Gaji + Biaya: {formatRupiah(activeSnapshot.totalKeluarGabungan)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 uppercase text-[10px] border-b border-slate-200 dark:border-slate-700/80">
                      <tr>
                        <th className="py-2.5 px-4 text-left">Divisi</th>
                        <th className="py-2.5 px-4 text-right">Uang Masuk (IN)</th>
                        <th className="py-2.5 px-4 text-right">Uang Keluar (OUT)</th>
                        <th className="py-2.5 px-4 text-right">Nilai Barang Akhir</th>
                        <th className="py-2.5 px-4 text-right">Laba / Rugi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {activeSnapshot.rekapDivisi.items.map((d) => (
                        <tr key={d.idDivisi} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="py-2.5 px-4 font-sans font-semibold text-slate-800 dark:text-slate-100">
                            <span className="font-mono text-[10px] text-slate-500 mr-2">{d.kodeSingkat}</span>
                            {d.nama}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-900 dark:text-slate-100">
                            {formatRupiah(d.inNominal)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">
                            {formatRupiah(d.outNominal)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-700 dark:text-slate-300">
                            {d.barangNominal > 0 ? formatRupiah(d.barangNominal) : '-'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-bold ${
                              d.labaRugi < 0
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatRupiah(d.labaRugi)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-slate-100 border-t-2 border-slate-300 dark:border-slate-700">
                      <tr>
                        <td className="py-2.5 px-4 font-sans">TOTAL KONSOLIDASI</td>
                        <td className="py-2.5 px-4 text-right">{formatRupiah(activeSnapshot.rekapDivisi.totalIn)}</td>
                        <td className="py-2.5 px-4 text-right">{formatRupiah(activeSnapshot.rekapDivisi.totalOut)}</td>
                        <td className="py-2.5 px-4 text-right">{formatRupiah(activeSnapshot.rekapDivisi.totalBarang)}</td>
                        <td className="py-2.5 px-4 text-right">{formatRupiah(activeSnapshot.rekapDivisi.totalLabaRugi)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Kas & Bank + Ringkasan Transaksi */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex justify-between items-center">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Posisi Akhir Kas &amp; Bank Perusahaan
                    </h3>
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(activeSnapshot.modalPembukaKas.totalKasPerusahaan)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeSnapshot.modalPembukaKas.rincianRekening
                          .filter((r) => r.kategori === 'PERUSAHAAN')
                          .map((r) => (
                            <tr key={r.kode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                              <td className="py-2 px-4 font-mono font-bold text-slate-700 dark:text-slate-200">
                                {r.kode}
                              </td>
                              <td className="py-2 px-3 text-slate-800 dark:text-slate-100">{r.nama}</td>
                              <td className="py-2 px-4 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                                {formatRupiah(r.saldoAkhir)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex justify-between items-center">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Ringkasan Transaksi Diarsipkan ({activeSnapshot.totalTransaksiBulanIni.toLocaleString('id-ID')} trx)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeSnapshot.ringkasanPerKategori.length === 0 ? (
                          <tr>
                            <td className="py-6 px-4 text-center text-slate-400 italic">
                              Belum ada transaksi tercatat pada periode {activeSnapshot.periodeLabel}.
                            </td>
                          </tr>
                        ) : (
                          activeSnapshot.ringkasanPerKategori.map((k) => (
                            <tr key={k.kategori} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                              <td className="py-2 px-4 font-medium text-slate-800 dark:text-slate-100">{k.label}</td>
                              <td className="py-2 px-2 text-right font-mono text-slate-500">
                                {k.jumlahTrx.toLocaleString('id-ID')} trx
                              </td>
                              <td className="py-2 px-4 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {formatRupiah(k.totalNominal)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 2: STOK & MODAL HASIL BUMI */}
          {activeSubTab === 'hasil-bumi' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap justify-between items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Stok &amp; Modal Hasil Bumi Gudang (Modal Pembuka {activeSnapshot.periodeBerikutnyaLabel})
                </h3>
                <span className="font-mono text-xs font-bold text-amber-800 dark:text-amber-300">
                  Total Ready: {qtyFmt(activeSnapshot.modalPembukaHasilBumi.totalStokReadyKg)} Kg · Modal:{' '}
                  {formatRupiah(activeSnapshot.modalPembukaHasilBumi.totalNilaiModalHb)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 uppercase text-[10px] border-b border-slate-200 dark:border-slate-700/80">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Komoditas</th>
                      <th className="py-2.5 px-3 text-right">Awal (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Masuk Beli (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Terjual (Kg)</th>
                      <th className="py-2.5 px-3 text-right">Omzet Jual</th>
                      <th className="py-2.5 px-3 text-right">Ready Akhir</th>
                      <th className="py-2.5 px-3 text-right">Modal/Kg</th>
                      <th className="py-2.5 px-3 text-right">Nilai Modal Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {activeSnapshot.modalPembukaHasilBumi.rincianKomoditas.map((k) => (
                      <tr key={k.kode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">{k.kode}</span>
                          {k.nama}
                        </td>
                        <td className="py-2.5 px-3 text-right">{qtyFmt(k.stokAwalBulanKg)}</td>
                        <td className="py-2.5 px-3 text-right text-amber-700 dark:text-amber-300">
                          +{qtyFmt(k.masukBulanIniKg)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-sky-700 dark:text-sky-300">
                          {qtyFmt(k.terjualBulanIniKg)}
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatRupiah(k.terjualBulanIniOmzet)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {qtyFmt(k.stokAkhirReadyKg)} {k.satuan}
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatRupiah(k.rataRataModalPerKg)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                          {formatRupiah(k.nilaiModalAkhir)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUBTAB 3: STOK BARANG OPNAME */}
          {activeSubTab === 'stok-barang' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                    Daftar Stok Barang Toko Pasca Stok Opname ({filteredProduk.length} item)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Total Modal: <strong>{formatRupiah(activeSnapshot.modalPembukaStokBarang.totalNilaiModalBarang)}</strong> ·
                    Nilai Jual Est: <strong>{formatRupiah(activeSnapshot.modalPembukaStokBarang.totalNilaiJualBarang)}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={produkDivFilter}
                    onChange={(e) => setProdukDivFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                  >
                    <option value="ALL">Semua Divisi</option>
                    <option value="CVWA">CV WA</option>
                    <option value="WT">Wijaya Transport</option>
                    <option value="OKUSSA">Okussa</option>
                    <option value="WK">Wijaya Karya</option>
                  </select>
                  <input
                    type="text"
                    value={produkSearch}
                    onChange={(e) => setProdukSearch(e.target.value)}
                    placeholder="Cari produk / kategori..."
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-48 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase text-[10px] border-b border-slate-200 dark:border-slate-700/80">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Kode &amp; Produk</th>
                      <th className="py-2.5 px-3 text-left">Kategori</th>
                      <th className="py-2.5 px-3 text-center">Divisi</th>
                      <th className="py-2.5 px-3 text-right">Stok Akhir</th>
                      <th className="py-2.5 px-3 text-right">Harga Modal</th>
                      <th className="py-2.5 px-3 text-right">Total Nilai Modal</th>
                      <th className="py-2.5 px-3 text-right">Total Nilai Jual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {filteredProduk.map((p) => (
                      <tr key={p.kode} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-slate-100">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">{p.kode}</span>
                          {p.nama}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-300">{p.kategori}</td>
                        <td className="py-2 px-3 text-center font-sans text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {p.divisi}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-slate-100">
                          {qtyFmt(p.stokAkhir)} <span className="text-[10px] text-slate-400 font-normal">{p.satuan}</span>
                        </td>
                        <td className="py-2 px-3 text-right">{formatRupiah(p.hargaBeli)}</td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(p.nilaiModal)}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-300">
                          {formatRupiah(p.nilaiJual)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUBTAB 4: PIUTANG BUYER & MITRA */}
          {activeSubTab === 'piutang-mitra' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-200 dark:border-amber-800/70 p-4">
                  <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">Piutang Mitra Buyer (Hasil Bumi)</div>
                  <div className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {formatRupiah(activeSnapshot.modalPembukaPiutangHutang.totalPiutangBuyer)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700/80 p-4">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">Piutang Mitra Tani &amp; Non-Buyer</div>
                  <div className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {formatRupiah(activeSnapshot.modalPembukaPiutangHutang.totalPiutangNonBuyer)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-sky-200 dark:border-sky-800/70 p-4">
                  <div className="text-xs font-semibold text-sky-800 dark:text-sky-300">Total Saldo Titipan Mitra (TIT01)</div>
                  <div className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {formatRupiah(activeSnapshot.modalPembukaPiutangHutang.totalHutangTitipanMitra)}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
                <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase text-[10px] border-b border-slate-200 dark:border-slate-700/80">
                      <tr>
                        <th className="py-2.5 px-4 text-left">Nama Mitra</th>
                        <th className="py-2.5 px-3 text-left">Peran</th>
                        <th className="py-2.5 px-3 text-right">Piutang Kotor</th>
                        <th className="py-2.5 px-3 text-right">Saldo Titipan</th>
                        <th className="py-2.5 px-4 text-right">Piutang Bersih</th>
                        <th className="py-2.5 px-4 text-right">Titipan Bersih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {activeSnapshot.modalPembukaPiutangHutang.rincianMitra.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                          <td className="py-2 px-4 font-sans font-semibold text-slate-900 dark:text-slate-100">
                            {m.nama} <span className="font-mono text-[10px] text-slate-400">({m.kode})</span>
                          </td>
                          <td className="py-2 px-3 font-sans">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                m.isBuyer
                                  ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {m.isBuyer ? 'MITRA BUYER' : m.role}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">{m.piutangKotor > 0 ? formatRupiah(m.piutangKotor) : '-'}</td>
                          <td className="py-2 px-3 text-right">{m.saldoTitipan > 0 ? formatRupiah(m.saldoTitipan) : '-'}</td>
                          <td className="py-2 px-4 text-right font-bold text-amber-700 dark:text-amber-300">
                            {m.piutangBersih > 0 ? formatRupiah(m.piutangBersih) : '-'}
                          </td>
                          <td className="py-2 px-4 text-right font-bold text-sky-700 dark:text-sky-300">
                            {m.titipanBersih > 0 ? formatRupiah(m.titipanBersih) : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SUBTAB 5: RIWAYAT ARSIP BULANAN TERSIMPAN */}
          {activeSubTab === 'riwayat-arsip' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700/80">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                  Daftar Arsip Tutup Buku Bulanan Resmi Tersimpan
                </h3>
              </div>
              {archives.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada arsip tutup buku bulanan yang dikunci. Klik tombol{' '}
                  <strong>Simpan &amp; Kunci Tutup Buku</strong> di atas setelah selesai input stok opname.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {archives.map((arc) => {
                    const pdfBusy = downloadingArchiveKey === `${arc.periodeKey}-PDF`;
                    const xlBusy = downloadingArchiveKey === `${arc.periodeKey}-EXCEL`;
                    return (
                      <div
                        key={arc.id}
                        className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                              {arc.periodeLabel}
                            </span>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold">
                              {arc.id}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Ditutup {arc.tanggalTutupBuku} {arc.jamTutupBuku} WIB oleh {arc.ditutupOleh}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                            <span>Kas: {formatRupiah(arc.ringkasanModalBaru.totalKasPerusahaan)}</span>
                            <span>Modal HB: {formatRupiah(arc.ringkasanModalBaru.totalModalHasilBumi)}</span>
                            <span>Stok Toko: {formatRupiah(arc.ringkasanModalBaru.totalModalStokBarang)}</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              Modal Pembuka {arc.periodeBerikutnyaLabel}:{' '}
                              {formatRupiah(arc.ringkasanModalBaru.totalModalKerjaPembuka)}
                            </span>
                          </div>
                          {arc.catatanTutupBuku && (
                            <p className="text-[11px] text-slate-500 italic">{arc.catatanTutupBuku}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={pdfBusy || xlBusy}
                            onClick={() => void handleDownloadArsip('PDF', arc.bulan, arc.tahun, true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{pdfBusy ? 'Menyusun...' : 'Unduh PDF Lengkap'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={pdfBusy || xlBusy}
                            onClick={() => void handleDownloadArsip('EXCEL', arc.bulan, arc.tahun, true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>{xlBusy ? '...' : 'Excel'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteArchive(arc)}
                            className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 text-xs font-semibold transition-colors cursor-pointer"
                            title={`Batalkan tutup buku ${arc.periodeLabel}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Batalkan</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* ================================================================= */}
      {/* POP-UP KONFIRMASI PENGESAHAN TUTUP BUKU BULANAN                   */}
      {/* ================================================================= */}
      {confirmCloseOpen && activeSnapshot && previewData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-konfirmasi-tutup-buku-title"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h3 id="modal-konfirmasi-tutup-buku-title" className="text-sm font-bold tracking-tight">
                    Konfirmasi {previewData.isClosed ? 'Pembaruan' : 'Pengesahan'} Tutup Buku Bulanan
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Pastikan periode bulan yang dipilih sudah benar sebelum mengunci arsip.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmCloseOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Tutup pop-up"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Target Month Highlight */}
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 p-3.5 text-center">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Periode yang Akan Ditutup
                </div>
                <div className="text-xl font-extrabold text-emerald-950 dark:text-emerald-100 mt-0.5">
                  {activeSnapshot.periodeLabel}
                </div>
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-1">
                  Menjadi Modal Pembuka resmi tanggal <strong>{activeSnapshot.tanggalPembukaBerikutnya}</strong> (
                  {activeSnapshot.periodeBerikutnyaLabel})
                </div>
              </div>

              {/* Peringatan Keras Jika Memilih Bulan Berjalan atau Bulan Lalu Belum Ditutup */}
              {(previewData.isCurrentMonth || prevUnclosedMonth) && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400 dark:border-amber-600 p-3.5 space-y-2">
                  <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-200">
                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed space-y-1">
                      <div className="font-extrabold uppercase tracking-wide text-amber-900 dark:text-amber-300">
                        Periksa Kembali Bulan yang Dipilih!
                      </div>
                      {previewData.isCurrentMonth && (
                        <p>
                          Saat ini tanggal <strong>{todayWib}</strong> — periode{' '}
                          <strong>{activeSnapshot.periodeLabel}</strong> masih merupakan{' '}
                          <strong>bulan berjalan</strong> ({activeSnapshot.totalTransaksiBulanIni.toLocaleString('id-ID')}{' '}
                          transaksi tercatat).
                        </p>
                      )}
                      {prevUnclosedMonth && (
                        <p>
                          Bulan sebelumnya yaitu <strong>{prevUnclosedMonth.label}</strong> masih{' '}
                          <strong>BELUM ditutup</strong>. Apakah Anda sebenarnya ingin menutup buku{' '}
                          <strong>{prevUnclosedMonth.label}</strong>?
                        </p>
                      )}
                    </div>
                  </div>
                  {prevUnclosedMonth && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setConfirmCloseOpen(false);
                        handleChangeMonth(prevUnclosedMonth.periodeKey);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      Pindah ke Bulan {prevUnclosedMonth.label} Sekarang
                    </button>
                  )}
                </div>
              )}

              {/* Ringkasan Angka yang Akan Dikunci */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="px-3.5 py-2 flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400">Total Transaksi Diarsipkan</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {activeSnapshot.totalTransaksiBulanIni.toLocaleString('id-ID')} Transaksi
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400">Total Kas Perusahaan</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {formatRupiah(activeSnapshot.ringkasanModalBaru.totalKasPerusahaan)}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400">Modal Hasil Bumi + Stok Barang</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {formatRupiah(activeSnapshot.ringkasanModalBaru.totalNilaiBarangKeseluruhan)}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between items-center bg-slate-50 dark:bg-slate-800/60">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Modal Kerja Pembuka {activeSnapshot.periodeBerikutnyaLabel}
                  </span>
                  <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(activeSnapshot.ringkasanModalBaru.totalModalKerjaPembuka)}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between items-center">
                  <span className="text-slate-500 dark:text-slate-400">Penanggung Jawab</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {ditutupOleh.trim() || 'Admin / Kasir Utama'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmCloseOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Batal (Cek Ulang)
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSimpanTutupBuku()}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <BookOpenCheck className="w-4 h-4" />
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : `Ya, Sahkan Tutup Buku ${activeSnapshot.periodeLabel}`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* POP-UP KONFIRMASI BATALKAN / HAPUS TUTUP BUKU                     */}
      {/* ================================================================= */}
      {confirmDeleteArchive && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-batalkan-tutup-buku-title"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trash2 className="w-5 h-5 shrink-0" />
                <div>
                  <h3 id="modal-batalkan-tutup-buku-title" className="text-sm font-bold">
                    Batalkan Tutup Buku {confirmDeleteArchive.periodeLabel}?
                  </h3>
                  <p className="text-[11px] text-rose-100">ID Arsip: {confirmDeleteArchive.id}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingArchive}
                onClick={() => setConfirmDeleteArchive(null)}
                className="p-1.5 rounded-lg text-rose-200 hover:text-white hover:bg-rose-800 transition-colors cursor-pointer"
                aria-label="Tutup pop-up"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p className="leading-relaxed">
                Arsip tutup buku untuk periode <strong>{confirmDeleteArchive.periodeLabel}</strong> akan dihapus sehingga
                periode tersebut kembali terbuka dan belum terkunci.
              </p>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-[11px] text-slate-600 dark:text-slate-300">
                <strong>Aman &amp; Non-Destruktif:</strong> Pembatalan ini <strong>tidak menghapus</strong> transaksi,
                saldo rekening, stok hasil bumi, maupun stok barang apa pun.
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={deletingArchive}
                  onClick={() => setConfirmDeleteArchive(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold transition-colors cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  disabled={deletingArchive}
                  onClick={() => void handleHapusTutupBuku()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold transition-colors cursor-pointer"
                >
                  {deletingArchive ? 'Membatalkan...' : `Ya, Batalkan ${confirmDeleteArchive.periodeLabel}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
