import type { Request, Response, NextFunction } from 'express';
import { dbManager } from '../db.ts';
import type { DuplicateTransactionMatch } from '../types.ts';

interface IdempotencyRecord {
  status: 'IN_FLIGHT' | 'COMPLETED';
  httpStatus?: number;
  body?: any;
  createdAt: number;
}

const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000; // 15 minutes
const idempotencyStore = new Map<string, IdempotencyRecord>();

function pruneIdempotencyStore() {
  const now = Date.now();
  for (const [key, rec] of idempotencyStore.entries()) {
    if (now - rec.createdAt > IDEMPOTENCY_TTL_MS) {
      idempotencyStore.delete(key);
    }
  }
}

function parseDmyToMs(raw: unknown): number | null {
  const str = String(raw || '').trim();
  if (!str) return null;
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    const ms = Date.UTC(y, m - 1, d);
    return Number.isFinite(ms) ? ms : null;
  }
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    const ms = Date.UTC(y, m - 1, d);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function diffDaysAbs(dateA: unknown, dateB: unknown): number | null {
  const msA = parseDmyToMs(dateA);
  const msB = parseDmyToMs(dateB);
  if (msA === null || msB === null) return null;
  return Math.round(Math.abs(msA - msB) / (24 * 60 * 60 * 1000));
}

function todayDmyWib(): string {
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());
  const d = parts.find((p) => p.type === 'day')?.value.padStart(2, '0') || '01';
  const m = parts.find((p) => p.type === 'month')?.value.padStart(2, '0') || '01';
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  return `${d}/${m}/${y}`;
}

function normalizeText(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

/**
 * Server-Side Idempotency Guard:
 * Prevents duplicate mutations caused by double-clicks, mobile network drops,
 * or client auto-retries carrying the same X-Idempotency-Key.
 */
export function idempotencyGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  const rawKey = String(req.headers['x-idempotency-key'] || '').trim();
  if (!rawKey || rawKey.length < 6 || rawKey.length > 128) {
    return next();
  }

  // Skip auth endpoints so unlock/lock retries behave normally
  const cleanPath = String(req.path || '').replace(/\/+$/, '') || '/';
  if (cleanPath.startsWith('/auth/') || cleanPath.startsWith('/access/') || cleanPath.startsWith('/supabase/')) {
    return next();
  }

  pruneIdempotencyStore();
  const storeKey = `${method}:${cleanPath}:${rawKey}`;
  const existing = idempotencyStore.get(storeKey);

  if (existing) {
    if (existing.status === 'IN_FLIGHT') {
      return res.status(409).json({
        success: false,
        code: 'REQUEST_IN_FLIGHT',
        message: 'Transaksi yang sama sedang diproses oleh server. Mohon tunggu sebentar agar tidak terjadi input ganda.',
      });
    }
    if (existing.status === 'COMPLETED' && existing.body !== undefined) {
      res.setHeader('X-Idempotency-Replay', 'true');
      return res.status(existing.httpStatus || 200).json(existing.body);
    }
  }

  idempotencyStore.set(storeKey, {
    status: 'IN_FLIGHT',
    createdAt: Date.now(),
  });

  let settled = false;
  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    settled = true;
    const statusCode = res.statusCode || 200;
    // Only cache definitive successful/non-retriable outcomes (never cache 423 unlock, 409 duplicate prompt, or 5xx)
    if (statusCode >= 200 && statusCode < 300) {
      idempotencyStore.set(storeKey, {
        status: 'COMPLETED',
        httpStatus: statusCode,
        body,
        createdAt: Date.now(),
      });
    } else {
      idempotencyStore.delete(storeKey);
    }
    return origJson(body);
  }) as any;

  res.on('close', () => {
    if (!settled) {
      const cur = idempotencyStore.get(storeKey);
      if (cur && cur.status === 'IN_FLIGHT') {
        idempotencyStore.delete(storeKey);
      }
    }
  });

  return next();
}

