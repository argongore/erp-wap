import React, { useState } from 'react';
import {
  Building2,
  Plus,
  CheckCircle2,
  AlertCircle,
  Info,
  Landmark,
  Edit2,
  Wallet,
  Layers,
  ArrowRightLeft,
  ShieldCheck,
  Building,
  HelpCircle,
  Trash2,
  RefreshCw,
  TrendingUp,
  FileText,
  UserCheck,
  Eye,
  FileDown,
  History,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  BookOpenCheck,
} from 'lucide-react';
import {
  Rekening,
  KategoriRekening,
  Mitra,
  Karyawan,
  RiwayatUbahSaldoItem,
} from '../../server/types.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { api } from '../../api/client.ts';
import { ReceiptData } from '../common/PrintReceiptModal.tsx';
import { ModalTransaksiAnakPerusahaan } from '../common/ModalTransaksiAnakPerusahaan.tsx';
import { ModalTransaksiRekeningTitip } from '../common/ModalTransaksiRekeningTitip.tsx';
import { ModalAuditRekeningTitip } from '../common/ModalAuditRekeningTitip.tsx';
import {
  ModalAuditMutasiRekening,
  type AuditMutasiTarget,
} from '../common/ModalAuditMutasiRekening.tsx';
import { ModalTutupBukuRekening } from '../common/ModalTutupBukuRekening.tsx';
import { exportRekeningTitipToPdf } from '../../utils/exportRekeningTitip.ts';

interface Props {
  rekeningList: Rekening[];
  mitraList?: Mitra[];
  onRefresh: () => void;
  onOpenStatement?: (idMitra: string) => void;
  onSuccessReceipt?: (receipt: ReceiptData) => void;
}

type TabKategori =
  | 'ALL'
  | 'PERUSAHAAN'
  | 'REKENING_TITIP'
  | 'ANAK_PERUSAHAAN'
  | 'OPERASIONAL_DIVISI'
  | 'VIRTUAL_SISTEM';

