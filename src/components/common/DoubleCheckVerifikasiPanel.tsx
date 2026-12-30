import React, { useEffect, useState, useMemo } from 'react';
import {
  ShieldCheck,
  Wallet,
  Building2,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  TrendingUp,
  TrendingDown,
  Boxes,
} from 'lucide-react';
import {
  Rekening,
  TANPA_DIVISI_VALUE,
  isTanpaDivisi,
  isRekeningBolehMinus,
} from '../../server/types.ts';
import { api } from '../../api/client.ts';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { RekeningColorPicker, getRekeningTheme } from './RekeningColorPicker.tsx';

export const DEFAULT_DIVISI_LIST: string[] = [
  'Gudang Wijaya Agro',
  'CV Wijaya Agro',
  'PT Wijaya Agro Perkasa',
  'Okussa',
  'Wijaya Karya',
  'Wijaya Transport',
  'BRILink',
];

const DIVISI_KODE_MAP: Record<string, string> = {
  'gudang wijaya agro': 'REK-GWA',
  'wijaya karya': 'REK-WK',
  'wijaya transport': 'REK-WT',
  'cv wijaya agro': 'REK-CVA',
  'pt wijaya agro perkasa': 'REK-WAP',
  'okussa': 'REK-OKU',
  'brilink': 'REK-BRILINK',
};

/**
 * Mencari rekening buku arus kas divisi (OPERASIONAL_DIVISI) yang sesuai dengan nama divisi.
 */
export function resolveDivisiAccount(
  divisiName: string,
  rekeningList: Rekening[]
): { kode: string; nama: string; saldoSaatIni: number } {
  if (isTanpaDivisi(divisiName)) {
    return {
      kode: 'NON-DIVISI',
      nama: 'Tanpa Arus Kas Divisi',
      saldoSaatIni: 0,
    };
  }
  const cleanName = String(divisiName || '').trim();
  const norm = cleanName.toLowerCase();
  const mappedKode =
    DIVISI_KODE_MAP[norm] ||
    `REK-${cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'DIV'}`;

  const matched =
    rekeningList.find((r) => r.kode.toUpperCase() === mappedKode.toUpperCase()) ||
    rekeningList.find(
      (r) =>
        r.kategori === 'OPERASIONAL_DIVISI' &&
        (r.atasNama.toLowerCase() === `divisi ${norm}` ||
          r.nama.toLowerCase().includes(norm))
    );

  if (matched) {
    return {
      kode: matched.kode,
      nama: matched.nama,
      saldoSaatIni: Number(matched.saldoSaatIni) || 0,
    };
  }

  return {
    kode: mappedKode,
    nama: `Buku Arus Kas ${cleanName || 'Divisi'}`,
    saldoSaatIni: 0,
  };
}

/**
 * Filter rekening murni untuk Transfer Bank & Afiliasi Riil.
 * Mengecualikan Buku Operasional Divisi (OPERASIONAL_DIVISI) serta rekening virtual/kas tunai
 * agar kasir tidak salah memilih buku tracking divisi sebagai rekening bank fisik.
 */
export function isRealTransferBankAccount(r: Rekening): boolean {
  return (
    r.status === 'AKTIF' &&
    !r.isVirtual &&
    r.kategori !== 'OPERASIONAL_DIVISI' &&
    r.kode !== 'KAS01' &&
    r.kode !== 'BON01' &&
    r.kode !== 'TIT01' &&
    r.kode !== 'SINKRON'
  );
}

/**
 * Hook dinamis untuk mengambil daftar divisi dari API + fallback standar perusahaan.
 */
