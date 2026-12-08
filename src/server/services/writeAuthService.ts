import crypto from 'crypto';
import type { Request } from 'express';
import { dbManager, getWIBDateTime } from '../db.ts';

export interface WriteAuthConfigRecord {
  passwordHash: string;
  updatedAt: string;
}

interface WriteAuthSession {
  token: string;
  createdAt: number;
  expiresAt: number;
  lastUsedAt: number;
  ip: string;
}

interface AttemptRecord {
  count: number;
  firstAttemptAt: number;
  blockedUntil: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours max active write session
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LOCKOUT_MS = 60 * 1000; // 60 seconds cooldown after 5 consecutive failures
const MIN_PASSWORD_LENGTH = 4;
const MAX_PASSWORD_LENGTH = 128;

const activeSessions = new Map<string, WriteAuthSession>();
const failedAttempts = new Map<string, AttemptRecord>();

function getEnvPassword(): string {
  return String(process.env.WRITE_AUTH_PASSWORD || '').trim();
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, storedHex] = parts;
  if (!salt || !storedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(storedHex, 'hex');
    if (derived.length !== storedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : '';
  return String(firstForwarded || req.ip || req.socket?.remoteAddress || 'local').trim();
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [token, session] of activeSessions.entries()) {
    if (now >= session.expiresAt) {
      activeSessions.delete(token);
    }
  }
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const record = failedAttempts.get(clientKey);
  if (!record) return { allowed: true };

  if (record.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((record.blockedUntil - now) / 1000)),
    };
  }

  if (now - record.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    failedAttempts.delete(clientKey);
    return { allowed: true };
  }

  return { allowed: true };
}

function recordFailedAttempt(clientKey: string): { blocked: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const existing = failedAttempts.get(clientKey);
  if (!existing || now - existing.firstAttemptAt > ATTEMPT_WINDOW_MS) {
    failedAttempts.set(clientKey, {
      count: 1,
      firstAttemptAt: now,
      blockedUntil: 0,
    });
    return { blocked: false };
  }

  const nextCount = existing.count + 1;
  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    existing.count = nextCount;
    existing.blockedUntil = now + LOCKOUT_MS;
    failedAttempts.set(clientKey, existing);
    return { blocked: true, retryAfterSec: Math.ceil(LOCKOUT_MS / 1000) };
  }

  existing.count = nextCount;
  failedAttempts.set(clientKey, existing);
  return { blocked: false };
}

function clearFailedAttempts(clientKey: string) {
  failedAttempts.delete(clientKey);
}

function issueSessionToken(ip: string): WriteAuthSession {
  pruneExpiredSessions();
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('hex');
  const session: WriteAuthSession = {
    token,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
    lastUsedAt: now,
    ip,
  };
  activeSessions.set(token, session);
  return session;
}

