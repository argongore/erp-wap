import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  LockOpen,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../../api/client.ts';
import {
  closeWriteAuthModal,
  getWriteAuthSnapshot,
  setWriteAuthSession,
  clearWriteAuthSession,
  subscribeWriteAuthModal,
  subscribeWriteAuthState,
  type WriteAuthModalMode,
  type WriteAuthModalRequest,
  type WriteAuthSnapshot,
} from '../../api/writeAuthSession.ts';

export const WriteAuthModal: React.FC = () => {
  const [modalReq, setModalReq] = useState<WriteAuthModalRequest>({
    open: false,
    mode: 'unlock',
  });
  const [authState, setAuthState] = useState<WriteAuthSnapshot>(() => getWriteAuthSnapshot());
  const [activeMode, setActiveMode] = useState<WriteAuthModalMode>('unlock');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const firstInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubModal = subscribeWriteAuthModal((req) => {
      setModalReq(req);
      if (req.open) {
        setActiveMode(req.mode);
        setPassword('');
        setConfirmPassword('');
        setCurrentPassword('');
        setShowPw(false);
        setErrorMsg(null);
        setSuccessMsg(null);
      }
    });
    const unsubState = subscribeWriteAuthState(() => {
      setAuthState(getWriteAuthSnapshot());
    });
    return () => {
      unsubModal();
      unsubState();
    };
  }, []);

  useEffect(() => {
    if (!modalReq.open) return;
    const timer = window.setTimeout(() => {
      firstInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [modalReq.open, activeMode]);

  useEffect(() => {
    if (!modalReq.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        closeWriteAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalReq.open, submitting]);

  if (!modalReq.open) return null;

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMsg('Masukkan Password Input terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.unlockWriteAuth(password.trim());
      setWriteAuthSession({
        token: res.token,
        unlockedAt: res.unlockedAt,
        expiresAt: res.expiresAt,
        configured: res.configured,
        envManaged: res.envManaged,
      });
      closeWriteAuthModal();
    } catch (err: any) {
      if (err?.needsSetup) {
        setActiveMode('setup');
        setErrorMsg('Password Input belum dibuat. Silakan buat Password Input pertama kali di bawah ini.');
      } else {
        setErrorMsg(err?.message || 'Password Input tidak sesuai.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pw = password.trim();
    const cf = confirmPassword.trim();
    if (pw.length < 4) {
      setErrorMsg('Password Input minimal 4 karakter.');
      return;
    }
    if (pw !== cf) {
      setErrorMsg('Konfirmasi Password Input tidak cocok.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.setupWriteAuthPassword(pw, cf);
      setWriteAuthSession({
        token: res.token,
        unlockedAt: res.unlockedAt,
        expiresAt: res.expiresAt,
        configured: res.configured,
        envManaged: res.envManaged,
      });
      closeWriteAuthModal();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal menyimpan Password Input.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cur = currentPassword.trim();
    const nw = password.trim();
    const cf = confirmPassword.trim();
    if (!cur) {
      setErrorMsg('Masukkan Password Input saat ini.');
      return;
    }
    if (nw.length < 4) {
      setErrorMsg('Password Input baru minimal 4 karakter.');
      return;
    }
    if (nw !== cf) {
      setErrorMsg('Konfirmasi Password Input baru tidak cocok.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.changeWriteAuthPassword(cur, nw, cf);
      setWriteAuthSession({
        token: res.token,
        unlockedAt: res.unlockedAt,
        expiresAt: res.expiresAt,
        configured: res.configured,
        envManaged: res.envManaged,
      });
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg('Password Input Bersama berhasil diperbarui. Perangkat lain wajib login ulang dengan password baru.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mengganti Password Input.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLockNow = async () => {
    setSubmitting(true);
    try {
      await api.lockWriteAuth();
    } catch {
      // Clear local memory token regardless of network outcome
    } finally {
      clearWriteAuthSession();
      setSubmitting(false);
      closeWriteAuthModal();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start space-x-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                activeMode === 'manage'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
              }`}
            >
              {activeMode === 'manage' ? (
                <ShieldCheck className="w-5 h-5" />
              ) : activeMode === 'change' ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="write-auth-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug"
              >
                {activeMode === 'setup'
                  ? 'Buat Password Input Bersama'
                  : activeMode === 'change'
                    ? 'Ganti Password Input Bersama'
                    : activeMode === 'manage'
                      ? 'Akses Input Transaksi Aktif'
                      : 'Buka Kunci Input Transaksi'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeMode === 'setup'
                  ? 'Atur sekali saja untuk mengunci aksi tambah, edit, dan hapus data.'
                  : activeMode === 'change'
                    ? 'Setelah diubah, perangkat lain otomatis diminta memasukkan password baru.'
                    : activeMode === 'manage'
                      ? 'Semua transaksi dapat langsung disimpan tanpa diminta password ulang sampai logout.'
                      : modalReq.triggeredByWrite
                        ? 'Cukup masukkan sekali — setelah terbuka, transaksi Anda langsung tersimpan otomatis.'
                        : 'Masukkan Password Input sekali untuk mengaktifkan simpan, edit, dan hapus pada sesi ini.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeWriteAuthModal}
            disabled={submitting}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {errorMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-300 text-xs flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 text-xs flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* MODE: UNLOCK */}
          {activeMode === 'unlock' && (
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Password Input Bersama
                </label>
                <div className="relative">
                  <input
                    ref={firstInputRef}
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Masukkan password input..."
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    tabIndex={-1}
                    aria-label={showPw ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Berlaku selama sesi login aktif. Anda <strong>tidak</strong> akan diminta password ulang pada transaksi berikutnya sampai <strong>Logout</strong> atau menekan tombol <strong>Kunci</strong>.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeWriteAuthModal}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Tetap Mode Lihat
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <LockOpen className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Memeriksa...' : 'Buka Kunci Input'}</span>
                </button>
              </div>
            </form>
          )}

          {/* MODE: FIRST-RUN SETUP */}
          {activeMode === 'setup' && (
            <form onSubmit={handleSetupSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Password Input Baru (Minimal 4 Karakter)
                </label>
                <div className="relative">
                  <input
                    ref={firstInputRef}
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Contoh: kode rahasia admin..."
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Ulangi Password Input
                </label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Ketik ulang password input..."
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  disabled={submitting}
                />
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                Password ini disimpan aman secara terenkripsi di server dan dibagikan hanya kepada admin yang berwenang menginput transaksi.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeWriteAuthModal}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan & Buka Kunci'}</span>
                </button>
              </div>
            </form>
          )}

          {/* MODE: MANAGE ACTIVE UNLOCKED SESSION */}
          {activeMode === 'manage' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-200">Status Sesi Saat Ini</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">Terbuka (Bisa Input)</span>
                </div>
                <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                  Kunci otomatis aktif kembali saat Anda keluar (Logout), memuat ulang tab browser, atau menekan tombol Kunci di bawah ini.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                {!authState.envManaged ? (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setSuccessMsg(null);
                      setActiveMode('change');
                    }}
                    disabled={submitting}
                    className="flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Ganti Password Input</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dikelola via Environment Secret
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleLockNow}
                  disabled={submitting}
                  className="flex items-center justify-center space-x-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Mengunci...' : 'Kunci Kembali (Mode Lihat)'}</span>
                </button>
              </div>
            </div>
          )}

          {/* MODE: CHANGE PASSWORD */}
          {activeMode === 'change' && (
            <form onSubmit={handleChangePasswordSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Password Input Saat Ini
                </label>
                <input
                  ref={firstInputRef}
                  type={showPw ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Masukkan password saat ini..."
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Password Input Baru (Minimal 4 Karakter)
                </label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Masukkan password baru..."
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Konfirmasi Password Baru
                </label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Ketik ulang password baru..."
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  disabled={submitting}
                />
              </div>

              <label className="flex items-center space-x-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showPw}
                  onChange={(e) => setShowPw(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Tampilkan karakter password</span>
              </label>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setActiveMode('manage');
                  }}
                  disabled={submitting}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Memperbarui...' : 'Simpan Password Baru'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
