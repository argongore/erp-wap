import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Search,
  Wheat,
  HandCoins,
  ArrowRightLeft,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Scale,
  RefreshCw,
  FileText,
  Zap,
  Trash2,
  Database,
  Building2,
  RotateCcw,
  Camera,
  Lock,
  Unlock,
  LayoutList,
  FileDown,
  Printer,
  Store,
  Flag,
  Play,
  ListChecks,
  Clock,
  Bookmark,
  ArrowLeft,
  X,
  FileSpreadsheet,
} from 'lucide-react';
import {
  CanonicalRoleMitra,
  DAFTAR_ROLE_MITRA,
  FullErpModularDataset,
  getRoleMitraLabel,
  Mitra,
  normalizeRoleMitra,
  RekapMasterMitraSummary,
  RekapMitraItem,
  Rekening,
  RekeningKoranCheckState,
  RoleMitra,
} from '../../server/types.ts';
import { sortMitraAlphabetically } from '../../utils/mitraSort.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { InputNotaLaluModal } from '../common/InputNotaLaluModal.tsx';
import { ModalPinjamUangMitra } from '../common/ModalPinjamUangMitra.tsx';
import { ModalBersihkanNotaLalu } from '../common/ModalBersihkanNotaLalu.tsx';
import { ModalTransaksiAnakPerusahaan } from '../common/ModalTransaksiAnakPerusahaan.tsx';
import { ModalKliringSilangMitra } from '../common/ModalKliringSilangMitra.tsx';
import { PrintReceiptModal, ReceiptData } from '../common/PrintReceiptModal.tsx';
import {
  buildThermalReceiptDaftarPiutangHutang,
  buildThermalReceiptPiutangHutangMitra,
} from '../../utils/thermalPiutangHutangReceipt.ts';
import { findSimilarMitra, useFuzzyMitraMatches } from '../../utils/nameSimilarity.ts';
import { FuzzyNameWarningCard } from '../common/FuzzyNameWarningCard.tsx';
import {
  KaryawanAvatar,
  ModalPreviewFotoKaryawan,
  compressFotoProfilImage,
} from '../karyawan/ModalProfilKaryawan.tsx';
import {
  RekapMitraPosisiUangSection,
  KhususNotaNgunciSection,
  ModalToggleNotaNgunci,
} from './RekapKhususMitraNgunciSection.tsx';
import { exportRekeningKoranToPdf } from '../../utils/exportRekeningKoranPdf.ts';
import {
  CetakListMitraModal,
  InitialCetakMitraPreset,
} from './CetakListMitraModal.tsx';
import {
  computeMitraPrintRow,
  exportListMitraToExcel,
  exportListMitraToPdf,
  ListMitraPrintFilter,
} from '../../utils/exportListMitraPdf.ts';
import { RekeningKoranMitraView } from '../laporan/RekeningKoranMitraView.tsx';

interface Props {
  mitraList: Mitra[];
  rekeningList?: Rekening[];
  fullErpData?: FullErpModularDataset;
  onRefresh: () => void;
  onOpenStatement: (idMitra: string) => void;
  onNavigateToBayarGaji?: (idKaryawan?: string) => void;
  onOpenDuplicateMerger?: () => void;
  onSuccessReceipt?: (receipt: ReceiptData) => void;
}

type FilterTab =
  | 'ALL'
  | CanonicalRoleMitra
  | 'HUTANG_TITIP'
  | 'BON_AKTIF'
  | 'SIAP_KLIRING'
  | 'NOTA_NGUNCI'
  | 'BELUM_DICEK_RK'
  | 'PENDING_RK'
  | 'SUDAH_DICEK_RK';
type MasterMitraViewMode = 'BUKU_OPERASIONAL' | 'REKAP_UANG_KITA' | 'KHUSUS_NOTA_NGUNCI';

