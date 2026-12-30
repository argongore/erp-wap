import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Rekening } from '../../server/types.ts';
import { formatRupiah } from '../../utils/format.ts';

export type RekeningGroupKey = 'UTAMA' | 'BANK' | 'KHUSUS' | 'DIVISI' | 'NONKAS';

export interface RekeningVisualTheme {
  group: RekeningGroupKey;
  priority: number;
  labelShort: string;
  triggerClass: string;
  rowClass: string;
  rowActiveClass: string;
  codeClass: string;
  nameClass: string;
  balanceClass: string;
  historyCodeClass: string;
}

export interface RekeningExtraOption {
  value: string;
  label: string;
  code?: string;
  subtitle?: string;
  quickLabel?: string;
}

export function isAnakPerusahaanAcc(r?: Rekening): boolean {
  return Boolean(
    r && (r.isAnakPerusahaan || r.kategori === 'ANAK_PERUSAHAAN' || r.kode === 'REK-DPPARABO')
  );
}

export function isRekeningTitipAcc(r?: Rekening): boolean {
  return Boolean(
    r && !isAnakPerusahaanAcc(r) && (r.isRekeningTitip || r.kategori === 'REKENING_TITIP')
  );
}

export function getRekeningTheme(r?: Rekening, fallbackKode?: string): RekeningVisualTheme {
  const kode = String(r?.kode || fallbackKode || '').trim().toUpperCase();
  const nama = String(r?.nama || '').trim().toUpperCase();
  const kategori = String(r?.kategori || '').trim().toUpperCase();

  // 0a. HUTANG_MITRA (Bon Toko / Bengkel / Kasbon PT ke Mitra — Indigo)
  if (kode === 'HUTANG_MITRA') {
    return {
      group: 'NONKAS',
      priority: 49,
      labelShort: 'Bon Mitra',
      triggerClass:
        'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700/80 hover:border-indigo-400 dark:hover:border-indigo-500',
      rowClass:
        'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-200/90 dark:border-indigo-800/60 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50',
      rowActiveClass:
        'bg-indigo-100 dark:bg-indigo-900/65 border-indigo-500 dark:border-indigo-400 ring-1 ring-indigo-400/50',
      codeClass: 'bg-indigo-200/80 dark:bg-indigo-900/80 text-indigo-950 dark:text-indigo-100',
      nameClass: 'text-indigo-950 dark:text-indigo-100',
      balanceClass: 'text-indigo-700 dark:text-indigo-300',
      historyCodeClass:
        'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700',
    };
  }

  // 0b. Special Non-Kas options (SINKRON, STOK_INTERNAL, POTONG_LANGSUNG)
  if (kode === 'SINKRON' || kode === 'STOK_INTERNAL' || kode === 'POTONG_LANGSUNG' || kode === 'TIT01' || kode === 'BON01') {
    return {
      group: 'NONKAS',
      priority: 50,
      labelShort: kode === 'SINKRON' ? 'Sinkron' : 'Non-Kas',
      triggerClass:
        'bg-stone-100 dark:bg-slate-800 border-stone-300 dark:border-slate-600 hover:border-stone-400 dark:hover:border-slate-500',
      rowClass:
        'bg-stone-50 dark:bg-slate-800/60 border-stone-200 dark:border-slate-700 hover:bg-stone-100 dark:hover:bg-slate-800',
      rowActiveClass:
        'bg-stone-200/80 dark:bg-slate-700 border-stone-500 dark:border-slate-400 ring-1 ring-stone-400/40',
      codeClass: 'bg-stone-200 dark:bg-slate-700 text-stone-800 dark:text-slate-100',
      nameClass: 'text-stone-800 dark:text-slate-100',
      balanceClass: 'text-stone-600 dark:text-slate-300',
      historyCodeClass:
        'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-200 border border-stone-300 dark:border-slate-700',
    };
  }

  // 1. BERANGKAS (Prioritas #1 — Emas / Amber)
  if (kode === 'BRK01' || nama.includes('BERANGKAS') || nama.includes('BRANKAS')) {
    return {
      group: 'UTAMA',
      priority: 1,
      labelShort: 'Berangkas',
      triggerClass:
        'bg-amber-50/90 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700/80 hover:border-amber-400 dark:hover:border-amber-500',
      rowClass:
        'bg-amber-50/75 dark:bg-amber-950/35 border-amber-200/90 dark:border-amber-800/60 hover:bg-amber-100/80 dark:hover:bg-amber-900/50',
      rowActiveClass:
        'bg-amber-100 dark:bg-amber-900/65 border-amber-500 dark:border-amber-400 ring-1 ring-amber-400/50',
      codeClass: 'bg-amber-200/80 dark:bg-amber-900/80 text-amber-950 dark:text-amber-100',
      nameClass: 'text-amber-950 dark:text-amber-100',
      balanceClass: 'text-amber-900 dark:text-amber-200',
      historyCodeClass:
        'bg-amber-100 dark:bg-amber-900/55 text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/70',
    };
  }

  // 2. KAS UTAMA KASIR (Prioritas #2 — Hijau / Emerald)
  if (kode === 'KAS01' || nama.includes('KAS UTAMA') || nama.includes('KASIR')) {
    return {
      group: 'UTAMA',
      priority: 2,
      labelShort: 'Kasir',
      triggerClass:
        'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700/80 hover:border-emerald-400 dark:hover:border-emerald-500',
      rowClass:
        'bg-emerald-50/75 dark:bg-emerald-950/35 border-emerald-200/90 dark:border-emerald-800/60 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50',
      rowActiveClass:
        'bg-emerald-100 dark:bg-emerald-900/65 border-emerald-500 dark:border-emerald-400 ring-1 ring-emerald-400/50',
      codeClass: 'bg-emerald-200/80 dark:bg-emerald-900/80 text-emerald-950 dark:text-emerald-100',
      nameClass: 'text-emerald-950 dark:text-emerald-100',
      balanceClass: 'text-emerald-900 dark:text-emerald-200',
      historyCodeClass:
        'bg-emerald-100 dark:bg-emerald-900/55 text-emerald-900 dark:text-emerald-200 border border-emerald-300/80 dark:border-emerald-700/70',
    };
  }

  // 3. Anak Perusahaan (DP Parabot — Ungu / Violet)
  if (isAnakPerusahaanAcc(r) || kode === 'REK-DPPARABO') {
    return {
      group: 'KHUSUS',
      priority: 20,
      labelShort: 'Anak PT',
      triggerClass:
        'bg-violet-50/90 dark:bg-violet-950/45 border-violet-300 dark:border-violet-700/80 hover:border-violet-400 dark:hover:border-violet-500',
      rowClass:
        'bg-violet-50/65 dark:bg-violet-950/30 border-violet-200/80 dark:border-violet-800/60 hover:bg-violet-100/75 dark:hover:bg-violet-900/45',
      rowActiveClass:
        'bg-violet-100 dark:bg-violet-900/65 border-violet-500 dark:border-violet-400 ring-1 ring-violet-400/50',
      codeClass: 'bg-violet-200/80 dark:bg-violet-900/80 text-violet-950 dark:text-violet-100',
      nameClass: 'text-violet-950 dark:text-violet-100',
      balanceClass: 'text-violet-900 dark:text-violet-200',
      historyCodeClass:
        'bg-violet-100 dark:bg-violet-900/50 text-violet-900 dark:text-violet-200 border border-violet-300/80 dark:border-violet-700/70',
    };
  }

  // 4. Rekening Titip Karyawan (Teal)
  if (isRekeningTitipAcc(r) || kode.startsWith('TITIP')) {
    return {
      group: 'KHUSUS',
      priority: 21,
      labelShort: 'Titip',
      triggerClass:
        'bg-teal-50/90 dark:bg-teal-950/45 border-teal-300 dark:border-teal-700/80 hover:border-teal-400 dark:hover:border-teal-500',
      rowClass:
        'bg-teal-50/65 dark:bg-teal-950/30 border-teal-200/80 dark:border-teal-800/60 hover:bg-teal-100/75 dark:hover:bg-teal-900/45',
      rowActiveClass:
        'bg-teal-100 dark:bg-teal-900/65 border-teal-500 dark:border-teal-400 ring-1 ring-teal-400/50',
      codeClass: 'bg-teal-200/80 dark:bg-teal-900/80 text-teal-950 dark:text-teal-100',
      nameClass: 'text-teal-950 dark:text-teal-100',
      balanceClass: 'text-teal-900 dark:text-teal-200',
      historyCodeClass:
        'bg-teal-100 dark:bg-teal-900/50 text-teal-900 dark:text-teal-200 border border-teal-300/80 dark:border-teal-700/70',
    };
  }

  // 5. Buku Operasional Divisi (Slate Netral — di kelompok bawah)
  if (kategori === 'OPERASIONAL_DIVISI' || kode.startsWith('REK-')) {
    return {
      group: 'DIVISI',
      priority: 40,
      labelShort: 'Divisi',
      triggerClass:
        'bg-slate-50 dark:bg-slate-800/70 border-slate-300 dark:border-slate-600 hover:border-slate-400 dark:hover:border-slate-500',
      rowClass:
        'bg-slate-50/80 dark:bg-slate-800/45 border-slate-200/90 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800',
      rowActiveClass:
        'bg-slate-200/80 dark:bg-slate-700/80 border-slate-500 dark:border-slate-400 ring-1 ring-slate-400/40',
      codeClass: 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100',
      nameClass: 'text-slate-800 dark:text-slate-100',
      balanceClass: 'text-slate-700 dark:text-slate-200',
      historyCodeClass:
        'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300/80 dark:border-slate-700',
    };
  }

  // 6. Bank Perusahaan — warna identitas per bank agar cepat dibedakan
  if (kode.startsWith('BRI') || nama.includes('BRI')) {
    return {
      group: 'BANK',
      priority: 10,
      labelShort: 'BRI',
      triggerClass:
        'bg-blue-50/90 dark:bg-blue-950/45 border-blue-300 dark:border-blue-700/80 hover:border-blue-400 dark:hover:border-blue-500',
      rowClass:
        'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200/80 dark:border-blue-800/60 hover:bg-blue-100/75 dark:hover:bg-blue-900/45',
      rowActiveClass:
        'bg-blue-100 dark:bg-blue-900/65 border-blue-500 dark:border-blue-400 ring-1 ring-blue-400/50',
      codeClass: 'bg-blue-200/80 dark:bg-blue-900/80 text-blue-950 dark:text-blue-100',
      nameClass: 'text-blue-950 dark:text-blue-100',
      balanceClass: 'text-blue-900 dark:text-blue-200',
      historyCodeClass:
        'bg-blue-100 dark:bg-blue-900/50 text-blue-900 dark:text-blue-200 border border-blue-300/80 dark:border-blue-700/70',
    };
  }

  if (kode.startsWith('BNI') || nama.includes('BNI')) {
    return {
      group: 'BANK',
      priority: 11,
      labelShort: 'BNI',
      triggerClass:
        'bg-orange-50/90 dark:bg-orange-950/45 border-orange-300 dark:border-orange-700/80 hover:border-orange-400 dark:hover:border-orange-500',
      rowClass:
        'bg-orange-50/70 dark:bg-orange-950/30 border-orange-200/80 dark:border-orange-800/60 hover:bg-orange-100/75 dark:hover:bg-orange-900/45',
      rowActiveClass:
        'bg-orange-100 dark:bg-orange-900/65 border-orange-500 dark:border-orange-400 ring-1 ring-orange-400/50',
      codeClass: 'bg-orange-200/80 dark:bg-orange-900/80 text-orange-950 dark:text-orange-100',
      nameClass: 'text-orange-950 dark:text-orange-100',
      balanceClass: 'text-orange-900 dark:text-orange-200',
      historyCodeClass:
        'bg-orange-100 dark:bg-orange-900/50 text-orange-900 dark:text-orange-200 border border-orange-300/80 dark:border-orange-700/70',
    };
  }

  if (kode.startsWith('BCA') || nama.includes('BCA')) {
    return {
      group: 'BANK',
      priority: 12,
      labelShort: 'BCA',
      triggerClass:
        'bg-indigo-50/90 dark:bg-indigo-950/45 border-indigo-300 dark:border-indigo-700/80 hover:border-indigo-400 dark:hover:border-indigo-500',
      rowClass:
        'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200/80 dark:border-indigo-800/60 hover:bg-indigo-100/75 dark:hover:bg-indigo-900/45',
      rowActiveClass:
        'bg-indigo-100 dark:bg-indigo-900/65 border-indigo-500 dark:border-indigo-400 ring-1 ring-indigo-400/50',
      codeClass: 'bg-indigo-200/80 dark:bg-indigo-900/80 text-indigo-950 dark:text-indigo-100',
      nameClass: 'text-indigo-950 dark:text-indigo-100',
      balanceClass: 'text-indigo-900 dark:text-indigo-200',
      historyCodeClass:
        'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-900 dark:text-indigo-200 border border-indigo-300/80 dark:border-indigo-700/70',
    };
  }

  if (kode.startsWith('MAN') || nama.includes('MANDIRI')) {
    return {
      group: 'BANK',
      priority: 13,
      labelShort: 'Mandiri',
      triggerClass:
        'bg-cyan-50/90 dark:bg-cyan-950/45 border-cyan-300 dark:border-cyan-700/80 hover:border-cyan-400 dark:hover:border-cyan-500',
      rowClass:
        'bg-cyan-50/70 dark:bg-cyan-950/30 border-cyan-200/80 dark:border-cyan-800/60 hover:bg-cyan-100/75 dark:hover:bg-cyan-900/45',
      rowActiveClass:
        'bg-cyan-100 dark:bg-cyan-900/65 border-cyan-500 dark:border-cyan-400 ring-1 ring-cyan-400/50',
      codeClass: 'bg-cyan-200/80 dark:bg-cyan-900/80 text-cyan-950 dark:text-cyan-100',
      nameClass: 'text-cyan-950 dark:text-cyan-100',
      balanceClass: 'text-cyan-900 dark:text-cyan-200',
      historyCodeClass:
        'bg-cyan-100 dark:bg-cyan-900/50 text-cyan-900 dark:text-cyan-200 border border-cyan-300/80 dark:border-cyan-700/70',
    };
  }

  if (kode.startsWith('BSS') || nama.includes('SUMSEL')) {
    return {
      group: 'BANK',
      priority: 14,
      labelShort: 'Sumsel',
      triggerClass:
        'bg-rose-50/90 dark:bg-rose-950/45 border-rose-300 dark:border-rose-700/80 hover:border-rose-400 dark:hover:border-rose-500',
      rowClass:
        'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60 hover:bg-rose-100/75 dark:hover:bg-rose-900/45',
      rowActiveClass:
        'bg-rose-100 dark:bg-rose-900/65 border-rose-500 dark:border-rose-400 ring-1 ring-rose-400/50',
      codeClass: 'bg-rose-200/80 dark:bg-rose-900/80 text-rose-950 dark:text-rose-100',
      nameClass: 'text-rose-950 dark:text-rose-100',
      balanceClass: 'text-rose-900 dark:text-rose-200',
      historyCodeClass:
        'bg-rose-100 dark:bg-rose-900/50 text-rose-900 dark:text-rose-200 border border-rose-300/80 dark:border-rose-700/70',
    };
  }

  return {
    group: 'BANK',
    priority: 15,
    labelShort: 'Bank',
    triggerClass:
      'bg-sky-50/90 dark:bg-sky-950/45 border-sky-300 dark:border-sky-700/80 hover:border-sky-400 dark:hover:border-sky-500',
    rowClass:
      'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/60 hover:bg-sky-100/75 dark:hover:bg-sky-900/45',
    rowActiveClass:
      'bg-sky-100 dark:bg-sky-900/65 border-sky-500 dark:border-sky-400 ring-1 ring-sky-400/50',
    codeClass: 'bg-sky-200/80 dark:bg-sky-900/80 text-sky-950 dark:text-sky-100',
    nameClass: 'text-sky-950 dark:text-sky-100',
    balanceClass: 'text-sky-900 dark:text-sky-200',
    historyCodeClass:
      'bg-sky-100 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200 border border-sky-300/80 dark:border-sky-700/70',
  };
}

