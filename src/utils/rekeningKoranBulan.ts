import { RekeningKoranHistoryItem } from '../server/types.ts';

export const NAMA_BULAN_ID = [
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

export const NAMA_BULAN_SINGKAT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const BULAN_NAME_TO_INDEX: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agu: 8,
  agt: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
  dec: 12,
};

export interface RekeningKoranMonthInfo {
  key: string; // 'YYYY-MM' or 'TANPA_TANGGAL'
  label: string; // e.g. 'NOVEMBER 2026'
  displayName: string; // e.g. 'November 2026'
  shortLabel: string; // e.g. 'Nov 2026'
  year: number;
  month: number; // 1..12 or 0
}

export interface RekeningKoranMonthOption extends RekeningKoranMonthInfo {
  count: number;
  totalPiutang: number;
  totalTitip: number;
}

export type RekeningKoranGroupedEntry =
  | {
      kind: 'MONTH_DIVIDER';
      monthKey: string;
      label: string;
      displayName: string;
      shortLabel: string;
      count: number;
      totalPiutang: number;
      totalTitip: number;
      segmentIndex: number;
    }
  | {
      kind: 'ROW';
      row: RekeningKoranHistoryItem;
      rowNumber: number;
      monthKey: string;
      monthLabel: string;
    };

/**
 * Ekstrak patokan bulan (YYYY-MM) & label Bahasa Indonesia dari satu baris Rekening Koran.
 * Mendukung format DD/MM/YYYY, YYYY-MM-DD, maupun field periodeBulanKasbon (mis. "November 2026").
 */
export function extractMonthInfoFromRow(
  row: RekeningKoranHistoryItem
): RekeningKoranMonthInfo {
  const rawTgl = String(row.tanggal || '').trim();

  // Format DD/MM/YYYY
  const dmyMatch = rawTgl.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const mm = Number(dmyMatch[2]);
    const yyyy = Number(dmyMatch[3]);
    if (yyyy >= 1900 && mm >= 1 && mm <= 12) {
      const mName = NAMA_BULAN_ID[mm - 1];
      const mShort = NAMA_BULAN_SINGKAT_ID[mm - 1];
      return {
        key: `${yyyy}-${String(mm).padStart(2, '0')}`,
        label: `${mName.toUpperCase()} ${yyyy}`,
        displayName: `${mName} ${yyyy}`,
        shortLabel: `${mShort} ${yyyy}`,
        year: yyyy,
        month: mm,
      };
    }
  }

  // Format YYYY-MM-DD
  const isoMatch = rawTgl.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (isoMatch) {
    const yyyy = Number(isoMatch[1]);
    const mm = Number(isoMatch[2]);
    if (yyyy >= 1900 && mm >= 1 && mm <= 12) {
      const mName = NAMA_BULAN_ID[mm - 1];
      const mShort = NAMA_BULAN_SINGKAT_ID[mm - 1];
      return {
        key: `${yyyy}-${String(mm).padStart(2, '0')}`,
        label: `${mName.toUpperCase()} ${yyyy}`,
        displayName: `${mName} ${yyyy}`,
        shortLabel: `${mShort} ${yyyy}`,
        year: yyyy,
        month: mm,
      };
    }
  }

  // Fallback: periodeBulanKasbon ("November 2026")
  const rawPeriode = String(row.periodeBulanKasbon || '').trim();
  if (rawPeriode) {
    const words = rawPeriode.split(/\s+/);
    if (words.length >= 2) {
      const mIdx = BULAN_NAME_TO_INDEX[words[0].toLowerCase()];
      const yyyy = Number(words[1]);
      if (mIdx && yyyy >= 1900) {
        const mName = NAMA_BULAN_ID[mIdx - 1];
        const mShort = NAMA_BULAN_SINGKAT_ID[mIdx - 1];
        return {
          key: `${yyyy}-${String(mIdx).padStart(2, '0')}`,
          label: `${mName.toUpperCase()} ${yyyy}`,
          displayName: `${mName} ${yyyy}`,
          shortLabel: `${mShort} ${yyyy}`,
          year: yyyy,
          month: mIdx,
        };
      }
    }
  }

  return {
    key: 'TANPA_TANGGAL',
    label: 'PERIODE LAINNYA',
    displayName: 'Periode Lainnya',
    shortLabel: 'Lainnya',
    year: 0,
    month: 0,
  };
}

/**
 * Mengambil daftar bulan unik yang tersedia dari sekumpulan baris Rekening Koran,
 * beserta jumlah transaksi & total Piutang/Titip pada masing-masing bulan.
 */
export function getAvailableMonthsFromRows(
  rows: RekeningKoranHistoryItem[],
  getPiutangVal?: (row: RekeningKoranHistoryItem) => number,
  getTitipVal?: (row: RekeningKoranHistoryItem) => number,
  sortDirection: 'ASC' | 'DESC' = 'ASC'
): RekeningKoranMonthOption[] {
  const map = new Map<string, RekeningKoranMonthOption>();

  for (const row of rows) {
    const info = extractMonthInfoFromRow(row);
    const pVal = getPiutangVal ? getPiutangVal(row) : row.debet || 0;
    const tVal = getTitipVal
      ? getTitipVal(row)
      : row.kredit > 0
      ? row.kredit
      : row.nominalMutasiHak || 0;

    const existing = map.get(info.key);
    if (existing) {
      existing.count += 1;
      existing.totalPiutang += pVal;
      existing.totalTitip += tVal;
    } else {
      map.set(info.key, {
        ...info,
        count: 1,
        totalPiutang: pVal,
        totalTitip: tVal,
      });
    }
  }

  const list = Array.from(map.values());
  list.sort((a, b) => {
    if (a.key === 'TANPA_TANGGAL') return 1;
    if (b.key === 'TANPA_TANGGAL') return -1;
    const cmp = a.key.localeCompare(b.key);
    return sortDirection === 'DESC' ? -cmp : cmp;
  });
  return list;
}