export const WriteAuthService = {
  extractTokenFromRequest(req: Request): string {
    const authHeader = String(req.headers.authorization || '').trim();
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
    const altHeader = String(req.headers['x-write-auth-token'] || '').trim();
    return altHeader;
  },

  isEnvManaged(): boolean {
    return getEnvPassword().length > 0;
  },

  isConfigured(): boolean {
    if (this.isEnvManaged()) return true;
    const storedHash = String(dbManager.get().writeAuthConfig?.passwordHash || '').trim();
    return storedHash.length > 0;
  },

  verifyPasswordValue(candidate: string): boolean {
    const envPw = getEnvPassword();
    if (envPw.length > 0) {
      return constantTimeStringEqual(candidate, envPw);
    }
    const storedHash = String(dbManager.get().writeAuthConfig?.passwordHash || '').trim();
    if (!storedHash) return false;
    return verifyPasswordScrypt(candidate, storedHash);
  },

  verifyToken(token: string | undefined | null): WriteAuthSession | null {
    const clean = String(token || '').trim();
    if (!clean) return null;
    pruneExpiredSessions();
    const session = activeSessions.get(clean);
    if (!session) return null;
    const now = Date.now();
    if (now >= session.expiresAt) {
      activeSessions.delete(clean);
      return null;
    }
    session.lastUsedAt = now;
    return session;
  },

  getStatus(req: Request) {
    const envManaged = this.isEnvManaged();
    const configured = this.isConfigured();
    const token = this.extractTokenFromRequest(req);
    const session = this.verifyToken(token);
    return {
      configured,
      needsSetup: !configured,
      envManaged,
      unlocked: Boolean(session),
      unlockedAt: session ? session.createdAt : null,
      expiresAt: session ? session.expiresAt : null,
      updatedAt: dbManager.get().writeAuthConfig?.updatedAt || null,
    };
  },

  async setupInitialPassword(req: Request, rawPassword: string, rawConfirm: string) {
    if (this.isEnvManaged()) {
      return {
        ok: false as const,
        status: 409,
        message: 'Password Input sudah dikelola melalui pengaturan server (WRITE_AUTH_PASSWORD).',
      };
    }

    const password = String(rawPassword || '').trim();
    const confirm = String(rawConfirm || '').trim();

    if (password.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false as const,
        status: 400,
        message: `Password Input minimal ${MIN_PASSWORD_LENGTH} karakter.`,
      };
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      return {
        ok: false as const,
        status: 400,
        message: `Password Input maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
      };
    }
    if (confirm && password !== confirm) {
      return {
        ok: false as const,
        status: 400,
        message: 'Konfirmasi Password Input tidak cocok.',
      };
    }

    const hash = hashPasswordScrypt(password);
    const nowWib = getWIBDateTime();

    const claimed = await dbManager.executeTransaction((db) => {
      if (db.writeAuthConfig?.passwordHash) {
        return false;
      }
      db.writeAuthConfig = {
        passwordHash: hash,
        updatedAt: nowWib.iso,
      };
      db.auditLogs.unshift({
        id: `LOG-WRITEAUTH-INIT-${Date.now()}`,
        timestamp: nowWib.iso,
        tanggal: nowWib.tanggal,
        jam: nowWib.jam,
        user: 'Admin',
        jenisTransaksi: 'CREATE',
        idTransaksi: 'SYS-WRITE-AUTH',
        detail: 'Password Input Bersama berhasil diaktifkan untuk pengamanan transaksi.',
        nominal: 0,
      });
      return true;
    });

    if (!claimed) {
      return {
        ok: false as const,
        status: 409,
        message: 'Password Input sudah pernah dibuat sebelumnya. Silakan masukkan password untuk membuka kunci.',
      };
    }

    const clientKey = getClientKey(req);
    clearFailedAttempts(clientKey);
    const session = issueSessionToken(clientKey);

    return {
      ok: true as const,
      status: 200,
      data: {
        token: session.token,
        unlockedAt: session.createdAt,
        expiresAt: session.expiresAt,
        configured: true,
        envManaged: false,
      },
      message: 'Password Input Bersama berhasil dibuat dan sesi input langsung dibuka.',
    };
  },

  unlock(req: Request, rawPassword: string) {
    const clientKey = getClientKey(req);
    const rateCheck = checkRateLimit(clientKey);
    if (!rateCheck.allowed) {
      return {
        ok: false as const,
        status: 429,
        message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false as const,
        status: 409,
        needsSetup: true,
        message: 'Password Input belum dibuat. Silakan buat Password Input terlebih dahulu.',
      };
    }

    const candidate = String(rawPassword || '').trim();
    if (!candidate) {
      return {
        ok: false as const,
        status: 400,
        message: 'Masukkan Password Input terlebih dahulu.',
      };
    }

    if (!this.verifyPasswordValue(candidate)) {
      const failState = recordFailedAttempt(clientKey);
      return {
        ok: false as const,
        status: failState.blocked ? 429 : 401,
        message: failState.blocked
          ? `Password Input salah berulang kali. Tunggu ${failState.retryAfterSec} detik sebelum mencoba lagi.`
          : 'Password Input tidak sesuai. Periksa kembali lalu coba lagi.',
      };
    }

    clearFailedAttempts(clientKey);
    const session = issueSessionToken(clientKey);

    return {
      ok: true as const,
      status: 200,
      data: {
        token: session.token,
        unlockedAt: session.createdAt,
        expiresAt: session.expiresAt,
        configured: true,
        envManaged: this.isEnvManaged(),
      },
      message: 'Kunci Input berhasil dibuka untuk sesi ini.',
    };
  },

  revoke(req: Request) {
    const token = this.extractTokenFromRequest(req);
    if (token) {
      activeSessions.delete(token);
    }
    return {
      ok: true as const,
      message: 'Akses input berhasil dikunci kembali.',
    };
  },

  async changePassword(
    req: Request,
    rawCurrentPassword: string,
    rawNewPassword: string,
    rawConfirmPassword: string
  ) {
    if (this.isEnvManaged()) {
      return {
        ok: false as const,
        status: 400,
        message: 'Password Input dikelola melalui pengaturan server (WRITE_AUTH_PASSWORD) dan tidak dapat diubah dari layar ini.',
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false as const,
        status: 409,
        needsSetup: true,
        message: 'Password Input belum dibuat. Silakan buat password pertama kali.',
      };
    }

    const clientKey = getClientKey(req);
    const rateCheck = checkRateLimit(clientKey);
    if (!rateCheck.allowed) {
      return {
        ok: false as const,
        status: 429,
        message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`,
      };
    }

    const currentPassword = String(rawCurrentPassword || '').trim();
    const newPassword = String(rawNewPassword || '').trim();
    const confirmPassword = String(rawConfirmPassword || '').trim();

    if (!currentPassword || !this.verifyPasswordValue(currentPassword)) {
      recordFailedAttempt(clientKey);
      return {
        ok: false as const,
        status: 401,
        message: 'Password Input saat ini tidak sesuai.',
      };
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return {
        ok: false as const,
        status: 400,
        message: `Password Input baru minimal ${MIN_PASSWORD_LENGTH} karakter.`,
      };
    }
    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      return {
        ok: false as const,
        status: 400,
        message: `Password Input baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
      };
    }
    if (newPassword !== confirmPassword) {
      return {
        ok: false as const,
        status: 400,
        message: 'Konfirmasi Password Input baru tidak cocok.',
      };
    }

    const newHash = hashPasswordScrypt(newPassword);
    const nowWib = getWIBDateTime();

    await dbManager.executeTransaction((db) => {
      db.writeAuthConfig = {
        passwordHash: newHash,
        updatedAt: nowWib.iso,
      };
      db.auditLogs.unshift({
        id: `LOG-WRITEAUTH-CHG-${Date.now()}`,
        timestamp: nowWib.iso,
        tanggal: nowWib.tanggal,
        jam: nowWib.jam,
        user: 'Admin',
        jenisTransaksi: 'UPDATE',
        idTransaksi: 'SYS-WRITE-AUTH',
        detail: 'Password Input Bersama diperbarui. Sesi input perangkat lain otomatis dikunci ulang.',
        nominal: 0,
      });
    });

    // Revoke all existing sessions so other devices must re-enter the new password
    activeSessions.clear();
    clearFailedAttempts(clientKey);
    const freshSession = issueSessionToken(clientKey);

    return {
      ok: true as const,
      status: 200,
      data: {
        token: freshSession.token,
        unlockedAt: freshSession.createdAt,
        expiresAt: freshSession.expiresAt,
        configured: true,
        envManaged: false,
      },
      message: 'Password Input Bersama berhasil diubah. Perangkat lain wajib memasukkan password baru.',
    };
  },
};
