import React, { useEffect, useMemo, useState } from 'react';
import {
  HandCoins,
  History,
  Search,
  Calendar,
  Building2,
  Filter,
  Download,
  FileDown,
  Wallet,
  TrendingDown,
  PiggyBank,
  Banknote,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Receipt,
  FileSpreadsheet,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Gift,
} from 'lucide-react';
import { api, KaryawanWithBon } from '../../api/client.ts';
import {
  DAFTAR_DIVISI,
  ProfilPerusahaan,
  Rekening,
  TransaksiPenggajian,
  getAnakPerusahaanKaryawanOptions,
} from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';
import { KaryawanAvatar } from './ModalProfilKaryawan.tsx';
import { ModalKembalikanTitipGaji } from './ModalKembalikanTitipGaji.tsx';
import {
  exportRekapPencairanGajiToCsv,
  exportRekapPencairanGajiToPdf,
  exportRekapPencairanGajiToXlsx,
  RekapPencairanExportRow,
  RekapPencairanTerminDetail,
  RekapPenggajianKaryawanPayload,
} from '../../utils/exportRekapPencairanGaji.ts';
import {
  KaryawanRekapDownloadItem,
  UnduhRekapKaryawanRowButton,
  UnduhRekapTerminButton,
} from './UnduhRekapTerminDanKaryawan.tsx';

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

export function resolveSlipCashTransfer(slip: TransaksiPenggajian): {
  cash: number;
  transfer: number;
  sinkron: number;
  bankLabel: string;
} {
  const bersih = Math.max(0, Number(slip.gajiBersihDibayar) || 0);
  if (slip.metodePembayaran === 'SINKRON' || slip.rekeningSumber === 'SINKRON') {
    return { cash: 0, transfer: 0, sinkron: bersih, bankLabel: 'SINKRON' };
  }
  if (bersih <= 0) {
    return { cash: 0, transfer: 0, sinkron: 0, bankLabel: '' };
  }
  if (slip.metodePembayaran === 'SPLIT') {
    const cash = Math.max(0, Number(slip.nominalTunai) || 0);
    const transfer =
      slip.nominalTransfer !== undefined
        ? Math.max(0, Number(slip.nominalTransfer) || 0)
        : Math.max(0, bersih - cash);
    return {
      cash,
      transfer,
      sinkron: 0,
      bankLabel: slip.rekeningSumberTransfer || 'BANK',
    };
  }
  const rek = String(slip.rekeningSumber || '').toUpperCase();
  const isTransfer =
    slip.metodePembayaran === 'TRANSFER' ||
    (rek !== '' && rek !== 'KAS01' && rek !== 'TIT01' && rek !== 'SINKRON');
  if (isTransfer) {
    return { cash: 0, transfer: bersih, sinkron: 0, bankLabel: rek || 'BANK' };
  }
  return { cash: bersih, transfer: 0, sinkron: 0, bankLabel: '' };
}

interface MenuPencairanGajiViewProps {
  karyawanList: KaryawanWithBon[];
  penggajianHistory: TransaksiPenggajian[];
  rekeningList: Rekening[];
  onOpenBayarGaji: (
    idKry?: string,
    opts?: {
      mode?: 'AKUMULASI_HARIAN' | 'BULAN_SEBELUMNYA_LANGSUNG';
      bulan?: number;
      tahun?: number;
      tanggalBayarIso?: string;
    }
  ) => void;
  onOpenSlip: (slip: TransaksiPenggajian) => void;
  onOpenBonus?: (idKry?: string) => void;
  onOpenStatement?: (mitraId: string) => void;
  onPreviewFoto?: (info: {
    nama: string;
    jabatan?: string;
    divisi?: string;
    fotoUrl: string;
  }) => void;
  onEditKaryawan?: (k: KaryawanWithBon) => void;
  onRefreshAll?: () => void;
  onFeedback?: (msg: string) => void;
}

interface BarisPencairanKaryawan {
  karyawan: KaryawanWithBon;
  mitraId: string;
  slipsPeriode: TransaksiPenggajian[];
  bonusSlipsPeriode: TransaksiPenggajian[];
  totalBonusCair: number;
  slipDenganTitip?: TransaksiPenggajian;
  sudahCair: boolean;
  isTermin: boolean;
  upahBelumCair: number;
  sisaGajiTermin: number;
  hariBelumCair: number;
  gajiKotor: number;
  totalPiutangAwal: number;
  totalUangTitip: number;
  titipBaruDariGaji: number;
  bonDipotong: number;
  uangDiterimaCash: number;
  uangDiterimaTransfer: number;
  bankLabels: string[];
  totalBonAkhir: number;
}

