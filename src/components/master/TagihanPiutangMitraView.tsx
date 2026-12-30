import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  CalendarClock,
  Plus,
  Search,
  CheckCircle2,
  CheckSquare,
  Square,
  AlertCircle,
  Trash2,
  Receipt,
  FileText,
  Edit3,
  RefreshCw,
  Download,
  Image as ImageIcon,
  ChevronDown,
  Loader2,
  Copy,
  Check,
  X,
  Users,
  ClipboardList,
  Phone,
  MapPin,
  Wallet,
  Info,
  Sprout,
  Repeat,
  ArrowLeftRight,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import {
  getRoleMitraLabel,
  KlasifikasiTagihanPiutang,
  ProfilPerusahaan,
  RekapMitraItem,
  TagihanPiutangMitraLiveRow,
  TagihanPiutangMitraSummary,
} from '../../server/types.ts';
import { formatRupiah, getWIBTodayString } from '../../utils/format.ts';
import {
  exportTagihanPiutangMitraToImage,
  exportTagihanPiutangMitraToPdf,
  formatMetodeBayarTagihan,
} from '../../utils/exportTagihanPiutangMitra.ts';
import { exportRekeningKoranToPdf } from '../../utils/exportRekeningKoranPdf.ts';
import { exportRekeningKoranToImage } from '../../utils/exportRekeningKoranImage.ts';
import { KaryawanAvatar } from '../karyawan/ModalProfilKaryawan.tsx';

interface TagihanPiutangMitraViewProps {
  profilPerusahaan?: ProfilPerusahaan | null;
  onNavigateToBayarBon: (idMitra: string) => void;
  onOpenStatement: (idMitra: string) => void;
  onRefreshParent?: () => void;
}

const HARI_OPTIONS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU'] as const;
const MUSIMAN_JADWAL_OPTIONS = ['MUSIMAN', 'SAAT PANEN', 'AKHIR MUSIM', 'FLEKSIBEL'] as const;

