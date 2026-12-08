import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Printer,
  Download,
  FileDown,
  Receipt,
  FileSpreadsheet,
  Calendar,
  Building2,
  PiggyBank,
  Banknote,
  ArrowRightLeft,
  Wallet,
  TrendingDown,
  Filter,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Gift,
  CheckCircle2,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import {
  CatatanUpahHarian,
  DAFTAR_DIVISI,
  ProfilPerusahaan,
  Rekening,
  TransaksiPenggajian,
  getAnakPerusahaanKaryawanOptions,
} from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import { PrintReceiptModal, ReceiptData } from '../common/PrintReceiptModal.tsx';
import { buildThermalReceiptFromSlipGaji } from '../../utils/thermalPayrollReceipt.ts';
import { DownloadHistoryGajiButton } from './DownloadHistoryGajiButton.tsx';
import { resolveSlipCashTransfer } from './MenuPencairanGajiView.tsx';
import { ModalKembalikanTitipGaji } from './ModalKembalikanTitipGaji.tsx';
import {
  exportRekapPencairanGajiToPdf,
  exportRekapPencairanGajiToXlsx,
  RekapPencairanExportRow,
} from '../../utils/exportRekapPencairanGaji.ts';

interface RekapPencairanPenggajianViewProps {
  penggajianHistory: TransaksiPenggajian[];
  logHarianList: CatatanUpahHarian[];
  karyawanList?: KaryawanWithBon[];
  rekeningList?: Rekening[];
  onOpenSlip: (slip: TransaksiPenggajian) => void;
  onOpenBonus?: (idKry?: string) => void;
  onRefreshAll?: () => void;
  onFeedback?: (msg: string) => void;
}

const NAMA_BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function parseDmyMonthYear(dmy?: string): { bulan: number; tahun: number } | null {
  if (!dmy) return null;
  const parts = String(dmy).split('/');
  if (parts.length < 3) return null;
  const bulan = Number(parts[1]);
  const tahun = Number(parts[2]);
  if (!bulan || !tahun) return null;
  return { bulan, tahun };
}

function resolvePeriodGroupKey(g: TransaksiPenggajian): { key: string; label: string } {
  const pb = String(g.periodeBulan || '').trim();
  const pbLower = pb.toLowerCase();
  const parsedTgl = parseDmyMonthYear(g.tanggal);
  for (let i = 0; i < NAMA_BULAN.length; i++) {
    if (pbLower.includes(NAMA_BULAN[i].toLowerCase())) {
      const yrMatch = pb.match(/\b(20\d{2})\b/);
      const yr = yrMatch ? Number(yrMatch[1]) : parsedTgl?.tahun || new Date().getFullYear();
      return {
        key: `${yr}-${String(i + 1).padStart(2, '0')}`,
        label: `${NAMA_BULAN[i]} ${yr}`,
      };
    }
  }
  if (parsedTgl) {
    return {
      key: `${parsedTgl.tahun}-${String(parsedTgl.bulan).padStart(2, '0')}`,
      label: `${NAMA_BULAN[parsedTgl.bulan - 1] || parsedTgl.bulan} ${parsedTgl.tahun}`,
    };
  }
  return { key: pb || 'OTHER', label: pb || '-' };
}

function getSlipSortOrder(a: TransaksiPenggajian, b: TransaksiPenggajian): number {
  const toDayMs = (g: TransaksiPenggajian) => {
    const p = String(g.tanggal || '').split('/');
    const d = p.length >= 3 ? Number(p[0]) : 1;
    const m = p.length >= 3 ? Number(p[1]) : 1;
    const y = p.length >= 3 ? Number(p[2]) : 2026;
    return new Date(y, m - 1, d).getTime();
  };
  const dayDiff = toDayMs(b) - toDayMs(a);
  if (dayDiff !== 0) return dayDiff;
  const idDiff = String(b.id || '').localeCompare(String(a.id || ''));
  if (idDiff !== 0) return idDiff;
  return String(b.jam || '').localeCompare(String(a.jam || ''));
}

