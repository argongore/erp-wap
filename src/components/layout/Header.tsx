import React, { useState, useEffect } from 'react';
import {
  Sprout,
  Clock,
  Wallet,
  Landmark,
  Tv,
  ExternalLink,
  Building2,
  Cloud,
  Menu,
  Link2,
  Check,
  RefreshCw,
  KeyRound,
  LogOut,
  FileSpreadsheet,
  Sun,
  Moon,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { formatRupiah, formatRupiahSingkat } from '../../utils/format.ts';
import { DEFAULT_PT_LOGO_URL, ProfilPerusahaan, Rekening } from '../../server/types.ts';
import { CashFlowDirection } from './Sidebar.tsx';
import { PWAInstallButton } from '../common/PWAInstallButton.tsx';
import { useAppTheme } from '../../utils/theme.ts';
import { api } from '../../api/client.ts';
import {
  clearWriteAuthSession,
  getWriteAuthSnapshot,
  openWriteAuthModal,
  subscribeWriteAuthState,
  type WriteAuthSnapshot,
} from '../../api/writeAuthSession.ts';

const isAiStudioOrLocal =
  typeof window === 'undefined' ||
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1' ||
  window.location.hostname.startsWith('ais-');

export const ERP_FULL_VIEW_SHARED_URL = isAiStudioOrLocal
  ? 'https://ais-pre-ynez6daz23cz4wbfcoqdvf-293331351835.asia-southeast1.run.app'
  : window.location.origin;
export const ERP_FULL_VIEW_DEV_URL = isAiStudioOrLocal
  ? 'https://ais-dev-ynez6daz23cz4wbfcoqdvf-293331351835.asia-southeast1.run.app/app'
  : window.location.origin;

interface HeaderProps {
  rekeningList: Rekening[];
  profilPerusahaan?: ProfilPerusahaan | null;
  onRefresh: () => void;
  onOpenSupabaseSync?: () => void;
  supabaseConfigured?: boolean;
  onOpenBillboard?: () => void;
  onOpenProfilPerusahaan?: () => void;
  activePageLabel?: string;
  activeCashFlow?: CashFlowDirection;
  onToggleMobileSidebar?: () => void;
  onOpenFullLinkModal?: () => void;
  onOpenBosAccessModal?: () => void;
  onOpenBackupSpreadsheet?: () => void;
  onLockScreen?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  rekeningList,
  profilPerusahaan,
  onRefresh,
  onOpenSupabaseSync,
  supabaseConfigured,
  onOpenBillboard,
  onOpenProfilPerusahaan,
  activePageLabel,
  activeCashFlow,
  onToggleMobileSidebar,
  onOpenFullLinkModal,
  onOpenBosAccessModal,
  onOpenBackupSpreadsheet,
  onLockScreen,
}) => {
  const [timeStr, setTimeStr] = useState<string>('');
  const [copiedQuick, setCopiedQuick] = useState(false);
  const [writeAuth, setWriteAuth] = useState<WriteAuthSnapshot>(() => getWriteAuthSnapshot());
  const [lockingWrite, setLockingWrite] = useState(false);
  const { isDark, toggleTheme } = useAppTheme();

  useEffect(() => {
    return subscribeWriteAuthState(() => {
      setWriteAuth(getWriteAuthSnapshot());
    });
  }, []);

  const handleQuickLockWrite = async () => {
    if (lockingWrite) return;
    setLockingWrite(true);
    try {
      await api.lockWriteAuth();
    } catch {
      // Clear local token regardless
    } finally {
      clearWriteAuthSession();
      setLockingWrite(false);
    }
  };

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const date = now.toLocaleDateString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const time = now
        .toLocaleTimeString('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
        .replace(/\./g, ':');
      setTimeStr(`${date} · ${time} WIB`);
    };

    updateTime();
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  const safeRekeningList = Array.isArray(rekeningList) ? rekeningList : [];
  const kas01 = safeRekeningList.find((r) => r && r.kode === 'KAS01');
  const bon01 = safeRekeningList.find((r) => r && r.kode === 'BON01');
  const banksTotal = safeRekeningList
    .filter(
      (r) =>
        r &&
        (r.kategori === 'PERUSAHAAN' || (!r.kategori && !r.isVirtual && !r.kode?.startsWith('REK-'))) &&
        !r.isRekeningTitip &&
        !r.isAnakPerusahaan &&
        r.kode !== 'KAS01' &&
        r.status === 'AKTIF'
    )
    .reduce((sum, r) => sum + (Number(r?.saldoSaatIni) || 0), 0);

  // Pick current host if already on run.app (use /app on ais-dev to bypass any stale dev-sw cache on /), otherwise default to shared preview URL
  const directFullScreenHref =
    typeof window !== 'undefined' && window.location.origin.includes('.run.app')
      ? window.location.hostname.startsWith('ais-dev-')
        ? `${window.location.origin}/app`
        : window.location.origin
      : ERP_FULL_VIEW_SHARED_URL;

  const handleQuickCopyLink = () => {
    navigator.clipboard.writeText(ERP_FULL_VIEW_SHARED_URL).then(() => {
      setCopiedQuick(true);
      setTimeout(() => setCopiedQuick(false), 2500);
    });
  };

  return (
    <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs text-slate-900 dark:text-slate-100 border-b border-slate-200/90 dark:border-slate-700/80 sticky top-0 z-30">
      <div className="flex items-center justify-between gap-3 px-4 sm:px-6 h-16">
        {/* Left: Mobile Menu Button + Brand Identity + Active Breadcrumb */}
        <div className="flex items-center space-x-3 min-w-0">
          {onToggleMobileSidebar && (
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              className="lg:hidden p-2 -ml-1 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div
            onClick={onOpenProfilPerusahaan}
            className="flex items-center space-x-2.5 cursor-pointer group min-w-0"
            title={`Klik untuk membuka atau mengedit Profil Perusahaan (${profilPerusahaan?.namaPerusahaan || 'PT. Wijaya Agro Perkasa'})`}
          >
            <img
              src={profilPerusahaan?.logoUrl || DEFAULT_PT_LOGO_URL}
              alt={profilPerusahaan?.namaPerusahaan || 'PT. Wijaya Agro Perkasa'}
              className="w-9 h-9 rounded-xl bg-black object-contain border border-slate-200 dark:border-slate-700/80 shadow-2xs shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center space-x-2 min-w-0">
                <span className="font-bold text-sm sm:text-base tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors truncate">
                  {profilPerusahaan?.namaPerusahaan || 'PT. Wijaya Agro Perkasa'}
                </span>
                {activePageLabel && (
                  <>
                    <span className="hidden md:inline text-slate-300 dark:text-slate-600">/</span>
                    <span className="hidden md:inline text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                      {activePageLabel}
                    </span>
                  </>
                )}
                {activeCashFlow === 'MASUK' && (
                  <>
                    <span className="hidden lg:inline text-slate-300 dark:text-slate-600">·</span>
                    <span className="hidden lg:inline font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      + Jalan Uang Masuk
                    </span>
                  </>
                )}
                {activeCashFlow === 'KELUAR' && (
                  <>
                    <span className="hidden lg:inline text-slate-300 dark:text-slate-600">·</span>
                    <span className="hidden lg:inline font-mono text-xs font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                      − Jalan Uang Keluar
                    </span>
                  </>
                )}
                {activeCashFlow === 'MUTASI' && (
                  <>
                    <span className="hidden lg:inline text-slate-300 dark:text-slate-600">·</span>
                    <span className="hidden lg:inline font-mono text-xs font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap">
                      ⇄ Mutasi Kas Internal
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                Sistem Operasional Kasir, Stok &amp; Keuangan Terpadu
              </p>
            </div>
          </div>
        </div>

        {/* Center: Calm Financial Quick Strip */}
        <div className="hidden xl:flex items-center divide-x divide-slate-200/90 dark:divide-slate-700/80 bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-1.5 rounded-xl text-xs">
          <div
            className="flex items-center space-x-1.5 pr-3.5 whitespace-nowrap"
            title={`Kas Kasir (KAS01): ${formatRupiah(kas01?.saldoSaatIni || 0)}`}
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400">KAS01:</span>
            <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatRupiahSingkat(kas01?.saldoSaatIni || 0)}
            </span>
          </div>
          <div
            className="flex items-center space-x-1.5 px-3.5 whitespace-nowrap"
            title={`Bank Perusahaan: ${formatRupiah(banksTotal)}`}
          >
            <Landmark className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400">Bank:</span>
            <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatRupiahSingkat(banksTotal)}
            </span>
          </div>
          <div
            className="flex items-center space-x-1.5 pl-3.5 whitespace-nowrap"
            title={`Piutang BON01: ${formatRupiah(bon01?.saldoSaatIni || 0)}`}
          >
            <span className="text-slate-500 dark:text-slate-400">Piutang BON01:</span>
            <span className="font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
              {formatRupiahSingkat(bon01?.saldoSaatIni || 0)}
            </span>
          </div>
        </div>

        {/* Right: Clean Utility & Full-View Actions */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title={isDark ? 'Ganti ke Tema Terang (Light)' : 'Ganti ke Tema Gelap (Dark)'}
            aria-label={isDark ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
          >
            {isDark ? (
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
            )}
            <span className="hidden lg:inline">{isDark ? 'Terang' : 'Gelap'}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700/80 transition-all cursor-pointer"
            title="Segarkan seluruh data ERP"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {onOpenProfilPerusahaan && (
            <button
              type="button"
              onClick={onOpenProfilPerusahaan}
              className="hidden md:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
              title="Edit Profil Perusahaan & Kop Struk"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Profil PT</span>
            </button>
          )}

          {onOpenBillboard && (
            <button
              type="button"
              onClick={onOpenBillboard}
              className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
              title="Buka Layar Monitor TV / Billboard"
            >
              <Tv className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden lg:inline">Layar TV</span>
            </button>
          )}

          {onOpenBosAccessModal && (
            <button
              type="button"
              onClick={onOpenBosAccessModal}
              className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 border border-transparent dark:border-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Atur Sandi Bos & Sandi Admin atau Pratinjau Tampilan Bos"
            >
              <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Sandi &amp; Bos</span>
            </button>
          )}

          <PWAInstallButton
            variant="header"
            companyName={profilPerusahaan?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA'}
            logoUrl={profilPerusahaan?.logoUrl || DEFAULT_PT_LOGO_URL}
            fullViewUrl={directFullScreenHref}
          />

          {/* Write-Auth Control: Mode Lihat (Locked) vs Input Aktif + Quick Lock */}
          {writeAuth.unlocked ? (
            <div className="flex items-center rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => openWriteAuthModal('manage')}
                className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-l-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-r-0 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Akses Input Aktif untuk sesi ini — klik untuk kelola atau ganti Password Input"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="hidden sm:inline">Input Aktif</span>
              </button>
              <button
                type="button"
                onClick={handleQuickLockWrite}
                disabled={lockingWrite}
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-r-xl bg-emerald-600 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Kunci kembali ke Mode Lihat sekarang"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Kunci</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openWriteAuthModal(writeAuth.needsSetup ? 'setup' : 'unlock')}
              className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={
                writeAuth.needsSetup
                  ? 'Buat Password Input Bersama untuk mengamankan transaksi'
                  : 'Mode Lihat saja — klik untuk memasukkan Password Input agar bisa input/edit transaksi'
              }
            >
              <Lock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              <span className="hidden sm:inline">
                {writeAuth.needsSetup ? 'Atur Sandi Input' : 'Mode Lihat'}
              </span>
            </button>
          )}

          {onLockScreen && (
            <button
              type="button"
              onClick={onLockScreen}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 border border-rose-200 dark:border-rose-800/70 hover:border-rose-600 text-rose-700 dark:text-rose-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Keluar dari aplikasi & kembali ke gerbang sandi"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar</span>
            </button>
          )}

          {onOpenBackupSpreadsheet && (
            <button
              type="button"
              onClick={onOpenBackupSpreadsheet}
              className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              title="Backup Full Keseluruhan Data & Larikan ke Google Spreadsheet / Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span className="hidden md:inline">Backup Spreadsheet</span>
            </button>
          )}

          {onOpenSupabaseSync && (
            <button
              type="button"
              onClick={onOpenSupabaseSync}
              className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                supabaseConfigured
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100/70 dark:hover:bg-amber-900/60 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
              }`}
              title={
                supabaseConfigured
                  ? 'Cloud Supabase Terhubung'
                  : 'Hubungkan Database ke Cloud Supabase'
              }
            >
              <Cloud
                className={`w-3.5 h-3.5 ${
                  supabaseConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              <span className="hidden md:inline">
                {supabaseConfigured ? 'Cloud Aktif' : 'Cloud Sync'}
              </span>
            </button>
          )}

          {/* Split Full-Screen Link Action: Copy Link / Modal + Direct Open New Tab */}
          <div className="flex items-center rounded-xl shadow-2xs">
            <button
              type="button"
              onClick={onOpenFullLinkModal || handleQuickCopyLink}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-l-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-r-0 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
              title="Lihat & salin link akses Full Tampilan"
            >
              {copiedQuick ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
              )}
              <span className="hidden sm:inline">{copiedQuick ? 'Tersalin' : 'Salin Link'}</span>
            </button>
            <a
              href={directFullScreenHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-r-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Buka Full Tampilan langsung di Tab Baru Browser"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Full Tampilan</span>
            </a>
          </div>

          <div className="hidden 2xl:flex items-center space-x-1.5 pl-2 border-l border-slate-200 dark:border-slate-700/80 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-mono tabular-nums">{timeStr}</span>
          </div>
        </div>
      </div>
    </header>
  );
};
