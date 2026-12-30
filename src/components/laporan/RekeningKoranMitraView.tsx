import React, { useState, useEffect, useMemo } from 'react';
import { RekeningColorPicker } from '../common/RekeningColorPicker.tsx';
import { ModalBayarGajiTambang } from '../common/ModalBayarGajiTambang.tsx';
import { ModalEditGajiTambang } from '../common/ModalEditGajiTambang.tsx';
import {
  Printer,
  AlertCircle,
  FileText,
  Copy,
  Check,
  Eye,
  LayoutTemplate,
  Building2,
  Package,
  Calendar,
  User,
  Phone,
  MapPin,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  X,
  FileDown,
  Camera,
  Pencil,
  Save,
  HandCoins,
  Share2,
  Activity,
  TrendingUp,
  TrendingDown,
  Trash2,
  ArrowRightLeft,
  RotateCcw,
  Lock,
  Unlock,
  RefreshCw,
  Wallet,
  UploadCloud,
  Search,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  UserCheck,
  ArrowDownCircle,
  ArrowUpCircle,
  HardHat,
  Scale,
  CheckSquare,
  Square,
  ArrowLeft,
  CheckCircle2,
  Maximize2,
  Tag,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  Area,
  AreaChart,
} from 'recharts';
import {
  DAFTAR_ROLE_MITRA,
  DEFAULT_PT_LOGO_URL,
  getRoleMitraLabel,
  Mitra,
  normalizeRoleMitra,
  ProfilPerusahaan,
  Rekening,
  RekeningKoranCheckState,
  RekeningKoranHistoryItem,
  RekeningKoranMarkupEntry,
  RekeningKoranMitraSummary,
  RekeningTitipAuditSummary,
  RoleMitra,
} from '../../server/types.ts';
import {
  dmyToIsoInput,
  formatRupiah,
  formatRupiahSingkat,
  formatTanggalIndo,
  parseRupiahInput,
} from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { CetakRekeningKoranModal } from './CetakRekeningKoranModal.tsx';
import { FotoNotaPreviewModal } from '../common/FotoNotaPreviewModal.tsx';
import { ModalPinjamUangMitra } from '../common/ModalPinjamUangMitra.tsx';
import { ShareLinkModal } from '../public/ShareLinkModal.tsx';
import { ModalBersihkanNotaLalu } from '../common/ModalBersihkanNotaLalu.tsx';
import { ModalTransaksiAnakPerusahaan } from '../common/ModalTransaksiAnakPerusahaan.tsx';
import { ModalTransaksiRekeningTitip } from '../common/ModalTransaksiRekeningTitip.tsx';
import { ModalEditTransaksiUniversal } from '../common/ModalEditTransaksiUniversal.tsx';
import {
  KliringModalMode,
  ModalKliringSilangMitra,
} from '../common/ModalKliringSilangMitra.tsx';
import { PrintReceiptModal, ReceiptData } from '../common/PrintReceiptModal.tsx';
import { buildThermalReceiptPiutangHutangMitra } from '../../utils/thermalPiutangHutangReceipt.ts';
import { ModalToggleNotaNgunci } from '../master/RekapKhususMitraNgunciSection.tsx';
import { ImageUploadZone } from '../common/ImageUploadZone.tsx';
import { SearchableMitraSelect } from '../common/SearchableMitraSelect.tsx';
import { exportHistoryMitraToCsv, exportHistoryMitraToXlsx } from '../../utils/exportHistoryMitra.ts';
import { exportRekeningKoranToPdf } from '../../utils/exportRekeningKoranPdf.ts';
import { exportRekeningKoranToImage } from '../../utils/exportRekeningKoranImage.ts';
import {
  exportRekeningTitipToCsv,
  exportRekeningTitipToImage,
  exportRekeningTitipToPdf,
  exportRekeningTitipToXlsx,
} from '../../utils/exportRekeningTitip.ts';
import {
  buildMonthGroupedSequence,
  buildPeriodeLabel,
  filterRowsBySelectedMonths,
  getAvailableMonthsFromRows,
} from '../../utils/rekeningKoranBulan.ts';
import {
  ModalPilihBulanDownloadRekeningKoran,
  RekeningKoranExportFormat,
} from './ModalPilihBulanDownloadRekeningKoran.tsx';
import {
  RekeningKoranCheckToolbar,
  CheckFilterScope,
} from './RekeningKoranCheckToolbar.tsx';
import { sortMitraAlphabetically } from '../../utils/mitraSort.ts';
import { ModalMarkupNotaProyek } from './ModalMarkupNotaProyek.tsx';
import { PanelNotaProyekMarkup } from './PanelNotaProyekMarkup.tsx';
import { ModalBayarTitipanCepat } from './ModalBayarTitipanCepat.tsx';

// Generated authentic visual preview mockup
import rekeningKoranMockupImg from '../../assets/images/rekening_koran_preview_1790406863342.jpg';

interface Props {
  mitraList: Mitra[];
  rekeningList?: Rekening[];
  profilPerusahaan?: ProfilPerusahaan | null;
  onOpenProfilPerusahaan?: () => void;
  onNavigateToBayarGaji?: (idKaryawan?: string) => void;
  selectedMitraId?: string;
  onSelectMitra: (id: string) => void;
  onRefreshParent?: () => void;
  onSuccessReceipt?: (receipt: ReceiptData) => void;
  isPopupMode?: boolean;
  onClosePopup?: () => void;
  onBackToMasterMitra?: () => void;
  onOpenFullPage?: (idMitra: string) => void;
  autoMarkOnSelect?: boolean;
  petugasLabel?: string;
}