export const RekapPencairanPenggajianView: React.FC<RekapPencairanPenggajianViewProps> = ({
  penggajianHistory,
  logHarianList,
  karyawanList = [],
  rekeningList = [],
  onOpenSlip,
  onOpenBonus,
  onRefreshAll,
  onFeedback,
}) => {
  const now = new Date();
  const [viewMode, setViewMode] = useState<'GABUNG_KARYAWAN' | 'PER_SLIP'>('GABUNG_KARYAWAN');
  const [kategoriFilter, setKategoriFilter] = useState<'GAJI_RUTIN' | 'BONUS' | 'SEMUA'>('GAJI_RUTIN');
  const [filterBulan, setFilterBulan] = useState<string>('ALL'); // 'ALL' atau 'MM-YYYY'
  const [filterDivisi, setFilterDivisi] = useState<string>('ALL');
  const [filterKondisi, setFilterKondisi] = useState<
    'ALL' | 'HANYA_BONUS' | 'ADA_TITIPAN' | 'ADA_POTONG_BON' | 'CASH_ONLY' | 'TRANSFER_ONLY' | 'CAIR_PENUH'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [thermalReceipt, setThermalReceipt] = useState<ReceiptData | null>(null);
  const [profilPerusahaan, setProfilPerusahaan] = useState<ProfilPerusahaan | null>(null);
  const [titipToReturn, setTitipToReturn] = useState<{
    slip: TransaksiPenggajian;
    saldoTitipAktif?: number;
  } | null>(null);
  // Default: rincian tiap termin langsung tampil (expanded) untuk semua karyawan yang ambil gaji secara termin
  const [collapsedTerminGroups, setCollapsedTerminGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .getProfilPerusahaan()
      .then((p) => {
        if (p) setProfilPerusahaan(p);
      })
      .catch(() => null);
  }, []);

  const empMap = useMemo(() => {
    const m = new Map<string, KaryawanWithBon>();
    for (const k of karyawanList) m.set(k.id, k);
    return m;
  }, [karyawanList]);

  const rekNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rekeningList) m.set(r.kode.toUpperCase(), r.nama);
    return m;
  }, [rekeningList]);

  const upahByIdMap = useMemo(() => {
    const m = new Map<string, CatatanUpahHarian>();
    for (const u of logHarianList) m.set(u.id, u);
    return m;
  }, [logHarianList]);

  // Kumpulkan daftar bulan-tahun yang ada dari slip penggajian
  const availablePeriods = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sortVal: number }>();
    const curKey = `${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
    map.set(curKey, {
      key: curKey,
      label: `${NAMA_BULAN[now.getMonth()]} ${now.getFullYear()}`,
      sortVal: now.getFullYear() * 100 + (now.getMonth() + 1),
    });
    for (const g of penggajianHistory) {
      const parsed = parseDmyMonthYear(g.tanggal);
      if (!parsed) continue;
      const key = `${String(parsed.bulan).padStart(2, '0')}-${parsed.tahun}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: `${NAMA_BULAN[parsed.bulan - 1] || parsed.bulan} ${parsed.tahun}`,
          sortVal: parsed.tahun * 100 + parsed.bulan,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.sortVal - a.sortVal);
  }, [penggajianHistory]);

  const baseScopedList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return penggajianHistory.filter((g) => {
      if (filterDivisi !== 'ALL' && g.divisi !== filterDivisi) return false;
      if (filterBulan !== 'ALL') {
        const parsed = parseDmyMonthYear(g.tanggal);
        if (!parsed) return false;
        const key = `${String(parsed.bulan).padStart(2, '0')}-${parsed.tahun}`;
        if (key !== filterBulan) return false;
      }
      if (q) {
        const hay = `${g.slipNomor} ${g.namaKaryawan} ${g.nikKaryawan} ${g.divisi} ${g.periodeBulan} ${g.jenisBonus || ''} ${g.rekeningSumber} ${g.keterangan || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [penggajianHistory, filterDivisi, filterBulan, searchQuery]);

  const bonusSlipsInScope = useMemo(
    () =>
      baseScopedList
        .filter((g) => Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS')
        .sort(getSlipSortOrder),
    [baseScopedList]
  );

  const regularSlipsInScopeCount = useMemo(
    () =>
      baseScopedList.filter((g) => !Boolean(g.isBonusKaryawan) && g.tipeGaji !== 'BONUS').length,
    [baseScopedList]
  );

  const totalBonusInScope = useMemo(
    () =>
      bonusSlipsInScope.reduce(
        (sum, b) => sum + Math.max(0, Number(b.bonus) || Number(b.totalGajiKotor) || 0),
        0
      ),
    [bonusSlipsInScope]
  );

  const filteredList = useMemo(() => {
    return baseScopedList.filter((g) => {
      const titip = Math.max(0, Number(g.nominalDititipkan) || 0);
      const potBon = Math.max(0, Number(g.potonganKasbon) || 0);
      const isBonus = Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS';
      const ct = resolveSlipCashTransfer(g);

      if (kategoriFilter === 'GAJI_RUTIN' && isBonus) return false;
      if (kategoriFilter === 'BONUS' && !isBonus) return false;
      if (filterKondisi === 'HANYA_BONUS' && !isBonus) return false;
      if (filterKondisi === 'ADA_TITIPAN' && titip <= 0) return false;
      if (filterKondisi === 'ADA_POTONG_BON' && potBon <= 0) return false;
      if (filterKondisi === 'CASH_ONLY' && ct.cash <= 0) return false;
      if (filterKondisi === 'TRANSFER_ONLY' && ct.transfer <= 0) return false;
      if (filterKondisi === 'CAIR_PENUH' && (titip > 0 || potBon > 0)) return false;
      return true;
    });
  }, [baseScopedList, kategoriFilter, filterKondisi]);

  const getSlipTotalUangTitip = (g: TransaksiPenggajian): number => {
    if (g.saldoTitipAkhir !== undefined) return Math.max(0, Number(g.saldoTitipAkhir) || 0);
    const titipBaru = Math.max(0, Number(g.nominalDititipkan) || 0);
    const empTitip = Math.max(0, Number(empMap.get(g.idKaryawan)?.totalTitipHasilPanen) || 0);
    return Math.max(titipBaru, empTitip);
  };

  interface MergedEmployeePeriodRow {
    groupKey: string;
    idKaryawan: string;
    nikKaryawan: string;
    namaKaryawan: string;
    divisi: string;
    periodeLabel: string;
    slips: TransaksiPenggajian[]; // sorted newest -> oldest
    slipsAsc: TransaksiPenggajian[]; // sorted oldest -> newest (Termin 1 -> Termin N)
    latestSlip: TransaksiPenggajian;
    gajiKotor: number;
    piutangAwal: number;
    totalTitipVal: number;
    titipBaru: number;
    pakaiTitip: number;
    potongBon: number;
    cash: number;
    transfer: number;
    sinkron: number;
    bankLabels: string[];
    sisaBonAkhir: number;
    sisaTerminAktif: number;
    slipDenganTitip?: TransaksiPenggajian;
    isBonusRow?: boolean;
    jenisBonus?: string;
  }

  const mergedRows = useMemo<MergedEmployeePeriodRow[]>(() => {
    const map = new Map<string, { periodLabel: string; slips: TransaksiPenggajian[] }>();
    for (const g of filteredList) {
      const pg = resolvePeriodGroupKey(g);
      const isBonus = Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS';
      // Pisahkan slip Bonus Karyawan ke baris tersendiri agar tidak bercampur dengan termin gaji rutin
      const gk = isBonus
        ? `${g.idKaryawan}__${pg.key}__BONUS__${g.id}`
        : `${g.idKaryawan}__${pg.key}`;
      const existing = map.get(gk);
      if (existing) {
        existing.slips.push(g);
      } else {
        map.set(gk, { periodLabel: pg.label, slips: [g] });
      }
    }

    const result: MergedEmployeePeriodRow[] = [];
    for (const [groupKey, entry] of map.entries()) {
      const sortedDesc = [...entry.slips].sort(getSlipSortOrder);
      const latestSlip = sortedDesc[0];
      let gajiKotor = 0;
      let potongBon = 0;
      let cash = 0;
      let transfer = 0;
      let sinkron = 0;
      let titipBaru = 0;
      let pakaiTitip = 0;
      const bankSet = new Set<string>();
      let slipDenganTitip: TransaksiPenggajian | undefined;
      const allSettledUpahIdsInGroup = new Set<string>();

      for (const s of sortedDesc) {
        for (const uid of s.daftarUpahHarianIds || []) {
          allSettledUpahIdsInGroup.add(uid);
        }
        gajiKotor += Number(s.totalGajiKotor) || 0;
        potongBon += Number(s.potonganKasbon) || 0;
        const ct = resolveSlipCashTransfer(s);
        cash += ct.cash;
        transfer += ct.transfer;
        sinkron += ct.sinkron;
        if (ct.bankLabel) {
          bankSet.add(rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel);
        }
        const tb = Math.max(0, Number(s.nominalDititipkan) || 0);
        titipBaru += tb;
        pakaiTitip += Math.max(0, Number(s.nominalPakaiTitipan) || 0);
        if (tb > 0 && !slipDenganTitip) {
          slipDenganTitip = s;
        }
      }

      const sisaBonAkhir =
        latestSlip.sisaKasbonAkhir !== undefined
          ? Math.max(0, Number(latestSlip.sisaKasbonAkhir) || 0)
          : Math.max(0, (Number(latestSlip.totalKasbonAwal) || 0) - (Number(latestSlip.potonganKasbon) || 0));
      const maxPiutangRaw = Math.max(...sortedDesc.map((s) => Number(s.totalKasbonAwal) || 0));
      const piutangAwal = Math.max(maxPiutangRaw, potongBon + sisaBonAkhir);
      const totalTitipVal = getSlipTotalUangTitip(latestSlip);

      let sisaTerminAktif = 0;
      for (const s of sortedDesc) {
        const carryId = s.idUpahSisaTerkait;
        if (carryId) {
          if (allSettledUpahIdsInGroup.has(carryId)) continue;
          const carryRow = upahByIdMap.get(carryId);
          if (carryRow) {
            if (carryRow.status === 'TERCATAT') {
              sisaTerminAktif += Number(carryRow.totalUpahHarian) || 0;
            }
          } else if (s.id === latestSlip.id) {
            sisaTerminAktif += Math.max(0, Number(s.nominalSisaBelumCair) || 0);
          }
        }
      }

      const sortedAsc = [...sortedDesc].reverse();

      result.push({
        groupKey,
        idKaryawan: latestSlip.idKaryawan,
        nikKaryawan: latestSlip.nikKaryawan,
        namaKaryawan: latestSlip.namaKaryawan,
        divisi: latestSlip.divisi,
        periodeLabel: sortedDesc.length === 1 ? latestSlip.periodeBulan : entry.periodLabel,
        slips: sortedDesc,
        slipsAsc: sortedAsc,
        latestSlip,
        gajiKotor,
        piutangAwal,
        totalTitipVal,
        titipBaru,
        pakaiTitip,
        potongBon,
        cash,
        transfer,
        sinkron,
        bankLabels: Array.from(bankSet),
        sisaBonAkhir,
        sisaTerminAktif,
        slipDenganTitip,
        isBonusRow: Boolean(latestSlip.isBonusKaryawan) || latestSlip.tipeGaji === 'BONUS',
        jenisBonus: latestSlip.jenisBonus,
      });
    }

    return result.sort((a, b) => getSlipSortOrder(a.latestSlip, b.latestSlip));
  }, [filteredList, empMap, rekNameMap, upahByIdMap]);

  const totals = useMemo(() => {
    let gajiKotor = 0;
    let totalPiutangAwal = 0;
    let totalUangTitip = 0;
    let potongBon = 0;
    let totalCash = 0;
    let totalTransfer = 0;
    let dititipkan = 0;
    let sisaBonAkhir = 0;
    let countTitip = 0;
    let countPotongBon = 0;
    let totalBonus = 0;
    let countBonus = 0;

    if (viewMode === 'GABUNG_KARYAWAN') {
      for (const r of mergedRows) {
        gajiKotor += r.gajiKotor;
        totalPiutangAwal += r.piutangAwal;
        totalUangTitip += r.totalTitipVal;
        potongBon += r.potongBon;
        totalCash += r.cash;
        totalTransfer += r.transfer;
        dititipkan += r.titipBaru;
        sisaBonAkhir += r.sisaBonAkhir;
        if (r.titipBaru > 0) countTitip += 1;
        if (r.potongBon > 0) countPotongBon += 1;
        if (r.isBonusRow) {
          totalBonus += r.gajiKotor;
          countBonus += 1;
        }
      }
    } else {
      for (const g of filteredList) {
        const kotor = Number(g.totalGajiKotor) || 0;
        const piutangAwal = Number(g.totalKasbonAwal) || 0;
        const pot = Number(g.potonganKasbon) || 0;
        const sisa = Number(g.sisaKasbonAkhir) || Math.max(0, piutangAwal - pot);
        const titipBaru = Math.max(0, Number(g.nominalDititipkan) || 0);
        const uangTitipVal = getSlipTotalUangTitip(g);
        const ct = resolveSlipCashTransfer(g);

        gajiKotor += kotor;
        totalPiutangAwal += piutangAwal;
        totalUangTitip += uangTitipVal;
        potongBon += pot;
        totalCash += ct.cash;
        totalTransfer += ct.transfer;
        dititipkan += titipBaru;
        sisaBonAkhir += sisa;
        if (titipBaru > 0) countTitip += 1;
        if (pot > 0) countPotongBon += 1;
        if (Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS') {
          totalBonus += kotor;
          countBonus += 1;
        }
      }
    }

    return {
      gajiKotor,
      totalPiutangAwal,
      totalUangTitip,
      potongBon,
      totalCash,
      totalTransfer,
      diambilCashTf: totalCash + totalTransfer,
      dititipkan,
      sisaBonAkhir,
      countTitip,
      countPotongBon,
      totalBonus,
      countBonus,
    };
  }, [viewMode, mergedRows, filteredList, empMap]);

  const handleOpenThermal = (slip: TransaksiPenggajian) => {
    const idSet = new Set(slip.daftarUpahHarianIds || []);
    const matchedLogs = logHarianList.filter(
      (u) => u.idPayrollSettlement === slip.id || idSet.has(u.id)
    );
    setThermalReceipt(buildThermalReceiptFromSlipGaji(slip, matchedLogs));
  };

  const handleExportCsv = () => {
    if (filteredList.length === 0) return;
    const headers = [
      'No. Slip',
      'Tanggal Cair',
      'Jam',
      'NIK',
      'Nama Karyawan',
      'Divisi Pembayar',
      'Periode',
      'Gaji Kotor (Rp)',
      'Total Piutang (Rp)',
      'Total Uang Titip (Rp)',
      'Titip Sisa Gaji Baru (Rp)',
      'Bon Dipotong (Rp)',
      'Uang Diterima - Cash (Rp)',
      'Uang Diterima - Transfer (Rp)',
      'Rekening / Bank',
      'Total Bon Akhir / Sisa Bon (Rp)',
      'Keterangan',
    ];

    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const rows = filteredList.map((g) => {
      const kotor = Number(g.totalGajiKotor) || 0;
      const piutangAwal = Number(g.totalKasbonAwal) || 0;
      const pot = Number(g.potonganKasbon) || 0;
      const sisa = Number(g.sisaKasbonAkhir) || Math.max(0, piutangAwal - pot);
      const titipBaru = Math.max(0, Number(g.nominalDititipkan) || 0);
      const uangTitipVal = getSlipTotalUangTitip(g);
      const ct = resolveSlipCashTransfer(g);

      return [
        g.slipNomor,
        g.tanggal,
        g.jam,
        g.nikKaryawan,
        g.namaKaryawan,
        g.divisi,
        g.periodeBulan,
        kotor,
        piutangAwal,
        uangTitipVal,
        titipBaru,
        pot,
        ct.cash,
        ct.transfer,
        g.rekeningSumber,
        sisa,
        g.keterangan || '',
      ]
        .map(escapeCsv)
        .join(',');
    });

    rows.push(
      [
        'TOTAL',
        '',
        '',
        '',
        `${filteredList.length} Slip Pencairan`,
        filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
        filterBulan === 'ALL' ? 'Semua Bulan' : filterBulan,
        totals.gajiKotor,
        totals.totalPiutangAwal,
        totals.totalUangTitip,
        totals.dititipkan,
        totals.potongBon,
        totals.totalCash,
        totals.totalTransfer,
        '',
        totals.sisaBonAkhir,
        '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Pencairan_Penggajian_${filterBulan === 'ALL' ? 'Semua' : filterBulan}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onFeedback?.(`Rekap Penggajian (${filteredList.length} slip) berhasil diunduh ke CSV.`);
  };

  const periodTitle =
    filterBulan === 'ALL'
      ? 'Semua Periode'
      : availablePeriods.find((p) => p.key === filterBulan)?.label || filterBulan;

  const multiTerminGroupKeys = useMemo(
    () => mergedRows.filter((r) => r.slipsAsc.length > 1).map((r) => r.groupKey),
    [mergedRows]
  );

  const allTerminCollapsed =
    multiTerminGroupKeys.length > 0 &&
    multiTerminGroupKeys.every((gk) => Boolean(collapsedTerminGroups[gk]));

  const toggleAllTerminBreakdown = () => {
    if (allTerminCollapsed) {
      setCollapsedTerminGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const gk of multiTerminGroupKeys) next[gk] = true;
      setCollapsedTerminGroups(next);
    }
  };

  const toggleSingleTerminGroup = (groupKey: string) => {
    setCollapsedTerminGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const buildExportRows = (): RekapPencairanExportRow[] => {
    if (viewMode === 'GABUNG_KARYAWAN') {
      return mergedRows.map((r, idx) => ({
        no: idx + 1,
        kodeAtauSlip:
          r.slipsAsc.length === 1
            ? r.latestSlip.slipNomor
            : `${r.slipsAsc.length} Termin (${r.slipsAsc.map((s) => s.slipNomor.slice(-4)).join(', ')})`,
        tanggalAtauStatus:
          r.slipsAsc.length === 1
            ? `${r.latestSlip.tanggal} · ${r.latestSlip.jam}`
            : `${r.slipsAsc.length} Termin · ${Array.from(new Set(r.slipsAsc.map((s) => s.tanggal))).join(', ')}`,
        namaKaryawan: r.namaKaryawan,
        nik: r.nikKaryawan,
        divisi: r.divisi,
        periode: r.periodeLabel,
        gajiKotor: r.gajiKotor,
        totalPiutang: r.piutangAwal,
        totalUangTitip: r.totalTitipVal,
        titipBaruDariGaji: r.titipBaru,
        pakaiTitipan: r.pakaiTitip,
        bonDipotong: r.potongBon,
        uangDiterimaCash: r.cash,
        uangDiterimaTransfer: r.transfer,
        bankLabel: r.bankLabels.join(', '),
        totalBonAkhir: r.sisaBonAkhir,
        keterangan: r.slipsAsc.map((s) => s.keterangan || '').filter(Boolean).join(' | '),
        terminDetails:
          r.slipsAsc.length > 1
            ? r.slipsAsc.map((s, tIdx) => {
                const ct = resolveSlipCashTransfer(s);
                const piutangT = Number(s.totalKasbonAwal) || 0;
                const potT = Number(s.potonganKasbon) || 0;
                const sisaT =
                  s.sisaKasbonAkhir !== undefined
                    ? Math.max(0, Number(s.sisaKasbonAkhir) || 0)
                    : Math.max(0, piutangT - potT);
                return {
                  terminKe: tIdx + 1,
                  totalTermin: r.slipsAsc.length,
                  slipNomor: s.slipNomor,
                  tanggal: s.tanggal,
                  jam: s.jam,
                  gajiKotor: Number(s.totalGajiKotor) || 0,
                  totalPiutang: piutangT,
                  totalUangTitip: getSlipTotalUangTitip(s),
                  titipBaruDariGaji: Math.max(0, Number(s.nominalDititipkan) || 0),
                  pakaiTitipan: Math.max(0, Number(s.nominalPakaiTitipan) || 0),
                  bonDipotong: potT,
                  uangDiterimaCash: ct.cash,
                  uangDiterimaTransfer: ct.transfer,
                  bankLabel: ct.bankLabel
                    ? rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel
                    : '',
                  totalBonAkhir: sisaT,
                  sisaBelumCairSaatItu: Math.max(0, Number(s.nominalSisaBelumCair) || 0),
                  keterangan: s.keterangan || '',
                };
              })
            : undefined,
      }));
    }
    return filteredList.map((g, idx) => {
      const kotor = Number(g.totalGajiKotor) || 0;
      const piutangAwal = Number(g.totalKasbonAwal) || 0;
      const pot = Number(g.potonganKasbon) || 0;
      const sisa = Number(g.sisaKasbonAkhir) || Math.max(0, piutangAwal - pot);
      const titipBaru = Math.max(0, Number(g.nominalDititipkan) || 0);
      const uangTitipVal = getSlipTotalUangTitip(g);
      const ct = resolveSlipCashTransfer(g);

      return {
        no: idx + 1,
        kodeAtauSlip: g.slipNomor,
        tanggalAtauStatus: `${g.tanggal} · ${g.jam}`,
        namaKaryawan: g.namaKaryawan,
        nik: g.nikKaryawan,
        divisi: g.divisi,
        periode: g.periodeBulan,
        gajiKotor: kotor,
        totalPiutang: piutangAwal,
        totalUangTitip: uangTitipVal,
        titipBaruDariGaji: titipBaru,
        bonDipotong: pot,
        uangDiterimaCash: ct.cash,
        uangDiterimaTransfer: ct.transfer,
        bankLabel: ct.bankLabel
          ? rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel
          : '',
        totalBonAkhir: sisa,
        keterangan: g.keterangan || '',
      };
    });
  };

  const handleExportPdf = () => {
    if (filteredList.length === 0) return;
    const res = exportRekapPencairanGajiToPdf(buildExportRows(), {
      judul: 'Rekap Pencairan Penggajian Karyawan',
      subjudul:
        viewMode === 'GABUNG_KARYAWAN'
          ? 'Rekap Resmi Gabung Per Karyawan (Cash + Transfer + Termin) · Potong Bon & Sisa Bon'
          : 'Rekap Resmi Per Slip Pencairan · Cash / Transfer · Potong Bon & Sisa Bon',
      periodeLabel: periodTitle,
      divisiLabel: filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
      modeLabel: viewMode === 'GABUNG_KARYAWAN' ? 'PER_KARYAWAN' : 'PER_SLIP',
      profilPerusahaan,
    });
    onFeedback?.(`PDF Rekap Penggajian (${res.totalPages} halaman) berhasil diunduh: ${res.fileName}`);
  };

  const handleExportXlsx = () => {
    if (filteredList.length === 0) return;
    const fn = exportRekapPencairanGajiToXlsx(buildExportRows(), {
      judul: 'Rekap Pencairan Penggajian Karyawan',
      subjudul:
        viewMode === 'GABUNG_KARYAWAN'
          ? 'Rekap Resmi Gabung Per Karyawan'
          : 'Rekap Resmi Per Slip Pencairan',
      periodeLabel: periodTitle,
      divisiLabel: filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
      modeLabel: viewMode === 'GABUNG_KARYAWAN' ? 'PER_KARYAWAN' : 'PER_SLIP',
      profilPerusahaan,
    });
    onFeedback?.(`Excel Rekap Penggajian (${viewMode === 'GABUNG_KARYAWAN' ? mergedRows.length + ' karyawan' : filteredList.length + ' slip'}) berhasil diunduh: ${fn}`);
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden space-y-5 p-5">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
        <div>
          <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Rekap Pencairan Penggajian Karyawan</span>
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Rekap resmi per slip pencairan: Gaji Kotor, Total Piutang, Total Uang Titip, Bon Dipotong, Uang Diterima (Cash / Transfer), dan Total Bon (Sisa Akhir).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('GABUNG_KARYAWAN')}
              className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                viewMode === 'GABUNG_KARYAWAN'
                  ? 'bg-emerald-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Gabungkan pencairan bertahap (Cash + Transfer) milik karyawan yang sama pada periode yang sama menjadi 1 baris"
            >
              Gabung Per Karyawan ({mergedRows.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('PER_SLIP')}
              className={`px-2.5 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                viewMode === 'PER_SLIP'
                  ? 'bg-sky-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
              title="Tampilkan tiap slip pencairan sebagai baris terpisah"
            >
              Per Slip ({filteredList.length})
            </button>
          </div>
          {viewMode === 'GABUNG_KARYAWAN' && multiTerminGroupKeys.length > 0 && (
            <button
              type="button"
              onClick={toggleAllTerminBreakdown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sky-300 border border-zinc-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Tampilkan atau sembunyikan baris rincian pencairan per termin"
            >
              {allTerminCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {allTerminCollapsed
                  ? `Tampilkan Rincian Termin (${multiTerminGroupKeys.length})`
                  : `Sembunyikan Rincian Termin (${multiTerminGroupKeys.length})`}
              </span>
            </button>
          )}
          {onOpenBonus && (
            <button
              type="button"
              onClick={() => onOpenBonus()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              title="Catat & cairkan bonus karyawan (kinerja, proyek/apps, target, THR)"
            >
              <Gift className="w-3.5 h-3.5" />
              <span>+ Bonus Karyawan</span>
            </button>
          )}
          <button
            type="button"
            disabled={filteredList.length === 0}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
            title="Unduh Rekap Penggajian ke file PDF A4 Landscape"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>
          <button
            type="button"
            disabled={filteredList.length === 0}
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
            title="Unduh Rekap Penggajian ke file Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Unduh Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            disabled={filteredList.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 border border-zinc-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Category Switcher: Penggajian Rutin vs Bonus Karyawan (Sudah Cair) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/70 border border-zinc-800 rounded-xl p-2">
        <div className="inline-flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setKategoriFilter('GAJI_RUTIN');
              if (filterKondisi === 'HANYA_BONUS') setFilterKondisi('ALL');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              kategoriFilter === 'GAJI_RUTIN'
                ? 'bg-emerald-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/70'
            }`}
          >
            Penggajian Rutin ({regularSlipsInScopeCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setKategoriFilter('BONUS');
              if (filterKondisi === 'HANYA_BONUS') setFilterKondisi('ALL');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
              kategoriFilter === 'BONUS'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-amber-300 hover:bg-amber-950/50'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Bonus Karyawan · Sudah Cair ({bonusSlipsInScope.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setKategoriFilter('SEMUA');
              if (filterKondisi === 'HANYA_BONUS') setFilterKondisi('ALL');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              kategoriFilter === 'SEMUA'
                ? 'bg-zinc-700 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/70'
            }`}
          >
            Semua ({regularSlipsInScopeCount + bonusSlipsInScope.length})
          </button>
        </div>
        {bonusSlipsInScope.length > 0 && (
          <div className="text-[11px] text-zinc-400 px-2 font-mono tabular-nums">
            Total Bonus Sudah Cair: <span className="text-amber-300 font-bold">{formatRupiah(totalBonusInScope)}</span>
          </div>
        )}
      </div>

      {/* 5-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="uppercase tracking-wider font-semibold">
              {kategoriFilter === 'BONUS' ? 'Total Bonus Sudah Cair' : 'Total Gaji Kotor'}
            </span>
            <Wallet className="w-3.5 h-3.5 text-zinc-500" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-zinc-100">
            {formatRupiah(totals.gajiKotor)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {filteredList.length} slip · {periodTitle}
            {kategoriFilter === 'SEMUA' && totals.totalBonus > 0 && (
              <span className="text-amber-400"> · Bonus: {formatRupiah(totals.totalBonus)}</span>
            )}
          </div>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="uppercase tracking-wider font-semibold">Bon Dipotong</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-rose-400">
            {totals.potongBon > 0 ? `-${formatRupiah(totals.potongBon)}` : 'Rp 0'}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {totals.countPotongBon} slip · Sisa Bon: {formatRupiah(totals.sisaBonAkhir)}
          </div>
        </div>

        <div className="bg-zinc-950 border border-emerald-900/50 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-emerald-300">
            <span className="uppercase tracking-wider font-semibold">Diterima Cash</span>
            <Banknote className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-emerald-400">
            {formatRupiah(totals.totalCash)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Tunai keluar dari Kasir (KAS01)
          </div>
        </div>

        <div className="bg-zinc-950 border border-sky-900/50 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-sky-300">
            <span className="uppercase tracking-wider font-semibold">Diterima Transfer</span>
            <ArrowRightLeft className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-sky-300">
            {formatRupiah(totals.totalTransfer)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Transfer via Rekening Bank PT
          </div>
        </div>

        <div className="bg-zinc-950 border border-amber-900/60 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-amber-300">
            <span className="uppercase tracking-wider font-semibold">Dititipkan (Gaji)</span>
            <PiggyBank className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-amber-300">
            {formatRupiah(totals.dititipkan)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {totals.countTitip} slip dengan titipan sisa gaji
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama karyawan / no. slip..."
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <select
            value={filterBulan}
            onChange={(e) => setFilterBulan(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Semua Bulan Pencairan</option>
            {availablePeriods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <select
            value={filterDivisi}
            onChange={(e) => setFilterDivisi(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Semua Divisi &amp; Anak Perusahaan</option>
            <optgroup label="Divisi Operasional Wijaya Agro">
              {DAFTAR_DIVISI.map((d) => (
                <option key={d.id} value={d.nama}>
                  {d.nama}
                </option>
              ))}
            </optgroup>
            <optgroup label="Anak Perusahaan (Divisi Bayangan)">
              {getAnakPerusahaanKaryawanOptions(rekeningList).map((ap) => (
                <option key={ap.nama} value={ap.nama}>
                  {ap.nama} (Anak Perusahaan)
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <select
            value={filterKondisi}
            onChange={(e) => {
              const val = e.target.value as any;
              setFilterKondisi(val);
              if (val === 'HANYA_BONUS') {
                setKategoriFilter('BONUS');
              }
            }}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Semua Kondisi Pencairan</option>
            <option value="HANYA_BONUS">Khusus Bonus Karyawan</option>
            <option value="CASH_ONLY">Pencairan Cash (Tunai)</option>
            <option value="TRANSFER_ONLY">Pencairan Transfer Bank</option>
            <option value="ADA_POTONG_BON">Ada Potongan Piutang / Bon</option>
            <option value="ADA_TITIPAN">Ada Titipan Sisa Gaji</option>
            <option value="CAIR_PENUH">Cair Penuh (Tanpa Bon &amp; Titip)</option>
          </select>
        </div>
      </div>

      {/* Ringkasan Bonus Sudah Cair (tampil saat tab Penggajian Rutin agar bonus langsung terlihat terpisah) */}
      {kategoriFilter === 'GAJI_RUTIN' && bonusSlipsInScope.length > 0 && (
        <div className="bg-zinc-950/90 border border-amber-500/30 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-950/25 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Gift className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-bold text-amber-200">
                Bonus Karyawan — Sudah Cair ({periodTitle})
              </span>
              <span className="text-zinc-600">·</span>
              <span className="text-[11px] text-zinc-400">
                Terpisah dari tabel Penggajian Rutin di bawah
              </span>
            </div>
            <button
              type="button"
              onClick={() => setKategoriFilter('BONUS')}
              className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Buka Tab Bonus ({bonusSlipsInScope.length})
            </button>
          </div>
          <div className="divide-y divide-zinc-800/60">
            {bonusSlipsInScope.map((b) => {
              const ct = resolveSlipCashTransfer(b);
              const bankLabel = ct.bankLabel
                ? rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel
                : '';
              const nom = Math.max(0, Number(b.bonus) || Number(b.totalGajiKotor) || 0);
              return (
                <div
                  key={b.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-zinc-800/30 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-zinc-100">{b.namaKaryawan}</span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-amber-300 font-semibold">
                        {/^bonus\b/i.test(String(b.periodeBulan || '').trim())
                          ? b.periodeBulan
                          : `Bonus Bulan ${b.periodeBulan}`}
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Sudah Cair
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {b.divisi} · {b.jenisBonus || 'Bonus Karyawan'} ·{' '}
                      <span className="font-mono text-zinc-300">{b.tanggal}</span> ·{' '}
                      <span className="font-mono text-zinc-500">{b.slipNomor}</span>
                      {ct.transfer > 0 && bankLabel ? (
                        <span className="text-sky-300"> · Transfer {bankLabel}</span>
                      ) : ct.cash > 0 ? (
                        <span className="text-emerald-400"> · Tunai KAS01</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums font-bold text-amber-300 text-sm">
                      {formatRupiah(nom)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSlip(b)}
                      className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-3 h-3 text-emerald-400" />
                      <span>Slip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenThermal(b)}
                      className="px-2 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Receipt className="w-3 h-3" />
                      <span>Thermal</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Rekap Ledger Table */}
      <div className="overflow-x-auto border border-zinc-800 rounded-xl">
        <table className="w-full text-left text-xs text-zinc-300 border-collapse">
          <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
            <tr>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800">
                No. Slip &amp; Tgl
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800">
                Karyawan &amp; Periode
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right">
                {kategoriFilter === 'BONUS' ? 'Nominal Bonus' : 'Gaji Kotor'}
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right">
                Total Piutang
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right text-amber-300">
                Total Uang Titip
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right text-rose-300">
                Bon Dipotong
              </th>
              <th
                colSpan={2}
                className="py-1.5 px-3 border-b border-r border-zinc-800 text-center bg-emerald-950/50 text-emerald-300"
              >
                Uang Yang Diterima
              </th>
              <th
                rowSpan={2}
                className="py-2.5 px-3 border-b border-r border-zinc-800 text-right bg-rose-950/40 text-rose-300"
              >
                Total Bon
                <span className="block text-[9px] font-normal text-rose-400/80 normal-case">
                  (Sisa Akhir)
                </span>
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-zinc-800 text-center">
                Aksi
              </th>
            </tr>
            <tr>
              <th className="py-1.5 px-3 border-b border-r border-zinc-800 text-right bg-emerald-950/30 text-emerald-300">
                Cash
              </th>
              <th className="py-1.5 px-3 border-b border-r border-zinc-800 text-right bg-sky-950/30 text-sky-300">
                Transfer
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {filteredList.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-zinc-500">
                  Belum ada data pencairan penggajian yang sesuai filter.
                </td>
              </tr>
            ) : viewMode === 'GABUNG_KARYAWAN' ? (
              mergedRows.map((row) => {
                const isMultiTermin = row.slipsAsc.length > 1;
                const isTerminExpanded = isMultiTermin && !collapsedTerminGroups[row.groupKey];

                return (
                  <React.Fragment key={row.groupKey}>
                    <tr className="hover:bg-zinc-800/40 transition-colors">
                      <td className="py-2.5 px-3 whitespace-nowrap border-r border-zinc-800/60">
                        {!isMultiTermin ? (
                          <>
                            <div className="font-mono font-bold text-zinc-200">{row.latestSlip.slipNomor}</div>
                            <div className="text-[11px] text-zinc-500 font-mono">
                              {row.latestSlip.tanggal} · {row.latestSlip.jam}
                            </div>
                          </>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleSingleTerminGroup(row.groupKey)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                                title={
                                  isTerminExpanded
                                    ? 'Klik untuk menyembunyikan rincian tiap termin'
                                    : 'Klik untuk menampilkan rincian tiap termin'
                                }
                              >
                                {isTerminExpanded ? (
                                  <ChevronDown className="w-3 h-3" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                                <span>{row.slipsAsc.length} Termin</span>
                              </button>
                              <span className="font-mono text-[11px] text-zinc-400">
                                {Array.from(new Set(row.slipsAsc.map((s) => s.tanggal))).join(', ')}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 pl-0.5">
                              {row.slipsAsc.map((s, idx) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => onOpenSlip(s)}
                                  className="font-mono text-[10px] text-zinc-400 hover:text-emerald-300 underline underline-offset-2 cursor-pointer"
                                  title={`Buka Termin ${idx + 1} · ${s.slipNomor} (${s.tanggal})`}
                                >
                                  T{idx + 1}:{s.slipNomor.slice(-4)}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 border-r border-zinc-800/60">
                        <div className="font-semibold text-zinc-100 flex items-center gap-1.5 flex-wrap">
                          <span>{row.namaKaryawan}</span>
                          {row.isBonusRow && (
                            <>
                              <span className="text-[10px] font-bold text-amber-400">
                                · BONUS
                              </span>
                              <span className="text-[10px] font-semibold text-emerald-400">
                                · Sudah Cair
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {row.divisi} ·{' '}
                          <span className={row.isBonusRow ? 'text-amber-300 font-semibold' : 'text-zinc-300'}>
                            {row.isBonusRow
                              ? /^bonus\b/i.test(String(row.periodeLabel || '').trim())
                                ? row.periodeLabel
                                : `Bonus Bulan ${row.periodeLabel}`
                              : row.periodeLabel}
                          </span>
                          {row.isBonusRow && (row.jenisBonus || row.latestSlip.keterangan) && (
                            <span className="text-zinc-300">
                              {' '}· {row.jenisBonus || 'Bonus Karyawan'}
                            </span>
                          )}
                          {isMultiTermin && (
                            <span className="text-sky-400/90"> · Total {row.slipsAsc.length} Termin</span>
                          )}
                        </div>
                        {row.isBonusRow && row.latestSlip.keterangan && (
                          <div className="text-[10px] text-zinc-500 truncate max-w-[260px]" title={row.latestSlip.keterangan}>
                            {row.latestSlip.keterangan}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-100 font-bold border-r border-zinc-800/60">
                        <div>{formatRupiah(row.gajiKotor)}</div>
                        {row.sisaTerminAktif > 0 && (
                          <div className="text-[10px] text-sky-400 font-sans font-semibold">
                            Sisa termin: {formatRupiah(row.sisaTerminAktif)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                        {row.piutangAwal > 0 ? (
                          <span className="text-rose-300 font-semibold">{formatRupiah(row.piutangAwal)}</span>
                        ) : (
                          <span className="text-zinc-600">Rp 0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                        {row.totalTitipVal > 0 || row.titipBaru > 0 || row.pakaiTitip > 0 ? (
                          <div>
                            <span className="font-bold text-amber-300">{formatRupiah(row.totalTitipVal)}</span>
                            {row.pakaiTitip > 0 && (
                              <div className="text-[10px] text-amber-400/90 font-sans">
                                -{formatRupiah(row.pakaiTitip)} dipakai
                              </div>
                            )}
                            {row.titipBaru > 0 && (
                              <div className="text-[10px] text-amber-400/90 font-sans">
                                +{formatRupiah(row.titipBaru)} dititip
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-zinc-600">Rp 0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                        {row.potongBon > 0 ? (
                          <span className="text-rose-400 font-bold">-{formatRupiah(row.potongBon)}</span>
                        ) : (
                          <span className="text-zinc-600">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-emerald-950/10">
                        {row.cash > 0 ? (
                          <span className="font-bold text-emerald-400">{formatRupiah(row.cash)}</span>
                        ) : (
                          <span className="text-zinc-600">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-sky-950/10">
                        {row.transfer > 0 ? (
                          <div>
                            <span className="font-bold text-sky-300">{formatRupiah(row.transfer)}</span>
                            {row.bankLabels.length > 0 && (
                              <div className="text-[10px] text-sky-400/80 font-sans">
                                {row.bankLabels.join(', ')}
                              </div>
                            )}
                          </div>
                        ) : row.sinkron > 0 ? (
                          <span className="text-[10px] font-sans text-cyan-300">SINKRON</span>
                        ) : (
                          <span className="text-zinc-600">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-rose-950/15">
                        {row.sisaBonAkhir > 0 ? (
                          <span className="font-extrabold text-rose-400">{formatRupiah(row.sisaBonAkhir)}</span>
                        ) : row.potongBon > 0 ? (
                          <span className="text-[11px] font-bold text-emerald-400">Rp 0 (Lunas)</span>
                        ) : (
                          <span className="text-zinc-600">Rp 0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          {row.slipDenganTitip &&
                            (empMap.get(row.idKaryawan)?.totalTitipHasilPanen ?? row.titipBaru) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setTitipToReturn({
                                    slip: row.slipDenganTitip!,
                                    saldoTitipAktif: empMap.get(row.idKaryawan)?.totalTitipHasilPanen,
                                  })
                                }
                                className="px-2 py-1 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-zinc-950 border border-sky-500/40 rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title={`Kembalikan Titip Sisa Gaji (${formatRupiah(row.titipBaru)}) menjadi Sisa Gaji Belum Cair`}
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Kembalikan Titip</span>
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => onOpenSlip(row.latestSlip)}
                            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title="Lihat & Cetak Slip Gaji A4"
                          >
                            <Printer className="w-3 h-3 text-emerald-400" />
                            <span>Slip</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenThermal(row.latestSlip)}
                            className="px-2 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title="Cetak Struk Thermal 80mm / 58mm"
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Thermal</span>
                          </button>
                          <DownloadHistoryGajiButton
                            idKaryawan={row.idKaryawan}
                            namaKaryawan={row.namaKaryawan}
                            compact
                            variant="sky"
                            label="History"
                            onDownloaded={(msg) => onFeedback?.(msg)}
                            onError={(msg) => onFeedback?.(`Gagal mengunduh: ${msg}`)}
                          />
                        </div>
                      </td>
                    </tr>

                    {/* Sub-baris Pencairan Setiap Termin (Chronological: Termin 1 -> Termin N) */}
                    {isTerminExpanded &&
                      row.slipsAsc.map((s, tIdx) => {
                        const kotorT = Number(s.totalGajiKotor) || 0;
                        const piutangT = Number(s.totalKasbonAwal) || 0;
                        const potT = Number(s.potonganKasbon) || 0;
                        const sisaT =
                          s.sisaKasbonAkhir !== undefined
                            ? Math.max(0, Number(s.sisaKasbonAkhir) || 0)
                            : Math.max(0, piutangT - potT);
                        const titipBaruT = Math.max(0, Number(s.nominalDititipkan) || 0);
                        const pakaiTitipT = Math.max(0, Number(s.nominalPakaiTitipan) || 0);
                        const totalTitipT = getSlipTotalUangTitip(s);
                        const ctT = resolveSlipCashTransfer(s);
                        const sisaBelumCairT = Math.max(0, Number(s.nominalSisaBelumCair) || 0);
                        const bankNameT = ctT.bankLabel
                          ? rekNameMap.get(ctT.bankLabel.toUpperCase()) || ctT.bankLabel
                          : '';

                        return (
                          <tr
                            key={`${row.groupKey}__termin_${s.id}`}
                            className="bg-zinc-950/65 hover:bg-zinc-800/35 transition-colors text-[11px]"
                          >
                            <td className="py-2 pl-5 pr-3 whitespace-nowrap border-r border-zinc-800/60">
                              <div className="flex items-start gap-1.5">
                                <CornerDownRight className="w-3 h-3 text-sky-400/80 mt-0.5 shrink-0" />
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-sky-300">
                                      Termin {tIdx + 1}
                                    </span>
                                    <span className="text-zinc-600">·</span>
                                    <span className="font-mono text-zinc-300">{s.tanggal}</span>
                                    {s.jam && (
                                      <span className="font-mono text-[10px] text-zinc-500">{s.jam}</span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onOpenSlip(s)}
                                    className="font-mono text-[10px] text-zinc-500 hover:text-emerald-300 underline-offset-2 hover:underline cursor-pointer"
                                    title={`Buka Slip ${s.slipNomor}`}
                                  >
                                    {s.slipNomor}
                                  </button>
                                </div>
                              </div>
                            </td>
                            <td className="py-2 px-3 border-r border-zinc-800/60">
                              <div className="text-zinc-300 font-medium">
                                Pencairan Termin {tIdx + 1} dari {row.slipsAsc.length}
                              </div>
                              <div
                                className="text-[10px] text-zinc-500 truncate max-w-[230px]"
                                title={s.keterangan || s.periodeBulan}
                              >
                                {s.keterangan
                                  ? s.keterangan
                                  : ctT.transfer > 0 && bankNameT
                                  ? `Transfer via ${bankNameT}`
                                  : ctT.cash > 0
                                  ? 'Tunai Kasir (KAS01)'
                                  : ctT.sinkron > 0
                                  ? 'Sinkron / Potong Bon'
                                  : s.periodeBulan}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 border-r border-zinc-800/60">
                              <div>{formatRupiah(kotorT)}</div>
                              {sisaBelumCairT > 0 && (
                                <div className="text-[10px] text-sky-400/80 font-sans">
                                  Sisa saat itu: {formatRupiah(sisaBelumCairT)}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                              {piutangT > 0 ? (
                                <span className="text-rose-300/85">{formatRupiah(piutangT)}</span>
                              ) : (
                                <span className="text-zinc-600">Rp 0</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                              {totalTitipT > 0 || titipBaruT > 0 || pakaiTitipT > 0 ? (
                                <div>
                                  <span className="text-amber-300/90 font-semibold">
                                    {formatRupiah(totalTitipT)}
                                  </span>
                                  {pakaiTitipT > 0 && (
                                    <div className="text-[10px] text-amber-400/85 font-sans">
                                      -{formatRupiah(pakaiTitipT)} dipakai
                                    </div>
                                  )}
                                  {titipBaruT > 0 && (
                                    <div className="text-[10px] text-amber-400/85 font-sans">
                                      +{formatRupiah(titipBaruT)} dititip
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-zinc-600">Rp 0</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                              {potT > 0 ? (
                                <span className="text-rose-400/90 font-semibold">
                                  -{formatRupiah(potT)}
                                </span>
                              ) : (
                                <span className="text-zinc-600">-</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-emerald-950/5">
                              {ctT.cash > 0 ? (
                                <span className="font-semibold text-emerald-400/95">
                                  {formatRupiah(ctT.cash)}
                                </span>
                              ) : (
                                <span className="text-zinc-600">-</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-sky-950/5">
                              {ctT.transfer > 0 ? (
                                <div>
                                  <span className="font-semibold text-sky-300/95">
                                    {formatRupiah(ctT.transfer)}
                                  </span>
                                  {bankNameT && (
                                    <div className="text-[10px] text-sky-400/75 font-sans">
                                      {bankNameT}
                                    </div>
                                  )}
                                </div>
                              ) : ctT.sinkron > 0 ? (
                                <span className="text-[10px] font-sans text-cyan-300/90">SINKRON</span>
                              ) : (
                                <span className="text-zinc-600">-</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-rose-950/10">
                              {sisaT > 0 ? (
                                <span className="font-semibold text-rose-400/90">
                                  {formatRupiah(sisaT)}
                                </span>
                              ) : potT > 0 ? (
                                <span className="text-[10px] font-semibold text-emerald-400/90">
                                  Rp 0 (Lunas)
                                </span>
                              ) : (
                                <span className="text-zinc-600">Rp 0</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onOpenSlip(s)}
                                  className="px-2 py-0.5 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 rounded text-[10px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  title={`Lihat & Cetak Slip Termin ${tIdx + 1} (${s.slipNomor})`}
                                >
                                  <Printer className="w-2.5 h-2.5 text-emerald-400" />
                                  <span>Slip T{tIdx + 1}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenThermal(s)}
                                  className="px-2 py-0.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300/90 border border-amber-500/25 rounded text-[10px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  title={`Cetak Struk Thermal Termin ${tIdx + 1} (${s.slipNomor})`}
                                >
                                  <Receipt className="w-2.5 h-2.5" />
                                  <span>Struk</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })
            ) : (
              filteredList.map((g) => {
                const kotor = Number(g.totalGajiKotor) || 0;
                const piutangAwal = Number(g.totalKasbonAwal) || 0;
                const pot = Number(g.potonganKasbon) || 0;
                const sisa = Number(g.sisaKasbonAkhir) || Math.max(0, piutangAwal - pot);
                const titipBaru = Math.max(0, Number(g.nominalDititipkan) || 0);
                const totalTitipVal = getSlipTotalUangTitip(g);
                const ct = resolveSlipCashTransfer(g);

                return (
                  <tr key={g.id} className="hover:bg-zinc-800/40 transition-colors">
                    <td className="py-2.5 px-3 whitespace-nowrap border-r border-zinc-800/60">
                      <div className="font-mono font-bold text-zinc-200">{g.slipNomor}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        {g.tanggal} · {g.jam}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 border-r border-zinc-800/60">
                      <div className="font-semibold text-zinc-100 flex items-center gap-1.5 flex-wrap">
                        <span>{g.namaKaryawan}</span>
                        {(Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS') && (
                          <>
                            <span className="text-[10px] font-bold text-amber-400">· BONUS</span>
                            <span className="text-[10px] font-semibold text-emerald-400">· Sudah Cair</span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {g.divisi} ·{' '}
                        <span
                          className={
                            Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS'
                              ? 'text-amber-300 font-semibold'
                              : 'text-zinc-300'
                          }
                        >
                          {Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS'
                            ? /^bonus\b/i.test(String(g.periodeBulan || '').trim())
                              ? g.periodeBulan
                              : `Bonus Bulan ${g.periodeBulan}`
                            : g.periodeBulan}
                        </span>
                        {(Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS') && g.jenisBonus && (
                          <span className="text-zinc-300"> · {g.jenisBonus}</span>
                        )}
                      </div>
                      {(Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS') && g.keterangan && (
                        <div className="text-[10px] text-zinc-500 truncate max-w-[260px]" title={g.keterangan}>
                          {g.keterangan}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-100 font-bold border-r border-zinc-800/60">
                      <div>{formatRupiah(kotor)}</div>
                      {(Number(g.nominalSisaBelumCair) || 0) > 0 && (
                        <div className="text-[10px] text-sky-400 font-sans font-semibold">
                          Sisa termin: {formatRupiah(Number(g.nominalSisaBelumCair) || 0)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {piutangAwal > 0 ? (
                        <span className="text-rose-300 font-semibold">{formatRupiah(piutangAwal)}</span>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {totalTitipVal > 0 || titipBaru > 0 || (Number(g.nominalPakaiTitipan) || 0) > 0 ? (
                        <div>
                          <span className="font-bold text-amber-300">{formatRupiah(totalTitipVal)}</span>
                          {(Number(g.nominalPakaiTitipan) || 0) > 0 && (
                            <div className="text-[10px] text-amber-400/90 font-sans">
                              -{formatRupiah(Number(g.nominalPakaiTitipan) || 0)} dipakai
                            </div>
                          )}
                          {titipBaru > 0 && (
                            <div className="text-[10px] text-amber-400/90 font-sans">
                              +{formatRupiah(titipBaru)} dititip
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {pot > 0 ? (
                        <span className="text-rose-400 font-bold">-{formatRupiah(pot)}</span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-emerald-950/10">
                      {ct.cash > 0 ? (
                        <span className="font-bold text-emerald-400">{formatRupiah(ct.cash)}</span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-sky-950/10">
                      {ct.transfer > 0 ? (
                        <div>
                          <span className="font-bold text-sky-300">{formatRupiah(ct.transfer)}</span>
                          {ct.bankLabel && (
                            <div className="text-[10px] text-sky-400/80 font-sans">
                              {rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel}
                            </div>
                          )}
                        </div>
                      ) : ct.sinkron > 0 ? (
                        <span className="text-[10px] font-sans text-cyan-300">SINKRON</span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-rose-950/15">
                      {sisa > 0 ? (
                        <span className="font-extrabold text-rose-400">{formatRupiah(sisa)}</span>
                      ) : pot > 0 ? (
                        <span className="text-[11px] font-bold text-emerald-400">Rp 0 (Lunas)</span>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        {titipBaru > 0 && (empMap.get(g.idKaryawan)?.totalTitipHasilPanen ?? titipBaru) > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTitipToReturn({
                                slip: g,
                                saldoTitipAktif: empMap.get(g.idKaryawan)?.totalTitipHasilPanen,
                              })
                            }
                            className="px-2 py-1 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-zinc-950 border border-sky-500/40 rounded text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title={`Kembalikan Titip Sisa Gaji (${formatRupiah(titipBaru)}) menjadi Sisa Gaji Belum Cair`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Kembalikan Titip</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenSlip(g)}
                          className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                          title="Lihat & Cetak Slip Gaji A4"
                        >
                          <Printer className="w-3 h-3 text-emerald-400" />
                          <span>Slip</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenThermal(g)}
                          className="px-2 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 cursor-pointer"
                          title="Cetak Struk Thermal 80mm / 58mm"
                        >
                          <Receipt className="w-3 h-3" />
                          <span>Thermal</span>
                        </button>
                        <DownloadHistoryGajiButton
                          idKaryawan={g.idKaryawan}
                          namaKaryawan={g.namaKaryawan}
                          compact
                          variant="sky"
                          label="History"
                          onDownloaded={(msg) => onFeedback?.(msg)}
                          onError={(msg) => onFeedback?.(`Gagal mengunduh: ${msg}`)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filteredList.length > 0 && (
            <tfoot className="bg-zinc-950 border-t-2 border-zinc-700 font-mono tabular-nums text-xs font-extrabold">
              <tr>
                <td colSpan={2} className="py-3 px-3 font-sans text-zinc-200 uppercase tracking-wider border-r border-zinc-800">
                  {viewMode === 'GABUNG_KARYAWAN'
                    ? `Grand Total (${mergedRows.length} Karyawan · ${filteredList.length} Slip)`
                    : `Grand Total (${filteredList.length} Slip)`}
                </td>
                <td className="py-3 px-3 text-right text-zinc-100 border-r border-zinc-800">
                  {formatRupiah(totals.gajiKotor)}
                </td>
                <td className="py-3 px-3 text-right text-rose-300 border-r border-zinc-800">
                  {formatRupiah(totals.totalPiutangAwal)}
                </td>
                <td className="py-3 px-3 text-right text-amber-300 border-r border-zinc-800">
                  {formatRupiah(totals.totalUangTitip)}
                </td>
                <td className="py-3 px-3 text-right text-rose-400 border-r border-zinc-800">
                  {totals.potongBon > 0 ? `-${formatRupiah(totals.potongBon)}` : 'Rp 0'}
                </td>
                <td className="py-3 px-3 text-right text-emerald-400 border-r border-zinc-800 bg-emerald-950/25">
                  {formatRupiah(totals.totalCash)}
                </td>
                <td className="py-3 px-3 text-right text-sky-300 border-r border-zinc-800 bg-sky-950/25">
                  {formatRupiah(totals.totalTransfer)}
                </td>
                <td className="py-3 px-3 text-right text-rose-400 border-r border-zinc-800 bg-rose-950/30">
                  {formatRupiah(totals.sisaBonAkhir)}
                </td>
                <td className="py-3 px-3 text-center font-sans text-[11px] text-emerald-300">
                  {formatRupiah(totals.diambilCashTf)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <PrintReceiptModal
        receipt={thermalReceipt}
        onClose={() => setThermalReceipt(null)}
        profilPerusahaan={profilPerusahaan}
      />

      {titipToReturn && (
        <ModalKembalikanTitipGaji
          slip={titipToReturn.slip}
          saldoTitipAktif={titipToReturn.saldoTitipAktif}
          onClose={() => setTitipToReturn(null)}
          onSuccess={(res) => {
            setTitipToReturn(null);
            onRefreshAll?.();
            onFeedback?.(
              `Titip Sisa Gaji ${res.slip.namaKaryawan} sebesar ${formatRupiah(
                res.nominalDikembalikan
              )} berhasil dikembalikan menjadi Sisa Gaji Belum Cair. Silakan lanjutkan pencairan di Menu Pencairan Gaji.`
            );
          }}
        />
      )}
    </div>
  );
};