/**
 * Memfilter baris Rekening Koran berdasarkan daftar bulan (YYYY-MM) yang diceklis.
 * Jika selectedMonths kosong/undefined/null, kembalikan semua baris (mode lengkap).
 */
export function filterRowsBySelectedMonths(
  rows: RekeningKoranHistoryItem[],
  selectedMonths?: string[] | null
): RekeningKoranHistoryItem[] {
  if (!selectedMonths || selectedMonths.length === 0) return rows;
  const set = new Set(selectedMonths);
  return rows.filter((row) => set.has(extractMonthInfoFromRow(row).key));
}

/**
 * Menyusun urutan baris yang telah disisipi PEMBATAS BULAN setiap kali berpindah bulan,
 * lengkap dengan jumlah transaksi dan subtotal Piutang & Titip pada segmen bulan tersebut.
 */
export function buildMonthGroupedSequence(
  rows: RekeningKoranHistoryItem[],
  getPiutangVal: (row: RekeningKoranHistoryItem) => number,
  getTitipVal: (row: RekeningKoranHistoryItem) => number
): RekeningKoranGroupedEntry[] {
  if (!rows || rows.length === 0) return [];

  // Kumpulkan segmen kontigu berdasarkan bulan (mempertahankan urutan asli baris: ASC atau DESC)
  interface Segment {
    info: RekeningKoranMonthInfo;
    items: RekeningKoranHistoryItem[];
    totalPiutang: number;
    totalTitip: number;
  }

  const segments: Segment[] = [];
  for (const row of rows) {
    const info = extractMonthInfoFromRow(row);
    const pVal = getPiutangVal(row);
    const tVal = getTitipVal(row);
    const lastSeg = segments[segments.length - 1];
    if (lastSeg && lastSeg.info.key === info.key) {
      lastSeg.items.push(row);
      lastSeg.totalPiutang += pVal;
      lastSeg.totalTitip += tVal;
    } else {
      segments.push({
        info,
        items: [row],
        totalPiutang: pVal,
        totalTitip: tVal,
      });
    }
  }

  const result: RekeningKoranGroupedEntry[] = [];
  let rowNumber = 0;

  segments.forEach((seg, segIdx) => {
    result.push({
      kind: 'MONTH_DIVIDER',
      monthKey: seg.info.key,
      label: seg.info.label,
      displayName: seg.info.displayName,
      shortLabel: seg.info.shortLabel,
      count: seg.items.length,
      totalPiutang: seg.totalPiutang,
      totalTitip: seg.totalTitip,
      segmentIndex: segIdx,
    });

    for (const row of seg.items) {
      rowNumber += 1;
      result.push({
        kind: 'ROW',
        row,
        rowNumber,
        monthKey: seg.info.key,
        monthLabel: seg.info.displayName,
      });
    }
  });

  return result;
}

/**
 * Label periode yang rapi untuk header dokumen cetak / PDF / JPG / Excel / WA.
 */
export function buildPeriodeLabel(
  availableMonths: RekeningKoranMonthOption[],
  selectedMonths?: string[] | null
): {
  isPartial: boolean;
  label: string;
  fileSuffix: string;
} {
  if (availableMonths.length === 0) {
    return {
      isPartial: false,
      label: 'Semua Bulan',
      fileSuffix: '',
    };
  }

  if (
    !selectedMonths ||
    selectedMonths.length === 0 ||
    selectedMonths.length >= availableMonths.length
  ) {
    if (availableMonths.length === 1) {
      return {
        isPartial: false,
        label: `Lengkap (${availableMonths[0].displayName})`,
        fileSuffix: availableMonths[0].key !== 'TANPA_TANGGAL' ? availableMonths[0].key : 'Lengkap',
      };
    }
    const sortedAsc = [...availableMonths]
      .filter((m) => m.key !== 'TANPA_TANGGAL')
      .sort((a, b) => a.key.localeCompare(b.key));
    const rangeText =
      sortedAsc.length >= 2
        ? `${sortedAsc[0].shortLabel} – ${sortedAsc[sortedAsc.length - 1].shortLabel}`
        : `${availableMonths.length} Bulan`;
    return {
      isPartial: false,
      label: `Semua Bulan (${rangeText})`,
      fileSuffix: 'Semua_Bulan',
    };
  }

  const selectedSet = new Set(selectedMonths);
  const picked = availableMonths
    .filter((m) => selectedSet.has(m.key))
    .sort((a, b) => a.key.localeCompare(b.key));

  if (picked.length === 0) {
    return {
      isPartial: true,
      label: 'Tidak Ada Bulan Dipilih',
      fileSuffix: 'Kosong',
    };
  }

  if (picked.length === 1) {
    return {
      isPartial: true,
      label: `Bulan ${picked[0].displayName}`,
      fileSuffix: picked[0].key,
    };
  }

  if (picked.length <= 3) {
    return {
      isPartial: true,
      label: picked.map((m) => m.shortLabel).join(', '),
      fileSuffix: picked.map((m) => m.key).join('_'),
    };
  }

  return {
    isPartial: true,
    label: `${picked.length} Bulan (${picked[0].shortLabel} – ${picked[picked.length - 1].shortLabel})`,
    fileSuffix: `${picked[0].key}_sd_${picked[picked.length - 1].key}_${picked.length}Bln`,
  };
}