/**
 * Inspect existing database records to detect likely accidental duplicate submissions
 * across major financial creation endpoints.
 */
function findDuplicateForRequest(req: Request): DuplicateTransactionMatch | null {
  const cleanPath = String(req.path || '').replace(/\/+$/, '') || '/';
  const body = req.body || {};
  const db = dbManager.get();
  const reqDate = body.tanggal || body.tanggalTransaksi || body.tanggalCair || todayDmyWib();

  // 1. Kasbon Uang
  if (cleanPath === '/transaksi/kasbon-uang') {
    const idMitra = String(body.idMitra || '').trim();
    const nominal = Math.round(Number(body.nominal) || 0);
    if (!idMitra || nominal <= 0) return null;
    for (const item of db.kasbonUang || []) {
      if (item.isNotaLalu) continue;
      if (item.idMitra !== idMitra) continue;
      if (Math.round(Number(item.nominal) || 0) !== nominal) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 3) {
        return {
          jenis: 'Kasbon Uang',
          id: item.idTransaksi,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: item.namaMitra,
          nominal: item.nominal,
          rekening: item.rekeningSumber || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 2. Pencairan Titipan
  if (cleanPath === '/transaksi/cairkan-titipan') {
    const idMitra = String(body.idMitra || '').trim();
    const nominal = Math.round(Number(body.nominal || body.nominalPencairan) || 0);
    if (!idMitra || nominal <= 0) return null;
    for (const item of db.pencairanTitipan || []) {
      if (item.idMitra !== idMitra) continue;
      if (Math.round(Number(item.nominalPencairan) || 0) !== nominal) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 3) {
        return {
          jenis: 'Pencairan Titipan',
          id: item.idPencairan,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: item.namaMitra,
          nominal: item.nominalPencairan,
          rekening: item.rekeningSumber || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 3. Bayar Bon / Pelunasan Piutang
  if (cleanPath === '/transaksi/bayar-bon') {
    const idMitra = String(body.idMitra || '').trim();
    const nominal = Math.round(Number(body.nominalBayar || body.nominal) || 0);
    if (!idMitra || nominal <= 0) return null;
    for (const item of db.bayarBon || []) {
      if (item.idMitra !== idMitra) continue;
      if (Math.round(Number(item.nominalBayar) || 0) !== nominal) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 2) {
        return {
          jenis: 'Bayar Bon Mitra',
          id: item.idTransaksi,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: item.namaMitra,
          nominal: item.nominalBayar,
          rekening: item.rekeningTujuan || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 4. Pengeluaran Operasional / Inventaris
  if (cleanPath === '/pengeluaran') {
    const nominal = Math.round(Number(body.nominal) || 0);
    const rek = normalizeText(body.rekeningSumber || body.kodeRekening);
    const ket = normalizeText(body.keterangan);
    const itemName = normalizeText(body.namaItem || body.kategori);
    if (nominal <= 0) return null;
    for (const item of db.pengeluaran || []) {
      if (Math.round(Number(item.nominal) || 0) !== nominal) continue;
      const sameRek = !rek || normalizeText(item.rekeningSumber) === rek;
      const sameDesc =
        (ket && normalizeText(item.keterangan) === ket) ||
        (itemName && normalizeText((item as any).namaItem || item.kategori) === itemName);
      if (!sameRek || !sameDesc) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 2) {
        return {
          jenis: 'Pengeluaran',
          id: item.idTransaksi,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: `${item.divisi || 'Operasional'} · ${(item as any).namaItem || item.kategori || ''}`.trim(),
          nominal: item.nominal,
          rekening: item.rekeningSumber || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 5. Transfer Antar Rekening
  if (cleanPath === '/transaksi/transfer-rekening') {
    const nominal = Math.round(Number(body.nominal) || 0);
    const src = normalizeText(body.rekeningSumber);
    const dst = normalizeText(body.rekeningTujuan);
    if (nominal <= 0 || !src || !dst) return null;
    for (const item of db.transferRekening || []) {
      if (Math.round(Number(item.nominal) || 0) !== nominal) continue;
      if (normalizeText(item.rekeningSumber) !== src || normalizeText(item.rekeningTujuan) !== dst) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 1) {
        return {
          jenis: 'Transfer Rekening',
          id: item.noTransfer,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: `${item.rekeningSumber} → ${item.rekeningTujuan}`,
          nominal: item.nominal,
          rekening: `${item.rekeningSumber} → ${item.rekeningTujuan}`,
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 6. Uang Masuk
  if (cleanPath === '/transaksi/uang-masuk') {
    const nominal = Math.round(Number(body.nominal) || 0);
    const dst = normalizeText(body.rekeningTujuan || body.rekening);
    const ket = normalizeText(body.keterangan);
    if (nominal <= 0) return null;
    for (const item of db.uangMasuk || []) {
      if (Math.round(Number(item.nominal) || 0) !== nominal) continue;
      const sameRek = !dst || normalizeText(item.rekeningTujuan) === dst;
      const sameKet = !ket || normalizeText(item.keterangan) === ket;
      if (!sameRek || !sameKet) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 2) {
        return {
          jenis: 'Uang Masuk',
          id: item.idTransaksi,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: item.namaPengirim || item.pengirim || item.kategori || '-',
          nominal: item.nominal,
          rekening: item.rekeningTujuan || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  // 7. Bonus Karyawan
  if (cleanPath === '/transaksi/penggajian/bonus') {
    const idKaryawan = String(body.idKaryawan || '').trim();
    const nominal = Math.round(Number(body.nominalBonus || body.nominal) || 0);
    if (!idKaryawan || nominal <= 0) return null;
    for (const item of db.penggajian || []) {
      const isBonusEntry = Boolean(item.isBonusKaryawan || item.tipeGaji === 'BONUS');
      if (!isBonusEntry) continue;
      if (item.idKaryawan !== idKaryawan) continue;
      const itemNominal = Math.round(Number(item.bonus || item.totalGajiKotor) || 0);
      if (itemNominal !== nominal) continue;
      const diff = diffDaysAbs(item.tanggal, reqDate);
      if (diff !== null && diff <= 7) {
        return {
          jenis: 'Bonus Karyawan',
          id: item.id,
          tanggal: item.tanggal,
          jam: item.jam || '-',
          pihak: item.namaKaryawan,
          nominal: itemNominal || nominal,
          rekening: item.rekeningSumber || '-',
          keterangan: item.keterangan || '-',
          selisihHari: diff,
        };
      }
    }
    return null;
  }

  return null;
}

/**
 * Server-Side Anti-Double Guard Middleware:
 * Blocks accidental duplicate submissions on key financial routes with HTTP 409
 * and detailed match info unless the operator explicitly confirmed via X-Allow-Duplicate: true.
 */
export function duplicateTransactionGuardMiddleware(req: Request, res: Response, next: NextFunction) {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return next();
  }

  const allowHeader = String(req.headers['x-allow-duplicate'] || '').trim().toLowerCase() === 'true';
  const allowBody = req.body?.allowDuplicateConfirmed === true;
  if (allowHeader || allowBody) {
    return next();
  }

  try {
    const match = findDuplicateForRequest(req);
    if (match) {
      return res.status(409).json({
        success: false,
        code: 'DUPLICATE_TRANSACTION_DETECTED',
        message: `Terdeteksi ${match.jenis} identik (${match.id}, tgl ${match.tanggal}) sebesar Rp ${match.nominal.toLocaleString('id-ID')} untuk ${match.pihak}. Periksa kembali agar tidak terjadi input ganda.`,
        duplicateMatch: match,
      });
    }
  } catch (err) {
    // Non-blocking safeguard: never crash valid transactions on unexpected check error
    console.warn('[DuplicateGuard] Check skipped:', err);
  }

  return next();
}