export function useDivisiOptions(): string[] {
  const [customDivisi, setCustomDivisi] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .getDivisi()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setCustomDivisi(list.map((d) => String(d.nama || '').trim()).filter(Boolean));
        }
      })
      .catch(() => {
        // Fallback aman ke DEFAULT_DIVISI_LIST
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(() => {
    const merged = new Set<string>(DEFAULT_DIVISI_LIST);
    for (const d of customDivisi) {
      if (d) merged.add(d);
    }
    return Array.from(merged);
  }, [customDivisi]);
}

export interface ArusKasDivisiSelectorCardProps {
  direction: 'MASUK' | 'KELUAR';
  transactionKind?: 'PENJUALAN' | 'MODAL_PEMBELIAN' | 'BEBAN_PENGELUARAN';
  metode: string;
  nominal: number;
  divisi: string;
  divisiOptions: string[];
  onChangeDivisi: (divisi: string) => void;
  rekeningList: Rekening[];
  theme?: 'dark' | 'light';
  isBelumPutusHarga?: boolean;
  lockedDivisi?: boolean;
  onDivisiCreated?: () => void;
}

/**
 * Komponen utama pada form Penjualan & Pembelian untuk memilih Arus Kas Divisi
 * sekaligus menampilkan saldo divisi saat ini dan simulasi penambahan/pengurangan otomatisnya.
 */
export const ArusKasDivisiSelectorCard: React.FC<ArusKasDivisiSelectorCardProps> = ({
  direction,
  transactionKind,
  metode,
  nominal,
  divisi,
  divisiOptions,
  onChangeDivisi,
  rekeningList,
  theme = 'dark',
  isBelumPutusHarga = false,
  lockedDivisi = false,
  onDivisiCreated,
}) => {
  const isDark = theme === 'dark';
  const [showAddInput, setShowAddInput] = useState(false);
  const [newDivisiName, setNewDivisiName] = useState('');
  const [addingDivisi, setAddingDivisi] = useState(false);
  const [extraOptions, setExtraOptions] = useState<string[]>([]);

  const tanpaDivisiActive = isTanpaDivisi(divisi);

  const allOptions = useMemo(() => {
    if (lockedDivisi && divisi) return [divisi];
    const set = new Set<string>(divisiOptions);
    for (const ex of extraOptions) {
      if (ex && !isTanpaDivisi(ex)) set.add(ex);
    }
    if (divisi && !isTanpaDivisi(divisi)) set.add(divisi);
    set.delete(TANPA_DIVISI_VALUE);
    return Array.from(set);
  }, [divisiOptions, extraOptions, divisi, lockedDivisi]);

  const isNonTunai =
    isBelumPutusHarga ||
    metode === 'KASBON' ||
    metode === 'PIUTANG' ||
    metode === 'TITIP' ||
    metode === 'HUTANG' ||
    metode === 'INTERNAL_PT' ||
    metode === 'SINKRON' ||
    metode === 'PEMAKAIAN_PENGELUARAN';

  const effectiveKind =
    transactionKind ?? (direction === 'MASUK' ? 'PENJUALAN' : 'MODAL_PEMBELIAN');
  const isModalPembelian = direction === 'KELUAR' && effectiveKind === 'MODAL_PEMBELIAN';

  const activeDivisiAcc = useMemo(
    () => resolveDivisiAccount(divisi, rekeningList),
    [divisi, rekeningList]
  );

  // Pembelian barang/komoditas untuk dijual kembali adalah MODAL DAGANG (uang berubah menjadi stok berjalan divisi),
  // sehingga tidak mengurangi Nilai Saldo Berjalan Divisi seperti beban pengeluaran murni.
  const deltaDivisi =
    tanpaDivisiActive || isNonTunai
      ? 0
      : direction === 'MASUK'
      ? nominal
      : isModalPembelian
      ? 0
      : -nominal;
  const estimasiSaldoDivisi = tanpaDivisiActive ? 0 : activeDivisiAcc.saldoSaatIni + deltaDivisi;

  const handleCreateNewDivisi = async () => {
    const trimmed = newDivisiName.trim();
    if (!trimmed) return;
    setAddingDivisi(true);
    try {
      const created = await api.createDivisi({ nama: trimmed });
      const finalName = created?.nama || trimmed;
      setExtraOptions((prev) => [...prev, finalName]);
      onChangeDivisi(finalName);
      setNewDivisiName('');
      setShowAddInput(false);
      onDivisiCreated?.();
    } catch {
      setExtraOptions((prev) => [...prev, trimmed]);
      onChangeDivisi(trimmed);
      setNewDivisiName('');
      setShowAddInput(false);
    } finally {
      setAddingDivisi(false);
    }
  };

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-2.5 text-xs transition-all ${
        direction === 'MASUK'
          ? isDark
            ? 'bg-emerald-950/25 border-emerald-700/60'
            : 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80'
          : isDark
          ? 'bg-sky-950/25 border-sky-800/60'
          : 'bg-sky-50/60 dark:bg-sky-950/40 border-sky-300 dark:border-sky-700/80'
      }`}
    >
      {/* Header Label */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <Building2
            className={`w-4 h-4 shrink-0 ${
              direction === 'MASUK'
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-emerald-700 dark:text-emerald-300'
                : isDark
                ? 'text-sky-400'
                : 'text-sky-700 dark:text-sky-300'
            }`}
          />
          <span
            className={`font-bold text-xs ${
              isDark ? 'text-zinc-100' : 'text-zinc-900 dark:text-slate-100'
            }`}
          >
            Pilih Arus Kas Divisi <span className="text-rose-500">*</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {tanpaDivisiActive ? (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-zinc-800 text-zinc-200 border-zinc-600'
                  : 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-800 dark:text-slate-100 border-zinc-400'
              }`}
            >
              Tanpa Arus Kas Divisi
            </span>
          ) : isNonTunai ? (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-amber-950/70 text-amber-300 border-amber-800'
                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700/80'
              }`}
            >
              Non-Tunai (Saldo Divisi Tetap)
            </span>
          ) : direction === 'MASUK' ? (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/80'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              <span>Otomatis +Saldo Divisi</span>
            </span>
          ) : isModalPembelian ? (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-sky-950 text-sky-300 border-sky-800'
                  : 'bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-700/80'
              }`}
            >
              <Boxes className="w-3 h-3" />
              <span>Modal Dagang (+Stok Divisi)</span>
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-rose-950 text-rose-300 border-rose-800'
                  : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-700/80'
              }`}
            >
              <TrendingDown className="w-3 h-3" />
              <span>Pengeluaran (−Saldo Divisi)</span>
            </span>
          )}

          {!lockedDivisi ? (
            <button
              type="button"
              onClick={() => setShowAddInput((v) => !v)}
              className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                isDark
                  ? 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-zinc-700'
                  : 'bg-white dark:bg-slate-900 hover:bg-zinc-100 dark:hover:bg-slate-800 text-zinc-700 dark:text-slate-200 border-zinc-300 dark:border-slate-700'
              }`}
              title="Tambah Divisi Baru"
            >
              <Plus className="w-3 h-3" />
              <span>Divisi Baru</span>
            </button>
          ) : (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                isDark
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/80'
              }`}
            >
              Terkunci: {divisi}
            </span>
          )}
        </div>
      </div>

      {/* Inline Add New Divisi */}
      {showAddInput && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newDivisiName}
            onChange={(e) => setNewDivisiName(e.target.value)}
            placeholder="Ketik nama divisi baru (misal: Divisi Beras)..."
            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${
              isDark
                ? 'bg-zinc-900 border-zinc-700 text-zinc-100 placeholder-zinc-500'
                : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-900 dark:text-slate-100 placeholder-zinc-400 dark:placeholder-slate-500'
            }`}
          />
          <button
            type="button"
            disabled={!newDivisiName.trim() || addingDivisi}
            onClick={handleCreateNewDivisi}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer shrink-0"
          >
            {addingDivisi ? '...' : 'Simpan'}
          </button>
        </div>
      )}

      {/* Quick Choice Division Pills with Live Balance */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {allOptions.map((opt) => {
          const acc = resolveDivisiAccount(opt, rekeningList);
          const isSelected = opt === divisi;
          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChangeDivisi(opt)}
              className={`text-left p-2 rounded-lg border transition-all cursor-pointer min-w-0 ${
                isSelected
                  ? direction === 'MASUK'
                    ? isDark
                      ? 'bg-emerald-600/25 border-emerald-400 text-emerald-100 shadow-xs'
                      : 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                    : isDark
                    ? 'bg-sky-600/25 border-sky-400 text-sky-100 shadow-xs'
                    : 'bg-sky-700 text-white border-sky-800 shadow-xs'
                  : isDark
                  ? 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80 text-zinc-800 dark:text-slate-100 hover:border-zinc-400'
              }`}
            >
              <div className="font-bold text-[11px] truncate">{opt}</div>
              <div
                className={`text-[10px] font-mono tabular-nums truncate mt-0.5 ${
                  isSelected
                    ? isDark
                      ? 'text-amber-300 font-semibold'
                      : 'text-emerald-100 font-semibold'
                    : isDark
                    ? 'text-zinc-400'
                    : 'text-zinc-500 dark:text-slate-400'
                }`}
                title={`${acc.kode}: ${formatRupiah(acc.saldoSaatIni)}`}
              >
                {acc.kode} · {formatRupiahSingkat(acc.saldoSaatIni)}
              </div>
            </button>
          );
        })}
        {!lockedDivisi && (
          <button
            type="button"
            onClick={() => onChangeDivisi(TANPA_DIVISI_VALUE)}
            className={`text-left p-2 rounded-lg border transition-all cursor-pointer min-w-0 col-span-2 sm:col-span-3 ${
              tanpaDivisiActive
                ? isDark
                  ? 'bg-zinc-800 border-amber-400 text-amber-200 shadow-xs'
                  : 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                : isDark
                ? 'bg-zinc-950/70 border-dashed border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
                : 'bg-zinc-50 dark:bg-slate-800/60 border-dashed border-zinc-300 dark:border-slate-700 text-zinc-700 dark:text-slate-200 hover:border-zinc-500'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[11px]">
                ⊘ Tanpa Divisi (Tidak Masuk Arus Kas Divisi Mana Pun)
              </span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  tanpaDivisiActive
                    ? isDark
                      ? 'bg-amber-500/20 text-amber-300 font-bold'
                      : 'bg-white/20 text-amber-200 font-bold'
                    : isDark
                    ? 'bg-zinc-900 text-zinc-400'
                    : 'bg-zinc-200 dark:bg-slate-700/80 text-zinc-600 dark:text-slate-300'
                }`}
              >
                OPSIONAL NON-DIVISI
              </span>
            </div>
          </button>
        )}
      </div>

      {/* Live Division Balance Mutation Preview */}
      <div
        className={`rounded-lg border p-2.5 grid grid-cols-3 gap-2 font-mono tabular-nums text-[11px] ${
          isDark
            ? 'bg-zinc-950/90 border-zinc-800'
            : 'bg-white dark:bg-slate-900 border-zinc-200 dark:border-slate-700/80'
        }`}
      >
        <div className="min-w-0">
          <div
            className={`text-[10px] font-sans truncate ${
              isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            Saldo {activeDivisiAcc.kode}
          </div>
          <div
            className={`font-semibold truncate ${
              isDark ? 'text-zinc-200' : 'text-zinc-800 dark:text-slate-100'
            }`}
            title={formatRupiah(activeDivisiAcc.saldoSaatIni)}
          >
            {formatRupiah(activeDivisiAcc.saldoSaatIni)}
          </div>
        </div>

        <div className="min-w-0">
          <div
            className={`text-[10px] font-sans truncate ${
              isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            {isNonTunai
              ? 'Mutasi Kas Divisi'
              : direction === 'MASUK'
              ? 'Arus Masuk (+)'
              : isModalPembelian
              ? 'Alokasi Modal Stok'
              : 'Pengeluaran (−)'}
          </div>
          <div
            className={`font-bold truncate ${
              isNonTunai
                ? isDark
                  ? 'text-amber-400'
                  : 'text-amber-700 dark:text-amber-300'
                : direction === 'MASUK'
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-emerald-700 dark:text-emerald-300'
                : isModalPembelian
                ? isDark
                  ? 'text-sky-300'
                  : 'text-sky-700 dark:text-sky-300'
                : isDark
                ? 'text-rose-400'
                : 'text-rose-700 dark:text-rose-300'
            }`}
            title={formatRupiah(nominal)}
          >
            {isNonTunai
              ? 'Rp 0'
              : isModalPembelian
              ? formatRupiah(nominal)
              : `${direction === 'MASUK' ? '+' : '-'}${formatRupiah(nominal)}`}
          </div>
        </div>

        <div className="min-w-0">
          <div
            className={`text-[10px] font-sans truncate ${
              isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'
            }`}
          >
            Nilai Saldo Divisi
          </div>
          <div
            className={`font-bold truncate ${
              estimasiSaldoDivisi < 0
                ? isDark
                  ? 'text-rose-400'
                  : 'text-rose-700 dark:text-rose-300'
                : isDark
                ? 'text-emerald-300'
                : 'text-emerald-800 dark:text-emerald-300'
            }`}
            title={formatRupiah(estimasiSaldoDivisi)}
          >
            {formatRupiah(estimasiSaldoDivisi)}
          </div>
        </div>
      </div>

      <p
        className={`text-[10px] leading-snug ${
          isDark ? 'text-zinc-400' : 'text-zinc-600 dark:text-slate-300'
        }`}
      >
        {tanpaDivisiActive ? (
          <>
            Opsi <strong>Tanpa Arus Kas Divisi</strong> aktif: transaksi ini <strong>tidak dimasukkan ke buku arus kas maupun laba-rugi divisi mana pun</strong> (hanya mencatat mutasi Kas/Bank PT sesuai metode pembayaran).
          </>
        ) : isNonTunai ? (
          <>
            Karena metode <strong>{isBelumPutusHarga ? 'BELUM PUTUS HARGA' : metode}</strong> (non-tunai), nilai saldo divisi <strong>{divisi}</strong> dicatat non-tunai dan disesuaikan otomatis saat penyelesaian kas/transfer.
          </>
        ) : direction === 'MASUK' ? (
          <>
            Penjualan ini menggerakkan arus kas masuk di divisi <strong>{divisi} ({activeDivisiAcc.kode})</strong> dan otomatis menambah nilai saldo divisi sebesar <strong>+{formatRupiah(nominal)}</strong>.
          </>
        ) : isModalPembelian ? (
          <>
            Pembelian ini dihitung sebagai <strong>MODAL DAGANG</strong> divisi <strong>{divisi} ({activeDivisiAcc.kode})</strong>: uang kas berubah wujud menjadi stok barang/komoditas senilai <strong>{formatRupiah(nominal)}</strong> yang berpotensi kembali &amp; untung saat terjual (berbeda dengan <em>Pengeluaran</em> yang memotong saldo divisi).
          </>
        ) : (
          <>
            Pengeluaran ini memotong langsung nilai saldo berjalan divisi <strong>{divisi} ({activeDivisiAcc.kode})</strong> sebesar <strong>-{formatRupiah(nominal)}</strong>.
          </>
        )}
      </p>
    </div>
  );
};