export const MasterMitraView: React.FC<Props> = ({
  mitraList,
  rekeningList = [],
  fullErpData,
  onRefresh,
  onOpenStatement,
  onNavigateToBayarGaji,
  onOpenDuplicateMerger,
  onSuccessReceipt,
}) => {
  const [rekapData, setRekapData] = useState<RekapMasterMitraSummary | null>(null);
  const [loadingRekap, setLoadingRekap] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [viewModeMaster, setViewModeMaster] = useState<MasterMitraViewMode>('BUKU_OPERASIONAL');
  const [rkCheckState, setRkCheckState] = useState<RekeningKoranCheckState | null>(null);
  const [togglingCheckMitraId, setTogglingCheckMitraId] = useState<string | null>(null);
  const [popupStatementMitraId, setPopupStatementMitraId] = useState<string | null>(null);
  const [confirmResetCycleOpen, setConfirmResetCycleOpen] = useState(false);
  const [resetCycleBusy, setResetCycleBusy] = useState(false);

  // Supabase sync state
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [supabaseFeedback, setSupabaseFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMitra, setEditingMitra] = useState<Mitra | null>(null);
  const [notaLaluModalOpen, setNotaLaluModalOpen] = useState(false);
  const [notaLaluSelectedMitraId, setNotaLaluSelectedMitraId] = useState<string | undefined>(undefined);
  const [notaLaluDefaultNgunci, setNotaLaluDefaultNgunci] = useState<boolean>(false);
  const [bersihkanNotaModalOpen, setBersihkanNotaModalOpen] = useState(false);
  const [pinjamUangModalOpen, setPinjamUangModalOpen] = useState(false);
  const [pinjamUangSelectedMitraId, setPinjamUangSelectedMitraId] = useState<string | undefined>(undefined);
  const [anakPerusahaanRekKode, setAnakPerusahaanRekKode] = useState<string | null>(null);
  const [kliringTargetMitra, setKliringTargetMitra] = useState<RekapMitraItem | null>(null);
  const [cetakListModalOpen, setCetakListModalOpen] = useState(false);
  const [cetakListPreset, setCetakListPreset] = useState<InitialCetakMitraPreset>('ALL_ACTIVE');

  // Form State
  const [formKode, setFormKode] = useState('');
  const [formNama, setFormNama] = useState('');
  const [formRole, setFormRole] = useState<RoleMitra>('SUPPLIER_CUSTOMER');
  const [formTelepon, setFormTelepon] = useState('');
  const [formAlamat, setFormAlamat] = useState('');
  const [formCatatan, setFormCatatan] = useState('');
  const [formFotoUrl, setFormFotoUrl] = useState('');
  const [previewFotoMitra, setPreviewFotoMitra] = useState<{
    nama: string;
    roleLabel?: string;
    fotoUrl: string;
  } | null>(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dismissedAddWarning, setDismissedAddWarning] = useState<string>('');

  // Reset Saldo, Delete Mitra, & Toggle Nota Ngunci states
  const [resetTargetMitra, setResetTargetMitra] = useState<RekapMitraItem | null>(null);
  const [deleteTargetMitra, setDeleteTargetMitra] = useState<RekapMitraItem | null>(null);
  const [showResetGlobalModal, setShowResetGlobalModal] = useState(false);
  const [resetGlobalMode, setResetGlobalMode] = useState<'SEMUA_SISTEM' | 'HANYA_MITRA'>('SEMUA_SISTEM');
  const [toggleNgunciTarget, setToggleNgunciTarget] = useState<{
    idMitra: string;
    namaMitra: string;
    idNota?: string;
    noNota?: string;
    nominal: number;
    targetNgunci: boolean;
    currentCatatan?: string;
  } | null>(null);
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [actionErrorMsg, setActionErrorMsg] = useState('');

  // Non-blocking fuzzy name matching & duplicate prevention (lag-free typing)
  const similarMitrasInAdd = useFuzzyMitraMatches(formNama, mitraList);

  const isCurrentAddWarningDismissed =
    dismissedAddWarning.length > 0 &&
    dismissedAddWarning.toLowerCase() === formNama.trim().toLowerCase();

  // Pintasan Download PDF & Cetak Thermal Rekening Koran Langsung
  const [downloadingPdfMitraId, setDownloadingPdfMitraId] = useState<string | null>(null);
  const [downloadingFilteredPdf, setDownloadingFilteredPdf] = useState(false);
  const [printingThermalMitraId, setPrintingThermalMitraId] = useState<string | null>(null);
  const [thermalReceipt, setThermalReceipt] = useState<ReceiptData | null>(null);

  const handleDirectPrintThermalMitra = async (mitraId: string, mitraNama: string) => {
    setPrintingThermalMitraId(mitraId);
    setErrorMsg('');
    try {
      const statement = await api.getRekeningKoranMitra(mitraId);
      if (!statement) {
        throw new Error('Data piutang/hutang mitra tidak ditemukan');
      }
      setThermalReceipt(
        buildThermalReceiptPiutangHutangMitra(statement, {
          scope: 'SALDO_BERJALAN',
        })
      );
    } catch (err: any) {
      setErrorMsg(`Gagal memuat struk thermal ${mitraNama}: ${err?.message || err}`);
    } finally {
      setPrintingThermalMitraId(null);
    }
  };

  const handlePrintThermalList = (
    targetItems?: RekapMitraItem[],
    customLabel?: string,
    modeOverride?: 'PIUTANG' | 'HUTANG' | 'SEMUA' | 'NGUNCI'
  ) => {
    const mode: 'PIUTANG' | 'HUTANG' | 'SEMUA' | 'NGUNCI' =
      modeOverride ||
      (viewModeMaster === 'KHUSUS_NOTA_NGUNCI' || activeFilter === 'NOTA_NGUNCI'
        ? 'NGUNCI'
        : activeFilter === 'BON_AKTIF'
        ? 'PIUTANG'
        : activeFilter === 'HUTANG_TITIP'
        ? 'HUTANG'
        : 'SEMUA');
    const sourceItems = targetItems || filteredItems;
    const label =
      customLabel ||
      (mode === 'PIUTANG'
        ? 'Daftar Piutang Aktif Mitra'
        : mode === 'HUTANG'
        ? 'Daftar Hutang PT ke Mitra'
        : mode === 'NGUNCI'
        ? 'Daftar Nota Ngunci'
        : 'Rekap Piutang & Hutang Aktif');
    setThermalReceipt(
      buildThermalReceiptDaftarPiutangHutang(sourceItems, {
        mode,
        filterLabel: label,
      })
    );
  };

  const openCetakListModal = (explicitPreset?: InitialCetakMitraPreset) => {
    if (explicitPreset) {
      setCetakListPreset(explicitPreset);
    } else if (viewModeMaster === 'KHUSUS_NOTA_NGUNCI' || activeFilter === 'NOTA_NGUNCI') {
      setCetakListPreset('NGUNCI_ONLY');
    } else if (activeFilter === 'BON_AKTIF') {
      setCetakListPreset('BON_AKTIF_NET');
    } else if (activeFilter === 'HUTANG_TITIP') {
      setCetakListPreset('TITIP_PANEN_NET');
    } else if (activeFilter === 'SIAP_KLIRING') {
      setCetakListPreset('KLIRING_ONLY');
    } else {
      setCetakListPreset('ALL_ACTIVE');
    }
    setCetakListModalOpen(true);
  };

  const buildActiveListFilter = (): ListMitraPrintFilter => {
    const isRoleFilter =
      activeFilter !== 'ALL' &&
      activeFilter !== 'HUTANG_TITIP' &&
      activeFilter !== 'BON_AKTIF' &&
      activeFilter !== 'SIAP_KLIRING' &&
      activeFilter !== 'NOTA_NGUNCI' &&
      activeFilter !== 'BELUM_DICEK_RK' &&
      activeFilter !== 'PENDING_RK' &&
      activeFilter !== 'SUDAH_DICEK_RK';

    return {
      includePiutang: activeFilter !== 'HUTANG_TITIP' && activeFilter !== 'NOTA_NGUNCI',
      includeHutang: activeFilter !== 'BON_AKTIF' && activeFilter !== 'NOTA_NGUNCI',
      includeNgunci: activeFilter === 'ALL' || activeFilter === 'NOTA_NGUNCI' || isRoleFilter,
      includeLunas:
        activeFilter === 'ALL' ||
        isRoleFilter ||
        activeFilter === 'BELUM_DICEK_RK' ||
        activeFilter === 'PENDING_RK' ||
        activeFilter === 'SUDAH_DICEK_RK',
      onlySiapKliring: activeFilter === 'SIAP_KLIRING',
      netOnlyMode:
        activeFilter === 'BON_AKTIF'
          ? 'BON_AKTIF'
          : activeFilter === 'HUTANG_TITIP'
          ? 'HUTANG_TITIP'
          : undefined,
      roleFilter: isRoleFilter ? (activeFilter as CanonicalRoleMitra) : 'ALL',
      searchTerm,
      sortBy: 'NAMA_ASC',
    };
  };

  const getActiveFilterDisplayLabel = (): string => {
    const baseLabel =
      activeFilter === 'BON_AKTIF'
        ? 'Bon Aktif / Beban Kewajiban Piutang Bersih (1. Piutang Aktif > 2. Hutang PT)'
        : activeFilter === 'HUTANG_TITIP'
        ? 'Titip Panen / Beban Kewajiban Hutang PT Bersih (2. Hutang PT > 1. Piutang Aktif)'
        : activeFilter === 'SIAP_KLIRING'
        ? 'Siap Kliring Silang'
        : activeFilter === 'NOTA_NGUNCI'
        ? 'Khusus Nota Ngunci'
        : activeFilter === 'BELUM_DICEK_RK'
        ? 'Rekening Koran Belum Diperiksa'
        : activeFilter === 'PENDING_RK'
        ? 'Rekening Koran Pending / Perlu Tindak Lanjut'
        : activeFilter === 'SUDAH_DICEK_RK'
        ? 'Rekening Koran Sudah Diperiksa'
        : activeFilter === 'ALL'
        ? 'Semua Mitra'
        : `Role: ${getRoleMitraLabel(activeFilter as CanonicalRoleMitra)}`;
    const q = searchTerm.trim();
    return q ? `${baseLabel} · Pencarian: "${q}"` : baseLabel;
  };

  const handleExportFilteredExcel = () => {
    if (filteredItems.length === 0) {
      setErrorMsg('Tidak ada mitra pada filter saat ini untuk diunduh ke Excel.');
      return;
    }
    setErrorMsg('');
    const rows = filteredItems.map(computeMitraPrintRow);
    const res = exportListMitraToExcel(rows, {
      filter: buildActiveListFilter(),
      profilPerusahaan: (fullErpData as any)?.profilPerusahaan || null,
      customFilterLabel: getActiveFilterDisplayLabel(),
    });
    setSuccessMsg(`Berhasil mengunduh Excel (${res.totalRows} mitra): ${res.fileName}`);
  };

  const handleExportFilteredPdf = async () => {
    if (filteredItems.length === 0) {
      setErrorMsg('Tidak ada mitra pada filter saat ini untuk diunduh ke PDF.');
      return;
    }
    setDownloadingFilteredPdf(true);
    setErrorMsg('');
    try {
      const rows = filteredItems.map(computeMitraPrintRow);
      const res = await exportListMitraToPdf(rows, {
        filter: buildActiveListFilter(),
        orientation: 'landscape',
        includeKontakAlamat: true,
        includeTandaTangan: true,
        profilPerusahaan: (fullErpData as any)?.profilPerusahaan || null,
        customFilterLabel: getActiveFilterDisplayLabel(),
      });
      setSuccessMsg(`Berhasil mengunduh PDF (${res.totalRows} mitra): ${res.fileName}`);
    } catch (err: any) {
      setErrorMsg(`Gagal mengunduh PDF daftar mitra: ${err?.message || err}`);
    } finally {
      setDownloadingFilteredPdf(false);
    }
  };

  const handleDirectDownloadPdf = async (mitraId: string, mitraNama: string) => {
    setDownloadingPdfMitraId(mitraId);
    setErrorMsg('');
    try {
      const statement = await api.getRekeningKoranMitra(mitraId);
      if (!statement) {
        throw new Error('Data rekening koran mitra tidak ditemukan');
      }
      await exportRekeningKoranToPdf(
        statement,
        (fullErpData as any)?.profilPerusahaan || statement.profilPerusahaan || null,
        undefined,
        { printScope: 'SALDO_BERJALAN', includeNotaProofs: true }
      );
      setSuccessMsg(`PDF Rekening Koran untuk ${mitraNama} berhasil diunduh.`);
    } catch (err: any) {
      console.error('Failed to download rekening koran PDF:', err);
      setErrorMsg(`Gagal mengunduh PDF ${mitraNama}: ${err.message || err}`);
    } finally {
      setDownloadingPdfMitraId(null);
    }
  };

  const handleSyncToSupabase = async () => {
    setIsSyncingSupabase(true);
    setSupabaseFeedback(null);
    try {
      const res = await api.pushToSupabase();
      setSupabaseFeedback({
        success: true,
        message: `Database Mitra & ERP berhasil disinkronkan ke Cloud Supabase (${res.message || `${mitraList.length} Mitra Riil`})!`,
      });
      handleRefreshAll();
    } catch (err: any) {
      setSupabaseFeedback({
        success: false,
        message: `Gagal sinkronisasi ke Supabase: ${err.message}`,
      });
    } finally {
      setIsSyncingSupabase(false);
    }
  };

  const loadRekap = async (silent = false) => {
    if (!silent && !rekapData) setLoadingRekap(true);
    try {
      const data = await api.getRekapMitra();
      setRekapData(data);
    } catch (err: any) {
      console.error('Failed to load rekap mitra:', err);
    } finally {
      setLoadingRekap(false);
    }
  };

  const loadRkCheckState = async () => {
    try {
      const data = await api.getRekeningKoranCheck();
      setRkCheckState(data);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    loadRekap(Boolean(rekapData));
  }, [mitraList]);

  useEffect(() => {
    loadRkCheckState();
    const onErpUpdated = () => {
      loadRekap(true);
    };
    const onRkCheckUpdated = () => {
      loadRkCheckState();
    };
    window.addEventListener('erp:data-updated', onErpUpdated);
    window.addEventListener('erp:rk-check-updated', onRkCheckUpdated);
    return () => {
      window.removeEventListener('erp:data-updated', onErpUpdated);
      window.removeEventListener('erp:rk-check-updated', onRkCheckUpdated);
    };
  }, []);

  useEffect(() => {
    if (!popupStatementMitraId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopupStatementMitraId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupStatementMitraId]);

  const handleOpenStatementTracked = (idMitra: string) => {
    if (!idMitra) return;
    const existingEntry = rkCheckState?.checkedMap?.[idMitra];
    if (
      existingEntry?.status !== 'SUDAH_DICEK' &&
      existingEntry?.status !== 'PERLU_TINDAK_LANJUT'
    ) {
      const targetMitra = mitraList.find((m) => m.id === idMitra);
      const nowD = new Date();
      const jamShort = nowD.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const tglStr = nowD.toLocaleDateString('id-ID');
      // Optimistic local update so "Sudah Diperiksa" indicator appears immediately
      setRkCheckState((prev) => ({
        siklusLabel: prev?.siklusLabel || `Pengecekan Mulai ${tglStr}`,
        startedAt: prev?.startedAt || nowD.toISOString(),
        updatedAt: nowD.toISOString(),
        lastOpenedMitraId: idMitra,
        lastOpenedMitraNama: targetMitra?.nama || idMitra,
        lastOpenedMitraKode: targetMitra?.kode || '-',
        lastOpenedAt: nowD.toISOString(),
        lastOpenedTanggal: tglStr,
        lastOpenedJam: jamShort,
        checkedMap: {
          ...(prev?.checkedMap || {}),
          [idMitra]: {
            idMitra,
            namaMitra: targetMitra?.nama || idMitra,
            kodeMitra: targetMitra?.kode || '-',
            status: 'SUDAH_DICEK',
            petugas: 'Admin',
            tanggal: tglStr,
            jam: jamShort,
            checkedAt: nowD.toISOString(),
          },
        },
      }));
      api
        .markRekeningKoranCheck({
          idMitra,
          status: 'SUDAH_DICEK',
          petugas: 'Admin',
        })
        .then((updated) => {
          setRkCheckState(updated);
          window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
        })
        .catch(() => {});
    } else {
      api
        .recordRekeningKoranVisit(idMitra)
        .then((updated) => {
          setRkCheckState(updated);
          window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
        })
        .catch(() => {});
    }
    setPopupStatementMitraId(idMitra);
  };

  const handleResetRkCheckCycle = async () => {
    setResetCycleBusy(true);
    try {
      const updated = await api.resetRekeningKoranCheck();
      setRkCheckState(updated);
      setConfirmResetCycleOpen(false);
      window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memulai siklus pengecekan baru');
    } finally {
      setResetCycleBusy(false);
    }
  };

  const handleQuickToggleRkCheck = async (m: RekapMitraItem) => {
    setTogglingCheckMitraId(m.id);
    try {
      const cur = rkCheckState?.checkedMap?.[m.id];
      const nextStatus = cur?.status === 'SUDAH_DICEK' ? 'UNCHECK' : 'SUDAH_DICEK';
      const updated = await api.markRekeningKoranCheck({
        idMitra: m.id,
        status: nextStatus,
        catatan: cur?.catatan,
        petugas: 'Admin',
      });
      setRkCheckState(updated);
      window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memperbarui status cek Rekening Koran');
    } finally {
      setTogglingCheckMitraId(null);
    }
  };

  const handleRefreshAll = () => {
    onRefresh();
    loadRekap(true);
    loadRkCheckState();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    // High risk duplicate prevention evaluated synchronously on submit
    const latestMatches = formNama.trim().length >= 2 ? findSimilarMitra(formNama, mitraList) : [];
    const highRiskMatch = latestMatches.find(
      (s) => s.isHighRiskDuplicate || s.matchType === 'PHONETIC' || s.similarity >= 80
    );
    if (highRiskMatch && !isCurrentAddWarningDismissed) {
      setErrorMsg(
        `⚠️ Peringatan Duplikasi Nama: Di database sudah ada Mitra "${highRiskMatch.mitra.nama}" (${highRiskMatch.mitra.kode}). Jika orang ini sama, jangan buat akun baru agar piutang & titipan tidak terpecah! Jika memang orang yang berbeda, klik tombol "Bukan, Orang Berbeda" di kotak peringatan lalu simpan kembali.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await api.createMitra({
        kode: formKode,
        nama: formNama,
        role: formRole,
        telepon: formTelepon,
        alamat: formAlamat,
        catatan: formCatatan,
        fotoUrl: formFotoUrl,
      });
      setSuccessMsg(`Mitra ${formNama} (${getRoleMitraLabel(formRole)}) berhasil ditambahkan`);
      setShowAddModal(false);
      setFormKode('');
      setFormNama('');
      setFormRole('SUPPLIER_CUSTOMER');
      setFormTelepon('');
      setFormAlamat('');
      setFormCatatan('');
      setFormFotoUrl('');
      handleRefreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menambahkan mitra');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMitra) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await api.updateMitra(editingMitra.id, {
        nama: formNama,
        role: formRole,
        telepon: formTelepon,
        alamat: formAlamat,
        status: editingMitra.status,
        catatan: formCatatan,
        fotoUrl: formFotoUrl,
      });
      setSuccessMsg(`Data mitra ${formNama} (${getRoleMitraLabel(formRole)}) berhasil diperbarui`);
      setEditingMitra(null);
      handleRefreshAll();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memperbarui mitra');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (m: Mitra | RekapMitraItem) => {
    setEditingMitra(m as Mitra);
    setFormNama(m.nama);
    setFormRole(
      normalizeRoleMitra(m.role, {
        isAnakPerusahaan: m.isAnakPerusahaan,
        isKaryawan: (m as RekapMitraItem).isKaryawan || Boolean(m.idKaryawanTerkait),
      })
    );
    setFormTelepon(m.telepon);
    setFormAlamat(m.alamat);
    setFormCatatan(m.catatan || '');
    setFormFotoUrl(m.fotoUrl || '');
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleConfirmResetMitra = async () => {
    if (!resetTargetMitra) return;
    setActionErrorMsg('');
    setActionSubmitting(true);
    try {
      const res = await api.resetSaldoMitra(resetTargetMitra.id);
      setSuccessMsg(res.message);
      setResetTargetMitra(null);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      handleRefreshAll();
    } catch (err: any) {
      setActionErrorMsg(err.message || 'Gagal mengosongkan saldo mitra');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleConfirmDeleteMitra = async () => {
    if (!deleteTargetMitra) return;
    setActionErrorMsg('');
    setActionSubmitting(true);
    try {
      const res = await api.deleteMitra(deleteTargetMitra.id);
      setSuccessMsg(res.message);
      setDeleteTargetMitra(null);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      handleRefreshAll();
    } catch (err: any) {
      setActionErrorMsg(err.message || 'Gagal menghapus mitra');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleConfirmResetGlobal = async () => {
    setActionErrorMsg('');
    setActionSubmitting(true);
    try {
      const res = await api.resetSemuaSaldoSistem(resetGlobalMode === 'HANYA_MITRA');
      setSuccessMsg(res.message);
      setShowResetGlobalModal(false);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      handleRefreshAll();
    } catch (err: any) {
      setActionErrorMsg(err.message || 'Gagal mengosongkan nominal saldo');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleConfirmToggleNgunci = async (catatanNgunci: string) => {
    if (!toggleNgunciTarget) return;
    setActionErrorMsg('');
    setActionSubmitting(true);
    try {
      const res = await api.setStatusNotaNgunci({
        idMitra: toggleNgunciTarget.idMitra,
        idNota: toggleNgunciTarget.idNota,
        isNotaNgunci: toggleNgunciTarget.targetNgunci,
        catatanNgunci,
      });
      setSuccessMsg(res.message);
      setToggleNgunciTarget(null);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      handleRefreshAll();
    } catch (err: any) {
      setActionErrorMsg(err.message || 'Gagal memperbarui status Nota Ngunci');
    } finally {
      setActionSubmitting(false);
    }
  };

  // Merge items & urutkan berdasarkan abjad (A–Z) secara deterministik tanpa mengubah data transaksi apa pun
  const rawItems: RekapMitraItem[] = rekapData?.items || mitraList.map((m) => ({
    id: m.id,
    kode: m.kode,
    nama: m.nama,
    role: normalizeRoleMitra(m.role, {
      isAnakPerusahaan: m.isAnakPerusahaan,
      isKaryawan: Boolean(m.idKaryawanTerkait),
    }),
    telepon: m.telepon,
    alamat: m.alamat,
    status: m.status,
    fotoUrl: m.fotoUrl,
    catatan: m.catatan,
    isAnakPerusahaan: m.isAnakPerusahaan || m.role === 'ANAK_PERUSAHAAN',
    kodeRekeningTerkait: m.kodeRekeningTerkait,
    totalHutangTitipPanen: 0,
    totalKasbonBarang: 0,
    totalKasbonUang: 0,
    totalBonMitra: 0,
    saldoBersih: 0,
    posisiStatus: 'LUNAS_IMPAS',
    totalTransaksiCount: 0,
  }));

  const items: RekapMitraItem[] = sortMitraAlphabetically(rawItems);

  const alphaIndexMap = new Map<string, number>();
  items.forEach((it, idx) => alphaIndexMap.set(it.id, idx + 1));

  const rkCheckedMap = rkCheckState?.checkedMap || {};
  const countRkSudah = items.filter((i) => rkCheckedMap[i.id]?.status === 'SUDAH_DICEK').length;
  const countRkPending = items.filter(
    (i) => rkCheckedMap[i.id]?.status === 'PERLU_TINDAK_LANJUT'
  ).length;
  const countRkBelum = Math.max(0, items.length - countRkSudah - countRkPending);
  const pctRkSudah = items.length > 0 ? Math.round((countRkSudah / items.length) * 100) : 0;
  const pctRkPending = items.length > 0 ? Math.round((countRkPending / items.length) * 100) : 0;
  const firstUncheckedMitra = items.find((i) => !rkCheckedMap[i.id]) || null;
  const lastOpenedMitraItem = rkCheckState?.lastOpenedMitraId
    ? items.find((i) => i.id === rkCheckState.lastOpenedMitraId) || null
    : null;

  const getItemCanonicalRole = (i: RekapMitraItem): CanonicalRoleMitra =>
    normalizeRoleMitra(i.role, {
      isAnakPerusahaan: i.isAnakPerusahaan,
      isKaryawan: i.isKaryawan || Boolean(i.idKaryawanTerkait),
    });

  // Kewajiban bersih yang dibebankan (Selisih Aktif: 1. Piutang Aktif vs 2. Hutang PT, tanpa Ngunci)
  const getNetKewajibanAktif = (item: RekapMitraItem) => {
    const piutangTotal = item.totalBonMitra || 0;
    const nominalNgunci = item.nominalNotaNgunci || 0;
    const piutangAktif = item.nominalPiutangAktif ?? Math.max(0, piutangTotal - nominalNgunci);
    const hutangPt = item.totalHutangTitipPanen || 0;
    const sisaPiutangDibebankan = item.sisaBonBersih ?? Math.max(0, piutangAktif - hutangPt);
    const sisaHutangDibebankan = item.sisaTitipanBersih ?? Math.max(0, hutangPt - piutangAktif);
    return {
      piutangAktif,
      hutangPt,
      sisaPiutangDibebankan,
      sisaHutangDibebankan,
    };
  };

  // 6 Canonical Mitra Role Counts & Kewajiban Bersih Counts
  const countMitraBuyer = items.filter((i) => getItemCanonicalRole(i) === 'MITRA_BUYER').length;
  const countSupplier = items.filter((i) => getItemCanonicalRole(i) === 'SUPPLIER').length;
  const countCustomer = items.filter((i) => getItemCanonicalRole(i) === 'CUSTOMER').length;
  const countSupplierCustomer = items.filter((i) => getItemCanonicalRole(i) === 'SUPPLIER_CUSTOMER').length;
  const countAnakPerusahaan = items.filter((i) => getItemCanonicalRole(i) === 'ANAK_PERUSAHAAN').length;
  const countKaryawanMitra = items.filter((i) => getItemCanonicalRole(i) === 'KARYAWAN').length;
  const countTitipPanenBersih = items.filter(
    (i) => getNetKewajibanAktif(i).sisaHutangDibebankan > 0
  ).length;
  const countBonAktifBersih = items.filter(
    (i) => getNetKewajibanAktif(i).sisaPiutangDibebankan > 0
  ).length;

  // Filtering (tetap terjaga urutan A–Z)
  const filteredItems = items.filter((item) => {
    const q = searchTerm.trim().toLowerCase();
    const seqNo = alphaIndexMap.get(item.id);
    const matchesSearch =
      !q ||
      `#${seqNo}`.includes(q) ||
      item.nama.toLowerCase().includes(q) ||
      item.kode.toLowerCase().includes(q) ||
      item.telepon.toLowerCase().includes(q) ||
      item.alamat.toLowerCase().includes(q);

    if (!matchesSearch) return false;

    if (activeFilter === 'HUTANG_TITIP') {
      return getNetKewajibanAktif(item).sisaHutangDibebankan > 0;
    }
    if (activeFilter === 'BON_AKTIF') {
      return getNetKewajibanAktif(item).sisaPiutangDibebankan > 0;
    }
    if (activeFilter === 'SIAP_KLIRING') {
      return item.totalBonMitra > 0 && item.totalHutangTitipPanen > 0;
    }
    if (activeFilter === 'NOTA_NGUNCI') {
      return Boolean(item.isNotaNgunci || (item.nominalNotaNgunci || 0) > 0);
    }
    if (activeFilter === 'BELUM_DICEK_RK') {
      return !rkCheckedMap[item.id];
    }
    if (activeFilter === 'PENDING_RK') {
      return rkCheckedMap[item.id]?.status === 'PERLU_TINDAK_LANJUT';
    }
    if (activeFilter === 'SUDAH_DICEK_RK') {
      return rkCheckedMap[item.id]?.status === 'SUDAH_DICEK';
    }
    if (activeFilter !== 'ALL') {
      return getItemCanonicalRole(item) === activeFilter;
    }
    return true;
  });

  const countSiapKliring = items.filter(
    (i) => i.totalBonMitra > 0 && i.totalHutangTitipPanen > 0
  ).length;

  const totalSeluruhPiutangKotor =
    rekapData?.totalSeluruhPiutangMitra ?? rekapData?.totalBonMitra ?? 0;
  const totalNominalNotaNgunci = rekapData?.totalNominalNotaNgunci ?? 0;
  const totalPiutangAktifMitra =
    rekapData?.totalPiutangAktifGlobal ??
    rekapData?.totalPiutangAktifMitra ??
    Math.max(0, totalSeluruhPiutangKotor - totalNominalNotaNgunci);
  const totalHutangKitaKeMitra =
    rekapData?.totalNotaSupplierRekeningMitra ?? rekapData?.totalHutangPerusahaanKeMitra ?? 0;
  // Rumus Resmi: Jumlah Piutang dikurangi Jumlah Hutang (TIDAK melibatkan Status Nota Ngunci)
  const totalRekeningMitraNotaSupplier =
    rekapData?.totalRekeningMitraNotaSupplier ?? totalPiutangAktifMitra - totalHutangKitaKeMitra;

  // Pemisahan Piutang Mitra Buyer (Penjualan Hasil Bumi) vs Mitra Tani/Pelanggan/Karyawan
  const totalPiutangAktifMitraBuyer = rekapData?.totalPiutangAktifMitraBuyer ?? 0;
  const mitraBuyerPiutangCount = rekapData?.mitraBuyerPiutangCount ?? 0;
  const totalPiutangAktifMitraNonBuyer =
    rekapData?.totalPiutangAktifMitraNonBuyer ??
    Math.max(0, totalPiutangAktifMitra - totalPiutangAktifMitraBuyer);
  const mitraNonBuyerPiutangCount = rekapData?.mitraNonBuyerPiutangCount ?? 0;
  const totalUangMasukPenjualanHasilBumi = rekapData?.totalUangMasukPenjualanHasilBumi ?? 0;
  const jumlahTrxMasukPenjualanHasilBumi = rekapData?.jumlahTrxMasukPenjualanHasilBumi ?? 0;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">Master &amp; Rekap Mitra Bisnis</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-800 dark:text-sky-300">
              MODUL 4
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400">
            Rekap lengkap posisi keuangan: hutang pembelian hasil bumi (titipan belum diambil) dan saldo bon mitra (barang + uang tunai)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            onClick={handleRefreshAll}
            className="p-2 text-zinc-600 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/80 border border-zinc-300 dark:border-slate-700 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Segarkan Rekap Data"
          >
            <RefreshCw className={`w-4 h-4 ${loadingRekap ? 'animate-spin text-sky-600 dark:text-sky-400' : ''}`} />
          </button>

          {/* Tombol Sinkronisasi Langsung ke Google Spreadsheet */}
          <button
            type="button"
            onClick={() => openCetakListModal()}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Cetak atau Download PDF List Mitra dengan filter Hutang, Piutang, dan Ngunci"
          >
            <Printer className="w-4 h-4 text-sky-300" />
            <span>Cetak / PDF List Mitra</span>
          </button>

          <button
            type="button"
            onClick={() => handlePrintThermalList()}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-extrabold text-zinc-950 dark:text-slate-50 bg-amber-400 hover:bg-amber-300 border border-amber-500 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Cetak Daftar Piutang / Hutang Mitra ke Printer Thermal 80mm / 58mm"
          >
            <Printer className="w-4 h-4 text-zinc-950 dark:text-slate-50" />
            <span>Thermal Piutang/Hutang</span>
          </button>

          <button
            type="button"
            onClick={handleSyncToSupabase}
            disabled={isSyncingSupabase}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            title="Sinkronkan database mitra riil ke Cloud Supabase"
          >
            <Zap className={`w-4 h-4 ${isSyncingSupabase ? 'animate-spin text-amber-300' : 'text-amber-300'}`} />
            <span>{isSyncingSupabase ? 'Menyinkronkan...' : '⚡ Sinkronkan ke Supabase'}</span>
          </button>

          {onOpenDuplicateMerger && (
            <button
              type="button"
              onClick={onOpenDuplicateMerger}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800/80 border border-zinc-300 dark:border-slate-700 rounded-lg shadow-2xs transition-colors cursor-pointer"
              title="Lacak dan satukan akun mitra yang namanya ganda atau salah ejaan (misal Wiwid vs Wiwit)"
            >
              <Scale className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
              <span>Audit &amp; Gabung Nama Kembar</span>
            </button>
          )}

          <button
            onClick={() => {
              setNotaLaluSelectedMitraId(undefined);
              setNotaLaluDefaultNgunci(false);
              setNotaLaluModalOpen(true);
            }}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>+ Input Nota Lalu (Fisik)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNotaLaluSelectedMitraId(undefined);
              setNotaLaluDefaultNgunci(true);
              setNotaLaluModalOpen(true);
            }}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Migrasi nota piutang mitra yang sudah tidak ada respon & kepastian membayar"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>+ Input Nota Ngunci</span>
          </button>

          <button
            onClick={() => setBersihkanNotaModalOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700/80 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Bersihkan bukti nota lalu berdasarkan nama mitra atau rentang waktu"
          >
            <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
            <span>Bersihkan Bukti Nota</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionErrorMsg('');
              setShowResetGlobalModal(true);
            }}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700/80 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Kosongkan seluruh nominal saldo, piutang, bon, dan titipan mitra ke Rp 0"
          >
            <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-300" />
            <span>Kosongkan Saldo &amp; Bon</span>
          </button>

          <button
            onClick={() => {
              setPinjamUangSelectedMitraId(undefined);
              setPinjamUangModalOpen(true);
            }}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Catat penerimaan pinjaman dana dari mitra ke PT (otomatis masuk ke saldo titip mitra)"
          >
            <HandCoins className="w-4 h-4 text-emerald-200" />
            <span>+ Pinjam Uang PT ke Mitra</span>
          </button>

          <button
            onClick={() => {
              setShowAddModal(true);
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Mitra Baru</span>
          </button>
        </div>
      </div>

      {/* Feedback Sinkronisasi Supabase */}
      {supabaseFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 animate-in fade-in ${
            supabaseFeedback.success
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center space-x-2">
            {supabaseFeedback.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span className="font-semibold">{supabaseFeedback.message}</span>
          </div>

          <button
            type="button"
            onClick={() => setSupabaseFeedback(null)}
            className="text-zinc-400 hover:text-zinc-600 dark:hover:text-slate-200 cursor-pointer text-xs p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Info Banner: Penyimpanan Cloud Supabase PostgreSQL */}
      <div className="p-3 bg-gradient-to-r from-emerald-50 dark:from-emerald-950/50 to-teal-50 dark:to-teal-950/50 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center space-x-2 text-emerald-950 dark:text-emerald-200">
          <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            <strong>Cloud Database Supabase:</strong> Tabel{' '}
            <code className="bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 font-mono text-[11px] text-emerald-900 dark:text-emerald-200 font-bold">
              wijaya_agro_erp_state (PostgreSQL)
            </code>
          </span>
        </div>
        <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
          Seluruh data 24 mitra riil, bukti nota fisik, dan saldo titip disinkronkan 24/7 ke Cloud.
        </div>
      </div>

      {/* Top Rekap Master Mitra KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        {/* Card 1: 1. Piutang (Mitra Berhutang) */}
        <div
          onClick={() => setViewModeMaster('REKAP_UANG_KITA')}
          className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-amber-300 dark:border-amber-700/80 shadow-2xs space-y-1.5 min-w-0 overflow-hidden cursor-pointer hover:border-amber-500 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <HandCoins className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              <span className="truncate">1. PIUTANG (MITRA BERHUTANG)</span>
            </span>
          </div>
          <p
            className="text-xl font-black text-amber-950 dark:text-amber-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalPiutangAktifMitra)}
          >
            {formatRupiahSingkat(totalPiutangAktifMitra)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            {rekapData?.mitraPiutangAktifCount ?? rekapData?.mitraDenganBonCount ?? 0} mitra punya piutang aktif berjalan.
          </p>
        </div>

        {/* Card 2: 2. Hutang (PT Berhutang: Uang Titip & HB Titip) */}
        <div
          onClick={() => setViewModeMaster('REKAP_UANG_KITA')}
          className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-purple-300 dark:border-purple-700/80 shadow-2xs space-y-1.5 min-w-0 overflow-hidden cursor-pointer hover:border-purple-500 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Wheat className="w-3.5 h-3.5 text-purple-700 dark:text-purple-300 shrink-0" />
              <span className="truncate">2. HUTANG (PT BERHUTANG)</span>
            </span>
          </div>
          <p
            className="text-xl font-black text-purple-950 dark:text-purple-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalHutangKitaKeMitra)}
          >
            {formatRupiahSingkat(totalHutangKitaKeMitra)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Termasuk Uang Titip &amp; HB Titip ({rekapData?.mitraDenganHutangTitipCount || 0} mitra).
          </p>
        </div>

        {/* Card 3: Total Rekening Mitra / Nota Supplier */}
        <div
          onClick={() => setViewModeMaster('REKAP_UANG_KITA')}
          className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-emerald-300 dark:border-emerald-700/80 shadow-2xs space-y-1.5 min-w-0 overflow-hidden cursor-pointer hover:border-emerald-500 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Scale className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span className="truncate">TOTAL REKENING MITRA / NOTA SUPPLIER</span>
            </span>
          </div>
          <p
            className={`text-xl font-black font-mono tabular-nums truncate whitespace-nowrap ${
              totalRekeningMitraNotaSupplier >= 0 ? 'text-emerald-900 dark:text-emerald-200' : 'text-purple-900 dark:text-purple-200'
            }`}
            title={formatRupiah(totalRekeningMitraNotaSupplier)}
          >
            {totalRekeningMitraNotaSupplier < 0
              ? `-${formatRupiahSingkat(Math.abs(totalRekeningMitraNotaSupplier))}`
              : formatRupiahSingkat(totalRekeningMitraNotaSupplier)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Rumus: Jumlah Piutang − Jumlah Hutang (Tanpa Ngunci).
          </p>
        </div>

        {/* Card 4: 3. Ngunci */}
        <div
          onClick={() => setViewModeMaster('KHUSUS_NOTA_NGUNCI')}
          className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-rose-300 dark:border-rose-700/80 shadow-2xs space-y-1.5 min-w-0 overflow-hidden cursor-pointer hover:border-rose-500 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-rose-900 dark:text-rose-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Lock className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300 shrink-0" />
              <span className="truncate">3. NGUNCI (TAK KEMBALI)</span>
            </span>
          </div>
          <p
            className="text-xl font-black text-rose-800 dark:text-rose-300 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalNominalNotaNgunci)}
          >
            {formatRupiahSingkat(totalNominalNotaNgunci)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            {rekapData?.mitraNotaNgunciCount || 0} mitra ({rekapData?.totalLembarNotaNgunci || 0} nota) · berkurang jika dibayar.
          </p>
        </div>
      </div>

      {/* Pemisahan Piutang Mitra Buyer (Hasil Bumi) vs Mitra Tani/Pelanggan & Realisasi Uang Masuk Hasil Bumi */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
        <div
          onClick={() => {
            setViewModeMaster('BUKU_OPERASIONAL');
            setActiveFilter('MITRA_BUYER');
          }}
          className="p-3.5 bg-cyan-50/70 dark:bg-cyan-950/30 rounded-xl border border-cyan-300 dark:border-cyan-800/70 shadow-2xs space-y-1 cursor-pointer hover:border-cyan-500 transition-colors"
          title="Klik untuk melihat daftar Mitra Buyer (Pembeli Hasil Bumi). Edit profil mitra mana saja untuk mengubah perannya menjadi Mitra Buyer."
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-cyan-900 dark:text-cyan-200 uppercase tracking-wider flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300 shrink-0" />
              <span>Piutang Mitra Buyer (Hasil Bumi)</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200">
              {countMitraBuyer} Buyer
            </span>
          </div>
          <p
            className="text-lg font-black text-cyan-950 dark:text-cyan-100 font-mono tabular-nums"
            title={formatRupiah(totalPiutangAktifMitraBuyer)}
          >
            {formatRupiah(totalPiutangAktifMitraBuyer)}
          </p>
          <p className="text-[11px] text-cyan-800/80 dark:text-cyan-300/80 leading-tight">
            {mitraBuyerPiutangCount} akun buyer/nota jual hasil bumi belum lunas · klik Edit profil untuk tandai Mitra Buyer.
          </p>
        </div>

        <div
          onClick={() => {
            setViewModeMaster('REKAP_UANG_KITA');
          }}
          className="p-3.5 bg-amber-50/60 dark:bg-amber-950/25 rounded-xl border border-amber-200 dark:border-amber-800/70 shadow-2xs space-y-1 cursor-pointer hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              <span>Piutang Mitra Tani / Toko / Karyawan</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
              {mitraNonBuyerPiutangCount} Mitra
            </span>
          </div>
          <p
            className="text-lg font-black text-amber-950 dark:text-amber-100 font-mono tabular-nums"
            title={formatRupiah(totalPiutangAktifMitraNonBuyer)}
          >
            {formatRupiah(totalPiutangAktifMitraNonBuyer)}
          </p>
          <p className="text-[11px] text-amber-900/75 dark:text-amber-300/80 leading-tight">
            Piutang aktif di luar Mitra Buyer (kasbon barang toko, pupuk, alat, &amp; pinjaman mitra tani).
          </p>
        </div>

        <div className="p-3.5 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-xl border border-emerald-300 dark:border-emerald-800/70 shadow-2xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span>Realisasi Masuk Penjualan Hasil Bumi</span>
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200">
              {jumlahTrxMasukPenjualanHasilBumi} Trx
            </span>
          </div>
          <p
            className="text-lg font-black text-emerald-900 dark:text-emerald-200 font-mono tabular-nums"
            title={formatRupiah(totalUangMasukPenjualanHasilBumi)}
          >
            {formatRupiah(totalUangMasukPenjualanHasilBumi)}
          </p>
          <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 leading-tight">
            Dana riil masuk ke kas/bank (Penjualan langsung + Pencairan/DP Uang Masuk + Pelunasan Piutang Buyer).
          </p>
        </div>
      </div>

      {/* Navigasi Utama 3 Tampilan Master Mitra */}
      <div className="bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => setViewModeMaster('BUKU_OPERASIONAL')}
          className={`flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            viewModeMaster === 'BUKU_OPERASIONAL'
              ? 'bg-zinc-900 text-white'
              : 'text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>1. Buku Operasional Mitra ({items.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setViewModeMaster('REKAP_UANG_KITA')}
          className={`flex-1 min-w-[240px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            viewModeMaster === 'REKAP_UANG_KITA'
              ? 'bg-emerald-800 text-white'
              : 'text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800'
          }`}
        >
          <LayoutList className="w-4 h-4 shrink-0" />
          <span>2. Rekap Mitra &amp; Total Rekening Mitra/Nota Supplier</span>
        </button>

        <button
          type="button"
          onClick={() => setViewModeMaster('KHUSUS_NOTA_NGUNCI')}
          className={`flex-1 min-w-[220px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            viewModeMaster === 'KHUSUS_NOTA_NGUNCI'
              ? 'bg-rose-800 text-white'
              : 'text-rose-800 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60'
          }`}
        >
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            3. Khusus Nota Ngunci ({rekapData?.mitraNotaNgunciCount || 0} Mitra ·{' '}
            {formatRupiahSingkat(totalNominalNotaNgunci)})
          </span>
        </button>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TAMPILAN KHUSUS 2: REKAP MITRA & POSISI UANG KITA DI MITRA */}
      {viewModeMaster === 'REKAP_UANG_KITA' && (
        <RekapMitraPosisiUangSection
          rekapData={rekapData}
          items={items}
          onOpenStatement={handleOpenStatementTracked}
          onRequestToggleNgunci={(params) => {
            setActionErrorMsg('');
            setToggleNgunciTarget(params);
          }}
          onOpenInputNotaLalu={(opts) => {
            setNotaLaluSelectedMitraId(opts?.mitraId);
            setNotaLaluDefaultNgunci(Boolean(opts?.defaultNgunci));
            setNotaLaluModalOpen(true);
          }}
          onOpenKliringSilang={(mitraItem) => setKliringTargetMitra(mitraItem)}
          onPreviewFotoMitra={setPreviewFotoMitra}
          onOpenCetakList={(preset) => openCetakListModal(preset)}
          onPrintThermalMitra={handleDirectPrintThermalMitra}
          onPrintThermalList={handlePrintThermalList}
          printingThermalMitraId={printingThermalMitraId}
        />
      )}

      {/* TAMPILAN KHUSUS 3: KHUSUS NOTA NGUNCI (UANG TIDAK BISA KEMBALI) */}
      {viewModeMaster === 'KHUSUS_NOTA_NGUNCI' && (
        <KhususNotaNgunciSection
          rekapData={rekapData}
          items={items}
          onOpenStatement={handleOpenStatementTracked}
          onRequestToggleNgunci={(params) => {
            setActionErrorMsg('');
            setToggleNgunciTarget(params);
          }}
          onOpenInputNotaLalu={(opts) => {
            setNotaLaluSelectedMitraId(opts?.mitraId);
            setNotaLaluDefaultNgunci(Boolean(opts?.defaultNgunci));
            setNotaLaluModalOpen(true);
          }}
          onPreviewFotoMitra={setPreviewFotoMitra}
          onOpenCetakList={(preset) => openCetakListModal(preset)}
          onPrintThermalMitra={handleDirectPrintThermalMitra}
          onPrintThermalList={handlePrintThermalList}
          printingThermalMitraId={printingThermalMitraId}
        />
      )}

      {/* TAMPILAN 1: BUKU OPERASIONAL MASTER MITRA */}
      {viewModeMaster === 'BUKU_OPERASIONAL' && (
        <>
          {/* Progress Pengecekan Rekening Koran Urut Abjad A-Z (Anti-Lupa Setelah Istirahat) */}
          {items.length > 0 && (
            <div className="bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/50 dark:from-indigo-950/30 dark:via-slate-900 dark:to-emerald-950/20 border border-indigo-200/80 dark:border-indigo-800/60 rounded-xl p-3.5 space-y-2.5 shadow-2xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-950 dark:text-indigo-200">
                      <ListChecks className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>Audit Rekening Koran (Urut Abjad A–Z)</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200">
                      ✓ Sudah Diperiksa: {countRkSudah}/{items.length} ({pctRkSudah}%)
                    </span>
                    {countRkPending > 0 && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200">
                        ⚑ {countRkPending} Pending
                      </span>
                    )}
                    <span className="font-mono text-[11px] font-semibold text-zinc-600 dark:text-slate-300">
                      · Belum Diperiksa: <strong>{countRkBelum}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 max-w-xl">
                    <div className="flex-1 h-1.5 bg-zinc-200 dark:bg-slate-800 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-300"
                        style={{ width: `${pctRkSudah}%` }}
                      />
                      <div
                        className="bg-amber-400 h-full transition-all duration-300"
                        style={{ width: `${pctRkPending}%` }}
                      />
                    </div>
                    {lastOpenedMitraItem && (
                      <span className="text-[10.5px] text-zinc-600 dark:text-slate-300 truncate flex items-center gap-1">
                        <Bookmark className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>
                          Terakhir dibuka:{' '}
                          <strong>
                            #{alphaIndexMap.get(lastOpenedMitraItem.id)} {lastOpenedMitraItem.nama}
                          </strong>
                          {rkCheckState?.lastOpenedJam ? ` (${rkCheckState.lastOpenedJam} WIB)` : ''}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {firstUncheckedMitra ? (
                    <button
                      type="button"
                      onClick={() => handleOpenStatementTracked(firstUncheckedMitra.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-2xs cursor-pointer"
                      title="Buka pop-up Rekening Koran mitra urutan A–Z pertama yang belum diperiksa"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        Lanjut Periksa (#{alphaIndexMap.get(firstUncheckedMitra.id)}{' '}
                        {firstUncheckedMitra.nama.length > 20
                          ? `${firstUncheckedMitra.nama.slice(0, 20)}…`
                          : firstUncheckedMitra.nama}
                        )
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-emerald-800 dark:text-emerald-200 bg-emerald-100 dark:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Semua Mitra Sudah Diperiksa!</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmResetCycleOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-zinc-100 dark:hover:bg-slate-700 border border-zinc-200 dark:border-slate-700 transition-colors cursor-pointer"
                    title="Mulai siklus pemeriksaan baru dari A (hanya mengosongkan tanda Sudah Diperiksa)"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Siklus Baru</span>
                  </button>
                </div>
              </div>

              {confirmResetCycleOpen && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 text-xs">
                  <div className="text-amber-950 dark:text-amber-200">
                    <strong>Mulai siklus audit baru?</strong> Semua tanda <em>Sudah Diperiksa</em> akan dikosongkan ke 0 agar Anda bisa cek ulang dari A. Transaksi &amp; saldo mitra tetap aman.
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmResetCycleOpen(false)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-800 text-zinc-700 dark:text-slate-200 border border-zinc-300 dark:border-slate-700 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={resetCycleBusy}
                      onClick={handleResetRkCheckCycle}
                      className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 cursor-pointer"
                    >
                      {resetCycleBusy ? 'Mereset...' : 'Ya, Mulai dari A'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filter Tabs & Search Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                onClick={() => setActiveFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'ALL'
                    ? 'bg-zinc-900 text-white shadow-2xs'
                    : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
                }`}
              >
                Semua ({items.length})
              </button>

              <button
                onClick={() => setActiveFilter('MITRA_BUYER')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'MITRA_BUYER'
                    ? 'bg-cyan-700 text-white shadow-2xs'
                    : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 border border-cyan-200 dark:border-cyan-800/70'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Mitra Buyer ({countMitraBuyer})</span>
              </button>

              <button
                onClick={() => setActiveFilter('SUPPLIER')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'SUPPLIER'
                    ? 'bg-amber-700 text-white shadow-2xs'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70'
                }`}
              >
                Supplier ({countSupplier})
              </button>

              <button
                onClick={() => setActiveFilter('CUSTOMER')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'CUSTOMER'
                    ? 'bg-sky-700 text-white shadow-2xs'
                    : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800/70'
                }`}
              >
                Customer ({countCustomer})
              </button>

              <button
                onClick={() => setActiveFilter('SUPPLIER_CUSTOMER')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'SUPPLIER_CUSTOMER'
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70'
                }`}
              >
                Supplier dan Customer ({countSupplierCustomer})
              </button>

              <button
                onClick={() => setActiveFilter('ANAK_PERUSAHAAN')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'ANAK_PERUSAHAAN'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800/70'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Anak Perusahaan ({countAnakPerusahaan})</span>
              </button>

              <button
                onClick={() => setActiveFilter('KARYAWAN')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'KARYAWAN'
                    ? 'bg-indigo-700 text-white shadow-2xs'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70'
                }`}
              >
                <span>Karyawan dan Mitra ({countKaryawanMitra})</span>
              </button>

              <button
                onClick={() => setActiveFilter('HUTANG_TITIP')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'HUTANG_TITIP'
                    ? 'bg-purple-700 text-white shadow-2xs'
                    : 'bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800/70'
                }`}
                title="Mitra dengan selisih aktif Hutang PT lebih besar dari Piutang (2. Hutang > 1. Piutang)"
              >
                <Wheat className="w-3.5 h-3.5" />
                <span>Titip Panen ({countTitipPanenBersih})</span>
              </button>

              <button
                onClick={() => setActiveFilter('BON_AKTIF')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'BON_AKTIF'
                    ? 'bg-amber-800 text-white shadow-2xs'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70'
                }`}
                title="Mitra dengan selisih aktif Piutang lebih besar dari Hutang PT (1. Piutang > 2. Hutang, tanpa Ngunci)"
              >
                <HandCoins className="w-3.5 h-3.5" />
                <span>Bon Aktif ({countBonAktifBersih})</span>
              </button>

              <button
                onClick={() => setActiveFilter('SIAP_KLIRING')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'SIAP_KLIRING'
                    ? 'bg-indigo-700 text-white shadow-2xs'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70'
                }`}
                title="Mitra yang memiliki Piutang sekaligus Hutang dalam satu akun (Siap Kliring Silang)"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Siap Kliring Silang ({countSiapKliring})</span>
              </button>

              <button
                onClick={() => setActiveFilter('NOTA_NGUNCI')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'NOTA_NGUNCI'
                    ? 'bg-rose-800 text-white shadow-2xs'
                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Nota Ngunci ({rekapData?.mitraNotaNgunciCount || 0})</span>
              </button>

              <button
                onClick={() => setActiveFilter('BELUM_DICEK_RK')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'BELUM_DICEK_RK'
                    ? 'bg-slate-800 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700'
                }`}
                title="Tampilkan hanya mitra yang Rekening Korannya belum diperiksa"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Belum Diperiksa ({countRkBelum})</span>
              </button>

              <button
                onClick={() => setActiveFilter('PENDING_RK')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'PENDING_RK'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70'
                }`}
                title="Tampilkan mitra yang ditandai Pending / Perlu Tindak Lanjut"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Pending ({countRkPending})</span>
              </button>

              <button
                onClick={() => setActiveFilter('SUDAH_DICEK_RK')}
                className={`flex items-center space-x-1 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  activeFilter === 'SUDAH_DICEK_RK'
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70'
                }`}
                title="Tampilkan mitra yang Rekening Korannya sudah diperiksa"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Sudah Diperiksa ({countRkSudah})</span>
              </button>
            </div>

            {/* Search & Direct Filtered Export Actions */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <div className="relative w-full sm:w-56 md:w-60">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari #urutan, nama, kode, HP..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 text-zinc-800 dark:text-slate-100"
                />
              </div>

              <button
                type="button"
                onClick={handleExportFilteredExcel}
                disabled={filteredItems.length === 0}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                title="Unduh langsung daftar mitra sesuai filter aktif saat ini ke file Excel (.xlsx) lengkap dengan Beban Kewajiban Piutang & Hutang"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Unduh Excel ({filteredItems.length})</span>
              </button>

              <button
                type="button"
                onClick={handleExportFilteredPdf}
                disabled={filteredItems.length === 0 || downloadingFilteredPdf}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                title="Unduh langsung daftar mitra sesuai filter aktif saat ini ke file PDF (.pdf) lengkap dengan Beban Kewajiban Piutang & Hutang"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>
                  {downloadingFilteredPdf ? 'Menyiapkan PDF...' : `Unduh PDF (${filteredItems.length})`}
                </span>
              </button>
            </div>
          </div>

      {/* Main Table: Rekap Master Mitra */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">
                  <div className="flex items-center gap-1.5">
                    <span># · KODE / IDENTITAS MITRA</span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 text-[9px] font-extrabold">
                      A–Z
                    </span>
                  </div>
                </th>
                <th className="py-3 px-4">ROLE &amp; KONTAK</th>
                <th className="py-3 px-4 text-right">
                  HUTANG KITA KE MITRA
                  <div className="text-[9px] font-normal text-purple-700 dark:text-purple-300 normal-case">
                    (Titip Panen Belum Diambil)
                  </div>
                </th>
                <th className="py-3 px-4 text-right">
                  BON MITRA
                  <div className="text-[9px] font-normal text-amber-700 dark:text-amber-300 normal-case">
                    (Kasbon Barang + Uang)
                  </div>
                </th>
                <th className="py-3 px-4 text-center">POSISI BERSIH (NET)</th>
                <th className="py-3 px-4 text-center">STATUS</th>
                <th className="py-3 px-4 text-center">AKSI &amp; STATEMENT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-slate-800 text-zinc-800 dark:text-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-500 dark:text-slate-400">
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="w-12 h-12 bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 rounded-full flex items-center justify-center mx-auto border border-sky-200 dark:border-sky-800/70">
                        <Users className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-zinc-800 dark:text-slate-100">
                          {mitraList.length === 0
                            ? 'Database Mitra Masih Bersih (Siap Input Real Data)'
                            : 'Tidak ada mitra yang cocok dengan filter atau pencarian'}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-slate-400 mt-1">
                          {mitraList.length === 0
                            ? 'Sesuai instruksi Anda, data mitra telah dikosongkan. Silakan input data asli mitra, petani, customer, atau anak buah Anda sekarang.'
                            : 'Coba ubah kata kunci pencarian atau ganti filter kategori.'}
                        </p>
                      </div>
                      {mitraList.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAddModal(true)}
                          className="px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors inline-flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>+ Input Data Mitra Sekarang</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((m) => {
                  const hasTitip = m.totalHutangTitipPanen > 0;
                  const hasBon = m.totalBonMitra > 0;
                  const rekKode = m.kodeRekeningTerkait || undefined;
                  const isAnak = Boolean(m.isAnakPerusahaan && rekKode);
                  const hasDivisiLink = Boolean(!isAnak && m.kodeDivisiRekeningTerkait);
                  const saldoRekAnak = isAnak
                    ? m.saldoRekeningAnakPerusahaan ??
                      (rekKode ? rekeningList.find((r) => r.kode === rekKode)?.saldoSaatIni || 0 : 0)
                    : 0;
                  const posisiTerpadu =
                    m.posisiBersihTerpadu ?? m.saldoBersih - saldoRekAnak;

                  const ckRow = rkCheckedMap[m.id];
                  const isSudahDiperiksa = ckRow?.status === 'SUDAH_DICEK';

                  return (
                    <tr
                      key={`${m.id}-${m.kode}`}
                      onClick={() => handleOpenStatementTracked(m.id)}
                      title={`Klik baris untuk membuka Pop-Up Rekening Koran ${m.nama}`}
                      className={`cursor-pointer hover:bg-indigo-50/45 dark:hover:bg-slate-800/80 transition-colors ${
                        isSudahDiperiksa
                          ? 'bg-emerald-50/35 dark:bg-emerald-950/20'
                          : isAnak
                          ? 'bg-teal-50/30 dark:bg-teal-950/40'
                          : ''
                      }`}
                    >
                      {/* Identity */}
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-2.5">
                          <div
                            onClick={m.fotoUrl ? (e) => e.stopPropagation() : undefined}
                            className="shrink-0"
                          >
                            <KaryawanAvatar
                              nama={m.nama}
                              fotoUrl={m.fotoUrl}
                              size="sm"
                              onClick={
                                m.fotoUrl
                                  ? () =>
                                      setPreviewFotoMitra({
                                        nama: m.nama,
                                        roleLabel: getRoleMitraLabel(m.role, {
                                          isAnakPerusahaan: m.isAnakPerusahaan,
                                          isKaryawan: m.isKaryawan || Boolean(m.idKaryawanTerkait),
                                        }),
                                        fotoUrl: m.fotoUrl!,
                                      })
                                  : undefined
                              }
                            />
                          </div>
                          <div>
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span
                                className="font-mono font-extrabold text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800/70"
                                title={`Urutan Abjad A–Z ke-${alphaIndexMap.get(m.id)}`}
                              >
                                #{alphaIndexMap.get(m.id)}
                              </span>
                              <span className="font-mono font-bold text-zinc-900 dark:text-slate-100 bg-zinc-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-zinc-200 dark:border-slate-700/80">
                                {m.kode}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenStatementTracked(m.id);
                                }}
                                className="font-bold text-zinc-900 dark:text-slate-100 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline underline-offset-2 text-sm text-left cursor-pointer"
                                title="Klik untuk melihat Rekening Koran Mitra (Pop-Up)"
                              >
                                {m.nama}
                              </button>
                              {isSudahDiperiksa && (
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700"
                                  title={`Sudah Diperiksa pada ${ckRow.tanggal} ${ckRow.jam} WIB${ckRow.petugas ? ` (${ckRow.petugas})` : ''}`}
                                >
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  <span>Sudah Diperiksa</span>
                                </span>
                              )}
                            </div>
                            {isAnak && rekKode && (
                              <div className="text-[11px] text-teal-800 dark:text-teal-300 font-semibold mt-0.5">
                                Terintegrasi 1 Transaksi dengan Rekening <span className="font-mono">{rekKode}</span>
                              </div>
                            )}
                            {hasDivisiLink && (
                              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold mt-0.5">
                                Terintegrasi Divisi {m.namaDivisiTerkait} (<span className="font-mono">{m.kodeDivisiRekeningTerkait}</span>)
                              </div>
                            )}
                            {m.alamat && (
                              <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-0.5 truncate max-w-xs">
                                {m.alamat}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Role & Telepon */}
                      <td className="py-3 px-4">
                        {(() => {
                          const canonRole = getItemCanonicalRole(m);
                          const roleLabel = getRoleMitraLabel(canonRole);
                          const roleColorClass =
                            canonRole === 'MITRA_BUYER'
                              ? 'text-cyan-800 dark:text-cyan-300'
                              : canonRole === 'ANAK_PERUSAHAAN'
                              ? 'text-teal-900 dark:text-teal-200'
                              : canonRole === 'KARYAWAN'
                              ? 'text-indigo-900 dark:text-indigo-200'
                              : canonRole === 'SUPPLIER'
                              ? 'text-amber-800 dark:text-amber-300'
                              : canonRole === 'CUSTOMER'
                              ? 'text-sky-800 dark:text-sky-300'
                              : 'text-emerald-800 dark:text-emerald-300';
                          return (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`text-[11px] font-bold ${roleColorClass}`}>
                                {roleLabel}
                              </span>
                              {canonRole === 'MITRA_BUYER' && (
                                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200 border border-cyan-300 dark:border-cyan-700">
                                  BUYER HB
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {(m.totalPenjualanHasilBumiMasuk || 0) > 0 && (
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold mt-0.5 font-mono tabular-nums">
                            Masuk HB: {formatRupiah(m.totalPenjualanHasilBumiMasuk || 0)}
                          </div>
                        )}
                        {isAnak && (
                          <div className="text-[10px] text-teal-700 dark:text-teal-300 font-medium mt-0.5">
                            Anak Perusahaan PT. Wijaya Agro Perkasa
                          </div>
                        )}
                        {(m.isKaryawan || m.role === 'KARYAWAN') && (
                          <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-medium mt-0.5">
                            {m.jabatanKaryawan
                              ? `${m.jabatanKaryawan} · ${m.divisiKaryawan || 'PT'}`
                              : 'Terhubung ke Gaji & Kasbon Karyawan'}
                          </div>
                        )}
                        <div className="text-[10px] font-mono text-zinc-600 dark:text-slate-300 mt-1">
                          HP: {m.telepon || '-'}
                        </div>
                      </td>

                      {/* Hutang Kita ke Mitra (Titip Hasil Bumi + Hak Upah Belum Cair) */}
                      <td className="py-3 px-4 text-right">
                        {hasTitip ? (
                          <div className="space-y-0.5">
                            <div className="font-mono font-black text-purple-700 dark:text-purple-300 text-sm tabular-nums">
                              +{formatRupiah(m.totalHutangTitipPanen)}
                            </div>
                            {(m.totalTitipPanenMurni || 0) > 0 && (m.totalUpahBelumDibayar || 0) > 0 ? (
                              <div className="text-[10px] text-zinc-600 dark:text-slate-300 font-mono tabular-nums space-y-0.5">
                                <div>Titip Panen: {formatRupiah(m.totalTitipPanenMurni || 0)}</div>
                                <div className="text-emerald-700 dark:text-emerald-300">
                                  Upah Belum Cair: {formatRupiah(m.totalUpahBelumDibayar || 0)}
                                </div>
                              </div>
                            ) : (m.totalUpahBelumDibayar || 0) > 0 ? (
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium">
                                Hak upah kerja belum cair
                              </div>
                            ) : (
                              <div className="text-[10px] text-purple-700 dark:text-purple-300">Simpanan panen aktif</div>
                            )}
                            {(m.totalGajiSudahDibayar || 0) > 0 && (
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
                                Gaji Sudah Cair: {formatRupiah(m.totalGajiSudahDibayar || 0)}
                              </div>
                            )}
                          </div>
                        ) : (m.totalGajiSudahDibayar || 0) > 0 ? (
                          <div>
                            <div className="text-zinc-500 dark:text-slate-400 font-mono text-xs">Rp 0 (Tidak ada tunggakan)</div>
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-0.5">
                              Gaji Sudah Cair: {formatRupiah(m.totalGajiSudahDibayar || 0)}
                            </div>
                          </div>
                        ) : isAnak && saldoRekAnak < 0 ? (
                          <div>
                            <div className="font-mono font-black text-rose-700 dark:text-rose-300 text-sm tabular-nums">
                              +{formatRupiah(Math.abs(saldoRekAnak))}
                            </div>
                            <div className="text-[10px] text-rose-700 dark:text-rose-300">Talangan {m.nama} ke PT</div>
                          </div>
                        ) : (
                          <span className="text-zinc-400 font-mono">-</span>
                        )}
                      </td>

                      {/* Bon Mitra (Barang + Uang) / Simpanan PT di Anak Perusahaan */}
                      <td className="py-3 px-4 text-right">
                        {hasBon ? (
                          <div>
                            <div
                              className={`font-mono font-black text-sm tabular-nums ${
                                m.isNotaNgunci ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              -{formatRupiah(m.totalBonMitra)}
                            </div>
                            {m.isNotaNgunci && (
                              <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300 flex items-center justify-end gap-1 mt-0.5">
                                <Lock className="w-2.5 h-2.5" />
                                <span>NOTA NGUNCI ({formatRupiah(m.nominalNotaNgunci || m.totalBonMitra)})</span>
                              </div>
                            )}
                            <div className="text-[9px] text-zinc-500 dark:text-slate-400 mt-0.5 flex flex-wrap justify-end gap-1.5">
                              {(m.totalPiutangHasilBumi || 0) > 0 && (
                                <span
                                  title="Piutang Penjualan Hasil Bumi (Buyer)"
                                  className="text-cyan-700 dark:text-cyan-300 font-semibold"
                                >
                                  Piutang HB: <strong>{formatRupiah(m.totalPiutangHasilBumi || 0)}</strong>
                                </span>
                              )}
                              {m.totalKasbonBarang - (m.totalPiutangHasilBumi || 0) > 0 && (
                                <span title="Kasbon Barang Saprotan Toko">
                                  Barang: <strong>{formatRupiah(m.totalKasbonBarang - (m.totalPiutangHasilBumi || 0))}</strong>
                                </span>
                              )}
                              {m.totalKasbonUang > 0 && (
                                <span title="Kasbon Pinjaman Uang Tunai / Nota Lalu" className="text-rose-600 dark:text-rose-400">
                                  Uang/Nota: <strong>{formatRupiah(m.totalKasbonUang)}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                        ) : isAnak && saldoRekAnak > 0 ? (
                          <div>
                            <div className="font-mono font-black text-teal-800 dark:text-teal-300 text-sm tabular-nums">
                              {formatRupiah(saldoRekAnak)}
                            </div>
                            <div className="text-[10px] text-teal-700 dark:text-teal-300">
                              Dana PT tersimpan di {rekKode}
                            </div>
                          </div>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-300 font-medium font-mono">Rp 0 (Lunas)</span>
                        )}
                      </td>

                      {/* Posisi Bersih (Net Saldo) */}
                      <td className="py-3 px-4 text-center">
                        {isAnak ? (
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-bold text-teal-900 dark:text-teal-200">
                              Saldo {rekKode}:{' '}
                              <span className="font-mono tabular-nums">{formatRupiah(saldoRekAnak)}</span>
                            </div>
                            <div className="text-[10px] text-zinc-600 dark:text-slate-300">
                              {posisiTerpadu > 0
                                ? `PT Berhutang ${formatRupiah(posisiTerpadu)}`
                                : posisiTerpadu < 0
                                ? `Dana PT di ${m.nama} ${formatRupiah(Math.abs(posisiTerpadu))}`
                                : 'Impas Terpadu (Rp 0)'}
                            </div>
                          </div>
                        ) : (
                          <>
                            {m.posisiStatus === 'KITA_BERHUTANG' && (
                              <div className="inline-block p-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/70 text-center">
                                <span className="text-[9px] font-bold text-purple-900 dark:text-purple-200 uppercase block">
                                  KITA BERHUTANG
                                </span>
                                <span className="font-mono font-bold text-purple-800 dark:text-purple-300 text-xs tabular-nums">
                                  {formatRupiah(m.saldoBersih)}
                                </span>
                              </div>
                            )}

                            {m.posisiStatus === 'MITRA_BERHUTANG' && (
                              <div className="inline-block p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-center">
                                <span className="text-[9px] font-bold text-amber-900 dark:text-amber-200 uppercase block">
                                  MITRA BERHUTANG
                                </span>
                                <span className="font-mono font-bold text-amber-800 dark:text-amber-300 text-xs tabular-nums">
                                  {formatRupiah(Math.abs(m.saldoBersih))}
                                </span>
                              </div>
                            )}

                            {m.posisiStatus === 'LUNAS_IMPAS' && (
                              <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                                IMPAS / LUNAS
                              </span>
                            )}
                          </>
                        )}
                      </td>

                      {/* Status Rekening Mitra (Disesuaikan: Piutang vs Hutang / Kliring Silang) */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {(() => {
                          const pTotal = m.totalBonMitra || 0;
                          const nKunci = m.nominalNotaNgunci || 0;
                          const pAktif = m.nominalPiutangAktif ?? Math.max(0, pTotal - nKunci);
                          const hPt = m.totalHutangTitipPanen || 0;
                          const pBanding = pAktif;
                          const adaDuaSisi = pAktif > 0 && hPt > 0;

                          let labelStatus = 'LUNAS';
                          let colorClass = 'text-emerald-800 dark:text-emerald-300';
                          let subInfo = '';

                          if (pBanding > hPt) {
                            labelStatus = 'PIUTANG';
                            colorClass = 'text-amber-800 dark:text-amber-300';
                            subInfo = adaDuaSisi ? 'Piutang > Hutang' : 'Mitra Berhutang';
                          } else if (hPt > pBanding) {
                            labelStatus = 'HUTANG';
                            colorClass = 'text-purple-800 dark:text-purple-300';
                            subInfo = adaDuaSisi ? 'Hutang > Piutang' : 'PT Berhutang';
                          } else if (pBanding > 0 && hPt > 0 && pBanding === hPt) {
                            labelStatus = 'SEIMBANG';
                            colorClass = 'text-sky-800 dark:text-sky-300';
                            subInfo = 'Piutang = Hutang';
                          } else if (m.isNotaNgunci || nKunci > 0) {
                            labelStatus = 'NGUNCI';
                            colorClass = 'text-rose-800 dark:text-rose-300';
                            subInfo = 'Nota Ngunci';
                          } else if (isAnak && saldoRekAnak !== 0) {
                            labelStatus = saldoRekAnak > 0 ? 'PIUTANG' : 'HUTANG';
                            colorClass = saldoRekAnak > 0 ? 'text-teal-800 dark:text-teal-300' : 'text-purple-800 dark:text-purple-300';
                            subInfo = saldoRekAnak > 0 ? 'Simpanan PT' : 'Talangan Afiliasi';
                          }

                          return (
                            <div className="space-y-0.5">
                              <div className={`text-xs font-extrabold tracking-wide uppercase ${colorClass}`}>
                                {labelStatus}
                              </div>
                              {subInfo && (
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">{subInfo}</div>
                              )}
                              {adaDuaSisi && (
                                <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  Ada Piutang &amp; Hutang
                                </div>
                              )}
                              {m.status === 'NONAKTIF' && (
                                <div className="text-[9px] text-rose-600 dark:text-rose-400 uppercase">Nonaktif</div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Aksi */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {hasBon && hasTitip && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setKliringTargetMitra(m);
                              }}
                              className="flex items-center space-x-1 px-2.5 py-1.5 text-[10px] font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors shadow-2xs cursor-pointer"
                              title="Kliring Silang Otomatis antara Piutang Mitra dengan Hutang / Titipan PT"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Kliring Silang</span>
                            </button>
                          )}

                          {isAnak && rekKode && rekeningList.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAnakPerusahaanRekKode(rekKode);
                              }}
                              className="flex items-center space-x-1 px-2.5 py-1.5 text-[10px] font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors shadow-2xs cursor-pointer"
                              title="Simpan atau tarik dana 1 transaksi terpadu dengan Master Rekening"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Simpan / Tarik</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setNotaLaluSelectedMitraId(m.id);
                              setNotaLaluDefaultNgunci(false);
                              setNotaLaluModalOpen(true);
                            }}
                            className="flex items-center space-x-1 px-2 py-1.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg border border-amber-300 dark:border-amber-700/80 transition-colors shadow-2xs cursor-pointer"
                            title="Input Nota Lalu (Piutang Bon Barang / Titip Panen Manual)"
                          >
                            <FileText className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                            <span>+ Nota Lalu</span>
                          </button>

                          {hasBon && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActionErrorMsg('');
                                setToggleNgunciTarget({
                                  idMitra: m.id,
                                  namaMitra: m.nama,
                                  nominal: m.totalBonMitra,
                                  targetNgunci: !m.isNotaNgunci,
                                  currentCatatan: m.catatanNgunci,
                                });
                              }}
                              className={`flex items-center space-x-1 px-2 py-1.5 text-[10px] font-bold rounded-lg border transition-colors shadow-2xs cursor-pointer ${
                                m.isNotaNgunci
                                  ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border-emerald-300 dark:border-emerald-700/80'
                                  : 'text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border-rose-300 dark:border-rose-700/80'
                              }`}
                              title={
                                m.isNotaNgunci
                                  ? 'Pulihkan ke Nota Aktif'
                                  : 'Tandai piutang mitra ini sebagai NOTA NGUNCI (tidak ada respon & kepastian bayar)'
                              }
                            >
                              {m.isNotaNgunci ? (
                                <>
                                  <Unlock className="w-3 h-3" />
                                  <span>Aktifkan Nota</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3" />
                                  <span>Set Ngunci</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPinjamUangSelectedMitraId(m.id);
                              setPinjamUangModalOpen(true);
                            }}
                            className="flex items-center space-x-1 px-2 py-1.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg border border-emerald-300 dark:border-emerald-700/80 transition-colors shadow-2xs cursor-pointer"
                            title="Pinjam Uang dari PT ke Mitra Ini (Otomatis Masuk Saldo Titip Mitra)"
                          >
                            <HandCoins className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span>+ Pinjam Uang</span>
                          </button>

                          {(m.isKaryawan || m.role === 'KARYAWAN') && onNavigateToBayarGaji && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigateToBayarGaji(m.idKaryawanTerkait);
                              }}
                              className="flex items-center space-x-1 px-2.5 py-1.5 text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-2xs cursor-pointer"
                              title="Buka Menu Bayar Gaji Karyawan Ini"
                            >
                              <HandCoins className="w-3 h-3" />
                              <span>Bayar Gaji</span>
                            </button>
                          )}

                          {(() => {
                            const ck = rkCheckedMap[m.id];
                            const isBusy = togglingCheckMitraId === m.id;
                            return (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickToggleRkCheck(m);
                                }}
                                className={`flex items-center space-x-1 px-2 py-1.5 text-[10px] font-bold rounded-lg border transition-colors shadow-2xs cursor-pointer disabled:opacity-50 ${
                                  ck?.status === 'SUDAH_DICEK'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
                                    : ck?.status === 'PERLU_TINDAK_LANJUT'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-100'
                                    : 'bg-zinc-50 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 border-zinc-200 dark:border-slate-700 hover:bg-zinc-100'
                                }`}
                                title={
                                  ck?.status === 'SUDAH_DICEK'
                                    ? `Sudah Diperiksa pada ${ck.tanggal} ${ck.jam} WIB${ck.petugas ? ` (${ck.petugas})` : ''}${ck.catatan ? ` · Catatan: ${ck.catatan}` : ''}. Klik untuk batalkan tanda.`
                                    : ck?.status === 'PERLU_TINDAK_LANJUT'
                                    ? `Pending / Tindak Lanjut (${ck.tanggal} ${ck.jam} WIB)${ck.catatan ? ` · Catatan: ${ck.catatan}` : ''}. Klik untuk tandai Sudah Diperiksa.`
                                    : 'Belum diperiksa di siklus ini. Klik untuk tandai Sudah Diperiksa.'
                                }
                              >
                                {ck?.status === 'SUDAH_DICEK' ? (
                                  <>
                                    <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                    <span>Sudah Diperiksa · {ck.jam}</span>
                                  </>
                                ) : ck?.status === 'PERLU_TINDAK_LANJUT' ? (
                                  <>
                                    <Flag className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                    <span>Pending</span>
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3 h-3 text-zinc-400" />
                                    <span>Belum Diperiksa</span>
                                  </>
                                )}
                              </button>
                            );
                          })()}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenStatementTracked(m.id);
                            }}
                            className="flex items-center space-x-1 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-lg border border-indigo-200 dark:border-indigo-800/70 transition-colors shadow-2xs cursor-pointer"
                            title="Buka Pop-Up Rekening Koran Lengkap Mitra Ini"
                          >
                            <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Rekening Koran</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDirectPrintThermalMitra(m.id, m.nama);
                            }}
                            disabled={printingThermalMitraId === m.id}
                            className="flex items-center space-x-1 px-2.5 py-1.5 text-[11px] font-extrabold text-zinc-950 dark:text-slate-50 bg-amber-400 hover:bg-amber-300 border border-amber-500 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
                            title={`Cetak Thermal (80mm/58mm) Rincian Piutang & Hutang ${m.nama}`}
                          >
                            <Printer className={`w-3.5 h-3.5 ${printingThermalMitraId === m.id ? 'animate-pulse' : ''}`} />
                            <span>{printingThermalMitraId === m.id ? '...' : 'Thermal'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDirectDownloadPdf(m.id, m.nama);
                            }}
                            disabled={downloadingPdfMitraId === m.id}
                            className="flex items-center space-x-1 px-2.5 py-1.5 text-[11px] font-bold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
                            title={`Pintasan Download PDF Rekening Koran ${m.nama} (Tanpa buka rekening koran)`}
                          >
                            <FileDown className={`w-3.5 h-3.5 ${downloadingPdfMitraId === m.id ? 'animate-bounce' : ''}`} />
                            <span>{downloadingPdfMitraId === m.id ? 'Mengunduh...' : 'Unduh PDF'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionErrorMsg('');
                              setResetTargetMitra(m);
                            }}
                            className="flex items-center space-x-1 px-2 py-1.5 text-[10px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded-lg border border-amber-300 dark:border-amber-700/80 transition-colors shadow-2xs cursor-pointer"
                            title="Kosongkan Saldo, Bon, Piutang & Titipan Mitra Ini ke Rp 0"
                          >
                            <RotateCcw className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                            <span>Kosongkan Saldo</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(m);
                            }}
                            className="p-1.5 text-zinc-500 dark:text-slate-400 hover:text-zinc-800 dark:hover:text-slate-100 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            title="Edit Data Mitra"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActionErrorMsg('');
                              setDeleteTargetMitra(m);
                            }}
                            className="p-1.5 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg border border-transparent hover:border-rose-200 dark:hover:border-rose-800/70 transition-colors cursor-pointer"
                            title="Hapus Data Mitra Secara Permanen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Modal Add Mitra (Scrollable Up/Down & Left/Right) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 p-3 sm:p-4 overflow-y-auto overflow-x-auto flex items-start sm:items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col border border-zinc-200 dark:border-slate-700/80">
            <div className="p-4 bg-sky-700 text-white font-bold text-sm flex justify-between items-center rounded-t-2xl shrink-0">
              <span>Tambah Mitra Baru</span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-sky-200 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <form
              onSubmit={handleCreate}
              className="p-5 sm:p-6 space-y-3.5 text-xs flex-1 overflow-y-auto overflow-x-auto overscroll-contain"
            >
              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 font-medium">
                  {errorMsg}
                </div>
              )}
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Kode Mitra (Opsional, contoh: BUDI02)
                </label>
                <input
                  type="text"
                  placeholder="Otomatis jika dikosongkan"
                  value={formKode}
                  onChange={(e) => setFormKode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Nama Mitra <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nama lengkap petani atau kios dagang"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600"
                />

                {/* Advanced Fuzzy Name Suggestion & Anti-Duplicate Warning */}
                <FuzzyNameWarningCard
                  inputName={formNama}
                  matches={similarMitrasInAdd}
                  contextLabel="Mitra Terdaftar"
                  theme="light"
                  isDismissed={isCurrentAddWarningDismissed}
                  onDismissDifferentPerson={() => setDismissedAddWarning(formNama.trim())}
                  onSelectRegistered={(m) => {
                    setShowAddModal(false);
                    onOpenStatement(m.id);
                  }}
                  onApplyCorrectedName={(corrected) => {
                    setFormNama(corrected);
                  }}
                />
              </div>

              {/* Foto Profil Mitra (Opsional) */}
              <div className="flex items-center space-x-3 p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-xl border border-zinc-200 dark:border-slate-700/80">
                <KaryawanAvatar nama={formNama || 'MT'} fotoUrl={formFotoUrl} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-zinc-800 dark:text-slate-100">Foto Profil Mitra (Opsional)</div>
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400">Tersinkron otomatis jika role Karyawan dan Mitra</div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <label className="inline-flex items-center space-x-1 px-2.5 py-1 bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-sky-700 dark:text-sky-300 border border-zinc-300 dark:border-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer">
                      <Camera className="w-3 h-3" />
                      <span>{formFotoUrl ? 'Ganti Foto' : 'Pilih Foto'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const compressed = await compressFotoProfilImage(file);
                            setFormFotoUrl(compressed);
                          } catch (err: any) {
                            setErrorMsg(err.message || 'Gagal memuat foto');
                          }
                        }}
                      />
                    </label>
                    {formFotoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormFotoUrl('')}
                        className="px-2 py-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg text-[11px] font-medium cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Role Mitra <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as RoleMitra)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-semibold"
                >
                  {DAFTAR_ROLE_MITRA.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.deskripsi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Nomor Telepon / WhatsApp
                </label>
                <input
                  type="text"
                  placeholder="0812xxxxxxxx"
                  value={formTelepon}
                  onChange={(e) => setFormTelepon(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Alamat Domisili / Lahan
                </label>
                <textarea
                  rows={2}
                  placeholder="Desa, Kecamatan, Kabupaten..."
                  value={formAlamat}
                  onChange={(e) => setFormAlamat(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Catatan Tambahan</label>
                <input
                  type="text"
                  placeholder="Luas lahan atau komoditas utama binaan"
                  value={formCatatan}
                  onChange={(e) => setFormCatatan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-sky-700 text-white font-semibold rounded-lg hover:bg-sky-800 disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Mitra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Mitra (Scrollable Up/Down & Left/Right) */}
      {editingMitra && (
        <div className="fixed inset-0 z-50 bg-black/60 p-3 sm:p-4 overflow-y-auto overflow-x-auto flex items-start sm:items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col border border-zinc-200 dark:border-slate-700/80">
            <div className="p-4 bg-sky-700 text-white font-bold text-sm flex justify-between items-center rounded-t-2xl shrink-0">
              <span className="truncate pr-2">Edit Mitra: {editingMitra.nama}</span>
              <button
                type="button"
                onClick={() => setEditingMitra(null)}
                className="text-sky-200 hover:text-white cursor-pointer px-1 shrink-0"
              >
                ✕
              </button>
            </div>
            <form
              onSubmit={handleUpdate}
              className="p-5 sm:p-6 space-y-3.5 text-xs flex-1 overflow-y-auto overflow-x-auto overscroll-contain"
            >
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nama Mitra</label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-semibold"
                />
              </div>

              {/* Foto Profil Mitra */}
              <div className="flex items-center space-x-3 p-3 bg-zinc-50 dark:bg-slate-800/60 rounded-xl border border-zinc-200 dark:border-slate-700/80">
                <KaryawanAvatar nama={formNama || 'MT'} fotoUrl={formFotoUrl} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-zinc-800 dark:text-slate-100">Foto Profil Mitra</div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <label className="inline-flex items-center space-x-1 px-2.5 py-1 bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-sky-700 dark:text-sky-300 border border-zinc-300 dark:border-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer">
                      <Camera className="w-3 h-3" />
                      <span>{formFotoUrl ? 'Ganti Foto' : 'Pilih Foto'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const compressed = await compressFotoProfilImage(file);
                            setFormFotoUrl(compressed);
                          } catch (err: any) {
                            setErrorMsg(err.message || 'Gagal memuat foto');
                          }
                        }}
                      />
                    </label>
                    {formFotoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormFotoUrl('')}
                        className="px-2 py-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg text-[11px] font-medium cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Role Mitra</label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as RoleMitra)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-semibold"
                >
                  {DAFTAR_ROLE_MITRA.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.deskripsi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Status Keaktifan</label>
                <select
                  value={editingMitra.status}
                  onChange={(e) =>
                    setEditingMitra({ ...editingMitra, status: e.target.value as any })
                  }
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-semibold"
                >
                  <option value="AKTIF">AKTIF</option>
                  <option value="NONAKTIF">NONAKTIF</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Telepon</label>
                <input
                  type="text"
                  value={formTelepon}
                  onChange={(e) => setFormTelepon(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Alamat</label>
                <textarea
                  rows={2}
                  value={formAlamat}
                  onChange={(e) => setFormAlamat(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Catatan</label>
                <input
                  type="text"
                  value={formCatatan}
                  onChange={(e) => setFormCatatan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-sky-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEditingMitra(null)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-sky-700 text-white font-semibold rounded-lg hover:bg-sky-800 disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Perbarui Mitra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Input Nota Lalu Modal */}
      <InputNotaLaluModal
        isOpen={notaLaluModalOpen}
        onClose={() => {
          setNotaLaluModalOpen(false);
          setNotaLaluSelectedMitraId(undefined);
          setNotaLaluDefaultNgunci(false);
        }}
        mitraList={mitraList}
        preselectedMitraId={notaLaluSelectedMitraId}
        defaultNotaNgunci={notaLaluDefaultNgunci}
        onSuccess={() => {
          handleRefreshAll();
        }}
      />

      {/* Modal Ubah Status Nota Ngunci / Pulihkan ke Nota Aktif */}
      <ModalToggleNotaNgunci
        target={toggleNgunciTarget}
        submitting={actionSubmitting}
        errorMsg={actionErrorMsg}
        onClose={() => {
          if (!actionSubmitting) {
            setToggleNgunciTarget(null);
            setActionErrorMsg('');
          }
        }}
        onConfirm={handleConfirmToggleNgunci}
      />

      {/* Pinjam Uang dari PT ke Mitra Modal (Masuk Saldo Titip) */}
      <ModalPinjamUangMitra
        isOpen={pinjamUangModalOpen}
        onClose={() => {
          setPinjamUangModalOpen(false);
          setPinjamUangSelectedMitraId(undefined);
        }}
        mitraList={mitraList}
        preselectedMitraId={pinjamUangSelectedMitraId}
        onSuccess={(result) => {
          setSuccessMsg(`✅ Pinjaman uang dari PT ke mitra "${result.mitraNama}" sebesar ${formatRupiah(result.nominal)} berhasil dicatat ke ${result.rekeningNama} dan otomatis masuk Saldo Titip Mitra!`);
          setTimeout(() => setSuccessMsg(''), 8000);
          handleRefreshAll();
        }}
      />

      {/* Bersihkan Bukti Nota Lalu Modal */}
      <ModalBersihkanNotaLalu
        isOpen={bersihkanNotaModalOpen}
        onClose={() => setBersihkanNotaModalOpen(false)}
        mitraList={mitraList}
        onSuccess={(res) => {
          setSuccessMsg(`✅ ${res.message}`);
          setTimeout(() => setSuccessMsg(''), 8000);
          handleRefreshAll();
        }}
      />

      {/* Modal Transaksi Terpadu Anak Perusahaan & Mitra (1 Transaksi) */}
      <ModalTransaksiAnakPerusahaan
        isOpen={Boolean(anakPerusahaanRekKode)}
        onClose={() => setAnakPerusahaanRekKode(null)}
        rekeningList={rekeningList}
        targetRekeningKode={anakPerusahaanRekKode || 'REK-DPPARABO'}
        onSuccess={(receipt) => {
          setSuccessMsg('Transaksi terpadu Anak Perusahaan & Mitra berhasil disimpan sebagai 1 transaksi!');
          setTimeout(() => setSuccessMsg(''), 8000);
          handleRefreshAll();
          if (receipt && onSuccessReceipt) {
            onSuccessReceipt(receipt);
          }
        }}
      />

      {/* Modal Konfirmasi Kosongkan Saldo 1 Mitra */}
      {resetTargetMitra && (
        <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="p-4 bg-amber-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-4 h-4" />
                <span>Kosongkan Saldo Mitra</span>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetMitra(null)}
                disabled={actionSubmitting}
                className="text-amber-100 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              {actionErrorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 font-semibold">
                  {actionErrorMsg}
                </div>
              )}
              <p className="leading-relaxed">
                Anda akan mengosongkan seluruh nominal saldo berjalan milik mitra{' '}
                <strong className="text-zinc-900 dark:text-slate-100">{resetTargetMitra.nama}</strong> (
                <span className="font-mono">{resetTargetMitra.kode}</span>) menjadi{' '}
                <strong className="font-mono text-zinc-900 dark:text-slate-100">Rp 0</strong>:
              </p>
              <div className="p-3 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-xl space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-sans text-zinc-500 dark:text-slate-400">Titipan Panen / Dana:</span>
                  <span className="font-bold text-purple-900 dark:text-purple-200">
                    {formatRupiah(resetTargetMitra.totalHutangTitipPanen || 0)} → Rp 0
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-zinc-500 dark:text-slate-400">Total Bon &amp; Piutang:</span>
                  <span className="font-bold text-amber-900 dark:text-amber-200">
                    {formatRupiah(resetTargetMitra.totalBonMitra || 0)} → Rp 0
                  </span>
                </div>
                {Boolean(resetTargetMitra.isAnakPerusahaan && resetTargetMitra.kodeRekeningTerkait) && (
                  <div className="flex justify-between">
                    <span className="font-sans text-zinc-500 dark:text-slate-400">Saldo Rekening Afiliasi:</span>
                    <span className="font-bold text-teal-900 dark:text-teal-200">
                      {formatRupiah(resetTargetMitra.saldoRekeningAnakPerusahaan || 0)} → Rp 0
                    </span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-slate-400">
                Profil identitas mitra tetap tersimpan aman di sistem.
              </p>
              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setResetTargetMitra(null)}
                  disabled={actionSubmitting}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmResetMitra}
                  disabled={actionSubmitting}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {actionSubmitting ? 'Memproses...' : 'Ya, Kosongkan ke Rp 0'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Mitra Permanen */}
      {deleteTargetMitra && (
        <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="p-4 bg-rose-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Trash2 className="w-4 h-4" />
                <span>Hapus Data Mitra</span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetMitra(null)}
                disabled={actionSubmitting}
                className="text-rose-100 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              {actionErrorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 font-semibold">
                  {actionErrorMsg}
                </div>
              )}
              <p className="leading-relaxed">
                Yakin ingin menghapus mitra{' '}
                <strong className="text-zinc-900 dark:text-slate-100">{deleteTargetMitra.nama}</strong> (
                <span className="font-mono">{deleteTargetMitra.kode}</span>) secara permanen dari sistem?
              </p>
              {(deleteTargetMitra.isKaryawan || deleteTargetMitra.role === 'KARYAWAN') && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl text-amber-900 dark:text-amber-200">
                  Mitra ini terhubung sebagai <strong>Karyawan</strong>. Menghapus mitra ini juga akan menghapus profil karyawan terkait agar tidak muncul kembali secara otomatis.
                </div>
              )}
              {Boolean(deleteTargetMitra.isAnakPerusahaan && deleteTargetMitra.kodeRekeningTerkait) && (
                <div className="p-3 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 rounded-xl text-teal-900 dark:text-teal-200">
                  Mitra ini terhubung ke rekening afiliasi{' '}
                  <strong className="font-mono">{deleteTargetMitra.kodeRekeningTerkait}</strong>. Rekening afiliasi terkait juga akan ikut dihapus.
                </div>
              )}
              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeleteTargetMitra(null)}
                  disabled={actionSubmitting}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteMitra}
                  disabled={actionSubmitting}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {actionSubmitting ? 'Menghapus...' : 'Hapus Mitra Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kosongkan Seluruh Saldo Sistem / Seluruh Mitra */}
      {showResetGlobalModal && (
        <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="p-4 bg-zinc-900 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-4 h-4 text-amber-400" />
                <span>Kosongkan Nominal Saldo, Piutang, Bon &amp; Titipan</span>
              </div>
              <button
                type="button"
                onClick={() => setShowResetGlobalModal(false)}
                disabled={actionSubmitting}
                className="text-zinc-400 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-zinc-700 dark:text-slate-200">
              {actionErrorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 font-semibold">
                  {actionErrorMsg}
                </div>
              )}
              <p className="leading-relaxed">
                Pilih cakupan pengosongan nominal saldo ke <strong className="font-mono">Rp 0</strong>. Seluruh{' '}
                <strong>Data Master</strong> (daftar mitra, karyawan, produk, rekening, dan divisi) tetap tersimpan utuh.
              </p>

              <div className="space-y-2.5">
                <label
                  className={`flex items-start space-x-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    resetGlobalMode === 'SEMUA_SISTEM'
                      ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-400'
                      : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <input
                    type="radio"
                    name="resetGlobalMode"
                    checked={resetGlobalMode === 'SEMUA_SISTEM'}
                    onChange={() => setResetGlobalMode('SEMUA_SISTEM')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-zinc-900 dark:text-slate-100">
                      Kosongkan Seluruh Nominal Saldo Sistem, Rekening, Piutang, Bon &amp; Titipan
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      Mengosongkan seluruh saldo rekening kas/bank, saldo divisi, piutang, bon barang/uang, titipan mitra, serta riwayat transaksi uji coba ke Rp 0 agar siap berjalan bersih.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start space-x-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    resetGlobalMode === 'HANYA_MITRA'
                      ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-400'
                      : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <input
                    type="radio"
                    name="resetGlobalMode"
                    checked={resetGlobalMode === 'HANYA_MITRA'}
                    onChange={() => setResetGlobalMode('HANYA_MITRA')}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-zinc-900 dark:text-slate-100">
                      Kosongkan Saldo, Piutang, Bon &amp; Titipan Seluruh Mitra Saja
                    </div>
                    <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      Mengosongkan bon barang, kasbon uang, piutang, dan titipan panen seluruh mitra ke Rp 0 tanpa mengubah saldo kas/bank utama perusahaan.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowResetGlobalModal(false)}
                  disabled={actionSubmitting}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmResetGlobal}
                  disabled={actionSubmitting}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {actionSubmitting ? 'Mengosongkan...' : 'Eksekusi Pengosongan ke Rp 0'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ModalKliringSilangMitra
        isOpen={Boolean(kliringTargetMitra)}
        onClose={() => setKliringTargetMitra(null)}
        mitra={kliringTargetMitra}
        rekeningList={rekeningList}
        onSuccess={(res, receipt) => {
          setSuccessMsg(
            `Kliring Silang ${res.namaMitra} berhasil diproses (${formatRupiah(res.nominalPotongSilang)}).`
          );
          window.dispatchEvent(new CustomEvent('erp:data-updated'));
          handleRefreshAll();
          if (onSuccessReceipt) {
            onSuccessReceipt(receipt);
          }
        }}
      />

      {previewFotoMitra && (
        <ModalPreviewFotoKaryawan
          nama={previewFotoMitra.nama}
          jabatan={previewFotoMitra.roleLabel}
          fotoUrl={previewFotoMitra.fotoUrl}
          onClose={() => setPreviewFotoMitra(null)}
        />
      )}

      <CetakListMitraModal
        isOpen={cetakListModalOpen}
        onClose={() => setCetakListModalOpen(false)}
        items={items}
        profilPerusahaan={(fullErpData as any)?.profilPerusahaan || null}
        initialPreset={cetakListPreset}
        initialRoleFilter={
          activeFilter === 'MITRA_BUYER' ||
          activeFilter === 'SUPPLIER' ||
          activeFilter === 'CUSTOMER' ||
          activeFilter === 'SUPPLIER_CUSTOMER' ||
          activeFilter === 'ANAK_PERUSAHAAN' ||
          activeFilter === 'KARYAWAN'
            ? activeFilter
            : 'ALL'
        }
        initialSearchTerm={searchTerm}
      />

      <PrintReceiptModal
        receipt={thermalReceipt}
        onClose={() => setThermalReceipt(null)}
        profilPerusahaan={(fullErpData as any)?.profilPerusahaan || null}
      />

      {/* Pop-Up Rekening Koran Mitra (Tetap menjaga posisi & filter Master Mitra di belakangnya) */}
      {popupStatementMitraId && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs p-2 sm:p-4 flex items-center justify-center"
          onClick={() => setPopupStatementMitraId(null)}
        >
          <div
            className="bg-slate-50 dark:bg-slate-950 rounded-2xl shadow-2xl w-full max-w-7xl max-h-[94vh] flex flex-col border border-zinc-200 dark:border-slate-700/80 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Pop-Up Header untuk navigasi balik 1-klik ke Daftar Mitra */}
            <div className="px-4 sm:px-5 py-3 bg-zinc-900 text-white border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setPopupStatementMitraId(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-zinc-900 hover:bg-zinc-100 text-xs font-extrabold transition-colors shadow-2xs cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Daftar Mitra</span>
                </button>
                {(() => {
                  const activePopupMitra = items.find((x) => x.id === popupStatementMitraId);
                  const ckPopup = rkCheckedMap[popupStatementMitraId];
                  return (
                    <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                      {activePopupMitra && (
                        <span className="font-bold text-white truncate">
                          #{alphaIndexMap.get(activePopupMitra.id)} {activePopupMitra.nama} ({activePopupMitra.kode})
                        </span>
                      )}
                      {ckPopup?.status === 'SUDAH_DICEK' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/25 border border-emerald-500/50 text-emerald-300 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Sudah Diperiksa ({ckPopup.jam} WIB)</span>
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={() => setPopupStatementMitraId(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Tutup Pop-Up"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <RekeningKoranMitraView
                mitraList={mitraList}
                rekeningList={rekeningList}
                profilPerusahaan={(fullErpData as any)?.profilPerusahaan || null}
                onNavigateToBayarGaji={onNavigateToBayarGaji}
                selectedMitraId={popupStatementMitraId}
                onSelectMitra={(nextId) => handleOpenStatementTracked(nextId)}
                onRefreshParent={handleRefreshAll}
                onSuccessReceipt={onSuccessReceipt}
                isPopupMode={true}
                onClosePopup={() => setPopupStatementMitraId(null)}
                onOpenFullPage={(idM) => {
                  setPopupStatementMitraId(null);
                  onOpenStatement(idM);
                }}
                autoMarkOnSelect={true}
                petugasLabel="Admin"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