function parseBulkNameLines(rawText: string): string[] {
  const lines = rawText
    .split(/\r?\n|,|;/)
    .map((line) =>
      line
        .replace(/^\s*(?:\d+[\.\)\-:]|\-|\•|\*)\s*/, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((name) => name.length > 0);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const name of lines) {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  return unique;
}

function getPiutangDitagih(m: RekapMitraItem): number {
  const kotor = Math.max(0, Math.round(Number(m.totalBonMitra || 0)));
  const titip = Math.max(0, Math.round(Number(m.totalHutangTitipPanen || 0)));
  return Math.max(0, kotor - titip);
}

export const TagihanPiutangMitraView: React.FC<TagihanPiutangMitraViewProps> = ({
  profilPerusahaan,
  onNavigateToBayarBon,
  onOpenStatement,
  onRefreshParent,
}) => {
  const [summary, setSummary] = useState<TagihanPiutangMitraSummary | null>(null);
  const [allMitraRekap, setAllMitraRekap] = useState<RekapMitraItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Filters
  const [klasifikasiFilter, setKlasifikasiFilter] = useState<'SEMUA' | KlasifikasiTagihanPiutang>('SEMUA');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<
    'SEMUA' | 'BELUM_LUNAS' | 'LUNAS' | 'BAYAR_MINGGU_INI' | 'SUDAH_DITAGIHKAN' | 'BELUM_DITAGIHKAN'
  >('SEMUA');

  // Add Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [addMode, setAddMode] = useState<'PICK' | 'PASTE'>('PICK');
  const [pickSearch, setPickSearch] = useState<string>('');
  const [pickOnlyPiutang, setPickOnlyPiutang] = useState<boolean>(true);
  const [selectedMitraIds, setSelectedMitraIds] = useState<string[]>([]);
  const [addKlasifikasi, setAddKlasifikasi] = useState<KlasifikasiTagihanPiutang>('MINGGUAN');
  const [addHariTagihan, setAddHariTagihan] = useState<string>('SENIN');
  const [addDefaultCatatan, setAddDefaultCatatan] = useState<string>('');
  const [pasteText, setPasteText] = useState<string>('');
  const [createMissingMitra, setCreateMissingMitra] = useState<boolean>(false);
  const [submittingAdd, setSubmittingAdd] = useState<boolean>(false);

  // Edit Modal
  const [editingRow, setEditingRow] = useState<TagihanPiutangMitraLiveRow | null>(null);
  const [editKlasifikasi, setEditKlasifikasi] = useState<KlasifikasiTagihanPiutang>('MINGGUAN');
  const [editHari, setEditHari] = useState<string>('SENIN');
  const [editCatatan, setEditCatatan] = useState<string>('');
  const [editTargetMingguan, setEditTargetMingguan] = useState<string>('');
  const [submittingEdit, setSubmittingEdit] = useState<boolean>(false);
  const [switchingKlasifikasiId, setSwitchingKlasifikasiId] = useState<string | null>(null);

  // Confirm Remove Modal
  const [confirmRemove, setConfirmRemove] = useState<{
    ids: string[];
    title: string;
    description: string;
  } | null>(null);
  const [submittingRemove, setSubmittingRemove] = useState<boolean>(false);

  // Copy WA & Download Rekap (PDF / JPG / PNG) state
  const [copiedWa, setCopiedWa] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [ditagihkanMenuOpen, setDitagihkanMenuOpen] = useState<boolean>(false);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'jpg' | 'png' | null>(null);
  const [exportingDitagihkanFormat, setExportingDitagihkanFormat] = useState<'pdf' | 'jpg' | 'png' | null>(null);
  const exportDropdownRef = useRef<HTMLDivElement | null>(null);
  const ditagihkanDropdownRef = useRef<HTMLDivElement | null>(null);

  // Per-row Download Rekening Koran + Checklist Sudah Ditagihkan state
  const [rowRkMenuId, setRowRkMenuId] = useState<string | null>(null);
  const [downloadingRkRowId, setDownloadingRkRowId] = useState<string | null>(null);
  const [togglingDitagihkanId, setTogglingDitagihkanId] = useState<string | null>(null);

  useEffect(() => {
    if (!exportMenuOpen && !ditagihkanMenuOpen && !rowRkMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (exportMenuOpen && exportDropdownRef.current && target && !exportDropdownRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
      if (
        ditagihkanMenuOpen &&
        ditagihkanDropdownRef.current &&
        target &&
        !ditagihkanDropdownRef.current.contains(target)
      ) {
        setDitagihkanMenuOpen(false);
      }
      if (rowRkMenuId && target && !target.closest('[data-rk-dropdown="true"]')) {
        setRowRkMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [exportMenuOpen, ditagihkanMenuOpen, rowRkMenuId]);

  const loadData = useCallback(async (isSilent = false) => {
    if (isSilent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg('');
    try {
      const [tagihanRes, rekapRes] = await Promise.all([
        api.getTagihanPiutangMitra(),
        api.getRekapMitra(),
      ]);
      setSummary(tagihanRes);
      setAllMitraRekap(Array.isArray(rekapRes?.items) ? rekapRes.items : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat daftar tagihan piutang mitra.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const onGlobalUpdate = () => {
      void loadData(true);
    };
    window.addEventListener('erp:data-updated', onGlobalUpdate);
    return () => window.removeEventListener('erp:data-updated', onGlobalUpdate);
  }, [loadData]);

  const items = summary?.items || [];

  const existingMitraIdSet = useMemo(() => {
    return new Set(items.map((it) => it.idMitra));
  }, [items]);

  const klasifikasiStats = useMemo(() => {
    let countMingguan = 0;
    let countMusiman = 0;
    let saldoMingguan = 0;
    let saldoMusiman = 0;
    for (const it of items) {
      const k = it.klasifikasi === 'MUSIMAN' ? 'MUSIMAN' : 'MINGGUAN';
      if (k === 'MUSIMAN') {
        countMusiman += 1;
        saldoMusiman += it.saldoPiutangSaatIni || 0;
      } else {
        countMingguan += 1;
        saldoMingguan += it.saldoPiutangSaatIni || 0;
      }
    }
    return {
      countSemua: items.length,
      countMingguan,
      countMusiman,
      saldoSemua: saldoMingguan + saldoMusiman,
      saldoMingguan,
      saldoMusiman,
    };
  }, [items]);

  const klasifikasiScopedItems = useMemo(() => {
    if (klasifikasiFilter === 'SEMUA') return items;
    return items.filter((it) => (it.klasifikasi || 'MINGGUAN') === klasifikasiFilter);
  }, [items, klasifikasiFilter]);

  const scopeMetrics = useMemo(() => {
    let jumlahBelumLunas = 0;
    let jumlahLunas = 0;
    let jumlahSudahBayarMingguIni = 0;
    let jumlahSudahDitagihkanMingguIni = 0;
    let totalSaldoPiutangTersisa = 0;
    let totalBayarMingguIni = 0;
    for (const r of klasifikasiScopedItems) {
      if (r.statusTagihan === 'LUNAS') {
        jumlahLunas += 1;
      } else {
        jumlahBelumLunas += 1;
        totalSaldoPiutangTersisa += r.saldoPiutangSaatIni || 0;
      }
      if (r.sudahBayarMingguIni) {
        jumlahSudahBayarMingguIni += 1;
        totalBayarMingguIni += r.totalBayarMingguIni || 0;
      }
      if (r.sudahDitagihkanMingguIni) {
        jumlahSudahDitagihkanMingguIni += 1;
      }
    }
    return {
      totalMitraTerdaftar: klasifikasiScopedItems.length,
      jumlahBelumLunas,
      jumlahLunas,
      jumlahSudahBayarMingguIni,
      jumlahSudahDitagihkanMingguIni,
      totalSaldoPiutangTersisa,
      totalBayarMingguIni,
    };
  }, [klasifikasiScopedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return klasifikasiScopedItems.filter((item) => {
      if (statusFilter === 'BELUM_LUNAS' && item.statusTagihan !== 'BELUM_LUNAS') return false;
      if (statusFilter === 'LUNAS' && item.statusTagihan !== 'LUNAS') return false;
      if (statusFilter === 'BAYAR_MINGGU_INI' && !item.sudahBayarMingguIni) return false;
      if (statusFilter === 'SUDAH_DITAGIHKAN' && !item.sudahDitagihkanMingguIni) return false;
      if (statusFilter === 'BELUM_DITAGIHKAN' && item.sudahDitagihkanMingguIni) return false;
      if (!q) return true;
      return (
        item.namaMitra.toLowerCase().includes(q) ||
        item.kodeMitra.toLowerCase().includes(q) ||
        item.telepon.toLowerCase().includes(q) ||
        item.alamat.toLowerCase().includes(q) ||
        item.catatan.toLowerCase().includes(q) ||
        item.hariTagihan.toLowerCase().includes(q) ||
        (item.klasifikasi || 'MINGGUAN').toLowerCase().includes(q)
      );
    });
  }, [klasifikasiScopedItems, searchQuery, statusFilter]);

  const filteredSummaryTotals = useMemo(() => {
    let piutang = 0;
    let bayarMingguIni = 0;
    for (const r of filteredItems) {
      piutang += r.saldoPiutangSaatIni || 0;
      bayarMingguIni += r.totalBayarMingguIni || 0;
    }
    return { piutang, bayarMingguIni };
  }, [filteredItems]);

  const sudahDitagihkanItems = useMemo(
    () => klasifikasiScopedItems.filter((r) => r.sudahDitagihkanMingguIni),
    [klasifikasiScopedItems]
  );

  // Candidates for Pick Modal
  const candidateMitraList = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    return allMitraRekap
      .filter((m) => {
        if (pickOnlyPiutang && getPiutangDitagih(m) <= 0) return false;
        if (!q) return true;
        return (
          m.nama.toLowerCase().includes(q) ||
          m.kode.toLowerCase().includes(q) ||
          (m.telepon || '').toLowerCase().includes(q) ||
          (m.alamat || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => getPiutangDitagih(b) - getPiutangDitagih(a));
  }, [allMitraRekap, pickSearch, pickOnlyPiutang]);

  // Live preview for Bulk Paste Modal
  const parsedPastePreview = useMemo(() => {
    const names = parseBulkNameLines(pasteText);
    const normalize = (s: string) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    return names.map((rawName) => {
      const nq = normalize(rawName);
      let matched = allMitraRekap.find(
        (m) => normalize(m.nama) === nq || m.kode.toLowerCase() === rawName.toLowerCase()
      );
      if (!matched && nq.length >= 3) {
        const partials = allMitraRekap.filter((m) => {
          const nm = normalize(m.nama);
          return nm.includes(nq) || nq.includes(nm);
        });
        if (partials.length === 1) matched = partials[0];
      }
      const alreadyInList = matched ? existingMitraIdSet.has(matched.id) : false;
      return { rawName, matched, alreadyInList };
    });
  }, [pasteText, allMitraRekap, existingMitraIdSet]);

  const togglePickMitra = (idMitra: string) => {
    if (existingMitraIdSet.has(idMitra)) return;
    setSelectedMitraIds((prev) =>
      prev.includes(idMitra) ? prev.filter((id) => id !== idMitra) : [...prev, idMitra]
    );
  };

  const handleOpenAddModal = (mode: 'PICK' | 'PASTE' = 'PICK') => {
    const initialKlas: KlasifikasiTagihanPiutang =
      klasifikasiFilter === 'MUSIMAN' ? 'MUSIMAN' : 'MINGGUAN';
    setAddMode(mode);
    setSelectedMitraIds([]);
    setPickSearch('');
    setPasteText('');
    setAddKlasifikasi(initialKlas);
    setAddHariTagihan(initialKlas === 'MUSIMAN' ? 'MUSIMAN' : 'SENIN');
    setAddDefaultCatatan('');
    setCreateMissingMitra(false);
    setShowAddModal(true);
  };

  const handleSelectAddKlasifikasi = (nextKlas: KlasifikasiTagihanPiutang) => {
    setAddKlasifikasi(nextKlas);
    if (nextKlas === 'MUSIMAN') {
      if ((HARI_OPTIONS as readonly string[]).includes(addHariTagihan)) {
        setAddHariTagihan('MUSIMAN');
      }
    } else if ((MUSIMAN_JADWAL_OPTIONS as readonly string[]).includes(addHariTagihan)) {
      setAddHariTagihan('SENIN');
    }
  };

  const handleSubmitAdd = async () => {
    setSubmittingAdd(true);
    setFeedbackBanner(null);
    const klasLabel = addKlasifikasi === 'MUSIMAN' ? 'Tagihan Musiman' : 'Tagihan Mingguan';
    try {
      if (addMode === 'PICK') {
        if (selectedMitraIds.length === 0) {
          setFeedbackBanner({ type: 'warning', text: 'Pilih minimal 1 mitra untuk dimasukkan ke daftar tagihan.' });
          setSubmittingAdd(false);
          return;
        }
        const res = await api.addTagihanPiutangMitra({
          klasifikasi: addKlasifikasi,
          items: selectedMitraIds.map((idMitra) => ({
            idMitra,
            klasifikasi: addKlasifikasi,
            hariTagihan: addHariTagihan,
            catatan: addDefaultCatatan.trim() || undefined,
          })),
        });
        setSummary(res.summary);
        setShowAddModal(false);
        const parts: string[] = [];
        if (res.added.length > 0) parts.push(`${res.added.length} mitra berhasil ditambahkan ke ${klasLabel} (${addHariTagihan}).`);
        if (res.alreadyExists.length > 0) parts.push(`${res.alreadyExists.length} mitra sudah ada di daftar.`);
        setFeedbackBanner({ type: 'success', text: parts.join(' ') || 'Daftar tagihan diperbarui.' });
      } else {
        const names = parseBulkNameLines(pasteText);
        if (names.length === 0) {
          setFeedbackBanner({ type: 'warning', text: 'Masukkan minimal 1 nama mitra pada kolom daftar nama.' });
          setSubmittingAdd(false);
          return;
        }
        const res = await api.addTagihanPiutangMitra({
          klasifikasi: addKlasifikasi,
          items: names.map((namaMitra) => ({
            namaMitra,
            klasifikasi: addKlasifikasi,
            hariTagihan: addHariTagihan,
            catatan: addDefaultCatatan.trim() || undefined,
          })),
          createMissingMitra,
        });
        setSummary(res.summary);
        if (res.createdMitraCount > 0) {
          const freshRekap = await api.getRekapMitra();
          setAllMitraRekap(Array.isArray(freshRekap?.items) ? freshRekap.items : []);
          onRefreshParent?.();
        }
        setShowAddModal(false);
        const msgs: string[] = [];
        if (res.added.length > 0) msgs.push(`${res.added.length} mitra ditambahkan ke ${klasLabel}`);
        if (res.createdMitraCount > 0) msgs.push(`${res.createdMitraCount} mitra baru dibuat otomatis`);
        if (res.alreadyExists.length > 0) msgs.push(`${res.alreadyExists.length} sudah terdaftar`);
        if (res.notFound.length > 0) msgs.push(`Tidak ditemukan di Master Mitra: ${res.notFound.join(', ')}`);
        setFeedbackBanner({
          type: res.notFound.length > 0 ? 'warning' : 'success',
          text: msgs.join(' · '),
        });
      }
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Gagal menambahkan mitra ke daftar tagihan.' });
    } finally {
      setSubmittingAdd(false);
    }
  };

  const handleOpenEdit = (row: TagihanPiutangMitraLiveRow) => {
    const rowKlas = row.klasifikasi || 'MINGGUAN';
    setEditingRow(row);
    setEditKlasifikasi(rowKlas);
    setEditHari(row.hariTagihan || (rowKlas === 'MUSIMAN' ? 'MUSIMAN' : 'SENIN'));
    setEditCatatan(row.catatan || '');
    setEditTargetMingguan(row.nominalTargetMingguan > 0 ? String(row.nominalTargetMingguan) : '');
  };

  const handleSelectEditKlasifikasi = (nextKlas: KlasifikasiTagihanPiutang) => {
    setEditKlasifikasi(nextKlas);
    if (nextKlas === 'MUSIMAN') {
      if ((HARI_OPTIONS as readonly string[]).includes(editHari)) {
        setEditHari('MUSIMAN');
      }
    } else if ((MUSIMAN_JADWAL_OPTIONS as readonly string[]).includes(editHari)) {
      setEditHari('SENIN');
    }
  };

  const handleSubmitEdit = async () => {
    if (!editingRow) return;
    setSubmittingEdit(true);
    try {
      const cleanTarget = Number(editTargetMingguan.replace(/[^0-9]/g, '')) || 0;
      const updated = await api.updateTagihanPiutangMitra(editingRow.id, {
        klasifikasi: editKlasifikasi,
        hariTagihan: editHari,
        catatan: editCatatan.trim(),
        nominalTargetMingguan: cleanTarget,
      });
      setSummary(updated);
      setEditingRow(null);
      setFeedbackBanner({
        type: 'success',
        text: `Data & klasifikasi (${editKlasifikasi === 'MUSIMAN' ? 'Musiman' : 'Mingguan'}) untuk ${editingRow.namaMitra} berhasil diperbarui.`,
      });
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Gagal memperbarui catatan tagihan.' });
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleQuickSwitchKlasifikasi = async (row: TagihanPiutangMitraLiveRow) => {
    if (switchingKlasifikasiId) return;
    const currentKlas: KlasifikasiTagihanPiutang = row.klasifikasi === 'MUSIMAN' ? 'MUSIMAN' : 'MINGGUAN';
    const nextKlas: KlasifikasiTagihanPiutang = currentKlas === 'MUSIMAN' ? 'MINGGUAN' : 'MUSIMAN';
    setSwitchingKlasifikasiId(row.id);
    try {
      const updated = await api.updateTagihanPiutangMitra(row.id, {
        klasifikasi: nextKlas,
      });
      setSummary(updated);
      setFeedbackBanner({
        type: 'success',
        text: `${row.namaMitra} dipindahkan ke klasifikasi Tagihan ${nextKlas === 'MUSIMAN' ? 'Musiman' : 'Mingguan'}.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: err?.message || `Gagal memindahkan klasifikasi ${row.namaMitra}.`,
      });
    } finally {
      setSwitchingKlasifikasiId(null);
    }
  };

  const handleConfirmRemoveExecute = async () => {
    if (!confirmRemove || confirmRemove.ids.length === 0) return;
    setSubmittingRemove(true);
    try {
      const res =
        confirmRemove.ids.length === 1
          ? await api.removeTagihanPiutangMitra(confirmRemove.ids[0])
          : await api.removeTagihanPiutangMitraBulk(confirmRemove.ids);
      setSummary(res.summary);
      setConfirmRemove(null);
      setFeedbackBanner({
        type: 'success',
        text: `${res.removedCount} mitra telah dikeluarkan dari Daftar Tagihan Piutang oleh Admin.`,
      });
    } catch (err: any) {
      setFeedbackBanner({ type: 'error', text: err?.message || 'Gagal mengeluarkan mitra dari daftar tagihan.' });
    } finally {
      setSubmittingRemove(false);
    }
  };

  const klasifikasiTitleText =
    klasifikasiFilter === 'MINGGUAN'
      ? 'TAGIHAN MINGGUAN'
      : klasifikasiFilter === 'MUSIMAN'
      ? 'TAGIHAN MUSIMAN'
      : 'SEMUA KLASIFIKASI (MINGGUAN & MUSIMAN)';

  const handleCopyWhatsApp = () => {
    const companyName = profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA';
    const belumLunasList = filteredItems.filter((i) => i.statusTagihan === 'BELUM_LUNAS');
    const lunasList = filteredItems.filter((i) => i.statusTagihan === 'LUNAS');

    const lines: string[] = [
      `*DAFTAR TAGIHAN PIUTANG MITRA (${klasifikasiTitleText})*`,
      `${companyName}`,
      `Tanggal: ${getWIBTodayString()}`,
      `Periode: ${summary?.periodeMingguIniLabel || '-'}`,
      `----------------------------------------`,
    ];

    if (belumLunasList.length > 0) {
      lines.push(`*BELUM LUNAS (${belumLunasList.length} Mitra)*`);
      belumLunasList.forEach((it, idx) => {
        const klasTag =
          klasifikasiFilter === 'SEMUA'
            ? ` [${it.klasifikasi === 'MUSIMAN' ? 'Musiman' : 'Mingguan'}]`
            : '';
        const titipCutInfo =
          it.saldoTitipan > 0 && it.saldoPiutangKotor > it.saldoPiutangSaatIni
            ? ` (Kotor ${formatRupiah(it.saldoPiutangKotor)} - Titip ${formatRupiah(it.saldoTitipan)})`
            : '';
        const cicilInfo = it.sudahBayarMingguIni ? ` [Bayar minggu ini: ${formatRupiah(it.totalBayarMingguIni)}]` : '';
        const noteInfo = it.catatan ? ` (${it.catatan})` : '';
        lines.push(`${idx + 1}. ${it.namaMitra}${klasTag} — Tagih: *${formatRupiah(it.saldoPiutangSaatIni)}*${titipCutInfo}${cicilInfo}${noteInfo}`);
      });
      lines.push('');
    }

    if (lunasList.length > 0) {
      lines.push(`*SUDAH LUNAS — SALDO Rp 0 (${lunasList.length} Mitra)*`);
      lunasList.forEach((it, idx) => {
        const klasTag =
          klasifikasiFilter === 'SEMUA'
            ? ` [${it.klasifikasi === 'MUSIMAN' ? 'Musiman' : 'Mingguan'}]`
            : '';
        const lastInfo = it.pembayaranTerakhir ? ` (Bayar terakhir ${it.pembayaranTerakhir.tanggal})` : '';
        lines.push(`${idx + 1}. ${it.namaMitra}${klasTag} — *Rp 0 (LUNAS)*${lastInfo}`);
      });
      lines.push('');
    }

    lines.push(`----------------------------------------`);
    lines.push(`Total Sisa Piutang: *${formatRupiah(filteredSummaryTotals.piutang)}*`);
    if (filteredSummaryTotals.bayarMingguIni > 0) {
      lines.push(`Masuk Minggu Ini: *${formatRupiah(filteredSummaryTotals.bayarMingguIni)}*`);
    }

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    });
  };

  const getActiveFilterLabel = (): string => {
    const klasPart =
      klasifikasiFilter === 'MINGGUAN'
        ? 'Klasifikasi: Mingguan'
        : klasifikasiFilter === 'MUSIMAN'
        ? 'Klasifikasi: Musiman'
        : 'Klasifikasi: Mingguan & Musiman';
    const map: Record<typeof statusFilter, string> = {
      SEMUA: 'Semua Status',
      BELUM_LUNAS: 'Belum Lunas',
      LUNAS: 'Sudah Lunas (Rp 0)',
      BAYAR_MINGGU_INI: 'Sudah Bayar Minggu Ini',
      SUDAH_DITAGIHKAN: 'Sudah Ditagihkan Minggu Ini',
      BELUM_DITAGIHKAN: 'Belum Ditagihkan Minggu Ini',
    };
    const base = `${klasPart} · ${map[statusFilter] || 'Semua Status'}`;
    return searchQuery.trim() ? `${base} · Cari: "${searchQuery.trim()}"` : base;
  };

  const handleToggleDitagihkan = async (row: TagihanPiutangMitraLiveRow) => {
    if (togglingDitagihkanId) return;
    const nextState = !row.sudahDitagihkanMingguIni;
    setTogglingDitagihkanId(row.id);
    try {
      const updated = await api.setTagihanPiutangDitagihkan(row.id, {
        ditagihkan: nextState,
        format: 'MANUAL',
      });
      setSummary(updated);
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: err?.message || `Gagal mengubah status penagihan ${row.namaMitra}.`,
      });
    } finally {
      setTogglingDitagihkanId(null);
    }
  };

  const handleDownloadMitraRekeningKoran = async (
    row: TagihanPiutangMitraLiveRow,
    format: 'pdf' | 'jpg' | 'png'
  ) => {
    if (downloadingRkRowId) return;
    setRowRkMenuId(null);
    setDownloadingRkRowId(row.id);
    try {
      const statement = await api.getRekeningKoranMitra(row.idMitra);
      if (format === 'pdf') {
        await exportRekeningKoranToPdf(statement, profilPerusahaan, undefined, {
          printScope: 'SALDO_BERJALAN',
          includeNotaProofs: true,
        });
      } else {
        await exportRekeningKoranToImage(statement, profilPerusahaan, undefined, {
          format,
          printScope: 'SALDO_BERJALAN',
          includeNotaProofs: true,
        });
      }

      // Otomatis centang "Sudah Ditagihkan" untuk siklus minggu ini
      const updated = await api.setTagihanPiutangDitagihkan(row.id, {
        ditagihkan: true,
        format: format.toUpperCase() as 'PDF' | 'JPG' | 'PNG',
      });
      setSummary(updated);
      setFeedbackBanner({
        type: 'success',
        text: `Rekening Koran ${row.namaMitra} (${format.toUpperCase()}) berhasil diunduh dan otomatis ditandai Sudah Ditagihkan.`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: err?.message || `Gagal mengunduh Rekening Koran ${row.namaMitra}.`,
      });
    } finally {
      setDownloadingRkRowId(null);
    }
  };

  const handleDownloadRekap = async (
    format: 'pdf' | 'jpg' | 'png',
    scope: 'CURRENT' | 'SUDAH_DITAGIHKAN' = 'CURRENT'
  ) => {
    const targetList = scope === 'SUDAH_DITAGIHKAN' ? sudahDitagihkanItems : filteredItems;
    if (targetList.length === 0) {
      if (scope === 'SUDAH_DITAGIHKAN') {
        setFeedbackBanner({
          type: 'warning',
          text: 'Belum ada mitra yang dicentang Sudah Ditagihkan minggu ini.',
        });
      }
      return;
    }
    if (exportingFormat || exportingDitagihkanFormat) return;
    setExportMenuOpen(false);
    setDitagihkanMenuOpen(false);
    if (scope === 'SUDAH_DITAGIHKAN') {
      setExportingDitagihkanFormat(format);
    } else {
      setExportingFormat(format);
    }
    try {
      const isDitagihkanScope = scope === 'SUDAH_DITAGIHKAN';
      const klasTitleSuffix =
        klasifikasiFilter === 'MINGGUAN'
          ? ' (MINGGUAN)'
          : klasifikasiFilter === 'MUSIMAN'
          ? ' (MUSIMAN)'
          : '';
      const klasFilePrefix =
        klasifikasiFilter === 'MINGGUAN'
          ? 'Mingguan'
          : klasifikasiFilter === 'MUSIMAN'
          ? 'Musiman'
          : 'Mingguan_Musiman';
      const opts = {
        profilPerusahaan,
        periodeLabel: summary?.periodeMingguIniLabel || '-',
        filterLabel: isDitagihkanScope
          ? `${klasifikasiTitleText} · Khusus Mitra Sudah Ditagihkan (${targetList.length} Mitra)`
          : getActiveFilterLabel(),
        ...(isDitagihkanScope
          ? {
              customTitle: `REKAP TAGIHAN PIUTANG${klasTitleSuffix} — SUDAH DITAGIHKAN`,
              customBadgeText: 'SUDAH DITAGIHKAN DARI SISTEM',
              badgeTone: 'teal' as const,
              filePrefix: `Rekap_Tagihan_${klasFilePrefix}_Sudah_Ditagihkan`,
            }
          : {
              customTitle: `REKAP TAGIHAN PIUTANG MITRA${klasTitleSuffix}`,
              customBadgeText: klasifikasiTitleText,
              badgeTone: (klasifikasiFilter === 'MUSIMAN' ? 'violet' : 'amber') as 'amber' | 'violet',
              filePrefix: `Rekap_Tagihan_Piutang_${klasFilePrefix}`,
            }),
      };
      if (format === 'pdf') {
        const res = await exportTagihanPiutangMitraToPdf(targetList, opts);
        setFeedbackBanner({
          type: 'success',
          text: isDitagihkanScope
            ? `Rekap ${targetList.length} mitra yang Sudah Ditagihkan (PDF) berhasil diunduh (${res.fileName}).`
            : `Rekap tagihan PDF berhasil diunduh (${res.fileName}).`,
        });
      } else {
        const res = await exportTagihanPiutangMitraToImage(targetList, {
          ...opts,
          format,
        });
        setFeedbackBanner({
          type: 'success',
          text: isDitagihkanScope
            ? `Rekap ${targetList.length} mitra yang Sudah Ditagihkan (${format.toUpperCase()}) berhasil diunduh (${res.fileName}).`
            : `Rekap tagihan ${format.toUpperCase()} berhasil diunduh (${res.fileName}).`,
        });
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: err?.message || `Gagal mengunduh rekap tagihan (${format.toUpperCase()}).`,
      });
    } finally {
      setExportingFormat(null);
      setExportingDitagihkanFormat(null);
    }
  };

  const handleCopyWaSudahDitagihkan = () => {
    setDitagihkanMenuOpen(false);
    if (sudahDitagihkanItems.length === 0) {
      setFeedbackBanner({
        type: 'warning',
        text: 'Belum ada mitra yang dicentang Sudah Ditagihkan minggu ini.',
      });
      return;
    }
    const companyName = profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA';
    const totalPiutangChecked = sudahDitagihkanItems.reduce(
      (sum, it) => sum + Math.max(0, Number(it.saldoPiutangSaatIni || 0)),
      0
    );
    const lines: string[] = [
      `*REKAP TAGIHAN PIUTANG (${klasifikasiTitleText}) — SUDAH DITAGIHKAN*`,
      `${companyName}`,
      `Tanggal: ${getWIBTodayString()}`,
      `Periode: ${summary?.periodeMingguIniLabel || '-'}`,
      `Jumlah Mitra Ditagihkan: ${sudahDitagihkanItems.length} Mitra`,
      `----------------------------------------`,
    ];
    sudahDitagihkanItems.forEach((it, idx) => {
      const timeInfo = it.terakhirDitagihkanTanggal
        ? ` [✓ ${it.terakhirDitagihkanTanggal}${
            it.terakhirDitagihkanJam ? ` ${it.terakhirDitagihkanJam.slice(0, 5)}` : ''
          }${it.terakhirDitagihkanFormat && it.terakhirDitagihkanFormat !== 'MANUAL' ? ` · RK ${it.terakhirDitagihkanFormat}` : ''}]`
        : ' [✓ Ditagihkan]';
      const statusText =
        it.statusTagihan === 'LUNAS'
          ? `*Rp 0 (LUNAS)*`
          : `Tagih: *${formatRupiah(it.saldoPiutangSaatIni)}*`;
      lines.push(`${idx + 1}. ${it.namaMitra} — ${statusText}${timeInfo}`);
    });
    lines.push(`----------------------------------------`);
    lines.push(`Total Piutang Ditagihkan: *${formatRupiah(totalPiutangChecked)}*`);

    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setFeedbackBanner({
        type: 'success',
        text: `Daftar ${sudahDitagihkanItems.length} mitra yang Sudah Ditagihkan berhasil disalin untuk WhatsApp.`,
      });
    });
  };

  const lunasIds = useMemo(
    () => klasifikasiScopedItems.filter((r) => r.statusTagihan === 'LUNAS').map((r) => r.id),
    [klasifikasiScopedItems]
  );

  return (
    <div className="space-y-5 pb-10">
      {/* Top Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <CalendarClock className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  Tagihan Piutang Mitra
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                  <Repeat className="w-3 h-3" />
                  MINGGUAN
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-800/70">
                  <Sprout className="w-3 h-3" />
                  MUSIMAN
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed max-w-3xl">
                Pantau daftar tagihan piutang mitra dalam dua klasifikasi:{' '}
                <strong className="text-amber-700 dark:text-amber-300">Tagihan Mingguan</strong> (rutin setiap minggu/Senin) dan{' '}
                <strong className="text-violet-700 dark:text-violet-300">Tagihan Musiman</strong> (tagihan panen/musim). Mitra yang lunas{' '}
                <strong className="text-slate-800 dark:text-slate-200">tidak keluar otomatis</strong> hingga dikeluarkan admin.
              </p>
              {summary && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Hari ini: <strong className="text-slate-700 dark:text-slate-200">{summary.hariIniLabel}</strong></span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span>Siklus Minggu Ini: <strong className="text-slate-700 dark:text-slate-200">{summary.periodeMingguIniLabel}</strong></span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenAddModal('PICK')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Mitra ke Daftar</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenAddModal('PASTE')}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl border border-slate-700/60 transition-colors cursor-pointer"
              title="Tempel banyak nama mitra sekaligus"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Tempel Banyak Nama</span>
            </button>
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              disabled={filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:opacity-45"
              title="Salin daftar tagihan rapi untuk dikirim ke WhatsApp"
            >
              {copiedWa ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedWa ? 'Tersalin!' : 'Salin List WA'}</span>
            </button>
            {/* Tombol Khusus Download Mitra yang Sudah Dicentang (Sudah Ditagihkan dari Sistem) */}
            <div className="relative" ref={ditagihkanDropdownRef}>
              <button
                type="button"
                onClick={() => setDitagihkanMenuOpen((prev) => !prev)}
                disabled={sudahDitagihkanItems.length === 0 || Boolean(exportingDitagihkanFormat)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-45"
                title={
                  sudahDitagihkanItems.length > 0
                    ? `Unduh rekap khusus ${sudahDitagihkanItems.length} mitra yang sudah dicentang Sudah Ditagihkan dari sistem (PDF, JPG, PNG)`
                    : 'Centang atau download Rekening Koran mitra terlebih dahulu untuk mengunduh rekap Sudah Ditagihkan'
                }
              >
                {exportingDitagihkanFormat ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckSquare className="w-3.5 h-3.5" />
                )}
                <span>
                  {exportingDitagihkanFormat
                    ? `Menyiapkan ${exportingDitagihkanFormat.toUpperCase()}...`
                    : `Download Ditagihkan (${sudahDitagihkanItems.length})`}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${ditagihkanMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {ditagihkanMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/80 rounded-xl shadow-xl z-40 overflow-hidden py-1">
                  <div className="px-3 py-2 bg-teal-50/80 dark:bg-teal-950/50 border-b border-teal-100 dark:border-teal-900/70">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-200">
                      Rekap Sudah Ditagihkan ({sudahDitagihkanItems.length} Mitra)
                    </div>
                    <div className="text-[10px] text-teal-700/80 dark:text-teal-300/80 mt-0.5">
                      Hanya mitra yang sudah tercentang dari sistem
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('pdf', 'SUDAH_DITAGIHKAN')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Download PDF (.pdf)
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Laporan resmi mitra sudah ditagihkan
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('jpg', 'SUDAH_DITAGIHKAN')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Download JPG (.jpg)
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Gambar siap kirim laporan ke WhatsApp
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('png', 'SUDAH_DITAGIHKAN')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Download PNG (.png)
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        Gambar resolusi tinggi &amp; tajam
                      </div>
                    </div>
                  </button>
                  <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyWaSudahDitagihkan}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Copy className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Salin Teks WhatsApp
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Ringkasan mitra sudah ditagihkan
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={exportDropdownRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((prev) => !prev)}
                disabled={filteredItems.length === 0 || Boolean(exportingFormat)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-45"
                title="Unduh rekap tagihan hari Senin dalam format PDF, JPG, atau PNG"
              >
                {exportingFormat ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {exportingFormat ? `Menyiapkan ${exportingFormat.toUpperCase()}...` : 'Download Rekap'}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 overflow-hidden py-1">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                    Rekap Daftar Tampil ({filteredItems.length} Mitra)
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('pdf', 'CURRENT')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                      <FileText className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Download PDF (.pdf)</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Dokumen tabel rapi siap cetak A4</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('jpg', 'CURRENT')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Download JPG (.jpg)</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Gambar ringan siap kirim WhatsApp</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadRekap('png', 'CURRENT')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">Download PNG (.png)</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">Gambar tajam resolusi tinggi</div>
                    </div>
                  </button>

                  <div className="px-3 py-1.5 mt-1 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 bg-teal-50/60 dark:bg-teal-950/40 border-y border-teal-100 dark:border-teal-900/70">
                    ✓ Khusus Sudah Ditagihkan ({sudahDitagihkanItems.length})
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-2">
                    <button
                      type="button"
                      disabled={sudahDitagihkanItems.length === 0}
                      onClick={() => void handleDownloadRekap('pdf', 'SUDAH_DITAGIHKAN')}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 cursor-pointer disabled:opacity-40"
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      disabled={sudahDitagihkanItems.length === 0}
                      onClick={() => void handleDownloadRekap('jpg', 'SUDAH_DITAGIHKAN')}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/60 cursor-pointer disabled:opacity-40"
                    >
                      JPG
                    </button>
                    <button
                      type="button"
                      disabled={sudahDitagihkanItems.length === 0}
                      onClick={() => void handleDownloadRekap('png', 'SUDAH_DITAGIHKAN')}
                      className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 border border-sky-200 dark:border-sky-800/60 cursor-pointer disabled:opacity-40"
                    >
                      PNG
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              className="p-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              title="Segarkan posisi saldo piutang terbaru"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Feedback / Error Banners */}
        {feedbackBanner && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
              feedbackBanner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
                : feedbackBanner.type === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{feedbackBanner.text}</span>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-xl border bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Switcher Klasifikasi: Semua vs Mingguan vs Musiman */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          {
            id: 'SEMUA' as const,
            title: 'Semua Klasifikasi',
            subtitle: 'Gabungan Tagihan Mingguan & Musiman',
            count: klasifikasiStats.countSemua,
            saldo: klasifikasiStats.saldoSemua,
            icon: Users,
            activeClass:
              'bg-slate-900 dark:bg-slate-800 border-slate-900 dark:border-emerald-500 text-white shadow-sm',
            idleClass:
              'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600',
            badgeActive: 'bg-white/15 text-white',
            badgeIdle: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
          },
          {
            id: 'MINGGUAN' as const,
            title: 'Tagihan Mingguan',
            subtitle: 'Penagihan rutin mingguan (default)',
            count: klasifikasiStats.countMingguan,
            saldo: klasifikasiStats.saldoMingguan,
            icon: Repeat,
            activeClass:
              'bg-amber-600 dark:bg-amber-600 border-amber-700 text-white shadow-sm',
            idleClass:
              'bg-white dark:bg-slate-900 border-amber-200/80 dark:border-amber-800/60 text-slate-800 dark:text-slate-100 hover:border-amber-400',
            badgeActive: 'bg-white/20 text-white',
            badgeIdle: 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300',
          },
          {
            id: 'MUSIMAN' as const,
            title: 'Tagihan Musiman',
            subtitle: 'Penagihan tempo musim / panen',
            count: klasifikasiStats.countMusiman,
            saldo: klasifikasiStats.saldoMusiman,
            icon: Sprout,
            activeClass:
              'bg-violet-600 dark:bg-violet-600 border-violet-700 text-white shadow-sm',
            idleClass:
              'bg-white dark:bg-slate-900 border-violet-200/80 dark:border-violet-800/60 text-slate-800 dark:text-slate-100 hover:border-violet-400',
            badgeActive: 'bg-white/20 text-white',
            badgeIdle: 'bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-300',
          },
        ].map((card) => {
          const active = klasifikasiFilter === card.id;
          const IconComp = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setKlasifikasiFilter(card.id)}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                active ? card.activeClass : card.idleClass
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <IconComp className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold tracking-tight">{card.title}</span>
                </div>
                <div
                  className={`text-[11px] mt-0.5 truncate ${
                    active ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {card.subtitle}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    active ? card.badgeActive : card.badgeIdle
                  }`}
                >
                  {card.count} Mitra
                </span>
                <div
                  className={`font-mono text-xs sm:text-sm font-extrabold mt-1 tabular-nums ${
                    active ? 'text-white' : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatRupiah(card.saldo)}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {klasifikasiFilter === 'MINGGUAN'
                ? 'Daftar Tagihan Mingguan'
                : klasifikasiFilter === 'MUSIMAN'
                ? 'Daftar Tagihan Musiman'
                : 'Total Daftar Tagihan'}
            </span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {scopeMetrics.totalMitraTerdaftar}{' '}
            <span className="text-xs font-sans font-semibold text-slate-500">Mitra</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {klasifikasiFilter === 'SEMUA'
              ? `${klasifikasiStats.countMingguan} Mingguan · ${klasifikasiStats.countMusiman} Musiman`
              : klasifikasiFilter === 'MINGGUAN'
              ? 'Klasifikasi penagihan rutin mingguan'
              : 'Klasifikasi penagihan musiman / panen'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-rose-200/90 dark:border-rose-800/70 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
              Belum Lunas (Sisa Tagihan)
            </span>
            <AlertCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-extrabold text-rose-700 dark:text-rose-400 tabular-nums">
            {formatRupiah(scopeMetrics.totalSaldoPiutangTersisa)}
          </div>
          <div className="mt-1 text-[11px] text-rose-600/90 dark:text-rose-300/80 font-medium">
            {scopeMetrics.jumlahBelumLunas} mitra masih memiliki saldo piutang
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-emerald-200/90 dark:border-emerald-800/70 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Sudah Lunas (Saldo Rp 0)
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {scopeMetrics.jumlahLunas}{' '}
            <span className="text-xs font-sans font-semibold text-emerald-600/80">Mitra</span>
          </div>
          <div className="mt-1 text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
            Tetap di daftar sampai dikeluarkan admin
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-sky-200/90 dark:border-sky-800/70 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
              Bayar Masuk Minggu Ini
            </span>
            <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">
            {formatRupiah(scopeMetrics.totalBayarMingguIni)}
          </div>
          <div className="mt-1 text-[11px] text-sky-700/80 dark:text-sky-300/80">
            Dari {scopeMetrics.jumlahSudahBayarMingguIni} mitra (Senin – Minggu)
          </div>
        </div>
      </div>

      {/* Filter & Search Card + Main Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'SEMUA' as const, label: `Semua (${klasifikasiScopedItems.length})` },
              { id: 'BELUM_LUNAS' as const, label: `Belum Lunas (${scopeMetrics.jumlahBelumLunas})` },
              { id: 'LUNAS' as const, label: `Lunas · Rp 0 (${scopeMetrics.jumlahLunas})` },
              { id: 'BAYAR_MINGGU_INI' as const, label: `Bayar Minggu Ini (${scopeMetrics.jumlahSudahBayarMingguIni})` },
              {
                id: 'SUDAH_DITAGIHKAN' as const,
                label: `✓ Sudah Ditagihkan (${scopeMetrics.jumlahSudahDitagihkanMingguIni})`,
              },
              {
                id: 'BELUM_DITAGIHKAN' as const,
                label: `Belum Ditagihkan (${Math.max(
                  0,
                  klasifikasiScopedItems.length - scopeMetrics.jumlahSudahDitagihkanMingguIni
                )})`,
              },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? tab.id === 'LUNAS'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : tab.id === 'BELUM_LUNAS'
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : tab.id === 'SUDAH_DITAGIHKAN'
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : tab.id === 'BELUM_DITAGIHKAN'
                        ? 'bg-amber-600 text-white shadow-2xs'
                        : 'bg-slate-900 dark:bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama mitra, kode, telp, catatan..."
                className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {lunasIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setConfirmRemove({
                    ids: lunasIds,
                    title: `Keluarkan ${lunasIds.length} Mitra yang Sudah Lunas?`,
                    description:
                      'Hanya mitra dengan saldo piutang Rp 0 (LUNAS) yang akan dikeluarkan dari daftar tagihan Senin. Data mitra dan riwayat transaksinya tetap aman di Master Mitra.',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/70 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Keluarkan Semua yang Lunas ({lunasIds.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Memuat daftar tagihan piutang mitra...
          </div>
        ) : klasifikasiScopedItems.length === 0 ? (
          <div className="p-10 sm:p-14 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              {klasifikasiFilter === 'MUSIMAN' ? (
                <Sprout className="w-7 h-7 text-violet-500" />
              ) : (
                <CalendarClock className="w-7 h-7" />
              )}
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {klasifikasiFilter === 'MUSIMAN'
                  ? 'Belum Ada Mitra di Klasifikasi Tagihan Musiman'
                  : klasifikasiFilter === 'MINGGUAN'
                  ? 'Belum Ada Mitra di Klasifikasi Tagihan Mingguan'
                  : 'Belum Ada Mitra di Daftar Tagihan Piutang'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {klasifikasiFilter === 'MUSIMAN'
                  ? 'Tambahkan mitra baru dengan klasifikasi Tagihan Musiman atau pindahkan mitra yang sudah ada melalui tombol pindah klasifikasi.'
                  : 'Tambahkan mitra yang akan dipantau penagihannya — pilih langsung dari Master Mitra atau tempel banyak nama sekaligus.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleOpenAddModal('PICK')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {klasifikasiFilter === 'MUSIMAN'
                    ? 'Tambah ke Tagihan Musiman'
                    : klasifikasiFilter === 'MINGGUAN'
                    ? 'Tambah ke Tagihan Mingguan'
                    : 'Pilih dari Master Mitra'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenAddModal('PASTE')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-xl border border-slate-700/60 cursor-pointer"
              >
                <ClipboardList className="w-4 h-4" />
                <span>Tempel Daftar Nama Sekaligus</span>
              </button>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada mitra yang cocok dengan filter atau pencarian saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700/80 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-3.5 w-11 text-center">No</th>
                  <th className="py-3 px-3.5 min-w-[235px]">Mitra, Klasifikasi &amp; Jadwal</th>
                  <th className="py-3 px-3.5 text-right min-w-[175px]">Piutang Perlu Ditagih</th>
                  <th className="py-3 px-3.5 min-w-[190px]">Status &amp; Checklist Tagih</th>
                  <th className="py-3 px-3.5 min-w-[165px]">Pembayaran Terakhir</th>
                  <th className="py-3 px-3.5 min-w-[155px]">Catatan Penagihan</th>
                  <th className="py-3 px-3.5 text-right min-w-[275px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredItems.map((row, idx) => {
                  const isLunas = row.statusTagihan === 'LUNAS';
                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isLunas
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50/75 dark:hover:bg-emerald-950/35'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-3.5 px-3.5 text-center font-mono font-semibold text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>

                      {/* Mitra info */}
                      <td className="py-3.5 px-3.5">
                        <div className="flex items-start gap-2.5">
                          <KaryawanAvatar nama={row.namaMitra} fotoUrl={row.fotoMitra} size="sm" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-[13px]">
                                {row.namaMitra}
                              </span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {row.kodeMitra}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  row.klasifikasi === 'MUSIMAN'
                                    ? 'bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300'
                                    : 'bg-amber-100/90 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                }`}
                              >
                                {row.klasifikasi === 'MUSIMAN' ? (
                                  <>
                                    <Sprout className="w-2.5 h-2.5" />
                                    <span>MUSIMAN</span>
                                  </>
                                ) : (
                                  <>
                                    <Repeat className="w-2.5 h-2.5" />
                                    <span>MINGGUAN · {row.hariTagihan}</span>
                                  </>
                                )}
                              </span>
                              {row.klasifikasi === 'MUSIMAN' &&
                                row.hariTagihan &&
                                row.hariTagihan !== 'MUSIMAN' && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    {row.hariTagihan}
                                  </span>
                                )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>{getRoleMitraLabel(row.roleMitra)}</span>
                              {row.telepon && row.telepon !== '-' && (
                                <span className="inline-flex items-center gap-0.5 font-mono">
                                  <Phone className="w-3 h-3" />
                                  {row.telepon}
                                </span>
                              )}
                              {row.alamat && row.alamat !== '-' && (
                                <span className="inline-flex items-center gap-0.5 truncate max-w-[200px]">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{row.alamat}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Saldo Piutang Perlu Ditagih (Net = Piutang Kotor - Titipan) */}
                      <td className="py-3.5 px-3.5 text-right align-top">
                        <div
                          className={`font-mono font-extrabold text-sm tabular-nums ${
                            isLunas
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {formatRupiah(row.saldoPiutangSaatIni)}
                        </div>
                        {row.saldoTitipan > 0 && row.saldoPiutangKotor > 0 ? (
                          <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300 font-mono">
                            Piutang {formatRupiah(row.saldoPiutangKotor)} − Titip {formatRupiah(row.saldoTitipan)}
                          </div>
                        ) : (
                          !isLunas &&
                          (row.kasbonBarang > 0 || row.kasbonUang > 0) && (
                            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              {row.kasbonBarang > 0 && <span>Brg: {formatRupiah(row.kasbonBarang)}</span>}
                              {row.kasbonBarang > 0 && row.kasbonUang > 0 && <span> · </span>}
                              {row.kasbonUang > 0 && <span>Uang: {formatRupiah(row.kasbonUang)}</span>}
                            </div>
                          )
                        )}
                        {row.saldoTitipan > 0 && row.saldoPiutangKotor === 0 && (
                          <div className="mt-0.5 text-[10px] text-violet-700 dark:text-violet-300 font-medium">
                            Titipan di PT: {formatRupiah(row.saldoTitipan)}
                          </div>
                        )}
                      </td>

                      {/* Status & Checklist Sudah Ditagihkan */}
                      <td className="py-3.5 px-3.5 align-top">
                        <div className="space-y-1.5">
                          {isLunas ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border border-emerald-300/80 dark:border-emerald-700/70">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                LUNAS
                              </span>
                              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                                Saldo piutang sudah Rp 0
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800/70">
                                <AlertCircle className="w-3.5 h-3.5" />
                                BELUM LUNAS
                              </span>
                              {row.sudahBayarMingguIni && (
                                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                  ✓ Bayar minggu ini: {formatRupiah(row.totalBayarMingguIni)}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Checklist Sudah Ditagihkan (otomatis tercentang saat download RK) */}
                          <button
                            type="button"
                            onClick={() => void handleToggleDitagihkan(row)}
                            disabled={togglingDitagihkanId === row.id}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              row.sudahDitagihkanMingguIni
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-200 border-teal-300 dark:border-teal-700/80 hover:bg-teal-100 dark:hover:bg-teal-900/60'
                                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
                            }`}
                            title={
                              row.sudahDitagihkanMingguIni
                                ? 'Sudah ditagihkan minggu ini (klik untuk batal centang)'
                                : 'Tandai manual sudah ditagihkan (atau otomatis tercentang saat Download RK)'
                            }
                          >
                            {togglingDitagihkanId === row.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : row.sudahDitagihkanMingguIni ? (
                              <CheckSquare className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>
                              {row.sudahDitagihkanMingguIni ? 'Sudah Ditagihkan' : 'Belum Ditagihkan'}
                            </span>
                          </button>

                          {row.sudahDitagihkanMingguIni && row.terakhirDitagihkanTanggal && (
                            <div className="text-[10px] font-mono text-teal-700/85 dark:text-teal-300/80">
                              {row.terakhirDitagihkanTanggal}
                              {row.terakhirDitagihkanJam ? ` · ${row.terakhirDitagihkanJam.slice(0, 5)}` : ''}
                              {row.terakhirDitagihkanFormat && row.terakhirDitagihkanFormat !== 'MANUAL'
                                ? ` · RK ${row.terakhirDitagihkanFormat}`
                                : ''}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Pembayaran Terakhir */}
                      <td className="py-3.5 px-3.5 align-top">
                        {row.pembayaranTerakhir ? (
                          <div className="space-y-0.5">
                            <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              +{formatRupiah(row.pembayaranTerakhir.nominal)}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {row.pembayaranTerakhir.tanggal}
                              {row.pembayaranTerakhir.jam ? ` · ${row.pembayaranTerakhir.jam}` : ''}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500">
                              {formatMetodeBayarTagihan(
                                row.pembayaranTerakhir.metode,
                                row.pembayaranTerakhir.rekeningTujuan
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                            Belum ada pembayaran
                          </span>
                        )}
                      </td>

                      {/* Catatan */}
                      <td className="py-3.5 px-3.5 align-top">
                        <div className="space-y-1">
                          {row.nominalTargetMingguan > 0 && (
                            <div className="text-[10px] font-mono font-semibold text-sky-700 dark:text-sky-300">
                              {row.klasifikasi === 'MUSIMAN' ? 'Target Musiman' : 'Target/Minggu'}:{' '}
                              {formatRupiah(row.nominalTargetMingguan)}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                            {row.catatan || <span className="text-slate-400 italic">-</span>}
                          </div>
                        </div>
                      </td>

                      {/* Aksi */}
                      <td className="py-3.5 px-3.5 align-top">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {!isLunas && (
                            <button
                              type="button"
                              onClick={() => onNavigateToBayarBon(row.idMitra)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                              title="Input pembayaran / pelunasan bon mitra ini"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Bayar Bon</span>
                            </button>
                          )}

                          {/* Direct Download Rekening Koran (PDF / JPG / PNG) -> Auto Checklist Sudah Ditagihkan */}
                          <div className="relative" data-rk-dropdown="true">
                            <button
                              type="button"
                              onClick={() =>
                                setRowRkMenuId((prev) => (prev === row.id ? null : row.id))
                              }
                              disabled={downloadingRkRowId === row.id}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shadow-2xs disabled:opacity-50 ${
                                row.sudahDitagihkanMingguIni
                                  ? 'bg-teal-600 hover:bg-teal-700 text-white'
                                  : 'bg-sky-600 hover:bg-sky-700 text-white'
                              }`}
                              title="Download langsung Rekening Koran mitra (PDF/JPG/PNG) & otomatis centang Sudah Ditagihkan"
                            >
                              {downloadingRkRowId === row.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              <span>
                                {downloadingRkRowId === row.id ? 'Unduh...' : 'Download RK'}
                              </span>
                              <ChevronDown className="w-3 h-3" />
                            </button>

                            {rowRkMenuId === row.id && (
                              <div
                                className={`absolute right-0 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 overflow-hidden py-1 ${
                                  idx >= filteredItems.length - 2 && filteredItems.length > 2
                                    ? 'bottom-full mb-1.5'
                                    : 'top-full mt-1.5'
                                }`}
                              >
                                <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800">
                                  Download RK &amp; Centang Tagih
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadMitraRekeningKoran(row, 'pdf')}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                  <span>Rekening Koran PDF</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadMitraRekeningKoran(row, 'jpg')}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  <span>Rekening Koran JPG (WA)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadMitraRekeningKoran(row, 'png')}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                >
                                  <ImageIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                  <span>Rekening Koran PNG</span>
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenStatement(row.idMitra)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                            title="Buka halaman detail Rekening Koran Mitra"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Buka RK</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleQuickSwitchKlasifikasi(row)}
                            disabled={switchingKlasifikasiId === row.id}
                            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              row.klasifikasi === 'MUSIMAN'
                                ? 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                                : 'bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800/70'
                            }`}
                            title={
                              row.klasifikasi === 'MUSIMAN'
                                ? 'Pindahkan ke klasifikasi Tagihan Mingguan'
                                : 'Pindahkan ke klasifikasi Tagihan Musiman'
                            }
                          >
                            {switchingKlasifikasiId === row.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <ArrowLeftRight className="w-3 h-3" />
                            )}
                            <span>{row.klasifikasi === 'MUSIMAN' ? 'Ke Mingguan' : 'Ke Musiman'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(row)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                            title="Edit klasifikasi, catatan, atau jadwal tagihan"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmRemove({
                                ids: [row.id],
                                title: `Keluarkan ${row.namaMitra} dari Daftar Tagihan?`,
                                description: isLunas
                                  ? `Saldo piutang ${row.namaMitra} sudah Rp 0 (LUNAS). Mengeluarkan dari daftar tagihan hanya menghapusnya dari jadwal tagihan Senin, tidak menghapus data mitra atau riwayat transaksinya.`
                                  : `${row.namaMitra} masih memiliki saldo piutang ${formatRupiah(
                                      row.saldoPiutangSaatIni
                                    )}. Yakin ingin mengeluarkannya dari daftar tagihan Senin? (Saldo piutang di sistem tetap aman dan tidak terhapus.)`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/70 text-[11px] font-semibold transition-colors cursor-pointer"
                            title="Keluarkan mitra dari daftar tagihan (hanya admin)"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Keluarkan</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <td colSpan={2} className="py-3 px-3.5 text-right">
                    TOTAL ({filteredItems.length} MITRA DITAMPILKAN) :
                  </td>
                  <td className="py-3 px-3.5 text-right font-mono text-sm text-rose-700 dark:text-rose-400 tabular-nums">
                    {formatRupiah(filteredSummaryTotals.piutang)}
                  </td>
                  <td colSpan={2} className="py-3 px-3.5 text-xs text-emerald-700 dark:text-emerald-400">
                    Bayar Minggu Ini: <span className="font-mono">{formatRupiah(filteredSummaryTotals.bayarMingguIni)}</span>
                  </td>
                  <td colSpan={2} className="py-3 px-3.5 text-right text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    {filteredItems.filter((r) => r.statusTagihan === 'LUNAS').length} Lunas ·{' '}
                    {filteredItems.filter((r) => r.statusTagihan === 'BELUM_LUNAS').length} Belum Lunas
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Info Note */}
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Cara Kerja Otomatis:</strong> Setiap kali kasir mencatat pelunasan di menu{' '}
          <strong>Pelunasan Bon Mitra</strong> atau <strong>Kliring Silang</strong>, saldo piutang mitra pada daftar ini langsung turun otomatis. Jika sudah menyentuh{' '}
          <strong>Rp 0</strong>, baris akan berubah hijau dengan keterangan <strong>LUNAS</strong> dan <strong>tidak pernah terhapus otomatis</strong> sampai admin menekan tombol <strong>Keluarkan</strong>.
        </p>
      </div>

      {/* MODAL 1: TAMBAH MITRA KE DAFTAR TAGIHAN */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Tambah Mitra ke Daftar Tagihan Piutang
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih dari Master Mitra atau tempel banyak nama sekaligus untuk jadwal tagihan rutin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="px-5 pt-3.5 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <button
                type="button"
                onClick={() => setAddMode('PICK')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  addMode === 'PICK'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                1. Pilih dari Master Mitra ({selectedMitraIds.length} dipilih)
              </button>
              <button
                type="button"
                onClick={() => setAddMode('PASTE')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  addMode === 'PASTE'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                2. Tempel Banyak Nama Sekaligus
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Klasifikasi Tagihan Selector */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Klasifikasi Tagihan Piutang
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectAddKlasifikasi('MINGGUAN')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      addKlasifikasi === 'MINGGUAN'
                        ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-500 text-amber-900 dark:text-amber-200 ring-1 ring-amber-500/40'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Repeat className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Tagihan Mingguan</span>
                    </div>
                    <div className="text-[10px] opacity-75 mt-0.5">Jadwal rutin mingguan (Senin)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectAddKlasifikasi('MUSIMAN')}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      addKlasifikasi === 'MUSIMAN'
                        ? 'bg-violet-50 dark:bg-violet-950/60 border-violet-500 text-violet-900 dark:text-violet-200 ring-1 ring-violet-500/40'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Sprout className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                      <span>Tagihan Musiman</span>
                    </div>
                    <div className="text-[10px] opacity-75 mt-0.5">Tempo musim panen / akhir musim</div>
                  </button>
                </div>
              </div>

              {/* Shared Schedule & Default Note */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {addKlasifikasi === 'MUSIMAN' ? 'Waktu Penagihan Musiman' : 'Jadwal Hari Tagihan'}
                  </label>
                  <select
                    value={addHariTagihan}
                    onChange={(e) => setAddHariTagihan(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    {addKlasifikasi === 'MUSIMAN'
                      ? MUSIMAN_JADWAL_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))
                      : HARI_OPTIONS.map((h) => (
                          <option key={h} value={h}>
                            Setiap Hari {h}
                          </option>
                        ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Catatan Default (Opsional)
                  </label>
                  <input
                    type="text"
                    value={addDefaultCatatan}
                    onChange={(e) => setAddDefaultCatatan(e.target.value)}
                    placeholder={
                      addKlasifikasi === 'MUSIMAN'
                        ? 'Contoh: Tagih saat panen kopi / musim kemarau'
                        : 'Contoh: Tagihan rutin Senin pagi / wilayah selatan'
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {addMode === 'PICK' ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={pickSearch}
                        onChange={(e) => setPickSearch(e.target.value)}
                        placeholder="Cari nama atau kode mitra..."
                        className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2">
                      <input
                        type="checkbox"
                        checked={pickOnlyPiutang}
                        onChange={(e) => setPickOnlyPiutang(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Hanya yang punya piutang</span>
                    </label>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-700/80 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                    {candidateMitraList.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        Tidak ada mitra ditemukan. Coba matikan filter &quot;Hanya yang punya piutang&quot;.
                      </div>
                    ) : (
                      candidateMitraList.map((m) => {
                        const already = existingMitraIdSet.has(m.id);
                        const checked = selectedMitraIds.includes(m.id);
                        const kotor = Math.max(0, Math.round(Number(m.totalBonMitra || 0)));
                        const titip = Math.max(0, Math.round(Number(m.totalHutangTitipPanen || 0)));
                        const saldo = getPiutangDitagih(m);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={already}
                            onClick={() => togglePickMitra(m.id)}
                            className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                              already
                                ? 'bg-slate-50/70 dark:bg-slate-800/30 opacity-60 cursor-not-allowed'
                                : checked
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 cursor-pointer'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked || already}
                                disabled={already}
                                readOnly
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {m.nama}{' '}
                                  <span className="font-mono font-normal text-[10px] text-slate-500">
                                    ({m.kode})
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {m.alamat && m.alamat !== '-' ? m.alamat : getRoleMitraLabel(m.role)}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              {already ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                  Sudah di Daftar
                                </span>
                              ) : (
                                <>
                                  <div
                                    className={`font-mono text-xs font-bold ${
                                      saldo > 0
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {formatRupiah(saldo)}
                                  </div>
                                  {titip > 0 && kotor > 0 && (
                                    <div className="font-mono text-[10px] text-amber-700 dark:text-amber-300">
                                      Kotor {formatRupiah(kotor)} − Titip {formatRupiah(titip)}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Tempel Daftar Nama Mitra (1 nama per baris atau dipisah koma)
                    </label>
                    <textarea
                      rows={6}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={'Contoh:\n1. Budi Santoso\n2. Ahmad Yani\n3. Hendra Wijaya'}
                      className="w-full px-3 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={createMissingMitra}
                      onChange={(e) => setCreateMissingMitra(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>Jika nama belum ada di Master Mitra, buatkan otomatis sebagai Pelanggan baru</span>
                  </label>

                  {parsedPastePreview.length > 0 && (
                    <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 space-y-2 max-h-44 overflow-y-auto">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        Pratinjau Pencocokan ({parsedPastePreview.length} nama):
                      </div>
                      <div className="space-y-1">
                        {parsedPastePreview.map((p, i) => (
                          <div key={`${p.rawName}-${i}`} className="flex items-center justify-between text-[11px] gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {i + 1}. {p.rawName}
                            </span>
                            {p.alreadyInList ? (
                              <span className="text-slate-500 shrink-0">Sudah di daftar</span>
                            ) : p.matched ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">
                                Cocok: {p.matched.nama} ({formatRupiah(getPiutangDitagih(p.matched))})
                              </span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-400 font-medium shrink-0">
                                {createMissingMitra ? 'Akan dibuat mitra baru' : 'Belum ada di Master Mitra'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmitAdd}
                disabled={
                  submittingAdd ||
                  (addMode === 'PICK' ? selectedMitraIds.length === 0 : parsedPastePreview.length === 0)
                }
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {submittingAdd
                  ? 'Menyimpan...'
                  : addMode === 'PICK'
                  ? `Masukkan ${selectedMitraIds.length} Mitra ke Daftar`
                  : `Proses ${parsedPastePreview.length} Nama`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT CATATAN & JADWAL */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Edit Tagihan — {editingRow.namaMitra}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Klasifikasi Tagihan
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectEditKlasifikasi('MINGGUAN')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      editKlasifikasi === 'MINGGUAN'
                        ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-500 text-amber-900 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Mingguan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectEditKlasifikasi('MUSIMAN')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      editKlasifikasi === 'MUSIMAN'
                        ? 'bg-violet-100 dark:bg-violet-950/70 border-violet-500 text-violet-900 dark:text-violet-200'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    <span>Musiman</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {editKlasifikasi === 'MUSIMAN' ? 'Waktu Penagihan Musiman' : 'Jadwal Hari Tagihan'}
                </label>
                <select
                  value={editHari}
                  onChange={(e) => setEditHari(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                >
                  {editKlasifikasi === 'MUSIMAN'
                    ? MUSIMAN_JADWAL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))
                    : HARI_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          Setiap Hari {h}
                        </option>
                      ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {editKlasifikasi === 'MUSIMAN'
                    ? 'Target Pembayaran Musiman (Rp — Opsional)'
                    : 'Target Cicilan per Minggu (Rp — Opsional)'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editTargetMingguan}
                  onChange={(e) => setEditTargetMingguan(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Contoh: 500000"
                  className="w-full px-3 py-2 font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Catatan Penagihan Admin
                </label>
                <textarea
                  rows={3}
                  value={editCatatan}
                  onChange={(e) => setEditCatatan(e.target.value)}
                  placeholder={
                    editKlasifikasi === 'MUSIMAN'
                      ? 'Misal: Lunas saat panen raya bulan depan / potong hasil bumi'
                      : 'Misal: Janji transfer Senin siang / titip tagihan via supir'
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSubmitEdit}
                disabled={submittingEdit}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {submittingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: KONFIRMASI KELUARKAN DARI DAFTAR (KHUSUS ADMIN) */}
      {confirmRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/70 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {confirmRemove.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {confirmRemove.description}
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveExecute}
                disabled={submittingRemove}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
              >
                {submittingRemove ? 'Mengeluarkan...' : 'Ya, Keluarkan dari Daftar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