export interface DoubleCheckVerifikasiPanelProps {
  direction: 'MASUK' | 'KELUAR';
  transactionKind?: 'PENJUALAN' | 'MODAL_PEMBELIAN' | 'BEBAN_PENGELUARAN';
  metode: string;
  nominal: number;
  splitNominalTunai?: number;
  splitNominalTransfer?: number;
  rekeningList: Rekening[];
  selectedTransferKode: string;
  onChangeTransferKode?: (kode: string) => void;
  divisi: string;
  divisiOptions: string[];
  onChangeDivisi: (divisi: string) => void;
  verified: boolean;
  onToggleVerified: (checked: boolean) => void;
  theme?: 'dark' | 'light';
  isBelumPutusHarga?: boolean;
  lockedDivisi?: boolean;
}

export const DoubleCheckVerifikasiPanel: React.FC<DoubleCheckVerifikasiPanelProps> = ({
  direction,
  transactionKind,
  metode,
  nominal,
  splitNominalTunai,
  splitNominalTransfer,
  rekeningList,
  selectedTransferKode,
  onChangeTransferKode,
  divisi,
  divisiOptions,
  onChangeDivisi,
  verified,
  onToggleVerified,
  theme = 'light',
  isBelumPutusHarga = false,
  lockedDivisi = false,
}) => {
  const isDark = theme === 'dark';

  const bankAccounts = useMemo(
    () => rekeningList.filter(isRealTransferBankAccount),
    [rekeningList]
  );

  const isNonTunai =
    isBelumPutusHarga ||
    metode === 'KASBON' ||
    metode === 'PIUTANG' ||
    metode === 'TITIP' ||
    metode === 'HUTANG' ||
    metode === 'INTERNAL_PT' ||
    metode === 'SINKRON' ||
    metode === 'PEMAKAIAN_PENGELUARAN' ||
    nominal === 0;

  const isSplit = !isNonTunai && metode === 'SPLIT';

  const effectiveKind =
    transactionKind ?? (direction === 'MASUK' ? 'PENJUALAN' : 'MODAL_PEMBELIAN');
  const isModalPembelian = direction === 'KELUAR' && effectiveKind === 'MODAL_PEMBELIAN';

  const kasAccount: Rekening | undefined = useMemo(
    () => rekeningList.find((r) => r.kode === 'KAS01'),
    [rekeningList]
  );

  const selectedBankAccount: Rekening | undefined = useMemo(
    () =>
      bankAccounts.find((r) => r.kode === selectedTransferKode) ||
      rekeningList.find((r) => r.kode === selectedTransferKode) ||
      bankAccounts[0],
    [bankAccounts, rekeningList, selectedTransferKode]
  );

  const activeRealAccount: Rekening | undefined = useMemo(() => {
    if (isNonTunai) return undefined;
    if (metode === 'TUNAI') {
      return kasAccount;
    }
    if (metode === 'TRANSFER' || metode === 'SPLIT') {
      return selectedBankAccount;
    }
    return undefined;
  }, [isNonTunai, metode, kasAccount, selectedBankAccount]);

  const splitCashAmt = Math.max(0, Math.round(Number(splitNominalTunai) || 0));
  const splitTrfAmt = Math.max(
    0,
    Math.round(
      splitNominalTransfer !== undefined ? Number(splitNominalTransfer) || 0 : Math.max(0, nominal - splitCashAmt)
    )
  );
  const splitInvalidNominal =
    isSplit && (splitCashAmt <= 0 || splitTrfAmt <= 0 || splitCashAmt + splitTrfAmt !== Math.round(nominal));

  const kasSaldoSaatIni = Number(kasAccount?.saldoSaatIni) || 0;
  const kasSaldoAkhir =
    direction === 'MASUK' ? kasSaldoSaatIni + splitCashAmt : kasSaldoSaatIni - splitCashAmt;

  const bankSaldoSaatIni = Number(selectedBankAccount?.saldoSaatIni) || 0;
  const bankSaldoAkhir =
    direction === 'MASUK' ? bankSaldoSaatIni + splitTrfAmt : bankSaldoSaatIni - splitTrfAmt;

  const saldoSaatIni = Number(activeRealAccount?.saldoSaatIni) || 0;
  const estimasiSaldoAkhir =
    direction === 'MASUK' ? saldoSaatIni + nominal : saldoSaatIni - nominal;

  const tanpaDivisiActive = isTanpaDivisi(divisi);

  const activeDivisiAcc = useMemo(
    () => resolveDivisiAccount(divisi, rekeningList),
    [divisi, rekeningList]
  );
  const deltaDivisi =
    tanpaDivisiActive || isNonTunai
      ? 0
      : direction === 'MASUK'
      ? nominal
      : isModalPembelian
      ? 0
      : -nominal;
  const estimasiSaldoDivisiAkhir = tanpaDivisiActive
    ? 0
    : activeDivisiAcc.saldoSaatIni + deltaDivisi;

  const isKasBolehMinus = isRekeningBolehMinus(kasAccount);
  const isBankBolehMinus = isRekeningBolehMinus(selectedBankAccount);
  const isActiveBolehMinus = isRekeningBolehMinus(activeRealAccount);

  const splitKasTidakCukup =
    isSplit && direction === 'KELUAR' && !isKasBolehMinus && kasSaldoAkhir < 0;
  const splitBankTidakCukup =
    isSplit && direction === 'KELUAR' && !isBankBolehMinus && bankSaldoAkhir < 0;

  const saldoTidakCukup = isSplit
    ? splitKasTidakCukup || splitBankTidakCukup || splitInvalidNominal
    : !isNonTunai && direction === 'KELUAR' && !isActiveBolehMinus && estimasiSaldoAkhir < 0;

  const splitAuditMinusNotice =
    isSplit &&
    direction === 'KELUAR' &&
    !splitKasTidakCukup &&
    !splitBankTidakCukup &&
    ((isKasBolehMinus && kasSaldoAkhir < 0) || (isBankBolehMinus && bankSaldoAkhir < 0));

  const singleAuditMinusNotice =
    !isSplit &&
    !isNonTunai &&
    direction === 'KELUAR' &&
    isActiveBolehMinus &&
    estimasiSaldoAkhir < 0;

  const nonTunaiLabel = useMemo(() => {
    if (isBelumPutusHarga) return 'TIT01 — Titip Timbang (Belum Putus Harga · Rp 0 Uang Keluar)';
    if (metode === 'SINKRON') {
      return 'SINKRON — Terhitung SAH / LUNAS Tanpa Menggerakkan Uang Riil (Rp 0 Kas/Bank)';
    }
    if (metode === 'PEMAKAIAN_PENGELUARAN') {
      return 'PEMAKAIAN KE PENGELUARAN — Potong Stok & Otomatis Catat Pengeluaran (Rp 0 Kas)';
    }
    if (metode === 'INTERNAL_PT') {
      return 'INTERNAL_PT — Pemakaian Operasional PT (Rp 0 Uang Masuk)';
    }
    if (metode === 'KASBON' || metode === 'PIUTANG') {
      return 'BON01 — Piutang Mitra / Pabrik (Rp 0 Uang Riil Masuk)';
    }
    if (metode === 'TITIP') {
      return 'TIT01 — Saldo Titip Hasil Bumi Petani (Rp 0 Uang Riil Keluar)';
    }
    if (metode === 'HUTANG') {
      return 'TIT01 — Hutang Usaha Pemasok / Tempo (Rp 0 Uang Riil Keluar)';
    }
    if (nominal === 0) {
      return `${metode} — Transaksi Tarif Rp 0 (Rp 0 Uang ${direction === 'MASUK' ? 'Masuk' : 'Keluar'})`;
    }
    return 'Pencatatan Non-Tunai (Rp 0 Uang Riil)';
  }, [isBelumPutusHarga, metode, nominal, direction]);

  const ringkasanRekeningText = isNonTunai
    ? metode === 'SINKRON'
      ? 'SINKRON (Sah/Lunas Rp 0 Uang Riil)'
      : metode === 'PEMAKAIAN_PENGELUARAN'
      ? 'STOK -> PENGELUARAN (Rp 0 Kas)'
      : 'Non-Tunai (Rp 0 Uang Riil)'
    : isSplit
    ? `KAS01 (${formatRupiah(splitCashAmt)}) + ${selectedBankAccount?.kode || selectedTransferKode} (${formatRupiah(splitTrfAmt)})`
    : activeRealAccount
    ? `${activeRealAccount.kode} (${activeRealAccount.nama})`
    : metode;

  const containerCls = isDark
    ? 'rounded-xl border border-amber-500/40 bg-zinc-950/90 p-3.5 space-y-3 text-xs'
    : 'rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/50 dark:bg-amber-950/40 p-3.5 space-y-3 text-xs';

  const cardCls = isDark
    ? 'rounded-lg border border-zinc-800 bg-zinc-900 p-3 space-y-2'
    : 'rounded-lg border border-zinc-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3 space-y-2';

  const selectCls = isDark
    ? 'w-full px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 text-xs font-semibold focus:outline-none focus:border-emerald-500'
    : 'w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-zinc-900 dark:text-slate-100 text-xs font-semibold focus:outline-none focus:border-emerald-600';

  const mergedDivisiOptions = useMemo(() => {
    const s = new Set<string>(divisiOptions);
    if (divisi && !isTanpaDivisi(divisi)) s.add(divisi);
    s.delete(TANPA_DIVISI_VALUE);
    return Array.from(s);
  }, [divisiOptions, divisi]);

  return (
    <div className={containerCls}>
      {/* Header Double-Check */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className={`w-4 h-4 shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-700 dark:text-amber-300'}`}
          />
          <span
            className={`font-bold uppercase tracking-wider text-[11px] ${
              isDark ? 'text-amber-300' : 'text-amber-950 dark:text-amber-200'
            }`}
          >
            Double-Check Verifikasi Rekening &amp; Arus Kas Divisi
          </span>
        </div>
        <span
          className={`text-[10px] font-semibold ${
            isDark ? 'text-zinc-400' : 'text-zinc-600 dark:text-slate-300'
          }`}
        >
          Wajib dicek sebelum simpan
        </span>
      </div>

      {/* Poin 1: Uang Riil Masuk / Keluar Rekening Apa */}
      <div className={cardCls}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold">
            <Wallet
              className={`w-3.5 h-3.5 shrink-0 ${
                isNonTunai
                  ? isDark
                    ? 'text-amber-400'
                    : 'text-amber-700 dark:text-amber-300'
                  : direction === 'MASUK'
                  ? isDark
                    ? 'text-emerald-400'
                    : 'text-emerald-700 dark:text-emerald-300'
                  : isDark
                  ? 'text-rose-400'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            />
            <span className={isDark ? 'text-zinc-200' : 'text-zinc-900 dark:text-slate-100'}>
              {direction === 'MASUK'
                ? isSplit
                  ? '1. Split Masuk: Kas Tunai (KAS01) + Rekening Bank'
                  : '1. Uang Riil Masuk ke Rekening Fisik Apa?'
                : isSplit
                ? '1. Split Keluar: Kas Tunai (KAS01) + Rekening Bank'
                : '1. Uang Riil Keluar dari Rekening Fisik Apa?'}
            </span>
          </div>
          {!isNonTunai && (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded whitespace-nowrap ${
                isSplit
                  ? isDark
                    ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                    : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-200'
                  : direction === 'MASUK'
                  ? isDark
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                  : isDark
                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                  : 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300'
              }`}
            >
              {direction === 'MASUK' ? (
                <>
                  <ArrowDownLeft className="w-3 h-3" />
                  <span>{isSplit ? 'SPLIT MASUK' : 'UANG MASUK'}</span>
                </>
              ) : (
                <>
                  <ArrowUpRight className="w-3 h-3" />
                  <span>{isSplit ? 'SPLIT KELUAR' : 'UANG KELUAR'}</span>
                </>
              )}
            </span>
          )}
        </div>

        {isNonTunai ? (
          <div
            className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
              isDark
                ? 'bg-zinc-950 border-zinc-800 text-zinc-300'
                : 'bg-zinc-50 dark:bg-slate-800/60 border-zinc-200 dark:border-slate-700/80 text-zinc-700 dark:text-slate-200'
            }`}
          >
            <div className={`font-bold ${isDark ? 'text-amber-300' : 'text-amber-900 dark:text-amber-200'}`}>
              {nonTunaiLabel}
            </div>
            <p className={isDark ? 'text-zinc-400 text-[10px]' : 'text-zinc-500 dark:text-slate-400 text-[10px]'}>
              Tidak ada uang kas tunai maupun saldo rekening bank fisik yang berubah pada saat ini.
            </p>
          </div>
        ) : isSplit ? (
          <div className="space-y-2.5">
            {/* Rekening 1: Kas Tunai KAS01 */}
            <div
              className={`p-2.5 rounded-lg border space-y-2 ${
                isDark
                  ? 'bg-zinc-950/80 border-zinc-800'
                  : 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-700 text-white shrink-0">
                    KAS01
                  </span>
                  <span className={`font-bold truncate ${isDark ? 'text-zinc-100' : 'text-zinc-900 dark:text-slate-100'}`}>
                    {kasAccount?.nama || 'Kas Tunai Utama Kasir'}
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                  Porsi Cash
                </span>
              </div>
              <div
                className={`grid grid-cols-3 gap-2 pt-1.5 border-t text-[11px] font-mono tabular-nums ${
                  isDark ? 'border-zinc-800' : 'border-emerald-200/70 dark:border-emerald-800/50'
                }`}
              >
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    Saldo Saat Ini
                  </div>
                  <div className={`font-semibold ${isDark ? 'text-zinc-200' : 'text-zinc-800 dark:text-slate-100'}`}>
                    {formatRupiah(kasSaldoSaatIni)}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    {direction === 'MASUK' ? 'Cash Masuk (+)' : 'Cash Keluar (-)'}
                  </div>
                  <div
                    className={`font-bold ${
                      direction === 'MASUK'
                        ? isDark
                          ? 'text-emerald-400'
                          : 'text-emerald-700 dark:text-emerald-300'
                        : isDark
                        ? 'text-rose-400'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {direction === 'MASUK' ? '+' : '-'}
                    {formatRupiah(splitCashAmt)}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    Saldo Akhir
                  </div>
                  <div
                    className={`font-bold ${
                      splitKasTidakCukup
                        ? isDark
                          ? 'text-rose-400'
                          : 'text-rose-700 dark:text-rose-300'
                        : isDark
                        ? 'text-amber-300'
                        : 'text-zinc-900 dark:text-slate-100'
                    }`}
                  >
                    {formatRupiah(kasSaldoAkhir)}
                  </div>
                </div>
              </div>
            </div>

            {/* Rekening 2: Rekening Transfer Bank */}
            <div
              className={`p-2.5 rounded-lg border space-y-2 ${
                isDark
                  ? 'bg-zinc-950/80 border-zinc-800'
                  : 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/70'
              }`}
            >
              {onChangeTransferKode && bankAccounts.length > 0 ? (
                <div>
                  <label
                    className={`block text-[10px] font-semibold mb-1 ${
                      isDark ? 'text-zinc-400' : 'text-zinc-600 dark:text-slate-300'
                    }`}
                  >
                    {direction === 'MASUK'
                      ? 'Rekening Bank Penerima Porsi Transfer:'
                      : 'Rekening Bank Sumber Porsi Transfer:'}
                  </label>
                  <RekeningColorPicker
                    accounts={bankAccounts}
                    value={selectedBankAccount?.kode || selectedTransferKode}
                    onChange={(kode) => {
                      onToggleVerified(false);
                      onChangeTransferKode(kode);
                    }}
                    compact
                    showQuickUtama={false}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-700 text-white shrink-0">
                      {selectedBankAccount?.kode || selectedTransferKode}
                    </span>
                    <span className={`font-bold truncate ${isDark ? 'text-zinc-100' : 'text-zinc-900 dark:text-slate-100'}`}>
                      {selectedBankAccount?.nama || 'Rekening Transfer'}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                    Porsi Transfer
                  </span>
                </div>
              )}

              <div
                className={`grid grid-cols-3 gap-2 pt-1.5 border-t text-[11px] font-mono tabular-nums ${
                  isDark ? 'border-zinc-800' : 'border-indigo-200/70 dark:border-indigo-800/50'
                }`}
              >
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    Saldo Saat Ini
                  </div>
                  <div className={`font-semibold ${isDark ? 'text-zinc-200' : 'text-zinc-800 dark:text-slate-100'}`}>
                    {formatRupiah(bankSaldoSaatIni)}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    {direction === 'MASUK' ? 'Transfer Masuk (+)' : 'Transfer Keluar (-)'}
                  </div>
                  <div
                    className={`font-bold ${
                      direction === 'MASUK'
                        ? isDark
                          ? 'text-emerald-400'
                          : 'text-emerald-700 dark:text-emerald-300'
                        : isDark
                        ? 'text-rose-400'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {direction === 'MASUK' ? '+' : '-'}
                    {formatRupiah(splitTrfAmt)}
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                    Saldo Akhir
                  </div>
                  <div
                    className={`font-bold ${
                      splitBankTidakCukup
                        ? isDark
                          ? 'text-rose-400'
                          : 'text-rose-700 dark:text-rose-300'
                        : isDark
                        ? 'text-amber-300'
                        : 'text-zinc-900 dark:text-slate-100'
                    }`}
                  >
                    {formatRupiah(bankSaldoAkhir)}
                  </div>
                </div>
              </div>
            </div>

            {splitInvalidNominal && (
              <div
                className={`p-2 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-rose-950/70 border-rose-800 text-rose-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Nominal Cash dan Transfer masing-masing harus &gt; Rp 0 dan totalnya harus sama dengan {formatRupiah(nominal)}!</span>
              </div>
            )}

            {(splitKasTidakCukup || splitBankTidakCukup) && (
              <div
                className={`p-2 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-rose-950/70 border-rose-800 text-rose-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {splitKasTidakCukup && splitBankTidakCukup
                    ? 'Saldo KAS01 maupun Rekening Bank Transfer tidak mencukupi!'
                    : splitKasTidakCukup
                    ? 'Saldo Kas Tunai (KAS01) tidak mencukupi untuk porsi Cash!'
                    : `Saldo rekening ${selectedBankAccount?.kode || selectedTransferKode} tidak mencukupi untuk porsi Transfer!`}
                </span>
              </div>
            )}

            {splitAuditMinusNotice && (
              <div
                className={`p-2 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-amber-950/60 border-amber-700 text-amber-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Mode Audit ({selectedBankAccount?.kode || selectedTransferKode}): Saldo diizinkan menjadi minus ({formatRupiah(bankSaldoAkhir)}) agar transaksi tetap berjalan.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {metode === 'TRANSFER' && onChangeTransferKode && bankAccounts.length > 0 ? (
              <div>
                <label
                  className={`block text-[10px] font-semibold mb-1 ${
                    isDark ? 'text-zinc-400' : 'text-zinc-600 dark:text-slate-300'
                  }`}
                >
                  {direction === 'MASUK'
                    ? 'Pastikan Rekening Bank Penerima Uang Riil:'
                    : 'Pastikan Rekening Bank Sumber Pengeluaran:'}
                </label>
                <RekeningColorPicker
                  accounts={bankAccounts}
                  value={activeRealAccount?.kode || selectedTransferKode}
                  onChange={(kode) => {
                    onToggleVerified(false);
                    onChangeTransferKode(kode);
                  }}
                  compact
                  showQuickUtama={false}
                />
              </div>
            ) : (
              (() => {
                const th = getRekeningTheme(activeRealAccount, activeRealAccount?.kode || 'KAS01');
                return (
                  <div className={`p-2 rounded-lg border flex items-center gap-2 ${th.triggerClass}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${th.codeClass}`}>
                          {activeRealAccount?.kode || 'KAS01'}
                        </span>
                        <span className={`font-bold truncate ${th.nameClass}`}>
                          {activeRealAccount ? activeRealAccount.nama : 'Kas Tunai Utama'}
                        </span>
                      </div>
                      {activeRealAccount && (
                        <div className="text-[10px] text-zinc-600 dark:text-slate-400 truncate mt-0.5">
                          a.n. {activeRealAccount.atasNama} · {activeRealAccount.nomorRekening}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()
            )}

            {/* Mutasi Saldo Riil Preview */}
            <div
              className={`grid grid-cols-3 gap-2 pt-1.5 border-t text-[11px] font-mono tabular-nums ${
                isDark ? 'border-zinc-800' : 'border-zinc-200 dark:border-slate-700/80'
              }`}
            >
              <div>
                <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                  Saldo Fisik Saat Ini
                </div>
                <div className={`font-semibold ${isDark ? 'text-zinc-200' : 'text-zinc-800 dark:text-slate-100'}`}>
                  {formatRupiah(saldoSaatIni)}
                </div>
              </div>
              <div>
                <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                  {direction === 'MASUK' ? 'Uang Masuk (+)' : 'Uang Keluar (-)'}
                </div>
                <div
                  className={`font-bold ${
                    direction === 'MASUK'
                      ? isDark
                        ? 'text-emerald-400'
                        : 'text-emerald-700 dark:text-emerald-300'
                      : isDark
                      ? 'text-rose-400'
                      : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {direction === 'MASUK' ? '+' : '-'}
                  {formatRupiah(nominal)}
                </div>
              </div>
              <div>
                <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
                  Saldo Fisik Akhir
                </div>
                <div
                  className={`font-bold ${
                    saldoTidakCukup
                      ? isDark
                        ? 'text-rose-400'
                        : 'text-rose-700 dark:text-rose-300'
                      : isDark
                      ? 'text-amber-300'
                      : 'text-zinc-900 dark:text-slate-100'
                  }`}
                >
                  {formatRupiah(estimasiSaldoAkhir)}
                </div>
              </div>
            </div>

            {saldoTidakCukup && (
              <div
                className={`p-2 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-rose-950/70 border-rose-800 text-rose-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Saldo rekening fisik tidak mencukupi untuk pengeluaran ini!</span>
              </div>
            )}

            {singleAuditMinusNotice && (
              <div
                className={`p-2 rounded-md border flex items-center gap-1.5 text-[11px] font-semibold ${
                  isDark
                    ? 'bg-amber-950/60 border-amber-700 text-amber-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Mode Audit ({activeRealAccount?.kode}): Saldo akan menjadi {formatRupiah(estimasiSaldoAkhir)} (diizinkan minus sementara).
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Poin 2: Arus Kas Bergerak di Divisi Apa & Simulasi Saldo Divisi */}
      <div className={cardCls}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold">
            <Building2
              className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-sky-400' : 'text-sky-700 dark:text-sky-300'}`}
            />
            <span className={isDark ? 'text-zinc-200' : 'text-zinc-900 dark:text-slate-100'}>
              2. Arus Kas Bergerak di Divisi Apa?
            </span>
          </div>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
              isDark
                ? 'bg-sky-950 text-sky-300 border-sky-800'
                : 'bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-700/80'
            }`}
          >
            {activeDivisiAcc.kode}
          </span>
        </div>

        <select
          value={tanpaDivisiActive ? TANPA_DIVISI_VALUE : divisi}
          disabled={lockedDivisi}
          onChange={(e) => {
            if (lockedDivisi) return;
            onToggleVerified(false);
            onChangeDivisi(e.target.value);
          }}
          className={`${selectCls} ${lockedDivisi ? 'opacity-90 cursor-not-allowed' : ''}`}
        >
          {!lockedDivisi && (
            <option value={TANPA_DIVISI_VALUE}>
              ⊘ Tanpa Divisi (Tidak Masuk Arus Kas Divisi Mana Pun)
            </option>
          )}
          {(lockedDivisi ? [divisi] : mergedDivisiOptions).map((d) => {
            const dAcc = resolveDivisiAccount(d, rekeningList);
            return (
              <option key={d} value={d}>
                {d} ({dAcc.kode} — Saldo Divisi: {formatRupiah(dAcc.saldoSaatIni)})
              </option>
            );
          })}
        </select>

        {/* Mutasi Saldo Arus Kas Divisi Preview */}
        <div
          className={`grid grid-cols-3 gap-2 pt-1.5 border-t text-[11px] font-mono tabular-nums ${
            isDark ? 'border-zinc-800' : 'border-zinc-200 dark:border-slate-700/80'
          }`}
        >
          <div>
            <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
              Saldo Divisi Saat Ini
            </div>
            <div className={`font-semibold ${isDark ? 'text-zinc-200' : 'text-zinc-800 dark:text-slate-100'}`}>
              {tanpaDivisiActive ? 'Rp 0 (Non-Divisi)' : formatRupiah(activeDivisiAcc.saldoSaatIni)}
            </div>
          </div>
          <div>
            <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
              {tanpaDivisiActive || isNonTunai
                ? 'Mutasi Arus Kas'
                : direction === 'MASUK'
                ? 'Arus Masuk Divisi (+)'
                : isModalPembelian
                ? 'Modal Stok Divisi'
                : 'Pengeluaran Divisi (−)'}
            </div>
            <div
              className={`font-bold ${
                tanpaDivisiActive || isNonTunai
                  ? isDark
                    ? 'text-amber-400'
                    : 'text-amber-700 dark:text-amber-300'
                  : direction === 'MASUK'
                  ? isDark
                    ? 'text-emerald-400'
                    : 'text-emerald-700 dark:text-emerald-300'
                  : isModalPembelian
                  ? isDark
                    ? 'text-sky-300'
                    : 'text-sky-700 dark:text-sky-300'
                  : isDark
                  ? 'text-rose-400'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {tanpaDivisiActive || isNonTunai
                ? 'Rp 0'
                : isModalPembelian
                ? formatRupiah(nominal)
                : `${direction === 'MASUK' ? '+' : '-'}${formatRupiah(nominal)}`}
            </div>
          </div>
          <div>
            <div className={`text-[10px] font-sans ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
              Nilai Saldo Divisi
            </div>
            <div
              className={`font-bold ${
                estimasiSaldoDivisiAkhir < 0
                  ? isDark
                    ? 'text-rose-400'
                    : 'text-rose-700 dark:text-rose-300'
                  : isDark
                  ? 'text-emerald-300'
                  : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {tanpaDivisiActive ? 'Rp 0 (Non-Divisi)' : formatRupiah(estimasiSaldoDivisiAkhir)}
            </div>
          </div>
        </div>

        <p className={`text-[10px] ${isDark ? 'text-zinc-400' : 'text-zinc-500 dark:text-slate-400'}`}>
          {tanpaDivisiActive
            ? 'Transaksi ini TIDAK dimasukkan ke buku arus kas maupun laba-rugi divisi mana pun.'
            : isNonTunai
            ? `Dicatat pada Divisi ${divisi} (${activeDivisiAcc.kode}). Nilai saldo berjalan divisi menyesuaikan otomatis saat penyelesaian kas/transfer.`
            : direction === 'MASUK'
            ? `Otomatis menambah nilai saldo Divisi ${divisi} (${activeDivisiAcc.kode}) sebesar +${formatRupiah(nominal)}.`
            : isModalPembelian
            ? `Pembelian dicatat sebagai MODAL DAGANG Divisi ${divisi} (${activeDivisiAcc.kode}) senilai ${formatRupiah(nominal)} (uang berubah menjadi stok barang yang berpotensi kembali & untung saat terjual, sehingga nilai saldo berjalan divisi tetap utuh).`
            : `Pengeluaran operasional langsung mengurangi saldo Divisi ${divisi} (${activeDivisiAcc.kode}) sebesar -${formatRupiah(nominal)}.`}
        </p>
      </div>

      {/* Checkbox Konfirmasi Akhir */}
      <label
        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer select-none transition-colors ${
          verified
            ? isDark
              ? 'bg-emerald-950/60 border-emerald-600 text-emerald-200'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-950 dark:text-emerald-200'
            : isDark
            ? 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-amber-500/70'
            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 text-zinc-800 dark:text-slate-100 hover:border-amber-500'
        }`}
      >
        <input
          type="checkbox"
          checked={verified}
          disabled={saldoTidakCukup}
          onChange={(e) => onToggleVerified(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
        />
        <span className="text-[11px] leading-snug font-semibold">
          Saya sudah verifikasi ulang: Rekening Fisik{' '}
          <strong className={isDark ? 'text-white' : 'text-zinc-950 dark:text-slate-50'}>
            {ringkasanRekeningText}
          </strong>{' '}
          &amp; Arus Kas Divisi{' '}
          <strong className={isDark ? 'text-sky-300' : 'text-sky-900 dark:text-sky-200'}>
            {tanpaDivisiActive ? 'Tanpa Divisi (Non-Divisi)' : `${divisi} (${activeDivisiAcc.kode})`}
          </strong>{' '}
          sudah sesuai.
        </span>
      </label>
    </div>
  );
};