export const MenuPencairanGajiView: React.FC<MenuPencairanGajiViewProps> = ({
  karyawanList,
  penggajianHistory,
  rekeningList,
  onOpenBayarGaji,
  onOpenSlip,
  onOpenBonus,
  onOpenStatement,
  onPreviewFoto,
  onEditKaryawan,
  onRefreshAll,
  onFeedback,
}) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
  const prevMonthName = NAMA_BULAN[prevMonth - 1] || 'Bulan Lalu';
  const curMonthKey = `${String(currentMonth).padStart(2, '0')}-${currentYear}`;

  const [filterBulan, setFilterBulan] = useState<string>(curMonthKey);
  const [filterDivisi, setFilterDivisi] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<
    'ALL' | 'PENGGAJIAN_TERMIN' | 'BELUM_CAIR' | 'CAIR_SEBAGIAN' | 'SUDAH_CAIR' | 'ADA_BON' | 'ADA_TITIP'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [profilPerusahaan, setProfilPerusahaan] = useState<ProfilPerusahaan | null>(null);
  const [titipToReturn, setTitipToReturn] = useState<{
    slip: TransaksiPenggajian;
    saldoTitipAktif: number;
  } | null>(null);
  const [collapsedTerminIds, setCollapsedTerminIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .getProfilPerusahaan()
      .then((p) => {
        if (p) setProfilPerusahaan(p);
      })
      .catch(() => null);
  }, []);

  const rekNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rekeningList) {
      m.set(r.kode.toUpperCase(), r.nama);
    }
    return m;
  }, [rekeningList]);

  const availablePeriods = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sortVal: number }>();
    map.set(curMonthKey, {
      key: curMonthKey,
      label: `${NAMA_BULAN[currentMonth - 1]} ${currentYear}`,
      sortVal: currentYear * 100 + currentMonth,
    });
    const prevKey = `${String(prevMonth).padStart(2, '0')}-${currentMonth === 1 ? currentYear - 1 : currentYear}`;
    if (!map.has(prevKey)) {
      const py = currentMonth === 1 ? currentYear - 1 : currentYear;
      map.set(prevKey, {
        key: prevKey,
        label: `${NAMA_BULAN[prevMonth - 1]} ${py}`,
        sortVal: py * 100 + prevMonth,
      });
    }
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
  }, [penggajianHistory, curMonthKey, currentMonth, currentYear, prevMonth]);

  const periodLabel =
    filterBulan === 'ALL'
      ? 'Semua Periode'
      : availablePeriods.find((p) => p.key === filterBulan)?.label || filterBulan;

  const isBonusSlip = (g: TransaksiPenggajian): boolean =>
    Boolean(g.isBonusKaryawan) || g.tipeGaji === 'BONUS';

  // Bonus karyawan yang sudah cair pada periode terpilih (terpisah dari penggajian rutin)
  const bonusSlipsInPeriod = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return penggajianHistory
      .filter((g) => {
        if (!isBonusSlip(g)) return false;
        if (filterDivisi !== 'ALL' && g.divisi !== filterDivisi) return false;
        if (filterBulan !== 'ALL') {
          const parsed = parseDmyMonthYear(g.tanggal);
          if (!parsed) return false;
          const key = `${String(parsed.bulan).padStart(2, '0')}-${parsed.tahun}`;
          if (key !== filterBulan) return false;
        }
        if (q) {
          const hay = `${g.namaKaryawan} ${g.nikKaryawan} ${g.divisi} ${g.slipNomor} ${g.jenisBonus || ''} ${g.keterangan || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const toMs = (s: TransaksiPenggajian) => {
          const p = String(s.tanggal || '').split('/');
          return p.length >= 3 ? new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0])).getTime() : 0;
        };
        return toMs(b) - toMs(a) || String(b.id || '').localeCompare(String(a.id || ''));
      });
  }, [penggajianHistory, filterBulan, filterDivisi, searchQuery]);

  const totalBonusInPeriod = useMemo(
    () =>
      bonusSlipsInPeriod.reduce(
        (sum, b) => sum + Math.max(0, Number(b.bonus) || Number(b.totalGajiKotor) || 0),
        0
      ),
    [bonusSlipsInPeriod]
  );

  // Susun baris per karyawan dengan pola lengkap (khusus gaji rutin, terpisah dari bonus karyawan):
  // Gaji Kotor | Total Piutang | Total Uang Titip | Bon Dipotong | Uang Diterima (Cash / Transfer) | Total Bon (Kolom Terakhir)
  const allScopedRows = useMemo<BarisPencairanKaryawan[]>(() => {
    const slipsByEmp = new Map<string, TransaksiPenggajian[]>();
    const bonusByEmp = new Map<string, TransaksiPenggajian[]>();
    for (const g of penggajianHistory) {
      if (filterBulan !== 'ALL') {
        const parsed = parseDmyMonthYear(g.tanggal);
        if (!parsed) continue;
        const key = `${String(parsed.bulan).padStart(2, '0')}-${parsed.tahun}`;
        if (key !== filterBulan) continue;
      }
      if (isBonusSlip(g)) {
        const bList = bonusByEmp.get(g.idKaryawan) || [];
        bList.push(g);
        bonusByEmp.set(g.idKaryawan, bList);
        continue;
      }
      const list = slipsByEmp.get(g.idKaryawan) || [];
      list.push(g);
      slipsByEmp.set(g.idKaryawan, list);
    }

    const q = searchQuery.trim().toLowerCase();

    return karyawanList
      .filter((k) => {
        if (filterDivisi !== 'ALL') {
          const empDiv = k.divisi || k.departemen || '';
          if (empDiv !== filterDivisi) return false;
        }
        if (q) {
          const hay = `${k.nama} ${k.nik} ${k.jabatan} ${k.divisi || ''} ${k.departemen || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((k) => {
        const rawSlips = slipsByEmp.get(k.id) || [];
        const bonusSlipsPeriode = bonusByEmp.get(k.id) || [];
        const totalBonusCair = bonusSlipsPeriode.reduce(
          (sum, b) => sum + Math.max(0, Number(b.bonus) || Number(b.totalGajiKotor) || 0),
          0
        );
        const toDayMs = (g: TransaksiPenggajian) => {
          const p = String(g.tanggal || '').split('/');
          const d = p.length >= 3 ? Number(p[0]) : 1;
          const m = p.length >= 3 ? Number(p[1]) : 1;
          const y = p.length >= 3 ? Number(p[2]) : 2026;
          return new Date(y, m - 1, d).getTime();
        };
        const slipsPeriode = [...rawSlips].sort((a, b) => {
          const dd = toDayMs(b) - toDayMs(a);
          if (dd !== 0) return dd;
          const idDiff = String(b.id || '').localeCompare(String(a.id || ''));
          if (idDiff !== 0) return idDiff;
          return String(b.jam || '').localeCompare(String(a.jam || ''));
        });
        const sudahCair = slipsPeriode.length > 0;
        const upahBelumCair = Math.max(0, Number(k.totalUpahBelumDibayar) || 0);
        const sisaGajiTermin = Math.max(0, Number(k.totalSisaGajiTermin) || 0);
        const hariBelumCair = Number(k.totalHariBelumDibayar) || 0;

        let gajiKotorCair = 0;
        let bonDipotong = 0;
        let uangDiterimaCash = 0;
        let uangDiterimaTransfer = 0;
        let titipBaruDariGaji = 0;
        const bankSet = new Set<string>();

        for (const s of slipsPeriode) {
          gajiKotorCair += Math.max(0, Number(s.totalGajiKotor) || 0);
          bonDipotong += Math.max(0, Number(s.potonganKasbon) || 0);
          titipBaruDariGaji += Math.max(0, Number(s.nominalDititipkan) || 0);
          const split = resolveSlipCashTransfer(s);
          uangDiterimaCash += split.cash;
          uangDiterimaTransfer += split.transfer;
          if (split.transfer > 0 && split.bankLabel) {
            bankSet.add(split.bankLabel);
          }
        }

        // Cari slip terbaru karyawan ini yang memiliki nominalDititipkan > 0 (untuk tombol cepat Kembalikan Titip -> Sisa Belum Cair)
        const slipDenganTitip =
          slipsPeriode.find((s) => (Number(s.nominalDititipkan) || 0) > 0) ||
          penggajianHistory.find(
            (g) => !isBonusSlip(g) && g.idKaryawan === k.id && (Number(g.nominalDititipkan) || 0) > 0
          );

        // Gaji Kotor tampilkan total gaji rutin yang sudah dicairkan + hak upah belum cair (jika ada)
        const gajiKotor = gajiKotorCair + upahBelumCair;

        // Sisa Total Bon saat ini (setelah potongan) = totalKasbonAktif karyawan
        const totalBonAkhir = Math.max(0, Number(k.totalKasbonAktif) || 0);

        // Total Piutang sebelum pemotongan bon pada periode ini
        const totalPiutangAwal = totalBonAkhir + bonDipotong;

        // Total Uang Titip aktif karyawan (mencakup titip gaji bulan lalu, titip panen, dan titip gaji baru)
        const totalUangTitip = Math.max(0, Number(k.totalTitipHasilPanen) || 0);

        const isTermin =
          slipsPeriode.length > 1 ||
          sisaGajiTermin > 0 ||
          slipsPeriode.some(
            (s) => (Number(s.nominalSisaBelumCair) || 0) > 0 || Boolean(s.idUpahSisaTerkait)
          );

        return {
          karyawan: k,
          mitraId: k.idMitraTerkait || `MTR-${k.id}`,
          slipsPeriode,
          bonusSlipsPeriode,
          totalBonusCair,
          slipDenganTitip,
          sudahCair,
          isTermin,
          upahBelumCair,
          sisaGajiTermin,
          hariBelumCair,
          gajiKotor,
          totalPiutangAwal,
          totalUangTitip,
          titipBaruDariGaji,
          bonDipotong,
          uangDiterimaCash,
          uangDiterimaTransfer,
          bankLabels: Array.from(bankSet),
          totalBonAkhir,
        };
      });
  }, [karyawanList, penggajianHistory, filterBulan, filterDivisi, searchQuery]);

  const rows = useMemo<BarisPencairanKaryawan[]>(() => {
    return allScopedRows.filter((row) => {
      if (filterStatus === 'PENGGAJIAN_TERMIN') return row.isTermin;
      if (filterStatus === 'SUDAH_CAIR') return row.sudahCair && row.sisaGajiTermin <= 0;
      if (filterStatus === 'CAIR_SEBAGIAN') return row.sisaGajiTermin > 0;
      if (filterStatus === 'BELUM_CAIR') return !row.sudahCair || row.upahBelumCair > 0;
      if (filterStatus === 'ADA_BON') return row.bonDipotong > 0 || row.totalBonAkhir > 0;
      if (filterStatus === 'ADA_TITIP') return row.totalUangTitip > 0;
      return true;
    });
  }, [allScopedRows, filterStatus]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        gajiKotor: acc.gajiKotor + r.gajiKotor,
        totalPiutangAwal: acc.totalPiutangAwal + r.totalPiutangAwal,
        totalUangTitip: acc.totalUangTitip + r.totalUangTitip,
        titipBaruDariGaji: acc.titipBaruDariGaji + r.titipBaruDariGaji,
        bonDipotong: acc.bonDipotong + r.bonDipotong,
        uangDiterimaCash: acc.uangDiterimaCash + r.uangDiterimaCash,
        uangDiterimaTransfer: acc.uangDiterimaTransfer + r.uangDiterimaTransfer,
        totalBonAkhir: acc.totalBonAkhir + r.totalBonAkhir,
        countSudahCair: acc.countSudahCair + (r.sudahCair ? 1 : 0),
        countPotongBon: acc.countPotongBon + (r.bonDipotong > 0 ? 1 : 0),
      }),
      {
        gajiKotor: 0,
        totalPiutangAwal: 0,
        totalUangTitip: 0,
        titipBaruDariGaji: 0,
        bonDipotong: 0,
        uangDiterimaCash: 0,
        uangDiterimaTransfer: 0,
        totalBonAkhir: 0,
        countSudahCair: 0,
        countPotongBon: 0,
      }
    );
  }, [rows]);

  const buildTerminDetailList = (slipsAsc: TransaksiPenggajian[]): RekapPencairanTerminDetail[] =>
    slipsAsc.map((s, tIdx) => {
      const ct = resolveSlipCashTransfer(s);
      const piutangT = Number(s.totalKasbonAwal) || 0;
      const potT = Number(s.potonganKasbon) || 0;
      const sisaT =
        s.sisaKasbonAkhir !== undefined
          ? Math.max(0, Number(s.sisaKasbonAkhir) || 0)
          : Math.max(0, piutangT - potT);
      return {
        terminKe: tIdx + 1,
        totalTermin: slipsAsc.length,
        slipNomor: s.slipNomor,
        tanggal: s.tanggal,
        jam: s.jam,
        periode: s.periodeBulan,
        gajiKotor: Number(s.totalGajiKotor) || 0,
        totalPiutang: piutangT,
        totalUangTitip:
          s.saldoTitipAkhir !== undefined
            ? Math.max(0, Number(s.saldoTitipAkhir) || 0)
            : Math.max(0, Number(s.nominalDititipkan) || 0),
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
    });

  const mapRowsToExport = (sourceRows: BarisPencairanKaryawan[]): RekapPencairanExportRow[] =>
    sourceRows.map((r, idx) => {
      const slipsAsc = [...r.slipsPeriode].reverse();
      return {
        no: idx + 1,
        kodeAtauSlip: r.karyawan.nik,
        tanggalAtauStatus: r.sisaGajiTermin > 0
          ? `Cair Sebagian (${slipsAsc.length} termin · Sisa Blm Cair)`
          : r.sudahCair
          ? slipsAsc.length > 1
            ? `Sudah Cair (${slipsAsc.length} termin)`
            : `Sudah Cair (${slipsAsc.length} slip)`
          : r.upahBelumCair > 0
          ? `Belum Cair (${r.hariBelumCair} hari)`
          : 'Belum Cair',
        namaKaryawan: r.karyawan.nama,
        nik: r.karyawan.nik,
        jabatan: r.karyawan.jabatan,
        divisi: r.karyawan.divisi || r.karyawan.departemen || '-',
        periode: periodLabel,
        gajiKotor: r.gajiKotor,
        totalPiutang: r.totalPiutangAwal,
        totalUangTitip: r.totalUangTitip,
        titipBaruDariGaji: r.titipBaruDariGaji,
        bonDipotong: r.bonDipotong,
        uangDiterimaCash: r.uangDiterimaCash,
        uangDiterimaTransfer: r.uangDiterimaTransfer,
        bankLabel: r.bankLabels
          .map((kode) => rekNameMap.get(kode.toUpperCase()) || kode)
          .join(', '),
        totalBonAkhir: r.totalBonAkhir,
        sisaBelumCair: r.sisaGajiTermin,
        isTermin: r.isTermin,
        terminDetails:
          slipsAsc.length > 1 || (r.isTermin && slipsAsc.length > 0)
            ? buildTerminDetailList(slipsAsc)
            : undefined,
      };
    });

  const buildPayloadFromRow = (r: BarisPencairanKaryawan): RekapPenggajianKaryawanPayload => {
    const slipsAsc = [...r.slipsPeriode].reverse();
    return {
      namaKaryawan: r.karyawan.nama,
      nik: r.karyawan.nik,
      jabatan: r.karyawan.jabatan || '-',
      divisi: r.karyawan.divisi || r.karyawan.departemen || '-',
      periodeLabel: periodLabel,
      statusLabel:
        r.sisaGajiTermin > 0
          ? `Cair Sebagian (${slipsAsc.length} Termin · Ada Sisa)`
          : r.sudahCair
          ? slipsAsc.length > 1
            ? `Sudah Cair (${slipsAsc.length} Termin)`
            : 'Sudah Cair (1 Slip)'
          : r.upahBelumCair > 0
          ? `Belum Cair (${r.hariBelumCair} hari)`
          : 'Belum Cair',
      gajiKotor: r.gajiKotor,
      sisaBelumCair: r.sisaGajiTermin,
      totalPiutangAwal: r.totalPiutangAwal,
      totalUangTitip: r.totalUangTitip,
      titipBaruDariGaji: r.titipBaruDariGaji,
      bonDipotong: r.bonDipotong,
      uangDiterimaCash: r.uangDiterimaCash,
      uangDiterimaTransfer: r.uangDiterimaTransfer,
      totalBonAkhir: r.totalBonAkhir,
      totalBonusCair: r.totalBonusCair,
      terminList: buildTerminDetailList(slipsAsc),
      profilPerusahaan,
    };
  };

  const buildAllPeriodsPayload = (r: BarisPencairanKaryawan): RekapPenggajianKaryawanPayload => {
    const k = r.karyawan;
    const toDayMs = (g: TransaksiPenggajian) => {
      const p = String(g.tanggal || '').split('/');
      return p.length >= 3
        ? new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0])).getTime()
        : 0;
    };
    const allEmpSlipsAsc = penggajianHistory
      .filter((g) => !isBonusSlip(g) && g.idKaryawan === k.id)
      .sort(
        (a, b) =>
          toDayMs(a) - toDayMs(b) ||
          String(a.id || '').localeCompare(String(b.id || '')) ||
          String(a.jam || '').localeCompare(String(b.jam || ''))
      );
    let gajiKotorCair = 0;
    let bonDipotong = 0;
    let cash = 0;
    let transfer = 0;
    let titipBaru = 0;
    for (const s of allEmpSlipsAsc) {
      gajiKotorCair += Math.max(0, Number(s.totalGajiKotor) || 0);
      bonDipotong += Math.max(0, Number(s.potonganKasbon) || 0);
      titipBaru += Math.max(0, Number(s.nominalDititipkan) || 0);
      const ct = resolveSlipCashTransfer(s);
      cash += ct.cash;
      transfer += ct.transfer;
    }
    const totalBonAkhir = Math.max(0, Number(k.totalKasbonAktif) || 0);
    return {
      namaKaryawan: k.nama,
      nik: k.nik,
      jabatan: k.jabatan || '-',
      divisi: k.divisi || k.departemen || '-',
      periodeLabel: 'Semua Periode',
      statusLabel:
        r.sisaGajiTermin > 0
          ? `Total ${allEmpSlipsAsc.length} Pencairan · Ada Sisa Termin`
          : `Total ${allEmpSlipsAsc.length} Pencairan`,
      gajiKotor: gajiKotorCair + r.upahBelumCair,
      sisaBelumCair: r.sisaGajiTermin,
      totalPiutangAwal: totalBonAkhir + bonDipotong,
      totalUangTitip: r.totalUangTitip,
      titipBaruDariGaji: titipBaru,
      bonDipotong,
      uangDiterimaCash: cash,
      uangDiterimaTransfer: transfer,
      totalBonAkhir,
      terminList: buildTerminDetailList(allEmpSlipsAsc),
      profilPerusahaan,
    };
  };

  const terminRowsInScope = useMemo(
    () => allScopedRows.filter((r) => r.isTermin),
    [allScopedRows]
  );

  const terminExportRows = useMemo(
    () => mapRowsToExport(terminRowsInScope),
    [terminRowsInScope, rekNameMap, periodLabel]
  );

  const karyawanDownloadItems = useMemo<KaryawanRekapDownloadItem[]>(
    () =>
      allScopedRows.map((r) => ({
        id: r.karyawan.id,
        namaKaryawan: r.karyawan.nama,
        nik: r.karyawan.nik,
        divisi: r.karyawan.divisi || r.karyawan.departemen || '-',
        isTermin: r.isTermin,
        jumlahTermin: r.slipsPeriode.length,
        sisaBelumCair: r.sisaGajiTermin,
        totalDiterima: r.uangDiterimaCash + r.uangDiterimaTransfer,
        payloadPeriode: buildPayloadFromRow(r),
        payloadSemuaPeriode: buildAllPeriodsPayload(r),
      })),
    [allScopedRows, penggajianHistory, rekNameMap, periodLabel, profilPerusahaan]
  );

  const buildExportRows = (): RekapPencairanExportRow[] => mapRowsToExport(rows);

  const isTerminFilterActive =
    filterStatus === 'PENGGAJIAN_TERMIN' || filterStatus === 'CAIR_SEBAGIAN';

  const handleExportCsv = () => {
    if (rows.length === 0) return;
    const fn = exportRekapPencairanGajiToCsv(buildExportRows(), {
      judul: isTerminFilterActive
        ? 'Rekap Penggajian Termin Karyawan'
        : 'Rekap Pencairan Gaji Karyawan',
      subjudul: 'Lembar Pencairan Gaji Karyawan (Termasuk Rincian Termin)',
      periodeLabel: periodLabel,
      divisiLabel: filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
      modeLabel: 'PER_KARYAWAN',
      filePrefix: isTerminFilterActive ? 'Rekap_Penggajian_Termin' : 'Pencairan_Gaji_Karyawan',
      profilPerusahaan,
    });
    onFeedback?.(`Lembar Pencairan Gaji (${rows.length} karyawan) berhasil diunduh ke CSV: ${fn}`);
  };

  const handleExportPdf = () => {
    if (rows.length === 0) return;
    const res = exportRekapPencairanGajiToPdf(buildExportRows(), {
      judul: isTerminFilterActive
        ? 'Rekap Penggajian Termin Karyawan'
        : 'Rekap Pencairan Gaji Karyawan',
      subjudul: 'Gaji Kotor · Total Piutang · Total Uang Titip · Bon Dipotong · Uang Diterima (Cash/Transfer) · Total Bon',
      periodeLabel: periodLabel,
      divisiLabel: filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
      modeLabel: 'PER_KARYAWAN',
      filePrefix: isTerminFilterActive ? 'Rekap_Penggajian_Termin' : 'Rekap_Penggajian',
      profilPerusahaan,
    });
    onFeedback?.(`PDF Rekap Pencairan Gaji (${res.totalPages} halaman) berhasil diunduh: ${res.fileName}`);
  };

  const handleExportXlsx = () => {
    if (rows.length === 0) return;
    const fn = exportRekapPencairanGajiToXlsx(buildExportRows(), {
      judul: isTerminFilterActive
        ? 'Rekap Penggajian Termin Karyawan'
        : 'Rekap Pencairan Gaji Karyawan',
      subjudul: 'Lembar Pencairan Gaji Karyawan',
      periodeLabel: periodLabel,
      divisiLabel: filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi,
      modeLabel: 'PER_KARYAWAN',
      filePrefix: isTerminFilterActive ? 'Rekap_Penggajian_Termin' : 'Rekap_Penggajian',
      profilPerusahaan,
    });
    onFeedback?.(`Excel Rekap Pencairan Gaji (${rows.length} karyawan) berhasil diunduh: ${fn}`);
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden p-5 space-y-5">
      {/* Header & Main Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <HandCoins className="w-5 h-5 text-emerald-400" />
            <span>Menu Pencairan Gaji Karyawan — {periodLabel}</span>
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-3xl">
            Pola pencairan lengkap per karyawan: <strong>Gaji Kotor</strong>, <strong>Total Piutang</strong>, <strong>Total Uang Titip</strong>, <strong>Bon Dipotong</strong>, <strong>Uang Yang Diterima (Cash / Transfer)</strong>, hingga <strong>Total Bon (Sisa Akhir)</strong> di kolom terakhir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenBayarGaji(undefined, { mode: 'BULAN_SEBELUMNYA_LANGSUNG' })}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <History className="w-3.5 h-3.5" />
            <span>Bayar Gaji Bln Lalu ({prevMonthName})</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenBayarGaji(undefined, { mode: 'AKUMULASI_HARIAN' })}
            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <HandCoins className="w-3.5 h-3.5" />
            <span>Form Cairkan Gaji</span>
          </button>
          <UnduhRekapTerminButton
            terminExportRows={terminExportRows}
            karyawanItems={karyawanDownloadItems}
            periodeLabel={periodLabel}
            divisiLabel={filterDivisi === 'ALL' ? 'Semua Divisi' : filterDivisi}
            profilPerusahaan={profilPerusahaan}
            onFeedback={onFeedback}
          />
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportPdf}
            className="px-3 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
            title="Unduh Rekap Pencairan Gaji ke file PDF A4 Landscape"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportXlsx}
            className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-emerald-300 border border-zinc-700 font-semibold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            title="Unduh Rekap Pencairan Gaji ke file Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Unduh Excel</span>
          </button>
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportCsv}
            className="px-2.5 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-300 border border-zinc-700 font-semibold rounded-xl text-xs flex items-center gap-1 cursor-pointer"
            title="Unduh Rekap Pencairan Gaji ke file CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* 5-Card KPI Strip matching the exact pattern */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="uppercase tracking-wider font-semibold">Total Gaji Kotor</span>
            <Wallet className="w-3.5 h-3.5 text-zinc-500" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-zinc-100">
            {formatRupiah(totals.gajiKotor)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {totals.countSudahCair} dari {rows.length} karyawan sudah cair
          </div>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="uppercase tracking-wider font-semibold">Total Piutang Awal</span>
            <FileSpreadsheet className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-rose-300">
            {formatRupiah(totals.totalPiutangAwal)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Sisa Total Bon: <span className="font-mono text-rose-400 font-semibold">{formatRupiah(totals.totalBonAkhir)}</span>
          </div>
        </div>

        <div className="bg-zinc-950 border border-amber-900/50 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-amber-300">
            <span className="uppercase tracking-wider font-semibold">Total Uang Titip</span>
            <PiggyBank className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-amber-300">
            {formatRupiah(totals.totalUangTitip)}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {totals.titipBaruDariGaji > 0
              ? `Termasuk +${formatRupiah(totals.titipBaruDariGaji)} titip gaji`
              : 'Saldo titip gaji & panen aktif'}
          </div>
        </div>

        <div className="bg-zinc-950 border border-rose-900/50 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-rose-300">
            <span className="uppercase tracking-wider font-semibold">Bon Dipotong</span>
            <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-rose-400">
            {totals.bonDipotong > 0 ? `-${formatRupiah(totals.bonDipotong)}` : 'Rp 0'}
          </div>
          <div className="mt-1 text-[11px] text-zinc-400">
            {totals.countPotongBon} karyawan dipotong bon
          </div>
        </div>

        <div className="bg-zinc-950 border border-emerald-900/60 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-emerald-300">
            <span className="uppercase tracking-wider font-semibold">Uang Diterima</span>
            <Banknote className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-base font-bold font-mono tabular-nums text-emerald-400">
            {formatRupiah(totals.uangDiterimaCash + totals.uangDiterimaTransfer)}
          </div>
          <div className="mt-1 text-[10px] font-mono flex items-center justify-between gap-2 text-zinc-300">
            <span className="text-emerald-300">Cash: {formatRupiah(totals.uangDiterimaCash)}</span>
            <span className="text-sky-300">TF: {formatRupiah(totals.uangDiterimaTransfer)}</span>
          </div>
        </div>
      </div>

      {/* Bonus Bulan Berjalan — Sudah Cair (Terpisah dari Penggajian Rutin) */}
      {bonusSlipsInPeriod.length > 0 && (
        <div className="bg-zinc-950/90 border border-amber-500/30 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-950/25 border-b border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Gift className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-bold text-amber-200">
                Bonus Bulan {periodLabel}
              </span>
              <span className="text-zinc-600">·</span>
              <span className="text-[11px] font-semibold text-emerald-400">Sudah Cair</span>
              <span className="text-zinc-600">·</span>
              <span className="text-[11px] text-zinc-400">
                Dicatat terpisah dari Gaji Kotor &amp; Termin Gaji
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums font-bold text-amber-300">
                {bonusSlipsInPeriod.length} Slip · {formatRupiah(totalBonusInPeriod)}
              </span>
              {onOpenBonus && (
                <button
                  type="button"
                  onClick={() => onOpenBonus()}
                  className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-zinc-950 border border-amber-500/40 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  + Bonus Baru
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300 border-collapse">
              <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2 px-3">Tgl &amp; Slip Bonus</th>
                  <th className="py-2 px-3">Karyawan &amp; Divisi</th>
                  <th className="py-2 px-3">Jenis Bonus &amp; Keterangan</th>
                  <th className="py-2 px-3">Pembayaran</th>
                  <th className="py-2 px-3 text-center">Status</th>
                  <th className="py-2 px-3 text-right">Nominal Bonus</th>
                  <th className="py-2 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {bonusSlipsInPeriod.map((b) => {
                  const ct = resolveSlipCashTransfer(b);
                  const bankLabel = ct.bankLabel
                    ? rekNameMap.get(ct.bankLabel.toUpperCase()) || ct.bankLabel
                    : '';
                  const nom = Math.max(0, Number(b.bonus) || Number(b.totalGajiKotor) || 0);
                  return (
                    <tr key={b.id} className="hover:bg-zinc-800/35 transition-colors">
                      <td className="py-2 px-3 whitespace-nowrap font-mono">
                        <div className="text-zinc-200 font-semibold">{b.tanggal}</div>
                        <div className="text-[10px] text-zinc-500">{b.slipNomor}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-bold text-zinc-100">{b.namaKaryawan}</div>
                        <div className="text-[11px] text-zinc-400">
                          {b.divisi} · <span className="font-mono text-zinc-500">{b.nikKaryawan}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-amber-300">
                          {b.jenisBonus || 'Bonus Karyawan'}
                        </div>
                        {b.keterangan && (
                          <div className="text-[10px] text-zinc-400 truncate max-w-[260px]" title={b.keterangan}>
                            {b.keterangan}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {ct.transfer > 0 && ct.cash > 0 ? (
                          <div className="text-[11px] font-mono">
                            <span className="text-emerald-400">Cash {formatRupiah(ct.cash)}</span>
                            <span className="text-zinc-600"> + </span>
                            <span className="text-sky-300">TF {formatRupiah(ct.transfer)}</span>
                            {bankLabel && <div className="text-[10px] font-sans text-sky-400/80">{bankLabel}</div>}
                          </div>
                        ) : ct.transfer > 0 ? (
                          <div>
                            <div className="text-sky-300 font-semibold">Transfer</div>
                            <div className="text-[10px] text-sky-400/80">{bankLabel || b.rekeningSumber}</div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-emerald-400 font-semibold">Tunai</div>
                            <div className="text-[10px] text-zinc-500">{rekNameMap.get('KAS01') || 'KAS01'}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Sudah Cair</span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-amber-300">{formatRupiah(nom)}</div>
                        {(Number(b.potonganKasbon) || 0) > 0 && (
                          <div className="text-[10px] font-sans text-rose-400">
                            Pot. bon -{formatRupiah(Number(b.potonganKasbon) || 0)}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenSlip(b)}
                          className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Receipt className="w-3 h-3" />
                          <span>Slip</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-zinc-950/70 p-3 rounded-xl border border-zinc-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama karyawan / NIK..."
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
            {availablePeriods.map((p) => (
              <option key={p.key} value={p.key}>
                Pencairan {p.label}
              </option>
            ))}
            <option value="ALL">Semua Periode Pencairan</option>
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
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Semua Karyawan ({karyawanList.length})</option>
            <option value="PENGGAJIAN_TERMIN">
              Penggajian Termin / Bertahap ({terminRowsInScope.length})
            </option>
            <option value="CAIR_SEBAGIAN">Cair Sebagian / Ada Sisa Gaji Termin</option>
            <option value="SUDAH_CAIR">Sudah Cair Penuh Periode Ini</option>
            <option value="BELUM_CAIR">Belum Cair / Ada Upah Pending</option>
            <option value="ADA_BON">Ada Piutang / Potong Bon</option>
            <option value="ADA_TITIP">Memiliki Uang Titip</option>
          </select>
        </div>
      </div>

      {/* Main Payroll Disbursement Pattern Table */}
      <div className="overflow-x-auto border border-zinc-800 rounded-xl">
        <table className="w-full text-left text-xs text-zinc-300 border-collapse">
          <thead className="bg-zinc-950 text-[10px] uppercase tracking-wider text-zinc-400 font-bold">
            <tr>
              <th rowSpan={2} className="py-2.5 px-2.5 border-b border-r border-zinc-800 text-center w-9">
                No
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 min-w-[200px]">
                Karyawan &amp; Divisi
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right whitespace-nowrap">
                Gaji Kotor
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right whitespace-nowrap">
                Total Piutang
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right whitespace-nowrap text-amber-300">
                Total Uang Titip
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-r border-zinc-800 text-right whitespace-nowrap text-rose-300">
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
                className="py-2.5 px-3 border-b border-r border-zinc-800 text-right whitespace-nowrap bg-rose-950/40 text-rose-300"
                title="Total sisa bon akhir setelah dipotong bon pada pencairan gaji"
              >
                Total Bon
                <span className="block text-[9px] font-normal text-rose-400/80 normal-case">
                  (Sisa Akhir)
                </span>
              </th>
              <th rowSpan={2} className="py-2.5 px-3 border-b border-zinc-800 text-center whitespace-nowrap">
                Aksi
              </th>
            </tr>
            <tr>
              <th className="py-1.5 px-3 border-b border-r border-zinc-800 text-right bg-emerald-950/30 text-emerald-300 whitespace-nowrap">
                <span className="inline-flex items-center gap-1">
                  <Banknote className="w-3 h-3" /> Cash
                </span>
              </th>
              <th className="py-1.5 px-3 border-b border-r border-zinc-800 text-right bg-sky-950/30 text-sky-300 whitespace-nowrap">
                <span className="inline-flex items-center gap-1">
                  <ArrowRightLeft className="w-3 h-3" /> Transfer
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-zinc-500">
                  Tidak ada karyawan yang sesuai filter pencairan gaji.
                </td>
              </tr>
            ) : (
              rows.map((r, idx) => {
                const k = r.karyawan;
                const latestSlip = r.slipsPeriode[0];
                const slipsAsc = [...r.slipsPeriode].reverse();
                const isMultiTermin = slipsAsc.length > 1;
                const isTerminExpanded = isMultiTermin && !collapsedTerminIds[k.id];
                return (
                  <React.Fragment key={k.id}>
                    <tr
                      className={`hover:bg-zinc-800/40 transition-colors ${
                        r.sudahCair ? 'bg-emerald-950/10' : ''
                      }`}
                    >
                      <td className="py-3 px-2.5 text-center font-mono text-zinc-500 border-r border-zinc-800/60">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 border-r border-zinc-800/60">
                        <div className="flex items-center gap-2.5">
                          <KaryawanAvatar
                            nama={k.nama}
                            fotoUrl={k.fotoUrl}
                            size="sm"
                            theme="dark"
                            onClick={() => {
                              if (k.fotoUrl && onPreviewFoto) {
                                onPreviewFoto({
                                  nama: k.nama,
                                  jabatan: k.jabatan,
                                  divisi: k.divisi || k.departemen,
                                  fotoUrl: k.fotoUrl,
                                });
                              } else if (onEditKaryawan) {
                                onEditKaryawan(k);
                              }
                            }}
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-zinc-100 flex items-center gap-1.5 flex-wrap">
                              <span>{k.nama}</span>
                              {r.sisaGajiTermin > 0 ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-200 bg-sky-950/90 border border-sky-700/80 px-1.5 py-0.5 rounded">
                                  <Clock className="w-2.5 h-2.5 text-sky-400" />
                                  Cair Sebagian · Sisa {formatRupiah(r.sisaGajiTermin)}
                                </span>
                              ) : r.sudahCair ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-800/70 px-1.5 py-0.5 rounded">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  Cair{slipsAsc.length > 1 ? ` (${slipsAsc.length} termin)` : ''}
                                </span>
                              ) : r.upahBelumCair > 0 ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300 bg-amber-950/70 border border-amber-800/70 px-1.5 py-0.5 rounded">
                                  <Clock className="w-2.5 h-2.5" />
                                  {r.hariBelumCair} hari
                                </span>
                              ) : null}
                              {isMultiTermin && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedTerminIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                                  }
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
                                  title={
                                    isTerminExpanded
                                      ? 'Sembunyikan rincian per termin'
                                      : 'Tampilkan rincian per termin'
                                  }
                                >
                                  {isTerminExpanded ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                  <span>{slipsAsc.length} Termin</span>
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-400 truncate">
                              {k.divisi || k.departemen} · <span className="font-mono text-zinc-500">{k.nik}</span>
                              {r.totalBonusCair > 0 && (
                                <span className="text-amber-300 font-medium">
                                  {' '}· Bonus cair: {formatRupiah(r.totalBonusCair)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                    {/* 1. Gaji Kotor */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {r.gajiKotor > 0 ? (
                        <div>
                          <span className="font-bold text-zinc-100">{formatRupiah(r.gajiKotor)}</span>
                          {r.sisaGajiTermin > 0 ? (
                            <div className="text-[10px] text-sky-400 font-sans font-semibold">
                              Sisa blm cair: {formatRupiah(r.sisaGajiTermin)}
                            </div>
                          ) : r.upahBelumCair > 0 && r.sudahCair ? (
                            <div className="text-[10px] text-amber-400 font-sans">
                              +{formatRupiah(r.upahBelumCair)} belum cair
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>

                    {/* 2. Total Piutang */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {r.totalPiutangAwal > 0 ? (
                        <span className="font-semibold text-rose-300">
                          {formatRupiah(r.totalPiutangAwal)}
                        </span>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>

                    {/* 3. Total Uang Titip */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {r.totalUangTitip > 0 ? (
                        <div>
                          <span className="font-bold text-amber-300">
                            {formatRupiah(r.totalUangTitip)}
                          </span>
                          {r.titipBaruDariGaji > 0 && (
                            <div className="text-[10px] text-amber-400/90 font-sans">
                              +{formatRupiah(r.titipBaruDariGaji)} dr gaji
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>

                    {/* 4. Bon Dipotong */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60">
                      {r.bonDipotong > 0 ? (
                        <span className="font-bold text-rose-400">
                          -{formatRupiah(r.bonDipotong)}
                        </span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>

                    {/* 5A. Uang Diterima: CASH */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-emerald-950/10">
                      {r.uangDiterimaCash > 0 ? (
                        <span className="font-bold text-emerald-400">
                          {formatRupiah(r.uangDiterimaCash)}
                        </span>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>

                    {/* 5B. Uang Diterima: TRANSFER */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-sky-950/10">
                      {r.uangDiterimaTransfer > 0 ? (
                        <div>
                          <span className="font-bold text-sky-300">
                            {formatRupiah(r.uangDiterimaTransfer)}
                          </span>
                          {r.bankLabels.length > 0 && (
                            <div className="text-[10px] text-sky-400/80 font-sans truncate max-w-[130px] ml-auto">
                              {r.bankLabels
                                .map((kode) => rekNameMap.get(kode.toUpperCase()) || kode)
                                .join(', ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>

                    {/* 6. KOLOM TERAKHIR: TOTAL BON (Sisa Akhir setelah potong bon) */}
                    <td className="py-3 px-3 text-right font-mono tabular-nums border-r border-zinc-800/60 bg-rose-950/15">
                      {r.totalBonAkhir > 0 ? (
                        <span className="font-extrabold text-rose-400">
                          {formatRupiah(r.totalBonAkhir)}
                        </span>
                      ) : r.bonDipotong > 0 ? (
                        <span className="text-[11px] font-bold text-emerald-400">
                          Rp 0 (Lunas)
                        </span>
                      ) : (
                        <span className="text-zinc-600">Rp 0</span>
                      )}
                    </td>

                    {/* 7. Aksi */}
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {r.slipDenganTitip && r.totalUangTitip > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTitipToReturn({
                                slip: r.slipDenganTitip!,
                                saldoTitipAktif: r.totalUangTitip,
                              })
                            }
                            className="px-2 py-1.5 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-zinc-950 border border-sky-500/40 font-bold rounded-lg text-[11px] cursor-pointer inline-flex items-center gap-1 transition-colors"
                            title={`Kembalikan Titip Gaji (${formatRupiah(r.slipDenganTitip.nominalDititipkan || 0)}) menjadi Sisa Gaji Belum Cair`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Kembalikan Titip</span>
                          </button>
                        )}
                        <UnduhRekapKaryawanRowButton
                          payloadPeriode={buildPayloadFromRow(r)}
                          payloadSemuaPeriode={buildAllPeriodsPayload(r)}
                          label="Unduh Rekap"
                          onFeedback={onFeedback}
                        />
                        {latestSlip && (
                          <button
                            type="button"
                            onClick={() => onOpenSlip(latestSlip)}
                            className="px-2 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-emerald-300 border border-zinc-700 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1"
                            title={`Lihat Slip ${latestSlip.slipNomor}`}
                          >
                            <Receipt className="w-3 h-3" />
                            <span>Slip</span>
                          </button>
                        )}
                        {onOpenStatement && (
                          <button
                            type="button"
                            onClick={() => onOpenStatement(r.mitraId)}
                            className="px-2 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                            title="Buka Rekening Koran Karyawan / Mitra"
                          >
                            Rek. Mitra
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenBayarGaji(k.id, { mode: 'BULAN_SEBELUMNYA_LANGSUNG' })}
                          className="px-2 py-1.5 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-zinc-950 border border-amber-500/40 font-bold rounded-lg text-[11px] cursor-pointer inline-flex items-center gap-1 transition-colors"
                          title={`Bayar gaji bulan lalu (${prevMonthName})`}
                        >
                          <History className="w-3 h-3" />
                          <span>Bln Lalu</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenBayarGaji(k.id, { mode: 'AKUMULASI_HARIAN' })}
                          className={`px-2.5 py-1.5 font-bold rounded-lg text-[11px] cursor-pointer inline-flex items-center gap-1 ${
                            r.sisaGajiTermin > 0
                              ? 'bg-sky-400 hover:bg-sky-300 text-zinc-950 shadow-sm'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                          }`}
                        >
                          <HandCoins className="w-3 h-3" />
                          <span>{r.sisaGajiTermin > 0 ? 'Lanjut Sisa' : 'Cairkan'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* Rincian pencairan setiap termin (Termin 1 -> Termin N) */}
                  {isTerminExpanded &&
                    slipsAsc.map((s, tIdx) => {
                      const kotorT = Number(s.totalGajiKotor) || 0;
                      const piutangT = Number(s.totalKasbonAwal) || 0;
                      const potT = Number(s.potonganKasbon) || 0;
                      const sisaT =
                        s.sisaKasbonAkhir !== undefined
                          ? Math.max(0, Number(s.sisaKasbonAkhir) || 0)
                          : Math.max(0, piutangT - potT);
                      const titipBaruT = Math.max(0, Number(s.nominalDititipkan) || 0);
                      const pakaiTitipT = Math.max(0, Number(s.nominalPakaiTitipan) || 0);
                      const totalTitipT =
                        s.saldoTitipAkhir !== undefined
                          ? Math.max(0, Number(s.saldoTitipAkhir) || 0)
                          : titipBaruT;
                      const ctT = resolveSlipCashTransfer(s);
                      const sisaBelumCairT = Math.max(0, Number(s.nominalSisaBelumCair) || 0);
                      const bankNameT = ctT.bankLabel
                        ? rekNameMap.get(ctT.bankLabel.toUpperCase()) || ctT.bankLabel
                        : '';

                      return (
                        <tr
                          key={`${k.id}__termin_${s.id}`}
                          className="bg-zinc-950/65 hover:bg-zinc-800/35 transition-colors text-[11px]"
                        >
                          <td className="py-2 px-2.5 text-center font-mono text-[10px] text-sky-400/80 border-r border-zinc-800/60">
                            T{tIdx + 1}
                          </td>
                          <td className="py-2 pl-6 pr-3 border-r border-zinc-800/60">
                            <div className="flex items-start gap-1.5">
                              <CornerDownRight className="w-3 h-3 text-sky-400/80 mt-0.5 shrink-0" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-sky-300">
                                    Termin {tIdx + 1} dari {slipsAsc.length}
                                  </span>
                                  <span className="text-zinc-600">·</span>
                                  <span className="font-mono text-zinc-300">{s.tanggal}</span>
                                  {s.jam && (
                                    <span className="font-mono text-[10px] text-zinc-500">{s.jam}</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-zinc-500 font-mono truncate">
                                  {s.slipNomor}
                                  {s.keterangan ? ` · ${s.keterangan}` : ''}
                                </div>
                              </div>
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
                                  <div className="text-[10px] text-sky-400/75 font-sans truncate max-w-[130px] ml-auto">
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
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenSlip(s)}
                              className="px-2 py-1 bg-zinc-800/80 hover:bg-zinc-700 text-emerald-300 border border-zinc-700/80 rounded text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1"
                              title={`Lihat Slip Termin ${tIdx + 1} (${s.slipNomor})`}
                            >
                              <Receipt className="w-2.5 h-2.5" />
                              <span>Slip T{tIdx + 1}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-zinc-950 border-t-2 border-zinc-700 font-mono tabular-nums text-xs font-extrabold">
              <tr>
                <td colSpan={2} className="py-3 px-3 font-sans text-zinc-100 uppercase tracking-wider border-r border-zinc-800">
                  Total Keseluruhan ({rows.length} Karyawan)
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
                  {totals.bonDipotong > 0 ? `-${formatRupiah(totals.bonDipotong)}` : 'Rp 0'}
                </td>
                <td className="py-3 px-3 text-right text-emerald-400 border-r border-zinc-800 bg-emerald-950/25">
                  {formatRupiah(totals.uangDiterimaCash)}
                </td>
                <td className="py-3 px-3 text-right text-sky-300 border-r border-zinc-800 bg-sky-950/25">
                  {formatRupiah(totals.uangDiterimaTransfer)}
                </td>
                <td className="py-3 px-3 text-right text-rose-400 border-r border-zinc-800 bg-rose-950/30">
                  {formatRupiah(totals.totalBonAkhir)}
                </td>
                <td className="py-3 px-3 text-right font-sans text-[11px] text-emerald-300">
                  Cash + TF: {formatRupiah(totals.uangDiterimaCash + totals.uangDiterimaTransfer)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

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
              )} berhasil dikembalikan menjadi Sisa Gaji Belum Cair. Klik "Lanjut Sisa" untuk mencairkannya via Transfer / Cash.`
            );
          }}
        />
      )}
    </div>
  );
};