export const MasterRekeningView: React.FC<Props> = ({
  rekeningList,
  mitraList = [],
  onRefresh,
  onOpenStatement,
  onSuccessReceipt,
}) => {
  const [activeTab, setActiveTab] = useState<TabKategori>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRekening, setEditingRekening] = useState<Rekening | null>(null);
  const [anakPerusahaanModalKode, setAnakPerusahaanModalKode] = useState<string | null>(null);
  const [rekeningTitipModalKode, setRekeningTitipModalKode] = useState<string | null>(null);
  const [auditRekeningTitipKode, setAuditRekeningTitipKode] = useState<string | null>(null);
  const [auditMutasiTarget, setAuditMutasiTarget] = useState<AuditMutasiTarget | null>(null);
  const [showTutupBukuModal, setShowTutupBukuModal] = useState(false);
  const [downloadingTitipKode, setDownloadingTitipKode] = useState<string | null>(null);
  const [karyawanList, setKaryawanList] = useState<Karyawan[]>([]);

  // Audit Riwayat Perubahan Saldo Rekening
  const [riwayatSaldoList, setRiwayatSaldoList] = useState<RiwayatUbahSaldoItem[]>([]);
  const [oldestAuditLogTanggal, setOldestAuditLogTanggal] = useState<string | undefined>(undefined);
  const [loadingRiwayatSaldo, setLoadingRiwayatSaldo] = useState<boolean>(false);
  const [riwayatFilterKode, setRiwayatFilterKode] = useState<string>('ALL');
  const [riwayatFilterArah, setRiwayatFilterArah] = useState<'ALL' | 'NAIK' | 'TURUN'>('ALL');
  const [riwayatSearch, setRiwayatSearch] = useState<string>('');

  const loadRiwayatUbahSaldo = React.useCallback(async () => {
    setLoadingRiwayatSaldo(true);
    try {
      const res = await api.getRiwayatUbahSaldo();
      setRiwayatSaldoList(Array.isArray(res?.items) ? res.items : []);
      setOldestAuditLogTanggal(res?.summary?.oldestRiwayatTanggal || res?.summary?.oldestAuditLogTanggal);
    } catch {
      // keep existing state
    } finally {
      setLoadingRiwayatSaldo(false);
    }
  }, []);

  React.useEffect(() => {
    loadRiwayatUbahSaldo();
  }, [loadRiwayatUbahSaldo, rekeningList]);

  React.useEffect(() => {
    let cancelled = false;
    api
      .getKaryawan()
      .then((res) => {
        if (!cancelled && Array.isArray(res)) setKaryawanList(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [rekeningList.length]);

  // Dedicated Update Saldo Modal
  const [showSaldoModal, setShowSaldoModal] = useState(false);
  const [selectedRekeningForSaldo, setSelectedRekeningForSaldo] = useState<Rekening | null>(null);
  const [formSaldoBaru, setFormSaldoBaru] = useState<string>('');
  const [formUpdateSaldoAwal, setFormUpdateSaldoAwal] = useState<boolean>(true);
  const [formAlasanSaldo, setFormAlasanSaldo] = useState<string>('');

  const riwayatCountByKode = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const item of riwayatSaldoList) {
      const k = String(item.kodeRekening || '').toUpperCase();
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [riwayatSaldoList]);

  const filteredRiwayatSaldo = React.useMemo(() => {
    const q = riwayatSearch.trim().toLowerCase();
    return riwayatSaldoList.filter((item) => {
      if (riwayatFilterKode !== 'ALL' && item.kodeRekening !== riwayatFilterKode) return false;
      if (riwayatFilterArah === 'NAIK' && item.selisih <= 0) return false;
      if (riwayatFilterArah === 'TURUN' && item.selisih >= 0) return false;
      if (!q) return true;
      return (
        (item.kodeRekening || '').toLowerCase().includes(q) ||
        (item.namaRekening || '').toLowerCase().includes(q) ||
        (item.alasan || '').toLowerCase().includes(q) ||
        (item.detail || '').toLowerCase().includes(q) ||
        (item.tanggal || '').toLowerCase().includes(q) ||
        (item.user || '').toLowerCase().includes(q)
      );
    });
  }, [riwayatSaldoList, riwayatFilterKode, riwayatFilterArah, riwayatSearch]);

  const filteredRiwayatStats = React.useMemo(() => {
    let countNaik = 0;
    let totalNaik = 0;
    let countTurun = 0;
    let totalTurun = 0;
    let netSelisih = 0;
    for (const it of filteredRiwayatSaldo) {
      netSelisih += it.selisih;
      if (it.selisih > 0) {
        countNaik += 1;
        totalNaik += it.selisih;
      } else if (it.selisih < 0) {
        countTurun += 1;
        totalTurun += Math.abs(it.selisih);
      }
    }
    return {
      totalCount: filteredRiwayatSaldo.length,
      countNaik,
      totalNaik,
      countTurun,
      totalTurun,
      netSelisih,
    };
  }, [filteredRiwayatSaldo]);

  const recentForSelectedSaldoModal = React.useMemo(() => {
    if (!selectedRekeningForSaldo) return [];
    const target = selectedRekeningForSaldo.kode.toUpperCase();
    return riwayatSaldoList.filter((r) => r.kodeRekening === target).slice(0, 3);
  }, [riwayatSaldoList, selectedRekeningForSaldo]);

  const jumpToRiwayatSaldo = (kode: string = 'ALL') => {
    setRiwayatFilterKode(kode);
    setTimeout(() => {
      const el = document.getElementById('audit-riwayat-ubah-saldo');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleExportRiwayatCsv = () => {
    if (filteredRiwayatSaldo.length === 0) return;
    const headers = [
      'Tanggal',
      'Jam',
      'Kode Rekening',
      'Nama Rekening',
      'Saldo Sebelum',
      'Saldo Sesudah',
      'Selisih',
      'Saldo Awal Sebelum',
      'Saldo Awal Sesudah',
      'Sumber',
      'Alasan / Catatan',
      'User',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRiwayatSaldo.map((r) =>
      [
        r.tanggal,
        r.jam,
        r.kodeRekening,
        r.namaRekening,
        r.saldoSebelum ?? '',
        r.saldoSesudah ?? '',
        r.selisih,
        r.saldoAwalSebelum ?? '',
        r.saldoAwalSesudah ?? '',
        r.sumber,
        r.alasan,
        r.user,
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-ubah-saldo-${riwayatFilterKode.toLowerCase()}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Reset Clean Data Modal
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [isResettingClean, setIsResettingClean] = useState(false);

  // Add / Edit Form State
  const [formKode, setFormKode] = useState('');
  const [formNama, setFormNama] = useState('');
  const [formAtasNama, setFormAtasNama] = useState('PT Wijaya Agro');
  const [formNomor, setFormNomor] = useState('');
  const [formSaldoAwal, setFormSaldoAwal] = useState('');
  const [formSaldoSaatIni, setFormSaldoSaatIni] = useState('');
  const [formAlasanPenyesuaian, setFormAlasanPenyesuaian] = useState('');
  const [formKeterangan, setFormKeterangan] = useState('');
  const [formKategori, setFormKategori] = useState<KategoriRekening>('PERUSAHAAN');
  const [formIndukPenyimpan, setFormIndukPenyimpan] = useState('KAS01');
  const [formIdKaryawanTerkait, setFormIdKaryawanTerkait] = useState('');
  const [formBolehMinus, setFormBolehMinus] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Helper classification
  const getKategori = (r: Rekening): KategoriRekening => {
    if (r.isRekeningTitip || r.kategori === 'REKENING_TITIP') {
      return 'REKENING_TITIP';
    }
    if (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO') {
      return 'ANAK_PERUSAHAAN';
    }
    if (r.isVirtual || r.kategori === 'VIRTUAL_SISTEM' || r.kode === 'BER01') {
      return 'VIRTUAL_SISTEM';
    }
    if (r.kategori) return r.kategori;
    if (r.kode === 'BON01' || r.kode === 'TIT01' || r.kode === 'SINKRON') return 'VIRTUAL_SISTEM';
    if (r.kode.startsWith('REK-') || r.kode.startsWith('DIV-')) return 'OPERASIONAL_DIVISI';
    return 'PERUSAHAAN';
  };

  const rekeningPerusahaanList = rekeningList.filter((r) => getKategori(r) === 'PERUSAHAAN');
  const rekeningTitipList = rekeningList.filter((r) => getKategori(r) === 'REKENING_TITIP');
  const rekeningAnakPerusahaanList = rekeningList.filter((r) => getKategori(r) === 'ANAK_PERUSAHAAN');
  const rekeningOperasionalList = rekeningList.filter((r) => getKategori(r) === 'OPERASIONAL_DIVISI');
  const rekeningVirtualList = rekeningList.filter((r) => getKategori(r) === 'VIRTUAL_SISTEM');

  // Filtered List based on active tab
  const displayedList = rekeningList.filter((r) => {
    if (activeTab === 'ALL') return true;
    return getKategori(r) === activeTab;
  });

  // Totals
  const totalDanaFisikPerusahaan = rekeningPerusahaanList
    .filter((r) => r.status === 'AKTIF')
    .reduce((sum, r) => sum + r.saldoSaatIni, 0);

  const totalSaldoRekeningTitip = rekeningTitipList
    .filter((r) => r.status === 'AKTIF')
    .reduce((sum, r) => sum + r.saldoSaatIni, 0);

  const totalSaldoAnakPerusahaan = rekeningAnakPerusahaanList
    .filter((r) => r.status === 'AKTIF')
    .reduce((sum, r) => sum + r.saldoSaatIni, 0);

  const totalBukuOperasionalDivisi = rekeningOperasionalList
    .filter((r) => r.status === 'AKTIF')
    .reduce((sum, r) => sum + r.saldoSaatIni, 0);

  const totalPiutangBon = rekeningList.find((r) => r.kode === 'BON01')?.saldoSaatIni || 0;
  const totalTitipanHasilBumi = rekeningList.find((r) => r.kode === 'TIT01')?.saldoSaatIni || 0;
  const totalSinkronPotongBon = rekeningList.find((r) => r.kode === 'SINKRON')?.saldoSaatIni || 0;

  const formatInputRibuan = (val: string | number): string => {
    const str = String(val ?? '').trim();
    if (!str) return '';
    if (str === '-') return '-';
    const isNegative = str.startsWith('-');
    const digits = str.replace(/[^0-9]/g, '');
    if (!digits) return isNegative ? '-' : '';
    const num = Number(digits);
    if (!Number.isFinite(num)) return '';
    return (isNegative ? '-' : '') + num.toLocaleString('id-ID');
  };

  const parseInputNominal = (val: string): number => {
    const str = String(val ?? '').trim();
    if (!str || str === '-') return 0;
    const isNegative = str.startsWith('-');
    const digits = str.replace(/[^0-9]/g, '');
    if (!digits) return 0;
    return Number(digits) * (isNegative ? -1 : 1);
  };

  const editableSaldoRekeningList = rekeningList.filter(
    (r) => !r.isVirtual && r.kode !== 'BON01' && r.kode !== 'TIT01' && r.kode !== 'SINKRON'
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (formKategori === 'REKENING_TITIP' && !formIdKaryawanTerkait) {
      setErrorMsg('Pilih Karyawan yang dipercaya memegang Rekening Titip Uang');
      return;
    }
    setSubmitting(true);
    try {
      const parsedAwal = parseInputNominal(formSaldoAwal);
      await api.createRekening({
        kode: formKode.toUpperCase().trim(),
        nama: formNama.trim(),
        atasNama: formAtasNama.trim(),
        nomorRekening: formNomor.trim(),
        saldoAwal: parsedAwal,
        keterangan: formKeterangan.trim(),
        kategori: formKategori,
        isRekeningTitip: formKategori === 'REKENING_TITIP',
        isAnakPerusahaan: formKategori === 'ANAK_PERUSAHAAN',
        idKaryawanTerkait: formKategori === 'REKENING_TITIP' ? formIdKaryawanTerkait : undefined,
        rekeningIndukPenyimpan: formKategori === 'OPERASIONAL_DIVISI' ? formIndukPenyimpan : undefined,
      } as any);

      setSuccessMsg(`Rekening ${formKode.toUpperCase()} berhasil ditambahkan`);
      setShowAddModal(false);
      setFormKode('');
      setFormNama('');
      setFormNomor('');
      setFormSaldoAwal('');
      setFormKeterangan('');
      setFormKategori('PERUSAHAAN');
      setFormIdKaryawanTerkait('');
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal menambahkan rekening');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRekening) return;
    setErrorMsg('');
    setSuccessMsg('');
    if (formKategori === 'REKENING_TITIP' && !formIdKaryawanTerkait) {
      setErrorMsg('Pilih Karyawan yang dipercaya memegang Rekening Titip Uang');
      return;
    }
    setSubmitting(true);
    try {
      const numSaldoSaatIni = parseInputNominal(formSaldoSaatIni);
      const numSaldoAwal = parseInputNominal(formSaldoAwal);

      await api.updateRekening(editingRekening.kode, {
        nama: formNama.trim(),
        atasNama: formAtasNama.trim(),
        nomorRekening: formNomor.trim(),
        status: editingRekening.status,
        keterangan: formKeterangan.trim(),
        kategori: formKategori,
        isRekeningTitip: formKategori === 'REKENING_TITIP',
        isAnakPerusahaan: formKategori === 'ANAK_PERUSAHAAN',
        idKaryawanTerkait: formKategori === 'REKENING_TITIP' ? formIdKaryawanTerkait : undefined,
        rekeningIndukPenyimpan: formKategori === 'OPERASIONAL_DIVISI' ? formIndukPenyimpan : undefined,
        bolehMinus:
          editingRekening.isVirtual || formKategori === 'REKENING_TITIP' ? false : formBolehMinus,
        saldoSaatIni: numSaldoSaatIni,
        saldoAwal: numSaldoAwal,
        alasanPenyesuaian: formAlasanPenyesuaian.trim() || undefined,
      } as any);

      setSuccessMsg(`Rekening ${editingRekening.kode} berhasil diperbarui (Saldo: ${formatRupiah(numSaldoSaatIni)})`);
      setEditingRekening(null);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memperbarui rekening');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (rek: Rekening) => {
    setEditingRekening(rek);
    setFormNama(rek.nama);
    setFormAtasNama(rek.atasNama);
    setFormNomor(rek.nomorRekening);
    setFormSaldoAwal(formatInputRibuan(rek.saldoAwal));
    setFormSaldoSaatIni(formatInputRibuan(rek.saldoSaatIni));
    setFormAlasanPenyesuaian('');
    setFormKeterangan(rek.keterangan || '');
    setFormKategori(getKategori(rek));
    setFormIndukPenyimpan(rek.rekeningIndukPenyimpan || 'KAS01');
    setFormIdKaryawanTerkait(rek.idKaryawanTerkait || '');
    setFormBolehMinus(Boolean(rek.bolehMinus));
    setErrorMsg('');
    setSuccessMsg('');
  };

  const openUpdateSaldoModal = (rek?: Rekening) => {
    const fallback =
      displayedList.find((r) => !r.isVirtual && r.kode !== 'BON01' && r.kode !== 'TIT01') ||
      editableSaldoRekeningList[0] ||
      rekeningList[0];
    const target = rek && !rek.isVirtual && rek.kode !== 'BON01' && rek.kode !== 'TIT01' ? rek : fallback;
    setSelectedRekeningForSaldo(target);
    setFormSaldoBaru(target ? formatInputRibuan(target.saldoSaatIni) : '0');
    setFormUpdateSaldoAwal(true);
    setFormAlasanSaldo('');
    setErrorMsg('');
    setShowSaldoModal(true);
  };

  const handleUpdateSaldoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRekeningForSaldo) return;
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const numSaldo = parseInputNominal(formSaldoBaru);
      if (isNaN(numSaldo)) throw new Error('Nominal saldo baru harus berupa angka valid');

      await api.updateSaldoRekening(
        selectedRekeningForSaldo.kode,
        numSaldo,
        formUpdateSaldoAwal,
        formAlasanSaldo.trim() || undefined
      );

      setSuccessMsg(
        `Saldo ${selectedRekeningForSaldo.nama} (${selectedRekeningForSaldo.kode}) berhasil diubah menjadi ${formatRupiah(numSaldo)} dan tersinkron ke Cloud Supabase.`
      );
      setShowSaldoModal(false);
      setSelectedRekeningForSaldo(null);
      setFormSaldoBaru('');
      setFormAlasanSaldo('');
      loadRiwayatUbahSaldo();
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal memperbarui saldo rekening');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteReset = async () => {
    setIsResettingClean(true);
    setErrorMsg('');
    try {
      await api.resetCleanDatabase();
      setSuccessMsg(
        'Semua data berhasil dikosongkan! Saldo & data riil siap diinput dari nol sesuai pembukuan asli.'
      );
      setShowResetConfirmModal(false);
      onRefresh();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengosongkan data');
    } finally {
      setIsResettingClean(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-slate-100 tracking-tight">Master Rekening</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300">
              MODUL 5
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-slate-400">
            Pemisahan resmi antara Rekening Finansial Perusahaan (Penyimpanan Fisik) dan Rekening Operasional Divisi (Buku Tracking Alokasi)
          </p>
        </div>

        {/* Action Buttons: Add, Update Saldo Fleksibel, Kosongkan Data Riil */}
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => openUpdateSaldoModal()}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Ubah nominal saldo rekening secara fleksibel kapan saja"
          >
            <Wallet className="w-4 h-4" />
            <span>Perbarui Nominal Saldo</span>
          </button>

          <button
            type="button"
            onClick={() => jumpToRiwayatSaldo('ALL')}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/50 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 border border-amber-300 dark:border-amber-700/80 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Lihat log audit seluruh riwayat perubahan saldo rekening"
          >
            <History className="w-4 h-4 text-amber-700 dark:text-amber-300" />
            <span>Riwayat Ubah Saldo</span>
            <span className="px-1.5 py-0.5 rounded bg-amber-700 text-white text-[10px] font-mono tabular-nums">
              {riwayatSaldoList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nowWibMonth = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Jakarta',
                year: 'numeric',
                month: '2-digit',
              }).format(new Date());
              setAuditMutasiTarget({
                type: 'REKENING_KAS',
                kodeOrNama: 'BRI01',
                label: 'Mutasi Rekening Perusahaan',
                initialPeriodeMode: 'BULAN',
                initialMonthKey: nowWibMonth,
                initialShowAllSummary: true,
              });
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Lihat mutasi bulan berjalan, bulan November, atau semua histori tiap rekening perusahaan"
          >
            <Eye className="w-4 h-4 text-emerald-400" />
            <span>Mutasi Per Bulan (Des / Nov)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setShowTutupBukuModal(true);
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Tetapkan cut-off saldo awal rekening per awal bulan agar selisih mudah diaudit"
          >
            <BookOpenCheck className="w-4 h-4" />
            <span>Tutup Buku Rekening</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowAddModal(true);
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className="flex items-center space-x-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Rekening Baru</span>
          </button>

          <button
            type="button"
            onClick={() => setShowResetConfirmModal(true)}
            className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-300 dark:border-rose-700/80 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Kosongkan semua data untuk mulai input data riil"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Kosongkan Data (Data Riil)</span>
          </button>
        </div>
      </div>

      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3.5 text-xs">
        {/* Card 1: Rekening Perusahaan */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border-2 border-emerald-500/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Landmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">REKENING PERUSAHAAN</span>
            </span>
            <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold shrink-0">Penyimpanan Riil</span>
          </div>
          <p
            className="text-lg font-black text-emerald-950 dark:text-emerald-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalDanaFisikPerusahaan)}
          >
            {formatRupiahSingkat(totalDanaFisikPerusahaan)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Total kas fisik di brankas kasir &amp; bank resmi perusahaan ({rekeningPerusahaanList.length} rekening).
          </p>
        </div>

        {/* Card 2: Rekening Titip Uang (Dana Amanah di Karyawan) */}
        <div
          onClick={() => setActiveTab('REKENING_TITIP')}
          className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border-2 border-sky-500/80 shadow-xs space-y-1.5 cursor-pointer hover:bg-sky-50/30 dark:hover:bg-sky-950/60 transition-colors"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-sky-900 dark:text-sky-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300 shrink-0" />
              <span className="truncate">REKENING TITIP UANG</span>
            </span>
            <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold shrink-0">Amanah Karyawan</span>
          </div>
          <p
            className="text-lg font-black text-sky-950 dark:text-sky-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalSaldoRekeningTitip)}
          >
            {formatRupiahSingkat(totalSaldoRekeningTitip)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Uang PT dititipkan ke karyawan dipercaya untuk transaksi &amp; terhubung ke Rekening Koran ({rekeningTitipList.length} rek).
          </p>
        </div>

        {/* Card 3: Anak Perusahaan & Mitra (DP Parabot) */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border-2 border-teal-500/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-teal-900 dark:text-teal-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300 shrink-0" />
              <span className="truncate">ANAK PERUSAHAAN</span>
            </span>
            <span className="text-[10px] text-teal-700 dark:text-teal-300 font-semibold shrink-0">1 Transaksi</span>
          </div>
          <p
            className={`text-lg font-black font-mono tabular-nums truncate whitespace-nowrap ${
              totalSaldoAnakPerusahaan >= 0 ? 'text-teal-950 dark:text-teal-200' : 'text-rose-700 dark:text-rose-300'
            }`}
            title={formatRupiah(totalSaldoAnakPerusahaan)}
          >
            {formatRupiahSingkat(totalSaldoAnakPerusahaan)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            {totalSaldoAnakPerusahaan > 0
              ? 'Dana PT tersimpan di DP Parabot (otomatis sinkron buku mitra).'
              : totalSaldoAnakPerusahaan < 0
              ? 'Dana talangan DP Parabot ke PT. Wijaya Agro Perkasa.'
              : 'DP Parabot (bukan bank): menyatu dengan akun Mitra.'}
          </p>
        </div>

        {/* Card 4: Rekening Operasional Divisi */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border-2 border-indigo-400/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-indigo-800 dark:text-indigo-300 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="truncate">OPERASIONAL DIVISI</span>
            </span>
            <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold shrink-0">Tracking Divisi</span>
          </div>
          <p
            className="text-lg font-black text-indigo-950 dark:text-indigo-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalBukuOperasionalDivisi)}
          >
            {formatRupiahSingkat(totalBukuOperasionalDivisi)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Saldo arus kas {rekeningOperasionalList.length} divisi internal.
          </p>
        </div>

        {/* Card 5: Piutang BON01 */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider truncate">
              PIUTANG BON01
            </span>
            <span className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold shrink-0">Virtual</span>
          </div>
          <p
            className="text-lg font-black text-amber-900 dark:text-amber-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalPiutangBon)}
          >
            {formatRupiahSingkat(totalPiutangBon)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Total kasbon barang toko &amp; pinjaman uang mitra/karyawan belum lunas.
          </p>
        </div>

        {/* Card 6: Titip Panen / Hutang TIT01 */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-purple-800 dark:text-purple-300 uppercase tracking-wider truncate">
              HUTANG / TITIP PANEN TIT01
            </span>
            <span className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold shrink-0">Virtual Hutang</span>
          </div>
          <p
            className="text-lg font-black text-purple-900 dark:text-purple-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalTitipanHasilBumi)}
          >
            {formatRupiahSingkat(totalTitipanHasilBumi)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Hutang PT atas titipan panen petani/mitra (berbeda dengan Rekening Titip Uang).
          </p>
        </div>

        {/* Card 7: Rekening SINKRON (Potong Titipan / Uang Hasil Bumi Non-Tunai) */}
        <div className="min-w-0 overflow-hidden p-4 bg-white dark:bg-slate-900 rounded-xl border-2 border-cyan-500/80 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-bold text-cyan-900 dark:text-cyan-200 uppercase tracking-wider flex items-center space-x-1 min-w-0 truncate">
              <RefreshCw className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-300 shrink-0" />
              <span className="truncate">REKENING SINKRON</span>
            </span>
            <span className="text-[10px] text-cyan-700 dark:text-cyan-300 font-semibold shrink-0">Non-Tunai</span>
          </div>
          <p
            className="text-lg font-black text-cyan-950 dark:text-cyan-200 font-mono tabular-nums truncate whitespace-nowrap"
            title={formatRupiah(totalSinkronPotongBon)}
          >
            {formatRupiahSingkat(totalSinkronPotongBon)}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-slate-400 leading-tight">
            Akumulasi pelunasan bon mitra dengan potong uang hasil bumi/titipan tanpa kas keluar.
          </p>
        </div>
      </div>

      {/* Fundamental Business Rule Banner */}
      <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl text-xs text-emerald-950 dark:text-emerald-200 space-y-2">
        <div className="flex items-center space-x-2 font-bold text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <span>Aturan Tata Kelola Keuangan PT. Wijaya Agro Perkasa:</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3 text-[11px] text-emerald-900 dark:text-emerald-200">
          <div className="p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-1">
            <strong className="text-emerald-950 dark:text-emerald-200 font-bold">1. Rekening Perusahaan (Kas &amp; Bank Resmi):</strong>
            <p className="text-zinc-600 dark:text-slate-300">
              Meliputi <strong>KAS01 (Kas Utama Kasir)</strong> dan rekening bank giro (BNI, BCA, Mandiri, BRI, BSI). Nominal saldo dapat disesuaikan kapan saja agar selaras dengan fisik pembukuan.
            </p>
          </div>
          <div className="p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-sky-300 dark:border-sky-700/80 space-y-1">
            <strong className="text-sky-950 dark:text-sky-200 font-bold">2. Rekening Titip Uang (Amanah Karyawan):</strong>
            <p className="text-zinc-600 dark:text-slate-300">
              Untuk menitipkan sebagian dana dari rekening PT (misal BCA saat owner dinas) ke karyawan dipercaya. Terhubung ke <strong>Rekening Koran Karyawan</strong> untuk audit uang titip vs belanja (terpisah dari <strong>BON01/TIT01</strong>).
            </p>
          </div>
          <div className="p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-teal-300 dark:border-teal-700/80 space-y-1">
            <strong className="text-teal-950 dark:text-teal-200 font-bold">3. Rekening Anak Perusahaan &amp; Mitra (DP Parabot):</strong>
            <p className="text-zinc-600 dark:text-slate-300">
              <strong>DP Parabot</strong> bukan bank, melainkan Anak Perusahaan PT. Wijaya Agro Perkasa yang juga berperan sebagai <strong>Mitra</strong>. Setiap simpan/tarik dana melalui <strong>REK-DPPARABO</strong> tersimpan menjadi <strong>1 Transaksi Terpadu</strong>.
            </p>
          </div>
          <div className="p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-emerald-200 dark:border-emerald-800/70 space-y-1">
            <strong className="text-indigo-950 dark:text-indigo-200 font-bold">4. Buku Arus Kas Divisi (Tracking Unit Usaha):</strong>
            <p className="text-zinc-600 dark:text-slate-300">
              Melacak arus kas masuk &amp; keluar tiap divisi (Gudang, Karya, Transport, CV, Perkasa, Okussa, BRILink). Otomatis <strong>bertambah saat Penjualan</strong> dan <strong>berkurang saat Pembelian / Biaya Ops / Upah</strong>.
            </p>
          </div>
          <div className="p-2.5 bg-white/80 dark:bg-slate-900/80 rounded-lg border border-cyan-300 dark:border-cyan-700/80 space-y-1">
            <strong className="text-cyan-950 dark:text-cyan-200 font-bold">5. Rekening SINKRON (Potong Titipan / Uang Kopi):</strong>
            <p className="text-zinc-600 dark:text-slate-300">
              Digunakan pada menu <strong>Pelunasan Bon Mitra</strong> saat mitra memiliki uang hasil bumi/titipan — bon langsung dipotong dari uang titipannya tanpa mengeluarkan atau memasukkan kas fisik.
            </p>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-xs text-emerald-800 dark:text-emerald-300 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 dark:border-slate-700/80 pb-3">
        <button
          onClick={() => setActiveTab('ALL')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'ALL'
              ? 'bg-zinc-900 text-white shadow-2xs'
              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
          }`}
        >
          Semua Rekening ({rekeningList.length})
        </button>
        <button
          onClick={() => setActiveTab('PERUSAHAAN')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
            activeTab === 'PERUSAHAAN'
              ? 'bg-emerald-700 text-white shadow-2xs'
              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          <span>Rekening Perusahaan ({rekeningPerusahaanList.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('REKENING_TITIP')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
            activeTab === 'REKENING_TITIP'
              ? 'bg-sky-700 text-white shadow-2xs'
              : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70 hover:bg-sky-100 dark:hover:bg-sky-900/60'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Rekening Titip Uang ({rekeningTitipList.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('ANAK_PERUSAHAAN')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
            activeTab === 'ANAK_PERUSAHAAN'
              ? 'bg-teal-700 text-white shadow-2xs'
              : 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800/70 hover:bg-teal-100 dark:hover:bg-teal-900/60'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Anak Perusahaan &amp; Mitra ({rekeningAnakPerusahaanList.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('OPERASIONAL_DIVISI')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
            activeTab === 'OPERASIONAL_DIVISI'
              ? 'bg-indigo-700 text-white shadow-2xs'
              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Operasional Divisi ({rekeningOperasionalList.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('VIRTUAL_SISTEM')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
            activeTab === 'VIRTUAL_SISTEM'
              ? 'bg-amber-700 text-white shadow-2xs'
              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300 hover:bg-zinc-200 dark:hover:bg-slate-700'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Virtual Sistem ({rekeningVirtualList.length})</span>
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-zinc-200 dark:border-slate-700/80 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 dark:bg-slate-800/60 border-b border-zinc-200 dark:border-slate-700/80 text-zinc-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">Nama Rekening &amp; Pemegang</th>
                <th className="py-3 px-4">Kategori Akun</th>
                <th className="py-3 px-4">No. Rekening</th>
                <th className="py-3 px-4 text-right">Saldo Awal</th>
                <th className="py-3 px-4 text-right">Saldo Saat Ini (Fleksibel)</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-slate-700/80">
              {displayedList.map((rek) => {
                const isSinkronRek = rek.kode === 'SINKRON';
                const isVirtual =
                  Boolean(rek.isVirtual) ||
                  rek.kode === 'BON01' ||
                  rek.kode === 'TIT01' ||
                  isSinkronRek;
                const kat = getKategori(rek);
                const isPerusahaan = kat === 'PERUSAHAAN';
                const isRekeningTitip = kat === 'REKENING_TITIP';
                const isAnakPerusahaan = kat === 'ANAK_PERUSAHAAN';
                const isDivisi = kat === 'OPERASIONAL_DIVISI';
                const storageParent = rekeningList.find((r) => r.kode === rek.rekeningIndukPenyimpan);
                const linkedKry = isRekeningTitip
                  ? karyawanList.find((k) => k.id === rek.idKaryawanTerkait)
                  : undefined;
                const linkedMitra =
                  mitraList.find(
                    (m) =>
                      m.id === rek.idMitraTerkait ||
                      (linkedKry?.idMitraTerkait && m.id === linkedKry.idMitraTerkait) ||
                      (!isRekeningTitip && m.kodeRekeningTerkait === rek.kode)
                  ) ||
                  (isAnakPerusahaan && rek.kode === 'REK-DPPARABO'
                    ? mitraList.find((m) => m.id === 'MTR-DPPARABOT')
                    : undefined);

                return (
                  <tr
                    key={rek.kode}
                    className={`hover:bg-zinc-50/80 dark:hover:bg-slate-800/80 transition-colors ${
                      isRekeningTitip
                        ? 'bg-sky-50/35 dark:bg-sky-950/40'
                        : isAnakPerusahaan
                        ? 'bg-teal-50/30 dark:bg-teal-950/40'
                        : isSinkronRek
                        ? 'bg-cyan-50/30 dark:bg-cyan-950/40'
                        : ''
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-bold text-zinc-900 dark:text-slate-100">
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          isRekeningTitip
                            ? 'bg-sky-100 dark:bg-sky-900/40 border-sky-300 dark:border-sky-700/80 text-sky-950 dark:text-sky-200'
                            : isSinkronRek
                            ? 'bg-cyan-100 dark:bg-cyan-900/40 border-cyan-300 dark:border-cyan-700/80 text-cyan-950 dark:text-cyan-200'
                            : 'bg-zinc-100 dark:bg-slate-800 border-zinc-200 dark:border-slate-700/80'
                        }`}
                      >
                        {rek.kode}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900 dark:text-slate-100">{rek.nama}</div>
                      <div className="text-[10px] text-zinc-500 dark:text-slate-400">a.n. {rek.atasNama}</div>
                      {rek.keterangan && (
                        <div className="text-[10px] text-zinc-400 italic mt-0.5">{rek.keterangan}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isPerusahaan && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                            Rekening Perusahaan · Kas/Bank
                          </div>
                          {rek.bolehMinus && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                              Mode Audit: Boleh Minus
                            </span>
                          )}
                        </div>
                      )}
                      {isRekeningTitip && (
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                            Rekening Titip Uang · Dana Amanah PT
                          </div>
                          <div className="text-[10px] text-sky-800 dark:text-sky-300 font-medium flex items-center space-x-1">
                            <UserCheck className="w-3 h-3 shrink-0" />
                            <span>
                              Pemegang:{' '}
                              <strong>
                                {linkedKry?.nama || rek.namaKaryawanTerkait || linkedMitra?.nama || rek.atasNama}
                              </strong>
                            </span>
                          </div>
                        </div>
                      )}
                      {isAnakPerusahaan && (
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-bold text-teal-900 dark:text-teal-200">
                            Anak Perusahaan &amp; Mitra · Bukan Bank
                          </div>
                          <div className="text-[10px] text-teal-700 dark:text-teal-300 font-medium">
                            Terhubung 1 Transaksi dengan Mitra:{' '}
                            <strong>{linkedMitra?.nama || rek.namaMitraTerkait || rek.nama}</strong>
                          </div>
                        </div>
                      )}
                      {isDivisi && (
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                            Operasional Divisi
                          </div>
                          <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-medium">
                            Disimpan di:{' '}
                            <strong className="underline">
                              {storageParent
                                ? `${storageParent.kode} - ${storageParent.nama}`
                                : 'KAS01 (Kas Perusahaan)'}
                            </strong>
                          </div>
                        </div>
                      )}
                      {isVirtual && (
                        <div className="space-y-0.5">
                          {isSinkronRek ? (
                            <>
                              <div className="text-[11px] font-bold text-cyan-900 dark:text-cyan-200">
                                Rekening Sinkron · Potong Titipan &amp; Bon Non-Tunai
                              </div>
                              <div className="text-[10px] text-cyan-700 dark:text-cyan-300 font-medium">
                                Dipilih pada menu Pelunasan Bon Mitra (Tanpa Uang Kas Keluar/Masuk)
                              </div>
                            </>
                          ) : (
                            <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                              {rek.kode === 'TIT01'
                                ? 'Virtual Hutang · Titip Panen Mitra'
                                : rek.kode === 'BON01'
                                ? 'Virtual Sistem · Kliring Piutang/Bon'
                                : 'Virtual Sistem · Non-Kas Perusahaan'}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-zinc-600 dark:text-slate-300">{rek.nomorRekening || '-'}</td>
                    <td className="py-3 px-4 text-right text-zinc-500 dark:text-slate-400 font-mono tabular-nums">
                      <div>{formatRupiah(rek.saldoAwal)}</div>
                      {rek.ledgerStartDate && (
                        <div className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 mt-0.5">
                          Cut-off {rek.ledgerStartDate}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-zinc-900 dark:text-slate-100">
                      <div
                        className={
                          isSinkronRek
                            ? 'text-cyan-800 dark:text-cyan-300 font-mono text-sm tabular-nums'
                            : isVirtual
                            ? 'text-amber-800 dark:text-amber-300 font-mono tabular-nums'
                            : isRekeningTitip
                            ? 'text-sky-900 dark:text-sky-200 font-mono text-sm tabular-nums'
                            : isAnakPerusahaan
                            ? rek.saldoSaatIni < 0
                              ? 'text-rose-700 dark:text-rose-300 font-mono text-sm tabular-nums'
                              : 'text-teal-800 dark:text-teal-300 font-mono text-sm tabular-nums'
                            : isPerusahaan
                            ? rek.saldoSaatIni < 0
                              ? 'text-rose-700 dark:text-rose-300 font-mono text-sm tabular-nums'
                              : 'text-emerald-700 dark:text-emerald-300 font-mono text-sm tabular-nums'
                            : 'text-indigo-800 dark:text-indigo-300 font-mono text-sm tabular-nums'
                        }
                      >
                        {formatRupiah(rek.saldoSaatIni)}
                      </div>
                      {isPerusahaan && rek.bolehMinus && (
                        <div className="text-[10px] font-normal text-amber-700 dark:text-amber-300 mt-0.5">
                          {rek.saldoSaatIni < 0 ? 'Saldo Minus Audit Sementara' : 'Audit Aktif · Boleh Minus'}
                        </div>
                      )}
                      {isSinkronRek && (
                        <div className="text-[10px] font-normal text-cyan-700 dark:text-cyan-300 mt-0.5">
                          Total Volume Potong Bon Non-Tunai
                        </div>
                      )}
                      {isRekeningTitip && (
                        <div className="text-[10px] font-normal text-sky-700 dark:text-sky-300 mt-0.5">
                          Sisa Dana Amanah di Karyawan
                        </div>
                      )}
                      {isAnakPerusahaan && (
                        <div className="text-[10px] font-normal text-zinc-500 dark:text-slate-400 mt-0.5">
                          {rek.saldoSaatIni > 0
                            ? 'Dana PT Tersimpan'
                            : rek.saldoSaatIni < 0
                            ? 'Talangan Anak Perusahaan'
                            : 'Saldo Impas'}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`text-[10px] font-semibold ${
                          rek.status === 'AKTIF' ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {rek.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {isRekeningTitip && (
                          <>
                            <button
                              type="button"
                              onClick={() => setRekeningTitipModalKode(rek.kode)}
                              className="flex items-center space-x-1 px-2.5 py-1 bg-sky-700 hover:bg-sky-800 text-white rounded text-[11px] font-bold transition-colors cursor-pointer"
                              title="Titip dana dari rekening PT atau kembalikan sisa dana"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              <span>Titip / Tarik</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAuditRekeningTitipKode(rek.kode)}
                              className="flex items-center space-x-1 px-2 py-1 bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-sky-900 dark:text-sky-200 border border-sky-300 dark:border-sky-700/80 rounded text-[11px] font-bold transition-colors cursor-pointer"
                              title="Lihat rincian uang dititipkan & unduh Rekening Koran (PDF, Excel, JPG, PNG, CSV)"
                            >
                              <Eye className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                              <span>Audit &amp; Unduh RK</span>
                            </button>
                            <button
                              type="button"
                              disabled={downloadingTitipKode === rek.kode}
                              onClick={async () => {
                                setDownloadingTitipKode(rek.kode);
                                setErrorMsg('');
                                try {
                                  const [auditData, profil] = await Promise.all([
                                    api.getRekeningTitipAudit(rek.kode),
                                    api.getProfilPerusahaan().catch(() => null),
                                  ]);
                                  const fn = await exportRekeningTitipToPdf(auditData, profil);
                                  setSuccessMsg(`Rekening Koran Khusus ${rek.kode} berhasil diunduh: ${fn}`);
                                  setTimeout(() => setSuccessMsg(''), 5000);
                                } catch (err: any) {
                                  setErrorMsg(err?.message || 'Gagal mengunduh Rekening Koran Titip');
                                } finally {
                                  setDownloadingTitipKode(null);
                                }
                              }}
                              className="flex items-center space-x-1 px-2 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 rounded text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                              title="Unduh cepat PDF Rekening Koran khusus Rekening Titip Uang ini"
                            >
                              <FileDown className="w-3.5 h-3.5 text-rose-700 dark:text-rose-300" />
                              <span>{downloadingTitipKode === rek.kode ? '...' : 'PDF RK'}</span>
                            </button>
                            {onOpenStatement && (linkedMitra?.id || rek.idMitraTerkait) && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenStatement((linkedMitra?.id || rek.idMitraTerkait)!)
                                }
                                className="flex items-center space-x-1 px-2 py-1 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-900 dark:text-sky-200 border border-sky-200 dark:border-sky-800/70 rounded text-[11px] font-bold transition-colors cursor-pointer"
                                title="Buka Rekening Koran Karyawan terkait"
                              >
                                <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                                <span>Rek. Koran</span>
                              </button>
                            )}
                          </>
                        )}

                        {isAnakPerusahaan && (
                          <>
                            <button
                              type="button"
                              onClick={() => setAnakPerusahaanModalKode(rek.kode)}
                              className="flex items-center space-x-1 px-2.5 py-1 bg-teal-700 hover:bg-teal-800 text-white rounded text-[11px] font-bold transition-colors cursor-pointer"
                              title="Simpan atau tarik dana terpadu (otomatis 1 transaksi di Rekening & Mitra)"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              <span>Simpan / Tarik</span>
                            </button>
                            {onOpenStatement && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenStatement(
                                    linkedMitra?.id || rek.idMitraTerkait || 'MTR-DPPARABOT'
                                  )
                                }
                                className="flex items-center space-x-1 px-2 py-1 bg-white dark:bg-slate-900 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-700/80 rounded text-[11px] font-bold transition-colors cursor-pointer"
                                title="Buka Rekening Koran Mitra terpadu"
                              >
                                <FileText className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                                <span>Buku Mitra</span>
                              </button>
                            )}
                          </>
                        )}

                        {/* Tombol Audit Mutasi & Perbarui Saldo Fleksibel */}
                        {!isVirtual ? (
                          <>
                            {!isRekeningTitip && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAuditMutasiTarget({
                                    type:
                                      getKategori(rek) === 'OPERASIONAL_DIVISI'
                                        ? 'DIVISI'
                                        : 'REKENING_KAS',
                                    kodeOrNama: rek.kode,
                                    label: rek.nama,
                                  })
                                }
                                className="flex items-center space-x-1 px-2 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                                title="Buka Mutasi Rekening & Audit Rekonsiliasi Saldo"
                              >
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Mutasi &amp; Audit</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openUpdateSaldoModal(rek)}
                              className="flex items-center space-x-1 px-2 py-1 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 rounded text-[11px] font-bold transition-colors cursor-pointer"
                              title="Perbarui nominal saldo rekening ini (fleksibel)"
                            >
                              <Wallet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                              <span>Ubah Saldo</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => jumpToRiwayatSaldo(rek.kode)}
                              className="flex items-center space-x-1 px-2 py-1 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/70 rounded text-[11px] font-bold transition-colors cursor-pointer"
                              title={`Lihat log riwayat perubahan saldo ${rek.kode}`}
                            >
                              <History className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" />
                              <span>Log Saldo</span>
                              {(riwayatCountByKode.get(rek.kode.toUpperCase()) || 0) > 0 && (
                                <span className="px-1 rounded bg-amber-600 text-white text-[9px] font-mono tabular-nums">
                                  {riwayatCountByKode.get(rek.kode.toUpperCase())}
                                </span>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEdit(rek)}
                              className="p-1.5 text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/60 rounded transition-colors cursor-pointer"
                              title="Edit Data Rekening"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded border ${
                              isSinkronRek
                                ? 'text-cyan-900 dark:text-cyan-200 bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-800/70'
                                : 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70'
                            }`}
                          >
                            {isSinkronRek
                              ? 'Otomatis Sinkron Bon'
                              : rek.kode === 'BON01' || rek.kode === 'TIT01'
                              ? 'Otomatis dari Nota'
                              : 'Rekening Virtual Sistem'}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================ */}
      {/* PANEL AUDIT RIWAYAT PERUBAHAN SALDO REKENING                  */}
      {/* ============================================================ */}
      <div
        id="audit-riwayat-ubah-saldo"
        className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-amber-300/80 dark:border-amber-800/70 shadow-xs overflow-hidden"
      >
        <div className="p-4 sm:p-5 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/60 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-600 text-white shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-zinc-900 dark:text-slate-100 tracking-tight">
                  Audit Riwayat Perubahan Saldo Rekening
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200">
                  {filteredRiwayatStats.totalCount} Catatan
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-700/70">
                  Arsip Permanen
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-slate-300 mt-0.5">
                Jejak lengkap setiap kali tombol <strong>Ubah Saldo</strong>, <strong>Edit Saldo</strong>, <strong>Tutup Buku Rekening</strong>, <strong>Reset Kasir</strong>, atau <strong>Cash Opname</strong> dijalankan — tersimpan permanen di arsip cloud khusus agar tidak pernah terpotong batas log sistem{oldestAuditLogTanggal ? ` (catatan sistem tersedia mulai ${oldestAuditLogTanggal})` : ''}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadRiwayatUbahSaldo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-zinc-50 dark:hover:bg-slate-800 border border-zinc-300 dark:border-slate-700 text-xs font-semibold text-zinc-700 dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRiwayatSaldo ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>

            <button
              type="button"
              disabled={filteredRiwayatSaldo.length === 0}
              onClick={handleExportRiwayatCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Unduh CSV</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Cards untuk Audit Selisih */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-b border-zinc-200 dark:border-slate-800 bg-zinc-50/50 dark:bg-slate-900/50">
          <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-zinc-200 dark:border-slate-700/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-slate-400">
              Frekuensi Ubah Saldo
            </div>
            <div className="text-base font-black font-mono tabular-nums text-zinc-900 dark:text-slate-100 mt-0.5">
              {filteredRiwayatStats.totalCount} kali
            </div>
            <div className="text-[10px] text-zinc-500 dark:text-slate-400">
              {riwayatFilterKode === 'ALL' ? 'Seluruh rekening' : `Khusus ${riwayatFilterKode}`}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Total Koreksi Naik (+)
            </div>
            <div className="text-base font-black font-mono tabular-nums text-emerald-900 dark:text-emerald-200 mt-0.5">
              +{formatRupiah(filteredRiwayatStats.totalNaik)}
            </div>
            <div className="text-[10px] text-emerald-700/90 dark:text-emerald-300">
              {filteredRiwayatStats.countNaik} kali saldo dinaikkan
            </div>
          </div>

          <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Total Koreksi Turun (−)
            </div>
            <div className="text-base font-black font-mono tabular-nums text-rose-900 dark:text-rose-200 mt-0.5">
              −{formatRupiah(filteredRiwayatStats.totalTurun)}
            </div>
            <div className="text-[10px] text-rose-700/90 dark:text-rose-300">
              {filteredRiwayatStats.countTurun} kali saldo diturunkan
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Akumulasi Selisih Bersih (Net)
            </div>
            <div
              className={`text-base font-black font-mono tabular-nums mt-0.5 ${
                filteredRiwayatStats.netSelisih > 0
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : filteredRiwayatStats.netSelisih < 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-zinc-800 dark:text-slate-100'
              }`}
            >
              {filteredRiwayatStats.netSelisih > 0
                ? `+${formatRupiah(filteredRiwayatStats.netSelisih)}`
                : filteredRiwayatStats.netSelisih < 0
                ? `−${formatRupiah(Math.abs(filteredRiwayatStats.netSelisih))}`
                : 'Rp 0 (Impas)'}
            </div>
            <div className="text-[10px] text-amber-800/90 dark:text-amber-300">
              Gabungan naik &amp; turun pada filter aktif
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="p-3.5 border-b border-zinc-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRiwayatFilterKode('ALL')}
              className={`px-2.5 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                riwayatFilterKode === 'ALL'
                  ? 'bg-zinc-900 text-white border-zinc-900'
                  : 'bg-white dark:bg-slate-900 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700 hover:bg-zinc-50'
              }`}
            >
              Semua Rekening ({riwayatSaldoList.length})
            </button>
            <button
              type="button"
              onClick={() => setRiwayatFilterKode('KAS01')}
              className={`px-2.5 py-1.5 rounded-lg font-bold border transition-colors cursor-pointer ${
                riwayatFilterKode === 'KAS01'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
              }`}
            >
              KAS01 · Kasir Utama ({riwayatCountByKode.get('KAS01') || 0})
            </button>
            <select
              value={riwayatFilterKode}
              onChange={(e) => setRiwayatFilterKode(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-zinc-800 dark:text-slate-100"
            >
              <option value="ALL">Pilih Rekening Lain...</option>
              {editableSaldoRekeningList.map((r) => (
                <option key={r.kode} value={r.kode}>
                  {r.kode} — {r.nama} ({riwayatCountByKode.get(r.kode.toUpperCase()) || 0})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={riwayatFilterArah}
              onChange={(e) => setRiwayatFilterArah(e.target.value as any)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-zinc-800 dark:text-slate-100"
            >
              <option value="ALL">Semua Arah Selisih</option>
              <option value="NAIK">Hanya Naik (+)</option>
              <option value="TURUN">Hanya Turun (−)</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="text"
                value={riwayatSearch}
                onChange={(e) => setRiwayatSearch(e.target.value)}
                placeholder="Cari alasan / tanggal / rek..."
                className="pl-8 pr-3 py-1.5 w-52 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Audit Table */}
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-zinc-50 dark:bg-slate-800/80 text-[11px] uppercase tracking-wider text-zinc-600 dark:text-slate-300 border-b border-zinc-200 dark:border-slate-700 sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-3">Waktu (WIB)</th>
                <th className="py-2.5 px-3">Rekening</th>
                <th className="py-2.5 px-3 text-right">Saldo Sebelum</th>
                <th className="py-2.5 px-3 text-right">Saldo Sesudah</th>
                <th className="py-2.5 px-3 text-right">Selisih (+/−)</th>
                <th className="py-2.5 px-3">Alasan / Catatan &amp; Dampak</th>
                <th className="py-2.5 px-3 text-center">Sumber</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-slate-800">
              {filteredRiwayatSaldo.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-zinc-500 dark:text-slate-400">
                    Belum ada catatan riwayat perubahan saldo pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredRiwayatSaldo.map((row) => {
                  const isNaik = row.selisih > 0;
                  const isTurun = row.selisih < 0;
                  const sumberMeta =
                    row.sumber === 'UBAH_SALDO'
                      ? {
                          label: 'Ubah Saldo',
                          cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700',
                        }
                      : row.sumber === 'TUTUP_BUKU_REKENING'
                      ? {
                          label: 'Tutup Buku',
                          cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700',
                        }
                      : row.sumber === 'EDIT_REKENING'
                      ? {
                          label: 'Edit Rekening',
                          cls: 'bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-300 dark:border-purple-700',
                        }
                      : row.sumber === 'CASH_OPNAME'
                      ? {
                          label: 'Cash Opname',
                          cls: 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-700',
                        }
                      : {
                          label: 'Reset Kasir',
                          cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700',
                        };

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-zinc-900 dark:text-slate-100">
                          {row.tanggal}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 dark:text-slate-400">
                          {row.jam} · {row.user}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-slate-800 border border-zinc-200 dark:border-slate-700 font-mono font-bold text-zinc-900 dark:text-slate-100 text-[11px]">
                          {row.kodeRekening}
                        </span>
                        <div className="text-[10px] text-zinc-600 dark:text-slate-400 mt-0.5">
                          {row.namaRekening}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-700 dark:text-slate-300 whitespace-nowrap">
                        {row.saldoSebelum !== null ? formatRupiah(row.saldoSebelum) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-zinc-950 dark:text-slate-100 whitespace-nowrap">
                        {row.saldoSesudah !== null ? formatRupiah(row.saldoSesudah) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg font-mono tabular-nums font-bold text-[11px] ${
                            isNaik
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : isTurun
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                              : 'bg-zinc-100 dark:bg-slate-800 text-zinc-600 dark:text-slate-300'
                          }`}
                        >
                          {isNaik && <ArrowUpRight className="w-3 h-3" />}
                          {isTurun && <ArrowDownRight className="w-3 h-3" />}
                          <span>
                            {isNaik
                              ? `+${formatRupiah(row.selisih)}`
                              : isTurun
                              ? `−${formatRupiah(Math.abs(row.selisih))}`
                              : 'Rp 0'}
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-sm">
                        <div className="font-medium text-zinc-800 dark:text-slate-200">
                          {row.alasan && row.alasan !== '-' ? row.alasan : (
                            <span className="italic text-zinc-400">Tanpa catatan khusus</span>
                          )}
                        </div>
                        {row.saldoAwalSebelum !== undefined &&
                          row.saldoAwalSesudah !== undefined &&
                          row.saldoAwalSebelum !== row.saldoAwalSesudah && (
                            <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300 mt-0.5">
                              Saldo Awal: {formatRupiah(row.saldoAwalSebelum)} →{' '}
                              {formatRupiah(row.saldoAwalSesudah)}
                            </div>
                          )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${sumberMeta.cls}`}
                        >
                          {sumberMeta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================ */}
      {/* MODAL 1: PERBARUI NOMINAL SALDO FLEKSIBEL (REQUESTED BY USER) */}
      {/* ============================================================ */}
      {showSaldoModal && selectedRekeningForSaldo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-gradient-to-r from-emerald-700 to-teal-800 text-white font-bold text-sm flex justify-between items-center">
              <div className="flex items-center space-x-2">
                <Wallet className="w-5 h-5 text-emerald-300" />
                <span>Perbarui Nominal Saldo (Fleksibel)</span>
              </div>
              <button
                onClick={() => setShowSaldoModal(false)}
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateSaldoSubmit} className="p-6 space-y-4 text-xs">
              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="p-3 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl space-y-1">
                <div className="flex items-center justify-between font-bold text-emerald-950 dark:text-emerald-200">
                  <span>Rekening Target:</span>
                  <span className="font-mono bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700/80">
                    {selectedRekeningForSaldo.kode}
                  </span>
                </div>
                <div className="text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                  {selectedRekeningForSaldo.nama}
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-slate-300">
                  Saldo Saat Ini di Sistem: <strong>{formatRupiah(selectedRekeningForSaldo.saldoSaatIni)}</strong>
                </div>
              </div>

              {/* Ganti Rekening jika ingin pilih yang lain */}
              <div>
                <label className="block font-bold text-zinc-700 dark:text-slate-200 mb-1">
                  Pilih Rekening yang Akan Diubah:
                </label>
                <select
                  value={selectedRekeningForSaldo.kode}
                  onChange={(e) => {
                    const target = editableSaldoRekeningList.find((r) => r.kode === e.target.value);
                    if (target) {
                      setSelectedRekeningForSaldo(target);
                      setFormSaldoBaru(formatInputRibuan(target.saldoSaatIni));
                      setErrorMsg('');
                    }
                  }}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-emerald-600 bg-white dark:bg-slate-900"
                >
                  {editableSaldoRekeningList.map((r) => (
                    <option key={r.kode} value={r.kode}>
                      {r.kode} - {r.nama} ({formatRupiah(r.saldoSaatIni)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Input Nominal Saldo Baru */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-zinc-800 dark:text-slate-100 text-xs">
                    Nominal Saldo Baru (Rp) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setFormSaldoBaru('0')}
                    className="text-[11px] font-semibold text-zinc-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Set Rp 0
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-emerald-800 dark:text-emerald-300 select-none">
                    Rp
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={formSaldoBaru}
                    onChange={(e) => setFormSaldoBaru(formatInputRibuan(e.target.value))}
                    className="w-full pl-10 pr-3 py-2.5 border-2 border-emerald-500 rounded-xl font-mono text-base font-black text-emerald-950 dark:text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-600 bg-emerald-50/20"
                    placeholder="Contoh: 25.000.000"
                  />
                </div>
                <div className="mt-1 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                  <span>Pratinjau:</span>
                  <span className="font-mono text-sm">{formatRupiah(parseInputNominal(formSaldoBaru))}</span>
                </div>
              </div>

              {/* Checkbox update Saldo Awal juga */}
              <label className="p-3 border border-zinc-200 dark:border-slate-700/80 rounded-xl bg-zinc-50 dark:bg-slate-800/60 flex items-start space-x-2.5 cursor-pointer hover:bg-zinc-100/70 dark:hover:bg-slate-800 transition-colors">
                <input
                  type="checkbox"
                  checked={formUpdateSaldoAwal}
                  onChange={(e) => setFormUpdateSaldoAwal(e.target.checked)}
                  className="mt-0.5 rounded text-emerald-600 dark:text-emerald-400 focus:ring-emerald-500"
                />
                <div>
                  <div className="font-bold text-zinc-900 dark:text-slate-100 text-xs">
                    Perbarui juga sebagai Saldo Awal Pembukuan
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-slate-400">
                    Centang opsi ini jika Anda ingin nilai ini dijadikan patokan saldo awal baru dalam laporan keuangan.
                  </div>
                </div>
              </label>

              {/* Alasan / Catatan Penyesuaian */}
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">
                  Catatan / Alasan Penyesuaian (Tercatat di Audit Log Saldo)
                </label>
                <input
                  type="text"
                  placeholder="Misal: Penyesuaian saldo riil fisik brankas toko..."
                  value={formAlasanSaldo}
                  onChange={(e) => setFormAlasanSaldo(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs focus:ring-1 focus:ring-emerald-600"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {[
                    'Penyelarasan uang fisik brankas kasir',
                    'Cek saldo m-banking / rekening koran',
                    'Koreksi selisih tutup kasir harian',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormAlasanSaldo(preset)}
                      className="px-2 py-0.5 rounded border border-zinc-200 dark:border-slate-700 bg-zinc-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[10px] text-zinc-600 dark:text-slate-300 cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Preview 3 Perubahan Saldo Terakhir Rekening Ini */}
              {selectedRekeningForSaldo && recentForSelectedSaldoModal.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center gap-1">
                      <History className="w-3.5 h-3.5" />
                      <span>Riwayat Ubah Saldo Terakhir ({selectedRekeningForSaldo.kode})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const k = selectedRekeningForSaldo.kode;
                        setShowSaldoModal(false);
                        jumpToRiwayatSaldo(k);
                      }}
                      className="text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Lihat Semua →
                    </button>
                  </div>
                  <div className="space-y-1">
                    {recentForSelectedSaldoModal.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 text-[11px] bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-amber-200/70 dark:border-amber-900/50"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] text-zinc-500 dark:text-slate-400">
                            {r.tanggal} {r.jam.slice(0, 5)}
                          </span>
                          <span className="mx-1.5 text-zinc-300">·</span>
                          <span className="font-mono font-semibold text-zinc-800 dark:text-slate-200">
                            {r.saldoSebelum !== null ? formatRupiahSingkat(r.saldoSebelum) : '-'} →{' '}
                            {r.saldoSesudah !== null ? formatRupiahSingkat(r.saldoSesudah) : '-'}
                          </span>
                          {r.alasan && r.alasan !== '-' && (
                            <div className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                              {r.alasan}
                            </div>
                          )}
                        </div>
                        <span
                          className={`font-mono font-bold text-[10px] shrink-0 ${
                            r.selisih > 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : r.selisih < 0
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-zinc-500'
                          }`}
                        >
                          {r.selisih > 0
                            ? `+${formatRupiahSingkat(r.selisih)}`
                            : r.selisih < 0
                            ? `−${formatRupiahSingkat(Math.abs(r.selisih))}`
                            : 'Rp 0'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowSaldoModal(false)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-emerald-700 text-white font-bold rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors shadow-xs cursor-pointer flex items-center space-x-1.5"
                >
                  {submitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Perubahan Saldo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: TAMBAH REKENING BARU                                 */}
      {/* ============================================================ */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-purple-700 text-white font-bold text-sm flex justify-between items-center">
              <span>Tambah Rekening Baru</span>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-purple-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-zinc-800 dark:text-slate-100 mb-1.5 uppercase tracking-wider text-[10px]">
                  Klasifikasi Kategori Rekening:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label
                    className={`p-3 rounded-xl border flex flex-col cursor-pointer transition-all ${
                      formKategori === 'PERUSAHAAN'
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 font-bold'
                        : 'border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        name="kategori"
                        value="PERUSAHAAN"
                        checked={formKategori === 'PERUSAHAAN'}
                        onChange={() => setFormKategori('PERUSAHAAN')}
                        className="text-emerald-600 dark:text-emerald-400"
                      />
                      <span>Rekening Perusahaan</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-normal mt-1">
                      Penyimpanan fisik kas tunai &amp; bank resmi PT.
                    </span>
                  </label>

                  <label
                    className={`p-3 rounded-xl border flex flex-col cursor-pointer transition-all ${
                      formKategori === 'REKENING_TITIP'
                        ? 'border-sky-600 bg-sky-50/80 dark:bg-sky-950/40 text-sky-950 dark:text-sky-200 font-bold'
                        : 'border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        name="kategori"
                        value="REKENING_TITIP"
                        checked={formKategori === 'REKENING_TITIP'}
                        onChange={() => {
                          setFormKategori('REKENING_TITIP');
                          if (!formKode) setFormKode('TITIP01');
                        }}
                        className="text-sky-600 dark:text-sky-400"
                      />
                      <span>Rekening Titip Uang</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-normal mt-1">
                      Titip uang PT ke karyawan dipercaya (terhubung Rekening Koran, beda dgn Hutang TIT01).
                    </span>
                  </label>

                  <label
                    className={`p-3 rounded-xl border flex flex-col cursor-pointer transition-all ${
                      formKategori === 'ANAK_PERUSAHAAN'
                        ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-950 dark:text-teal-200 font-bold'
                        : 'border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        name="kategori"
                        value="ANAK_PERUSAHAAN"
                        checked={formKategori === 'ANAK_PERUSAHAAN'}
                        onChange={() => setFormKategori('ANAK_PERUSAHAAN')}
                        className="text-teal-600 dark:text-teal-400"
                      />
                      <span>Anak Perusahaan &amp; Mitra</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-normal mt-1">
                      Bukan bank (seperti DP Parabot), otomatis 1 transaksi dengan Mitra.
                    </span>
                  </label>

                  <label
                    className={`p-3 rounded-xl border flex flex-col cursor-pointer transition-all ${
                      formKategori === 'OPERASIONAL_DIVISI'
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-950 dark:text-indigo-200 font-bold'
                        : 'border-zinc-200 dark:border-slate-700/80 hover:bg-zinc-50 dark:hover:bg-slate-800/80 text-zinc-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <input
                        type="radio"
                        name="kategori"
                        value="OPERASIONAL_DIVISI"
                        checked={formKategori === 'OPERASIONAL_DIVISI'}
                        onChange={() => setFormKategori('OPERASIONAL_DIVISI')}
                        className="text-indigo-600 dark:text-indigo-400"
                      />
                      <span>Operasional Divisi</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 dark:text-slate-400 font-normal mt-1">
                      Buku tracking alokasi kas unit usaha internal.
                    </span>
                  </label>
                </div>
              </div>

              {formKategori === 'REKENING_TITIP' && (
                <div className="p-3.5 bg-sky-50/90 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-700/80 rounded-xl space-y-2">
                  <label className="block font-bold text-sky-950 dark:text-sky-200 text-[11px]">
                    Pilih Karyawan Pemegang Amanah Rekening Titip <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={formIdKaryawanTerkait}
                    onChange={(e) => {
                      const kryId = e.target.value;
                      setFormIdKaryawanTerkait(kryId);
                      const kry = karyawanList.find((k) => k.id === kryId);
                      if (kry) {
                        if (!formAtasNama || formAtasNama === 'PT Wijaya Agro') {
                          setFormAtasNama(kry.nama);
                        }
                        if (!formNama) {
                          setFormNama(`Rekening Titip - ${kry.nama}`);
                        }
                      }
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-sky-600"
                  >
                    <option value="">-- Pilih Karyawan Terhubung ke Rekening Koran --</option>
                    {karyawanList
                      .filter((k) => k.status === 'AKTIF')
                      .map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.nama} ({k.jabatan} · {k.divisi || k.departemen})
                        </option>
                      ))}
                  </select>
                  <p className="text-[10px] text-sky-800 dark:text-sky-300 leading-relaxed">
                    Seluruh dana yang ditransfer dari rekening PT (misal BCA) &amp; setiap belanja memakai rekening ini akan tercatat otomatis di <strong>Rekening Koran Karyawan</strong> tersebut untuk diaudit.
                  </p>
                </div>
              )}

              {formKategori === 'OPERASIONAL_DIVISI' && (
                <div className="p-3 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-xl space-y-1.5">
                  <label className="block font-bold text-indigo-950 dark:text-indigo-200 text-[11px]">
                    Rekening Induk Perusahaan Penyimpan Uang Fisik:
                  </label>
                  <select
                    value={formIndukPenyimpan}
                    onChange={(e) => setFormIndukPenyimpan(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700/80 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-indigo-600"
                  >
                    {rekeningPerusahaanList.map((p) => (
                      <option key={p.kode} value={p.kode}>
                        {p.kode} - {p.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Kode Rekening</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BCA01 / BRI01"
                    value={formKode}
                    onChange={(e) => setFormKode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono focus:ring-1 focus:ring-purple-600 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nama Rekening</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bank BCA Operasional"
                    value={formNama}
                    onChange={(e) => setFormNama(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Atas Nama</label>
                  <input
                    type="text"
                    required
                    value={formAtasNama}
                    onChange={(e) => setFormAtasNama(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nomor Rekening</label>
                  <input
                    type="text"
                    placeholder="Nomor rekening bank..."
                    value={formNomor}
                    onChange={(e) => setFormNomor(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono focus:ring-1 focus:ring-purple-600"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Saldo Awal (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Contoh: 10.000.000"
                  value={formSaldoAwal}
                  onChange={(e) => setFormSaldoAwal(formatInputRibuan(e.target.value))}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg font-mono focus:ring-1 focus:ring-purple-600"
                />
                {formSaldoAwal && (
                  <div className="mt-1 text-[11px] font-mono text-zinc-500 dark:text-slate-400">
                    Pratinjau: {formatRupiah(parseInputNominal(formSaldoAwal))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Keterangan / Catatan</label>
                <input
                  type="text"
                  placeholder="e.g. Rekening cadangan belanja saprotan..."
                  value={formKeterangan}
                  onChange={(e) => setFormKeterangan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600"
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
                  className="px-5 py-2 bg-purple-700 text-white font-semibold rounded-lg hover:bg-purple-800 disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Rekening'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 3: EDIT REKENING (DENGAN EDIT SALDO LENGKAP)            */}
      {/* ============================================================ */}
      {editingRekening && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-purple-700 text-white font-bold text-sm flex justify-between items-center">
              <span>Edit Rekening: {editingRekening.kode}</span>
              <button
                onClick={() => setEditingRekening(null)}
                className="text-purple-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleUpdate} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nama Rekening</label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600 font-medium"
                />
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Klasifikasi Kategori Akun</label>
                <select
                  value={formKategori}
                  onChange={(e) => setFormKategori(e.target.value as KategoriRekening)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600 font-semibold bg-white dark:bg-slate-900"
                >
                  <option value="PERUSAHAAN">PERUSAHAAN (Kas &amp; Bank Resmi)</option>
                  <option value="REKENING_TITIP">REKENING TITIP UANG (Amanah Transaksi Karyawan)</option>
                  <option value="ANAK_PERUSAHAAN">ANAK PERUSAHAAN &amp; MITRA (1 Transaksi Terpadu)</option>
                  <option value="OPERASIONAL_DIVISI">OPERASIONAL DIVISI (Tracking Unit Usaha)</option>
                </select>
              </div>

              {formKategori === 'REKENING_TITIP' && (
                <div className="p-3 bg-sky-50/90 dark:bg-sky-950/40 border border-sky-300 dark:border-sky-700/80 rounded-xl space-y-1.5">
                  <label className="block font-bold text-sky-950 dark:text-sky-200 text-[11px]">
                    Karyawan Pemegang Amanah Rekening Titip <span className="text-rose-500">*</span>
                  </label>
                  <select
                    required
                    value={formIdKaryawanTerkait}
                    onChange={(e) => setFormIdKaryawanTerkait(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-sky-600"
                  >
                    <option value="">-- Pilih Karyawan Terhubung ke Rekening Koran --</option>
                    {karyawanList.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama} ({k.jabatan} · {k.divisi || k.departemen})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {formKategori === 'OPERASIONAL_DIVISI' && (
                <div className="p-3 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/70 rounded-xl space-y-1.5">
                  <label className="block font-bold text-indigo-950 dark:text-indigo-200 text-[11px]">
                    Rekening Perusahaan Tempat Dana Fisik Disimpan:
                  </label>
                  <select
                    value={formIndukPenyimpan}
                    onChange={(e) => setFormIndukPenyimpan(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700/80 rounded-lg text-xs font-semibold focus:ring-1 focus:ring-indigo-600"
                  >
                    {rekeningPerusahaanList.map((p) => (
                      <option key={p.kode} value={p.kode}>
                        {p.kode} - {p.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Atas Nama</label>
                  <input
                    type="text"
                    required
                    value={formAtasNama}
                    onChange={(e) => setFormAtasNama(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Nomor Rekening</label>
                  <input
                    type="text"
                    value={formNomor}
                    onChange={(e) => setFormNomor(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600 font-mono"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-800 dark:text-rose-300 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Saldo Saat Ini & Saldo Awal (FLEKSIBEL DAPAT DIUBAH) */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl">
                <div>
                  <label className="block font-bold text-emerald-950 dark:text-emerald-200 mb-1">
                    Saldo Saat Ini (Rp) <span className="text-emerald-700 dark:text-emerald-300 font-normal">(Fleksibel)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formSaldoSaatIni}
                    onChange={(e) => setFormSaldoSaatIni(formatInputRibuan(e.target.value))}
                    className="w-full px-3 py-2 border border-emerald-400 bg-white dark:bg-slate-900 rounded-lg font-mono font-bold text-emerald-950 dark:text-emerald-200 focus:ring-1 focus:ring-emerald-600"
                  />
                  <div className="text-[10px] text-emerald-800 dark:text-emerald-300 font-semibold mt-1">
                    {formatRupiah(parseInputNominal(formSaldoSaatIni))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-zinc-800 dark:text-slate-100 mb-1">
                    Saldo Awal Pembukuan (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formSaldoAwal}
                    onChange={(e) => setFormSaldoAwal(formatInputRibuan(e.target.value))}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg font-mono focus:ring-1 focus:ring-purple-600"
                  />
                  <div className="text-[10px] text-zinc-500 dark:text-slate-400 mt-1">
                    {formatRupiah(parseInputNominal(formSaldoAwal))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Status Rekening</label>
                  <select
                    value={editingRekening.status}
                    onChange={(e) => setEditingRekening({ ...editingRekening, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600 font-semibold"
                  >
                    <option value="AKTIF">AKTIF</option>
                    <option value="NONAKTIF">NONAKTIF</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Alasan Penyesuaian Saldo</label>
                  <input
                    type="text"
                    placeholder="Alasan perubahan saldo..."
                    value={formAlasanPenyesuaian}
                    onChange={(e) => setFormAlasanPenyesuaian(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg text-xs"
                  />
                </div>
              </div>

              {!editingRekening.isVirtual && formKategori !== 'REKENING_TITIP' && (
                <label className="p-3 border border-amber-300 dark:border-amber-700/80 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 flex items-start space-x-2.5 cursor-pointer hover:bg-amber-100/60 dark:hover:bg-amber-950/50 transition-colors">
                  <input
                    type="checkbox"
                    checked={formBolehMinus}
                    onChange={(e) => setFormBolehMinus(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600 focus:ring-amber-500"
                  />
                  <div>
                    <div className="font-bold text-amber-950 dark:text-amber-200 text-xs">
                      Izinkan Saldo Minus Sementara (Mode Audit)
                    </div>
                    <div className="text-[11px] text-amber-800 dark:text-amber-300/90 leading-snug mt-0.5">
                      Aktifkan hanya saat rekening sedang diaudit agar transaksi pengeluaran tetap berjalan meski saldo turun di bawah Rp 0. Matikan kembali setelah audit selesai.
                    </div>
                  </div>
                </label>
              )}

              <div>
                <label className="block font-semibold text-zinc-700 dark:text-slate-200 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={formKeterangan}
                  onChange={(e) => setFormKeterangan(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 dark:border-slate-700 rounded-lg focus:ring-1 focus:ring-purple-600"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setEditingRekening(null)}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-purple-700 text-white font-semibold rounded-lg hover:bg-purple-800 disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                >
                  {submitting ? 'Menyimpan...' : 'Perbarui Rekening & Saldo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 4: KONFIRMASI KOSONGKAN DATA UNTUK INPUT DATA RIIL      */}
      {/* ============================================================ */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-zinc-200 dark:border-slate-700/80 animate-in fade-in">
            <div className="p-4 bg-rose-700 text-white font-bold text-sm flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Trash2 className="w-5 h-5" />
                <span>Kosongkan Semua Data Transaksi?</span>
              </div>
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="text-rose-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-xl text-rose-950 dark:text-rose-200 space-y-2">
                <div className="font-bold flex items-center space-x-1.5 text-rose-800 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>PERINGATAN PEMBERSIHAN DATA:</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Tindakan ini akan mengosongkan seluruh data transaksi uji coba, supplier, mitra, dan catatan upah untuk disiapkan menerima <strong>input data riil pembukuan PT Wijaya Agro</strong>.
                </p>
                <p className="text-[11px] leading-relaxed">
                  <em>Daftar 35 Master Item (Hasil Bumi &amp; Barang Dagang) serta Master Rekening tetap terjaga aman.</em>
                </p>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-zinc-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setShowResetConfirmModal(false)}
                  disabled={isResettingClean}
                  className="px-4 py-2 text-zinc-600 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-slate-800 rounded-lg font-semibold transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleExecuteReset}
                  disabled={isResettingClean}
                  className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white font-bold rounded-lg transition-colors shadow-xs cursor-pointer flex items-center space-x-1.5"
                >
                  {isResettingClean && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isResettingClean ? 'Mengosongkan...' : 'Ya, Kosongkan Data Sekarang'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Transaksi Terpadu Anak Perusahaan & Mitra (1 Transaksi) */}
      <ModalTransaksiAnakPerusahaan
        isOpen={Boolean(anakPerusahaanModalKode)}
        onClose={() => setAnakPerusahaanModalKode(null)}
        rekeningList={rekeningList}
        targetRekeningKode={anakPerusahaanModalKode || 'REK-DPPARABO'}
        onSuccess={(receipt) => {
          setSuccessMsg(
            'Transaksi terpadu Anak Perusahaan & Mitra berhasil disimpan dalam 1 transaksi!'
          );
          onRefresh();
          if (receipt && onSuccessReceipt) {
            onSuccessReceipt(receipt);
          }
        }}
      />

      {/* Modal 6: Titip / Kembalikan Dana Rekening Titip Uang Karyawan */}
      <ModalTransaksiRekeningTitip
        isOpen={Boolean(rekeningTitipModalKode)}
        onClose={() => setRekeningTitipModalKode(null)}
        rekeningList={rekeningList}
        targetRekeningKode={rekeningTitipModalKode || undefined}
        onSuccess={(receipt) => {
          setSuccessMsg(
            'Mutasi dana Rekening Titip Uang berhasil dicatat dan terhubung ke Rekening Koran Karyawan!'
          );
          onRefresh();
          if (receipt && onSuccessReceipt) {
            onSuccessReceipt(receipt);
          }
        }}
      />

      {/* Modal 7: Audit Rincian Dana Dititipkan & Belanja Rekening Titip */}
      <ModalAuditRekeningTitip
        kodeRekening={auditRekeningTitipKode}
        onClose={() => setAuditRekeningTitipKode(null)}
        onOpenTransfer={(kode) => setRekeningTitipModalKode(kode)}
        onOpenRekeningKoran={onOpenStatement}
      />

      {/* Modal 8: Audit Mutasi Rekening Kas/Bank & Divisi dengan Rekonsiliasi Saldo */}
      <ModalAuditMutasiRekening
        target={auditMutasiTarget}
        onClose={() => setAuditMutasiTarget(null)}
        onSaldoSynced={onRefresh}
      />

      {/* Modal 9: Tutup Buku Rekening Bulanan (Cut-off Saldo Awal & Arsip) */}
      <ModalTutupBukuRekening
        open={showTutupBukuModal}
        onClose={() => setShowTutupBukuModal(false)}
        onSaved={(msg) => {
          setSuccessMsg(msg);
          loadRiwayatUbahSaldo();
          onRefresh();
        }}
      />
    </div>
  );
};