export const RekeningKoranMitraView: React.FC<Props> = ({
  mitraList,
  rekeningList = [],
  profilPerusahaan,
  onOpenProfilPerusahaan,
  onNavigateToBayarGaji,
  selectedMitraId,
  onSelectMitra,
  onRefreshParent,
  onSuccessReceipt,
  isPopupMode = false,
  onClosePopup,
  onBackToMasterMitra,
  onOpenFullPage,
  autoMarkOnSelect = false,
  petugasLabel = 'Admin',
}) => {
  const sortedMitraList = useMemo(() => sortMitraAlphabetically(mitraList), [mitraList]);
  const alphaIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    sortedMitraList.forEach((m, idx) => map.set(m.id, idx + 1));
    return map;
  }, [sortedMitraList]);

  const currentMitraId = selectedMitraId || sortedMitraList[0]?.id || '';
  const [checkState, setCheckState] = useState<RekeningKoranCheckState | null>(null);
  const [checkFilterScope, setCheckFilterScope] = useState<CheckFilterScope>('ALL');
  const [checkBusy, setCheckBusy] = useState<boolean>(false);

  const loadCheckState = async () => {
    try {
      const data = await api.getRekeningKoranCheck();
      setCheckState(data);
    } catch {
      // Non-blocking: checklist status must never interrupt statement viewing
    }
  };

  useEffect(() => {
    loadCheckState();
    const onCheckUpdated = () => {
      loadCheckState();
    };
    window.addEventListener('erp:rk-check-updated', onCheckUpdated);
    return () => window.removeEventListener('erp:rk-check-updated', onCheckUpdated);
  }, []);

  const handleSelectMitraTracked = (id: string) => {
    onSelectMitra(id);
    if (!id) return;
    const existingStatus = checkState?.checkedMap?.[id]?.status;
    if (autoMarkOnSelect && existingStatus !== 'SUDAH_DICEK' && existingStatus !== 'PERLU_TINDAK_LANJUT') {
      api
        .markRekeningKoranCheck({
          idMitra: id,
          status: 'SUDAH_DICEK',
          petugas: petugasLabel,
        })
        .then((updated) => {
          setCheckState(updated);
          window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
        })
        .catch(() => {});
    } else {
      api
        .recordRekeningKoranVisit(id)
        .then((updated) => {
          setCheckState(updated);
          window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
        })
        .catch(() => {});
    }
  };

  const handleMarkCheckStatus = async (
    idMitra: string,
    status: 'SUDAH_DICEK' | 'PERLU_TINDAK_LANJUT' | 'UNCHECK',
    catatan?: string
  ) => {
    setCheckBusy(true);
    try {
      const updated = await api.markRekeningKoranCheck({
        idMitra,
        status,
        catatan,
        petugas: petugasLabel,
      });
      setCheckState(updated);
      window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan tanda cek Rekening Koran');
    } finally {
      setCheckBusy(false);
    }
  };

  const handleResetCheckCycle = async () => {
    setCheckBusy(true);
    try {
      const updated = await api.resetRekeningKoranCheck();
      setCheckState(updated);
      setCheckFilterScope('ALL');
      window.dispatchEvent(new CustomEvent('erp:rk-check-updated'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mereset siklus pengecekan');
    } finally {
      setCheckBusy(false);
    }
  };

  const dropdownMitras = useMemo(() => {
    const map = checkState?.checkedMap || {};
    if (checkFilterScope === 'ALL') return sortedMitraList;
    const filtered = sortedMitraList.filter((m) => {
      const st = map[m.id]?.status;
      if (checkFilterScope === 'SUDAH_DICEK') return st === 'SUDAH_DICEK';
      if (checkFilterScope === 'PERLU_TINDAK_LANJUT') return st === 'PERLU_TINDAK_LANJUT';
      return !st;
    });
    // Always keep currently viewed mitra visible in selector value lookup
    if (currentMitraId && !filtered.some((m) => m.id === currentMitraId)) {
      const cur = sortedMitraList.find((m) => m.id === currentMitraId);
      if (cur) return sortMitraAlphabetically([cur, ...filtered]);
    }
    return filtered;
  }, [sortedMitraList, checkState, checkFilterScope, currentMitraId]);

  const [statement, setStatement] = useState<RekeningKoranMitraSummary | null>(null);
  const [fetchedProfilFallback, setFetchedProfilFallback] = useState<ProfilPerusahaan | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [thermalReceipt, setThermalReceipt] = useState<ReceiptData | null>(null);
  const [modalPinjamUangOpen, setModalPinjamUangOpen] = useState<boolean>(false);
  const [modalBersihkanNotaOpen, setModalBersihkanNotaOpen] = useState<boolean>(false);
  const [anakPerusahaanModalOpen, setAnakPerusahaanModalOpen] = useState<boolean>(false);
  const [rekeningTitipModalOpen, setRekeningTitipModalOpen] = useState<boolean>(false);
  const [selectedRekTitipKode, setSelectedRekTitipKode] = useState<string>('');
  const [titipFilterArah, setTitipFilterArah] = useState<'ALL' | 'MASUK' | 'BELANJA' | 'KEMBALI'>('ALL');
  const [kliringModalOpen, setKliringModalOpen] = useState<boolean>(false);
  const [kliringInitialMode, setKliringInitialMode] = useState<KliringModalMode>('KLIRING_SILANG');
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [quickCopied, setQuickCopied] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'TABEL' | 'LEMBAR_CETAK'>('TABEL');
  const [ledgerTab, setLedgerTab] = useState<'SALDO_BERJALAN' | 'HISTORY_SELESAI' | 'NOTA_PROYEK'>('SALDO_BERJALAN');
  const [markupList, setMarkupList] = useState<RekeningKoranMarkupEntry[]>([]);
  const [markupModalTarget, setMarkupModalTarget] = useState<{
    row: RekeningKoranHistoryItem | null;
    existing: RekeningKoranMarkupEntry | null;
  } | null>(null);
  const [titipPayRow, setTitipPayRow] = useState<RekeningKoranHistoryItem | null>(null);
  const [deleteGajiTambangTarget, setDeleteGajiTambangTarget] = useState<RekeningKoranHistoryItem | null>(null);
  const [deletingGajiTambang, setDeletingGajiTambang] = useState<boolean>(false);
  const [deleteGajiTambangError, setDeleteGajiTambangError] = useState<string>('');
  const [bayarGajiTambangModal, setBayarGajiTambangModal] = useState<{
    workerId?: string;
    wageIds?: string[];
  } | null>(null);
  const [editGajiTambangIds, setEditGajiTambangIds] = useState<string[] | null>(null);
  const [historyFilterType, setHistoryFilterType] = useState<
    'SEMUA' | 'MASIH_HUTANG' | 'LUNAS_SELESAI' | 'KLIRING_SINKRON' | 'TUNAI_TRANSFER' | 'NOTA_LALU'
  >('SEMUA');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [downloadHistoryMenuOpen, setDownloadHistoryMenuOpen] = useState<boolean>(false);
  const [downloadingHistoryFormat, setDownloadingHistoryFormat] = useState<
    'xlsx' | 'pdf' | 'csv' | 'jpg' | 'png' | null
  >(null);
  const [downloadTitipMenuOpen, setDownloadTitipMenuOpen] = useState<boolean>(false);
  const [downloadingTitipFormat, setDownloadingTitipFormat] = useState<
    'xlsx' | 'pdf' | 'csv' | 'jpg' | 'png' | null
  >(null);
  const [selectedViewMonths, setSelectedViewMonths] = useState<string[] | null>(null); // null = semua bulan
  const [downloadModalConfig, setDownloadModalConfig] = useState<{
    format: RekeningKoranExportFormat;
    source: 'ALL_HISTORY' | 'CURRENT_VIEW' | 'SALDO_BERJALAN';
  } | null>(null);
  const [showMockupPreview, setShowMockupPreview] = useState<boolean>(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  // Edit / Nego Transaksi States
  const [editingEntry, setEditingEntry] = useState<{
    id: string;
    tanggal: string;
    jenis: string;
    keterangan: string;
    currentNominal: number;
  } | null>(null);
  const [editNominalInput, setEditNominalInput] = useState<string>('');
  const [editTanggalInput, setEditTanggalInput] = useState<string>('');
  const [editKeteranganInput, setEditKeteranganInput] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState<string>('');
  const [editErrorMsg, setEditErrorMsg] = useState<string>('');
  const [universalEditId, setUniversalEditId] = useState<string | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<{
    idTransaksi: string;
    batchItemIds?: string[];
    tanggal: string;
    uraian: string;
    nominal: number;
    keterangan?: string;
  } | null>(null);
  const [deletingTx, setDeletingTx] = useState<boolean>(false);
  const [deleteTxError, setDeleteTxError] = useState<string>('');
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [partnerActionBusy, setPartnerActionBusy] = useState<boolean>(false);
  const [showDivisiMutasi, setShowDivisiMutasi] = useState<boolean>(false);

  // Modal Ubah Status Nota Piutang <-> Nota Kunci (dengan catatan kronologi)
  const [toggleNgunciTarget, setToggleNgunciTarget] = useState<{
    idMitra: string;
    namaMitra: string;
    idNota?: string;
    noNota?: string;
    nominal: number;
    targetNgunci: boolean;
    currentCatatan?: string;
  } | null>(null);
  const [toggleNgunciError, setToggleNgunciError] = useState<string>('');

  // Modal Terima Pembayaran Cepat Piutang / Nota Kunci langsung dari Rekening Mitra
  const [quickPayModal, setQuickPayModal] = useState<{
    open: boolean;
    idNotaTarget?: string;
    noNotaLabel?: string;
    sisaNotaTarget?: number;
    isTargetNgunci?: boolean;
  } | null>(null);
  const [quickPayMetode, setQuickPayMetode] = useState<'TUNAI' | 'TRANSFER' | 'SINKRON'>('TUNAI');
  const [quickPaySinkronMode, setQuickPaySinkronMode] = useState<'POTONG_TITIPAN' | 'KOREKSI_LUNAS'>(
    'KOREKSI_LUNAS'
  );
  const [quickPayRekening, setQuickPayRekening] = useState<string>('BNI01');
  const [quickPayNominalInput, setQuickPayNominalInput] = useState<string>('');
  const [quickPayTanggal, setQuickPayTanggal] = useState<string>(dmyToIsoInput());
  const [quickPayKeterangan, setQuickPayKeterangan] = useState<string>('');
  const [quickPayBusy, setQuickPayBusy] = useState<boolean>(false);
  const [quickPayError, setQuickPayError] = useState<string>('');

  const [previewPhoto, setPreviewPhoto] = useState<{
    imageUrl: string;
    fullImageUrl?: string;
    title: string;
    nomorBukti?: string;
    noNota?: string;
    namaMitra?: string;
    tanggal?: string;
    jenis?: string;
    nominalText?: string;
    nominalValue?: number;
    keterangan?: string;
    targetTxId?: string;
  } | null>(null);

  // Modal Ganti Capture Nota Lalu per transaksi pada Rekening Koran Mitra
  const [replaceFotoTarget, setReplaceFotoTarget] = useState<{
    idTransaksi: string;
    noNota?: string;
    tanggal: string;
    jenis: string;
    nominal: number;
    keterangan?: string;
    initialImages: string[];
  } | null>(null);
  const [replaceFotoImages, setReplaceFotoImages] = useState<string[]>([]);
  const [savingReplaceFoto, setSavingReplaceFoto] = useState<boolean>(false);
  const [replaceFotoError, setReplaceFotoError] = useState<string>('');

  // Modal Edit Tonase Akhir & Harga Deal Penjualan Hasil Bumi langsung dari Rekening Koran Mitra
  const [finalisasiHbTarget, setFinalisasiHbTarget] = useState<{
    noPenjualan: string;
    tanggal: string;
    komoditasNama: string;
    beratAwalKg: number;
    tonaseAkhirKg?: number;
    hargaDealPerKg?: number;
    dpTerkumpul: number;
    bayarBonTerkumpul: number;
    modalHpp: number;
    noSuratJalan?: string;
    isBelumPutus: boolean;
  } | null>(null);
  const [finalisasiTonaseStr, setFinalisasiTonaseStr] = useState<string>('');
  const [finalisasiHargaDisplay, setFinalisasiHargaDisplay] = useState<string>('');
  const [finalisasiKet, setFinalisasiKet] = useState<string>('');
  const [savingFinalisasi, setSavingFinalisasi] = useState<boolean>(false);
  const [finalisasiError, setFinalisasiError] = useState<string>('');

  const openFinalisasiHbModal = (row: RekeningKoranHistoryItem) => {
    const beratAwal = Number(row.beratAwalHbKg) || Number(row.beratTitipBelumPutusKg) || 0;
    const tonaseExisting = Number(row.tonaseAkhirHbKg) || 0;
    const hargaExisting = Number(row.hargaDealHbPerKg) || 0;
    setFinalisasiError('');
    setFinalisasiTonaseStr(tonaseExisting > 0 ? String(tonaseExisting) : '');
    setFinalisasiHargaDisplay(
      hargaExisting > 0 ? Math.round(hargaExisting).toLocaleString('id-ID') : ''
    );
    setFinalisasiKet('');
    setFinalisasiHbTarget({
      noPenjualan: row.idTransaksiInduk || row.id,
      tanggal: row.tanggal,
      komoditasNama: row.komoditasNamaHb || row.itemsDetail?.[0]?.nama || 'Hasil Bumi',
      beratAwalKg: beratAwal,
      tonaseAkhirKg: tonaseExisting > 0 ? tonaseExisting : undefined,
      hargaDealPerKg: hargaExisting > 0 ? hargaExisting : undefined,
      dpTerkumpul: Number(row.dpTerkumpulHb) || 0,
      bayarBonTerkumpul: Number(row.bayarBonTerkumpulHb) || 0,
      modalHpp: Number(row.modalHppHb) || 0,
      noSuratJalan: row.noSuratJalanHb,
      isBelumPutus: Boolean(row.isBelumPutusHarga || row.statusTransaksi === 'BELUM_PUTUS_HARGA'),
    });
  };

  const handleSaveFinalisasiHb = async () => {
    if (!finalisasiHbTarget) return;
    const tonaseNum = Math.round((parseFloat(finalisasiTonaseStr) || 0) * 100) / 100;
    const hargaNum = parseRupiahInput(finalisasiHargaDisplay);
    if (tonaseNum <= 0) {
      setFinalisasiError('Masukkan Tonase Akhir (Kg) lebih dari 0.');
      return;
    }
    if (hargaNum <= 0) {
      setFinalisasiError('Masukkan Harga Deal per Kg (Rp) lebih dari 0.');
      return;
    }
    setSavingFinalisasi(true);
    setFinalisasiError('');
    try {
      const res = await api.finalisasiPenjualanHasilBumi(finalisasiHbTarget.noPenjualan, {
        tonaseAkhirKg: tonaseNum,
        hargaDealPerKg: hargaNum,
        keterangan: finalisasiKet.trim() || undefined,
      });
      setFinalisasiHbTarget(null);
      setEditSuccessMsg(
        `Tonase Akhir (${tonaseNum.toLocaleString('id-ID')} Kg) & Harga Deal (${formatRupiah(hargaNum)}/Kg) untuk ${finalisasiHbTarget.noPenjualan} berhasil disimpan. Nilai Deal: ${formatRupiah(res.totalNilaiDeal)} · DP Masuk: ${formatRupiah(res.totalDpTerkumpul)} · Sisa Piutang: ${formatRupiah(res.sisaPiutang)}.`
      );
      if (currentMitraId) {
        await loadStatementData(currentMitraId, true);
      }
      onRefreshParent?.();
    } catch (err: any) {
      setFinalisasiError(err?.message || 'Gagal menyimpan Tonase Akhir & Harga Deal.');
    } finally {
      setSavingFinalisasi(false);
    }
  };

  const openReplaceFotoModal = (target: {
    idTransaksi: string;
    noNota?: string;
    tanggal: string;
    jenis: string;
    nominal: number;
    keterangan?: string;
    rawFotoUrl?: string;
  }) => {
    const imgs = (target.rawFotoUrl || '')
      .split('|||')
      .map((s) => s.trim())
      .filter(Boolean);
    setReplaceFotoError('');
    setReplaceFotoImages(imgs);
    setReplaceFotoTarget({
      idTransaksi: target.idTransaksi,
      noNota: target.noNota,
      tanggal: target.tanggal,
      jenis: target.jenis,
      nominal: target.nominal,
      keterangan: target.keterangan,
      initialImages: imgs,
    });
  };

  const handleSaveReplaceFoto = async (imagesToSave: string[]) => {
    if (!replaceFotoTarget) return;
    setSavingReplaceFoto(true);
    setReplaceFotoError('');
    try {
      const cleanImages = imagesToSave.map((s) => s.trim()).filter(Boolean);
      const res = await api.gantiFotoNotaTransaksi({
        idTransaksi: replaceFotoTarget.idTransaksi,
        idMitra: statement?.idMitra || currentMitraId,
        fotoNotaList: cleanImages,
        fotoNota: cleanImages.join('|||'),
        attachment_url: cleanImages[0] || undefined,
        user: 'Kasir/Admin',
      });
      setReplaceFotoTarget(null);
      setReplaceFotoImages([]);
      setEditSuccessMsg(res.message);
      setTimeout(() => setEditSuccessMsg(''), 6000);
      if (currentMitraId) {
        await loadStatementData(currentMitraId, true);
      }
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      onRefreshParent?.();
    } catch (err: any) {
      setReplaceFotoError(err.message || 'Gagal menyimpan capture foto nota baru');
    } finally {
      setSavingReplaceFoto(false);
    }
  };

  // Quick Edit Profil / Role Mitra langsung dari Rekening Koran (mis. ubah menjadi Mitra Buyer)
  const [editProfilRoleOpen, setEditProfilRoleOpen] = useState(false);
  const [editRoleVal, setEditRoleVal] = useState<RoleMitra>('SUPPLIER_CUSTOMER');
  const [editNamaMitraVal, setEditNamaMitraVal] = useState('');
  const [editTelpMitraVal, setEditTelpMitraVal] = useState('');
  const [editAlamatMitraVal, setEditAlamatMitraVal] = useState('');
  const [savingProfilRole, setSavingProfilRole] = useState(false);
  const [editProfilRoleErr, setEditProfilRoleErr] = useState('');

  const handleOpenEditProfilRole = () => {
    if (!statement) return;
    setEditRoleVal(
      normalizeRoleMitra(statement.role, {
        isAnakPerusahaan: statement.isAnakPerusahaan,
        isKaryawan: statement.isKaryawan,
      })
    );
    setEditNamaMitraVal(statement.namaMitra || '');
    setEditTelpMitraVal(statement.telepon || '');
    setEditAlamatMitraVal(statement.alamat || '');
    setEditProfilRoleErr('');
    setEditProfilRoleOpen(true);
  };

  const handleSaveEditProfilRole = async () => {
    if (!statement) return;
    const cleanNama = editNamaMitraVal.trim();
    if (!cleanNama) {
      setEditProfilRoleErr('Nama mitra tidak boleh kosong');
      return;
    }
    setSavingProfilRole(true);
    setEditProfilRoleErr('');
    try {
      await api.updateMitra(statement.idMitra, {
        nama: cleanNama,
        role: editRoleVal,
        telepon: editTelpMitraVal.trim() || '-',
        alamat: editAlamatMitraVal.trim() || '-',
      });
      setEditProfilRoleOpen(false);
      setEditSuccessMsg(
        `Profil mitra ${cleanNama} diperbarui menjadi "${getRoleMitraLabel(editRoleVal)}"`
      );
      setTimeout(() => setEditSuccessMsg(''), 6000);
      await loadStatementData(statement.idMitra, true);
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      onRefreshParent?.();
    } catch (err: any) {
      setEditProfilRoleErr(err.message || 'Gagal memperbarui profil mitra');
    } finally {
      setSavingProfilRole(false);
    }
  };

  // Recharts: State grafik fluktuasi saldo titipan mitra
  const [showTitipChart, setShowTitipChart] = useState<boolean>(true);
  const [chartIncludeBon, setChartIncludeBon] = useState<boolean>(false);
  const [chartViewFilter, setChartViewFilter] = useState<'SEMUA' | 'MUTASI_TITIP_ONLY'>('SEMUA');

  // Compute chronological fluctuation data for Recharts
  const titipChartData = useMemo(() => {
    if (!statement || !statement.history) return [];

    // Chronological order (oldest to newest)
    const sorted = [...statement.history].sort((a, b) => {
      const [da, ma, ya] = (a.tanggal || '').split('/').map(Number);
      const [db, mb, yb] = (b.tanggal || '').split('/').map(Number);
      const timeA = new Date(ya, (ma || 1) - 1, da || 1).getTime();
      const timeB = new Date(yb, (mb || 1) - 1, db || 1).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return (a.jam || '').localeCompare(b.jam || '');
    });

    let runningTitip = 0;
    const rawPoints = sorted.map((item, idx) => {
      const jenisUpper = (item.jenis || '').toUpperCase();
      const isTitipMasuk =
        item.kategoriMutasiHak === 'TITIP_MASUK' ||
        item.kategoriMutasiHak === 'UPAH_TERCATAT' ||
        item.kategoriMutasiHak === 'UPAH_SUDAH_CAIR' ||
        (!item.kategoriMutasiHak &&
          ((jenisUpper.includes('TITIP') &&
            !jenisUpper.includes('PENCAIRAN') &&
            !jenisUpper.includes('POTONG TITIPAN')) ||
            jenisUpper.includes('PINJAMAN UANG PT KE MITRA') ||
            jenisUpper.includes('UPAH KERJA') ||
            jenisUpper.includes('GAJI BULANAN')));
      const isTitipKeluar =
        item.kategoriMutasiHak === 'TITIP_CAIR' ||
        item.kategoriMutasiHak === 'SLIP_GAJI' ||
        (!item.kategoriMutasiHak &&
          ((jenisUpper.includes('PENCAIRAN') && jenisUpper.includes('TITIP')) ||
            jenisUpper.includes('POTONG TITIPAN') ||
            jenisUpper.includes('PEMBAYARAN GAJI KARYAWAN')));

      const nominalItem =
        item.nominalMutasiHak ||
        (item.itemsDetail && item.itemsDetail[0]?.subtotal) ||
        item.kredit ||
        item.debet ||
        0;

      let deltaTitip = 0;
      if (isTitipMasuk) {
        deltaTitip = nominalItem;
        runningTitip += deltaTitip;
      } else if (isTitipKeluar) {
        deltaTitip = -nominalItem;
        runningTitip = Math.max(0, runningTitip - nominalItem);
      }

      return {
        pointIndex: idx + 1,
        id: item.id,
        tanggal: item.tanggal,
        jam: item.jam,
        timeLabel: `${item.tanggal.slice(0, 5)}`,
        fullTime: `${item.tanggal} ${item.jam}`,
        jenis: item.jenis.replace(/_/g, ' '),
        keterangan: item.keterangan || '-',
        isTitipMutation: isTitipMasuk || isTitipKeluar,
        deltaTitip,
        saldoTitip: runningTitip,
        saldoBon: item.saldoAkumulasi || 0,
      };
    });

    if (chartViewFilter === 'MUTASI_TITIP_ONLY') {
      const filtered = rawPoints.filter((p) => p.isTitipMutation);
      if (filtered.length > 0) return filtered;
    }

    if (rawPoints.length === 0) {
      return [
        {
          pointIndex: 1,
          id: 'AWAL',
          tanggal: 'Awal',
          jam: '00:00',
          timeLabel: 'Awal',
          fullTime: 'Saldo Awal',
          jenis: 'Saldo Awal',
          keterangan: 'Belum ada transaksi mutasi',
          isTitipMutation: false,
          deltaTitip: 0,
          saldoTitip: statement.totalTitip || 0,
          saldoBon: statement.totalBonKeseluruhan || 0,
        },
      ];
    }

    return rawPoints;
  }, [statement, chartViewFilter]);

  const chartStats = useMemo(() => {
    if (!titipChartData || titipChartData.length === 0) {
      return { maxTitip: 0, minTitip: 0, totalTitipMutasi: 0, lastSaldo: 0 };
    }
    let max = 0;
    let min = Infinity;
    let titipMutasiCount = 0;
    titipChartData.forEach((p) => {
      if (p.saldoTitip > max) max = p.saldoTitip;
      if (p.saldoTitip < min) min = p.saldoTitip;
      if (p.isTitipMutation) titipMutasiCount++;
    });
    if (min === Infinity) min = 0;
    const lastSaldo = titipChartData[titipChartData.length - 1]?.saldoTitip || 0;
    return { maxTitip: max, minTitip: min, totalTitipMutasi: titipMutasiCount, lastSaldo };
  }, [titipChartData]);

  const handleResetCurrentMitra = async () => {
    if (!currentMitraId) return;
    setPartnerActionBusy(true);
    setErrorMsg('');
    try {
      const res = await api.resetSaldoMitra(currentMitraId);
      setConfirmResetOpen(false);
      setEditSuccessMsg(res.message);
      setTimeout(() => setEditSuccessMsg(''), 7000);
      await loadStatementData(currentMitraId, true);
      onRefreshParent?.();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengosongkan saldo mitra');
    } finally {
      setPartnerActionBusy(false);
    }
  };

  const handleDeleteCurrentMitra = async () => {
    if (!currentMitraId) return;
    setPartnerActionBusy(true);
    setErrorMsg('');
    try {
      const nextMitra = mitraList.find((m) => m.id !== currentMitraId);
      await api.deleteMitra(currentMitraId);
      setConfirmDeleteOpen(false);
      onRefreshParent?.();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
      if (nextMitra) {
        onSelectMitra(nextMitra.id);
      } else {
        setStatement(null);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menghapus mitra');
    } finally {
      setPartnerActionBusy(false);
    }
  };

  const availableBanks = useMemo(
    () => rekeningList.filter((r) => !r.isVirtual && r.kode !== 'KAS01' && r.status === 'AKTIF'),
    [rekeningList]
  );

  const openModalUbahStatusNota = (opts: {
    idNota?: string;
    noNota?: string;
    nominal: number;
    targetNgunci: boolean;
    currentCatatan?: string;
  }) => {
    if (!statement) return;
    setToggleNgunciError('');
    setToggleNgunciTarget({
      idMitra: statement.idMitra,
      namaMitra: statement.namaMitra,
      idNota: opts.idNota,
      noNota: opts.noNota,
      nominal: opts.nominal,
      targetNgunci: opts.targetNgunci,
      currentCatatan: opts.currentCatatan ?? statement.catatanNgunci,
    });
  };

  const handleConfirmToggleNotaNgunci = async (catatanNgunci: string) => {
    if (!toggleNgunciTarget) return;
    setPartnerActionBusy(true);
    setToggleNgunciError('');
    setErrorMsg('');
    try {
      const res = await api.setStatusNotaNgunci({
        idMitra: toggleNgunciTarget.idMitra,
        idNota: toggleNgunciTarget.idNota,
        isNotaNgunci: toggleNgunciTarget.targetNgunci,
        catatanNgunci: catatanNgunci.trim() || undefined,
      });
      setToggleNgunciTarget(null);
      setEditSuccessMsg(res.message);
      setTimeout(() => setEditSuccessMsg(''), 6000);
      await loadStatementData(toggleNgunciTarget.idMitra, true);
      onRefreshParent?.();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));
    } catch (err: any) {
      setToggleNgunciError(err.message || 'Gagal memperbarui status Nota Kunci');
    } finally {
      setPartnerActionBusy(false);
    }
  };

  const openQuickPayModal = (opts?: {
    idNotaTarget?: string;
    noNotaLabel?: string;
    sisaNotaTarget?: number;
    isTargetNgunci?: boolean;
  }) => {
    if (!statement) return;
    const bonKotor = statement.totalBonKeseluruhan || 0;
    // Gunakan saldo titipan hasil bumi/pinjaman murni (TIDAK termasuk Hak Gaji Belum Cair karyawan)
    const titipPanenMurni = statement.totalTitipPanenMurni ?? 0;
    const maksSinkron = Math.min(bonKotor, titipPanenMurni);
    const selisihBonBersih = Math.max(0, bonKotor - titipPanenMurni);

    let defaultMetode: 'TUNAI' | 'TRANSFER' | 'SINKRON' = 'TUNAI';
    let defaultNominal = bonKotor;
    if (selisihBonBersih <= 0 && maksSinkron > 0) {
      defaultMetode = 'SINKRON';
      defaultNominal = maksSinkron;
    }

    const suggestedNominal =
      opts?.sisaNotaTarget && opts.sisaNotaTarget > 0
        ? Math.min(opts.sisaNotaTarget, defaultMetode === 'SINKRON' ? maksSinkron : bonKotor)
        : defaultNominal;

    setQuickPayMetode(defaultMetode);
    setQuickPaySinkronMode(maksSinkron > 0 ? 'POTONG_TITIPAN' : 'KOREKSI_LUNAS');
    setQuickPayRekening(availableBanks[0]?.kode || 'BNI01');
    setQuickPayNominalInput(suggestedNominal > 0 ? String(suggestedNominal) : '');
    setQuickPayTanggal(dmyToIsoInput());
    setQuickPayKeterangan(
      opts?.noNotaLabel
        ? `Pembayaran piutang nota ${opts.noNotaLabel}${opts.isTargetNgunci ? ' (Nota Kunci)' : ''}`
        : (statement.nominalNotaNgunci || 0) > 0
        ? `Pembayaran cicilan/pelunasan Nota Kunci mitra ${statement.namaMitra}`
        : `Pembayaran pelunasan piutang mitra ${statement.namaMitra}`
    );
    setQuickPayError('');
    setQuickPayModal({
      open: true,
      idNotaTarget: opts?.idNotaTarget,
      noNotaLabel: opts?.noNotaLabel,
      sisaNotaTarget: opts?.sisaNotaTarget,
      isTargetNgunci: opts?.isTargetNgunci,
    });
  };

  const handleSubmitQuickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statement || !quickPayModal) return;
    const nominal = Math.round(Number(quickPayNominalInput) || 0);
    if (nominal <= 0) {
      setQuickPayError('Nominal pembayaran harus lebih dari Rp 0');
      return;
    }

    const titipAktifNow = statement.totalTitipPanenMurni ?? 0;
    const useKoreksiTanpaPotongTitipan =
      quickPayMetode === 'SINKRON' &&
      (quickPaySinkronMode === 'KOREKSI_LUNAS' || titipAktifNow <= 0);

    setQuickPayBusy(true);
    setQuickPayError('');
    try {
      const result = await api.processBayarBon({
        idMitra: statement.idMitra,
        nominalBayar: nominal,
        metode: quickPayMetode,
        rekeningTujuan:
          quickPayMetode === 'SINKRON'
            ? 'SINKRON'
            : quickPayMetode === 'TRANSFER'
            ? quickPayRekening
            : 'KAS01',
        tanggal: quickPayTanggal || undefined,
        keterangan: quickPayKeterangan.trim() || undefined,
        idNotaTarget: quickPayModal.idNotaTarget,
        koreksiTanpaPotongTitipan: useKoreksiTanpaPotongTitipan,
      });

      setQuickPayModal(null);
      await loadStatementData(statement.idMitra, true);
      onRefreshParent?.();
      window.dispatchEvent(new CustomEvent('erp:data-updated'));

      const pengurangKunci = result.nominalPengurangNotaNgunci || 0;
      const msgKunci =
        pengurangKunci > 0
          ? ` · Otomatis mengurangi Nominal Tidak Bisa Kembali sebesar ${formatRupiah(pengurangKunci)} (Sisa Nota Kunci: ${formatRupiah(result.sisaNotaNgunciSetelah || 0)})`
          : '';
      setEditSuccessMsg(
        `Pembayaran ${formatRupiah(result.nominalBayar)} berhasil dicatat (${result.idTransaksi})${msgKunci}`
      );
      setTimeout(() => setEditSuccessMsg(''), 8000);

      if (onSuccessReceipt) {
        const isResultSinkron = result.metode === 'SINKRON' || result.rekeningTujuan === 'SINKRON';
        const isPotongTitip = (result.nominalPotongTitipanOtomatis || 0) > 0;
        const detailRows: ReceiptData['detailRows'] = [
          { label: 'Nama Mitra', value: result.namaMitra },
          {
            label: 'Metode Pembayaran',
            value: isResultSinkron
              ? isPotongTitip
                ? 'SINKRON (Potong Titipan / Uang Hasil Bumi)'
                : 'SINKRON (Koreksi Lunas Pencatatan · Rp 0 Kas)'
              : `${result.metode} (${result.rekeningTujuan})`,
          },
          { label: 'Total Piutang Sebelum Bayar', value: result.totalBonSebelum },
          { label: 'Nominal Pembayaran Diterima', value: result.nominalBayar, isTotal: true },
          {
            label: 'Sisa Piutang Setelah Bayar',
            value: result.sisaBonSetelah,
            highlight: result.sisaBonSetelah > 0,
          },
        ];
        if (pengurangKunci > 0) {
          detailRows.push({
            label: 'Nominal Nota Kunci Sebelum Bayar',
            value: result.sisaNotaNgunciSebelum || pengurangKunci,
          });
          detailRows.push({
            label: 'Otomatis Mengurangi Uang Tidak Bisa Kembali',
            value: `- ${formatRupiah(pengurangKunci)}`,
          });
          detailRows.push({
            label: 'Sisa Nominal Nota Kunci Setelah Bayar',
            value: result.sisaNotaNgunciSetelah || 0,
          });
        }
        onSuccessReceipt({
          title: 'KUITANSI PEMBAYARAN PIUTANG MITRA',
          subtitle:
            pengurangKunci > 0
              ? 'Pembayaran Mitra Berstatus Nota Kunci — Otomatis Mengurangi Uang Tidak Bisa Kembali'
              : result.sisaBonSetelah === 0
              ? 'Status: LUNAS PENUH'
              : 'Status: PEMBAYARAN SEBAGIAN (ANGSURAN)',
          nomorTransaksi: result.idTransaksi,
          tanggal: result.tanggal,
          jam: result.jam,
          mitra: result.namaMitra,
          rekening: result.rekeningTujuan,
          kategori: 'BAYAR_BON',
          detailRows,
          catatan: result.keterangan,
          kasir: 'Kasir Wijaya Agro',
        });
      }
    } catch (err: any) {
      setQuickPayError(err.message || 'Gagal memproses pembayaran piutang');
    } finally {
      setQuickPayBusy(false);
    }
  };

  const loadStatementData = async (id: string, silent = false) => {
    if (!id) return;
    if (!silent && statement?.idMitra !== id) setLoading(true);
    setErrorMsg('');
    try {
      const data = await api.getRekeningKoranMitra(id);
      setStatement(data);
      api
        .getRekeningKoranMarkup(id)
        .then((list) => setMarkupList(list))
        .catch(() => {});
    } catch (err: any) {
      if (!silent) setErrorMsg(err.message || 'Gagal memuat rekening koran mitra');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!currentMitraId) return;
    loadStatementData(currentMitraId, false);
  }, [currentMitraId, profilPerusahaan?.updateTerakhir]);

  useEffect(() => {
    const onErpUpdated = () => {
      if (currentMitraId) {
        loadStatementData(currentMitraId, true);
      }
    };
    window.addEventListener('erp:data-updated', onErpUpdated);
    return () => window.removeEventListener('erp:data-updated', onErpUpdated);
  }, [currentMitraId]);

  useEffect(() => {
    if (!profilPerusahaan) {
      api
        .getProfilPerusahaan()
        .then((res) => {
          if (res) setFetchedProfilFallback(res);
        })
        .catch(() => {});
    }
  }, [profilPerusahaan]);

  const activeProfil = useMemo<ProfilPerusahaan>(() => {
    const src = profilPerusahaan || statement?.profilPerusahaan || fetchedProfilFallback;
    const rawAlamat = src?.alamat?.trim();
    const rawTelp = src?.telepon?.trim();
    const rawEmail = src?.email?.trim();
    return {
      namaPerusahaan: src?.namaPerusahaan?.trim() || 'PT WIJAYA AGRO PERKASA',
      badanHukum: src?.badanHukum?.trim() || 'PT (Perseroan Terbatas)',
      alamat:
        rawAlamat && rawAlamat !== '-'
          ? rawAlamat
          : 'Jl Kalangan Desa Simpang Luas, Kec. Sungai Are, OKUS SUMSEL',
      telepon:
        rawTelp && rawTelp !== '-'
          ? rawTelp
          : 'KASIR 0821 44 999 305 | ADM 0812 2000 3305',
      email: rawEmail && rawEmail !== '-' ? rawEmail : 'wijayaagroperkasa@gmail.com',
      penanggungJawab: src?.penanggungJawab?.trim() || 'KASIR / ADM KEUANGAN',
      rekeningUtama: src?.rekeningUtama?.trim() || 'KAS01',
      catatanHeaderNota: src?.catatanHeaderNota?.trim() || '',
      updateTerakhir: src?.updateTerakhir,
    };
  }, [profilPerusahaan, statement?.profilPerusahaan, fetchedProfilFallback]);

  const activeRekeningUtama = useMemo(() => {
    const found = rekeningList.find((r) => r.kode === activeProfil.rekeningUtama);
    if (found) {
      return {
        kode: found.kode,
        nama: found.nama,
        nomorRekening: found.nomorRekening,
        atasNama: found.atasNama,
      };
    }
    return statement?.rekeningUtamaDetail;
  }, [rekeningList, activeProfil.rekeningUtama, statement?.rekeningUtamaDetail]);

  const parseDateMs = (tgl?: string, jam?: string) => {
    const [dd, mm, yyyy] = String(tgl || '').split('/').map(Number);
    const [hh, min, ss] = String(jam || '00:00:00').split(':').map(Number);
    if (yyyy && mm && dd) {
      return new Date(yyyy, mm - 1, dd, hh || 0, min || 0, ss || 0).getTime();
    }
    return 0;
  };

  // Pisahkan Saldo Sedang Berjalan (Piutang & Titip belum cair/lunas) vs History Transaksi Selesai (Lunas & Cair)
  // Urutkan secara kronologis berdasarkan tanggal transaksi (DD/MM/YYYY) dan jam
  const historyBerjalanList = useMemo<RekeningKoranHistoryItem[]>(() => {
    if (!statement) return [];
    const raw = Array.isArray(statement.historySaldoBerjalan)
      ? statement.historySaldoBerjalan
      : (statement.history || []).filter((h) => h.isSaldoBerjalan !== false);
    return [...raw].sort((a, b) => parseDateMs(a.tanggal, a.jam) - parseDateMs(b.tanggal, b.jam));
  }, [statement]);

  // Tab 2: History Transaksi Mitra — tampilkan SELURUH transaksi mitra (Sinkron, Transfer, Tunai, Kliring Silang,
  // Kasbon, Titip, maupun Nota Lalu yang masih ada sangkutan hutang ataupun sudah lunas), diurutkan terbaru lebih dulu.
  const allMitraHistoryList = useMemo<RekeningKoranHistoryItem[]>(() => {
    if (!statement) return [];
    const raw = Array.isArray(statement.history) ? statement.history : [];
    return [...raw].sort((a, b) => parseDateMs(b.tanggal, b.jam) - parseDateMs(a.tanggal, a.jam));
  }, [statement]);

  const historySelesaiList = useMemo<RekeningKoranHistoryItem[]>(() => {
    const q = historySearch.trim().toLowerCase();
    return allMitraHistoryList.filter((h) => {
      if (historyFilterType === 'MASIH_HUTANG') {
        const hasDebt = h.debet > 0 && (h.sisaPiutangNota ?? h.piutangBerjalan ?? 0) > 0;
        const hasTitipBerjalan = h.kategoriMutasiHak === 'TITIP_MASUK' && (h.titipBerjalan ?? 0) > 0;
        if (!hasDebt && !hasTitipBerjalan && !h.isSaldoBerjalan) return false;
      } else if (historyFilterType === 'LUNAS_SELESAI') {
        if (h.isSaldoBerjalan) return false;
      } else if (historyFilterType === 'KLIRING_SINKRON') {
        const jUp = (h.jenis || '').toUpperCase();
        const mUp = (h.metodePembayaran || '').toUpperCase();
        const sUp = (h.statusTransaksi || '').toUpperCase();
        if (
          !jUp.includes('KLIRING') &&
          !jUp.includes('SINKRON') &&
          mUp !== 'KLIRING_SILANG' &&
          mUp !== 'SINKRON' &&
          sUp !== 'KLIRING_SILANG' &&
          sUp !== 'SINKRON'
        ) {
          return false;
        }
      } else if (historyFilterType === 'TUNAI_TRANSFER') {
        const jUp = (h.jenis || '').toUpperCase();
        const mUp = (h.metodePembayaran || '').toUpperCase();
        if (
          mUp !== 'TUNAI' &&
          mUp !== 'TRANSFER' &&
          !jUp.includes('TUNAI') &&
          !jUp.includes('TRANSFER')
        ) {
          return false;
        }
      } else if (historyFilterType === 'NOTA_LALU') {
        if (!h.isNotaLalu && !h.noNotaLalu && !(h.jenis || '').toUpperCase().includes('NOTA LALU')) {
          return false;
        }
      }

      if (q) {
        const itemsText = (h.itemsDetail || []).map((i) => i.nama).join(' ');
        const haystack = [
          h.id,
          h.idTransaksiInduk,
          h.tanggal,
          h.jenis,
          h.keterangan,
          h.catatanTransaksi,
          h.noNotaLalu,
          h.rincianNotaLalu,
          h.noNotaToko,
          h.metodePembayaran,
          h.rekeningKode,
          itemsText,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [allMitraHistoryList, historyFilterType, historySearch]);

  const rawTabRows = ledgerTab === 'SALDO_BERJALAN' ? historyBerjalanList : historySelesaiList;

  const markupByTxId = useMemo(() => {
    const m = new Map<string, RekeningKoranMarkupEntry>();
    for (const e of markupList) m.set(e.idTransaksi, e);
    return m;
  }, [markupList]);

  const getViewRowPiutang = (row: RekeningKoranHistoryItem) =>
    ledgerTab === 'SALDO_BERJALAN'
      ? row.piutangBerjalan ?? row.sisaPiutangNota ?? row.debet
      : row.debet;

  const getViewRowTitip = (row: RekeningKoranHistoryItem) =>
    ledgerTab === 'SALDO_BERJALAN'
      ? row.titipBerjalan ?? (row.kredit === 0 ? row.nominalMutasiHak || 0 : 0)
      : row.kredit > 0
      ? row.kredit
      : row.nominalMutasiHak || (row.debet === 0 ? row.nominalTransaksi || 0 : 0);

  const availableViewMonths = useMemo(
    () =>
      getAvailableMonthsFromRows(
        rawTabRows,
        getViewRowPiutang,
        getViewRowTitip,
        ledgerTab === 'SALDO_BERJALAN' ? 'ASC' : 'DESC'
      ),
    [rawTabRows, ledgerTab]
  );

  // Reset checklist bulan layar saat ganti mitra atau tab
  useEffect(() => {
    setSelectedViewMonths(null);
  }, [currentMitraId, ledgerTab]);

  const effectiveViewSelectedMonths = useMemo(() => {
    if (selectedViewMonths === null) return undefined;
    if (selectedViewMonths.length >= availableViewMonths.length) return undefined;
    return selectedViewMonths;
  }, [selectedViewMonths, availableViewMonths.length]);

  const isAllViewMonthsChecked =
    selectedViewMonths === null ||
    (availableViewMonths.length > 0 && selectedViewMonths.length >= availableViewMonths.length);

  const activeViewMonthSet = useMemo(() => {
    if (selectedViewMonths === null) {
      return new Set(availableViewMonths.map((m) => m.key));
    }
    return new Set(selectedViewMonths);
  }, [selectedViewMonths, availableViewMonths]);

  const viewPeriodeInfo = useMemo(
    () => buildPeriodeLabel(availableViewMonths, effectiveViewSelectedMonths),
    [availableViewMonths, effectiveViewSelectedMonths]
  );

  const displayedRows = useMemo(() => {
    if (selectedViewMonths !== null && selectedViewMonths.length === 0) return [];
    return filterRowsBySelectedMonths(rawTabRows, effectiveViewSelectedMonths);
  }, [rawTabRows, selectedViewMonths, effectiveViewSelectedMonths]);

  const groupedDisplayedEntries = useMemo(
    () => buildMonthGroupedSequence(displayedRows, getViewRowPiutang, getViewRowTitip),
    [displayedRows, ledgerTab]
  );

  const toggleViewMonthKey = (key: string) => {
    const allKeys = availableViewMonths.map((m) => m.key);
    setSelectedViewMonths((prev) => {
      const base = prev === null ? allKeys : prev;
      const next = base.includes(key)
        ? base.filter((k) => k !== key)
        : [...base, key];
      return next.length >= allKeys.length ? null : next;
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const nom = Number(editNominalInput);
    if (!nom || nom <= 0) {
      setEditErrorMsg('Nominal transaksi harus lebih dari Rp 0');
      return;
    }

    setSavingEdit(true);
    setEditErrorMsg('');
    setEditSuccessMsg('');
    try {
      await api.updateStatementEntry({
        idTransaksi: editingEntry.id,
        nominalBaru: nom,
        tanggalBaru: editTanggalInput.trim() || undefined,
        keteranganBaru: editKeteranganInput.trim() || undefined,
      });

      setEditSuccessMsg('Transaksi berhasil disinkronkan & nominal nego diperbarui!');
      setTimeout(() => {
        setEditingEntry(null);
        if (currentMitraId) loadStatementData(currentMitraId);
        if (onRefreshParent) onRefreshParent();
      }, 700);
    } catch (err: any) {
      setEditErrorMsg(err.message || 'Gagal memperbarui transaksi');
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePrintClick = () => {
    if (!statement) {
      if (currentMitraId) {
        setLoading(true);
        api
          .getRekeningKoranMitra(currentMitraId)
          .then((data) => {
            setStatement(data);
            setShowPrintModal(true);
          })
          .catch((err) => {
            setErrorMsg(err.message || 'Gagal memuat rekening koran');
          })
          .finally(() => setLoading(false));
      }
      return;
    }
    setShowPrintModal(true);
  };

  const handlePrintThermalMitra = (scopeOverride?: 'SALDO_BERJALAN' | 'SEMUA_HISTORY') => {
    if (!statement) return;
    setDownloadHistoryMenuOpen(false);
    const activeScope =
      scopeOverride || (ledgerTab === 'SALDO_BERJALAN' ? 'SALDO_BERJALAN' : 'SEMUA_HISTORY');
    const targetRows =
      activeScope === 'SALDO_BERJALAN' ? historyBerjalanList : historySelesaiList;
    const scopeLabel =
      activeScope === 'SALDO_BERJALAN'
        ? `Saldo Berjalan (${historyBerjalanList.length} Transaksi)`
        : `History — ${getHistoryFilterLabel()} (${historySelesaiList.length} Transaksi)`;

    setThermalReceipt(
      buildThermalReceiptPiutangHutangMitra(statement, {
        scope: activeScope,
        customRows: targetRows,
        scopeLabel,
      })
    );
  };

  const handleQuickCopy = () => {
    if (!statement) return;
    const sisaBayarNet =
      statement.sisaBonBersih ??
      Math.max(0, (statement.totalBonKeseluruhan || 0) - (statement.totalTitip || 0));
    const sisaTitipNet =
      statement.sisaTitipanBersih ??
      Math.max(0, (statement.totalTitip || 0) - (statement.totalBonKeseluruhan || 0));
    const netSummaryLine =
      sisaBayarNet > 0
        ? `*YANG HARUS DIBAYAR (PIUTANG BERSIH): ${formatRupiah(sisaBayarNet)}*`
        : sisaTitipNet > 0
        ? `*SISA HUTANG PT KE MITRA (TITIP BERSIH): ${formatRupiah(sisaTitipNet)}*`
        : `*POSISI SALDO AKHIR: LUNAS / IMPAS (Rp 0)*`;
    const lines = [
      `*REKENING KORAN MITRA - ${activeProfil.namaPerusahaan}*`,
      `Alamat PT: ${activeProfil.alamat} | Telp: ${activeProfil.telepon}`,
      `Mitra: ${statement.namaMitra} (${statement.kodeMitra}) - ${statement.role}`,
      `Total Kasbon Barang: ${formatRupiah(statement.totalKasbonBarang)}`,
      `Total Kasbon Uang: ${formatRupiah(statement.totalKasbonUang)}`,
      `Total Piutang Kotor: ${formatRupiah(statement.totalBonKeseluruhan)}`,
      `Titip Hasil Bumi / Saldo Titipan: ${formatRupiah(statement.totalTitip)}`,
      netSummaryLine,
      `Jumlah Riwayat Transaksi: ${statement.history.length}`,
      `Penanggung Jawab: ${activeProfil.penanggungJawab}`,
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setQuickCopied(true);
      setTimeout(() => setQuickCopied(false), 2500);
    });
  };

  const getHistoryFilterLabel = () => {
    const filterMap: Record<typeof historyFilterType, string> = {
      SEMUA: 'Semua Transaksi',
      MASIH_HUTANG: 'Masih Hutang / Berjalan',
      LUNAS_SELESAI: 'Sudah Lunas / Cair',
      KLIRING_SINKRON: 'Kliring Silang & Sinkron',
      TUNAI_TRANSFER: 'Tunai & Transfer',
      NOTA_LALU: 'Nota Lalu',
    };
    const base = filterMap[historyFilterType] || 'Semua Transaksi';
    return historySearch.trim() ? `${base} (Cari: "${historySearch.trim()}")` : base;
  };

  const handleDownloadHistoryTransaksi = (
    format: RekeningKoranExportFormat,
    source: 'ALL_HISTORY' | 'CURRENT_VIEW' | 'SALDO_BERJALAN'
  ) => {
    if (!statement) return;
    setDownloadHistoryMenuOpen(false);
    setDownloadModalConfig({ format, source });
  };

  const executeDownloadHistoryTransaksi = async (params: {
    format: RekeningKoranExportFormat;
    source: 'ALL_HISTORY' | 'CURRENT_VIEW' | 'SALDO_BERJALAN';
    selectedMonths?: string[];
    includeMonthDividers: boolean;
    includeNotaProofs: boolean;
    periodeLabel: string;
  }) => {
    if (!statement) return;
    const { format, source, selectedMonths, includeMonthDividers, includeNotaProofs, periodeLabel } =
      params;
    setDownloadHistoryMenuOpen(false);
    setDownloadingHistoryFormat(format);
    setErrorMsg('');

    const isSaldoBerjalanView =
      source === 'SALDO_BERJALAN' || (source === 'CURRENT_VIEW' && ledgerTab === 'SALDO_BERJALAN');
    const baseTargetRows =
      source === 'ALL_HISTORY'
        ? allMitraHistoryList
        : source === 'SALDO_BERJALAN'
        ? historyBerjalanList
        : ledgerTab === 'HISTORY_SELESAI'
        ? historySelesaiList
        : historyBerjalanList;
    const filteredCount = filterRowsBySelectedMonths(baseTargetRows, selectedMonths).length;
    const scopeLabel =
      source === 'ALL_HISTORY'
        ? `Seluruh History Transaksi (${filteredCount} Transaksi)`
        : isSaldoBerjalanView
        ? `Saldo Berjalan (${filteredCount} Transaksi)`
        : `History Transaksi — ${getHistoryFilterLabel()} (${filteredCount} Transaksi)`;
    const shortScopeTitle = isSaldoBerjalanView ? 'Rekening Koran Berjalan' : 'History Transaksi';

    try {
      if (format === 'xlsx') {
        const filename = exportHistoryMitraToXlsx(statement, baseTargetRows, activeProfil, {
          isSaldoBerjalanOnly: isSaldoBerjalanView,
          scopeLabel,
          filterLabel:
            source === 'ALL_HISTORY'
              ? 'Semua Transaksi'
              : isSaldoBerjalanView
              ? 'Saldo Berjalan'
              : getHistoryFilterLabel(),
          selectedMonths,
          periodeLabel,
          includeMonthDividers,
        });
        setEditSuccessMsg(
          `${shortScopeTitle} (${periodeLabel}) berhasil diunduh ke Excel (${filename} · ${filteredCount} transaksi).`
        );
      } else if (format === 'csv') {
        const filename = exportHistoryMitraToCsv(statement, baseTargetRows, {
          isSaldoBerjalanOnly: isSaldoBerjalanView,
          scopeLabel,
          selectedMonths,
          periodeLabel,
          includeMonthDividers,
        });
        setEditSuccessMsg(
          `${shortScopeTitle} (${periodeLabel}) berhasil diunduh ke CSV (${filename} · ${filteredCount} transaksi).`
        );
      } else if (format === 'jpg' || format === 'png') {
        const res = await exportRekeningKoranToImage(statement, activeProfil, activeRekeningUtama, {
          format,
          printScope: isSaldoBerjalanView ? 'SALDO_BERJALAN' : 'SEMUA_HISTORY',
          includeNotaProofs,
          customRows: baseTargetRows,
          scopeLabel: isSaldoBerjalanView ? 'SALDO BERJALAN' : 'HISTORY TRANSAKSI MITRA',
          selectedMonths,
          periodeLabel,
          includeMonthDividers,
        });
        setEditSuccessMsg(
          `${shortScopeTitle} (${periodeLabel}) berhasil diunduh sebagai gambar ${format.toUpperCase()} (${res.filenames[0]}${res.pageCount > 1 ? ` · ${res.pageCount} halaman` : ''}).`
        );
      } else {
        await exportRekeningKoranToPdf(statement, activeProfil, activeRekeningUtama, {
          printScope: isSaldoBerjalanView ? 'SALDO_BERJALAN' : 'SEMUA_HISTORY',
          includeNotaProofs,
          customRows: baseTargetRows,
          scopeLabel: isSaldoBerjalanView ? 'SALDO BERJALAN' : 'HISTORY TRANSAKSI MITRA',
          selectedMonths,
          periodeLabel,
          includeMonthDividers,
        });
        setEditSuccessMsg(
          `${shortScopeTitle} (${periodeLabel}) berhasil diunduh dalam format PDF (${filteredCount} transaksi).`
        );
      }
      setDownloadModalConfig(null);
      setTimeout(() => setEditSuccessMsg(''), 6000);
    } catch (err: any) {
      setErrorMsg(err?.message || `Gagal mengunduh ${shortScopeTitle} (${format.toUpperCase()})`);
    } finally {
      setDownloadingHistoryFormat(null);
    }
  };

  const handleDownloadRekeningTitip = async (
    format: 'xlsx' | 'pdf' | 'csv' | 'jpg' | 'png',
    targetAudit?: RekeningTitipAuditSummary,
    usePanelFilter = false
  ) => {
    const titipList = statement?.rekeningTitipList || [];
    const activeAudit =
      targetAudit ||
      titipList.find((t) => t.kodeRekening === selectedRekTitipKode) ||
      titipList[0];
    if (!activeAudit) return;

    const activeArah = usePanelFilter ? titipFilterArah : 'ALL';
    setDownloadTitipMenuOpen(false);
    setDownloadHistoryMenuOpen(false);
    setDownloadingTitipFormat(format);
    setErrorMsg('');

    try {
      if (format === 'pdf') {
        const fn = await exportRekeningTitipToPdf(activeAudit, activeProfil, {
          filterArah: activeArah,
        });
        setEditSuccessMsg(
          `Rekening Koran khusus Rekening Titip (${activeAudit.kodeRekening}) berhasil diunduh: ${fn}`
        );
      } else if (format === 'xlsx') {
        const fn = exportRekeningTitipToXlsx(activeAudit, activeProfil, {
          filterArah: activeArah,
        });
        setEditSuccessMsg(
          `Excel Rekening Koran khusus Rekening Titip (${activeAudit.kodeRekening}) berhasil diunduh: ${fn}`
        );
      } else if (format === 'jpg' || format === 'png') {
        const res = await exportRekeningTitipToImage(activeAudit, activeProfil, {
          format,
          filterArah: activeArah,
        });
        setEditSuccessMsg(
          `Gambar ${format.toUpperCase()} Rekening Koran khusus Rekening Titip (${res.pageCount} hal.) berhasil diunduh: ${res.filenames.join(', ')}`
        );
      } else if (format === 'csv') {
        const fn = exportRekeningTitipToCsv(activeAudit, { filterArah: activeArah });
        setEditSuccessMsg(
          `CSV Rekening Koran khusus Rekening Titip (${activeAudit.kodeRekening}) berhasil diunduh: ${fn}`
        );
      }
      setTimeout(() => setEditSuccessMsg(''), 6000);
    } catch (err: any) {
      setErrorMsg(err?.message || `Gagal mengunduh Rekening Koran Titip (${format.toUpperCase()})`);
    } finally {
      setDownloadingTitipFormat(null);
    }
  };

  const now = new Date();
  const tglCetak = formatTanggalIndo(now.toISOString().split('T')[0]);
  const jamCetak = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          {(onClosePopup || onBackToMasterMitra) && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (onClosePopup) onClosePopup();
                  else if (onBackToMasterMitra) onBackToMasterMitra();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-slate-800 dark:hover:bg-slate-700 border border-zinc-800 dark:border-slate-700 shadow-2xs transition-colors cursor-pointer"
                title="Kembali ke Daftar Master Mitra"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Daftar Mitra</span>
              </button>

              {checkState?.checkedMap?.[currentMitraId]?.status === 'SUDAH_DICEK' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Sudah Diperiksa ({checkState.checkedMap[currentMitraId].jam} WIB)
                  </span>
                </span>
              )}

              {isPopupMode && onOpenFullPage && currentMitraId && (
                <button
                  type="button"
                  onClick={() => onOpenFullPage(currentMitraId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70 transition-colors cursor-pointer"
                  title="Buka Rekening Koran ini dalam halaman penuh"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Buka Halaman Penuh</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">
              Rekening Koran / Buku Besar Kasbon Mitra
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300">
              MODUL 8
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400 mt-0.5">
            Rekap mutasi kasbon barang (pupuk/obat), kasbon uang tunai, setoran panen, dan pelunasan bon dengan kolom kuantitas (Qty) &amp; harga satuan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Layout Mode Selector */}
          <div className="flex items-center bg-zinc-100 dark:bg-slate-800 p-1 rounded-lg border border-zinc-200 dark:border-slate-700/80 text-xs">
            <button
              onClick={() => setViewMode('TABEL')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'TABEL'
                  ? 'bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>Tampilan Tabel</span>
            </button>
            <button
              onClick={() => setViewMode('LEMBAR_CETAK')}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                viewMode === 'LEMBAR_CETAK'
                  ? 'bg-indigo-600 text-white shadow-2xs font-semibold'
                  : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Format Lembar Cetak A4</span>
            </button>
          </div>

          {/* Button to view visual sample mockup */}
          <button
            onClick={() => setShowMockupPreview(!showMockupPreview)}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Lihat cuplikan gambar contoh rekening koran mitra / format backup harian"
          >
            <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{showMockupPreview ? 'Tutup Cuplikan' : 'Cuplikan Dokumen Fisik'}</span>
          </button>

          {statement && (
            <button
              onClick={handleQuickCopy}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-zinc-300 dark:border-slate-700 hover:bg-zinc-50 dark:hover:bg-slate-800/80 rounded-lg shadow-2xs transition-colors cursor-pointer"
              title="Salin rekap ringkas ke clipboard"
            >
              {quickCopied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400" />}
              <span>{quickCopied ? 'Tersalin!' : 'Salin Rekap'}</span>
            </button>
          )}

          <button
            onClick={() => setModalPinjamUangOpen(true)}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Catat penerimaan pinjaman dana dari mitra ini ke kas PT (otomatis masuk ke saldo titip mitra)"
          >
            <HandCoins className="w-4 h-4 text-emerald-200" />
            <span>+ Pinjam Uang PT ke Mitra</span>
          </button>

          <button
            onClick={() => setModalBersihkanNotaOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/70 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Bersihkan bukti nota lalu berdasarkan nama atau waktu (otomatis memperbarui rekening mitra ini)"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span>Bersihkan Bukti Nota</span>
          </button>

          {statement && (
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200 dark:border-indigo-800/70 rounded-lg shadow-2xs transition-colors cursor-pointer"
              title="Bagikan link publik khusus ke mitra/user lain (Hanya Baca / Read-Only)"
            >
              <Share2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Bagikan Link Mitra</span>
            </button>
          )}

          {statement && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setDownloadHistoryMenuOpen((prev) => !prev)}
                disabled={downloadingHistoryFormat !== null}
                className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700/80 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                title="Download Rekening Berjalan atau History Transaksi (JPG, PNG, PDF, Excel, CSV)"
              >
                <Download className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                <span>
                  {downloadingHistoryFormat
                    ? `Mengunduh ${downloadingHistoryFormat.toUpperCase()}...`
                    : 'Unduh JPG / PNG / PDF'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
              </button>

              {downloadHistoryMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setDownloadHistoryMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-72 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-zinc-200 dark:border-slate-700/80 py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100 max-h-[80vh] overflow-y-auto">
                    <div className="px-3 py-1.5 border-b border-zinc-100 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/40 text-[10px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center justify-between">
                      <span>Rekening Berjalan (Aktif)</span>
                      <span className="font-mono text-amber-800 dark:text-amber-300">
                        {historyBerjalanList.length} Baris
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1.5 border-b border-zinc-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleDownloadHistoryTransaksi('jpg', 'SALDO_BERJALAN')}
                        className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-900 dark:text-sky-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                        <span>JPG (.jpg)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadHistoryTransaksi('png', 'SALDO_BERJALAN')}
                        className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300 shrink-0" />
                        <span>PNG (.png)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadHistoryTransaksi('pdf', 'SALDO_BERJALAN')}
                        className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-900 dark:text-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300 shrink-0" />
                        <span>PDF (.pdf)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadHistoryTransaksi('xlsx', 'SALDO_BERJALAN')}
                        className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                        <span>Excel (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePrintThermalMitra('SALDO_BERJALAN')}
                        className="col-span-2 px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-amber-100 dark:bg-amber-900/40 hover:bg-amber-200 dark:hover:bg-amber-800/60 text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300 shrink-0" />
                        <span>Cetak Thermal (80mm / 58mm)</span>
                      </button>
                    </div>

                    <div className="px-3 py-1.5 border-b border-zinc-100 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-[10px] font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
                      <span>Semua History Transaksi</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-300">
                        {allMitraHistoryList.length} Baris
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadHistoryTransaksi('jpg', 'ALL_HISTORY')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-sky-50 dark:hover:bg-sky-950/60 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">Download JPG (.jpg)</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          Versi gambar siap kirim ke WhatsApp
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadHistoryTransaksi('png', 'ALL_HISTORY')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-cyan-50 dark:hover:bg-cyan-950/60 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4 text-cyan-700 dark:text-cyan-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">Download PNG (.png)</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          Versi gambar HD resolusi tajam
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadHistoryTransaksi('pdf', 'ALL_HISTORY')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">Download PDF (.pdf)</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          Dokumen lengkap + lampiran foto nota
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadHistoryTransaksi('xlsx', 'ALL_HISTORY')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/60 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">Download Excel (.xlsx)</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          Rekap mutasi + sheet rincian item barang
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadHistoryTransaksi('csv', 'ALL_HISTORY')}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-slate-800/80 flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-zinc-700 dark:text-slate-200 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-zinc-900 dark:text-slate-100">Download CSV (.csv)</div>
                        <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                          Format tabel ringan untuk Excel / import
                        </div>
                      </div>
                    </button>

                    {statement.rekeningTitipList && statement.rekeningTitipList.length > 0 && (() => {
                      const topTitip =
                        statement.rekeningTitipList.find((t) => t.kodeRekening === selectedRekTitipKode) ||
                        statement.rekeningTitipList[0];
                      return (
                        <>
                          <div className="px-3 py-1.5 border-t border-b border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/40 text-[10px] font-extrabold uppercase tracking-wider text-sky-950 dark:text-sky-200 flex items-center justify-between mt-1">
                            <span>Khusus Rekening Titip ({topTitip.kodeRekening})</span>
                            <span className="font-mono text-sky-800 dark:text-sky-300">{topTitip.mutasi.length} Mutasi</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1 p-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('pdf', topTitip, false)}
                              className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-900 dark:text-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300 shrink-0" />
                              <span>PDF Titip</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('xlsx', topTitip, false)}
                              className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                              <span>Excel Titip</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('jpg', topTitip, false)}
                              className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-900 dark:text-sky-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                              <span>JPG Titip</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('png', topTitip, false)}
                              className="px-2 py-1.5 rounded-lg text-left text-[11px] font-bold bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300 shrink-0" />
                              <span>PNG Titip</span>
                            </button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </>
              )}
            </div>
          )}

          {statement && (
            <button
              type="button"
              onClick={() => handlePrintThermalMitra()}
              disabled={loading}
              className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-extrabold text-zinc-950 dark:text-slate-50 bg-amber-400 hover:bg-amber-300 border border-amber-500 disabled:opacity-50 rounded-lg shadow-xs transition-colors cursor-pointer"
              title="Cetak Rincian Piutang / Hutang Mitra ini ke Printer Thermal 80mm / 58mm (USB / Bluetooth / RawBT)"
            >
              <Printer className="w-4 h-4 text-zinc-950 dark:text-slate-50" />
              <span>Cetak Thermal</span>
            </button>
          )}

          <button
            onClick={handlePrintClick}
            disabled={loading}
            className="flex items-center space-x-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{loading ? 'Memuat Data...' : 'Cetak & PDF'}</span>
          </button>
        </div>
      </div>

      {/* Visual Sample Mockup Drawer / Card */}
      {showMockupPreview && (
        <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl p-4 sm:p-5 relative animate-in fade-in duration-200">
          <button
            onClick={() => setShowMockupPreview(false)}
            className="absolute top-3 right-3 text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-300 p-1 rounded-md hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex flex-col md:flex-row gap-5 items-start">
            <div className="md:w-80 shrink-0">
              <div className="rounded-lg overflow-hidden border border-amber-300 dark:border-amber-700/80 shadow-sm bg-white dark:bg-slate-900">
                <img
                  src={rekeningKoranMockupImg}
                  alt="Cuplikan Contoh Format Rekening Koran Mitra Harian"
                  className="w-full h-auto object-cover max-h-56"
                />
              </div>
              <span className="block text-[10px] text-amber-800/80 dark:text-amber-300 mt-1 text-center font-medium">
                Cuplikan Rekening Koran / Lembar Mutasi Harian
              </span>
            </div>

            <div className="space-y-2 text-xs text-amber-950 dark:text-amber-200">
              <h3 className="font-bold text-sm text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                Format Rekening Koran Mitra Harian &amp; Kolom Quantity (Qty)
              </h3>
              <p className="text-zinc-700 dark:text-slate-200 leading-relaxed">
                Format tata letak di bawah ini telah disesuaikan agar persis menyerupai buku besar mutasi harian dan rekening koran fisik:
              </p>
              <ul className="list-disc list-inside space-y-1 text-zinc-700 dark:text-slate-200">
                <li>
                  <strong>Kop Surat &amp; Identitas Mitra:</strong> Mengambil otomatis dari menu Profil Perusahaan ({activeProfil.namaPerusahaan}), alamat, telepon, email, beserta identitas mitra petani.
                </li>
                <li>
                  <strong>Kolom Qty (Kuantitas) &amp; Harga Satuan:</strong> Kasbon barang toko (pupuk/obat) menampilkan jumlah sak/botol/kg beserta harga satuan. Untuk kasbon uang tunai, otomatis terisi <strong>Qty: 1 Trx</strong> dengan harga satuan nominal uang.
                </li>
                <li>
                  <strong>Debet (+) &amp; Kredit (-):</strong> Mutasi kasbon bertambah di kolom Debet, dan pembayaran/potongan hasil panen mengurangi di kolom Kredit.
                </li>
                <li>
                  <strong>Kolom Tanda Tangan:</strong> Pengesahan resmi dua arah antara Bagian Keuangan / Kasir dan Mitra Petani penerima.
                </li>
              </ul>
              <div className="pt-1 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setViewMode('LEMBAR_CETAK')}
                  className="text-xs bg-amber-700 text-white font-semibold px-3 py-1.5 rounded-lg hover:bg-amber-800 transition-colors shadow-2xs"
                >
                  Beralih ke Format Lembar Cetak A4 Sekarang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Identitas Perusahaan Penerbit (Dinamis & Otomatis dari Menu Profil Perusahaan) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start space-x-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-bold text-sm text-zinc-900 dark:text-slate-100 tracking-tight">
                {activeProfil.namaPerusahaan}
              </span>
              <span className="text-zinc-300" aria-hidden="true">·</span>
              <span className="text-zinc-600 dark:text-slate-300 font-medium">{activeProfil.badanHukum}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-600 dark:text-slate-300">
              <span>{activeProfil.alamat}</span>
              <span className="text-zinc-300" aria-hidden="true">·</span>
              <span>Telp/WA: <strong className="font-mono text-zinc-800 dark:text-slate-100">{activeProfil.telepon}</strong></span>
              {activeProfil.email && activeProfil.email !== '-' && (
                <>
                  <span className="text-zinc-300" aria-hidden="true">·</span>
                  <span>Email: <strong className="text-zinc-800 dark:text-slate-100">{activeProfil.email}</strong></span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-zinc-500 dark:text-slate-400">
              <span>Penanggung Jawab: <strong className="text-zinc-700 dark:text-slate-200">{activeProfil.penanggungJawab}</strong></span>
              {activeRekeningUtama && (
                <>
                  <span className="text-zinc-300" aria-hidden="true">·</span>
                  <span>
                    Rekening Utama: <strong className="font-mono text-zinc-700 dark:text-slate-200">{activeRekeningUtama.nama}</strong>
                    {activeRekeningUtama.nomorRekening ? ` (${activeRekeningUtama.nomorRekening})` : ` (${activeRekeningUtama.kode})`}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {onOpenProfilPerusahaan && (
          <button
            type="button"
            onClick={onOpenProfilPerusahaan}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70 rounded-lg transition-colors cursor-pointer shrink-0 self-start lg:self-center"
            title="Ubah data Profil Perusahaan (otomatis memperbarui Kop Surat & Detail Rekening Koran Mitra)"
          >
            <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
            <span>Sesuaikan Profil Perusahaan</span>
          </button>
        )}
      </div>

      {/* Checklist & Navigasi Pengecekan Rekening Koran Urut A-Z (Anti-Lupa Setelah Istirahat) */}
      <RekeningKoranCheckToolbar
        sortedMitraList={sortedMitraList}
        alphaIndexMap={alphaIndexMap}
        currentMitraId={currentMitraId}
        checkState={checkState}
        filterScope={checkFilterScope}
        onFilterScopeChange={setCheckFilterScope}
        onSelectMitra={handleSelectMitraTracked}
        onMarkStatus={handleMarkCheckStatus}
        onResetCycle={handleResetCheckCycle}
        busy={checkBusy}
      />

      {/* Select Mitra Card */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 max-w-md">
          <label className="block text-xs font-bold text-zinc-700 dark:text-slate-200 mb-1 uppercase tracking-wider flex items-center justify-between">
            <span>Pilih Nama Mitra / Petani (Urut A–Z):</span>
            <span className="text-[10px] font-semibold normal-case tracking-normal text-indigo-700 dark:text-indigo-300">
              Cari #Urutan / Nama / Kode / HP
            </span>
          </label>
          <SearchableMitraSelect
            mitras={dropdownMitras}
            value={currentMitraId}
            onChange={(id) => handleSelectMitraTracked(id)}
            placeholder="Cari & pilih nama mitra / petani (A–Z)..."
            searchPlaceholder="Ketik #urutan, nama mitra, kode, role, atau no HP..."
            accent="indigo"
            autoSortAlphabetical={true}
            getIndexLabel={(m) => alphaIndexMap.get(m.id)}
            getStatusBadge={(m) => {
              const entry = checkState?.checkedMap?.[m.id];
              if (entry?.status === 'SUDAH_DICEK') {
                return {
                  label: '✓ Sudah',
                  className:
                    'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
                };
              }
              if (entry?.status === 'PERLU_TINDAK_LANJUT') {
                return {
                  label: '⚑ Pending',
                  className:
                    'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800/70',
                };
              }
              return {
                label: 'Belum',
                className:
                  'bg-zinc-50 dark:bg-slate-800 text-zinc-500 dark:text-slate-400 border-zinc-200 dark:border-slate-700',
              };
            }}
            getRoleLabel={(m) =>
              getRoleMitraLabel(m.role, {
                isAnakPerusahaan: m.isAnakPerusahaan,
                isKaryawan: m.isKaryawan,
              })
            }
          />
        </div>

        {statement && (() => {
          const sTotalBon = statement.totalBonKeseluruhan || 0;
          const sNomKunci = statement.nominalNotaNgunci || 0;
          const sNomPiutangAktif =
            statement.nominalPiutangAktif ?? Math.max(0, sTotalBon - sNomKunci);
          const sNomHutang = statement.totalTitip || 0;
          const sPiutangBanding =
            sNomPiutangAktif > 0
              ? sNomPiutangAktif
              : sNomHutang > 0 && sTotalBon > 0
                ? sTotalBon
                : 0;
          const sAdaDuaSisi = sTotalBon > 0 && sNomHutang > 0;
          const sStatusLabel =
            sPiutangBanding > sNomHutang
              ? 'PIUTANG'
              : sNomHutang > sPiutangBanding
                ? 'HUTANG'
                : sPiutangBanding > 0 && sNomHutang > 0
                  ? 'SEIMBANG'
                  : sNomKunci > 0 || statement.isNotaNgunci
                    ? 'NGUNCI'
                    : 'LUNAS';
          const sStatusColor =
            sStatusLabel === 'PIUTANG'
              ? 'text-amber-800 dark:text-amber-300'
              : sStatusLabel === 'HUTANG'
                ? 'text-purple-800 dark:text-purple-300'
                : sStatusLabel === 'SEIMBANG'
                  ? 'text-sky-800 dark:text-sky-300'
                  : sStatusLabel === 'NGUNCI'
                    ? 'text-rose-800 dark:text-rose-300'
                    : 'text-emerald-700 dark:text-emerald-300';

          return (
            <div className="flex flex-col sm:items-end gap-2">
              <div className="text-xs text-zinc-600 dark:text-slate-300 sm:text-right space-y-0.5">
                <div>
                  Status Rekening:{' '}
                  <strong className={`${sStatusColor} font-extrabold uppercase`}>
                    {sStatusLabel}
                  </strong>
                  {sAdaDuaSisi ? ' (Ada Piutang & Hutang)' : ''} ·{' '}
                  <span
                    className={
                      statement.role === 'MITRA_BUYER'
                        ? 'font-bold text-cyan-800 dark:text-cyan-300'
                        : ''
                    }
                  >
                    {getRoleMitraLabel(statement.role, {
                      isAnakPerusahaan: statement.isAnakPerusahaan,
                      isKaryawan: statement.isKaryawan,
                    })}
                  </span>
                  {statement.role === 'MITRA_BUYER' && (
                    <span className="ml-1.5 inline-block text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-900/60 text-cyan-900 dark:text-cyan-200 border border-cyan-300 dark:border-cyan-700">
                      BUYER HB
                    </span>
                  )}
                </div>
                <div>
                  Alamat: <span className="text-zinc-800 dark:text-slate-100 font-medium">{statement.alamat || '-'}</span>
                </div>
                <div>
                  Kontak HP/WA: <span className="font-mono text-zinc-800 dark:text-slate-100">{statement.telepon || '-'}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenEditProfilRole}
                  className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-cyan-900 dark:text-cyan-200 bg-cyan-50 dark:bg-cyan-950/40 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 border border-cyan-300 dark:border-cyan-700/80 rounded-lg transition-colors cursor-pointer"
                  title="Edit profil atau ubah peran mitra ini (mis. menjadi Mitra Buyer Hasil Bumi)"
                >
                  <Pencil className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300" />
                  <span>Edit Profil / Role</span>
                </button>
                {sAdaDuaSisi && (
                  <button
                    type="button"
                    onClick={() => setKliringModalOpen(true)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors cursor-pointer shadow-2xs"
                    title="Kliring Silang Otomatis Piutang vs Hutang pada akun mitra ini"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Kliring Silang</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700/80 rounded-lg transition-colors cursor-pointer"
                  title="Kosongkan seluruh saldo, bon, piutang & titipan mitra ini ke Rp 0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                  <span>Kosongkan Saldo Mitra</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700/80 rounded-lg transition-colors cursor-pointer"
                  title="Hapus data mitra ini dari sistem"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>Hapus Mitra</span>
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {editSuccessMsg && !editingEntry && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2 font-medium">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{editSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setEditSuccessMsg('')}
            className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-300 px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && (
        <div className="py-12 text-center text-zinc-400 text-xs flex items-center justify-center space-x-2">
          <div className="animate-spin w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full" />
          <span>Memuat data rekening koran...</span>
        </div>
      )}

      {statement && !loading && (
        <div className="space-y-6">
          {/* Panel Standar Status Nota (Nota Aktif: 1. Piutang & 2. Hutang | 3. Ngunci) & Aksi Rekening Mitra */}
          {(() => {
            const nomKunci = statement.nominalNotaNgunci || 0;
            const nomPiutangAktif =
              statement.nominalPiutangAktif ??
              Math.max(0, (statement.totalBonKeseluruhan || 0) - nomKunci);
            const nomHutangPt = statement.totalTitip || 0;
            const totalRekeningMitraNotaSupplier = nomPiutangAktif - nomHutangPt;
            const hasKunci = nomKunci > 0 || Boolean(statement.isNotaNgunci);
            const hasPiutangAktif = nomPiutangAktif > 0;
            const hasHutangAktif = nomHutangPt > 0;
            const isNotaAktif = hasPiutangAktif || hasHutangAktif;

            return (
              <>
                <div
                  className={`rounded-xl p-4 sm:p-5 border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    hasKunci
                      ? 'bg-rose-50/75 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70'
                      : isNotaAktif
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700/80'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold">
                      {isNotaAktif && (
                        <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                          <span>NOTA AKTIF (BERJALAN)</span>
                        </span>
                      )}
                      {hasPiutangAktif && (
                        <span className="text-amber-900 dark:text-amber-200">
                          1. Piutang (Mitra Berhutang):{' '}
                          <strong className="font-mono tabular-nums">{formatRupiah(nomPiutangAktif)}</strong>
                        </span>
                      )}
                      {hasHutangAktif && (
                        <span className="text-purple-900 dark:text-purple-200">
                          2. Hutang (PT Berhutang: Uang Titip &amp; HB Titip):{' '}
                          <strong className="font-mono tabular-nums">{formatRupiah(nomHutangPt)}</strong>
                        </span>
                      )}
                      {hasKunci && (
                        <span className="inline-flex items-center gap-1 text-rose-800 dark:text-rose-300">
                          <Lock className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300 shrink-0" />
                          <span>
                            3. Ngunci:{' '}
                            <strong className="font-mono tabular-nums">{formatRupiah(nomKunci)}</strong>
                          </span>
                        </span>
                      )}
                      {!isNotaAktif && !hasKunci && (
                        <span className="text-zinc-600 dark:text-slate-300">STATUS NOTA: LUNAS / IMPAS (Rp 0)</span>
                      )}
                    </div>

                    <p className={`text-[11px] leading-relaxed ${hasKunci ? 'text-rose-900/90 dark:text-rose-200' : 'text-zinc-600 dark:text-slate-300'}`}>
                      {hasKunci ? (
                        <>
                          <strong>Status Nota 3. Ngunci</strong> tidak dilibatkan dalam rumus <strong>Total Rekening Mitra / Nota Supplier</strong>. Status Ngunci hanya berguna apabila mitra terkait melakukan pembayaran (otomatis mengurangi nominal Ngunci).
                          {statement.catatanNgunci ? ` Kronologi: ${statement.catatanNgunci}` : ''}
                        </>
                      ) : (
                        <>
                          <strong>Nota Aktif</strong> mencakup nota yang masih berjalan baik <strong>1. Piutang (Mitra Berhutang)</strong> maupun <strong>2. Hutang (PT Berhutang: Uang Titip &amp; HB Titip)</strong>. Rumus Total Rekening Mitra / Nota Supplier hanya mengurangkan Jumlah Piutang dengan Jumlah Hutang.
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {nomHutangPt > 0 && (
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => {
                          setKliringInitialMode('AMBIL_UANG_DULU');
                          setKliringModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                        title="Mitra mengambil uang titipan dulu dengan input nominal bebas tanpa memotong bon (Piutang tetap)"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>
                          Ambil Uang Titipan ({formatRupiahSingkat(nomHutangPt)})
                        </span>
                      </button>
                    )}

                    {statement.totalBonKeseluruhan > 0 && nomHutangPt > 0 && (
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => {
                          setKliringInitialMode('KLIRING_SILANG');
                          setKliringModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                        title="Kliring silang untuk angsur atau lunasi piutang bon dari saldo titipan"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>
                          Kliring Silang ({formatRupiahSingkat(Math.min(statement.totalBonKeseluruhan, nomHutangPt))})
                        </span>
                      </button>
                    )}

                    {statement.totalBonKeseluruhan > 0 && (
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() => openQuickPayModal()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                      >
                        <HandCoins className="w-3.5 h-3.5" />
                        <span>
                          {hasKunci
                            ? '+ Terima Pembayaran (Kurangi Ngunci)'
                            : '+ Terima Pembayaran Piutang'}
                        </span>
                      </button>
                    )}

                    {hasPiutangAktif && (
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() =>
                          openModalUbahStatusNota({
                            nominal: nomPiutangAktif,
                            targetNgunci: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>
                          {hasKunci
                            ? 'Ubah Sisa Piutang Jadi Ngunci'
                            : 'Ubah Status Piutang Jadi Ngunci'}
                        </span>
                      </button>
                    )}

                    {hasKunci && (
                      <button
                        type="button"
                        disabled={partnerActionBusy}
                        onClick={() =>
                          openModalUbahStatusNota({
                            nominal: nomKunci,
                            targetNgunci: false,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Pulihkan ke 1. Piutang Aktif</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Summary Balance Cards (Standar 1. Piutang, 2. Hutang, Total Rekening Mitra/Nota Supplier, 3. Ngunci) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Card 1: 1. Piutang (Mitra Berhutang) */}
                  <div className="bg-amber-50/60 dark:bg-amber-950/40 p-4 rounded-xl border border-amber-200 dark:border-amber-800/70 shadow-2xs min-w-0 overflow-hidden">
                    <span className="text-[10px] font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider block truncate">
                      1. PIUTANG (MITRA BERHUTANG)
                    </span>
                    <div
                      className="text-xl font-black text-amber-950 dark:text-amber-200 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(nomPiutangAktif)}
                    >
                      {formatRupiahSingkat(nomPiutangAktif)}
                    </div>
                    <div className="text-[11px] text-amber-800/90 dark:text-amber-300 mt-1 truncate">
                      Barang {formatRupiahSingkat(statement.totalKasbonBarang)} · Uang {formatRupiahSingkat(statement.totalKasbonUang)} (Aktif)
                    </div>
                  </div>

                  {/* Card 2: 2. Hutang (PT Berhutang: Uang Titip & HB Titip) */}
                  <div className="bg-purple-50/70 dark:bg-purple-950/40 p-4 rounded-xl border border-purple-200 dark:border-purple-800/70 shadow-2xs min-w-0 overflow-hidden">
                    <span className="text-[10px] font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wider block truncate">
                      2. HUTANG (PT BERHUTANG)
                    </span>
                    <div
                      className="text-xl font-black text-purple-950 dark:text-purple-200 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(nomHutangPt)}
                    >
                      {formatRupiahSingkat(nomHutangPt)}
                    </div>
                    <div className="text-[11px] text-purple-800 dark:text-purple-300 font-medium mt-1 truncate">
                      {statement.isKaryawan
                        ? 'Uang titip + HB titip + upah belum cair'
                        : 'Termasuk Uang Titip & HB Titip'}
                    </div>
                  </div>

                  {/* Card 3: YANG HARUS DIBAYAR (Selisih Piutang vs Hutang/Titip walau belum kliring) */}
                  <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-300 dark:border-emerald-700/80 shadow-2xs min-w-0 overflow-hidden">
                    <span className="text-[10px] font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider block truncate">
                      YANG HARUS DIBAYAR (SELISIH AKTIF)
                    </span>
                    <div
                      className={`text-xl font-black mt-1 font-mono tabular-nums truncate whitespace-nowrap ${
                        totalRekeningMitraNotaSupplier > 0
                          ? 'text-rose-900 dark:text-rose-200'
                          : totalRekeningMitraNotaSupplier < 0
                            ? 'text-emerald-900 dark:text-emerald-200'
                            : 'text-zinc-900 dark:text-slate-100'
                      }`}
                      title={
                        totalRekeningMitraNotaSupplier < 0
                          ? `HUTANG PT KE MITRA: ${formatRupiah(Math.abs(totalRekeningMitraNotaSupplier))}`
                          : totalRekeningMitraNotaSupplier > 0
                            ? `PIUTANG MITRA KE PT: ${formatRupiah(totalRekeningMitraNotaSupplier)}`
                            : 'IMPAS (Rp 0)'
                      }
                    >
                      {totalRekeningMitraNotaSupplier < 0
                        ? `Hutang ${formatRupiahSingkat(Math.abs(totalRekeningMitraNotaSupplier))}`
                        : totalRekeningMitraNotaSupplier > 0
                          ? `Piutang ${formatRupiahSingkat(totalRekeningMitraNotaSupplier)}`
                          : 'Impas Rp 0'}
                    </div>
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium mt-1 truncate">
                      {totalRekeningMitraNotaSupplier < 0
                        ? 'Hutang PT ke Mitra (2. Hutang − 1. Piutang)'
                        : totalRekeningMitraNotaSupplier > 0
                          ? 'Piutang Mitra ke PT (1. Piutang − 2. Hutang)'
                          : 'Piutang & Titip seimbang (Tanpa Ngunci)'}
                    </div>
                  </div>

                  {/* Card 4: 3. Ngunci */}
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-rose-200 dark:border-rose-800/70 shadow-2xs min-w-0 overflow-hidden">
                    <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase tracking-wider block truncate">
                      3. NGUNCI (TAK KEMBALI)
                    </span>
                    <div
                      className="text-xl font-black text-rose-800 dark:text-rose-300 mt-1 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(nomKunci)}
                    >
                      {formatRupiahSingkat(nomKunci)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400 mt-1 truncate">
                      Hanya berkurang otomatis jika mitra membayar
                    </div>
                  </div>
                </div>
              </>
            );
          })()}

          {/* PANEL REKAP TOTAL BIAYA BANGUNAN / PROYEK BERSAMA */}
          {(() => {
            const isProyekAccount =
              /BANGUNAN|PROYEK|KONSTRUKSI/i.test(statement.namaMitra || '') ||
              statement.history.some((h) =>
                (h.jenis || '').toUpperCase().includes('PROYEK BERSAMA')
              );
            if (!isProyekAccount) return null;

            let totalMaterialTokoWap = 0;
            let countMaterialTokoWap = 0;
            let totalMaterialDpParabot = 0;
            let countMaterialDpParabot = 0;
            let totalKasbonProyek = 0;
            let countKasbonProyek = 0;

            statement.history.forEach((h) => {
              const jenisUp = (h.jenis || '').toUpperCase();
              const isCreditOnly =
                jenisUp.includes('BAYAR') ||
                jenisUp.includes('PELUNASAN') ||
                jenisUp.includes('PENCAIRAN') ||
                jenisUp.includes('TITIP') ||
                jenisUp.includes('PEMBELIAN') ||
                jenisUp.includes('UPAH') ||
                jenisUp.includes('GAJI');
              if (isCreditOnly) return;

              const nilai = h.debet > 0 ? h.debet : Number(h.nominalTransaksi || 0);
              if (nilai <= 0) return;

              if (jenisUp.includes('PROYEK BERSAMA') || Boolean(h.isNotaSilang)) {
                totalMaterialDpParabot += nilai;
                countMaterialDpParabot += 1;
              } else if (jenisUp.includes('PENJUALAN')) {
                totalMaterialTokoWap += nilai;
                countMaterialTokoWap += 1;
              } else if (
                jenisUp.includes('KASBON') ||
                jenisUp.includes('NOTA LALU') ||
                jenisUp.includes('PIUTANG')
              ) {
                totalKasbonProyek += nilai;
                countKasbonProyek += 1;
              }
            });

            const grandTotalBiayaProyek =
              totalMaterialTokoWap + totalMaterialDpParabot + totalKasbonProyek;

            return (
              <div className="bg-violet-50/70 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/70 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-lg bg-violet-700 text-white shrink-0">
                      <HardHat className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-black text-violet-950 dark:text-violet-200 tracking-tight">
                        Rekap Total Biaya Bangunan / Proyek: {statement.namaMitra}
                      </div>
                      <p className="text-xs text-violet-900/80 dark:text-violet-200 mt-0.5 leading-snug">
                        Akumulasi seluruh pengeluaran proyek dari awal hingga sekarang (tetap terhitung utuh meskipun nota sudah dilunasi / disinkronkan via <strong>SINKRON</strong>).
                      </p>
                    </div>
                  </div>
                  <div className="bg-violet-900 text-white px-4 py-2.5 rounded-xl shrink-0 text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-violet-200">
                      Total Biaya Terpakai
                    </div>
                    <div className="text-lg font-black font-mono tabular-nums">
                      {formatRupiah(grandTotalBiayaProyek)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-violet-200/80 dark:border-violet-800/70 space-y-1">
                    <div className="text-[10px] font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider">
                      Material Toko WAP
                    </div>
                    <div className="text-base font-black text-indigo-900 dark:text-indigo-200 font-mono tabular-nums">
                      {formatRupiah(totalMaterialTokoWap)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                      {countMaterialTokoWap} nota penjualan toko WAP
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-violet-200/80 dark:border-violet-800/70 space-y-1">
                    <div className="text-[10px] font-bold text-violet-800 dark:text-violet-300 uppercase tracking-wider">
                      Material DP Parabot (Proyek Bersama)
                    </div>
                    <div className="text-base font-black text-violet-900 dark:text-violet-200 font-mono tabular-nums">
                      {formatRupiah(totalMaterialDpParabot)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                      {countMaterialDpParabot} item material · DP Lunas Sinkron
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-violet-200/80 dark:border-violet-800/70 space-y-1">
                    <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                      Kasbon / Belanja Luar &amp; Tukang
                    </div>
                    <div className="text-base font-black text-amber-900 dark:text-amber-200 font-mono tabular-nums">
                      {formatRupiah(totalKasbonProyek)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                      {countKasbonProyek} catatan kasbon / sinkron
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* PANEL REKAP TERPADU: KARYAWAN SEKALIGUS MITRA (GAJI + TITIP PANEN + KASBON) */}
          {(statement.isKaryawan || statement.role === 'KARYAWAN') && (
            <div className="bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Rekening Terpadu Karyawan &amp; Mitra: {statement.namaMitra}
                    {statement.nikKaryawan ? ` (${statement.nikKaryawan})` : ''}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {statement.jabatanKaryawan ? `${statement.jabatanKaryawan} · Divisi ${statement.divisiKaryawan || '-'} · ` : ''}
                    Seluruh hak gaji/upah kerja, riwayat pencairan slip gaji, kasbon, serta uang titip hasil panen terekap utuh dalam satu rekening ini.
                  </p>
                </div>

                {statement.isKaryawanTambang ? (
                  <button
                    type="button"
                    onClick={() =>
                      setBayarGajiTambangModal({
                        workerId: statement.idKaryawanTambangTerkait,
                      })
                    }
                    className="px-4 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shadow-xs transition-colors cursor-pointer shrink-0 self-start sm:self-center inline-flex items-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Bayar Gaji Tambang</span>
                  </button>
                ) : onNavigateToBayarGaji ? (
                  <button
                    type="button"
                    onClick={() => onNavigateToBayarGaji(statement.idKaryawanTerkait)}
                    className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    Bayar Gaji Karyawan →
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 space-y-1">
                  <div className="text-[10px] font-bold text-purple-900 dark:text-purple-200 uppercase tracking-wider">
                    Saldo Titip Hasil Panen
                  </div>
                  <div className="text-base font-black text-purple-900 dark:text-purple-200 font-mono tabular-nums">
                    {formatRupiah(statement.totalTitipPanenMurni ?? 0)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hasil panen titip belum cair
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 space-y-1">
                  <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider">
                    Hak Gaji / Upah Belum Cair
                  </div>
                  <div className="text-base font-black text-amber-800 dark:text-amber-300 font-mono tabular-nums">
                    {formatRupiah(statement.totalUpahBelumDibayar ?? 0)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Akumulasi kerja tercatat belum dibayar
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700/80 space-y-1">
                  <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                    Riwayat Gaji Sudah Cair
                  </div>
                  <div className="text-base font-black text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
                    {formatRupiah(statement.totalGajiSudahDibayar ?? 0)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Total gaji lunas yang sudah dibayarkan
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-300 dark:border-emerald-700/80 space-y-1">
                  <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                    Total Hak Belum Cair (Titip + Upah)
                  </div>
                  <div className="text-base font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                    {formatRupiah(statement.totalTitip)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sebelum dikurangi bon {formatRupiah(statement.totalBonKeseluruhan)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANEL INTEGRASI 1 TRANSAKSI TERPADU: ANAK PERUSAHAAN & REKENING (HANYA BILA MEMILIKI REKENING ANAK PERUSAHAAN TERKAIT, MISAL DP PARABOT <-> REK-DPPARABO) */}
          {statement.isAnakPerusahaan && Boolean(statement.kodeRekeningTerkait) && (
            <div className="bg-teal-50/60 dark:bg-teal-950/40 border border-teal-300 dark:border-teal-700/80 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start space-x-3">
                  <div className="w-9 h-9 rounded-lg bg-teal-800 text-white flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-teal-950 dark:text-teal-200">
                      Integrasi 1 Transaksi Terpadu: {statement.namaMitra} ↔ Master Rekening ({statement.kodeRekeningTerkait})
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-slate-300 mt-0.5">
                      {statement.namaMitra} merupakan Anak Perusahaan {activeProfil.namaPerusahaan} sekaligus Mitra. Setiap mutasi pada rekening{' '}
                      <strong className="font-mono text-teal-900 dark:text-teal-200">{statement.kodeRekeningTerkait}</strong>{' '}
                      dan transaksi kemitraan tersimpan otomatis menjadi satu transaksi yang sama di Cloud Supabase.
                    </p>
                  </div>
                </div>

                {rekeningList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAnakPerusahaanModalOpen(true)}
                    className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg shadow-xs transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                    <span>Simpan / Tarik Dana Terpadu</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-teal-200 dark:border-teal-800/70 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[10px] font-bold text-teal-900 dark:text-teal-200 uppercase tracking-wider truncate">
                    Saldo Rekening {statement.kodeRekeningTerkait}
                  </div>
                  <div
                    className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
                      (statement.saldoRekeningAnakPerusahaan || 0) >= 0 ? 'text-teal-900 dark:text-teal-200' : 'text-rose-700 dark:text-rose-300'
                    }`}
                    title={formatRupiah(statement.saldoRekeningAnakPerusahaan || 0)}
                  >
                    {formatRupiahSingkat(statement.saldoRekeningAnakPerusahaan || 0)}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                    {(statement.saldoRekeningAnakPerusahaan || 0) > 0
                      ? 'Dana PT tersimpan di Anak Perusahaan'
                      : (statement.saldoRekeningAnakPerusahaan || 0) < 0
                      ? 'Talangan Anak Perusahaan ke PT'
                      : 'Saldo rekening saat ini impas'}
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider truncate">
                    Total Simpan / Masuk Rekening
                  </div>
                  <div
                    className="text-lg font-bold text-emerald-800 dark:text-emerald-300 font-mono tabular-nums truncate whitespace-nowrap"
                    title={formatRupiah(statement.totalSimpanKeAnakPerusahaan || 0)}
                  >
                    {formatRupiahSingkat(statement.totalSimpanKeAnakPerusahaan || 0)}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                    Akumulasi dana PT masuk ke {statement.kodeRekeningTerkait}
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider truncate">
                    Total Pakai / Keluar Rekening
                  </div>
                  <div
                    className="text-lg font-bold text-amber-800 dark:text-amber-300 font-mono tabular-nums truncate whitespace-nowrap"
                    title={formatRupiah(statement.totalPakaiDariAnakPerusahaan || 0)}
                  >
                    {formatRupiahSingkat(statement.totalPakaiDariAnakPerusahaan || 0)}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                    Akumulasi penarikan &amp; pembayaran via {statement.kodeRekeningTerkait}
                  </div>
                </div>

                <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-teal-300 dark:border-teal-700/80 space-y-1 min-w-0 overflow-hidden">
                  <div className="text-[10px] font-bold text-zinc-800 dark:text-slate-100 uppercase tracking-wider truncate">
                    Posisi Bersih Terpadu
                  </div>
                  <div
                    className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
                      (statement.posisiBersihTerpadu || 0) > 0
                        ? 'text-purple-900 dark:text-purple-200'
                        : (statement.posisiBersihTerpadu || 0) < 0
                        ? 'text-teal-900 dark:text-teal-200'
                        : 'text-emerald-800 dark:text-emerald-300'
                    }`}
                    title={formatRupiah(Math.abs(statement.posisiBersihTerpadu || 0))}
                  >
                    {formatRupiahSingkat(Math.abs(statement.posisiBersihTerpadu || 0))}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                    {(statement.posisiBersihTerpadu || 0) > 0
                      ? `PT berhutang bersih ke ${statement.namaMitra}`
                      : (statement.posisiBersihTerpadu || 0) < 0
                      ? `Dana bersih PT pada ${statement.namaMitra}`
                      : 'Posisi gabungan lunas / impas'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANEL INTEGRASI DIVISI OPERASIONAL (MISAL: GUDANG WIJAYA AGRO <-> REK-GWA) */}
          {statement.linkedDivisiOperasional && (() => {
            const divInfo = statement.linkedDivisiOperasional;
            return (
              <div className="bg-slate-50 dark:bg-slate-900/70 border border-slate-300 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-emerald-800 text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Integrasi Divisi Operasional: {divInfo.namaDivisi} ↔ Buku Divisi ({divInfo.kodeRekening})
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        Mitra ini terhubung dengan buku operasional{' '}
                        <strong className="font-mono text-emerald-800 dark:text-emerald-300">{divInfo.kodeRekening}</strong>{' '}
                        ({divInfo.namaRekening}) dan terpisah dari DP Parabot.
                        {divInfo.jumlahSuratJalanMitra > 0 && (
                          <span>
                            {' '}Tercatat <strong>{divInfo.jumlahSuratJalanMitra} Invoice Surat Jalan</strong> menggunakan nama Mitra ini (lihat tab <strong>History Selesai</strong> di bawah).
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {divInfo.mutasiTerbaru.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowDivisiMutasi((prev) => !prev)}
                      className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg transition-colors cursor-pointer shrink-0 self-start sm:self-center whitespace-nowrap"
                    >
                      {showDivisiMutasi ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      <span>
                        {showDivisiMutasi
                          ? 'Sembunyikan Transaksi Divisi'
                          : `Lihat Transaksi Divisi (${divInfo.jumlahTransaksiDivisi})`}
                      </span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 bg-white dark:bg-slate-950/70 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 min-w-0 overflow-hidden">
                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">
                      Saldo Buku {divInfo.kodeRekening}
                    </div>
                    <div
                      className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
                        divInfo.saldoSaatIni >= 0
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                      title={formatRupiah(divInfo.saldoSaatIni)}
                    >
                      {formatRupiahSingkat(divInfo.saldoSaatIni)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Buku tracking kas divisi (dana fisik di Kas/Bank PT)
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-950/70 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 min-w-0 overflow-hidden">
                    <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider truncate">
                      Total Arus Masuk Divisi
                    </div>
                    <div
                      className="text-lg font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(divInfo.totalArusMasuk)}
                    >
                      {formatRupiahSingkat(divInfo.totalArusMasuk)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Penjualan hasil bumi, surat jalan &amp; dropping masuk
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-950/70 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 min-w-0 overflow-hidden">
                    <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider truncate">
                      Total Arus Keluar Divisi
                    </div>
                    <div
                      className="text-lg font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(divInfo.totalArusKeluar)}
                    >
                      {formatRupiahSingkat(divInfo.totalArusKeluar)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Pembelian, operasional &amp; pencairan gaji divisi
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-950/70 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1 min-w-0 overflow-hidden">
                    <div className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider truncate">
                      Laba / Rugi Bersih Divisi
                    </div>
                    <div
                      className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
                        divInfo.labaRugiBersih >= 0
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                      title={formatRupiah(divInfo.labaRugiBersih)}
                    >
                      {formatRupiahSingkat(divInfo.labaRugiBersih)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {divInfo.jumlahTransaksiDivisi} transaksi tercatat di Divisi {divInfo.namaDivisi}
                    </div>
                  </div>
                </div>

                {showDivisiMutasi && divInfo.mutasiTerbaru.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-950/70">
                    <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        Mutasi Terbaru Divisi {divInfo.namaDivisi} ({divInfo.kodeRekening})
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        Menampilkan {divInfo.mutasiTerbaru.length} dari {divInfo.jumlahTransaksiDivisi} transaksi
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-500 dark:text-slate-400 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="py-2 px-3 font-semibold">Tanggal</th>
                            <th className="py-2 px-3 font-semibold">Jenis</th>
                            <th className="py-2 px-3 font-semibold">Keterangan</th>
                            <th className="py-2 px-3 font-semibold text-right">Nominal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {divInfo.mutasiTerbaru.map((mt) => {
                            const isMasuk = (mt.masuk || 0) > 0;
                            const nominalVal = isMasuk ? mt.masuk : mt.keluar;
                            return (
                              <tr key={mt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                <td className="py-2 px-3 font-mono whitespace-nowrap text-slate-600 dark:text-slate-300">
                                  {mt.tanggal}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                                  {mt.jenis.replace(/_/g, ' ')}
                                </td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300 max-w-md truncate" title={mt.keterangan}>
                                  {mt.keterangan}
                                </td>
                                <td
                                  className={`py-2 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                    isMasuk
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {isMasuk ? '+' : '-'}
                                  {formatRupiah(nominalVal)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* PANEL AUDIT REKENING TITIP UANG PERUSAHAAN (AMANAH TRANSAKSI KARYAWAN) */}
          {statement.rekeningTitipList && statement.rekeningTitipList.length > 0 && (() => {
            const titipList: RekeningTitipAuditSummary[] = statement.rekeningTitipList;
            const activeTitip =
              titipList.find((t) => t.kodeRekening === selectedRekTitipKode) || titipList[0];
            const filteredMutasi = (activeTitip?.mutasi || []).filter((m) =>
              titipFilterArah === 'ALL' ? true : m.arah === titipFilterArah
            );

            return (
              <div className="bg-sky-50/60 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-700/80 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start space-x-3">
                    <div className="w-9 h-9 rounded-lg bg-sky-800 text-white flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-sky-950 dark:text-sky-200">
                          Rekening Titip Uang Perusahaan: {activeTitip.namaRekening} ({activeTitip.kodeRekening})
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 border border-sky-300 dark:border-sky-700/80 text-[10px] font-bold">
                          <UserCheck className="w-3 h-3" />
                          Pemegang Amanah: {activeTitip.namaKaryawanTerkait || statement.namaMitra}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-slate-300 mt-0.5">
                        Dana backup transaksi milik perusahaan yang dititipkan sementara ke karyawan untuk melakukan belanja/pembayaran (mis. backup BCA saat owner perjalanan).{' '}
                        <strong>Terpisah dari Kasbon Pribadi (BON01) &amp; Hutang Panen (TIT01)</strong> — memudahkan audit dana dititipkan, rincian yang sudah dibelanjakan, dan sisa dana amanah.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    <div className="relative">
                      <button
                        type="button"
                        disabled={downloadingTitipFormat !== null}
                        onClick={() => setDownloadTitipMenuOpen((prev) => !prev)}
                        className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-sky-950 dark:text-sky-200 bg-white dark:bg-slate-900 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-300 dark:border-sky-700/80 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                        title="Unduh Rekening Koran yang hanya berisi transaksi Rekening Titip Uang Kantor"
                      >
                        <Download className="w-4 h-4 text-sky-700 dark:text-sky-300" />
                        <span>
                          {downloadingTitipFormat
                            ? `Mengunduh ${downloadingTitipFormat.toUpperCase()}...`
                            : 'Unduh Rek. Koran Titip'}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                      </button>

                      {downloadTitipMenuOpen && (
                        <>
                          <div
                            className="fixed inset-0 z-30"
                            onClick={() => setDownloadTitipMenuOpen(false)}
                          />
                          <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-sky-200 dark:border-sky-800/70 py-1.5 z-40">
                            <div className="px-3 py-1.5 border-b border-sky-100 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 text-[10px] font-extrabold uppercase tracking-wider text-sky-950 dark:text-sky-200">
                              Khusus Mutasi {activeTitip.kodeRekening} ({filteredMutasi.length} Baris)
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('pdf', activeTitip, true)}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center gap-2 cursor-pointer"
                            >
                              <FileDown className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0" />
                              <div>
                                <div className="font-bold text-zinc-900 dark:text-slate-100">Download PDF (.pdf)</div>
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">Rekening koran A4 siap cetak</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('xlsx', activeTitip, true)}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/60 flex items-center gap-2 cursor-pointer"
                            >
                              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                              <div>
                                <div className="font-bold text-zinc-900 dark:text-slate-100">Download Excel (.xlsx)</div>
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">Mutasi + sheet rincian item belanja</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('jpg', activeTitip, true)}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-amber-50 dark:hover:bg-amber-950/60 flex items-center gap-2 cursor-pointer"
                            >
                              <ImageIcon className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
                              <div>
                                <div className="font-bold text-zinc-900 dark:text-slate-100">Download JPG (.jpg)</div>
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">Format gambar siap kirim WhatsApp</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('png', activeTitip, true)}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-sky-50 dark:hover:bg-sky-950/60 flex items-center gap-2 cursor-pointer"
                            >
                              <ImageIcon className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0" />
                              <div>
                                <div className="font-bold text-zinc-900 dark:text-slate-100">Download PNG (.png)</div>
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">Format gambar HD resolusi tajam</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadRekeningTitip('csv', activeTitip, true)}
                              className="w-full px-3 py-2 text-left text-xs hover:bg-zinc-50 dark:hover:bg-slate-800/80 flex items-center gap-2 cursor-pointer"
                            >
                              <FileText className="w-4 h-4 text-zinc-700 dark:text-slate-200 shrink-0" />
                              <div>
                                <div className="font-bold text-zinc-900 dark:text-slate-100">Download CSV (.csv)</div>
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400">Data tabel ringan untuk olah lanjut</div>
                              </div>
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {rekeningList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRekTitipKode(activeTitip.kodeRekening);
                          setRekeningTitipModalOpen(true);
                        }}
                        className="flex items-center space-x-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg shadow-xs transition-colors cursor-pointer"
                      >
                        <ArrowRightLeft className="w-4 h-4" />
                        <span>Titip / Kembalikan Dana</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Selector bila karyawan memegang >1 Rekening Titip */}
                {titipList.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {titipList.map((t) => (
                      <button
                        key={t.kodeRekening}
                        type="button"
                        onClick={() => setSelectedRekTitipKode(t.kodeRekening)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                          activeTitip.kodeRekening === t.kodeRekening
                            ? 'bg-sky-800 text-white border-sky-800'
                            : 'bg-white dark:bg-slate-900 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                        }`}
                      >
                        {t.namaRekening} ({t.kodeRekening}) · Sisa {formatRupiahSingkat(t.saldoSaatIni)}
                      </button>
                    ))}
                  </div>
                )}

                {/* 4 KPI Audit Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-1 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between text-[10px] font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider">
                      <span className="truncate">Total Dana Dititipkan (+)</span>
                      <ArrowDownCircle className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    </div>
                    <div
                      className="text-lg font-black text-emerald-800 dark:text-emerald-300 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(activeTitip.saldoAwal + activeTitip.totalDititipkanMasuk)}
                    >
                      +{formatRupiahSingkat(activeTitip.saldoAwal + activeTitip.totalDititipkanMasuk)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                      {activeTitip.saldoAwal !== 0
                        ? `Saldo Awal ${formatRupiahSingkat(activeTitip.saldoAwal)} + ${activeTitip.jumlahTransaksiMasuk} Setoran`
                        : `${activeTitip.jumlahTransaksiMasuk} Transaksi Dana Masuk PT`}
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-800/70 space-y-1 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                      <span className="truncate">Sudah Dibelanjakan (-)</span>
                      <ArrowUpCircle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
                    </div>
                    <div
                      className="text-lg font-black text-amber-800 dark:text-amber-300 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(activeTitip.totalDibelanjakanKeluar)}
                    >
                      -{formatRupiahSingkat(activeTitip.totalDibelanjakanKeluar)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                      {activeTitip.jumlahTransaksiBelanja} Transaksi Belanja / Biaya / Gaji
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border border-zinc-200 dark:border-slate-700/80 space-y-1 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between text-[10px] font-bold text-zinc-700 dark:text-slate-200 uppercase tracking-wider">
                      <span className="truncate">Dikembalikan ke PT (-)</span>
                      <RotateCcw className="w-3.5 h-3.5 text-zinc-600 dark:text-slate-300 shrink-0" />
                    </div>
                    <div
                      className="text-lg font-black text-zinc-800 dark:text-slate-100 font-mono tabular-nums truncate whitespace-nowrap"
                      title={formatRupiah(activeTitip.totalDikembalikanKePt)}
                    >
                      -{formatRupiahSingkat(activeTitip.totalDikembalikanKePt)}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-slate-400 truncate">
                      {activeTitip.jumlahTransaksiKembali} Transfer Balik ke Rekening PT
                    </div>
                  </div>

                  <div className="p-3.5 bg-white dark:bg-slate-900 rounded-lg border-2 border-sky-300 dark:border-sky-700/80 space-y-1 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between text-[10px] font-bold text-sky-900 dark:text-sky-200 uppercase tracking-wider">
                      <span className="truncate">Sisa Saldo Rekening Titip</span>
                      <Wallet className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                    </div>
                    <div
                      className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
                        activeTitip.saldoSaatIni >= 0 ? 'text-sky-900 dark:text-sky-200' : 'text-rose-700 dark:text-rose-300'
                      }`}
                      title={formatRupiah(activeTitip.saldoSaatIni)}
                    >
                      {formatRupiahSingkat(activeTitip.saldoSaatIni)}
                    </div>
                    <div className="text-[11px] text-sky-800 dark:text-sky-300 truncate">
                      Dana amanah siap dipakai transaksi
                    </div>
                  </div>
                </div>

                {/* Filter Arah & Tabel Rincian Mutasi */}
                <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/70 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-sky-100/60 dark:bg-sky-900/40 border-b border-sky-200 dark:border-sky-800/70 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { key: 'ALL', label: `Semua (${activeTitip.mutasi.length})` },
                          { key: 'MASUK', label: `Dana Masuk / Titip (+)` },
                          { key: 'BELANJA', label: `Sudah Dibelanjakan (-)` },
                          { key: 'KEMBALI', label: `Kembali ke PT (-)` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setTitipFilterArah(f.key)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                            titipFilterArah === f.key
                              ? 'bg-sky-800 text-white'
                              : 'bg-white dark:bg-slate-900 text-sky-900 dark:text-sky-200 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-sky-900 dark:text-sky-200 font-medium">
                      Audit Kronologis: Uang Dititipkan → Rincian Belanja → Sisa Saldo
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-600 dark:text-slate-300 uppercase text-[10px] font-bold sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Tanggal</th>
                          <th className="py-2 px-3">Jenis Transaksi</th>
                          <th className="py-2 px-3">Sumber / Pihak / Rincian Belanja</th>
                          <th className="py-2 px-3 text-right">Dana Masuk (+)</th>
                          <th className="py-2 px-3 text-right">Belanja / Keluar (-)</th>
                          <th className="py-2 px-3 text-right">Sisa Saldo</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
                        {filteredMutasi.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-zinc-400">
                              Belum ada mutasi transaksi pada Rekening Titip ini.
                            </td>
                          </tr>
                        ) : (
                          filteredMutasi.map((m) => (
                            <tr key={`${m.id}-${m.modulSumber}`} className="hover:bg-sky-50/40 dark:hover:bg-sky-950/60 align-top">
                              <td className="py-2 px-3 whitespace-nowrap">
                                <div className="font-semibold text-zinc-900 dark:text-slate-100">{m.tanggal}</div>
                                <div className="text-[10px] font-mono text-zinc-400">{m.jam}</div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                      m.arah === 'MASUK'
                                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200'
                                        : m.arah === 'KEMBALI'
                                        ? 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-800 dark:text-slate-100'
                                        : 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200'
                                    }`}
                                  >
                                    {m.jenis}
                                  </span>
                                  {m.detailItems && m.detailItems.length > 1 && (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 border border-sky-200 dark:border-sky-800/70">
                                      {m.detailItems.length} Rincian
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="text-[10px] font-mono text-zinc-400 mt-0.5"
                                  title={
                                    m.mergedIds && m.mergedIds.length > 1
                                      ? `Gabungan Nota: ${m.mergedIds.join(', ')}`
                                      : m.id
                                  }
                                >
                                  {m.id}
                                  {m.mergedIds && m.mergedIds.length > 1 && (
                                    <span className="text-sky-600 dark:text-sky-400 ml-1">
                                      (+{m.mergedIds.length - 1} nota)
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-3 max-w-md">
                                <div className="font-semibold text-zinc-900 dark:text-slate-100">{m.pihakAtauRekeningLawan}</div>
                                <div className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">{m.uraian}</div>
                                {m.detailItems && m.detailItems.length > 1 ? (
                                  <div className="mt-1.5 rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/40 overflow-hidden divide-y divide-amber-100/90 dark:divide-amber-900/60">
                                    {m.detailItems.map((it, idx) => (
                                      <div
                                        key={idx}
                                        className="px-2.5 py-1.5 flex items-start justify-between gap-3 text-[10.5px]"
                                      >
                                        <div className="min-w-0">
                                          <span className="font-semibold text-zinc-800 dark:text-slate-100">
                                            {idx + 1}. {it.nama}
                                          </span>
                                          <span className="text-zinc-500 dark:text-slate-400 ml-1.5 font-mono text-[10px]">
                                            ({it.qty.toLocaleString('id-ID')} {it.satuan} ×{' '}
                                            {formatRupiah(it.harga)})
                                          </span>
                                        </div>
                                        <span className="font-mono font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap tabular-nums">
                                          {formatRupiah(it.subtotal)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  m.detailItems &&
                                  m.detailItems.length === 1 && (
                                    <div className="mt-1 space-y-0.5 pl-2 border-l-2 border-sky-200 dark:border-sky-800/70">
                                      {m.detailItems.map((it, idx) => (
                                        <div key={idx} className="text-[10px] text-zinc-600 dark:text-slate-300">
                                          • {it.nama} ({it.qty.toLocaleString('id-ID')} {it.satuan} ×{' '}
                                          {formatRupiah(it.harga)}) ={' '}
                                          <strong>{formatRupiah(it.subtotal)}</strong>
                                        </div>
                                      ))}
                                    </div>
                                  )
                                )}
                                {m.catatan && m.catatan !== m.uraian && (
                                  <div className="text-[10px] text-zinc-400 italic mt-0.5">
                                    Ket: {m.catatan}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap tabular-nums">
                                {m.nominalMasuk > 0 ? `+${formatRupiah(m.nominalMasuk)}` : '-'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap tabular-nums">
                                {m.nominalKeluar > 0 ? `-${formatRupiah(m.nominalKeluar)}` : '-'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-black text-sky-950 dark:text-sky-200 whitespace-nowrap tabular-nums">
                                {formatRupiah(m.saldoSetelah)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* GRAFIK RECHARTS: FLUKTUASI SALDO TITIPAN MITRA DARI WAKTU KE WAKTU */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-purple-200/90 dark:border-purple-800/70 shadow-2xs overflow-hidden">
            <div className="p-4 bg-gradient-to-r from-purple-50/70 dark:from-purple-950/50 via-indigo-50/40 dark:via-indigo-950/50 to-white dark:to-slate-900 border-b border-purple-100 dark:border-purple-900/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-700 text-white flex items-center justify-center shadow-xs shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-slate-100 flex items-center gap-2">
                    <span>Grafik Fluktuasi Saldo Titipan Mitra dari Waktu ke Waktu</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-800/70">
                      Visual Recharts
                    </span>
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-slate-400">
                    Pergerakan akumulasi dana titipan ({statement.namaMitra}) berdasarkan histori panen &amp; pinjaman PT
                  </p>
                </div>
              </div>

              {/* Chart Controls & Badges */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center space-x-1.5 bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/70 px-2.5 py-1 rounded-lg text-[11px]">
                  <span className="text-zinc-500 dark:text-slate-400">Puncak Titip:</span>
                  <strong
                    className="text-purple-900 dark:text-purple-200 font-mono tabular-nums font-bold whitespace-nowrap"
                    title={formatRupiah(chartStats.maxTitip)}
                  >
                    {formatRupiahSingkat(chartStats.maxTitip)}
                  </strong>
                </div>

                <div className="flex items-center space-x-1.5 bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 px-2 py-1 rounded-lg text-[11px]">
                  <span className="text-zinc-500 dark:text-slate-400">Filter:</span>
                  <select
                    value={chartViewFilter}
                    onChange={(e) => setChartViewFilter(e.target.value as any)}
                    className="bg-transparent font-semibold text-zinc-800 dark:text-slate-100 focus:outline-none cursor-pointer"
                  >
                    <option value="SEMUA">Semua Transaksi ({titipChartData.length})</option>
                    <option value="MUTASI_TITIP_ONLY">Hanya Mutasi Titip</option>
                  </select>
                </div>

                <label className="flex items-center space-x-1.5 bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80 px-2.5 py-1 rounded-lg text-[11px] cursor-pointer select-none text-zinc-700 dark:text-slate-200 hover:bg-zinc-50 dark:hover:bg-slate-800/80">
                  <input
                    type="checkbox"
                    checked={chartIncludeBon}
                    onChange={(e) => setChartIncludeBon(e.target.checked)}
                    className="rounded text-amber-600 dark:text-amber-400 focus:ring-0"
                  />
                  <span>Garis Saldo Bon</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowTitipChart(!showTitipChart)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-200 dark:hover:bg-slate-700 text-zinc-700 dark:text-slate-200 transition-colors cursor-pointer flex items-center space-x-1"
                >
                  {showTitipChart ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400" />
                      <span>Sembunyikan</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-500 dark:text-slate-400" />
                      <span>Tampilkan Grafik</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Recharts Container */}
            {showTitipChart && (
              <div className="p-4 sm:p-5 space-y-3">
                <div className="w-full h-64 sm:h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={titipChartData}
                      margin={{ top: 12, right: 25, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis
                        dataKey="timeLabel"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        stroke="#cbd5e1"
                      />
                      <YAxis
                        tickFormatter={(val) => {
                          if (val >= 1000000) return `${(val / 1000000).toFixed(1)}jt`;
                          if (val >= 1000) return `${(val / 1000).toFixed(0)}rb`;
                          return `${val}`;
                        }}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        stroke="#cbd5e1"
                        width={50}
                      />
                      <RechartsTooltip
                        content={({ active, payload }: any) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            return (
                              <div className="bg-zinc-900 text-white text-xs p-3 rounded-xl shadow-2xl border border-zinc-700 space-y-1.5 max-w-xs z-50 animate-in fade-in zoom-in-95">
                                <div className="flex items-center justify-between border-b border-zinc-800 pb-1 text-[10px]">
                                  <span className="font-mono text-zinc-300">
                                    {data.tanggal} {data.jam}
                                  </span>
                                  <span className="font-mono font-bold text-amber-300 bg-zinc-800 px-1.5 py-0.2 rounded border border-zinc-700">
                                    {data.id}
                                  </span>
                                </div>
                                <div className="font-semibold text-zinc-100 text-[11px] leading-tight">
                                  {data.jenis}
                                </div>
                                {data.keterangan && data.keterangan !== '-' && (
                                  <div className="text-[10px] text-zinc-400 line-clamp-2">
                                    {data.keterangan}
                                  </div>
                                )}
                                <div className="pt-1.5 border-t border-zinc-800 space-y-1">
                                  <div className="flex justify-between items-center text-[11px]">
                                    <span className="text-purple-300 font-medium">Saldo Titipan:</span>
                                    <span className="font-mono font-black text-purple-200">
                                      {formatRupiah(data.saldoTitip)}
                                    </span>
                                  </div>
                                  {data.perubahanTitip !== 0 && (
                                    <div className="flex justify-between items-center text-[10px]">
                                      <span className="text-zinc-400">Mutasi Titip:</span>
                                      <span
                                        className={`font-mono font-bold ${
                                          data.perubahanTitip > 0 ? 'text-emerald-400' : 'text-rose-400'
                                        }`}
                                      >
                                        {data.perubahanTitip > 0
                                          ? `+${formatRupiah(data.perubahanTitip)}`
                                          : formatRupiah(data.perubahanTitip)}
                                      </span>
                                    </div>
                                  )}
                                  {chartIncludeBon && (
                                    <div className="flex justify-between items-center text-[10px]">
                                      <span className="text-amber-300 font-medium">Saldo Bon Mitra:</span>
                                      <span className="font-mono font-bold text-amber-200">
                                        {formatRupiah(data.saldoBon)}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                      />
                      <Line
                        type="monotone"
                        name="Saldo Titipan Mitra (Rp)"
                        dataKey="saldoTitip"
                        stroke="#7e22ce"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#7e22ce', stroke: '#fff', strokeWidth: 1.5 }}
                        activeDot={{ r: 6, fill: '#581c87', stroke: '#fff', strokeWidth: 2 }}
                      />
                      {chartIncludeBon && (
                        <Line
                          type="monotone"
                          name="Saldo Bon Mitra (Rp)"
                          dataKey="saldoBon"
                          stroke="#d97706"
                          strokeWidth={1.75}
                          strokeDasharray="4 4"
                          dot={{ r: 2.5, fill: '#d97706' }}
                        />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {/* Footnote information */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-slate-400 pt-1 border-t border-zinc-100 dark:border-slate-800">
                  <div className="flex items-center space-x-3">
                    <span className="flex items-center space-x-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-700"></span>
                      <span>Garis Ungu: Saldo Titipan Hasil Bumi &amp; Pinjaman PT</span>
                    </span>
                    {chartIncludeBon && (
                      <span className="flex items-center space-x-1.5">
                        <span className="w-2.5 h-1 bg-amber-600 rounded"></span>
                        <span>Garis Putus Oranye: Kewajiban Bon Mitra</span>
                      </span>
                    )}
                  </div>
                  <span className="text-zinc-400 italic">
                    Arahkan kursor pada titik grafik untuk detail per mutasi
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* TAB PEMISAH: REKENING KORAN AKTIF (SALDO BERJALAN) VS HISTORY TRANSAKSI MITRA (SEMUA TRANSAKSI) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 p-3 space-y-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-zinc-200 dark:border-slate-700/80 bg-zinc-100 dark:bg-slate-800 p-1 text-xs gap-1">
                <button
                  type="button"
                  onClick={() => setLedgerTab('SALDO_BERJALAN')}
                  className={`px-3.5 py-2 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-2 ${
                    ledgerTab === 'SALDO_BERJALAN'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>Rekening Koran Aktif (Saldo Berjalan)</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                      ledgerTab === 'SALDO_BERJALAN'
                        ? 'bg-amber-400 text-slate-950 dark:text-slate-50 font-extrabold'
                        : 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    {historyBerjalanList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLedgerTab('HISTORY_SELESAI')}
                  className={`px-3.5 py-2 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-2 ${
                    ledgerTab === 'HISTORY_SELESAI'
                      ? 'bg-emerald-800 text-white shadow-xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span>History Transaksi Mitra (Semua)</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                      ledgerTab === 'HISTORY_SELESAI'
                        ? 'bg-emerald-200 dark:bg-emerald-900/60 text-emerald-950 dark:text-emerald-200 font-extrabold'
                        : 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    {allMitraHistoryList.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLedgerTab('NOTA_PROYEK')}
                  className={`px-3.5 py-2 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-2 ${
                    ledgerTab === 'NOTA_PROYEK'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'text-zinc-600 dark:text-slate-300 hover:text-zinc-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span>Nota Proyek (Markup)</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                      ledgerTab === 'NOTA_PROYEK'
                        ? 'bg-slate-950 text-amber-300 font-extrabold'
                        : markupList.length > 0
                        ? 'bg-amber-200 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100 font-bold'
                        : 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-700 dark:text-slate-200'
                    }`}
                  >
                    {markupList.length}
                  </span>
                </button>
              </div>

              <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                {ledgerTab === 'SALDO_BERJALAN' ? (
                  <span>
                    Menampilkan <strong>hanya saldo piutang &amp; titipan/upah yang sedang berjalan</strong>. Transaksi yang sudah lunas/cair tersimpan di History.
                  </span>
                ) : ledgerTab === 'NOTA_PROYEK' ? (
                  <span>
                    Dual pencatatan khusus nota proyek: <strong>Harga Asli</strong> tetap di piutang mitra, <strong>Harga Markup</strong> untuk ditagihkan ke buyer proyek.
                  </span>
                ) : (
                  <span>
                    Menampilkan <strong>seluruh riwayat transaksi mitra</strong> (Lunas Sinkron, Tunai, Transfer, Kliring Silang, serta detail Nota Lalu yang masih ada sangkutan hutang maupun sudah lunas).
                  </span>
                )}
              </div>
            </div>

            {ledgerTab === 'SALDO_BERJALAN' && (
              <div className="pt-2 border-t border-zinc-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 rounded-lg px-3 py-2">
                  <div className="text-[11px] text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
                    <span>
                      <strong>Download Rekening Koran Berjalan</strong> ({historyBerjalanList.length} baris saldo aktif):
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('jpg', 'SALDO_BERJALAN')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh Rekening Koran Berjalan sebagai gambar JPG (.jpg)"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'jpg' ? 'Membuat JPG...' : 'JPG (.jpg)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('png', 'SALDO_BERJALAN')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh Rekening Koran Berjalan sebagai gambar PNG (.png)"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'png' ? 'Membuat PNG...' : 'PNG (.png)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('pdf', 'SALDO_BERJALAN')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh Rekening Koran Berjalan sebagai dokumen PDF (.pdf)"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'pdf' ? 'Membuat PDF...' : 'PDF (.pdf)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('xlsx', 'SALDO_BERJALAN')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh Rekening Koran Berjalan ke Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'xlsx' ? 'Membuat Excel...' : 'Excel (.xlsx)'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {ledgerTab === 'HISTORY_SELESAI' && (
              <div className="pt-2 border-t border-zinc-100 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { key: 'SEMUA', label: 'Semua Transaksi' },
                        { key: 'MASIH_HUTANG', label: 'Masih Hutang / Berjalan' },
                        { key: 'LUNAS_SELESAI', label: 'Sudah Lunas / Cair' },
                        { key: 'KLIRING_SINKRON', label: 'Kliring Silang & Sinkron' },
                        { key: 'TUNAI_TRANSFER', label: 'Tunai & Transfer' },
                        { key: 'NOTA_LALU', label: 'Nota Lalu' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setHistoryFilterType(f.key)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          historyFilterType === f.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full lg:w-72">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Cari no nota, barang, kliring, tgl..."
                      className="w-full pl-8 pr-8 py-1.5 text-xs bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                    />
                    {historySearch && (
                      <button
                        type="button"
                        onClick={() => setHistorySearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-slate-100 cursor-pointer"
                        title="Bersihkan pencarian"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Bar Aksi Unduh History Transaksi Sesuai Filter Aktif */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 rounded-lg px-3 py-2">
                  <div className="text-[11px] text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
                    <span>
                      <strong>Download History Transaksi</strong> ({historySelesaiList.length} baris
                      {historyFilterType !== 'SEMUA' || historySearch.trim()
                        ? ` · Filter: ${getHistoryFilterLabel()}`
                        : ''}
                      ):
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={historySelesaiList.length === 0 || downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('jpg', 'CURRENT_VIEW')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh history transaksi sesuai filter sebagai gambar JPG (.jpg)"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'jpg' ? 'Membuat JPG...' : 'JPG (.jpg)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={historySelesaiList.length === 0 || downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('png', 'CURRENT_VIEW')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-cyan-700 hover:bg-cyan-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh history transaksi sesuai filter sebagai gambar PNG (.png)"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{downloadingHistoryFormat === 'png' ? 'Membuat PNG...' : 'PNG (.png)'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={historySelesaiList.length === 0 || downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('pdf', 'CURRENT_VIEW')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh data history transaksi sesuai filter dalam format PDF (.pdf)"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>
                        {downloadingHistoryFormat === 'pdf' ? 'Membuat PDF...' : 'PDF (.pdf)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={historySelesaiList.length === 0 || downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('xlsx', 'CURRENT_VIEW')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh data history transaksi sesuai filter ke Microsoft Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>
                        {downloadingHistoryFormat === 'xlsx' ? 'Membuat Excel...' : 'Excel (.xlsx)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={historySelesaiList.length === 0 || downloadingHistoryFormat !== null}
                      onClick={() => handleDownloadHistoryTransaksi('csv', 'CURRENT_VIEW')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-800 dark:text-slate-100 border border-zinc-300 dark:border-slate-700 disabled:opacity-40 transition-colors cursor-pointer shadow-2xs"
                      title="Unduh data history transaksi sesuai filter dalam format CSV (.csv)"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>CSV (.csv)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* CHECKLIST PEMBATAS & FILTER BULAN PADA PENCATATAN REKENING KORAN */}
            {ledgerTab !== 'NOTA_PROYEK' && availableViewMonths.length > 0 && (
              <div className="pt-2 border-t border-zinc-100 dark:border-slate-800">
                <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-lg px-3 py-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                      <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="font-extrabold">
                        Pembatas &amp; Checklist Bulan:
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold">
                        {viewPeriodeInfo.label} · {displayedRows.length} baris
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedViewMonths(null)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                          isAllViewMonthsChecked
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-500'
                            : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-600 hover:bg-zinc-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Semua Bulan ({availableViewMonths.length})
                      </button>
                      {!isAllViewMonthsChecked && (
                        <button
                          type="button"
                          onClick={() => setSelectedViewMonths(null)}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                        >
                          Reset Lengkap
                        </button>
                      )}
                      {availableViewMonths.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSelectedViewMonths([])}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 border border-zinc-300 dark:border-slate-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          Kosongkan
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {availableViewMonths.map((m) => {
                      const checked = activeViewMonthSet.has(m.key);
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => toggleViewMonthKey(m.key)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-200 border-amber-400 dark:border-amber-600 shadow-2xs'
                              : 'bg-white dark:bg-slate-900 text-zinc-500 dark:text-slate-400 border-zinc-200 dark:border-slate-700 hover:text-zinc-800 dark:hover:text-slate-200'
                          }`}
                          title={`${m.displayName}: ${m.count} transaksi · Piutang ${formatRupiah(m.totalPiutang)} · Titip ${formatRupiah(m.totalTitip)}`}
                        >
                          {checked ? (
                            <CheckSquare className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-zinc-400 dark:text-slate-500 shrink-0" />
                          )}
                          <span>{m.displayName}</span>
                          <span className="font-mono text-[10px] px-1 rounded bg-black/5 dark:bg-white/10">
                            {m.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* VIEW MODE: NOTA PROYEK MARKUP (DUAL ASLI VS MARKUP) */}
          {ledgerTab === 'NOTA_PROYEK' && (
            <PanelNotaProyekMarkup
              idMitra={statement.idMitra}
              namaMitra={statement.namaMitra}
              kodeMitra={statement.kodeMitra}
              profilPerusahaan={activeProfil}
              markupList={markupList}
              allCandidateRows={allMitraHistoryList}
              onOpenMarkupEditor={(row, existing) =>
                setMarkupModalTarget({ row, existing: existing || null })
              }
              onDeleteMarkup={async (idTransaksi) => {
                await api.deleteRekeningKoranMarkup(statement.idMitra, idTransaksi);
                setMarkupList((prev) => prev.filter((e) => e.idTransaksi !== idTransaksi));
              }}
            />
          )}

          {/* VIEW MODE 1: MODERN CORPORATE INVOICE TABLE VIEW */}
          {ledgerTab !== 'NOTA_PROYEK' && viewMode === 'TABEL' && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-300 dark:border-slate-700 shadow-2xs overflow-hidden">
              {/* Corporate Mini-Header Banner */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src={DEFAULT_PT_LOGO_URL}
                    alt="Logo PT Wijaya Agro Perkasa"
                    className="w-12 h-12 rounded-lg object-cover border border-amber-400/50 bg-white dark:bg-slate-900 p-0.5 shrink-0"
                  />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm sm:text-base font-black tracking-wide uppercase text-white">
                        {activeProfil.namaPerusahaan}
                      </h2>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-400 text-slate-950 dark:text-slate-50 uppercase">
                        {ledgerTab === 'SALDO_BERJALAN' ? 'REKENING KORAN BERJALAN' : 'HISTORY TRANSAKSI MITRA (SEMUA)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Kepada YTH: <strong className="text-white">{statement.namaMitra}</strong> ({statement.kodeMitra}) ·{' '}
                      {statement.alamat && statement.alamat !== '-' ? `${statement.alamat} · ` : ''}
                      Telp: {statement.telepon || '-'}
                    </p>
                  </div>
                </div>

                <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-right shrink-0">
                  {(() => {
                    const sisaBayar = statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip);
                    const sisaTitip = statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan);
                    const displayPiutangTotal =
                      ledgerTab === 'SALDO_BERJALAN'
                        ? (statement.totalPiutangBerjalanTampil ?? statement.totalBonKeseluruhan)
                        : statement.totalBonKeseluruhan;
                    const displayTitipTotal =
                      ledgerTab === 'SALDO_BERJALAN'
                        ? (statement.totalTitipBerjalanTampil ?? statement.totalTitip)
                        : statement.totalTitip;
                    const hasBayarBonSiklus =
                      ledgerTab === 'SALDO_BERJALAN' && (statement.totalBayarBonSiklusBerjalan || 0) > 0;
                    const adaSaldoSilang = statement.totalBonKeseluruhan > 0 && statement.totalTitip > 0;
                    const adaRumusPengurang = displayPiutangTotal > 0 && displayTitipTotal > 0;
                    const totalBelumPutusKg = statement.totalTitipBelumPutusKg || 0;
                    if (sisaBayar > 0) {
                      return (
                        <>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            Yang Harus Dibayar (Piutang Mitra)
                          </div>
                          <div className="text-base sm:text-lg font-black font-mono tabular-nums text-white">
                            Piutang {formatRupiah(sisaBayar)}
                          </div>
                          {adaRumusPengurang && (
                            <div className="text-[10px] font-mono tabular-nums text-slate-300">
                              Piutang {formatRupiahSingkat(displayPiutangTotal)} − {hasBayarBonSiklus && statement.totalTitip <= 0 ? 'Bayar Bon' : 'Titip'} {formatRupiahSingkat(displayTitipTotal)}
                              {adaSaldoSilang && !hasBayarBonSiklus ? ' · Belum Kliring' : ''}
                            </div>
                          )}
                          {totalBelumPutusKg > 0 && (
                            <div className="text-[10px] font-mono tabular-nums text-amber-300 font-bold mt-0.5">
                              + Titip Panen Belum Putus: {totalBelumPutusKg.toLocaleString('id-ID')} Kg
                            </div>
                          )}
                        </>
                      );
                    }
                    if (sisaTitip > 0) {
                      return (
                        <>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                            Yang Harus Dibayar (Hutang PT ke Mitra)
                          </div>
                          <div className="text-base sm:text-lg font-black font-mono tabular-nums text-emerald-300">
                            Hutang {formatRupiah(sisaTitip)}
                          </div>
                          {adaSaldoSilang && (
                            <div className="text-[10px] font-mono tabular-nums text-slate-300">
                              Titip {formatRupiahSingkat(statement.totalTitip)} − Piutang {formatRupiahSingkat(statement.totalBonKeseluruhan)} · Belum Kliring
                            </div>
                          )}
                          {totalBelumPutusKg > 0 && (
                            <div className="text-[10px] font-mono tabular-nums text-amber-300 font-bold mt-0.5">
                              + Titip Panen Belum Putus: {totalBelumPutusKg.toLocaleString('id-ID')} Kg
                            </div>
                          )}
                        </>
                      );
                    }
                    return (
                      <>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                          {totalBelumPutusKg > 0 ? 'Saldo Rupiah / Titip Panen' : 'Yang Harus Dibayar'}
                        </div>
                        <div className="text-base font-black font-mono tabular-nums text-emerald-300">
                          {adaSaldoSilang ? 'Impas Rp 0 (Belum Kliring)' : 'LUNAS / IMPAS (Rp 0)'}
                        </div>
                        {totalBelumPutusKg > 0 && (
                          <div className="text-[10px] font-mono tabular-nums text-amber-300 font-bold mt-0.5">
                            Titip Panen Belum Putus: {totalBelumPutusKg.toLocaleString('id-ID')} Kg
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {(statement.rekapPengambilanBahan?.length || 0) > 0 && (
                <div className="px-4 py-2.5 bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
                    <Package className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Akumulasi Pengambilan Bahan Gudang:</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(statement.rekapPengambilanBahan || []).map((b) => (
                      <span
                        key={`${b.namaProduk}-${b.satuan}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 font-mono font-bold text-[11px]"
                      >
                        <span>{b.namaProduk}:</span>
                        <span className="text-amber-700 dark:text-amber-300">
                          {b.totalQty.toLocaleString('id-ID')} {b.satuan}
                        </span>
                        <span className="text-[10px] font-sans font-normal text-zinc-500 dark:text-slate-400">
                          ({b.jumlahTrx}x ambil)
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-zinc-100 dark:bg-slate-800 border-b-2 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-100 font-extrabold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">NO.</th>
                      <th className="py-3 px-3 w-24">TANGGAL</th>
                      <th className="py-3 px-3 min-w-[230px]">ITEM / URAIAN BARANG</th>
                      <th className="py-3 px-3 text-center w-20">QTY</th>
                      <th className="py-3 px-3 text-right w-28">HARGA</th>
                      <th className="py-3 px-3 text-right w-32 bg-rose-50/60 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200">
                        {ledgerTab === 'SALDO_BERJALAN'
                          ? (statement.totalPencairanTitipSiklusBerjalan || 0) > 0
                            ? 'PIUTANG / KELUAR'
                            : 'PIUTANG'
                          : 'BON / PIUTANG'}
                      </th>
                      <th className="py-3 px-3 text-right w-32 bg-emerald-50/60 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200">
                        {ledgerTab === 'SALDO_BERJALAN' ? 'TITIP / HAK' : 'BAYAR / NILAI'}
                      </th>
                      <th className="py-3 px-3 min-w-[190px]">KETERANGAN</th>
                      <th className="py-3 px-3 text-center w-28">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80 text-zinc-800 dark:text-slate-100">
                    {groupedDisplayedEntries.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-zinc-500 dark:text-slate-400">
                          {viewPeriodeInfo.isPartial
                            ? 'Tidak ada transaksi pada bulan yang diceklis — silakan pilih minimal 1 bulan di atas atau klik "Semua Bulan".'
                            : ledgerTab === 'SALDO_BERJALAN'
                            ? 'Tidak ada saldo piutang atau titipan yang sedang berjalan (Semua transaksi sudah Lunas / Cair).'
                            : 'Tidak ada riwayat transaksi yang cocok dengan filter / pencarian untuk mitra ini.'}
                        </td>
                      </tr>
                    ) : (
                      groupedDisplayedEntries.map((entry) => {
                        if (entry.kind === 'MONTH_DIVIDER') {
                          return (
                            <tr
                              key={`tbl-divider-${entry.monthKey}-${entry.segmentIndex}`}
                              className="bg-slate-200/85 dark:bg-slate-800/95 border-y-2 border-slate-400/90 dark:border-slate-600"
                            >
                              <td colSpan={5} className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-block w-1.5 h-4 rounded-xs bg-slate-900 dark:bg-amber-400 shrink-0" />
                                  <Calendar className="w-3.5 h-3.5 text-slate-700 dark:text-amber-300 shrink-0" />
                                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-900 dark:text-white">
                                    PEMBATAS BULAN: {entry.label}
                                  </span>
                                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white/90 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700">
                                    {entry.count} Transaksi
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] font-extrabold text-rose-900 dark:text-rose-300 whitespace-nowrap">
                                {entry.totalPiutang > 0 ? formatRupiah(entry.totalPiutang) : '-'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] font-extrabold text-emerald-900 dark:text-emerald-300 whitespace-nowrap">
                                {entry.totalTitip > 0 ? formatRupiah(entry.totalTitip) : '-'}
                              </td>
                              <td colSpan={2} className="py-2.5 px-3 text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                                Subtotal Periode {entry.displayName}
                              </td>
                            </tr>
                          );
                        }

                        const row = entry.row;
                        const rowIdx = entry.rowNumber - 1;
                        const items = row.itemsDetail || [];
                        const isMultiItem = items.length > 1;
                        const singleItem = items.length === 1 ? items[0] : null;
                        const parentTxId = row.idTransaksiInduk || row.id;
                        const sisaNotaIndukVal =
                          row.sisaPiutangNotaInduk ?? row.sisaPiutangNota ?? row.debet;

                        const nominalPiutangCol =
                          ledgerTab === 'SALDO_BERJALAN'
                            ? row.piutangBerjalan ?? row.sisaPiutangNota ?? row.debet
                            : row.debet;
                        const nominalTitipCol =
                          ledgerTab === 'SALDO_BERJALAN'
                            ? row.titipBerjalan ?? (row.kredit === 0 ? row.nominalMutasiHak || 0 : 0)
                            : row.kredit > 0
                            ? row.kredit
                            : row.nominalMutasiHak || (row.debet === 0 ? row.nominalTransaksi || 0 : 0);

                        const ketUtama = (row.catatanTransaksi || '').trim();
                        const sisaHutangNotaRow =
                          row.debet > 0 ? (row.sisaPiutangNota ?? row.piutangBerjalan ?? 0) : 0;
                        const sudahTerbayarNotaRow =
                          row.debet > 0 && sisaHutangNotaRow < row.debet
                            ? row.debet - sisaHutangNotaRow
                            : 0;
                        const isKliringRow =
                          row.statusTransaksi === 'KLIRING_SILANG' ||
                          row.metodePembayaran === 'KLIRING_SILANG' ||
                          (row.jenis || '').toUpperCase().includes('KLIRING');
                        const isSinkronRow =
                          !isKliringRow &&
                          (row.statusTransaksi === 'SINKRON' ||
                            row.metodePembayaran === 'SINKRON' ||
                            (row.jenis || '').toUpperCase().includes('SINKRON'));

                        const isBelumPutusRow = Boolean(
                          row.isBelumPutusHarga || row.statusTransaksi === 'BELUM_PUTUS_HARGA'
                        );
                        const isJualHbBelumPutusRow = Boolean(
                          row.isPenjualanHb && isBelumPutusRow
                        );
                        const isDpPenjualanHbRow = Boolean(row.isDpPenjualanHb);

                        return (
                          <tr
                            key={row.id}
                            className={
                              isBelumPutusRow
                                ? 'bg-amber-50/50 dark:bg-amber-950/40 hover:bg-amber-50/80 dark:hover:bg-amber-950/60 transition-colors align-top'
                                : row.isCatatPengambilanBahan
                                ? 'bg-amber-50/35 dark:bg-amber-950/25 hover:bg-amber-50/70 dark:hover:bg-amber-950/45 transition-colors align-top'
                                : (row.isBayarBonSiklusBerjalan || isDpPenjualanHbRow) && ledgerTab === 'SALDO_BERJALAN'
                                ? 'bg-emerald-50/50 dark:bg-emerald-950/40 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/60 transition-colors align-top'
                                : row.isPencairanTitipSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN'
                                ? 'bg-sky-50/40 dark:bg-sky-950/30 hover:bg-sky-50/70 dark:hover:bg-sky-950/50 transition-colors align-top'
                                : 'hover:bg-amber-50/30 dark:hover:bg-amber-950/60 transition-colors align-top'
                            }
                          >
                            <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-zinc-500 dark:text-slate-400 text-[11px]">
                              {rowIdx + 1}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-zinc-700 dark:text-slate-200">
                              {row.isRekapKasbonBulanan ? (
                                <>
                                  <div className="font-bold text-zinc-900 dark:text-slate-100">
                                    {row.periodeBulanKasbon || row.tanggal}
                                  </div>
                                  {row.rentangTanggalKasbon && (
                                    <div className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold">
                                      {row.rentangTanggalKasbon}
                                    </div>
                                  )}
                                  <div className="text-[9px] text-zinc-400">{parentTxId}</div>
                                </>
                              ) : (
                                <>
                                  <div className="font-bold text-zinc-900 dark:text-slate-100">{row.tanggal}</div>
                                  <div className="text-[10px] text-zinc-400">{parentTxId}</div>
                                  {row.jam && <div className="text-[9px] text-zinc-400">{row.jam}</div>}
                                </>
                              )}
                            </td>

                            {/* ITEM / NAMA BARANG */}
                            <td className="py-3 px-3">
                              <div className="space-y-1">
                                {(row.isNotaLalu || row.isNotaNgunci || row.fotoNota || isBelumPutusRow || isDpPenjualanHbRow || !row.isNotaSilang || ledgerTab === 'HISTORY_SELESAI') && (
                                  <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-zinc-500 dark:text-slate-400">
                                    {!row.isNotaSilang && (
                                      <span className="font-bold uppercase tracking-wide text-zinc-700 dark:text-slate-200">
                                        {row.jenis.replace(/_/g, ' ')}
                                      </span>
                                    )}
                                    {isDpPenjualanHbRow && (
                                      <span className="px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 font-bold text-[9px] uppercase">
                                        DP Masuk
                                      </span>
                                    )}
                                    {row.isPencairanTitipSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN' && (
                                      <span className="px-1.5 py-0.5 rounded border border-sky-300 dark:border-sky-700/80 bg-sky-100 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200 font-bold text-[9px] uppercase">
                                        Uang Keluar · Cair Titip
                                        {row.rekeningKode &&
                                        row.rekeningKode !== 'BON01' &&
                                        row.rekeningKode !== 'TIT01' &&
                                        row.rekeningKode !== 'SINKRON' &&
                                        row.rekeningKode !== 'KOMPENSASI_TITIP'
                                          ? ` · ${row.rekeningKode}`
                                          : ''}
                                      </span>
                                    )}
                                    {row.isCatatPengambilanBahan && (
                                      <span className="px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase">
                                        Ambil Bahan · {row.qtyDisplay}
                                      </span>
                                    )}
                                    {isBelumPutusRow && (
                                      <span className="px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase">
                                        Belum Putus Harga
                                      </span>
                                    )}
                                    {isJualHbBelumPutusRow && (
                                      <span className="px-1.5 py-0.5 rounded border border-sky-300 dark:border-sky-700/80 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 font-bold text-[9px] uppercase">
                                        Barang di Pembeli · Tonase Awal
                                      </span>
                                    )}
                                    {!isJualHbBelumPutusRow && isBelumPutusRow && row.isTitipNonFisik && (
                                      <span className="px-1.5 py-0.5 rounded border border-orange-300 dark:border-orange-700/80 bg-orange-100 dark:bg-orange-900/40 text-orange-900 dark:text-orange-200 font-bold text-[9px] uppercase">
                                        Titip Lama · Non-Fisik
                                      </span>
                                    )}
                                    {!isJualHbBelumPutusRow && isBelumPutusRow && !row.isTitipNonFisik && (
                                      <span className="px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-bold text-[9px] uppercase">
                                        Fisik Gudang
                                      </span>
                                    )}
                                    {ledgerTab === 'HISTORY_SELESAI' && isKliringRow && (
                                      <span className="px-1.5 py-0.5 rounded border border-indigo-300 dark:border-indigo-700/80 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 font-bold text-[9px] uppercase">
                                        Kliring Silang
                                      </span>
                                    )}
                                    {ledgerTab === 'HISTORY_SELESAI' && isSinkronRow && (
                                      <span className="px-1.5 py-0.5 rounded border border-purple-300 dark:border-purple-700/80 bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-300 font-bold text-[9px] uppercase">
                                        Lunas Sinkron
                                      </span>
                                    )}
                                    {ledgerTab === 'HISTORY_SELESAI' &&
                                      !isKliringRow &&
                                      !isSinkronRow &&
                                      row.metodePembayaran &&
                                      row.metodePembayaran !== 'NOTA_LALU' && (
                                        <span className="px-1.5 py-0.5 rounded border border-zinc-300 dark:border-slate-700 bg-zinc-100 dark:bg-slate-800 text-zinc-800 dark:text-slate-100 font-bold text-[9px] uppercase">
                                          {row.metodePembayaran.replace(/_/g, ' ')}
                                          {row.rekeningKode &&
                                          row.rekeningKode !== 'BON01' &&
                                          row.rekeningKode !== 'TIT01' &&
                                          row.rekeningKode !== 'SINKRON' &&
                                          row.rekeningKode !== 'KOMPENSASI_TITIP'
                                            ? ` · ${row.rekeningKode}`
                                            : ''}
                                        </span>
                                      )}
                                    {ledgerTab === 'HISTORY_SELESAI' &&
                                      !isBelumPutusRow &&
                                      (row.debet > 0 ? (
                                        sisaHutangNotaRow > 0 ? (
                                          <span className="px-1.5 py-0.5 rounded border border-rose-300 dark:border-rose-700/80 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 font-bold text-[9px] uppercase">
                                            Belum Lunas · Sisa {formatRupiah(sisaHutangNotaRow)}
                                          </span>
                                        ) : (
                                          <span className="px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold text-[9px] uppercase">
                                            Lunas
                                          </span>
                                        )
                                      ) : row.kategoriMutasiHak === 'TITIP_MASUK' && (row.sisaTitipNota ?? row.titipBerjalan ?? 0) > 0 ? (
                                        <span className="px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase">
                                          Titip Berjalan · Sisa {formatRupiah(row.sisaTitipNota ?? row.titipBerjalan ?? 0)}
                                        </span>
                                      ) : row.kategoriMutasiHak === 'UPAH_TERCATAT' ? (
                                        <span className="px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase">
                                          {row.isGajiBulanBerjalanKosong
                                            ? 'Belum Diinput'
                                            : 'Gaji Belum Cair'}
                                        </span>
                                      ) : !isKliringRow && !isSinkronRow ? (
                                        <span className="px-1.5 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold text-[9px] uppercase">
                                          Selesai / Lunas
                                        </span>
                                      ) : null)}
                                    {row.isNotaLalu && (
                                      <span className="px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 font-bold text-amber-900 dark:text-amber-200 text-[9px] uppercase">
                                        Nota Lalu{row.noNotaLalu ? `: ${row.noNotaLalu}` : ''}
                                      </span>
                                    )}
                                      {row.isNotaNgunci && (
                                        <span className="font-bold text-rose-700 dark:text-rose-300">
                                          · Nota Kunci
                                        </span>
                                      )}
                                      {(Boolean(row.isNotaLalu) || Boolean(row.noNotaLalu)) && (() => {
                                        const photoUrl = (row.attachment_url || row.fotoNota || '').trim();
                                        const allImgs = photoUrl ? photoUrl.split('|||').map((s) => s.trim()).filter(Boolean) : [];
                                        const firstThumb = allImgs[0];
                                        const txNominal =
                                          nominalPiutangCol > 0
                                            ? nominalPiutangCol
                                            : nominalTitipCol || row.debet || row.kredit || row.nominalMutasiHak || 0;
                                        return (
                                          <div className="inline-flex items-center gap-1.5 flex-wrap">
                                            {firstThumb && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setPreviewPhoto({
                                                    imageUrl: photoUrl,
                                                    fullImageUrl: photoUrl,
                                                    title: `Bukti Fisik Nota - ${row.noNotaLalu || parentTxId}`,
                                                    nomorBukti: row.noNotaLalu || parentTxId,
                                                    noNota: row.noNotaLalu,
                                                    namaMitra: statement?.namaMitra,
                                                    tanggal: row.tanggal,
                                                    jenis: row.jenis,
                                                    nominalText: formatRupiah(txNominal),
                                                    nominalValue: txNominal,
                                                    keterangan: ketUtama || row.keterangan,
                                                    targetTxId: parentTxId,
                                                  })
                                                }
                                                className="p-1 pr-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs group"
                                                title="Klik untuk melihat foto fisik nota penuh"
                                              >
                                                <div className="relative w-7 h-7 rounded border border-amber-400 overflow-hidden bg-black shrink-0">
                                                  <img
                                                    src={firstThumb}
                                                    alt="Nota"
                                                    className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                                    loading="lazy"
                                                  />
                                                </div>
                                                <div className="flex flex-col text-left">
                                                  <span className="font-bold flex items-center gap-1 text-[10px] text-amber-950 dark:text-amber-200">
                                                    <Camera className="w-3 h-3 text-amber-700 dark:text-amber-300" />
                                                    <span>Foto Capture</span>
                                                    {allImgs.length > 1 && (
                                                      <span className="text-[9px] bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 px-1 rounded font-bold">
                                                        {allImgs.length}
                                                      </span>
                                                    )}
                                                  </span>
                                                  <span className="text-[9px] text-amber-700 dark:text-amber-300 font-medium">Lihat Nota Fisik</span>
                                                </div>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openReplaceFotoModal({
                                                  idTransaksi: parentTxId,
                                                  noNota: row.noNotaLalu,
                                                  tanggal: row.tanggal,
                                                  jenis: row.jenis,
                                                  nominal: txNominal,
                                                  keterangan: ketUtama || row.keterangan,
                                                  rawFotoUrl: photoUrl,
                                                })
                                              }
                                              className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                                                firstThumb
                                                  ? 'bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-600 text-sky-900 dark:text-sky-200 hover:text-white border-sky-300 dark:border-sky-700/80'
                                                  : 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-600 text-amber-900 dark:text-amber-200 hover:text-white border-amber-300 dark:border-amber-700/80'
                                              }`}
                                              title={
                                                firstThumb
                                                  ? 'Ganti foto capture nota lalu ini jika salah mitra/nota'
                                                  : 'Upload capture foto nota lalu untuk transaksi ini'
                                              }
                                            >
                                              <UploadCloud className="w-3 h-3" />
                                              <span>{firstThumb ? 'Ganti Capture' : 'Upload Capture'}</span>
                                            </button>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}

                                {isMultiItem ? (() => {
                                  const isKasbonBulananRow = Boolean(row.isRekapKasbonBulanan);
                                  const hasPerItemId = items.some((it) => Boolean(it.idTransaksiItem));
                                  const isAllKg = items.every(
                                    (it) => String(it.satuan || '').trim().toLowerCase() === 'kg'
                                  );
                                  const totalQtyBox =
                                    Math.round(items.reduce((s, it) => s + (Number(it.qty) || 0), 0) * 100) / 100;
                                  const totalSubtotalBox = items.reduce(
                                    (s, it) => s + (Number(it.subtotal) || 0),
                                    0
                                  );

                                  if (isKasbonBulananRow) {
                                    return (
                                      <div className="border border-zinc-200 dark:border-slate-700/80 rounded-lg overflow-hidden bg-zinc-50/70 dark:bg-slate-800/60">
                                        <table className="w-full text-[11px] border-collapse">
                                          <thead className="bg-zinc-100 dark:bg-slate-800 border-b border-zinc-200 dark:border-slate-700/80 text-[9px] font-bold uppercase text-zinc-600 dark:text-slate-300">
                                            <tr>
                                              <th className="py-1.5 px-2 text-left whitespace-nowrap">Tanggal / Nota</th>
                                              <th className="py-1.5 px-2 text-left">Uraian Kasbon &amp; Keterangan</th>
                                              <th className="py-1.5 px-2 text-right whitespace-nowrap">Nominal</th>
                                              <th className="py-1.5 px-1.5 text-center whitespace-nowrap">Aksi</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-zinc-200/70 dark:divide-slate-700/80 bg-white dark:bg-slate-900">
                                            {items.map((it, idx) => (
                                              <tr
                                                key={it.idTransaksiItem || idx}
                                                className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 align-top"
                                              >
                                                <td className="py-1.5 px-2 font-mono tabular-nums whitespace-nowrap">
                                                  <div className="font-bold text-zinc-900 dark:text-slate-100 text-[10px]">
                                                    {it.tanggalItem || row.tanggal}
                                                  </div>
                                                  {it.idTransaksiItem && (
                                                    <div className="text-[9px] text-zinc-400">
                                                      {it.idTransaksiItem}
                                                    </div>
                                                  )}
                                                </td>
                                                <td className="py-1.5 px-2">
                                                  <div className="font-semibold text-zinc-900 dark:text-slate-100 leading-snug">
                                                    {idx + 1}. {it.nama}
                                                  </div>
                                                  {it.jenisItem && (
                                                    <div className="text-[9px] font-medium text-zinc-500 dark:text-slate-400 mt-0.5">
                                                      {it.jenisItem}
                                                      {it.jamItem ? ` · ${it.jamItem.slice(0, 5)}` : ''}
                                                    </div>
                                                  )}
                                                </td>
                                                <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold text-rose-800 dark:text-rose-300 whitespace-nowrap">
                                                  {formatRupiah(it.subtotal)}
                                                  {it.sisaPiutangItem !== undefined &&
                                                    it.sisaPiutangItem > 0 &&
                                                    it.sisaPiutangItem < it.subtotal && (
                                                      <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                                        Sisa: {formatRupiah(it.sisaPiutangItem)}
                                                      </div>
                                                    )}
                                                </td>
                                                <td className="py-1.5 px-1.5 text-center whitespace-nowrap">
                                                  {it.idTransaksiItem && (
                                                    <div className="inline-flex items-center gap-1">
                                                      <button
                                                        type="button"
                                                        disabled={partnerActionBusy}
                                                        onClick={() =>
                                                          openQuickPayModal({
                                                            idNotaTarget: it.idTransaksiItem!,
                                                            noNotaLabel: it.idTransaksiItem!,
                                                            sisaNotaTarget: it.sisaPiutangItem ?? it.subtotal,
                                                            isTargetNgunci: Boolean(it.isNotaNgunciItem),
                                                          })
                                                        }
                                                        className="p-1 text-emerald-700 dark:text-emerald-300 hover:text-white hover:bg-emerald-700 rounded transition-colors cursor-pointer"
                                                        title={`Bayar nota ${it.idTransaksiItem} (${formatRupiah(it.sisaPiutangItem ?? it.subtotal)})`}
                                                      >
                                                        <HandCoins className="w-3 h-3" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={partnerActionBusy}
                                                        onClick={() =>
                                                          openModalUbahStatusNota({
                                                            idNota: it.idTransaksiItem!,
                                                            noNota: it.idTransaksiItem!,
                                                            nominal: it.sisaPiutangItem ?? it.subtotal,
                                                            targetNgunci: !it.isNotaNgunciItem,
                                                          })
                                                        }
                                                        className="p-1 text-rose-700 dark:text-rose-300 hover:text-white hover:bg-rose-700 rounded transition-colors cursor-pointer"
                                                        title={`Kunci nota ${it.idTransaksiItem}`}
                                                      >
                                                        <Lock className="w-2.5 h-2.5" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => setUniversalEditId(it.idTransaksiItem!)}
                                                        className="p-1 text-zinc-600 dark:text-slate-300 hover:text-zinc-950 dark:hover:text-slate-100 hover:bg-zinc-200 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
                                                        title={`Edit ${it.nama} (${it.idTransaksiItem})`}
                                                      >
                                                        <Pencil className="w-2.5 h-2.5" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={partnerActionBusy || deletingTx}
                                                        onClick={() => {
                                                          setDeleteTxError('');
                                                          setDeleteTxTarget({
                                                            idTransaksi: it.idTransaksiItem!,
                                                            tanggal: it.tanggalItem || row.tanggal,
                                                            uraian: it.nama,
                                                            nominal: it.subtotal,
                                                            keterangan: it.catatanItem || undefined,
                                                          });
                                                        }}
                                                        className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded transition-colors cursor-pointer"
                                                        title={`Hapus transaksi ${it.idTransaksiItem}`}
                                                      >
                                                        <Trash2 className="w-2.5 h-2.5" />
                                                      </button>
                                                    </div>
                                                  )}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                          <tfoot className="bg-zinc-100/90 dark:bg-slate-800/90 border-t border-zinc-200 dark:border-slate-700/80 text-[10px] font-bold text-zinc-800 dark:text-slate-100">
                                            <tr>
                                              <td className="py-1.5 px-2 text-left" colSpan={2}>
                                                Total Kasbon {row.periodeBulanKasbon || ''} ({items.length} Transaksi)
                                              </td>
                                              <td className="py-1.5 px-2 text-right font-mono tabular-nums font-extrabold text-rose-800 dark:text-rose-300 whitespace-nowrap">
                                                {formatRupiah(totalSubtotalBox)}
                                              </td>
                                              <td />
                                            </tr>
                                          </tfoot>
                                        </table>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div className="border border-zinc-200 dark:border-slate-700/80 rounded-lg overflow-hidden bg-zinc-50/70 dark:bg-slate-800/60">
                                      <table className="w-full text-[11px] border-collapse">
                                        <thead className="bg-zinc-100 dark:bg-slate-800 border-b border-zinc-200 dark:border-slate-700/80 text-[9px] font-bold uppercase text-zinc-600 dark:text-slate-300">
                                          <tr>
                                            <th className="py-1 px-2 text-left">
                                              {row.jenis.includes('HASIL BUMI') ? 'Komoditas' : 'Nama Barang'}
                                            </th>
                                            <th className="py-1 px-2 text-center">Qty</th>
                                            <th className="py-1 px-2 text-right">Harga</th>
                                            <th className="py-1 px-2 text-right">Subtotal</th>
                                            {hasPerItemId && (
                                              <th className="py-1 px-1.5 text-center w-14">Aksi</th>
                                            )}
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-200/70 dark:divide-slate-700/80 bg-white dark:bg-slate-900">
                                          {items.map((it, idx) => (
                                            <tr key={it.idTransaksiItem || idx} className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/80">
                                              <td className="py-1 px-2 font-semibold text-zinc-900 dark:text-slate-100">
                                                {idx + 1}. {it.nama}
                                              </td>
                                              <td className="py-1 px-2 text-center font-mono tabular-nums text-zinc-700 dark:text-slate-200 whitespace-nowrap">
                                                {it.qty} {it.satuan}
                                              </td>
                                              <td className="py-1 px-2 text-right font-mono tabular-nums text-zinc-600 dark:text-slate-300 whitespace-nowrap">
                                                {it.isBelumPutusHarga ? (
                                                  <span className="text-amber-700 dark:text-amber-300 font-bold">Belum Putus</span>
                                                ) : (
                                                  formatRupiah(it.harga)
                                                )}
                                              </td>
                                              <td className="py-1 px-2 text-right font-mono tabular-nums font-bold text-zinc-900 dark:text-slate-100 whitespace-nowrap">
                                                {it.isBelumPutusHarga ? (
                                                  <span className="text-amber-700 dark:text-amber-300 font-bold">Belum Putus</span>
                                                ) : (
                                                  formatRupiah(it.subtotal)
                                                )}
                                              </td>
                                              {hasPerItemId && (
                                                <td className="py-1 px-1.5 text-center whitespace-nowrap">
                                                  {it.idTransaksiItem && (
                                                    <div className="inline-flex items-center gap-1">
                                                      <button
                                                        type="button"
                                                        onClick={() => setUniversalEditId(it.idTransaksiItem!)}
                                                        className="p-1 text-zinc-600 dark:text-slate-300 hover:text-zinc-950 dark:hover:text-slate-100 hover:bg-zinc-200 dark:hover:bg-slate-700 rounded transition-colors cursor-pointer"
                                                        title={`Edit ${it.nama} (${it.idTransaksiItem})`}
                                                      >
                                                        <Pencil className="w-2.5 h-2.5" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={partnerActionBusy || deletingTx}
                                                        onClick={() => {
                                                          setDeleteTxError('');
                                                          setDeleteTxTarget({
                                                            idTransaksi: it.idTransaksiItem!,
                                                            tanggal: row.tanggal,
                                                            uraian: `${it.nama} (${it.qty} ${it.satuan})`,
                                                            nominal: it.subtotal,
                                                            keterangan: ketUtama || undefined,
                                                          });
                                                        }}
                                                        className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded transition-colors cursor-pointer"
                                                        title={`Hapus item ${it.nama} (${it.idTransaksiItem})`}
                                                      >
                                                        <Trash2 className="w-2.5 h-2.5" />
                                                      </button>
                                                    </div>
                                                  )}
                                                </td>
                                              )}
                                            </tr>
                                          ))}
                                        </tbody>
                                        <tfoot className="bg-zinc-100/90 dark:bg-slate-800/90 border-t border-zinc-200 dark:border-slate-700/80 text-[10px] font-bold text-zinc-800 dark:text-slate-100">
                                          <tr>
                                            <td className="py-1 px-2 text-left">
                                              Total ({items.length} {row.jenis.includes('HASIL BUMI') ? 'Komoditas' : 'Item'})
                                            </td>
                                            <td className="py-1 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                              {isAllKg ? `${totalQtyBox.toLocaleString('id-ID')} Kg` : `${items.length} Item`}
                                            </td>
                                            <td className="py-1 px-2 text-right text-zinc-500 dark:text-slate-400">Akhir</td>
                                            <td className="py-1 px-2 text-right font-mono tabular-nums font-extrabold text-emerald-900 dark:text-emerald-200 whitespace-nowrap">
                                              {formatRupiah(totalSubtotalBox)}
                                            </td>
                                            {hasPerItemId && <td />}
                                          </tr>
                                        </tfoot>
                                      </table>
                                    </div>
                                  );
                                })() : singleItem ? (
                                  <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs">
                                    {singleItem.nama}
                                  </div>
                                ) : (
                                  <div className="font-medium text-zinc-900 dark:text-slate-100 text-xs">
                                    {row.keterangan || '-'}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* QTY */}
                            <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-zinc-800 dark:text-slate-100 whitespace-nowrap text-[11px]">
                              {isMultiItem ? (
                                row.isRekapKasbonBulanan ? (
                                  `${items.length} Trx`
                                ) : row.qtyDisplay && row.qtyDisplay.includes('Kg') ? (
                                  <div>
                                    <div>{row.qtyDisplay.split('(')[0].trim()}</div>
                                    <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                      {items.length} Komoditas
                                    </div>
                                  </div>
                                ) : (
                                  `${items.length} Brg`
                                )
                              ) : singleItem ? (
                                `${singleItem.qty} ${singleItem.satuan}`
                              ) : (
                                row.qtyDisplay || '-'
                              )}
                            </td>

                            {/* HARGA */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-slate-200 whitespace-nowrap text-[11px]">
                              {isBelumPutusRow && !isMultiItem ? (
                                <span className="font-bold text-amber-800 dark:text-amber-300">Belum Putus</span>
                              ) : isMultiItem ? (
                                row.hargaSatuanDisplay === 'Belum Putus' ? (
                                  <span className="font-bold text-amber-800 dark:text-amber-300">Belum Putus</span>
                                ) : (
                                  'Terlampir'
                                )
                              ) : singleItem ? (
                                formatRupiah(singleItem.harga)
                              ) : (
                                row.hargaSatuanDisplay || '-'
                              )}
                            </td>

                            {/* PIUTANG / UANG KELUAR */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-rose-800 dark:text-rose-300 bg-rose-50/20 whitespace-nowrap text-xs">
                              {nominalPiutangCol > 0 ? (
                                <>
                                  <span className={row.isPencairanTitipSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN' ? 'text-sky-800 dark:text-sky-300' : ''}>
                                    {formatRupiah(nominalPiutangCol)}
                                  </span>
                                  {row.isPencairanTitipSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN' && (
                                    <div className="text-[9px] font-semibold text-sky-700 dark:text-sky-300">
                                      Uang Keluar (Cair Titip)
                                    </div>
                                  )}
                                  {row.isPencairanTitipSiklusBerjalan &&
                                    ledgerTab === 'SALDO_BERJALAN' &&
                                    (row.nominalMutasiHak || 0) > nominalPiutangCol && (
                                      <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                        Total cair: {formatRupiah(row.nominalMutasiHak || 0)}
                                      </div>
                                    )}
                                </>
                              ) : isJualHbBelumPutusRow ? (
                                <div>
                                  <span className="text-amber-800 dark:text-amber-300 font-bold text-[11px]">
                                    Belum Putus
                                  </span>
                                  {(row.dpTerkumpulHb || 0) > 0 && (
                                    <div className="text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                                      DP: {formatRupiah(row.dpTerkumpulHb || 0)}
                                    </div>
                                  )}
                                </div>
                              ) : row.isCatatPengambilanBahan ? (
                                <div>
                                  <span className="text-amber-700 dark:text-amber-300 font-bold text-[11px]">
                                    Catat {row.qtyDisplay || 'Kg'}
                                  </span>
                                  <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                    Rp 0 (Non-Kas)
                                  </div>
                                </div>
                              ) : (
                                '-'
                              )}
                              {ledgerTab === 'SALDO_BERJALAN' &&
                                row.debet > 0 &&
                                nominalPiutangCol > 0 &&
                                nominalPiutangCol < row.debet && (
                                  <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                    Awal: {formatRupiah(row.debet)}
                                  </div>
                                )}
                              {ledgerTab === 'SALDO_BERJALAN' &&
                                (statement.totalBayarBonSiklusBerjalan || 0) > 0 &&
                                row.debet > 0 &&
                                nominalPiutangCol === row.debet &&
                                (row.sisaPiutangNota ?? row.debet) < row.debet && (
                                  <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                    {(row.sisaPiutangNota ?? 0) > 0
                                      ? `Sisa nota: ${formatRupiah(row.sisaPiutangNota || 0)}`
                                      : 'Tertutup Bayar Bon'}
                                  </div>
                                )}
                              {ledgerTab === 'HISTORY_SELESAI' && row.debet > 0 && (
                                <div
                                  className={`text-[10px] font-semibold mt-0.5 ${
                                    sisaHutangNotaRow > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {sisaHutangNotaRow > 0
                                    ? sudahTerbayarNotaRow > 0
                                      ? `Cicil ${formatRupiah(sudahTerbayarNotaRow)} · Sisa ${formatRupiah(sisaHutangNotaRow)}`
                                      : `Sisa Hutang: ${formatRupiah(sisaHutangNotaRow)}`
                                    : 'Sudah Lunas'}
                                </div>
                              )}
                              {(() => {
                                const mk = markupByTxId.get(row.id);
                                if (!mk) return null;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setMarkupModalTarget({ row, existing: mk })}
                                    className="mt-1 inline-flex flex-col items-end text-[9px] leading-tight px-1.5 py-0.5 rounded bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-200 hover:bg-amber-200 cursor-pointer"
                                    title={`Nota proyek di-markup (klik untuk ubah / cetak nota buyer). Harga asli tetap masuk piutang.`}
                                  >
                                    <span className="font-bold">Markup: {formatRupiah(mk.nominalMarkup)}</span>
                                    <span className="text-[8.5px] text-emerald-800 dark:text-emerald-300 font-semibold">
                                      ({mk.selisihMarkup >= 0 ? '+' : ''}{formatRupiah(mk.selisihMarkup)})
                                    </span>
                                  </button>
                                );
                              })()}
                            </td>

                            {/* TITIP / HAK */}
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50/20 whitespace-nowrap text-xs">
                              {nominalTitipCol > 0 ? (
                                <>
                                  {formatRupiah(nominalTitipCol)}
                                  {isDpPenjualanHbRow && (
                                    <div className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                                      DP {row.noPenjualanHbTerkait || 'Hasil Bumi'}
                                    </div>
                                  )}
                                  {isBelumPutusRow && !isJualHbBelumPutusRow && (
                                    <div className="text-[9px] font-bold text-amber-800 dark:text-amber-300">
                                      + Belum Putus ({(row.beratTitipBelumPutusKg || 0).toLocaleString('id-ID')} Kg)
                                    </div>
                                  )}
                                </>
                              ) : isBelumPutusRow && !isJualHbBelumPutusRow ? (
                                <span className="text-amber-800 dark:text-amber-300 font-bold text-[11px]">Belum Putus</span>
                              ) : (
                                '-'
                              )}
                              {ledgerTab === 'SALDO_BERJALAN' &&
                                (row.nominalMutasiHak || 0) > 0 &&
                                nominalTitipCol > 0 &&
                                nominalTitipCol < (row.nominalMutasiHak || 0) && (
                                  <div className="text-[9px] font-normal text-zinc-500 dark:text-slate-400">
                                    Awal: {formatRupiah(row.nominalMutasiHak || 0)}
                                  </div>
                                )}
                              {ledgerTab === 'HISTORY_SELESAI' &&
                                row.kategoriMutasiHak === 'TITIP_MASUK' &&
                                (row.nominalMutasiHak || 0) > 0 && (() => {
                                  const sisaTitipRow = row.sisaTitipNota ?? row.titipBerjalan ?? 0;
                                  return (
                                    <div
                                      className={`text-[10px] font-semibold mt-0.5 ${
                                        sisaTitipRow > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      {sisaTitipRow > 0
                                        ? `Sisa Titip: ${formatRupiah(sisaTitipRow)}`
                                        : 'Sudah Cair / Kliring'}
                                    </div>
                                  );
                                })()}
                            </td>

                            {/* KETERANGAN TRANSAKSI (JELAS UNTUK MITRA) */}
                            <td className="py-3 px-3 text-[11px] text-zinc-800 dark:text-slate-100">
                              {ketUtama ? (
                                <div className="font-semibold text-zinc-900 dark:text-slate-100 leading-snug">
                                  {ketUtama}
                                </div>
                              ) : isBelumPutusRow ? (
                                <div className="text-amber-900 dark:text-amber-200 font-semibold leading-snug">
                                  {row.isTitipNonFisik
                                    ? `Titip lama (fisik tidak di gudang) · menunggu putus harga (${(row.beratTitipBelumPutusKg || singleItem?.qty || 0).toLocaleString('id-ID')} Kg)`
                                    : `Titip panen (fisik di gudang) · menunggu putus harga (${(row.beratTitipBelumPutusKg || singleItem?.qty || 0).toLocaleString('id-ID')} Kg)`}
                                </div>
                              ) : row.catatanNgunci ? (
                                <div className="text-rose-800 dark:text-rose-300 font-medium leading-snug">
                                  Kronologi: {row.catatanNgunci}
                                </div>
                              ) : (
                                <span className="text-zinc-400">-</span>
                              )}
                              {row.isNotaLalu && row.rincianNotaLalu && !ketUtama.toLowerCase().includes(row.rincianNotaLalu.toLowerCase()) && (
                                <div className="text-[10px] text-amber-900 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded px-1.5 py-0.5 mt-1">
                                  Detail Nota Lalu: {row.rincianNotaLalu}
                                </div>
                              )}
                            </td>

                            {/* AKSI */}
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 flex-wrap justify-center">
                                {row.canEditTonaseHarga && row.isPenjualanHb && (
                                  <button
                                    type="button"
                                    disabled={partnerActionBusy}
                                    onClick={() => openFinalisasiHbModal(row)}
                                    className={`inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                                      isJualHbBelumPutusRow
                                        ? 'text-white bg-sky-600 hover:bg-sky-700 border-sky-700 shadow-2xs'
                                        : 'text-sky-900 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-600 hover:text-white border-sky-300 dark:border-sky-700/80'
                                    }`}
                                    title="Input / edit Tonase Akhir & Harga Deal untuk menentukan total tagihan & sisa piutang setelah dikurangi DP"
                                  >
                                    <Scale className="w-3 h-3" />
                                    <span>
                                      {isJualHbBelumPutusRow
                                        ? 'Input Tonase Akhir & Harga'
                                        : 'Edit Tonase & Harga'}
                                    </span>
                                  </button>
                                )}
                                {row.isRekapKasbonBulanan ? (
                                  <div className="flex flex-col items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={partnerActionBusy}
                                      onClick={() =>
                                        openQuickPayModal({
                                          noNotaLabel: `Kasbon ${row.periodeBulanKasbon || row.tanggal}`,
                                          sisaNotaTarget: row.sisaPiutangNota || row.piutangBerjalan || row.debet,
                                        })
                                      }
                                      className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold rounded border text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-700 hover:text-white border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer"
                                      title={`Bayar gabungan kasbon bulan ${row.periodeBulanKasbon || ''} (atau klik ikon aksi pada masing-masing transaksi di dalam rincian)`}
                                    >
                                      <HandCoins className="w-3 h-3" />
                                      <span>Bayar</span>
                                    </button>
                                    <span className="text-[9px] text-zinc-400 leading-tight">
                                      Edit/Hapus per baris di rincian
                                    </span>
                                  </div>
                                ) : (
                                  <>
                                    {row.debet > 0 && (row.sisaPiutangNota ?? 0) > 0 && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={partnerActionBusy}
                                          onClick={() =>
                                            openQuickPayModal({
                                              idNotaTarget: parentTxId,
                                              noNotaLabel: row.noNotaLalu || parentTxId,
                                              sisaNotaTarget: sisaNotaIndukVal || row.debet,
                                              isTargetNgunci: Boolean(row.isNotaNgunci),
                                            })
                                          }
                                          className="inline-flex items-center space-x-1 px-2 py-1 text-[10px] font-bold rounded border text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-700 hover:text-white border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer"
                                          title="Terima pembayaran piutang nota ini"
                                        >
                                          <HandCoins className="w-3 h-3" />
                                          <span>Bayar</span>
                                        </button>

                                        <button
                                          type="button"
                                          disabled={partnerActionBusy}
                                          onClick={() =>
                                            openModalUbahStatusNota({
                                              idNota: parentTxId,
                                              noNota: row.noNotaLalu || parentTxId,
                                              nominal: sisaNotaIndukVal || row.debet,
                                              targetNgunci: !row.isNotaNgunci,
                                              currentCatatan: row.catatanNgunci,
                                            })
                                          }
                                          className={`inline-flex items-center space-x-1 px-2 py-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                                            row.isNotaNgunci
                                              ? 'text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700/80'
                                              : 'text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border-rose-200 dark:border-rose-800/70'
                                          }`}
                                        >
                                          {row.isNotaNgunci ? (
                                            <>
                                              <Unlock className="w-3 h-3" />
                                              <span>Aktifkan</span>
                                            </>
                                          ) : (
                                            <>
                                              <Lock className="w-3 h-3" />
                                              <span>Kunci</span>
                                            </>
                                          )}
                                        </button>
                                      </>
                                    )}
                                    {row.kategoriMutasiHak === 'TITIP_MASUK' &&
                                      !isBelumPutusRow &&
                                      (row.sisaTitipNota ?? row.titipBerjalan ?? 0) > 0 &&
                                      (statement.totalTitipPanenMurni ?? statement.totalTitip ?? 0) > 0 && (
                                        <button
                                          type="button"
                                          disabled={partnerActionBusy}
                                          onClick={() => setTitipPayRow(row)}
                                          className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold rounded border text-purple-900 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-800 hover:text-white border-purple-300 dark:border-purple-700/80 transition-colors cursor-pointer"
                                          title={`Bayar / cairkan sebagian atau penuh titipan hasil bumi ini (Sisa: ${formatRupiah(row.sisaTitipNota ?? row.titipBerjalan ?? 0)})`}
                                        >
                                          <Wallet className="w-3 h-3" />
                                          <span>Bayar</span>
                                        </button>
                                      )}
                                    {row.kategoriMutasiHak === 'UPAH_TERCATAT' ||
                                    row.kategoriMutasiHak === 'UPAH_SUDAH_CAIR' ? (
                                      row.isGajiTambang ? (
                                        row.refGajiTambangIds && row.refGajiTambangIds.length > 0 ? (
                                          <div className="inline-flex items-center gap-1">
                                            {row.kategoriMutasiHak === 'UPAH_TERCATAT' && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setBayarGajiTambangModal({
                                                    workerId: statement?.idKaryawanTambangTerkait,
                                                    wageIds: row.refGajiTambangIds,
                                                  })
                                                }
                                                className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-700 hover:text-white rounded border border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer"
                                                title="Bayar catatan gaji tambang ini"
                                              >
                                                <Wallet className="w-3 h-3" />
                                                <span>Bayar</span>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              disabled={deletingGajiTambang}
                                              onClick={() =>
                                                setEditGajiTambangIds(row.refGajiTambangIds || [])
                                              }
                                              className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-700 hover:text-white rounded border border-sky-300 dark:border-sky-700/80 transition-colors cursor-pointer disabled:opacity-50"
                                              title="Edit catatan gaji tambang ini"
                                            >
                                              <Pencil className="w-3 h-3" />
                                              <span>Edit</span>
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingGajiTambang}
                                              onClick={() => {
                                                setDeleteGajiTambangError('');
                                                setDeleteGajiTambangTarget(row);
                                              }}
                                              className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 hover:text-white rounded border border-rose-300 dark:border-rose-700/80 transition-colors cursor-pointer disabled:opacity-50"
                                              title="Hapus catatan gaji harian tambang ini"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                              <span>Hapus</span>
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-medium">
                                            Via Proyek Tambang
                                          </span>
                                        )
                                      ) : onNavigateToBayarGaji ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onNavigateToBayarGaji(statement?.idKaryawanTerkait)
                                          }
                                          className="inline-flex items-center space-x-1 px-2.5 py-1 text-[10px] font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-700 hover:text-white rounded border border-emerald-300 dark:border-emerald-700/80 transition-colors cursor-pointer"
                                          title="Lihat rincian upah per hari & pencairan di menu Gaji & Upah"
                                        >
                                          <FileText className="w-3 h-3" />
                                          <span>Rincian Gaji</span>
                                        </button>
                                      ) : (
                                        <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-medium">
                                          Via Gaji &amp; Upah
                                        </span>
                                      )
                                    ) : (
                                      <>
                                        {((Number(row.debet) || 0) > 0 || (Number(row.nominalTransaksi) || 0) > 0) &&
                                          !row.isRekapKasbonBulanan && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setMarkupModalTarget({
                                                  row,
                                                  existing: markupByTxId.get(row.id) || null,
                                                })
                                              }
                                              className={`inline-flex items-center space-x-1 px-2 py-1 text-[10px] font-bold rounded border transition-colors cursor-pointer ${
                                                markupByTxId.has(row.id)
                                                  ? 'text-slate-950 bg-amber-400 hover:bg-amber-500 border-amber-500'
                                                  : 'text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-400 hover:text-slate-950 border-amber-300 dark:border-amber-700/80'
                                              }`}
                                              title="Tandai nota proyek & catat harga markup terpisah untuk buyer (piutang asli tidak berubah)"
                                            >
                                              <Tag className="w-3 h-3" />
                                              <span>{markupByTxId.has(row.id) ? 'Edit Markup' : 'Markup'}</span>
                                            </button>
                                          )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setUniversalEditId(
                                              row.batchItemIds && row.batchItemIds.length > 0
                                                ? row.batchItemIds[0]
                                                : parentTxId
                                            )
                                          }
                                          className="inline-flex items-center space-x-1 px-2 py-1 text-[10px] font-bold text-zinc-800 dark:text-slate-100 hover:text-white bg-zinc-100 dark:bg-slate-800 hover:bg-zinc-900 rounded border border-zinc-300 dark:border-slate-700 hover:border-zinc-900 transition-colors cursor-pointer"
                                          title={
                                            row.batchItemIds && row.batchItemIds.length > 1
                                              ? 'Edit item pertama (atau klik ikon pensil per komoditas di dalam kotak)'
                                              : 'Edit detail nominal, qty, harga, keterangan, atau tanggal'
                                          }
                                        >
                                          <Pencil className="w-3 h-3" />
                                          <span>Edit</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={partnerActionBusy || deletingTx}
                                          onClick={() => {
                                            setDeleteTxError('');
                                            setDeleteTxTarget({
                                              idTransaksi: parentTxId,
                                              batchItemIds:
                                                row.batchItemIds && row.batchItemIds.length > 1
                                                  ? row.batchItemIds
                                                  : undefined,
                                              tanggal: row.tanggal,
                                              uraian:
                                                singleItem?.nama ||
                                                (isMultiItem
                                                  ? `${items.length} ${row.jenis.includes('HASIL BUMI') ? 'Komoditas' : 'Barang'} (${items.map((x) => x.nama).join(', ')})`
                                                  : '') ||
                                                row.keterangan ||
                                                row.jenis.replace(/_/g, ' '),
                                              nominal:
                                                nominalPiutangCol ||
                                                nominalTitipCol ||
                                                row.debet ||
                                                row.kredit ||
                                                row.nominalMutasiHak ||
                                                0,
                                              keterangan: ketUtama || undefined,
                                            });
                                          }}
                                          className="inline-flex items-center space-x-1 px-2 py-1 text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:text-white bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-700 rounded border border-rose-200 dark:border-rose-800/70 hover:border-rose-700 transition-colors cursor-pointer"
                                          title={
                                            row.batchItemIds && row.batchItemIds.length > 1
                                              ? `Hapus seluruh ${row.batchItemIds.length} komoditas dalam transaksi ini`
                                              : 'Hapus transaksi ini (misal salah input / double input)'
                                          }
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          <span>Hapus</span>
                                        </button>
                                      </>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {ledgerTab === 'SALDO_BERJALAN' ? (
                    <tfoot className="bg-zinc-100 dark:bg-slate-800 font-bold border-t-2 border-zinc-300 dark:border-slate-700 text-xs">
                      <tr>
                        <td colSpan={5} className="py-3 px-4 text-right uppercase text-[11px] text-zinc-700 dark:text-slate-200">
                          {(statement.totalPencairanTitipSiklusBerjalan || 0) > 0
                            ? 'Total Saldo Berjalan (Piutang/Keluar − Titip/Hak):'
                            : 'Total Saldo Berjalan (Piutang − Titip/Bayar Bon):'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-950/40">
                          {formatRupiah(statement.totalPiutangBerjalanTampil ?? statement.totalBonKeseluruhan)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/40">
                          {formatRupiah(statement.totalTitipBerjalanTampil ?? statement.totalTitip)}
                        </td>
                        <td colSpan={2} className="py-3 px-4 text-left font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          <div>
                            {(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip)) > 0
                              ? `Sisa Piutang Berjalan: ${formatRupiah(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip))}`
                              : (statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan)) > 0
                              ? `Yang Harus Dibayar: Hutang ${formatRupiah(statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan))}`
                              : 'IMPAS (Rp 0)'}
                          </div>
                          {(statement.totalTitipBelumPutusKg || 0) > 0 && (
                            <div className="text-[10px] text-amber-800 dark:text-amber-300 font-bold mt-0.5">
                              + Titip Panen Belum Putus: {(statement.totalTitipBelumPutusKg || 0).toLocaleString('id-ID')} Kg
                            </div>
                          )}
                          {(statement.totalJualBelumPutusKg || 0) > 0 && (
                            <div className="text-[10px] text-sky-900 dark:text-sky-200 font-bold mt-0.5">
                              + Kirim Hasil Bumi Belum Putus Harga:{' '}
                              {(statement.totalJualBelumPutusKg || 0).toLocaleString('id-ID')} Kg (Tonase Awal)
                              {(statement.totalDpJualBelumPutus || 0) > 0
                                ? ` · Sudah DP Masuk: ${formatRupiah(statement.totalDpJualBelumPutus || 0)}`
                                : ''}
                            </div>
                          )}
                          {(statement.rekapPengambilanBahan?.length || 0) > 0 && (
                            <div className="text-[10px] text-amber-800 dark:text-amber-300 font-bold mt-0.5">
                              + Ambil Bahan Gudang:{' '}
                              {(statement.rekapPengambilanBahan || [])
                                .map((b) => `${b.namaProduk} ${b.totalQty.toLocaleString('id-ID')} ${b.satuan}`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  ) : (
                    <tfoot className="bg-zinc-100 dark:bg-slate-800 font-bold border-t-2 border-zinc-300 dark:border-slate-700 text-xs">
                      <tr>
                        <td colSpan={5} className="py-3 px-4 text-right uppercase text-[11px] text-zinc-700 dark:text-slate-200">
                          Rekap History Ditampilkan ({displayedRows.length} Transaksi) · Saldo Aktif:
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-950/40">
                          {formatRupiah(statement.totalBonKeseluruhan)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/40">
                          {formatRupiah(statement.totalTitip)}
                        </td>
                        <td colSpan={2} className="py-3 px-4 text-left font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip)) > 0
                            ? `Sisa Piutang Berjalan: ${formatRupiah(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip))}`
                            : (statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan)) > 0
                            ? `Sisa Hutang PT Berjalan: ${formatRupiah(statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan))}`
                            : 'SALDO AKTIF IMPAS (Rp 0)'}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Footer Rekening Bank Perusahaan Khas Nota Lama */}
              <div className="p-4 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                    TF REKENING RESMI PERUSAHAAN VIA:
                  </div>
                  <div className="font-mono font-bold text-zinc-800 dark:text-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                    <span>BNI : 035 285 1268</span>
                    <span>BRI : 8052 0103 2353 539</span>
                    <span>MANDIRI : 112000 1596 3635</span>
                  </div>
                  <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    A/N : FAHLEVI MARTA WIJAYA
                  </div>
                </div>
                <div className="sm:text-right text-[11px] text-zinc-600 dark:text-slate-300">
                  <div className="font-black text-zinc-900 dark:text-slate-100 uppercase">TERIMA KASIH</div>
                  <div>{activeProfil.namaPerusahaan} — KASIR / ADM</div>
                </div>
              </div>
            </div>
          )}

          {/* VIEW MODE 2: MODERN CORPORATE INVOICE A4 PRINT SHEET (MIRIP NOTA PERUSAHAAN) */}
          {ledgerTab !== 'NOTA_PROYEK' && viewMode === 'LEMBAR_CETAK' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-900 text-white rounded-xl px-4 py-3 text-xs gap-3">
                <div className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>Mode Nota / Rekening Koran Resmi Perusahaan:</strong> Menampilkan tata letak khas nota PT Wijaya Agro Perkasa (Kolom ITEM, QTY, HARGA, PIUTANG, TITIP, KETERANGAN).
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={downloadingHistoryFormat !== null}
                    onClick={() => handleDownloadHistoryTransaksi('jpg', 'CURRENT_VIEW')}
                    className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-3 py-1.5 rounded-lg flex items-center space-x-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                    title="Download lembar ini dalam format gambar JPG (.jpg)"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{downloadingHistoryFormat === 'jpg' ? 'Membuat JPG...' : 'JPG'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingHistoryFormat !== null}
                    onClick={() => handleDownloadHistoryTransaksi('png', 'CURRENT_VIEW')}
                    className="bg-cyan-700 hover:bg-cyan-600 text-white font-bold px-3 py-1.5 rounded-lg flex items-center space-x-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                    title="Download lembar ini dalam format gambar PNG (.png)"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{downloadingHistoryFormat === 'png' ? 'Membuat PNG...' : 'PNG'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintClick}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 shadow-2xs shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak / Download PDF</span>
                  </button>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-md border-2 border-zinc-800 p-6 sm:p-8 space-y-5 max-w-5xl mx-auto text-zinc-900 dark:text-slate-100 print:shadow-none print:border-none print:p-0">
                {/* 1. KOP NOTA MODERN KHAS PT WIJAYA AGRO PERKASA */}
                <div className="border-b-2 border-zinc-900 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <img
                      src={DEFAULT_PT_LOGO_URL}
                      alt="Logo PT Wijaya Agro Perkasa"
                      className="w-16 h-16 rounded-lg object-cover border border-zinc-300 dark:border-slate-700 shrink-0"
                    />
                    <div className="space-y-0.5">
                      <h3 className="text-xl font-black text-zinc-900 dark:text-slate-100 tracking-tight uppercase">
                        {activeProfil.namaPerusahaan}
                      </h3>
                      <p className="text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
                        {activeProfil.alamat}
                      </p>
                      <p className="text-[10px] font-mono font-bold text-zinc-700 dark:text-slate-200">
                        TELPON KASIR 0821 44 999 305 · TELPON ADM 0812 2000 3305
                      </p>
                      <p className="text-[10px] text-zinc-600 dark:text-slate-300">
                        EMAIL : {activeProfil.email}
                      </p>
                    </div>
                  </div>

                  <div className="sm:text-right border border-zinc-800 rounded-lg p-2.5 bg-zinc-50 dark:bg-slate-800/60 min-w-[230px]">
                    <div className="text-xs font-black uppercase tracking-wider text-zinc-900 dark:text-slate-100 border-b border-zinc-300 dark:border-slate-700 pb-1 mb-1">
                      INVOICE / REKENING KORAN
                    </div>
                    <div className="text-[10px] space-y-0.5 font-mono">
                      <div className="flex justify-between gap-3">
                        <span className="text-zinc-500 dark:text-slate-400 font-sans">Tanggal:</span>
                        <strong className="text-zinc-900 dark:text-slate-100">{tglCetak}</strong>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-zinc-500 dark:text-slate-400 font-sans">Kategori:</span>
                        <strong className="text-zinc-900 dark:text-slate-100">
                          {getRoleMitraLabel(statement.role, {
                            isAnakPerusahaan: statement.isAnakPerusahaan,
                            isKaryawan: statement.isKaryawan,
                          })}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-zinc-500 dark:text-slate-400 font-sans">Jenis Buku:</span>
                        <strong className="text-amber-900 dark:text-amber-200">
                          {ledgerTab === 'SALDO_BERJALAN' ? 'SALDO BERJALAN' : 'HISTORY TRANSAKSI (SEMUA)'}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-zinc-500 dark:text-slate-400 font-sans">Periode Bulan:</span>
                        <strong className="text-indigo-900 dark:text-indigo-200 text-right">
                          {viewPeriodeInfo.label}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. SUB-HEADER KEPADA YTH & KOTAK JUMLAH YANG HARUS DIBAYAR */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
                  <div className="sm:col-span-7 border border-zinc-400 rounded-lg p-3.5 text-xs space-y-1 bg-white dark:bg-slate-900">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
                      KEPADA YTH :
                    </div>
                    <div className="grid grid-cols-[75px_1fr] gap-y-0.5 text-[11px]">
                      <span className="font-semibold text-zinc-600 dark:text-slate-300">NAMA</span>
                      <span className="font-black text-zinc-900 dark:text-slate-100 uppercase">
                        : {statement.namaMitra} ({statement.kodeMitra})
                      </span>
                      <span className="font-semibold text-zinc-600 dark:text-slate-300">ALAMAT</span>
                      <span className="font-medium text-zinc-800 dark:text-slate-100">: {statement.alamat || '-'}</span>
                      <span className="font-semibold text-zinc-600 dark:text-slate-300">PHONE</span>
                      <span className="font-mono font-semibold text-zinc-800 dark:text-slate-100">: {statement.telepon || '-'}</span>
                      <span className="font-semibold text-zinc-600 dark:text-slate-300">STATUS</span>
                      <span className="font-bold text-amber-900 dark:text-amber-200">
                        : {statement.totalBonKeseluruhan > statement.totalTitip
                          ? 'PIUTANG MITRA BERJALAN'
                          : statement.totalTitip > statement.totalBonKeseluruhan
                          ? 'HUTANG PT KE MITRA (TITIPAN)'
                          : 'SALDO IMPAS / LUNAS'}
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-5 border-2 border-zinc-900 rounded-lg p-3.5 bg-amber-50/70 dark:bg-amber-950/40 flex flex-col justify-between">
                    {(() => {
                      const sisaBayar = statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip);
                      const sisaTitip = statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan);
                      const displayPiutangTotal =
                        ledgerTab === 'SALDO_BERJALAN'
                          ? (statement.totalPiutangBerjalanTampil ?? statement.totalBonKeseluruhan)
                          : statement.totalBonKeseluruhan;
                      const displayTitipTotal =
                        ledgerTab === 'SALDO_BERJALAN'
                          ? (statement.totalTitipBerjalanTampil ?? statement.totalTitip)
                          : statement.totalTitip;
                      if (sisaBayar > 0) {
                        return (
                          <>
                            <div className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-slate-100">
                              YANG HARUS DI BAYAR (PIUTANG) :
                            </div>
                            <div className="text-xl font-black font-mono tabular-nums text-rose-900 dark:text-rose-200 my-1">
                              PIUTANG {formatRupiah(sisaBayar)}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-600 dark:text-slate-300 border-t border-amber-300 dark:border-amber-700/80 pt-1 flex justify-between">
                              <span>Piutang: {formatRupiah(displayPiutangTotal)}</span>
                              <span>Titip: {formatRupiah(displayTitipTotal)}</span>
                            </div>
                          </>
                        );
                      }
                      if (sisaTitip > 0) {
                        return (
                          <>
                            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-emerald-200">
                              YANG HARUS DI BAYAR (HUTANG PT) :
                            </div>
                            <div className="text-xl font-black font-mono tabular-nums text-emerald-900 dark:text-emerald-200 my-1">
                              HUTANG {formatRupiah(sisaTitip)}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-600 dark:text-slate-300 border-t border-amber-300 dark:border-amber-700/80 pt-1 flex justify-between">
                              <span>Titip: {formatRupiah(displayTitipTotal)}</span>
                              <span>Piutang: {formatRupiah(displayPiutangTotal)}</span>
                            </div>
                          </>
                        );
                      }
                      return (
                        <>
                          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-slate-100">
                            JUMLAH YANG HARUS DI BAYAR :
                          </div>
                          <div className="text-xl font-black font-mono tabular-nums text-emerald-800 dark:text-emerald-300 my-1">
                            Rp 0 (IMPAS)
                          </div>
                          <div className="text-[10px] text-zinc-600 dark:text-slate-300">Tidak ada selisih berjalan</div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                {/* 3. TABEL REKENING KORAN (NO | TANGGAL | ITEM | QTY | HARGA | PIUTANG | TITIP | KETERANGAN) */}
                <div className="border-2 border-zinc-900 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-zinc-900 text-white font-bold uppercase text-[9px]">
                      <tr>
                        <th className="py-2 px-2 w-8 text-center">NO.</th>
                        <th className="py-2 px-2 w-20">TANGGAL</th>
                        <th className="py-2 px-2.5">ITEM</th>
                        <th className="py-2 px-2 text-center w-16">QTY</th>
                        <th className="py-2 px-2 text-right w-24">HARGA</th>
                        <th className="py-2 px-2 text-right w-26">
                          {ledgerTab === 'SALDO_BERJALAN' && (statement.totalPencairanTitipSiklusBerjalan || 0) > 0
                            ? 'PIUTANG / KELUAR'
                            : 'PIUTANG'}
                        </th>
                        <th className="py-2 px-2 text-right w-26">TITIP</th>
                        <th className="py-2 px-2.5 w-44">KETERANGAN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-300 text-zinc-900 dark:text-slate-100 text-[10px]">
                      {groupedDisplayedEntries.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-zinc-400">
                            {viewPeriodeInfo.isPartial
                              ? 'Tidak ada transaksi pada bulan yang diceklis'
                              : ledgerTab === 'SALDO_BERJALAN'
                              ? 'Tidak ada transaksi saldo berjalan pada rekening koran ini'
                              : 'Tidak ada riwayat transaksi yang cocok dengan filter'}
                          </td>
                        </tr>
                      ) : (
                        groupedDisplayedEntries.map((entry) => {
                          if (entry.kind === 'MONTH_DIVIDER') {
                            return (
                              <tr
                                key={`nota-divider-${entry.monthKey}-${entry.segmentIndex}`}
                                className="bg-slate-200/90 dark:bg-slate-800 border-y-2 border-slate-500 dark:border-slate-600 font-bold"
                              >
                                <td
                                  colSpan={5}
                                  className="py-2 px-2.5 text-slate-900 dark:text-slate-100 uppercase tracking-wide text-[10px]"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="inline-block w-1.5 h-3.5 rounded-xs bg-slate-900 dark:bg-amber-400 shrink-0" />
                                    <span>PERIODE BULAN: {entry.label}</span>
                                    <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                                      {entry.count} Transaksi
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-extrabold text-rose-900 dark:text-rose-300 whitespace-nowrap">
                                  {entry.totalPiutang > 0 ? formatRupiah(entry.totalPiutang) : '-'}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums font-extrabold text-emerald-900 dark:text-emerald-300 whitespace-nowrap">
                                  {entry.totalTitip > 0 ? formatRupiah(entry.totalTitip) : '-'}
                                </td>
                                <td className="py-2 px-2.5 text-[9px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                                  Pembatas {entry.shortLabel}
                                </td>
                              </tr>
                            );
                          }

                          const row = entry.row;
                          const rIdx = entry.rowNumber - 1;
                          const items = row.itemsDetail || [];
                          const isMulti = items.length > 1;
                          const single = items.length === 1 ? items[0] : null;
                          const piutangVal =
                            ledgerTab === 'SALDO_BERJALAN'
                              ? row.piutangBerjalan ?? row.sisaPiutangNota ?? row.debet
                              : row.debet;
                          const titipVal =
                            row.kredit > 0
                              ? row.kredit
                              : ledgerTab === 'SALDO_BERJALAN'
                              ? row.titipBerjalan ?? row.nominalMutasiHak ?? 0
                              : row.nominalMutasiHak || (row.debet === 0 ? row.nominalTransaksi || 0 : 0);
                          const ketNote = (row.catatanTransaksi || row.catatanNgunci || '').trim();
                          const hideItemCicilanNote =
                            ledgerTab === 'SALDO_BERJALAN' &&
                            (statement.totalBayarBonSiklusBerjalan || 0) > 0;
                          const sudahDibayarNota =
                            !hideItemCicilanNote &&
                            row.debet > 0 &&
                            row.sisaPiutangNota !== undefined &&
                            row.sisaPiutangNota < row.debet
                              ? row.debet - row.sisaPiutangNota
                              : 0;

                          const isBelumPutusPrintRow = Boolean(
                            row.isBelumPutusHarga || row.statusTransaksi === 'BELUM_PUTUS_HARGA'
                          );
                          return (
                            <tr
                              key={row.id}
                              className={
                                isBelumPutusPrintRow
                                  ? 'align-top bg-amber-50/50 dark:bg-amber-950/40'
                                  : row.isBayarBonSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN'
                                  ? 'align-top bg-emerald-50/50 dark:bg-emerald-950/40'
                                  : row.isPencairanTitipSiklusBerjalan && ledgerTab === 'SALDO_BERJALAN'
                                  ? 'align-top bg-sky-50/40 dark:bg-sky-950/30'
                                  : 'align-top'
                              }
                            >
                              <td className="py-2 px-2 text-center font-mono tabular-nums font-bold">{rIdx + 1}</td>
                              <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">{row.tanggal}</td>
                              <td className="py-2 px-2.5">
                                {isMulti ? (
                                  <div className="space-y-0.5">
                                    <div className="font-bold text-[9px] uppercase text-indigo-950 dark:text-indigo-200">
                                      {row.jenis.replace(/_/g, ' ')}
                                    </div>
                                    {items.map((it, idx) => (
                                      <div key={idx} className="flex justify-between gap-2 text-[10px] border-b border-dotted border-zinc-200 dark:border-slate-700/80 last:border-none py-0.5">
                                        <span className="font-semibold">
                                          {idx + 1}. {it.nama}
                                        </span>
                                        <span className="font-mono tabular-nums text-zinc-700 dark:text-slate-200 whitespace-nowrap">
                                          {it.isBelumPutusHarga ? (
                                            `${it.qty} ${it.satuan} · Belum Putus`
                                          ) : (
                                            <>
                                              {it.qty} {it.satuan} × {formatRupiah(it.harga)} = <strong>{formatRupiah(it.subtotal)}</strong>
                                            </>
                                          )}
                                        </span>
                                      </div>
                                    ))}
                                    {sudahDibayarNota > 0 && (
                                      <div className="text-[9px] text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 mt-1">
                                        Sudah Dicicil/Dibayar: {formatRupiah(sudahDibayarNota)} · Sisa Piutang: {formatRupiah(row.sisaPiutangNota || 0)}
                                      </div>
                                    )}
                                  </div>
                                ) : single ? (
                                  <div>
                                    <div className="font-bold text-zinc-900 dark:text-slate-100">
                                      {single.nama}
                                      {isBelumPutusPrintRow && (
                                        <span className="ml-1.5 text-[9px] font-bold text-amber-800 dark:text-amber-300 uppercase">
                                          [Belum Putus Harga]
                                        </span>
                                      )}
                                    </div>
                                    {sudahDibayarNota > 0 && (
                                      <div className="text-[9px] text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 mt-0.5 inline-block">
                                        Sudah Dicicil/Dibayar: {formatRupiah(sudahDibayarNota)} · Sisa Piutang: {formatRupiah(row.sisaPiutangNota || 0)}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div>
                                    <div className="font-semibold">{row.keterangan || row.jenis.replace(/_/g, ' ')}</div>
                                    {sudahDibayarNota > 0 && (
                                      <div className="text-[9px] text-emerald-800 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 mt-0.5 inline-block">
                                        Sudah Dicicil/Dibayar: {formatRupiah(sudahDibayarNota)} · Sisa Piutang: {formatRupiah(row.sisaPiutangNota || 0)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums font-bold whitespace-nowrap">
                                {isMulti ? `${items.length} Item` : single ? `${single.qty} ${single.satuan}` : row.qtyDisplay || '-'}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {isBelumPutusPrintRow && !isMulti
                                  ? 'Belum Putus'
                                  : isMulti
                                  ? row.hargaSatuanDisplay === 'Belum Putus'
                                    ? 'Belum Putus'
                                    : 'Rincian'
                                  : single
                                  ? formatRupiah(single.harga)
                                  : row.hargaSatuanDisplay || '-'}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-rose-800 dark:text-rose-300 whitespace-nowrap">
                                {piutangVal > 0
                                  ? formatRupiah(piutangVal)
                                  : isBelumPutusPrintRow && row.isPenjualanHb
                                  ? 'Belum Putus'
                                  : '-'}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                {titipVal > 0
                                  ? formatRupiah(titipVal)
                                  : isBelumPutusPrintRow && !row.isPenjualanHb
                                  ? 'Belum Putus'
                                  : '-'}
                              </td>
                              <td className="py-2 px-2.5 text-zinc-900 dark:text-slate-100 font-semibold">
                                {ketNote ||
                                  (isBelumPutusPrintRow
                                    ? row.isPenjualanHb
                                      ? 'Pengiriman tonase awal — menunggu tonase akhir & harga deal'
                                      : 'Titip panen belum putus harga'
                                    : '-')}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="bg-zinc-100 dark:bg-slate-800 font-bold border-t-2 border-zinc-900 text-[10px]">
                      <tr>
                        <td colSpan={5} className="py-2.5 px-3 text-right uppercase">
                          TOTAL SALDO BERJALAN :
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-900 dark:text-rose-200">
                          {formatRupiah(
                            ledgerTab === 'SALDO_BERJALAN'
                              ? (statement.totalPiutangBerjalanTampil ?? statement.totalBonKeseluruhan)
                              : statement.totalBonKeseluruhan
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-900 dark:text-emerald-200">
                          {formatRupiah(
                            ledgerTab === 'SALDO_BERJALAN'
                              ? (statement.totalTitipBerjalanTampil ?? statement.totalTitip)
                              : statement.totalTitip
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-zinc-900 dark:text-slate-100">
                          {(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip)) > 0
                            ? `Piutang: ${formatRupiah(statement.sisaBonBersih ?? Math.max(0, statement.totalBonKeseluruhan - statement.totalTitip))}`
                            : (statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan)) > 0
                            ? `Hutang: ${formatRupiah(statement.sisaTitipanBersih ?? Math.max(0, statement.totalTitip - statement.totalBonKeseluruhan))}`
                            : 'IMPAS (Rp 0)'}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* 4. FOOTER KHAS NOTA LAMA: TF REKENING VIA, STEMPEL PT, & TANDA TANGAN */}
                <div className="pt-3 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center text-xs">
                  <div className="sm:col-span-5 border border-zinc-400 rounded-lg p-3 bg-zinc-50 dark:bg-slate-800/60 space-y-0.5">
                    <div className="text-[10px] font-black uppercase text-zinc-800 dark:text-slate-100">
                      TF REKENING VIA :
                    </div>
                    <div className="font-mono font-bold text-[11px] text-zinc-900 dark:text-slate-100 space-y-0.5">
                      <div>BNI : 035 285 1268</div>
                      <div>BRI : 8052 0103 2353 539</div>
                      <div>MANDIRI : 112000 1596 3635</div>
                    </div>
                    <div className="text-[10px] font-extrabold text-zinc-800 dark:text-slate-100 pt-0.5">
                      AN FAHLEVI MARTA WIJAYA
                    </div>
                  </div>

                  <div className="sm:col-span-3 hidden sm:block" />

                  <div className="sm:col-span-4 text-center sm:text-right space-y-6">
                    <div>
                      <div className="text-xs font-black uppercase text-zinc-900 dark:text-slate-100">TERIMA KASIH</div>
                      <div className="text-[10px] font-bold text-zinc-600 dark:text-slate-300">{activeProfil.namaPerusahaan}</div>
                    </div>
                    <div className="pt-2">
                      <div className="w-40 border-b border-zinc-800 sm:ml-auto mx-auto" />
                      <div className="text-[10px] font-bold text-zinc-900 dark:text-slate-100 mt-1 uppercase">
                        ( KASIR / {activeProfil.penanggungJawab} )
                      </div>
                    </div>
                  </div>
                </div>

                {/* Lampiran Bukti Fisik Nota Lalu */}
                {displayedRows.some((h) => Boolean(h.isNotaLalu) && !!(h.attachment_url || h.fotoNota)) && (
                  <div className="pt-6 border-t-2 border-dashed border-zinc-300 dark:border-slate-700 space-y-4 print-page-break print:break-before-page">
                    <div className="flex items-center justify-between border-b border-zinc-200 dark:border-slate-700/80 pb-2">
                      <div className="flex items-center space-x-2">
                        <Camera className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <h4 className="text-xs font-bold text-zinc-900 dark:text-slate-100 uppercase">
                          Lampiran Fisik Bukti Nota Lalu
                        </h4>
                      </div>
                      <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-mono">
                        Dokumen Asli Tersimpan di Database
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {displayedRows
                        .filter((h) => Boolean(h.isNotaLalu) && !!(h.attachment_url || h.fotoNota))
                        .flatMap((h) => {
                          const rawAll = h.attachment_url || h.fotoNota || '';
                          const imgs = rawAll.split('|||').map((s) => s.trim()).filter(Boolean);
                          return imgs.map((img, idx) => ({
                            txId: h.id,
                            noNotaLalu: h.noNotaLalu,
                            tanggal: h.tanggal,
                            jenis: h.jenis,
                            keterangan: h.catatanTransaksi || h.keterangan,
                            nominal: h.piutangBerjalan || h.debet || h.titipBerjalan || h.nominalMutasiHak || 0,
                            img,
                            rawAll,
                            idx: idx + 1,
                            total: imgs.length,
                          }));
                        })
                        .map((att, i) => (
                          <div
                            key={i}
                            onClick={() =>
                              setPreviewPhoto({
                                imageUrl: att.img,
                                fullImageUrl: att.rawAll,
                                title: `Lampiran Fisik: ${att.noNotaLalu ? `Nota ${att.noNotaLalu}` : att.txId} · Lembar ${att.idx} dari ${att.total}`,
                                nomorBukti: att.noNotaLalu || att.txId,
                                noNota: att.noNotaLalu,
                                namaMitra: statement?.namaMitra,
                                tanggal: att.tanggal,
                                jenis: att.jenis,
                                nominalText: formatRupiah(att.nominal),
                                nominalValue: att.nominal,
                                keterangan: att.keterangan,
                                targetTxId: att.txId,
                              })
                            }
                            className="p-3 bg-zinc-50 dark:bg-slate-800/60 hover:bg-amber-50/50 dark:hover:bg-amber-950/60 rounded-xl border border-zinc-200 dark:border-slate-700/80 hover:border-amber-400 space-y-2 text-left transition-all cursor-pointer group shadow-2xs print-avoid-break print:break-inside-avoid print:bg-white print:border-zinc-300"
                            title="Klik untuk memperbesar lembar nota ini"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-mono font-black text-amber-950 dark:text-amber-200 bg-amber-100/80 dark:bg-amber-900/40 px-2 py-0.5 rounded border border-amber-300 dark:border-amber-700/80">
                                {att.noNotaLalu ? `No. Nota: ${att.noNotaLalu}` : att.txId}
                                {att.total > 1 ? ` (Hal ${att.idx}/${att.total})` : ''}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className="text-zinc-500 dark:text-slate-400 font-semibold">{att.tanggal}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openReplaceFotoModal({
                                      idTransaksi: att.txId,
                                      noNota: att.noNotaLalu,
                                      tanggal: att.tanggal,
                                      jenis: att.jenis,
                                      nominal: att.nominal,
                                      keterangan: att.keterangan,
                                      rawFotoUrl: att.rawAll,
                                    });
                                  }}
                                  className="px-2 py-0.5 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-600 text-sky-900 dark:text-sky-200 hover:text-white border border-sky-300 dark:border-sky-700/80 rounded font-bold inline-flex items-center gap-1 transition-colors cursor-pointer print:hidden"
                                  title="Ganti capture nota lalu ini"
                                >
                                  <UploadCloud className="w-3 h-3" />
                                  <span>Ganti Capture</span>
                                </button>
                              </div>
                            </div>
                            <div className="text-[10px] font-bold text-zinc-900 dark:text-slate-100 flex justify-between items-center">
                              <span className="truncate">{att.jenis.replace(/_/g, ' ')}</span>
                              <span className="text-amber-900 dark:text-amber-200 font-mono font-black shrink-0">{formatRupiah(att.nominal)}</span>
                            </div>
                            {att.keterangan && (
                              <div className="text-[9px] text-zinc-600 dark:text-slate-300 italic line-clamp-2">
                                {att.keterangan}
                              </div>
                            )}
                            <div className="relative rounded-lg border border-zinc-200 dark:border-slate-700/80 bg-zinc-950 overflow-hidden p-1 flex justify-center group-hover:border-amber-500 transition-colors">
                              <img
                                src={att.img}
                                alt={`Bukti Nota ${att.txId} Lembar ${att.idx}`}
                                className="max-h-52 w-auto object-contain rounded"
                              />
                              <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[11px] font-bold transition-opacity">
                                <span>🔍 Klik Perbesar (Hal {att.idx}/{att.total})</span>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Official Rekening Koran Print Modal */}
      {showPrintModal && (
        <CetakRekeningKoranModal
          statement={statement}
          profilPerusahaan={activeProfil}
          rekeningUtamaDetail={activeRekeningUtama}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* Modal Checklist Pilih Bulan Sebelum Download Rekening Koran */}
      {downloadModalConfig && statement && (() => {
        const isSaldoBerjalanModal =
          downloadModalConfig.source === 'SALDO_BERJALAN' ||
          (downloadModalConfig.source === 'CURRENT_VIEW' && ledgerTab === 'SALDO_BERJALAN');
        const modalSourceRows =
          downloadModalConfig.source === 'ALL_HISTORY'
            ? allMitraHistoryList
            : downloadModalConfig.source === 'SALDO_BERJALAN'
            ? historyBerjalanList
            : ledgerTab === 'HISTORY_SELESAI'
            ? historySelesaiList
            : historyBerjalanList;
        const modalScopeTitle =
          downloadModalConfig.source === 'ALL_HISTORY'
            ? 'Semua History Transaksi'
            : isSaldoBerjalanModal
            ? 'Rekening Koran Aktif (Saldo Berjalan)'
            : `History Transaksi (${getHistoryFilterLabel()})`;
        const preselectedMonths =
          downloadModalConfig.source === 'CURRENT_VIEW' ? effectiveViewSelectedMonths : undefined;

        return (
          <ModalPilihBulanDownloadRekeningKoran
            statement={statement}
            sourceRows={modalSourceRows}
            isSaldoBerjalanOnly={isSaldoBerjalanModal}
            scopeTitle={modalScopeTitle}
            initialFormat={downloadModalConfig.format}
            initialSelectedMonths={preselectedMonths}
            isDownloading={downloadingHistoryFormat !== null}
            onClose={() => setDownloadModalConfig(null)}
            onConfirmDownload={(params) =>
              void executeDownloadHistoryTransaksi({
                ...params,
                source: downloadModalConfig.source,
              })
            }
          />
        );
      })()}

      {/* Foto Nota Preview Modal */}
      {previewPhoto && (
        <FotoNotaPreviewModal
          isOpen={Boolean(previewPhoto)}
          onClose={() => setPreviewPhoto(null)}
          imageUrl={previewPhoto.imageUrl}
          title={previewPhoto.title}
          nomorBukti={previewPhoto.nomorBukti}
          namaMitra={previewPhoto.namaMitra}
          tanggal={previewPhoto.tanggal}
          nominalText={previewPhoto.nominalText}
          keterangan={previewPhoto.keterangan}
          gantiFotoLabel="Ganti Capture"
          onGantiFoto={
            previewPhoto.targetTxId
              ? () => {
                  const target = previewPhoto;
                  openReplaceFotoModal({
                    idTransaksi: target.targetTxId!,
                    noNota: target.noNota,
                    tanggal: target.tanggal || '-',
                    jenis: target.jenis || 'NOTA LALU',
                    nominal: target.nominalValue || 0,
                    keterangan: target.keterangan,
                    rawFotoUrl: target.fullImageUrl || target.imageUrl,
                  });
                }
              : undefined
          }
          onHapusFoto={
            previewPhoto.targetTxId
              ? async () => {
                  const res = await api.gantiFotoNotaTransaksi({
                    idTransaksi: previewPhoto.targetTxId!,
                    idMitra: statement?.idMitra || currentMitraId,
                    fotoNotaList: [],
                    fotoNota: '',
                    user: 'Kasir/Admin',
                  });
                  setEditSuccessMsg(res.message);
                  setTimeout(() => setEditSuccessMsg(''), 6000);
                  if (currentMitraId) await loadStatementData(currentMitraId, true);
                  window.dispatchEvent(new CustomEvent('erp:data-updated'));
                  onRefreshParent?.();
                }
              : undefined
          }
        />
      )}

      {/* Modal Edit / Nego Transaksi Rekening Koran */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-indigo-700 text-white font-bold text-sm flex justify-between items-center">
              <div className="flex items-center space-x-2">
                <Pencil className="w-4 h-4 text-indigo-200" />
                <span>Penyesuaian / Nego Transaksi</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="text-indigo-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 sm:p-6 space-y-4 text-xs">
              <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 rounded-lg space-y-1">
                <div className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200 flex justify-between">
                  <span>Nomor Bukti:</span>
                  <span className="font-mono font-bold">{editingEntry.id}</span>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-slate-300 flex justify-between">
                  <span>Jenis Transaksi:</span>
                  <span className="font-semibold text-zinc-800 dark:text-slate-100">{editingEntry.jenis.replace(/_/g, ' ')}</span>
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-slate-300 flex justify-between">
                  <span>Nilai Sebelumnya:</span>
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{formatRupiah(editingEntry.currentNominal)}</span>
                </div>
              </div>

              {editSuccessMsg && (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-emerald-800 dark:text-emerald-300 text-[11px] font-medium flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{editSuccessMsg}</span>
                </div>
              )}

              {editErrorMsg && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-rose-800 dark:text-rose-300 text-[11px] font-medium flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>{editErrorMsg}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Nominal Baru (Hasil Nego / Penyesuaian) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 font-bold text-zinc-400">Rp</span>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editNominalInput}
                    onChange={(e) => setEditNominalInput(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono font-bold text-sm text-zinc-900 dark:text-slate-100"
                  />
                </div>
                {Number(editNominalInput) > 0 && (
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-medium mt-1">
                    Terbilang: {formatRupiah(Number(editNominalInput))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Tanggal Transaksi</label>
                <input
                  type="text"
                  value={editTanggalInput}
                  onChange={(e) => setEditTanggalInput(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 text-zinc-800 dark:text-slate-100 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Keterangan / Alasan Nego</label>
                <input
                  type="text"
                  value={editKeteranganInput}
                  onChange={(e) => setEditKeteranganInput(e.target.value)}
                  placeholder="Cth: Kesepakatan harga nego panen atau diskon potongan"
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-2 focus:ring-indigo-500 text-zinc-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || Number(editNominalInput) <= 0}
                  className="px-5 py-2 bg-indigo-700 text-white font-semibold rounded-lg hover:bg-indigo-800 disabled:opacity-50 transition-colors shadow-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingEdit ? 'Menyimpan...' : 'Simpan Nego & Sinkronkan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pinjam Uang dari PT ke Mitra (Masuk Saldo Titip) */}
      <ModalPinjamUangMitra
        isOpen={modalPinjamUangOpen}
        onClose={() => setModalPinjamUangOpen(false)}
        mitraList={mitraList}
        preselectedMitraId={currentMitraId}
        onSuccess={(result) => {
          if (currentMitraId) loadStatementData(currentMitraId);
          onRefreshParent?.();
        }}
      />

      {/* Modal Bersihkan Bukti Nota Lalu (Hapus Berdasarkan Nama atau Waktu & Update Rekening Mitra) */}
      <ModalBersihkanNotaLalu
        isOpen={modalBersihkanNotaOpen}
        onClose={() => setModalBersihkanNotaOpen(false)}
        mitraList={mitraList}
        preselectedMitraId={currentMitraId}
        onSuccess={() => {
          if (currentMitraId) loadStatementData(currentMitraId);
          onRefreshParent?.();
        }}
      />

      {/* Modal Bagikan Link Rekening Koran Mitra */}
      {statement && (
        <ShareLinkModal
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          title={`Bagikan Rekening Koran ${statement.namaMitra}`}
          subtitle="Tautan publik resmi khusus penerima (Hanya Baca / Read-Only)"
          shareType="rekening-koran"
          targetId={statement.idMitra}
          targetName={statement.namaMitra}
          companyName={activeProfil.namaPerusahaan}
        />
      )}

      {/* Modal Transaksi Terpadu Anak Perusahaan & Mitra (Hanya bila benar-benar memiliki kodeRekeningTerkait) */}
      {Boolean(statement?.isAnakPerusahaan && statement?.kodeRekeningTerkait) && (
        <ModalTransaksiAnakPerusahaan
          isOpen={anakPerusahaanModalOpen}
          onClose={() => setAnakPerusahaanModalOpen(false)}
          rekeningList={rekeningList}
          targetRekeningKode={statement?.kodeRekeningTerkait}
          onSuccess={(receipt) => {
            if (currentMitraId) loadStatementData(currentMitraId);
            onRefreshParent?.();
            if (receipt && onSuccessReceipt) {
              onSuccessReceipt(receipt);
            }
          }}
        />
      )}

      {/* Modal Titip / Kembalikan Dana Rekening Titip Uang Karyawan */}
      <ModalTransaksiRekeningTitip
        isOpen={rekeningTitipModalOpen}
        onClose={() => setRekeningTitipModalOpen(false)}
        rekeningList={rekeningList}
        targetRekeningKode={
          selectedRekTitipKode || statement?.rekeningTitipList?.[0]?.kodeRekening
        }
        onSuccess={(receipt) => {
          if (currentMitraId) loadStatementData(currentMitraId);
          onRefreshParent?.();
          if (receipt && onSuccessReceipt) {
            onSuccessReceipt(receipt);
          }
        }}
      />

      {/* Modal Universal Edit Detail Setiap Transaksi Mitra */}
      <ModalEditTransaksiUniversal
        isOpen={Boolean(universalEditId)}
        transactionId={universalEditId}
        onClose={() => setUniversalEditId(null)}
        onSuccess={() => {
          if (currentMitraId) loadStatementData(currentMitraId);
          onRefreshParent?.();
        }}
      />

      {/* Modal Markup Nota Proyek (Dual Pencatatan: Harga Asli vs Harga Markup) */}
      {statement && (
        <ModalMarkupNotaProyek
          open={Boolean(markupModalTarget)}
          onClose={() => setMarkupModalTarget(null)}
          idMitra={statement.idMitra}
          namaMitra={statement.namaMitra}
          kodeMitra={statement.kodeMitra}
          profilPerusahaan={activeProfil}
          row={markupModalTarget?.row || null}
          existing={markupModalTarget?.existing || null}
          onSaved={(saved) => {
            setMarkupList((prev) => {
              const filtered = prev.filter((e) => e.idTransaksi !== saved.idTransaksi);
              return [saved, ...filtered];
            });
          }}
          onDeleted={(idTransaksi) => {
            setMarkupList((prev) => prev.filter((e) => e.idTransaksi !== idTransaksi));
          }}
        />
      )}

      {/* Modal Bayar / Cairkan Titipan Hasil Bumi Langsung dari Rekening Koran */}
      {statement && (
        <ModalBayarTitipanCepat
          open={Boolean(titipPayRow)}
          onClose={() => setTitipPayRow(null)}
          statement={statement}
          row={titipPayRow}
          rekeningList={rekeningList}
          onSuccess={(msg, receipt) => {
            setEditSuccessMsg(msg);
            setTimeout(() => setEditSuccessMsg(''), 7000);
            if (currentMitraId) void loadStatementData(currentMitraId, true);
            onRefreshParent?.();
            if (receipt && onSuccessReceipt) {
              onSuccessReceipt(receipt);
            }
          }}
        />
      )}

      {/* Modal Konfirmasi Kosongkan Saldo Mitra */}
      {confirmResetOpen && statement && (
        <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="p-4 bg-amber-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-4 h-4" />
                <span>Kosongkan Saldo {statement.namaMitra}</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                disabled={partnerActionBusy}
                className="text-amber-100 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <p className="leading-relaxed">
                Seluruh nominal bon barang, kasbon uang, piutang, dan titipan panen/dana milik{' '}
                <strong className="text-zinc-900 dark:text-slate-100">{statement.namaMitra}</strong> (
                <span className="font-mono">{statement.kodeMitra}</span>) akan dikosongkan ke{' '}
                <strong className="font-mono text-zinc-900 dark:text-slate-100">Rp 0</strong>. Data profil mitra tetap utuh.
              </p>
              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  disabled={partnerActionBusy}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleResetCurrentMitra}
                  disabled={partnerActionBusy}
                  className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {partnerActionBusy ? 'Memproses...' : 'Ya, Kosongkan ke Rp 0'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Mitra */}
      {confirmDeleteOpen && statement && (
        <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
            <div className="p-4 bg-rose-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Trash2 className="w-4 h-4" />
                <span>Hapus Mitra {statement.namaMitra}</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={partnerActionBusy}
                className="text-rose-100 hover:text-white cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs text-zinc-700 dark:text-slate-200">
              <p className="leading-relaxed">
                Yakin ingin menghapus mitra{' '}
                <strong className="text-zinc-900 dark:text-slate-100">{statement.namaMitra}</strong> (
                <span className="font-mono">{statement.kodeMitra}</span>) secara permanen dari sistem?
              </p>
              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  disabled={partnerActionBusy}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-medium cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleDeleteCurrentMitra}
                  disabled={partnerActionBusy}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {partnerActionBusy ? 'Menghapus...' : 'Hapus Mitra Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ubah Status Nota Piutang <-> Nota Kunci */}
      <ModalToggleNotaNgunci
        target={toggleNgunciTarget}
        submitting={partnerActionBusy}
        errorMsg={toggleNgunciError}
        onClose={() => setToggleNgunciTarget(null)}
        onConfirm={(catatan) => void handleConfirmToggleNotaNgunci(catatan)}
      />

      {/* Modal Terima Pembayaran Cepat Piutang / Nota Kunci di Rekening Mitra */}
      {quickPayModal?.open && statement && (() => {
        const bonKotor = statement.totalBonKeseluruhan || 0;
        const titipAktif = statement.totalTitipPanenMurni ?? 0;
        const upahBelumCair = statement.totalUpahBelumDibayar ?? 0;
        const maksSinkron = Math.min(bonKotor, titipAktif);
        const sisaFisik = bonKotor;
        const hasTitipForSinkron = bonKotor > 0 && titipAktif > 0 && maksSinkron > 0;
        const effectiveSinkronMode =
          hasTitipForSinkron && quickPaySinkronMode === 'POTONG_TITIPAN'
            ? 'POTONG_TITIPAN'
            : 'KOREKSI_LUNAS';
        const targetMaks =
          quickPayMetode === 'SINKRON'
            ? effectiveSinkronMode === 'POTONG_TITIPAN'
              ? maksSinkron
              : bonKotor
            : sisaFisik;
        const nomInput = Math.round(Number(quickPayNominalInput) || 0);
        const isOver = targetMaks > 0 && nomInput > targetMaks;

        const nomKunciAwal = statement.nominalNotaNgunci || 0;
        const totalAlokasi = nomInput;
        let estPengurangKunci = 0;
        if (nomInput > 0 && nomKunciAwal > 0) {
          if (quickPayModal.idNotaTarget && quickPayModal.isTargetNgunci === false) {
            const sisaTargetAktif = quickPayModal.sisaNotaTarget || 0;
            const lebihanKeKunci = Math.max(0, totalAlokasi - sisaTargetAktif);
            estPengurangKunci = Math.min(nomKunciAwal, lebihanKeKunci);
          } else {
            estPengurangKunci = Math.min(nomKunciAwal, totalAlokasi);
          }
        }
        const estSisaKunci = Math.max(0, nomKunciAwal - estPengurangKunci);

        return (
          <div className="fixed inset-0 z-50 bg-black/60 p-4 flex items-center justify-center">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg border border-zinc-200 dark:border-slate-700/80 overflow-hidden">
              <div className="p-4 bg-emerald-800 text-white font-bold text-sm flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HandCoins className="w-4 h-4 text-emerald-200" />
                  <span>
                    {nomKunciAwal > 0
                      ? `Terima Pembayaran Nota Kunci — ${statement.namaMitra}`
                      : `Terima Pembayaran Piutang — ${statement.namaMitra}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickPayModal(null)}
                  disabled={quickPayBusy}
                  className="text-emerald-100 hover:text-white cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSubmitQuickPay} className="p-5 space-y-4 text-xs text-zinc-700 dark:text-slate-200">
                {quickPayError && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-800 dark:text-rose-300 flex items-center gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{quickPayError}</span>
                  </div>
                )}

                <div className="p-3.5 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-xl space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-500 dark:text-slate-400">Mitra:</span>
                    <strong className="text-zinc-900 dark:text-slate-100">
                      {statement.namaMitra} ({statement.kodeMitra})
                    </strong>
                  </div>
                  {quickPayModal.noNotaLabel && (
                    <div className="flex justify-between">
                      <span className="text-zinc-500 dark:text-slate-400">Target Nota Prioritas:</span>
                      <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                        {quickPayModal.noNotaLabel}
                        {quickPayModal.sisaNotaTarget
                          ? ` (Sisa: ${formatRupiah(quickPayModal.sisaNotaTarget)})`
                          : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-zinc-500 dark:text-slate-400">Total Sisa Bon Mitra:</span>
                    <span className="font-mono font-bold text-zinc-900 dark:text-slate-100 tabular-nums">
                      {formatRupiah(bonKotor)}
                    </span>
                  </div>
                  {titipAktif > 0 && (
                    <div className="flex justify-between text-purple-900 dark:text-purple-200">
                      <span>Saldo Titipan / Uang Hasil Bumi:</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatRupiah(titipAktif)}
                      </span>
                    </div>
                  )}
                  {upahBelumCair > 0 && (
                    <div className="flex justify-between text-emerald-800 dark:text-emerald-300">
                      <span>Hak Gaji Belum Cair (Tetap Utuh):</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatRupiah(upahBelumCair)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Pilih Metode */}
                <div>
                  <label className="block font-semibold text-zinc-800 dark:text-slate-100 mb-1.5">
                    Metode Penerimaan Pembayaran <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={sisaFisik <= 0}
                      onClick={() => {
                        setQuickPayMetode('TUNAI');
                        setQuickPayNominalInput(
                          String(
                            quickPayModal.sisaNotaTarget
                              ? Math.min(quickPayModal.sisaNotaTarget, sisaFisik)
                              : sisaFisik
                          )
                        );
                      }}
                      className={`py-2 px-2.5 rounded-lg font-bold border text-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        quickPayMetode === 'TUNAI'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Tunai (KAS01)
                    </button>
                    <button
                      type="button"
                      disabled={sisaFisik <= 0}
                      onClick={() => {
                        setQuickPayMetode('TRANSFER');
                        setQuickPayNominalInput(
                          String(
                            quickPayModal.sisaNotaTarget
                              ? Math.min(quickPayModal.sisaNotaTarget, sisaFisik)
                              : sisaFisik
                          )
                        );
                      }}
                      className={`py-2 px-2.5 rounded-lg font-bold border text-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        quickPayMetode === 'TRANSFER'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-zinc-50 dark:bg-slate-800/60 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      Transfer Bank
                    </button>
                    <button
                      type="button"
                      disabled={bonKotor <= 0}
                      onClick={() => {
                        setQuickPayMetode('SINKRON');
                        const nextMode = hasTitipForSinkron ? quickPaySinkronMode : 'KOREKSI_LUNAS';
                        setQuickPaySinkronMode(nextMode);
                        const batas =
                          nextMode === 'POTONG_TITIPAN' && maksSinkron > 0 ? maksSinkron : bonKotor;
                        setQuickPayNominalInput(
                          String(
                            quickPayModal.sisaNotaTarget
                              ? Math.min(quickPayModal.sisaNotaTarget, batas)
                              : batas
                          )
                        );
                        if (nextMode === 'KOREKSI_LUNAS') {
                          setQuickPayKeterangan(
                            quickPayModal.noNotaLabel
                              ? `Pelunasan SINKRON koreksi pencatatan nota ${quickPayModal.noNotaLabel} (nota terbukti sudah lunas sebelumnya / Rp 0 uang masuk)`
                              : `Pelunasan SINKRON koreksi pencatatan piutang ${statement.namaMitra} (Rp 0 uang masuk)`
                          );
                        }
                      }}
                      className={`py-2 px-2.5 rounded-lg font-bold border text-center flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        quickPayMetode === 'SINKRON'
                          ? 'bg-cyan-700 text-white border-cyan-700'
                          : 'bg-cyan-50 dark:bg-cyan-950/40 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700/80 hover:bg-cyan-100 dark:hover:bg-cyan-900/60'
                      }`}
                    >
                      <RefreshCw className="w-3 h-3 shrink-0" />
                      <span>Sinkron (Non-Kas)</span>
                    </button>
                  </div>

                  {quickPayMetode === 'SINKRON' && (
                    <div className="mt-2.5 p-3 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800/70 space-y-2 text-[11px] text-cyan-950 dark:text-cyan-200">
                      {hasTitipForSinkron && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setQuickPaySinkronMode('POTONG_TITIPAN');
                              const batas = maksSinkron;
                              setQuickPayNominalInput(
                                String(
                                  quickPayModal.sisaNotaTarget
                                    ? Math.min(quickPayModal.sisaNotaTarget, batas)
                                    : batas
                                )
                              );
                              setQuickPayKeterangan(
                                quickPayModal.noNotaLabel
                                  ? `Pelunasan SINKRON potong titipan untuk nota ${quickPayModal.noNotaLabel}`
                                  : `Pelunasan SINKRON potong titipan / uang hasil bumi ${statement.namaMitra}`
                              );
                            }}
                            className={`px-2 py-1.5 rounded-lg border font-bold text-left cursor-pointer ${
                              effectiveSinkronMode === 'POTONG_TITIPAN'
                                ? 'bg-cyan-700 text-white border-cyan-800'
                                : 'bg-white dark:bg-slate-900 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100/60 dark:hover:bg-cyan-900/60'
                            }`}
                          >
                            Potong Titipan ({formatRupiahSingkat(maksSinkron)})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickPaySinkronMode('KOREKSI_LUNAS');
                              const batas = bonKotor;
                              setQuickPayNominalInput(
                                String(
                                  quickPayModal.sisaNotaTarget
                                    ? Math.min(quickPayModal.sisaNotaTarget, batas)
                                    : batas
                                )
                              );
                              setQuickPayKeterangan(
                                quickPayModal.noNotaLabel
                                  ? `Pelunasan SINKRON koreksi pencatatan nota ${quickPayModal.noNotaLabel} (nota terbukti sudah lunas sebelumnya / Rp 0 uang masuk)`
                                  : `Pelunasan SINKRON koreksi pencatatan piutang ${statement.namaMitra} (Rp 0 uang masuk)`
                              );
                            }}
                            className={`px-2 py-1.5 rounded-lg border font-bold text-left cursor-pointer ${
                              effectiveSinkronMode === 'KOREKSI_LUNAS'
                                ? 'bg-cyan-700 text-white border-cyan-800'
                                : 'bg-white dark:bg-slate-900 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800/70 hover:bg-cyan-100/60 dark:hover:bg-cyan-900/60'
                            }`}
                          >
                            Koreksi Lunas (Tanpa Potong Titipan)
                          </button>
                        </div>
                      )}
                      <p className="leading-snug">
                        {effectiveSinkronMode === 'POTONG_TITIPAN' ? (
                          <>
                            <strong>SINKRON Potong Titipan:</strong> Langsung memotong saldo titipan/hasil bumi mitra tanpa kas keluar/masuk.
                          </>
                        ) : (
                          <>
                            <strong>SINKRON Koreksi Pencatatan (Rp 0 Uang Masuk):</strong> Melunaskan nota piutang yang terbukti sudah dibayar sebelumnya tanpa menambah saldo kas/bank dan tanpa memotong saldo titipan.
                          </>
                        )}
                      </p>
                    </div>
                  )}
                </div>

                {quickPayMetode === 'TRANSFER' && (
                  <RekeningColorPicker
                    label="Rekening Bank / Berangkas Tujuan"
                    required
                    value={quickPayRekening}
                    onChange={setQuickPayRekening}
                    accounts={availableBanks}
                    compact
                  />
                )}

                <div>
                  <label className="block font-semibold text-zinc-800 dark:text-slate-100 mb-1">
                    Nominal Pembayaran (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      min={1}
                      max={targetMaks || undefined}
                      required
                      value={quickPayNominalInput}
                      onChange={(e) => setQuickPayNominalInput(e.target.value)}
                      className="flex-1 px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono font-bold text-sm text-zinc-900 dark:text-slate-100 focus:ring-1 focus:ring-emerald-600"
                    />
                    {targetMaks > 0 && (
                      <button
                        type="button"
                        onClick={() => setQuickPayNominalInput(String(targetMaks))}
                        className="px-3 py-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 hover:bg-emerald-200 dark:hover:bg-emerald-800/60 text-emerald-900 dark:text-emerald-200 font-bold cursor-pointer shrink-0"
                      >
                        Lunas ({formatRupiahSingkat(targetMaks)})
                      </button>
                    )}
                  </div>
                  {isOver && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold mt-1">
                      Nominal melebihi batas maksimal ({formatRupiah(targetMaks)}).
                    </p>
                  )}
                </div>

                {/* Live Preview Pengurangan Otomatis Nominal Tidak Bisa Kembali */}
                {nomKunciAwal > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-50/75 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 space-y-1 font-mono text-[11px] tabular-nums">
                    <div className="font-sans font-bold text-rose-950 dark:text-rose-200 flex items-center gap-1.5 pb-1">
                      <Lock className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300" />
                      <span>Otomatis Mengurangi Nominal Uang Tidak Bisa Kembali:</span>
                    </div>
                    <div className="flex justify-between text-zinc-600 dark:text-slate-300">
                      <span className="font-sans">Nominal Nota Kunci Saat Ini:</span>
                      <span className="font-bold text-rose-800 dark:text-rose-300">{formatRupiah(nomKunciAwal)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                      <span className="font-sans">Berkurang Otomatis dari Pembayaran Ini:</span>
                      <span className="font-bold">- {formatRupiah(estPengurangKunci)}</span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-rose-200 dark:border-rose-800/70 text-zinc-900 dark:text-slate-100">
                      <span className="font-sans font-bold">Sisa Nominal Tidak Bisa Kembali:</span>
                      <span className={`font-extrabold ${estSisaKunci === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'}`}>
                        {formatRupiah(estSisaKunci)}
                        {estSisaKunci === 0 ? ' (Lunas & Pulih)' : ''}
                      </span>
                    </div>
                  </div>
                )}

                {nomInput > 0 && !isOver && nomInput >= (quickPayModal.sisaNotaTarget || bonKotor) && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-200 leading-snug">
                    <strong>✓ Otomatis Lunas &amp; Bersih:</strong> Nota piutang ini (beserta DP terkait) akan langsung berstatus <strong>LUNAS</strong> &amp; pindah ke Riwayat Transaksi. Di tabel Saldo Berjalan hanya tersisa kewajiban/hak aktif lainnya
                    {upahBelumCair > 0
                      ? ` (Hak Gaji Belum Cair ${formatRupiah(upahBelumCair)} tetap utuh siap dicairkan).`
                      : '.'}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-zinc-800 dark:text-slate-100 mb-1">
                      Tanggal Bayar
                    </label>
                    <input
                      type="date"
                      value={quickPayTanggal}
                      onChange={(e) => setQuickPayTanggal(e.target.value)}
                      className="w-full px-2.5 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-mono text-zinc-800 dark:text-slate-100 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-zinc-800 dark:text-slate-100 mb-1">
                      Keterangan Pembayaran
                    </label>
                    <input
                      type="text"
                      value={quickPayKeterangan}
                      onChange={(e) => setQuickPayKeterangan(e.target.value)}
                      placeholder="Contoh: Pelunasan sisa kasbon kemarin"
                      className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-zinc-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setQuickPayModal(null)}
                    disabled={quickPayBusy}
                    className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={quickPayBusy || nomInput <= 0 || isOver}
                    className={`px-4 py-2 text-white rounded-lg font-bold cursor-pointer disabled:opacity-50 ${
                      quickPayMetode === 'SINKRON'
                        ? 'bg-cyan-700 hover:bg-cyan-800'
                        : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    {quickPayBusy
                      ? 'Memproses...'
                      : quickPayMetode === 'SINKRON'
                      ? `Lunaskan via SINKRON (${formatRupiah(nomInput)})`
                      : `Simpan Pembayaran (${formatRupiah(nomInput)})`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
      <ModalKliringSilangMitra
        isOpen={kliringModalOpen && Boolean(statement)}
        onClose={() => setKliringModalOpen(false)}
        initialMode={kliringInitialMode}
        mitra={
          statement
            ? {
                id: statement.idMitra,
                kode: statement.kodeMitra,
                nama: statement.namaMitra,
                totalBonMitra: statement.totalBonKeseluruhan || 0,
                nominalPiutangAktif: statement.nominalPiutangAktif,
                nominalNotaNgunci: statement.nominalNotaNgunci,
                totalHutangTitipPanen: statement.totalTitip || 0,
                totalTitipPanenMurni: statement.totalTitipPanenMurni,
                totalUpahBelumDibayar: statement.totalUpahBelumDibayar,
              }
            : null
        }
        rekeningList={rekeningList}
        onSuccess={(res, receipt) => {
          const netHutang = Math.max(0, res.saldoTitipanAkhir - res.sisaKasbonAkhir);
          const netPiutang = Math.max(0, res.sisaKasbonAkhir - res.saldoTitipanAkhir);
          const posLabel =
            netHutang > 0
              ? `Hutang ${formatRupiah(netHutang)}`
              : netPiutang > 0
                ? `Piutang ${formatRupiah(netPiutang)}`
                : 'Impas Rp 0';
          setEditSuccessMsg(
            res.nominalPotongSilang > 0
              ? `Kliring Silang ${res.namaMitra} berhasil (${formatRupiah(res.nominalPotongSilang)}). Yang Harus Dibayar sekarang: ${posLabel}.`
              : `Pengambilan uang titipan ${res.namaMitra} (${formatRupiah(res.nominalPenyelesaianFisik || 0)}) tanpa potong bon berhasil. Yang Harus Dibayar sekarang: ${posLabel}.`
          );
          loadStatementData(currentMitraId, true);
          window.dispatchEvent(new CustomEvent('erp:data-updated'));
          if (onRefreshParent) onRefreshParent();
          if (onSuccessReceipt) onSuccessReceipt(receipt);
        }}
      />
      {deleteTxTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs">
            <div className="p-4 bg-rose-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Trash2 className="w-4 h-4 text-rose-200" />
                <span>Konfirmasi Hapus Transaksi</span>
              </div>
              <button
                type="button"
                disabled={deletingTx}
                onClick={() => setDeleteTxTarget(null)}
                className="text-rose-200 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-zinc-700 dark:text-slate-200">
              <p className="leading-relaxed">
                Anda akan menghapus transaksi berikut dari Rekening Koran{' '}
                <strong className="text-zinc-950 dark:text-slate-50">{statement?.namaMitra}</strong>:
              </p>
              <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-slate-400">
                  <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">{deleteTxTarget.idTransaksi}</span>
                  <span className="font-mono tabular-nums">{deleteTxTarget.tanggal}</span>
                </div>
                <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs">{deleteTxTarget.uraian}</div>
                {deleteTxTarget.keterangan && (
                  <div className="text-[11px] text-zinc-600 dark:text-slate-300">{deleteTxTarget.keterangan}</div>
                )}
                <div className="pt-1.5 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-between">
                  <span className="text-zinc-500 dark:text-slate-400">Nominal Tercatat:</span>
                  <span className="font-mono tabular-nums font-extrabold text-rose-800 dark:text-rose-300 text-sm">
                    {formatRupiah(deleteTxTarget.nominal)}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-slate-300 leading-relaxed">
                Saldo piutang/titipan mitra, saldo kas/bank PT, dan stok gudang terkait akan dikembalikan secara otomatis agar pembukuan tetap akurat.
              </p>
              {deleteTxError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 font-semibold text-[11px]">
                  {deleteTxError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={() => setDeleteTxTarget(null)}
                  className="px-4 py-2 rounded-lg text-zinc-700 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingTx}
                  onClick={async () => {
                    if (!deleteTxTarget) return;
                    setDeletingTx(true);
                    setDeleteTxError('');
                    try {
                      if (deleteTxTarget.batchItemIds && deleteTxTarget.batchItemIds.length > 0) {
                        for (const childId of deleteTxTarget.batchItemIds) {
                          await api.deleteTransactionUniversal(childId);
                        }
                        setDeleteTxTarget(null);
                        setEditSuccessMsg(
                          `Transaksi batch ${deleteTxTarget.idTransaksi} (${deleteTxTarget.batchItemIds.length} komoditas) berhasil dihapus. Saldo mitra, stok & kas/bank disinkronkan otomatis.`
                        );
                      } else {
                        const res = await api.deleteTransactionUniversal(deleteTxTarget.idTransaksi);
                        setDeleteTxTarget(null);
                        setEditSuccessMsg(
                          `Transaksi ${res.idTransaksi} berhasil dihapus. Saldo mitra & rekening kas/bank telah disinkronkan otomatis.`
                        );
                      }
                      await loadStatementData(currentMitraId, true);
                      window.dispatchEvent(new CustomEvent('erp:data-updated'));
                      onRefreshParent?.();
                    } catch (err: any) {
                      setDeleteTxError(err.message || 'Gagal menghapus transaksi');
                    } finally {
                      setDeletingTx(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{deletingTx ? 'Menghapus...' : 'Ya, Hapus Transaksi'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Ganti / Upload Capture Nota Lalu per Mitra */}
      {replaceFotoTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-zinc-200 dark:border-slate-700/80 shadow-2xl text-xs animate-in fade-in">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Camera className="w-4 h-4 text-amber-400" />
                <span>Ganti Capture Nota Lalu Mitra</span>
              </div>
              <button
                type="button"
                disabled={savingReplaceFoto}
                onClick={() => setReplaceFotoTarget(null)}
                className="text-zinc-400 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-zinc-700 dark:text-slate-200">
              {/* Info identitas mitra & transaksi agar tidak tertukar lagi */}
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    Pastikan Capture Sesuai Dengan Nama Mitra:
                  </span>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-200">
                    {replaceFotoTarget.tanggal}
                  </span>
                </div>
                <div className="text-sm font-black text-zinc-950 dark:text-slate-50 uppercase">
                  {statement?.namaMitra} ({statement?.kodeMitra})
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-amber-200/80 dark:border-amber-800/70 text-[11px]">
                  <div>
                    <span className="text-zinc-500 dark:text-slate-400">No. Bukti / Nota: </span>
                    <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                      {replaceFotoTarget.noNota || replaceFotoTarget.idTransaksi}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-zinc-500 dark:text-slate-400">Nominal: </span>
                    <span className="font-mono font-extrabold text-rose-800 dark:text-rose-300">
                      {formatRupiah(replaceFotoTarget.nominal)}
                    </span>
                  </div>
                </div>
                {replaceFotoTarget.keterangan && (
                  <div className="text-[11px] text-zinc-600 dark:text-slate-300 italic truncate">
                    Ket: {replaceFotoTarget.keterangan}
                  </div>
                )}
              </div>

              <div className="text-[11px] text-zinc-600 dark:text-slate-300 bg-zinc-50 dark:bg-slate-800/60 border border-zinc-200 dark:border-slate-700/80 rounded-lg p-2.5 leading-relaxed">
                Gunakan tombol <strong>×</strong> di pojok foto lama untuk menghapus capture yang salah, lalu unggah foto baru lewat <strong>Kamera HP / Galeri</strong>. Perubahan hanya mengganti gambar capture — <strong>nominal, tanggal, dan saldo mitra tetap utuh</strong>.
              </div>

              {replaceFotoError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 font-semibold text-[11px] flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{replaceFotoError}</span>
                </div>
              )}

              <ImageUploadZone
                label="Capture Foto Nota Fisik (Bisa Multi-Lembar)"
                sublabel="Hapus foto yang salah lalu pilih/foto ulang nota asli milik mitra ini"
                multiple={true}
                values={replaceFotoImages}
                onValuesChange={setReplaceFotoImages}
              />
            </div>

            <div className="p-4 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              {replaceFotoTarget.initialImages.length > 0 ? (
                <button
                  type="button"
                  disabled={savingReplaceFoto}
                  onClick={() => handleSaveReplaceFoto([])}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-700/80 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-300 font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                  title="Kosongkan foto capture yang salah tanpa mengganti dulu"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Kosongkan Foto Salah</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingReplaceFoto}
                  onClick={() => setReplaceFotoTarget(null)}
                  className="px-4 py-2 rounded-lg text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingReplaceFoto}
                  onClick={() => handleSaveReplaceFoto(replaceFotoImages)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-50 cursor-pointer shadow-2xs"
                >
                  {savingReplaceFoto ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>
                    {savingReplaceFoto
                      ? 'Menyimpan...'
                      : replaceFotoImages.length > 0
                      ? `Simpan Capture (${replaceFotoImages.length} Foto)`
                      : 'Simpan (Tanpa Foto)'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Tonase Akhir & Harga Deal Penjualan Hasil Bumi */}
      {finalisasiHbTarget && (() => {
        const tonaseNum = Math.round((parseFloat(finalisasiTonaseStr) || 0) * 100) / 100;
        const hargaNum = parseRupiahInput(finalisasiHargaDisplay);
        const susutKg =
          tonaseNum > 0 && finalisasiHbTarget.beratAwalKg > 0
            ? Math.round((finalisasiHbTarget.beratAwalKg - tonaseNum) * 100) / 100
            : null;
        const susutPersen =
          susutKg !== null && finalisasiHbTarget.beratAwalKg > 0
            ? Math.round((susutKg / finalisasiHbTarget.beratAwalKg) * 10000) / 100
            : null;
        const totalDealPreview = tonaseNum > 0 && hargaNum > 0 ? Math.round(tonaseNum * hargaNum) : 0;
        const totalSudahMasuk =
          finalisasiHbTarget.dpTerkumpul + finalisasiHbTarget.bayarBonTerkumpul;
        const sisaPiutangPreview = Math.max(0, totalDealPreview - totalSudahMasuk);
        const lebihBayarPreview =
          totalDealPreview > 0 && totalSudahMasuk > totalDealPreview
            ? totalSudahMasuk - totalDealPreview
            : 0;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-zinc-200 dark:border-slate-700/80 shadow-2xl w-full max-w-lg overflow-hidden text-xs">
              <div className="px-5 py-4 bg-sky-950 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-sky-300 shrink-0" />
                  <div>
                    <h3 className="font-bold text-sm">
                      {finalisasiHbTarget.isBelumPutus
                        ? 'Input Tonase Akhir & Harga Deal'
                        : 'Edit Tonase Akhir & Harga Deal'}
                    </h3>
                    <p className="text-[11px] text-sky-200 font-mono">
                      {finalisasiHbTarget.noPenjualan} · {finalisasiHbTarget.tanggal} ·{' '}
                      {finalisasiHbTarget.komoditasNama}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingFinalisasi}
                  onClick={() => setFinalisasiHbTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-sky-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Ringkasan Pengiriman Awal */}
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700/80 grid grid-cols-2 gap-3 font-mono">
                  <div>
                    <span className="text-[10px] font-sans text-zinc-500 dark:text-slate-400 block">
                      Tonase Awal Gudang
                    </span>
                    <span className="font-bold text-zinc-900 dark:text-slate-100 text-sm">
                      {finalisasiHbTarget.beratAwalKg.toLocaleString('id-ID')} Kg
                    </span>
                    {finalisasiHbTarget.noSuratJalan && (
                      <div className="text-[10px] text-zinc-500 dark:text-slate-400">
                        Armada/SJ: {finalisasiHbTarget.noSuratJalan}
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-sans text-zinc-500 dark:text-slate-400 block">
                      DP / Uang Masuk Sudah Diterima
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">
                      {formatRupiah(finalisasiHbTarget.dpTerkumpul)}
                    </span>
                    {finalisasiHbTarget.bayarBonTerkumpul > 0 && (
                      <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                        + Bayar Bon: {formatRupiah(finalisasiHbTarget.bayarBonTerkumpul)}
                      </div>
                    )}
                  </div>
                </div>

                {finalisasiError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-300 font-semibold text-[11px] flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>{finalisasiError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-zinc-800 dark:text-slate-100">
                        Tonase Akhir Pabrik / Buyer (Kg) *
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setFinalisasiTonaseStr(String(finalisasiHbTarget.beratAwalKg))
                        }
                        className="text-[10px] font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                      >
                        = Tonase Awal
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder={`Contoh: ${Math.max(1, Math.round(finalisasiHbTarget.beratAwalKg - 20))}`}
                      value={finalisasiTonaseStr}
                      onChange={(e) => setFinalisasiTonaseStr(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-sm text-sky-950 dark:text-sky-200 focus:outline-none focus:border-sky-600"
                    />
                    {susutKg !== null && (
                      <div
                        className={`mt-1 text-[10px] font-mono font-bold ${
                          susutKg > 0
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {susutKg === 0
                          ? 'Susut: 0 Kg (0%)'
                          : susutKg > 0
                            ? `Susut: -${susutKg.toLocaleString('id-ID')} Kg (${susutPersen}%)`
                            : `Lebih: +${Math.abs(susutKg).toLocaleString('id-ID')} Kg (+${Math.abs(susutPersen || 0)}%)`}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 mb-1">
                      Harga Deal / Kg (Rp) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-zinc-400 font-mono font-bold">
                        Rp
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Contoh: 20.000"
                        value={finalisasiHargaDisplay}
                        onChange={(e) => {
                          const num = parseRupiahInput(e.target.value);
                          setFinalisasiHargaDisplay(num > 0 ? num.toLocaleString('id-ID') : '');
                        }}
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-sky-300 dark:border-sky-700/80 bg-white dark:bg-slate-900 font-mono tabular-nums font-bold text-sm text-emerald-900 dark:text-emerald-200 focus:outline-none focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-800 dark:text-slate-100 mb-1">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Kosongkan untuk catatan otomatis (Tonase Awal, Akhir, Susut & Harga Deal)"
                    value={finalisasiKet}
                    onChange={(e) => setFinalisasiKet(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 focus:outline-none focus:border-sky-600"
                  />
                </div>

                {/* Live Perhitungan Tagihan, DP & Sisa Piutang */}
                <div className="p-3.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 space-y-1.5 font-mono text-xs">
                  <div className="flex items-center justify-between text-zinc-700 dark:text-slate-200">
                    <span className="font-sans">Total Nilai Penjualan Deal:</span>
                    <span className="font-bold text-zinc-950 dark:text-slate-50">
                      {formatRupiah(totalDealPreview)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-300">
                    <span className="font-sans">Dikurangi DP &amp; Pembayaran Masuk:</span>
                    <span className="font-bold">- {formatRupiah(totalSudahMasuk)}</span>
                  </div>
                  <div className="pt-1.5 border-t border-sky-200 dark:border-sky-800/70 flex items-center justify-between text-sm">
                    <span className="font-sans font-bold text-sky-950 dark:text-sky-100">
                      Sisa Piutang Mitra ke Kita:
                    </span>
                    <span
                      className={`font-extrabold ${
                        sisaPiutangPreview > 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {totalDealPreview > 0
                        ? sisaPiutangPreview > 0
                          ? formatRupiah(sisaPiutangPreview)
                          : 'LUNAS (Rp 0)'
                        : '-'}
                    </span>
                  </div>
                  {lebihBayarPreview > 0 && (
                    <div className="text-[11px] font-sans font-semibold text-amber-800 dark:text-amber-300">
                      Catatan: Total DP/pembayaran melebihi nilai deal sebesar{' '}
                      {formatRupiah(lebihBayarPreview)}.
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingFinalisasi}
                  onClick={() => setFinalisasiHbTarget(null)}
                  className="px-4 py-2 rounded-lg text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingFinalisasi || tonaseNum <= 0 || hargaNum <= 0}
                  onClick={handleSaveFinalisasiHb}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 disabled:bg-zinc-300 dark:disabled:bg-slate-700 text-white font-bold cursor-pointer shadow-2xs"
                >
                  {savingFinalisasi ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{savingFinalisasi ? 'Menyimpan...' : 'Simpan Tonase Akhir & Harga Deal'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Edit Profil / Role Mitra langsung dari Rekening Koran */}
      {editProfilRoleOpen && statement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl w-full max-w-md border border-zinc-200 dark:border-slate-700/80 overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-cyan-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-cyan-200" />
                <div>
                  <h3 className="font-bold text-sm leading-tight">Edit Profil &amp; Role Mitra</h3>
                  <p className="text-[11px] text-cyan-100/90 font-mono">
                    {statement.kodeMitra} · {statement.namaMitra}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !savingProfilRole && setEditProfilRoleOpen(false)}
                className="p-1 rounded-lg hover:bg-cyan-700/70 text-cyan-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              {editProfilRoleErr && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editProfilRoleErr}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Role / Klasifikasi Mitra
                </label>
                <select
                  value={editRoleVal}
                  onChange={(e) => setEditRoleVal(e.target.value as RoleMitra)}
                  className="w-full px-3 py-2 border border-cyan-300 dark:border-cyan-700 rounded-lg bg-white dark:bg-slate-950 font-bold text-zinc-900 dark:text-slate-100 focus:ring-2 focus:ring-cyan-500"
                >
                  {DAFTAR_ROLE_MITRA.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.deskripsi}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-cyan-700 dark:text-cyan-300 mt-1">
                  Pilih <strong>Mitra Buyer (Pembeli Hasil Bumi)</strong> agar piutang &amp; transaksi penjualan hasil bumi mitra ini dipisahkan khusus dari piutang mitra tani/toko.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Nama Mitra
                </label>
                <input
                  type="text"
                  value={editNamaMitraVal}
                  onChange={(e) => setEditNamaMitraVal(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Telepon / WA
                </label>
                <input
                  type="text"
                  value={editTelpMitraVal}
                  onChange={(e) => setEditTelpMitraVal(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Alamat
                </label>
                <textarea
                  rows={2}
                  value={editAlamatMitraVal}
                  onChange={(e) => setEditAlamatMitraVal(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-zinc-50 dark:bg-slate-800/60 border-t border-zinc-200 dark:border-slate-700/80 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingProfilRole}
                onClick={() => setEditProfilRoleOpen(false)}
                className="px-4 py-2 rounded-lg text-zinc-700 dark:text-slate-200 hover:bg-zinc-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingProfilRole}
                onClick={handleSaveEditProfilRole}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-800 disabled:bg-zinc-300 text-white font-bold cursor-pointer shadow-2xs"
              >
                {savingProfilRole ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{savingProfilRole ? 'Menyimpan...' : 'Simpan Profil Mitra'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PrintReceiptModal
        receipt={thermalReceipt}
        onClose={() => setThermalReceipt(null)}
        profilPerusahaan={activeProfil}
      />

      {deleteGajiTambangTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-800/80 w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-black text-sm text-rose-700 dark:text-rose-400">
                  Hapus Gaji Harian Tambang?
                </h3>
                <p className="text-[11px] text-zinc-600 dark:text-slate-300 mt-0.5">
                  Catatan gaji akan dihapus dari buku Tambang &amp; Rekening Koran, stok material (jika menambah stok Wijaya Karya) akan dikembalikan otomatis, dan dicatat di Log Aktivitas (VOID).
                </p>
              </div>
              <button
                type="button"
                disabled={deletingGajiTambang}
                onClick={() => {
                  setDeleteGajiTambangTarget(null);
                  setDeleteGajiTambangError('');
                }}
                className="p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-zinc-50 dark:bg-slate-800/70 border border-zinc-200 dark:border-slate-700 p-3 space-y-1.5 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-slate-400">Tanggal</span>
                <span className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                  {deleteGajiTambangTarget.tanggal}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 dark:text-slate-400">Nominal</span>
                <span className="font-mono font-black text-rose-700 dark:text-rose-400">
                  {formatRupiah(Number(deleteGajiTambangTarget.nominalMutasiHak) || 0)}
                </span>
              </div>
              {deleteGajiTambangTarget.catatanTransaksi && (
                <div className="pt-1.5 mt-1.5 border-t border-zinc-200 dark:border-slate-700 text-zinc-700 dark:text-slate-300">
                  {deleteGajiTambangTarget.catatanTransaksi}
                </div>
              )}
            </div>
            {deleteGajiTambangError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteGajiTambangError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-slate-800">
              <button
                type="button"
                disabled={deletingGajiTambang}
                onClick={() => {
                  setDeleteGajiTambangTarget(null);
                  setDeleteGajiTambangError('');
                }}
                className="px-3.5 py-2 rounded-lg text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingGajiTambang}
                onClick={async () => {
                  const ids = deleteGajiTambangTarget.refGajiTambangIds || [];
                  if (ids.length === 0) return;
                  setDeletingGajiTambang(true);
                  setDeleteGajiTambangError('');
                  try {
                    for (const gid of ids) {
                      await api.deleteGajiHarianTambang(gid);
                    }
                    setDeleteGajiTambangTarget(null);
                    if (statement?.idMitra) {
                      await loadStatementData(statement.idMitra);
                    }
                    onRefreshParent?.();
                  } catch (err: any) {
                    setDeleteGajiTambangError(err?.message || 'Gagal menghapus catatan gaji tambang.');
                  } finally {
                    setDeletingGajiTambang(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingGajiTambang ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ModalBayarGajiTambang
        isOpen={Boolean(bayarGajiTambangModal)}
        onClose={() => setBayarGajiTambangModal(null)}
        rekeningList={rekeningList}
        initialWorkerId={bayarGajiTambangModal?.workerId}
        initialWageIds={bayarGajiTambangModal?.wageIds}
        onSuccess={async () => {
          if (statement?.idMitra) {
            await loadStatementData(statement.idMitra);
          }
          onRefreshParent?.();
        }}
      />
      <ModalEditGajiTambang
        isOpen={Boolean(editGajiTambangIds && editGajiTambangIds.length > 0)}
        onClose={() => setEditGajiTambangIds(null)}
        rekeningList={rekeningList}
        initialWageIds={editGajiTambangIds || undefined}
        onSuccess={async () => {
          if (statement?.idMitra) {
            await loadStatementData(statement.idMitra);
          }
          onRefreshParent?.();
        }}
      />
    </div>
  );
};