const REKENING_GROUPS: Array<{ key: RekeningGroupKey; title: string }> = [
  { key: 'UTAMA', title: 'Sering Digunakan (Berangkas & Kasir)' },
  { key: 'BANK', title: 'Bank Perusahaan' },
  { key: 'KHUSUS', title: 'Anak Perusahaan & Rekening Titip' },
  { key: 'DIVISI', title: 'Buku Operasional Divisi' },
];

export interface RekeningColorPickerProps {
  label?: string;
  required?: boolean;
  value: string;
  onChange: (kode: string) => void;
  accounts: Rekening[];
  extraOptions?: RekeningExtraOption[];
  placeholder?: string;
  oppositeKode?: string;
  oppositeLabel?: string;
  isOpen?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  disabled?: boolean;
  compact?: boolean;
  showBalance?: boolean;
  showQuickUtama?: boolean;
  /** 'PAYMENT' (default): tampilkan pintasan TRANSFER (popup pilih bank) & KASIR. 'INTERNAL': tampilkan pintasan BERANGKAS & KASIR. */
  quickPresetMode?: 'PAYMENT' | 'INTERNAL';
  className?: string;
}

export const RekeningColorPicker: React.FC<RekeningColorPickerProps> = ({
  label,
  required = false,
  value,
  onChange,
  accounts,
  extraOptions = [],
  placeholder = 'Pilih rekening...',
  oppositeKode,
  oppositeLabel,
  isOpen: controlledOpen,
  onToggle,
  onClose,
  disabled = false,
  compact = false,
  showBalance = true,
  showQuickUtama = true,
  quickPresetMode = 'PAYMENT',
  className = '',
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [dropdownFilterMode, setDropdownFilterMode] = useState<'ALL' | 'BANK_ONLY'>('ALL');
  const containerRef = useRef<HTMLDivElement>(null);

  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const handleClose = () => {
    setDropdownFilterMode('ALL');
    if (onClose) onClose();
    else setInternalOpen(false);
  };

  const handleOpen = () => {
    if (disabled) return;
    if (controlledOpen !== undefined) {
      if (!controlledOpen && onToggle) onToggle();
    } else {
      setInternalOpen(true);
    }
  };

  const handleToggle = () => {
    if (disabled) return;
    setDropdownFilterMode('ALL');
    if (onToggle) onToggle();
    else setInternalOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        handleClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const groupedAccounts = useMemo(() => {
    const map: Record<RekeningGroupKey, Array<{ acc: Rekening; theme: RekeningVisualTheme }>> = {
      UTAMA: [],
      BANK: [],
      KHUSUS: [],
      DIVISI: [],
      NONKAS: [],
    };
    const seen = new Set<string>();
    for (const acc of accounts) {
      if (!acc || !acc.kode || seen.has(acc.kode)) continue;
      seen.add(acc.kode);
      const theme = getRekeningTheme(acc);
      map[theme.group].push({ acc, theme });
    }
    for (const key of Object.keys(map) as RekeningGroupKey[]) {
      map[key].sort((a, b) => a.theme.priority - b.theme.priority || a.acc.nama.localeCompare(b.acc.nama));
    }
    return map;
  }, [accounts]);

  const selectedAcc = accounts.find((r) => r.kode === value);
  const selectedExtra = !selectedAcc ? extraOptions.find((e) => e.value === value) : undefined;
  const selectedTheme = getRekeningTheme(selectedAcc, selectedExtra?.value || value);
  const quickUtama = showQuickUtama ? groupedAccounts.UTAMA : [];
  const kasirQuickItem = useMemo(
    () => groupedAccounts.UTAMA.find(({ acc }) => acc.kode === 'KAS01'),
    [groupedAccounts]
  );
  const bankItems = groupedAccounts.BANK;
  const quickExtraOptions = useMemo(
    () => extraOptions.filter((opt) => Boolean(opt.quickLabel)),
    [extraOptions]
  );
  const showPaymentShortcuts =
    showQuickUtama &&
    quickPresetMode === 'PAYMENT' &&
    (bankItems.length > 0 || Boolean(kasirQuickItem) || quickExtraOptions.length > 0);
  const showInternalShortcuts =
    showQuickUtama && quickPresetMode === 'INTERNAL' && quickUtama.length > 0;
  const isSelectedBank = Boolean(selectedAcc && selectedTheme.group === 'BANK');

  const formatAccountDisplayName = (r: Rekening) => {
    if (isAnakPerusahaanAcc(r)) return `${r.nama} · Anak PT`;
    if (isRekeningTitipAcc(r)) return `${r.nama} · ${r.namaKaryawanTerkait || r.atasNama || 'Titip'}`;
    return r.nama;
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {(label || showPaymentShortcuts || showInternalShortcuts) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
          {label ? (
            <label className="text-[11px] font-semibold text-zinc-700 dark:text-slate-200">
              {label} {required && <span className="text-rose-500">*</span>}
            </label>
          ) : (
            <span />
          )}

          {showInternalShortcuts && (
            <div className="flex items-center gap-1">
              {quickUtama.map(({ acc, theme }) => {
                const active = acc.kode === value;
                return (
                  <button
                    key={acc.kode}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChange(acc.kode);
                      handleClose();
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      active
                        ? `${theme.rowActiveClass} ${theme.nameClass}`
                        : `${theme.rowClass} ${theme.nameClass} opacity-85 hover:opacity-100`
                    }`}
                  >
                    {acc.kode === 'BRK01' ? 'BERANGKAS' : acc.kode === 'KAS01' ? 'KASIR' : acc.nama}
                  </button>
                );
              })}
            </div>
          )}

          {showPaymentShortcuts && (
            <div className="flex flex-wrap items-center gap-1">
              {bankItems.length > 0 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    if (isOpen && dropdownFilterMode === 'BANK_ONLY') {
                      handleClose();
                    } else {
                      setDropdownFilterMode('BANK_ONLY');
                      handleOpen();
                    }
                  }}
                  aria-expanded={isOpen && dropdownFilterMode === 'BANK_ONLY'}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    (isOpen && dropdownFilterMode === 'BANK_ONLY') || isSelectedBank
                      ? 'bg-sky-100 dark:bg-sky-900/65 border-sky-500 dark:border-sky-400 text-sky-950 dark:text-sky-100 ring-1 ring-sky-400/50'
                      : 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-300/90 dark:border-sky-700/80 text-sky-900 dark:text-sky-200 hover:bg-sky-100/90 dark:hover:bg-sky-900/55'
                  }`}
                >
                  <span>TRANSFER</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${
                      isOpen && dropdownFilterMode === 'BANK_ONLY' ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}

              {kasirQuickItem && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(kasirQuickItem.acc.kode);
                    handleClose();
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    kasirQuickItem.acc.kode === value
                      ? `${kasirQuickItem.theme.rowActiveClass} ${kasirQuickItem.theme.nameClass}`
                      : `${kasirQuickItem.theme.rowClass} ${kasirQuickItem.theme.nameClass} opacity-85 hover:opacity-100`
                  }`}
                >
                  KASIR
                </button>
              )}

              {quickExtraOptions.map((opt) => {
                const theme = getRekeningTheme(undefined, opt.value);
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChange(opt.value);
                      handleClose();
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      active
                        ? `${theme.rowActiveClass} ${theme.nameClass}`
                        : `${theme.rowClass} ${theme.nameClass} opacity-90 hover:opacity-100`
                    }`}
                    title={opt.label}
                  >
                    {opt.quickLabel}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Trigger button berwarna */}
      <button
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        aria-expanded={isOpen}
        className={`w-full rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 disabled:opacity-60 disabled:cursor-not-allowed ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        } ${
          selectedAcc || selectedExtra
            ? selectedTheme.triggerClass
            : 'bg-white dark:bg-slate-900 border-zinc-300 dark:border-slate-700 hover:border-zinc-400'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selectedAcc ? (
            <>
              <span
                className={`px-1.5 py-0.5 rounded font-mono font-bold shrink-0 ${
                  compact ? 'text-[10px]' : 'text-[11px]'
                } ${selectedTheme.codeClass}`}
              >
                {selectedAcc.kode}
              </span>
              <span className={`font-bold truncate ${compact ? 'text-[11px]' : 'text-xs'} ${selectedTheme.nameClass}`}>
                {formatAccountDisplayName(selectedAcc)}
              </span>
            </>
          ) : selectedExtra ? (
            <>
              {selectedExtra.code && (
                <span
                  className={`px-1.5 py-0.5 rounded font-mono font-bold shrink-0 ${
                    compact ? 'text-[10px]' : 'text-[11px]'
                  } ${selectedTheme.codeClass}`}
                >
                  {selectedExtra.code}
                </span>
              )}
              <span className={`font-bold truncate ${compact ? 'text-[11px]' : 'text-xs'} ${selectedTheme.nameClass}`}>
                {selectedExtra.label}
              </span>
            </>
          ) : (
            <span className={`text-zinc-400 dark:text-slate-400 truncate ${compact ? 'text-[11px]' : 'text-xs'}`}>
              {placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showBalance && selectedAcc && (
            <span
              className={`font-mono tabular-nums font-bold ${compact ? 'text-[10px]' : 'text-[11px]'} ${
                selectedTheme.balanceClass
              }`}
            >
              {formatRupiah(selectedAcc.saldoSaatIni)}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              selectedAcc || selectedExtra ? selectedTheme.nameClass : 'text-zinc-400'
            } ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {/* Dropdown panel berwarna & terkelompok (tanpa filter search) */}
      {isOpen && (
        <div className="absolute left-0 mt-1 z-50 w-full min-w-[260px] rounded-xl border border-zinc-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl max-h-72 overflow-y-auto p-2 space-y-2 text-left">
          {dropdownFilterMode === 'BANK_ONLY' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 px-1.5 pt-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                  Pilih Bank Transfer
                </span>
                <button
                  type="button"
                  onClick={() => setDropdownFilterMode('ALL')}
                  className="text-[10px] font-semibold text-zinc-500 dark:text-slate-400 hover:text-zinc-800 dark:hover:text-slate-200 underline cursor-pointer whitespace-nowrap"
                >
                  Lihat Semua
                </button>
              </div>
              <div className="space-y-1">
                {bankItems.map(({ acc, theme }) => {
                  const isSelected = acc.kode === value;
                  const isOpposite = Boolean(oppositeKode && acc.kode === oppositeKode);
                  return (
                    <button
                      key={acc.kode}
                      type="button"
                      onClick={() => {
                        onChange(acc.kode);
                        handleClose();
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected ? theme.rowActiveClass : theme.rowClass
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${theme.codeClass}`}
                        >
                          {acc.kode}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className={`text-xs font-bold truncate ${theme.nameClass}`}>
                            {formatAccountDisplayName(acc)}
                          </div>
                          {isOpposite && oppositeLabel && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                              Sedang dipilih sebagai {oppositeLabel}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {showBalance && (
                          <span className={`font-mono tabular-nums text-[11px] font-bold ${theme.balanceClass}`}>
                            {formatRupiah(acc.saldoSaatIni)}
                          </span>
                        )}
                        {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${theme.nameClass}`} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {quickExtraOptions.length > 0 && (
                <div className="space-y-1 pb-1.5 border-b border-zinc-100 dark:border-slate-800">
                  <div className="px-1.5 pt-0.5 text-[10px] font-semibold tracking-wide text-indigo-700 dark:text-indigo-300">
                    Bon / Hutang Mitra (Belum Dibayar)
                  </div>
                  <div className="space-y-1">
                    {quickExtraOptions.map((opt) => {
                      const theme = getRekeningTheme(undefined, opt.value);
                      const isSelected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            onChange(opt.value);
                            handleClose();
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected ? theme.rowActiveClass : theme.rowClass
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {opt.code && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${theme.codeClass}`}
                              >
                                {opt.code}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className={`text-xs font-bold truncate ${theme.nameClass}`}>{opt.label}</div>
                              {opt.subtitle && (
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                                  {opt.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${theme.nameClass}`} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {REKENING_GROUPS.map(({ key, title }) => {
                const list = groupedAccounts[key];
                if (list.length === 0) return null;
                return (
                  <div key={key} className="space-y-1">
                    <div className="px-1.5 pt-0.5 text-[10px] font-semibold tracking-wide text-zinc-500 dark:text-slate-400">
                      {title}
                    </div>
                    <div className="space-y-1">
                      {list.map(({ acc, theme }) => {
                        const isSelected = acc.kode === value;
                        const isOpposite = Boolean(oppositeKode && acc.kode === oppositeKode);
                        return (
                          <button
                            key={acc.kode}
                            type="button"
                            onClick={() => {
                              onChange(acc.kode);
                              handleClose();
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              isSelected ? theme.rowActiveClass : theme.rowClass
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${theme.codeClass}`}
                              >
                                {acc.kode}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className={`text-xs font-bold truncate ${theme.nameClass}`}>
                                  {formatAccountDisplayName(acc)}
                                </div>
                                {isOpposite && oppositeLabel && (
                                  <div className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                                    Sedang dipilih sebagai {oppositeLabel}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {showBalance && (
                                <span className={`font-mono tabular-nums text-[11px] font-bold ${theme.balanceClass}`}>
                                  {formatRupiah(acc.saldoSaatIni)}
                                </span>
                              )}
                              {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${theme.nameClass}`} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {extraOptions.filter((opt) => !opt.quickLabel).length > 0 && (
                <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-slate-800">
                  <div className="px-1.5 pt-0.5 text-[10px] font-semibold tracking-wide text-zinc-500 dark:text-slate-400">
                    Opsi Khusus / Non-Kas
                  </div>
                  <div className="space-y-1">
                    {extraOptions.filter((opt) => !opt.quickLabel).map((opt) => {
                      const theme = getRekeningTheme(undefined, opt.value);
                      const isSelected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            onChange(opt.value);
                            handleClose();
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected ? theme.rowActiveClass : theme.rowClass
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {opt.code && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${theme.codeClass}`}
                              >
                                {opt.code}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className={`text-xs font-bold truncate ${theme.nameClass}`}>{opt.label}</div>
                              {opt.subtitle && (
                                <div className="text-[10px] text-zinc-500 dark:text-slate-400 truncate">
                                  {opt.subtitle}
                                </div>
                              )}
                            </div>
                          </div>
                          {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${theme.nameClass}`} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
