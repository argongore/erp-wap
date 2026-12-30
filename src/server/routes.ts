import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { dbManager, getWIBDateTime } from './db.ts';
import { TransactionService } from './services/transactionService.ts';
import { getBillboardRekapEksekutif } from './services/billboardRekapService.ts';
import {
  listTutupBukuSummary,
  getTutupBukuPreview,
  getArsipTutupBukuLengkapBundle,
  simpanTutupBukuBulanan,
  hapusTutupBukuBulanan,
} from './services/tutupBukuService.ts';
import {
  getMutasiRekeningKas,
  getMutasiDivisi,
  getRingkasanMutasiRekeningPerusahaan,
  sinkronkanSaldoRekeningKeMutasi,
  previewTutupBukuRekening,
  applyTutupBukuRekening,
  type AuditPeriodeMode,
} from './services/mutasiAuditService.ts';
import {
  DAFTAR_DIVISI,
  KATEGORI_ALAT_DEFAULT_DESC,
  isKategoriAlatNonStok,
  isProdukTanpaStok,
  isExcludedFromDivisi,
  normalizeRoleMitra,
  getRoleMitraLabel,
  sortTransactionsByDateDesc,
  type RiwayatDivisiKaryawan,
  type SumberPerubahanSaldo,
} from './types.ts';
import { supabaseSyncEngine } from './supabase.ts';
import { generateFullBackupXlsxBuffer } from '../utils/fullBackupSpreadsheet.ts';
import { formatHariTanggalLabel, normalizeDateToDmy } from '../utils/format.ts';
import { calculateHbMovingAverage } from '../utils/hasilBumiMovingAverage.ts';
import { WriteAuthService } from './services/writeAuthService.ts';
import {
  idempotencyGuardMiddleware,
  duplicateTransactionGuardMiddleware,
} from './services/transactionGuardService.ts';
import { DokumenPerusahaanService } from './services/dokumenPerusahaanService.ts';

export const apiRouter = Router();

// ==========================================
// SERVER-SIDE WRITE-AUTH GUARD (1 PASSWORD INPUT BERSAMA)
// ==========================================
// Mode Lihat (GET/HEAD/OPTIONS) always remains open after normal app login.
// Any mutation (POST/PUT/PATCH/DELETE) outside this narrow non-mutation allowlist
// requires a valid server-verified write-unlock Bearer token.
const WRITE_AUTH_ALLOWLIST = new Set<string>([
  '/auth/write-setup',
  '/auth/write-unlock',
  '/auth/write-lock',
  '/access/verify-pin',
  '/transaksi/detail',
  '/supabase/auto-connect',
  '/supabase/sync-pull',
  '/supabase/test',
  '/mitra/rekening-koran-check/visit',
  '/mitra/rekening-koran-check/mark',
  '/mitra/rekening-koran-check/reset',
]);

apiRouter.use((req, res, next) => {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const cleanPath = String(req.path || '').replace(/\/+$/, '') || '/';
  if (WRITE_AUTH_ALLOWLIST.has(cleanPath)) {
    return next();
  }

  const token = WriteAuthService.extractTokenFromRequest(req);
  const session = WriteAuthService.verifyToken(token);
  if (!session) {
    const configured = WriteAuthService.isConfigured();
    return res.status(423).json({
      success: false,
      code: 'WRITE_AUTH_REQUIRED',
      needsSetup: !configured,
      envManaged: WriteAuthService.isEnvManaged(),
      message: configured
        ? 'Akses input masih terkunci (Mode Lihat). Masukkan Password Input sekali untuk menyimpan atau mengubah data.'
        : 'Password Input Bersama belum dibuat. Buat Password Input terlebih dahulu untuk mengaktifkan akses input.',
    });
  }

  return next();
});

apiRouter.get('/auth/write-status', (req, res) => {
  try {
    const status = WriteAuthService.getStatus(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/auth/write-setup', async (req, res) => {
  try {
    const { password, confirmPassword } = req.body || {};
    const result = await WriteAuthService.setupInitialPassword(req, password, confirmPassword);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      return res.status(result.status).json({ success: false, message: result.message });
    }
    return res.json({ success: true, data: result.data, message: result.message });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/auth/write-unlock', async (req, res) => {
  try {
    if (supabaseSyncEngine.isConfigured()) {
      await supabaseSyncEngine.ensureFreshCloudState(dbManager, 1500);
    }
    const { password } = req.body || {};
    const result = WriteAuthService.unlock(req, password);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        needsSetup: Boolean((result as any).needsSetup),
        message: result.message,
      });
    }
    return res.json({ success: true, data: result.data, message: result.message });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/auth/write-lock', (req, res) => {
  try {
    const result = WriteAuthService.revoke(req);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, message: result.message });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/auth/write-change-password', async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    const result = await WriteAuthService.changePassword(
      req,
      currentPassword,
      newPassword,
      confirmPassword
    );
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      return res.status(result.status).json({ success: false, message: result.message });
    }
    return res.json({ success: true, data: result.data, message: result.message });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// SERVER-SIDE IDEMPOTENCY & ANTI-DOUBLE GUARD
// ==========================================
apiRouter.use(idempotencyGuardMiddleware);
apiRouter.use(duplicateTransactionGuardMiddleware);

apiRouter.get('/audit/deleted-archive', (_req, res) => {
  try {
    const archive = dbManager.get().deletedArchive || [];
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: archive });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// ARSIP BERKAS & DOKUMEN PERUSAHAAN
// ==========================================
apiRouter.get('/dokumen-perusahaan', async (_req, res) => {
  try {
    if (supabaseSyncEngine.isConfigured()) {
      await supabaseSyncEngine.ensureFreshCloudState(dbManager, 1500);
    }
    const docs = DokumenPerusahaanService.listDocuments();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: docs });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Gagal memuat daftar berkas' });
  }
});

apiRouter.post('/dokumen-perusahaan/upload', async (req, res) => {
  try {
    const { judul, kategori, divisi, catatan, namaFileAsli, dataBase64, diunggahOleh } = req.body || {};
    const created = await DokumenPerusahaanService.uploadDocument({
      judul,
      kategori,
      divisi,
      catatan,
      namaFileAsli,
      dataBase64,
      diunggahOleh,
    });
    res.status(201).json({
      success: true,
      data: created,
      message: `Berkas "${created.judul}" berhasil diunggah dan disimpan.`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal mengunggah berkas' });
  }
});

apiRouter.patch('/dokumen-perusahaan/:id', async (req, res) => {
  try {
    const updated = await DokumenPerusahaanService.updateDocumentMetadata(req.params.id, req.body || {});
    res.json({
      success: true,
      data: updated,
      message: `Informasi berkas "${updated.judul}" berhasil diperbarui.`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memperbarui berkas' });
  }
});

apiRouter.delete('/dokumen-perusahaan/:id', async (req, res) => {
  try {
    const removed = await DokumenPerusahaanService.deleteDocument(req.params.id);
    res.json({
      success: true,
      data: removed,
      message: `Berkas "${removed.judul}" berhasil dihapus.`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal menghapus berkas' });
  }
});

apiRouter.get('/dokumen-perusahaan/:id/download', async (req, res) => {
  try {
    const preferInline = String(req.query.inline || '') === '1';
    const { doc, buffer, contentType, disposition } = await DokumenPerusahaanService.getDocumentBinary(
      req.params.id,
      preferInline
    );
    const asciiFallback = doc.namaFileAsli.replace(/[^\x20-\x7E]+/g, '_').replace(/["\\;]/g, '_');
    const encodedUtf8 = encodeURIComponent(doc.namaFileAsli);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`
    );
    res.send(buffer);
  } catch (err: any) {
    res.status(404).json({ success: false, message: err.message || 'Berkas tidak ditemukan' });
  }
});

async function ensureAttachmentPersisted(body: any, defaultPrefix = 'nota') {
  if (!body || typeof body !== 'object') return;

  // Handle multi-page fotoNotaList or '|||'-separated fotoNota cleanly
  const hasList = Array.isArray(body.fotoNotaList) && body.fotoNotaList.length > 0;
  const rawMain = body.attachment_url || body.fotoNota || body.fotoBukti || body.fotoKuitansi;
  const hasDelimited = typeof body.fotoNota === 'string' && body.fotoNota.includes('|||');

  if (hasList || hasDelimited) {
    await ensureMultiAttachmentPersisted(body, defaultPrefix);
    if (body.fotoBukti !== undefined && body.fotoNota) body.fotoBukti = body.fotoNota;
    if (body.fotoKuitansi !== undefined && body.fotoNota) body.fotoKuitansi = body.fotoNota;
    return;
  }

  if (!rawMain || typeof rawMain !== 'string') return;

  const resolved = await uploadSingleAttachmentString(rawMain, defaultPrefix, true);
  if (resolved) {
    body.attachment_url = resolved;
    if (body.fotoNota !== undefined) body.fotoNota = resolved;
    if (body.fotoBukti !== undefined) body.fotoBukti = resolved;
    if (body.fotoKuitansi !== undefined) body.fotoKuitansi = resolved;
  }
}

async function uploadSingleAttachmentString(
  raw: string,
  defaultPrefix = 'nota',
  forceRetry = false
): Promise<string> {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/api/bukti-image/')) {
    return trimmed;
  }
  if (trimmed.startsWith('/assets/aistudio/')) {
    // If this was a runtime-created local nota capture file still present on disk, promote it to Cloud DB so it survives restarts
    const fname = trimmed.replace('/assets/aistudio/', '');
    if (fname.startsWith('nota')) {
      const localPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', fname);
      if (fs.existsSync(localPath)) {
        try {
          const buf = fs.readFileSync(localPath);
          const mime = fname.endsWith('.png') ? 'image/png' : fname.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
          const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
          const cloudUrl = await supabaseSyncEngine.uploadBuktiImage(dataUrl, defaultPrefix, forceRetry);
          if (cloudUrl) return cloudUrl;
        } catch {
          // Keep existing path if promotion fails
        }
      }
    }
    return trimmed;
  }
  if (trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  if (trimmed.startsWith('data:image/')) {
    try {
      const cloudUrl = await supabaseSyncEngine.uploadBuktiImage(trimmed, defaultPrefix, forceRetry);
      if (cloudUrl) return cloudUrl;
      const match = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        const contentType = match[1];
        const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
        const safePrefix = String(defaultPrefix || 'nota').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'nota';
        const filename = `${safePrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const destDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
        if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
        fs.writeFileSync(path.join(destDir, filename), Buffer.from(match[2], 'base64'));
        return `/assets/aistudio/${filename}`;
      }
    } catch (e) {
      console.warn('Auto-persist multi-attachment error:', e);
    }
  }
  return trimmed;
}

async function ensureMultiAttachmentPersisted(body: any, defaultPrefix = 'nota_lalu') {
  if (!body || typeof body !== 'object') return;
  let list: string[] = [];
  if (Array.isArray(body.fotoNotaList) && body.fotoNotaList.length > 0) {
    list = body.fotoNotaList;
  } else if (typeof body.fotoNota === 'string' && body.fotoNota.trim()) {
    list = body.fotoNota.split('|||');
  } else if (typeof body.attachment_url === 'string' && body.attachment_url.trim()) {
    list = body.attachment_url.split('|||');
  }

  const resolved: string[] = [];
  for (const item of list) {
    const clean = await uploadSingleAttachmentString(item, defaultPrefix, true);
    if (clean) resolved.push(clean);
  }
  body.fotoNotaList = resolved;
  body.fotoNota = resolved.join('|||');
  body.attachment_url = resolved[0] || undefined;
}

function parseNominalInput(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  // Support direct numeric strings ("25000000", "-500000", "25000000.5")
  // as well as Indonesian thousand-dot formatting ("Rp 25.000.000", "-500.000")
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    const direct = Number(str);
    return Number.isFinite(direct) ? direct : null;
  }
  const isNegative = str.startsWith('-') || str.includes('-');
  const cleaned = str
    .replace(/[^0-9,]/g, '')
    .replace(/,/g, '.');
  if (!cleaned) return 0;
  const parsed = Number(cleaned) * (isNegative ? -1 : 1);
  return Number.isFinite(parsed) ? parsed : null;
}

// ==========================================
// MASTER REKENING
// ==========================================
apiRouter.get('/rekening', (_req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: db.rekening });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekening', async (req, res) => {
  try {
    const {
      kode,
      nama,
      atasNama,
      nomorRekening,
      saldoAwal,
      keterangan,
      kategori,
      rekeningIndukPenyimpan,
      idMitraTerkait,
      idKaryawanTerkait,
      bolehMinus,
    } = req.body;
    if (!kode || !nama || !atasNama) {
      return res.status(400).json({ success: false, message: 'Kode, Nama, dan Atas Nama wajib diisi' });
    }
    const cleanKode = String(kode).toUpperCase().trim();
    if (cleanKode === 'BON01' || cleanKode === 'TIT01' || cleanKode === 'SINKRON') {
      return res.status(400).json({ success: false, message: 'Kode BON01, TIT01, dan SINKRON adalah reserved kode sistem' });
    }

    const created = await dbManager.executeTransaction((db) => {
      if (db.rekening.some((r) => r.kode === cleanKode)) {
        throw new Error(`Rekening dengan kode ${cleanKode} sudah terdaftar`);
      }
      const parsedSaldo = parseNominalInput(saldoAwal);
      const saldo = parsedSaldo !== null ? parsedSaldo : 0;
      const finalKategori =
        kategori === 'REKENING_TITIP' ||
        kategori === 'ANAK_PERUSAHAAN' ||
        kategori === 'OPERASIONAL_DIVISI' ||
        kategori === 'PERUSAHAAN'
          ? kategori
          : 'PERUSAHAAN';
      const isAnak = finalKategori === 'ANAK_PERUSAHAAN';
      const isTitip = finalKategori === 'REKENING_TITIP';

      let resolvedKryId: string | undefined;
      let resolvedKryNama: string | undefined;
      let resolvedMitraId: string | undefined = isAnak ? idMitraTerkait : undefined;
      let resolvedMitraNama: string | undefined;

      if (isTitip) {
        if (!idKaryawanTerkait) {
          throw new Error('Pilih Karyawan yang dipercaya memegang Rekening Titip Uang');
        }
        const kry = (db.karyawan || []).find((k) => k.id === String(idKaryawanTerkait).trim());
        if (!kry) {
          throw new Error('Karyawan pemegang Rekening Titip tidak ditemukan');
        }
        resolvedKryId = kry.id;
        resolvedKryNama = kry.nama;
        const mtrId = kry.idMitraTerkait || `MTR-${kry.id}`;
        let mtr = (db.mitra || []).find(
          (m) => m.id === mtrId || m.idKaryawanTerkait === kry.id
        );
        if (!mtr) {
          mtr = {
            id: mtrId,
            kode: kry.nik || kry.id,
            nama: kry.nama,
            role: 'KARYAWAN',
            telepon: kry.telepon || '-',
            alamat: kry.alamat || '-',
            status: kry.status || 'AKTIF',
            fotoUrl: kry.fotoUrl,
            isKaryawan: true,
            idKaryawanTerkait: kry.id,
            catatan: `Karyawan: ${kry.jabatan || 'Staff'} (${kry.divisi || kry.departemen || 'Gudang Wijaya Agro'})`,
          };
          db.mitra.push(mtr);
          kry.idMitraTerkait = mtr.id;
        }
        resolvedMitraId = mtr.id;
        resolvedMitraNama = mtr.nama;
      }

      const newRek: any = {
        kode: cleanKode,
        nama: String(nama).trim(),
        atasNama: String(atasNama).trim(),
        nomorRekening: String(nomorRekening || '-').trim(),
        saldoAwal: saldo,
        saldoSaatIni: saldo,
        status: 'AKTIF',
        isVirtual: false,
        isRekeningTitip: isTitip,
        isAnakPerusahaan: isAnak,
        ...(resolvedKryId ? { idKaryawanTerkait: resolvedKryId } : {}),
        ...(resolvedKryNama ? { namaKaryawanTerkait: resolvedKryNama } : {}),
        ...(resolvedMitraId ? { idMitraTerkait: resolvedMitraId } : {}),
        ...(resolvedMitraNama ? { namaMitraTerkait: resolvedMitraNama } : {}),
        kategori: finalKategori,
        rekeningIndukPenyimpan: finalKategori === 'OPERASIONAL_DIVISI' ? (rekeningIndukPenyimpan || 'KAS01') : undefined,
        ...(typeof bolehMinus === 'boolean' && !isTitip ? { bolehMinus } : {}),
        keterangan:
          keterangan ||
          (isTitip
            ? `Rekening Titip Uang Perusahaan (Amanah Transaksi Karyawan: ${resolvedKryNama}) — Terhubung langsung ke Rekening Koran Karyawan`
            : isAnak
            ? 'Anak Perusahaan PT. Wijaya Agro Perkasa (Bukan Bank) — Terintegrasi otomatis sebagai Mitra dalam 1 transaksi terpadu'
            : ''),
      };
      db.rekening.push(newRek);
      return newRek;
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/rekening-titip/audit', (req, res) => {
  try {
    const kodeRekening = req.query.kode ? String(req.query.kode) : undefined;
    const idKaryawan = req.query.idKaryawan ? String(req.query.idKaryawan) : undefined;
    const idMitra = req.query.idMitra ? String(req.query.idMitra) : undefined;
    const data = TransactionService.getRekeningTitipAudit({ kodeRekening, idKaryawan, idMitra });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/rekening-titip/:kode/audit', (req, res) => {
  try {
    const kode = decodeURIComponent(String(req.params.kode || '')).toUpperCase().trim();
    const list = TransactionService.getRekeningTitipAudit({ kodeRekening: kode });
    if (list.length === 0) {
      return res.status(404).json({ success: false, message: `Rekening Titip ${kode} tidak ditemukan` });
    }
    res.json({ success: true, data: list[0] });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

async function handleUpdateRekeningRequest(rawKode: string, body: any) {
  const kode = decodeURIComponent(String(rawKode || '')).toUpperCase().trim();
  if (!kode) {
    throw new Error('Kode rekening wajib disertakan');
  }

  const {
    nama,
    atasNama,
    nomorRekening,
    status,
    keterangan,
    kategori,
    rekeningIndukPenyimpan,
    idKaryawanTerkait,
    saldoSaatIni,
    saldoAwal,
    alasanPenyesuaian,
    bolehMinus,
  } = body || {};

  return await dbManager.executeTransaction((db) => {
    const rek = db.rekening.find((r) => r.kode.toUpperCase() === kode);
    if (!rek) throw new Error(`Rekening ${kode} tidak ditemukan`);
    if (rek.isVirtual && status && status !== 'AKTIF') {
      throw new Error(`Rekening sistem ${kode} tidak boleh dinonaktifkan`);
    }
    if (nama) rek.nama = String(nama).trim();
    if (atasNama) rek.atasNama = String(atasNama).trim();
    if (nomorRekening !== undefined) rek.nomorRekening = String(nomorRekening).trim();
    if (status) rek.status = status;
    if (keterangan !== undefined) rek.keterangan = keterangan;
    if (!rek.isVirtual && kategori) {
      rek.kategori = kategori;
      rek.isRekeningTitip = kategori === 'REKENING_TITIP';
      rek.isAnakPerusahaan = kategori === 'ANAK_PERUSAHAAN';
      if (kategori === 'OPERASIONAL_DIVISI') {
        rek.rekeningIndukPenyimpan = rekeningIndukPenyimpan || rek.rekeningIndukPenyimpan || 'KAS01';
      } else {
        delete rek.rekeningIndukPenyimpan;
      }
      if (!rek.isRekeningTitip) {
        delete rek.idKaryawanTerkait;
        delete rek.namaKaryawanTerkait;
        if (!rek.isAnakPerusahaan) {
          delete rek.idMitraTerkait;
          delete rek.namaMitraTerkait;
        }
      }
    }
    if (!rek.isVirtual && typeof bolehMinus === 'boolean') {
      if (rek.isRekeningTitip || rek.kategori === 'REKENING_TITIP') {
        rek.bolehMinus = false;
      } else {
        rek.bolehMinus = bolehMinus;
      }
    }

    if (rek.isRekeningTitip || rek.kategori === 'REKENING_TITIP') {
      const targetKryId =
        idKaryawanTerkait !== undefined ? String(idKaryawanTerkait || '').trim() : rek.idKaryawanTerkait;
      if (!targetKryId) {
        throw new Error('Pilih Karyawan yang dipercaya memegang Rekening Titip Uang');
      }
      const kry = (db.karyawan || []).find((k) => k.id === targetKryId);
      if (!kry) {
        throw new Error('Karyawan pemegang Rekening Titip tidak ditemukan');
      }
      rek.idKaryawanTerkait = kry.id;
      rek.namaKaryawanTerkait = kry.nama;
      const mtrId = kry.idMitraTerkait || `MTR-${kry.id}`;
      let mtr = (db.mitra || []).find((m) => m.id === mtrId || m.idKaryawanTerkait === kry.id);
      if (!mtr) {
        mtr = {
          id: mtrId,
          kode: kry.nik || kry.id,
          nama: kry.nama,
          role: 'KARYAWAN',
          telepon: kry.telepon || '-',
          alamat: kry.alamat || '-',
          status: kry.status || 'AKTIF',
          fotoUrl: kry.fotoUrl,
          isKaryawan: true,
          idKaryawanTerkait: kry.id,
          catatan: `Karyawan: ${kry.jabatan || 'Staff'} (${kry.divisi || kry.departemen || 'Gudang Wijaya Agro'})`,
        };
        db.mitra.push(mtr);
        kry.idMitraTerkait = mtr.id;
      }
      rek.idMitraTerkait = mtr.id;
      rek.namaMitraTerkait = mtr.nama;
    }

    // Sinkronkan nama ke Mitra terkait apabila rekening adalah Anak Perusahaan
    if (rek.isAnakPerusahaan && rek.idMitraTerkait && nama) {
      const linkedMitra = db.mitra.find((m) => m.id === rek.idMitraTerkait);
      if (linkedMitra) {
        linkedMitra.nama = rek.nama;
        linkedMitra.status = rek.status;
        rek.namaMitraTerkait = linkedMitra.nama;
      }
    }

    // Update Saldo Fleksibel
    const parsedSaldoSaatIni = parseNominalInput(saldoSaatIni);
    const parsedSaldoAwal = parseNominalInput(saldoAwal);

    if (parsedSaldoSaatIni !== null) {
      if (rek.isVirtual || rek.kode === 'BON01' || rek.kode === 'TIT01' || rek.kode === 'SINKRON') {
        throw new Error(
          `Saldo rekening sistem ${rek.kode} dihitung otomatis dari transaksi piutang kasbon, titipan, & sinkronisasi potong bon.`
        );
      }
      const oldSaldo = rek.saldoSaatIni;
      const oldSaldoAwal = Number(rek.saldoAwal) || 0;
      rek.saldoSaatIni = parsedSaldoSaatIni;

      if (rek.kode === 'KAS01') {
        const netKasir = dbManager.computeKasirNetLedger(rek.ledgerStartDate);
        rek.saldoAwal = Math.round(parsedSaldoSaatIni - netKasir);
      } else if (parsedSaldoAwal !== null) {
        rek.saldoAwal = parsedSaldoAwal;
      } else if (rek.kategori === 'OPERASIONAL_DIVISI') {
        rek.saldoAwal = Math.round((Number(rek.saldoAwal) || 0) + (parsedSaldoSaatIni - oldSaldo));
      }

      const selisih = parsedSaldoSaatIni - oldSaldo;
      const cleanAlasan = String(alasanPenyesuaian || '').trim();
      const { iso, tanggal, jam } = getWIBDateTime();
      const auditId = `AUDIT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
      const detailText = `Penyesuaian Saldo Rekening ${rek.nama} (${rek.kode}): Rp ${oldSaldo.toLocaleString('id-ID')} -> Rp ${parsedSaldoSaatIni.toLocaleString('id-ID')}${cleanAlasan ? ` (${cleanAlasan})` : ''}`;
      db.auditLogs.unshift({
        id: auditId,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin Keuangan',
        jenisTransaksi: 'UPDATE',
        idTransaksi: rek.kode,
        detail: detailText,
        nominal: Math.abs(selisih),
        rekeningTerkait: rek.kode,
        saldoSebelum: oldSaldo,
        saldoSesudah: parsedSaldoSaatIni,
        selisihSaldo: selisih,
        saldoAwalSebelum: oldSaldoAwal,
        saldoAwalSesudah: Number(rek.saldoAwal) || 0,
        alasanPenyesuaian: cleanAlasan || undefined,
        sumberPerubahanSaldo: 'EDIT_REKENING',
      });
      if (!Array.isArray(db.riwayatUbahSaldo)) db.riwayatUbahSaldo = [];
      db.riwayatUbahSaldo.unshift({
        id: auditId,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin Keuangan',
        kodeRekening: rek.kode,
        namaRekening: rek.nama,
        saldoSebelum: oldSaldo,
        saldoSesudah: parsedSaldoSaatIni,
        selisih,
        saldoAwalSebelum: oldSaldoAwal,
        saldoAwalSesudah: Number(rek.saldoAwal) || 0,
        alasan: cleanAlasan || '-',
        detail: detailText,
        sumber: 'EDIT_REKENING',
      });
    } else if (parsedSaldoAwal !== null && !rek.isVirtual) {
      rek.saldoAwal = parsedSaldoAwal;
    }

    return rek;
  });
}

async function handleUpdateSaldoRekeningRequest(rawKode: string, body: any) {
  const kode = decodeURIComponent(String(rawKode || '')).toUpperCase().trim();
  if (!kode) {
    throw new Error('Kode rekening wajib dipilih');
  }

  const { saldoBaru, saldoAwalBaru, updateSaldoAwal, alasan } = body || {};
  const numSaldo = parseNominalInput(saldoBaru);
  if (numSaldo === null) {
    throw new Error('Nominal saldo baru harus berupa angka yang valid');
  }

  return await dbManager.executeTransaction((db) => {
    const rek = db.rekening.find((r) => r.kode.toUpperCase() === kode);
    if (!rek) throw new Error(`Rekening ${kode} tidak ditemukan`);
    if (rek.isVirtual || rek.kode === 'BON01' || rek.kode === 'TIT01' || rek.kode === 'SINKRON') {
      throw new Error(
        `Saldo rekening sistem ${rek.kode} dihitung otomatis dari transaksi piutang kasbon, titipan, & sinkronisasi potong bon.`
      );
    }

    const oldSaldo = rek.saldoSaatIni;
    const oldSaldoAwal = Number(rek.saldoAwal) || 0;
    rek.saldoSaatIni = numSaldo;

    const explicitSaldoAwal = parseNominalInput(saldoAwalBaru);
    if (rek.kode === 'KAS01') {
      const netKasir = dbManager.computeKasirNetLedger(rek.ledgerStartDate);
      rek.saldoAwal = Math.round(numSaldo - netKasir);
    } else if (explicitSaldoAwal !== null) {
      rek.saldoAwal = explicitSaldoAwal;
    } else if (rek.kategori === 'OPERASIONAL_DIVISI') {
      rek.saldoAwal = Math.round((Number(rek.saldoAwal) || 0) + (numSaldo - oldSaldo));
    } else if (updateSaldoAwal) {
      rek.saldoAwal = numSaldo;
    }

    const selisih = numSaldo - oldSaldo;
    const cleanAlasan = String(alasan || '').trim();
    const { iso, tanggal, jam } = getWIBDateTime();
    const auditId = `AUDIT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const detailText = `Pembaruan Nominal Saldo Fleksibel Rekening ${rek.nama} (${rek.kode}): Rp ${oldSaldo.toLocaleString('id-ID')} -> Rp ${numSaldo.toLocaleString('id-ID')}${cleanAlasan ? ` (Catatan: ${cleanAlasan})` : ''}`;
    db.auditLogs.unshift({
      id: auditId,
      timestamp: iso,
      tanggal,
      jam,
      user: 'Admin Keuangan',
      jenisTransaksi: 'UPDATE',
      idTransaksi: rek.kode,
      detail: detailText,
      nominal: Math.abs(selisih),
      rekeningTerkait: rek.kode,
      saldoSebelum: oldSaldo,
      saldoSesudah: numSaldo,
      selisihSaldo: selisih,
      saldoAwalSebelum: oldSaldoAwal,
      saldoAwalSesudah: Number(rek.saldoAwal) || 0,
      alasanPenyesuaian: cleanAlasan || undefined,
      sumberPerubahanSaldo: 'UBAH_SALDO',
    });
    if (!Array.isArray(db.riwayatUbahSaldo)) db.riwayatUbahSaldo = [];
    db.riwayatUbahSaldo.unshift({
      id: auditId,
      timestamp: iso,
      tanggal,
      jam,
      user: 'Admin Keuangan',
      kodeRekening: rek.kode,
      namaRekening: rek.nama,
      saldoSebelum: oldSaldo,
      saldoSesudah: numSaldo,
      selisih,
      saldoAwalSebelum: oldSaldoAwal,
      saldoAwalSesudah: Number(rek.saldoAwal) || 0,
      alasan: cleanAlasan || '-',
      detail: detailText,
      sumber: 'UBAH_SALDO',
    });

    return rek;
  });
}

function parseIndoRpNumber(raw: string): number | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  const isNeg = cleaned.startsWith('-') || cleaned.startsWith('−');
  const digits = cleaned.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  return isNeg ? -n : n;
}

// Audit Riwayat Perubahan Saldo Rekening (Ubah Saldo, Edit Saldo, Reset Kasir, Cash Opname)
apiRouter.get('/rekening/riwayat-ubah-saldo', (req, res) => {
  try {
    const filterKode = String(req.query?.kode || '').trim().toUpperCase();
    const db = dbManager.get();
    const rekNameMap = new Map<string, string>();
    for (const r of db.rekening || []) {
      rekNameMap.set(String(r.kode || '').toUpperCase(), r.nama || r.kode);
    }

    const byId = new Map<string, {
      id: string;
      timestamp: string;
      tanggal: string;
      jam: string;
      user: string;
      kodeRekening: string;
      namaRekening: string;
      saldoSebelum: number | null;
      saldoSesudah: number | null;
      selisih: number;
      saldoAwalSebelum?: number;
      saldoAwalSesudah?: number;
      alasan: string;
      detail: string;
      sumber: SumberPerubahanSaldo;
    }>();

    // 1. Ambil arsip permanen db.riwayatUbahSaldo (tidak pernah terpotong batas auditLogs)
    for (const archived of db.riwayatUbahSaldo || []) {
      if (!archived || !archived.id) continue;
      const kodeRek = String(archived.kodeRekening || '').trim().toUpperCase();
      if (filterKode && filterKode !== 'ALL' && kodeRek !== filterKode) continue;
      byId.set(String(archived.id).trim(), {
        ...archived,
        kodeRekening: kodeRek || '-',
        namaRekening: rekNameMap.get(kodeRek) || archived.namaRekening || kodeRek || 'Rekening',
      });
    }

    // 2. Gabungkan juga dengan auditLogs berjalan jika ada yang belum masuk
    for (const log of db.auditLogs || []) {
      const detailStr = String(log.detail || '');
      const hasStructured =
        log.sumberPerubahanSaldo !== undefined ||
        (log.saldoSebelum !== undefined && log.saldoSesudah !== undefined);

      const isLegacyBalanceUpdate =
        detailStr.includes('Pembaruan Nominal Saldo Fleksibel Rekening') ||
        detailStr.includes('Penyesuaian Saldo Rekening') ||
        detailStr.includes('Reset Saldo Awal Kasir') ||
        detailStr.includes('Sinkronisasi Saldo Awal Kasir');

      if (!hasStructured && !isLegacyBalanceUpdate) continue;

      const kodeRek = String(log.rekeningTerkait || log.idTransaksi || '')
        .trim()
        .toUpperCase();
      if (!kodeRek || kodeRek === 'SYS-RESET' || kodeRek === 'SYS-CLEAN-DATA') continue;
      if (filterKode && filterKode !== 'ALL' && kodeRek !== filterKode) continue;

      const entryId = String(log.id || `LOG-${log.timestamp}-${kodeRek}`).trim();
      if (byId.has(entryId)) continue;

      let saldoSebelum: number | null =
        log.saldoSebelum !== undefined && Number.isFinite(Number(log.saldoSebelum))
          ? Math.round(Number(log.saldoSebelum))
          : null;
      let saldoSesudah: number | null =
        log.saldoSesudah !== undefined && Number.isFinite(Number(log.saldoSesudah))
          ? Math.round(Number(log.saldoSesudah))
          : null;

      if (saldoSebelum === null || saldoSesudah === null) {
        const matchArrow = detailStr.match(
          /Rp\s*([-−]?[0-9.,]+)\s*(?:->|→|menjadi)\s*Rp\s*([-−]?[0-9.,]+)/i
        );
        if (matchArrow) {
          saldoSebelum = parseIndoRpNumber(matchArrow[1]);
          saldoSesudah = parseIndoRpNumber(matchArrow[2]);
        }
      }

      const selisih =
        log.selisihSaldo !== undefined && Number.isFinite(Number(log.selisihSaldo))
          ? Math.round(Number(log.selisihSaldo))
          : saldoSebelum !== null && saldoSesudah !== null
          ? saldoSesudah - saldoSebelum
          : Math.round(Number(log.nominal) || 0);

      let alasan = String(log.alasanPenyesuaian || '').trim();
      if (!alasan) {
        const mCat = detailStr.match(/\(Catatan:\s*([^)]+)\)\s*$/i);
        if (mCat) {
          alasan = mCat[1].trim();
        } else {
          const mParen = detailStr.match(/(?:->|→)\s*Rp\s*[-−]?[0-9.,]+\s*\(([^)]+)\)\s*$/i);
          if (mParen) {
            alasan = mParen[1].trim();
          }
        }
      }

      const sumber: SumberPerubahanSaldo =
        log.sumberPerubahanSaldo ||
        (detailStr.includes('Tutup Buku Rekening')
          ? 'TUTUP_BUKU_REKENING'
          : detailStr.includes('Reset Saldo Awal Kasir') || detailStr.includes('Sinkronisasi Saldo Awal Kasir')
          ? 'RESET_KASIR'
          : detailStr.includes('Penyesuaian Saldo Rekening')
          ? 'EDIT_REKENING'
          : detailStr.includes('Cash Opname')
          ? 'CASH_OPNAME'
          : 'UBAH_SALDO');

      byId.set(entryId, {
        id: entryId,
        timestamp: log.timestamp || '',
        tanggal: log.tanggal || '-',
        jam: log.jam || '-',
        user: log.user || 'Admin Keuangan',
        kodeRekening: kodeRek || '-',
        namaRekening: rekNameMap.get(kodeRek) || kodeRek || 'Rekening',
        saldoSebelum,
        saldoSesudah,
        selisih,
        saldoAwalSebelum:
          log.saldoAwalSebelum !== undefined ? Math.round(Number(log.saldoAwalSebelum)) : undefined,
        saldoAwalSesudah:
          log.saldoAwalSesudah !== undefined ? Math.round(Number(log.saldoAwalSesudah)) : undefined,
        alasan: alasan || '-',
        detail: detailStr,
        sumber,
      });
    }

    // 3. Sertakan juga riwayat Cash Opname yang menyelaraskan saldo sistem kasir
    for (const op of db.cashOpnameLogs || []) {
      if (!op.sesuaikanSaldoSistem) continue;
      const kodeRek = 'KAS01';
      if (filterKode && filterKode !== 'ALL' && kodeRek !== filterKode) continue;
      const entryId = `OPNAME-${op.id}`;
      if (byId.has(entryId)) continue;

      const sBefore = Math.round(Number(op.saldoSistemSebelum) || 0);
      const sAfter = Math.round(Number(op.totalFisikLaci) || 0);
      const diff = Number.isFinite(Number(op.selisih)) ? Math.round(Number(op.selisih)) : sAfter - sBefore;

      byId.set(entryId, {
        id: entryId,
        timestamp: op.createdAt || '',
        tanggal: op.tanggal || '-',
        jam: op.jam || '-',
        user: op.petugasKasir || 'Kasir',
        kodeRekening: kodeRek,
        namaRekening: rekNameMap.get(kodeRek) || kodeRek,
        saldoSebelum: sBefore,
        saldoSesudah: sAfter,
        selisih: diff,
        alasan: op.catatan || 'Penyelarasan Cash Opname Fisik Kasir',
        detail: `Cash Opname ${kodeRek}: Sistem Rp ${sBefore.toLocaleString('id-ID')} -> Fisik Rp ${sAfter.toLocaleString('id-ID')}${op.catatan ? ` (${op.catatan})` : ''}`,
        sumber: 'CASH_OPNAME',
      });
    }

    const items = Array.from(byId.values()).sort((a, b) => {
      const ta = Date.parse(a.timestamp || '') || 0;
      const tb = Date.parse(b.timestamp || '') || 0;
      return tb - ta;
    });

    let countNaik = 0;
    let totalNaik = 0;
    let countTurun = 0;
    let totalTurun = 0;
    let netSelisih = 0;
    let kas01Count = 0;
    let kas01NetSelisih = 0;

    for (const it of items) {
      netSelisih += it.selisih;
      if (it.selisih > 0) {
        countNaik += 1;
        totalNaik += it.selisih;
      } else if (it.selisih < 0) {
        countTurun += 1;
        totalTurun += Math.abs(it.selisih);
      }
      if (it.kodeRekening === 'KAS01') {
        kas01Count += 1;
        kas01NetSelisih += it.selisih;
      }
    }

    const sortedAuditLogs = (db.auditLogs || [])
      .filter((l) => l && l.timestamp)
      .slice()
      .sort((a, b) => (Date.parse(a.timestamp || '') || 0) - (Date.parse(b.timestamp || '') || 0));
    const oldestAuditLogTanggal = sortedAuditLogs[0]?.tanggal;
    const oldestRiwayatTanggal = items.length > 0 ? items[items.length - 1]?.tanggal : oldestAuditLogTanggal;

    res.json({
      success: true,
      data: {
        items,
        summary: {
          totalPerubahan: items.length,
          countNaik,
          totalNaik,
          countTurun,
          totalTurun,
          netSelisih,
          kas01Count,
          kas01NetSelisih,
          oldestAuditLogTanggal,
          oldestRiwayatTanggal,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Tutup Buku Rekening Bulanan (Preview Cut-off & Terapkan Saldo Awal Periode + Arsip)
apiRouter.get('/rekening/tutup-buku-bulanan', (req, res) => {
  try {
    const tanggalMulai = String(req.query?.tanggalMulai || '').trim() || undefined;
    const data = previewTutupBukuRekening(tanggalMulai);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memuat pratinjau tutup buku rekening' });
  }
});

apiRouter.post('/rekening/tutup-buku-bulanan', async (req, res) => {
  try {
    const result = await applyTutupBukuRekening(req.body || {});
    res.json({
      success: true,
      data: result,
      message: `Tutup Buku Rekening berhasil diterapkan untuk ${result.updatedCount} rekening dan tersinkron ke Cloud Supabase.`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal menyimpan tutup buku rekening' });
  }
});

// Body-based endpoints (immune to special characters / slashes / proxy URL decoding)
apiRouter.post('/rekening/update-saldo', async (req, res) => {
  try {
    const updated = await handleUpdateSaldoRekeningRequest(req.body?.kode, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekening/update', async (req, res) => {
  try {
    const updated = await handleUpdateRekeningRequest(req.body?.kode, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/rekening/update', async (req, res) => {
  try {
    const updated = await handleUpdateRekeningRequest(req.body?.kode, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Path-param endpoints (preserved for backwards compatibility)
apiRouter.put('/rekening/:kode', async (req, res) => {
  try {
    const updated = await handleUpdateRekeningRequest(req.params.kode, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekening/:kode/update-saldo', async (req, res) => {
  try {
    const updated = await handleUpdateSaldoRekeningRequest(req.params.kode, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// MASTER MITRA
// ==========================================
apiRouter.get('/mitra', (_req, res) => {
  try {
    const db = dbManager.get();
    // Auto-heal / synchronize employees to mitra list with role KARYAWAN & normalize 5 canonical roles
    let modified = false;
    for (const mtr of db.mitra || []) {
      const canonical = normalizeRoleMitra(mtr.role, {
        isAnakPerusahaan: mtr.isAnakPerusahaan,
        isKaryawan: mtr.isKaryawan,
      });
      if (mtr.role !== canonical) {
        mtr.role = canonical;
        modified = true;
      }
      if (canonical === 'ANAK_PERUSAHAAN' && !mtr.isAnakPerusahaan) {
        mtr.isAnakPerusahaan = true;
        modified = true;
      }
      if (canonical === 'KARYAWAN' && !mtr.isKaryawan) {
        mtr.isKaryawan = true;
        modified = true;
      }
    }

    for (const kry of db.karyawan || []) {
      const idMitra = kry.idMitraTerkait || `MTR-${kry.id}`;
      const cleanKryName = String(kry.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim();
      const existing = db.mitra.find(
        (m) =>
          m.id === idMitra ||
          m.idKaryawanTerkait === kry.id ||
          (kry.nik && m.kode === kry.nik) ||
          (!m.isAnakPerusahaan &&
            m.role !== 'ANAK_PERUSAHAAN' &&
            String(m.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim().toLowerCase() ===
              cleanKryName.toLowerCase())
      );
      if (!existing) {
        db.mitra.push({
          id: idMitra,
          kode: kry.nik || kry.id,
          nama: cleanKryName,
          role: 'KARYAWAN',
          telepon: kry.telepon || '-',
          alamat: kry.alamat || '-',
          status: kry.status || 'AKTIF',
          fotoUrl: kry.fotoUrl,
          isKaryawan: true,
          idKaryawanTerkait: kry.id,
          catatan: `Karyawan: ${kry.jabatan || 'Staff'} (Divisi ${kry.divisi || kry.departemen || 'Gudang Wijaya Agro'})`,
        });
        modified = true;
      } else {
        if (kry.idMitraTerkait !== existing.id) {
          kry.idMitraTerkait = existing.id;
          modified = true;
        }
        if (!existing.isKaryawan || existing.idKaryawanTerkait !== kry.id || existing.role !== 'KARYAWAN') {
          existing.isKaryawan = true;
          existing.idKaryawanTerkait = kry.id;
          existing.role = 'KARYAWAN';
          modified = true;
        }
        if (kry.fotoUrl && existing.fotoUrl !== kry.fotoUrl) {
          existing.fotoUrl = kry.fotoUrl;
          modified = true;
        } else if (!kry.fotoUrl && existing.fotoUrl) {
          kry.fotoUrl = existing.fotoUrl;
          modified = true;
        }
        if (existing.nama.endsWith(' (Karyawan)')) {
          existing.nama = cleanKryName;
          modified = true;
        }
      }
    }
    if (syncKaryawanTambangToMitra(db)) {
      modified = true;
    }
    if (modified) {
      dbManager.save();
    }
    res.json({ success: true, data: db.mitra });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/mitra/rekap', (_req, res) => {
  try {
    const rekap = TransactionService.getRekapMasterMitra();
    res.json({ success: true, data: rekap });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// CHECKLIST PENGECEKAN REKENING KORAN MITRA (NON-DESTRUKTIF, TIDAK MENGUBAH TRANSAKSI)
// ==========================================
const ensureRekeningKoranCheckState = () => {
  const db = dbManager.get();
  if (!db.rekeningKoranCheck || typeof db.rekeningKoranCheck !== 'object') {
    const now = getWIBDateTime();
    db.rekeningKoranCheck = {
      siklusLabel: `Pengecekan Mulai ${now.tanggal}`,
      startedAt: now.iso,
      updatedAt: now.iso,
      checkedMap: {},
    };
  }
  if (!db.rekeningKoranCheck.checkedMap || typeof db.rekeningKoranCheck.checkedMap !== 'object') {
    db.rekeningKoranCheck.checkedMap = {};
  }
  return db.rekeningKoranCheck;
};

apiRouter.get('/mitra/rekening-koran-check', (_req, res) => {
  try {
    const state = ensureRekeningKoranCheckState();
    res.json({ success: true, data: state });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/rekening-koran-check/mark', (req, res) => {
  try {
    const { idMitra, status, catatan, petugas } = req.body || {};
    const cleanId = String(idMitra || '').trim();
    if (!cleanId) {
      return res.status(400).json({ success: false, message: 'idMitra wajib diisi' });
    }
    const db = dbManager.get();
    const mitra = (db.mitra || []).find((m) => m.id === cleanId);
    const state = ensureRekeningKoranCheckState();
    const now = getWIBDateTime();
    const jamShort = String(now.jam || '').slice(0, 5);

    if (status === 'UNCHECK' || status === 'BELUM_DICEK' || !status) {
      delete state.checkedMap[cleanId];
    } else if (status === 'SUDAH_DICEK' || status === 'PERLU_TINDAK_LANJUT') {
      state.checkedMap[cleanId] = {
        idMitra: cleanId,
        namaMitra: mitra?.nama || cleanId,
        kodeMitra: mitra?.kode || '-',
        status,
        catatan: typeof catatan === 'string' && catatan.trim() ? catatan.trim() : undefined,
        petugas: typeof petugas === 'string' && petugas.trim() ? petugas.trim() : 'Kasir / Admin',
        tanggal: now.tanggal,
        jam: jamShort,
        checkedAt: now.iso,
      };
    } else {
      return res.status(400).json({ success: false, message: 'Status cek tidak valid' });
    }

    state.lastOpenedMitraId = cleanId;
    state.lastOpenedMitraNama = mitra?.nama || state.lastOpenedMitraNama || cleanId;
    state.lastOpenedMitraKode = mitra?.kode || state.lastOpenedMitraKode || '-';
    state.lastOpenedAt = now.iso;
    state.lastOpenedTanggal = now.tanggal;
    state.lastOpenedJam = jamShort;
    state.updatedAt = now.iso;

    dbManager.save();
    res.json({ success: true, data: state });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/rekening-koran-check/visit', (req, res) => {
  try {
    const { idMitra } = req.body || {};
    const cleanId = String(idMitra || '').trim();
    if (!cleanId) {
      return res.status(400).json({ success: false, message: 'idMitra wajib diisi' });
    }
    const db = dbManager.get();
    const mitra = (db.mitra || []).find((m) => m.id === cleanId);
    const state = ensureRekeningKoranCheckState();
    const now = getWIBDateTime();
    const jamShort = String(now.jam || '').slice(0, 5);

    state.lastOpenedMitraId = cleanId;
    state.lastOpenedMitraNama = mitra?.nama || cleanId;
    state.lastOpenedMitraKode = mitra?.kode || '-';
    state.lastOpenedAt = now.iso;
    state.lastOpenedTanggal = now.tanggal;
    state.lastOpenedJam = jamShort;
    state.updatedAt = now.iso;

    dbManager.save();
    res.json({ success: true, data: state });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/rekening-koran-check/reset', (req, res) => {
  try {
    const { siklusLabel } = req.body || {};
    const db = dbManager.get();
    const now = getWIBDateTime();
    db.rekeningKoranCheck = {
      siklusLabel:
        typeof siklusLabel === 'string' && siklusLabel.trim()
          ? siklusLabel.trim()
          : `Pengecekan Mulai ${now.tanggal} ${String(now.jam || '').slice(0, 5)} WIB`,
      startedAt: now.iso,
      updatedAt: now.iso,
      checkedMap: {},
    };
    dbManager.save();
    res.json({ success: true, data: db.rekeningKoranCheck });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// REKENING KORAN MARKUP NOTA PROYEK (DUA PENCATATAN: ASLI VS MARKUP)
// Harga asli tetap masuk piutang mitra; harga markup hanya untuk tagihan ke buyer proyek.
// ==========================================
const ensureRekeningKoranMarkupMap = () => {
  const db = dbManager.get();
  if (!db.rekeningKoranMarkupMap || typeof db.rekeningKoranMarkupMap !== 'object') {
    db.rekeningKoranMarkupMap = {};
  }
  return db.rekeningKoranMarkupMap;
};

apiRouter.get('/rekening-koran-markup/:idMitra', (req, res) => {
  try {
    const cleanMitra = String(req.params.idMitra || '').trim();
    if (!cleanMitra) {
      return res.status(400).json({ success: false, message: 'idMitra wajib diisi' });
    }
    const map = ensureRekeningKoranMarkupMap();
    const list = Object.values(map)
      .filter((entry) => entry && entry.idMitra === cleanMitra)
      .sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0));
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekening-koran-markup', (req, res) => {
  try {
    const body = req.body || {};
    const idMitra = String(body.idMitra || '').trim();
    const idTransaksi = String(body.idTransaksi || '').trim();
    if (!idMitra || !idTransaksi) {
      return res.status(400).json({ success: false, message: 'idMitra dan idTransaksi wajib diisi' });
    }

    const db = dbManager.get();
    const mitra = (db.mitra || []).find((m) => m.id === idMitra);
    const namaMitra = String(body.namaMitra || mitra?.nama || idMitra).trim();
    const tanggal = String(body.tanggal || '').trim();
    const jam = typeof body.jam === 'string' ? body.jam.trim() : undefined;
    const noNota = typeof body.noNota === 'string' && body.noNota.trim() ? body.noNota.trim() : undefined;
    const jenis = typeof body.jenis === 'string' && body.jenis.trim() ? body.jenis.trim() : undefined;
    const namaProyek = typeof body.namaProyek === 'string' && body.namaProyek.trim() ? body.namaProyek.trim() : undefined;
    const buyerProyek = typeof body.buyerProyek === 'string' && body.buyerProyek.trim() ? body.buyerProyek.trim() : undefined;
    const uraian = String(body.uraian || '-').trim();
    const catatan = typeof body.catatan === 'string' && body.catatan.trim() ? body.catatan.trim() : undefined;

    const nominalAsliRaw = Number(body.nominalAsli);
    if (!Number.isFinite(nominalAsliRaw) || nominalAsliRaw < 0) {
      return res.status(400).json({ success: false, message: 'Nominal asli tidak valid' });
    }
    const nominalAsli = Math.round(nominalAsliRaw);

    let normalizedItems: Array<{
      nama: string;
      qty: number;
      satuan: string;
      hargaAsli: number;
      hargaMarkup: number;
      subtotalAsli: number;
      subtotalMarkup: number;
    }> | undefined;

    if (Array.isArray(body.items) && body.items.length > 0) {
      normalizedItems = body.items.map((raw: any) => {
        const qty = Number(raw?.qty);
        const safeQty = Number.isFinite(qty) && qty >= 0 ? qty : 0;
        const hargaAsli = Math.max(0, Math.round(Number(raw?.hargaAsli) || 0));
        const hargaMarkup = Math.max(0, Math.round(Number(raw?.hargaMarkup) || 0));
        const subtotalAsliRaw = Number(raw?.subtotalAsli);
        const subtotalAsli =
          Number.isFinite(subtotalAsliRaw) && subtotalAsliRaw >= 0
            ? Math.round(subtotalAsliRaw)
            : Math.round(safeQty * hargaAsli);
        const subtotalMarkup = Math.round(safeQty * hargaMarkup);
        return {
          nama: String(raw?.nama || '-').trim(),
          qty: safeQty,
          satuan: String(raw?.satuan || 'PCS').trim(),
          hargaAsli,
          hargaMarkup,
          subtotalAsli,
          subtotalMarkup,
        };
      });
    }

    const bodyNominalMarkup = Number(body.nominalMarkup);
    const itemsMarkupTotal = normalizedItems
      ? normalizedItems.reduce((sum, it) => sum + it.subtotalMarkup, 0)
      : 0;
    const nominalMarkup = Number.isFinite(bodyNominalMarkup) && bodyNominalMarkup >= 0
      ? Math.round(bodyNominalMarkup)
      : itemsMarkupTotal;

    const selisihMarkup = nominalMarkup - nominalAsli;
    const key = `${idMitra}__${idTransaksi}`;
    const now = getWIBDateTime();

    const map = ensureRekeningKoranMarkupMap();
    const entry = {
      key,
      idTransaksi,
      idMitra,
      namaMitra,
      tanggal: tanggal || now.tanggal,
      jam,
      noNota,
      jenis,
      namaProyek,
      buyerProyek,
      uraian,
      nominalAsli,
      nominalMarkup,
      selisihMarkup,
      items: normalizedItems,
      catatan,
      updatedAt: now.iso,
    };
    map[key] = entry;
    dbManager.save();
    res.json({ success: true, data: entry });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/rekening-koran-markup/:idMitra/:idTransaksi', (req, res) => {
  try {
    const idMitra = String(req.params.idMitra || '').trim();
    const idTransaksi = String(req.params.idTransaksi || '').trim();
    if (!idMitra || !idTransaksi) {
      return res.status(400).json({ success: false, message: 'idMitra dan idTransaksi wajib diisi' });
    }
    const key = `${idMitra}__${idTransaksi}`;
    const map = ensureRekeningKoranMarkupMap();
    if (map[key]) {
      delete map[key];
      dbManager.save();
    }
    res.json({ success: true, deletedKey: key });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/mitra/:id/titip-gaji-status', (req, res) => {
  try {
    const status = TransactionService.getMitraTitipGajiStatus(req.params.id);
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra', async (req, res) => {
  try {
    const { kode, nama, role, telepon, alamat, catatan, fotoUrl } = req.body;
    if (!nama || !role) {
      return res.status(400).json({ success: false, message: 'Nama dan Role mitra wajib diisi' });
    }

    const normalizedRole = normalizeRoleMitra(role);

    const created = await dbManager.executeTransaction((db) => {
      const cleanNama = String(nama).replace(/\s*\(Karyawan\)$/i, '').trim();
      // Cegah akun ganda apabila nama yang sama sudah terdaftar sebagai Karyawan / Mitra aktif
      const existingSamePerson = db.mitra.find(
        (m) =>
          !m.isAnakPerusahaan &&
          m.role !== 'ANAK_PERUSAHAAN' &&
          normalizedRole !== 'ANAK_PERUSAHAAN' &&
          String(m.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim().toLowerCase() ===
            cleanNama.toLowerCase()
      );
      if (existingSamePerson) {
        if (telepon && telepon !== '-' && (!existingSamePerson.telepon || existingSamePerson.telepon === '-')) {
          existingSamePerson.telepon = telepon;
        }
        if (alamat && alamat !== '-' && (!existingSamePerson.alamat || existingSamePerson.alamat === '-')) {
          existingSamePerson.alamat = alamat;
        }
        if (fotoUrl !== undefined) {
          existingSamePerson.fotoUrl = fotoUrl || undefined;
        }
        if (catatan && !existingSamePerson.catatan?.includes(catatan)) {
          existingSamePerson.catatan = existingSamePerson.catatan
            ? `${existingSamePerson.catatan} · ${catatan}`
            : catatan;
        }
        if (!existingSamePerson.isKaryawan) {
          existingSamePerson.role = normalizedRole;
          existingSamePerson.isAnakPerusahaan = normalizedRole === 'ANAK_PERUSAHAAN';
        }
        existingSamePerson.status = 'AKTIF';
        return existingSamePerson;
      }

      const cleanKode = kode ? String(kode).toUpperCase().trim() : `MTR${db.mitra.length + 1}`;
      if (db.mitra.some((m) => m.kode === cleanKode)) {
        throw new Error(`Mitra dengan kode ${cleanKode} sudah ada`);
      }
      let mitraId = `MTR-${Date.now().toString().slice(-6)}`;
      while (db.mitra.some((m) => m.id === mitraId)) {
        mitraId = `MTR-${Math.floor(100000 + Math.random() * 900000)}`;
      }
      const newMitra: any = {
        id: mitraId,
        kode: cleanKode,
        nama: cleanNama,
        role: normalizedRole,
        telepon: telepon || '-',
        alamat: alamat || '-',
        status: 'AKTIF',
        catatan: catatan || '',
        ...(fotoUrl ? { fotoUrl: String(fotoUrl) } : {}),
        isAnakPerusahaan: normalizedRole === 'ANAK_PERUSAHAAN',
        isKaryawan: normalizedRole === 'KARYAWAN',
      };
      db.mitra.push(newMitra);

      // Jika role adalah Karyawan dan Mitra, pastikan juga terdaftar di Master Karyawan (1 Akun Terpadu)
      if (normalizedRole === 'KARYAWAN') {
        if (!db.karyawan) db.karyawan = [];
        const existingKry = db.karyawan.find(
          (k) =>
            k.idMitraTerkait === mitraId ||
            k.nik === cleanKode ||
            k.nama.trim().toLowerCase() === cleanNama.toLowerCase()
        );
        if (existingKry) {
          existingKry.idMitraTerkait = mitraId;
          newMitra.idKaryawanTerkait = existingKry.id;
          if (fotoUrl) existingKry.fotoUrl = String(fotoUrl);
        } else {
          let kryId = `KRY-${Date.now().toString().slice(-6)}`;
          while ((db.karyawan || []).some((k) => k.id === kryId)) {
            kryId = `KRY-${Math.floor(100000 + Math.random() * 900000)}`;
          }
          const now = getWIBDateTime();
          newMitra.idKaryawanTerkait = kryId;
          db.karyawan.push({
            id: kryId,
            nik: cleanKode,
            nama: cleanNama,
            jabatan: 'Karyawan & Mitra',
            divisi: 'Gudang Wijaya Agro',
            departemen: 'Gudang Wijaya Agro',
            gajiPokok: 0,
            tunjanganTetap: 0,
            telepon: telepon || '-',
            alamat: alamat || '-',
            tanggalMasuk: now.tanggal,
            status: 'AKTIF',
            fotoUrl: fotoUrl ? String(fotoUrl) : undefined,
            riwayatDivisi: [
              {
                id: `RWD-${Date.now()}`,
                tanggal: now.tanggal,
                divisiBaru: 'Gudang Wijaya Agro',
                jabatanBaru: 'Karyawan & Mitra',
                catatan: 'Terdaftar melalui Master Mitra (Karyawan dan Mitra)',
              },
            ],
            idMitraTerkait: mitraId,
            catatan: catatan || '',
          });
        }
      }

      return newMitra;
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/reset-semua-saldo', async (req, res) => {
  try {
    const hanyaMitra = Boolean(req.body?.hanyaMitra);
    const result = await TransactionService.resetSemuaSaldoSistem({ hanyaMitra });
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/reset-saldo', async (req, res) => {
  try {
    const idMitra = String(req.body?.idMitra || req.body?.id || '').trim();
    const result = await TransactionService.resetSaldoMitra(idMitra);
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/:id/reset-saldo', async (req, res) => {
  try {
    const result = await TransactionService.resetSaldoMitra(req.params.id);
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/delete', async (req, res) => {
  try {
    const idMitra = String(req.body?.idMitra || req.body?.id || '').trim();
    const result = await TransactionService.deleteMitra(idMitra);
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/mitra/status-nota-ngunci', async (req, res) => {
  try {
    const { idMitra, idNota, isNotaNgunci, catatanNgunci } = req.body || {};
    const result = await TransactionService.setStatusNotaNgunci({
      idMitra: String(idMitra || '').trim(),
      idNota: idNota ? String(idNota).trim() : undefined,
      isNotaNgunci: Boolean(isNotaNgunci),
      catatanNgunci: catatanNgunci ? String(catatanNgunci) : undefined,
    });
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/mitra/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteMitra(req.params.id);
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/mitra/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { nama, role, telepon, alamat, status, catatan, fotoUrl } = req.body;

    const updated = await dbManager.executeTransaction((db) => {
      const mitra = db.mitra.find((m) => m.id === id);
      if (!mitra) throw new Error(`Mitra dengan ID ${id} tidak ditemukan`);
      if (nama) mitra.nama = String(nama).trim();
      if (role) {
        const normalizedRole = normalizeRoleMitra(role);
        mitra.role = normalizedRole;
        mitra.isAnakPerusahaan = normalizedRole === 'ANAK_PERUSAHAAN';
        mitra.isKaryawan = normalizedRole === 'KARYAWAN';
      }
      if (telepon !== undefined) mitra.telepon = telepon || '-';
      if (alamat !== undefined) mitra.alamat = alamat || '-';
      if (status) mitra.status = status;
      if (catatan !== undefined) mitra.catatan = catatan;
      if (fotoUrl !== undefined) mitra.fotoUrl = fotoUrl ? String(fotoUrl) : undefined;

      // Sinkronkan dua arah ke Karyawan apabila mitra adalah akun Karyawan dan Mitra
      if (mitra.role === 'KARYAWAN' || mitra.isKaryawan) {
        if (!db.karyawan) db.karyawan = [];
        const kry = db.karyawan.find(
          (k) =>
            k.id === mitra.idKaryawanTerkait ||
            k.idMitraTerkait === mitra.id ||
            `MTR-${k.id}` === mitra.id ||
            k.nik === mitra.kode
        );
        if (kry) {
          if (nama) kry.nama = mitra.nama;
          if (telepon !== undefined) kry.telepon = mitra.telepon;
          if (alamat !== undefined) kry.alamat = mitra.alamat;
          if (status) kry.status = mitra.status;
          if (fotoUrl !== undefined) kry.fotoUrl = mitra.fotoUrl;
          kry.idMitraTerkait = mitra.id;
          mitra.idKaryawanTerkait = kry.id;
          mitra.isKaryawan = true;
        } else {
          let kryId = `KRY-${Date.now().toString().slice(-6)}`;
          while ((db.karyawan || []).some((k) => k.id === kryId)) {
            kryId = `KRY-${Math.floor(100000 + Math.random() * 900000)}`;
          }
          const now = getWIBDateTime();
          mitra.idKaryawanTerkait = kryId;
          mitra.isKaryawan = true;
          db.karyawan.push({
            id: kryId,
            nik: mitra.kode || kryId,
            nama: mitra.nama,
            jabatan: 'Karyawan & Mitra',
            divisi: 'Gudang Wijaya Agro',
            departemen: 'Gudang Wijaya Agro',
            gajiPokok: 0,
            tunjanganTetap: 0,
            telepon: mitra.telepon || '-',
            alamat: mitra.alamat || '-',
            tanggalMasuk: now.tanggal,
            status: mitra.status || 'AKTIF',
            fotoUrl: mitra.fotoUrl,
            riwayatDivisi: [
              {
                id: `RWD-${Date.now()}`,
                tanggal: now.tanggal,
                divisiBaru: 'Gudang Wijaya Agro',
                jabatanBaru: 'Karyawan & Mitra',
                catatan: 'Sinkronisasi role Karyawan dan Mitra',
              },
            ],
            idMitraTerkait: mitra.id,
            catatan: mitra.catatan || '',
          });
        }
      }

      return mitra;
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// MASTER PRODUK, KATEGORI KUSTOM & STOK
// ==========================================
function normalizeKategoriName(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
  return cleaned || 'LAINNYA';
}

function ensureKategoriRegistered(
  db: any,
  namaKategori: string,
  deskripsi?: string,
  tanpaStok?: boolean
) {
  if (!Array.isArray(db.kategoriProduk)) {
    db.kategoriProduk = [];
  }
  const norm = normalizeKategoriName(namaKategori);
  const existing = db.kategoriProduk.find(
    (k: any) => normalizeKategoriName(k.nama) === norm
  );
  if (!existing) {
    db.kategoriProduk.push({
      nama: norm,
      deskripsi: deskripsi ? String(deskripsi).trim() : '',
      tanpaStok: typeof tanpaStok === 'boolean' ? tanpaStok : isKategoriAlatNonStok(norm),
      createdAt: getWIBDateTime().iso,
    });
  } else {
    if (deskripsi !== undefined && String(deskripsi).trim()) {
      existing.deskripsi = String(deskripsi).trim();
    }
    if (typeof tanpaStok === 'boolean') {
      existing.tanpaStok = tanpaStok;
    }
  }
  return norm;
}

apiRouter.get('/kategori-produk', (_req, res) => {
  try {
    const db = dbManager.get();
    const savedList = Array.isArray(db.kategoriProduk) ? db.kategoriProduk : [];
    const produkList = Array.isArray(db.produk) ? db.produk : [];

    const map = new Map<
      string,
      { nama: string; deskripsi: string; jumlahProduk: number; isSaved: boolean; tanpaStok: boolean }
    >();

    for (const k of savedList) {
      const norm = normalizeKategoriName(k.nama);
      map.set(norm, {
        nama: norm,
        deskripsi: k.deskripsi || '',
        jumlahProduk: 0,
        isSaved: true,
        tanpaStok: typeof k.tanpaStok === 'boolean' ? k.tanpaStok : isKategoriAlatNonStok(norm),
      });
    }

    for (const p of produkList) {
      const norm = normalizeKategoriName(p.kategori);
      const current = map.get(norm);
      if (current) {
        current.jumlahProduk += 1;
      } else {
        map.set(norm, {
          nama: norm,
          deskripsi: '',
          jumlahProduk: 1,
          isSaved: false,
          tanpaStok: isKategoriAlatNonStok(norm),
        });
      }
    }

    if (!map.has('ALAT')) {
      map.set('ALAT', {
        nama: 'ALAT',
        deskripsi: KATEGORI_ALAT_DEFAULT_DESC,
        jumlahProduk: 0,
        isSaved: true,
        tanpaStok: true,
      });
    } else {
      const alatEntry = map.get('ALAT')!;
      if (!alatEntry.deskripsi) alatEntry.deskripsi = KATEGORI_ALAT_DEFAULT_DESC;
      if (alatEntry.tanpaStok === undefined) alatEntry.tanpaStok = true;
    }

    const result = Array.from(map.values()).sort((a, b) => {
      if (b.jumlahProduk !== a.jumlahProduk) return b.jumlahProduk - a.jumlahProduk;
      return a.nama.localeCompare(b.nama, 'id');
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kategori-produk', async (req, res) => {
  try {
    const { nama, deskripsi, tanpaStok } = req.body;
    if (!nama || !String(nama).trim()) {
      return res.status(400).json({ success: false, message: 'Nama kategori wajib diisi' });
    }

    const norm = normalizeKategoriName(nama);
    const { iso, tanggal, jam } = getWIBDateTime();

    const created = await dbManager.executeTransaction((db) => {
      const parsedTanpaStok =
        typeof tanpaStok === 'boolean' ? tanpaStok : isKategoriAlatNonStok(norm);
      ensureKategoriRegistered(db, norm, deskripsi, parsedTanpaStok);
      db.auditLogs.unshift({
        id: `LOG-KAT-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin / Gudang',
        jenisTransaksi: 'CREATE',
        idTransaksi: `KAT-${norm.slice(0, 12)}`,
        detail: `Menambahkan kategori produk kustom baru: "${norm}" (${parsedTanpaStok ? 'Tanpa Stok' : 'Memerlukan Stok'})`,
        nominal: 0,
      });
      return db.kategoriProduk?.find((k) => normalizeKategoriName(k.nama) === norm);
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/kategori-produk/rename', async (req, res) => {
  try {
    const { kategoriLama, kategoriBaru, deskripsi, tanpaStok } = req.body;
    if (!kategoriLama || !kategoriBaru || !String(kategoriBaru).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Nama kategori lama dan kategori baru wajib diisi',
      });
    }

    const oldNorm = normalizeKategoriName(kategoriLama);
    const newNorm = normalizeKategoriName(kategoriBaru);
    const { iso, tanggal, jam } = getWIBDateTime();

    const summary = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.kategoriProduk)) db.kategoriProduk = [];

      // Update or merge in kategoriProduk
      const oldIdx = db.kategoriProduk.findIndex(
        (k) => normalizeKategoriName(k.nama) === oldNorm
      );
      const existingNew = db.kategoriProduk.find(
        (k) => normalizeKategoriName(k.nama) === newNorm
      );

      if (oldIdx >= 0) {
        const oldDesc = db.kategoriProduk[oldIdx].deskripsi;
        const oldTanpaStok = db.kategoriProduk[oldIdx].tanpaStok;
        if (existingNew && oldNorm !== newNorm) {
          if (deskripsi !== undefined) existingNew.deskripsi = String(deskripsi).trim();
          else if (!existingNew.deskripsi && oldDesc) existingNew.deskripsi = oldDesc;
          if (typeof tanpaStok === 'boolean') existingNew.tanpaStok = tanpaStok;
          else if (existingNew.tanpaStok === undefined && typeof oldTanpaStok === 'boolean') {
            existingNew.tanpaStok = oldTanpaStok;
          }
          db.kategoriProduk.splice(oldIdx, 1);
        } else {
          db.kategoriProduk[oldIdx].nama = newNorm;
          if (deskripsi !== undefined) {
            db.kategoriProduk[oldIdx].deskripsi = String(deskripsi).trim();
          }
          if (typeof tanpaStok === 'boolean') {
            db.kategoriProduk[oldIdx].tanpaStok = tanpaStok;
          }
        }
      } else {
        ensureKategoriRegistered(db, newNorm, deskripsi, typeof tanpaStok === 'boolean' ? tanpaStok : undefined);
      }

      const targetKatObj = db.kategoriProduk.find((k) => normalizeKategoriName(k.nama) === newNorm);
      const isNewNonStok =
        typeof tanpaStok === 'boolean'
          ? tanpaStok
          : Boolean(targetKatObj?.tanpaStok || isKategoriAlatNonStok(newNorm));

      // Update all matching products
      let affectedCount = 0;
      for (const p of db.produk) {
        if (normalizeKategoriName(p.kategori) === oldNorm) {
          p.kategori = newNorm;
          if (typeof tanpaStok === 'boolean') {
            p.tanpaStok = tanpaStok;
          }
          affectedCount += 1;
          const st = db.stokBarang.find((s) => s.kode === p.kode);
          if (st) {
            st.kategori = newNorm;
            const prodNonStok = isProdukTanpaStok(p, db.kategoriProduk) || isNewNonStok;
            st.tanpaStok = prodNonStok;
            if (prodNonStok) st.minimum = 0;
          }
        }
      }

      db.auditLogs.unshift({
        id: `LOG-KAT-REN-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin / Gudang',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `KAT-${newNorm.slice(0, 12)}`,
        detail: `Mengubah kategori produk "${oldNorm}" menjadi "${newNorm}" (${affectedCount} produk diperbarui, ${isNewNonStok ? 'Tanpa Stok' : 'Memerlukan Stok'})`,
        nominal: 0,
      });

      return { kategoriLama: oldNorm, kategoriBaru: newNorm, affectedCount };
    });

    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kategori-produk/delete', async (req, res) => {
  try {
    const { nama, kategoriPengganti } = req.body;
    if (!nama || !String(nama).trim()) {
      return res.status(400).json({ success: false, message: 'Nama kategori wajib diisi' });
    }

    const targetNorm = normalizeKategoriName(nama);
    const { iso, tanggal, jam } = getWIBDateTime();

    const summary = await dbManager.executeTransaction((db) => {
      const usedProducts = db.produk.filter(
        (p) => normalizeKategoriName(p.kategori) === targetNorm
      );

      if (usedProducts.length > 0 && !kategoriPengganti) {
        throw new Error(
          `Kategori "${targetNorm}" masih dipakai oleh ${usedProducts.length} produk. Pindahkan produk terlebih dahulu atau gunakan fitur Ubah Nama Kategori.`
        );
      }

      let movedCount = 0;
      if (usedProducts.length > 0 && kategoriPengganti) {
        const fallbackNorm = ensureKategoriRegistered(db, kategoriPengganti);
        for (const p of usedProducts) {
          p.kategori = fallbackNorm;
          movedCount += 1;
        }
      }

      if (Array.isArray(db.kategoriProduk)) {
        db.kategoriProduk = db.kategoriProduk.filter(
          (k) => normalizeKategoriName(k.nama) !== targetNorm
        );
      }

      db.auditLogs.unshift({
        id: `LOG-KAT-DEL-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin / Gudang',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `KAT-DEL-${targetNorm.slice(0, 10)}`,
        detail: `Menghapus kategori "${targetNorm}"${movedCount > 0 ? ` (${movedCount} produk dipindahkan)` : ''}`,
        nominal: 0,
      });

      return { deleted: targetNorm, movedCount };
    });

    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/produk/bulk-kategori', async (req, res) => {
  try {
    const { kodeProdukList, kategoriBaru, deskripsiKategori, tanpaStokKategori } = req.body;
    if (!Array.isArray(kodeProdukList) || kodeProdukList.length === 0) {
      return res.status(400).json({ success: false, message: 'Pilih minimal satu produk' });
    }
    if (!kategoriBaru || !String(kategoriBaru).trim()) {
      return res.status(400).json({ success: false, message: 'Nama kategori tujuan wajib diisi' });
    }

    const newNorm = normalizeKategoriName(kategoriBaru);
    const { iso, tanggal, jam } = getWIBDateTime();

    const result = await dbManager.executeTransaction((db) => {
      ensureKategoriRegistered(
        db,
        newNorm,
        deskripsiKategori,
        typeof tanpaStokKategori === 'boolean' ? tanpaStokKategori : undefined
      );
      const targetCodes = new Set(kodeProdukList.map((c: any) => String(c).trim().toUpperCase()));
      let updatedCount = 0;

      for (const p of db.produk) {
        if (targetCodes.has(p.kode.toUpperCase())) {
          p.kategori = newNorm;
          if (typeof tanpaStokKategori === 'boolean') {
            p.tanpaStok = tanpaStokKategori;
          }
          updatedCount += 1;
          const isNonStok = isProdukTanpaStok(p, db.kategoriProduk);
          const st = db.stokBarang.find((s) => s.kode.toUpperCase() === p.kode.toUpperCase());
          if (st) {
            st.kategori = newNorm;
            st.tanpaStok = isNonStok;
            if (isNonStok) st.minimum = 0;
          }
        }
      }

      db.auditLogs.unshift({
        id: `LOG-PRD-BULK-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin / Gudang',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `BULK-KAT-${Date.now().toString().slice(-4)}`,
        detail: `Memperbarui kategori ${updatedCount} produk secara massal ke "${newNorm}"`,
        nominal: 0,
      });

      return { kategoriBaru: newNorm, updatedCount };
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/produk', async (_req, res) => {
  try {
    const db = dbManager.get();
    if (needsTambangPulauKemuningProduk(db) || needsStokHasilBumiProduk(db)) {
      const synced = await dbManager.executeTransaction((txDb) => {
        ensureTambangPulauKemuningProduk(txDb);
        ensureStokHasilBumiProduk(txDb);
        return txDb.produk;
      });
      return res.json({ success: true, data: synced });
    }
    res.json({ success: true, data: db.produk });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/produk', async (req, res) => {
  try {
    const {
      kode,
      kategori,
      deskripsiKategori,
      tanpaStok,
      tanpaStokKategori,
      nama,
      satuan,
      hargaBeli,
      hargaJual,
      hargaKhususRekanan,
      stokAwal,
      minimum,
    } = req.body;
    if (!kode || !nama || !satuan || hargaJual === undefined) {
      return res.status(400).json({ success: false, message: 'Kode, nama, satuan, dan harga jual wajib diisi' });
    }

    const { iso } = getWIBDateTime();
    const cleanKode = String(kode).toUpperCase().trim();
    const cleanKategori = normalizeKategoriName(kategori);

    const created = await dbManager.executeTransaction((db) => {
      if (db.produk.some((p) => p.kode === cleanKode)) {
        throw new Error(`Produk dengan kode ${cleanKode} sudah terdaftar`);
      }

      const existingKat = (db.kategoriProduk || []).find(
        (k: any) => normalizeKategoriName(k.nama) === cleanKategori
      );
      const katTanpaStok =
        typeof tanpaStokKategori === 'boolean'
          ? tanpaStokKategori
          : existingKat === undefined && typeof tanpaStok === 'boolean'
          ? tanpaStok
          : undefined;

      ensureKategoriRegistered(
        db,
        cleanKategori,
        deskripsiKategori || (cleanKategori === 'ALAT' ? KATEGORI_ALAT_DEFAULT_DESC : undefined),
        katTanpaStok
      );

      const effectiveTanpaStok =
        typeof tanpaStok === 'boolean'
          ? tanpaStok
          : isProdukTanpaStok({ kategori: cleanKategori }, db.kategoriProduk);

      const buyVal = Math.max(0, Number(hargaBeli) || 0);
      const rawSell = Math.max(0, Number(hargaJual) || 0);
      const sellVal = rawSell > 0 ? rawSell : buyVal;
      const rekananVal =
        hargaKhususRekanan !== undefined && hargaKhususRekanan !== '' && Number(hargaKhususRekanan) > 0
          ? Math.max(0, Number(hargaKhususRekanan) || 0)
          : sellVal;

      const newProd: any = {
        kode: cleanKode,
        kategori: cleanKategori,
        nama: String(nama).trim(),
        satuan: String(satuan).trim(),
        hargaBeli: buyVal,
        hargaJual: sellVal,
        hargaKhususRekanan: rekananVal,
        status: 'AKTIF',
        tanpaStok: effectiveTanpaStok,
      };
      db.produk.push(newProd);

      const initialStokVal = effectiveTanpaStok ? 0 : Math.max(0, Number(stokAwal) || 0);
      const newStok: any = {
        kode: cleanKode,
        namaProduk: newProd.nama,
        satuan: newProd.satuan,
        kategori: cleanKategori,
        stok: initialStokVal,
        stokAwal: initialStokVal,
        keteranganStokAwal: initialStokVal > 0 ? 'Stok Awal saat pendaftaran master produk' : undefined,
        minimum: effectiveTanpaStok ? 0 : minimum !== undefined ? Math.max(0, Number(minimum) || 0) : 5,
        tanpaStok: effectiveTanpaStok,
        updateTerakhir: iso,
      };
      db.stokBarang.push(newStok);

      return { produk: newProd, stok: newStok };
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/produk/:kode', async (req, res) => {
  try {
    const { kode } = req.params;
    const {
      nama,
      kategori,
      deskripsiKategori,
      tanpaStok,
      tanpaStokKategori,
      satuan,
      hargaBeli,
      hargaJual,
      hargaKhususRekanan,
      status,
      minimum,
    } = req.body;
    const { iso, tanggal, jam } = getWIBDateTime();

    const updated = await dbManager.executeTransaction((db) => {
      const prod = db.produk.find((p) => p.kode === kode);
      if (!prod) throw new Error(`Produk dengan kode ${kode} tidak ditemukan`);

      if (nama) prod.nama = String(nama).trim();
      if (kategori && String(kategori).trim()) {
        const cleanKategori = normalizeKategoriName(kategori);
        const existingKat = (db.kategoriProduk || []).find(
          (k: any) => normalizeKategoriName(k.nama) === cleanKategori
        );
        const katTanpaStok =
          typeof tanpaStokKategori === 'boolean'
            ? tanpaStokKategori
            : existingKat === undefined && typeof tanpaStok === 'boolean'
            ? tanpaStok
            : undefined;
        prod.kategori = cleanKategori;
        ensureKategoriRegistered(
          db,
          cleanKategori,
          deskripsiKategori || (cleanKategori === 'ALAT' ? KATEGORI_ALAT_DEFAULT_DESC : undefined),
          katTanpaStok
        );
      }
      if (typeof tanpaStok === 'boolean') {
        prod.tanpaStok = tanpaStok;
      }
      if (satuan) prod.satuan = String(satuan).trim();
      if (hargaBeli !== undefined) prod.hargaBeli = Math.max(0, Number(hargaBeli) || 0);
      if (hargaJual !== undefined) prod.hargaJual = Math.max(0, Number(hargaJual) || 0);
      if (hargaKhususRekanan !== undefined) prod.hargaKhususRekanan = Math.max(0, Number(hargaKhususRekanan) || 0);
      if (status) prod.status = status;

      const isNonStok = isProdukTanpaStok(prod, db.kategoriProduk);

      // Sync name, unit, category & minimum to stokBarang (or create if missing)
      let stok = db.stokBarang.find((s) => s.kode === kode);
      if (stok) {
        stok.namaProduk = prod.nama;
        stok.satuan = prod.satuan;
        stok.kategori = prod.kategori;
        stok.tanpaStok = isNonStok;
        if (isNonStok) {
          stok.stok = 0;
          stok.minimum = 0;
        } else if (minimum !== undefined) {
          stok.minimum = Math.max(0, Number(minimum) || 0);
        }
        stok.updateTerakhir = iso;
      } else {
        stok = {
          kode: prod.kode,
          namaProduk: prod.nama,
          satuan: prod.satuan,
          kategori: prod.kategori,
          stok: 0,
          minimum: isNonStok
            ? 0
            : minimum !== undefined
            ? Math.max(0, Number(minimum) || 0)
            : 5,
          tanpaStok: isNonStok,
          updateTerakhir: iso,
        };
        db.stokBarang.push(stok);
      }

      db.auditLogs.unshift({
        id: `LOG-PRD-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Kasir & Gudang',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `PRD-${kode}`,
        detail: `Pembaruan data produk ${prod.nama} [${prod.kategori} · ${isNonStok ? 'Tanpa Stok' : 'Memerlukan Stok'}]: Harga Jual Rp ${(prod.hargaJual || 0).toLocaleString('id-ID')}, HPP Rp ${(prod.hargaBeli || 0).toLocaleString('id-ID')}`,
        nominal: prod.hargaJual || 0,
      });

      return { produk: prod, stok };
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Hapus Master Produk & Stok Toko
const handleDeleteProduk = async (req: any, res: any) => {
  try {
    const rawKode = req.params?.kode || req.body?.kode;
    const cleanKode = String(rawKode || '').trim().toUpperCase();
    if (!cleanKode) {
      return res.status(400).json({ success: false, message: 'Kode produk wajib diisi' });
    }

    const result = await dbManager.executeTransaction((db) => {
      const idxP = (db.produk || []).findIndex((p) => String(p.kode || '').trim().toUpperCase() === cleanKode);
      if (idxP === -1) {
        throw new Error(`Produk dengan kode "${cleanKode}" tidak ditemukan`);
      }
      const prod = db.produk[idxP];
      const prodNama = prod.nama;

      // Hapus dari daftar produk dan stok
      db.produk.splice(idxP, 1);
      const idxS = (db.stokBarang || []).findIndex((s) => String(s.kode || '').trim().toUpperCase() === cleanKode);
      if (idxS !== -1) {
        db.stokBarang.splice(idxS, 1);
      }

      // Catat ke deletedProdukKodes agar tidak pernah dibangkitkan ulang saat restart
      if (!Array.isArray(db.deletedProdukKodes)) {
        db.deletedProdukKodes = [];
      }
      if (!db.deletedProdukKodes.includes(cleanKode)) {
        db.deletedProdukKodes.push(cleanKode);
      }
      if (!db.deletedProdukKodes.includes(prodNama.trim().toUpperCase())) {
        db.deletedProdukKodes.push(prodNama.trim().toUpperCase());
      }

      const wib = getWIBDateTime();
      db.auditLogs.unshift({
        id: `LOG-PRD-DEL-${Date.now()}`,
        timestamp: wib.iso,
        tanggal: wib.tanggal,
        jam: wib.jam,
        user: 'KasirWap',
        jenisTransaksi: 'VOID',
        idTransaksi: `PRD-${cleanKode}`,
        detail: `Menghapus master produk & stok: "${prodNama}" (${cleanKode})`,
        nominal: 0,
      });

      return { kode: cleanKode, nama: prodNama };
    });

    res.json({ success: true, message: `Produk "${result.nama}" (${result.kode}) berhasil dihapus`, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
};

apiRouter.delete('/produk/:kode', handleDeleteProduk);
apiRouter.post('/produk/delete', handleDeleteProduk);

apiRouter.get('/stok', async (_req, res) => {
  try {
    let db = dbManager.get();
    if (needsTambangPulauKemuningProduk(db) || needsStokHasilBumiProduk(db)) {
      await dbManager.executeTransaction((txDb) => {
        ensureTambangPulauKemuningProduk(txDb);
        ensureStokHasilBumiProduk(txDb);
      });
      db = dbManager.get();
    }
    const prodMap = new Map((db.produk || []).map((p) => [p.kode, p]));
    const enriched = (db.stokBarang || []).map((s) => {
      const p = prodMap.get(s.kode);
      return {
        ...s,
        kategori: p?.kategori || s.kategori || 'LAINNYA',
        tanpaStok: isProdukTanpaStok(p || s, db.kategoriProduk),
      };
    });
    res.json({ success: true, data: enriched });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/stok/adjust', async (req, res) => {
  try {
    const { kode, penyesuaianQty, alasan } = req.body;
    const { tanggal, jam, iso } = getWIBDateTime();

    const result = await dbManager.executeTransaction((db) => {
      const stokItem = db.stokBarang.find((s) => s.kode === kode);
      if (!stokItem) throw new Error('Item stok tidak ditemukan');
      const prod = db.produk.find((p) => p.kode === kode);
      if (isProdukTanpaStok(prod || stokItem, db.kategoriProduk)) {
        throw new Error(
          `Item "${stokItem.namaProduk}" didefinisikan Tanpa Stok sehingga tidak menggunakan stok fisik gudang.`
        );
      }
      const qty = Number(penyesuaianQty);
      if (isNaN(qty)) throw new Error('Qty penyesuaian tidak valid');
      const stokSebelum = Number(stokItem.stok) || 0;
      stokItem.stok = Math.round((stokSebelum + qty) * 10000) / 10000;
      stokItem.updateTerakhir = iso;

      db.auditLogs.unshift({
        id: `LOG-STOK-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Gudang Kasir',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `ADJ-${kode}`,
        detail: `Penyesuaian stok ${stokItem.namaProduk}: ${stokSebelum} -> ${stokItem.stok} (${qty > 0 ? '+' : ''}${qty}). Alasan: ${alasan || 'Koreksi fisik'}`,
        nominal: 0,
      });

      return stokItem;
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Audit Stok Barang Toko (Traceability Kulakan -> Opname -> Penjualan -> Stok Riil)
apiRouter.get('/stok/audit', (req, res) => {
  try {
    const tanggalDari = req.query.tanggalDari ? String(req.query.tanggalDari) : undefined;
    const tanggalSampai = req.query.tanggalSampai ? String(req.query.tanggalSampai) : undefined;
    const data = TransactionService.getAuditStokBarang({ tanggalDari, tanggalSampai });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Gagal memuat data audit stok barang' });
  }
});

apiRouter.post('/stok/audit/stok-awal', async (req, res) => {
  try {
    const data = await TransactionService.updateStokAwalAudit(req.body);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memperbarui stok awal audit' });
  }
});

apiRouter.post('/stok/audit/opname', async (req, res) => {
  try {
    const data = await TransactionService.applyOpnameAuditStok(req.body);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal menyimpan hasil audit / opname stok riil' });
  }
});

// ==========================================
// STOK HASIL BUMI
// ==========================================
apiRouter.get('/stok-hasil-bumi', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: db.stokHasilBumi });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/stok-hasil-bumi', async (req, res) => {
  try {
    const { kode, nama, satuan, hargaBeliStandar, isBelumPutusHarga } = req.body;
    if (!nama || !String(nama).trim()) {
      return res.status(400).json({ success: false, message: 'Nama barang hasil bumi wajib diisi' });
    }
    const { iso, tanggal, jam } = getWIBDateTime();
    const created = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.stokHasilBumi)) db.stokHasilBumi = [];
      const cleanNama = String(nama).trim();

      if (db.stokHasilBumi.some((h) => h.nama.trim().toUpperCase() === cleanNama.toUpperCase())) {
        throw new Error(`Barang hasil bumi "${cleanNama}" sudah terdaftar di sistem`);
      }

      let cleanKode = kode ? String(kode).trim().toUpperCase() : '';
      if (!cleanKode) {
        let maxNum = 8;
        for (const h of db.stokHasilBumi) {
          const match = /^HB-(\d+)$/i.exec(h.kode || '');
          if (match) {
            const num = parseInt(match[1], 10);
            if (!Number.isNaN(num) && num > maxNum) maxNum = num;
          }
        }
        let nextNum = maxNum + 1;
        cleanKode = `HB-${String(nextNum).padStart(2, '0')}`;
        while (db.stokHasilBumi.some((h) => h.kode.toUpperCase() === cleanKode)) {
          nextNum += 1;
          cleanKode = `HB-${String(nextNum).padStart(2, '0')}`;
        }
      } else if (db.stokHasilBumi.some((h) => h.kode.toUpperCase() === cleanKode)) {
        throw new Error(`Komoditas dengan kode ${cleanKode} sudah terdaftar`);
      }

      const newKomoditas = {
        kode: cleanKode,
        nama: cleanNama,
        satuan: String(satuan || 'Kg').trim(),
        stok: 0,
        hargaBeliStandar: Math.max(0, Number(hargaBeliStandar) || 0),
        isBelumPutusHarga: Boolean(isBelumPutusHarga),
        updateTerakhir: iso,
      };
      db.stokHasilBumi.push(newKomoditas);

      if (Array.isArray(db.deletedHasilBumiKodes) && db.deletedHasilBumiKodes.length > 0) {
        const activeKeys = new Set([cleanKode.toUpperCase(), cleanNama.toUpperCase()]);
        db.deletedHasilBumiKodes = db.deletedHasilBumiKodes.filter(
          (k) => !activeKeys.has(String(k || '').trim().toUpperCase())
        );
      }

      db.auditLogs.unshift({
        id: `LOG-HB-ADD-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Kasir Hasil Bumi',
        jenisTransaksi: 'CREATE',
        idTransaksi: cleanKode,
        detail: `Tambah Barang Hasil Bumi Baru: ${cleanNama} (${cleanKode}) — Satuan ${newKomoditas.satuan}, Harga Standar Rp ${newKomoditas.hargaBeliStandar.toLocaleString('id-ID')}/${newKomoditas.satuan}`,
        nominal: newKomoditas.hargaBeliStandar,
      });

      return newKomoditas;
    });
    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

const handleDeleteKomoditasHasilBumi = async (rawKode: string) => {
  const cleanKode = String(rawKode || '').trim();
  if (!cleanKode) {
    throw new Error('Kode komoditas hasil bumi wajib diisi');
  }
  const { iso, tanggal, jam } = getWIBDateTime();
  return await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.stokHasilBumi)) db.stokHasilBumi = [];
    const idx = db.stokHasilBumi.findIndex(
      (h) => h.kode.toUpperCase() === cleanKode.toUpperCase()
    );
    if (idx === -1) {
      throw new Error(`Komoditas Hasil Bumi dengan kode "${cleanKode}" tidak ditemukan`);
    }
    const [removed] = db.stokHasilBumi.splice(idx, 1);

    if (!Array.isArray(db.deletedHasilBumiKodes)) db.deletedHasilBumiKodes = [];
    for (const marker of [removed.kode.toUpperCase(), removed.nama.trim().toUpperCase()]) {
      if (marker && !db.deletedHasilBumiKodes.includes(marker)) {
        db.deletedHasilBumiKodes.push(marker);
      }
    }

    db.auditLogs.unshift({
      id: `LOG-HB-DEL-${Date.now()}`,
      timestamp: iso,
      tanggal,
      jam,
      user: 'Admin Gudang',
      jenisTransaksi: 'VOID',
      idTransaksi: removed.kode,
      detail: `Hapus Master Hasil Bumi Tidak Berjalan: ${removed.nama} (${removed.kode}) — Sisa stok tercatat saat dihapus: ${(removed.stok || 0).toLocaleString('id-ID')} ${removed.satuan || 'Kg'} (histori transaksi lama tetap aman)`,
      nominal: 0,
    });

    return removed;
  });
};

apiRouter.post('/stok-hasil-bumi/delete', async (req, res) => {
  try {
    const deleted = await handleDeleteKomoditasHasilBumi(req.body?.kode);
    res.json({ success: true, data: { deleted } });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/stok-hasil-bumi/:kode', async (req, res) => {
  try {
    const deleted = await handleDeleteKomoditasHasilBumi(req.params.kode);
    res.json({ success: true, data: { deleted } });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/stok-hasil-bumi/:kode/harga', async (req, res) => {
  try {
    const { kode } = req.params;
    const { hargaBeliStandar } = req.body;
    const { iso, tanggal, jam } = getWIBDateTime();

    const updated = await dbManager.executeTransaction((db) => {
      const hb = (db.stokHasilBumi || []).find((h) => h.kode === kode);
      if (!hb) throw new Error(`Komoditas dengan kode ${kode} tidak ditemukan`);
      hb.hargaBeliStandar = Math.max(0, Number(hargaBeliStandar) || 0);
      hb.updateTerakhir = iso;

      db.auditLogs.unshift({
        id: `LOG-HB-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Kasir Hasil Bumi',
        jenisTransaksi: 'UPDATE',
        idTransaksi: `HB-${kode}`,
        detail: `Pembaruan harga standar hasil bumi ${hb.nama} menjadi Rp ${hb.hargaBeliStandar.toLocaleString('id-ID')}/${hb.satuan}`,
        nominal: hb.hargaBeliStandar,
      });

      return hb;
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Penyesuaian Saldo Awal & Rekap Manual Pembelian Lalu untuk Hasil Bumi
apiRouter.post('/stok-hasil-bumi/saldo-awal', async (req, res) => {
  try {
    const { kode, stokAwal, rataRataModalAwal, modalAwalTotal, keterangan, tanggalStokAwal, items } = req.body;
    const { iso, tanggal, jam } = getWIBDateTime();

    const result = await dbManager.executeTransaction((db) => {
      const listToUpdate: Array<{
        kode: string;
        stokAwal: number;
        rataRataModalAwal: number;
        modalAwalTotal?: number;
        keterangan?: string;
        tanggalStokAwal?: string;
      }> = Array.isArray(items)
        ? items
        : [{ kode, stokAwal, rataRataModalAwal, modalAwalTotal, keterangan, tanggalStokAwal }];

      const updatedResults: any[] = [];

      for (const item of listToUpdate) {
        if (!item.kode) continue;
        const hb = db.stokHasilBumi.find((h) => h.kode === item.kode);
        if (!hb) {
          throw new Error(`Komoditas dengan kode ${item.kode} tidak ditemukan`);
        }

        const validStokAwal = Math.max(0, Number(item.stokAwal) || 0);
        const validRataRata = Math.max(0, Number(item.rataRataModalAwal) || 0);
        const validModalTotal =
          Number(item.modalAwalTotal) > 0
            ? Number(item.modalAwalTotal)
            : Math.round(validStokAwal * validRataRata);

        // Hitung total pembelian fisik & penjualan keluar berjalan di aplikasi
        const pembelianBerjalanKg = db.pembelianHasilBumi
          .filter((p) => p.komoditasKode === item.kode && TransactionService.isPhysicalPembelianHasilBumi(p))
          .reduce((sum, p) => sum + (p.beratBersih || 0), 0);

        const penjualanBerjalanKg = (db.penjualanHasilBumi || [])
          .filter((j) => j.komoditasKode === item.kode)
          .reduce((sum, j) => sum + (j.beratBersih || 0), 0);

        // Update saldo awal dan akumulasi modal lama
        const rawTglStokAwal = item.tanggalStokAwal || tanggalStokAwal;
        const resolvedTglStokAwal = rawTglStokAwal
          ? normalizeDateToDmy(String(rawTglStokAwal), tanggal)
          : `${tanggal} ${jam}`;

        hb.stokAwal = validStokAwal;
        hb.rataRataModalAwal = validRataRata;
        hb.modalAwalTotal = validModalTotal;
        hb.keteranganStokAwal = item.keterangan?.trim() || 'Rekap stok manual lama sebelum aplikasi';
        hb.tanggalInputStokAwal = resolvedTglStokAwal;

        // Hitung stok ready & rata-rata modal berjalan menggunakan siklus muat moving average
        const movingAvg = calculateHbMovingAverage(hb, db.pembelianHasilBumi, db.penjualanHasilBumi);
        hb.stok = movingAvg.stokReadyKg;
        if (movingAvg.rataRataModalTerkini > 0) {
          hb.hargaBeliStandar = movingAvg.rataRataModalTerkini;
        }
        hb.updateTerakhir = iso;

        db.auditLogs.unshift({
          id: `AUDIT-${Date.now().toString().slice(-6)}`,
          timestamp: iso,
          tanggal,
          jam,
          user: 'Admin Gudang',
          jenisTransaksi: 'UPDATE',
          idTransaksi: hb.kode,
          detail: `Input Rekap Manual Lalu: Stok Awal ${validStokAwal} Kg @ Rp ${validRataRata.toLocaleString('id-ID')}/Kg untuk ${hb.nama}`,
          nominal: validModalTotal,
        });

        updatedResults.push(hb);
      }

      return updatedResults;
    });

    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// TRANSAKSI KASIR
// ==========================================
apiRouter.post('/transaksi/penjualan', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'penjualan');
    const record = await TransactionService.processPenjualan(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/penjualan', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.penjualan) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Pembelian Barang Dagang (Kulakan Beras & Stok Toko)
apiRouter.post('/transaksi/pembelian-barang', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'pembelian_barang');
    const record = await TransactionService.processPembelianBarang(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/pembelian-barang', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.pembelianBarang) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/pembelian-barang/:noPembelian', async (req, res) => {
  try {
    const { noPembelian } = req.params;
    const result = await TransactionService.deletePembelianBarang(noPembelian);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Laporan Laba Rugi Per Divisi & Referensi Produk
apiRouter.get('/laporan/laba-rugi-divisi', (_req, res) => {
  try {
    const summary = TransactionService.getLabaRugiDivisiSummary();
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/laporan/laba-rugi-produk', (_req, res) => {
  try {
    const summary = TransactionService.getLabaRugiSummary();
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/pembelian-hasil-bumi', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'pembelian_hb');
    const record = await TransactionService.processPembelianHasilBumi(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/pembelian-hasil-bumi', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.pembelianHasilBumi) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/pembelian-hasil-bumi/putus-harga', async (req, res) => {
  try {
    const record = await TransactionService.putusHargaHasilBumi(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/pembelian-hasil-bumi/batch', async (req, res) => {
  try {
    const result = await TransactionService.processBatchPembelianHasilBumi(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/pembelian-hasil-bumi/delete', async (req, res) => {
  try {
    const noPembelian = req.body?.noPembelian || req.body?.id;
    const result = await TransactionService.deletePembelianHasilBumi(String(noPembelian || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/pembelian-hasil-bumi/:noPembelian', async (req, res) => {
  try {
    const result = await TransactionService.deletePembelianHasilBumi(req.params.noPembelian);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekening/reset-saldo-awal-kasir', async (req, res) => {
  try {
    const resetOpname = req.body?.resetOpname !== false;
    const result = await TransactionService.resetSaldoAwalKasirKeNol({ resetOpname });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Pembukuan NOTA SILANG (Mitra Ambil Barang di Anak Perusahaan misal DP Parabot, PT Sebagai Perantara)
apiRouter.get('/transaksi/nota-silang', (_req, res) => {
  try {
    const list = TransactionService.getNotaSilangList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/nota-silang', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'nota_silang');
    const result = await TransactionService.processNotaSilang(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/nota-silang/:noNotaSilang', async (req, res) => {
  try {
    const result = await TransactionService.deleteNotaSilang(req.params.noNotaSilang);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Konfigurasi Daftar Anggota Mitra Proyek Bersama Tambang Pulau Kemuning
apiRouter.get('/nota-silang/tambang-config', (_req, res) => {
  try {
    const db = dbManager.get();
    const cfg = db.tambangProyekConfig;
    res.json({
      success: true,
      data: {
        idMitraTambang: cfg?.idMitraTambang || 'MTR-274657',
        namaProyek: cfg?.namaProyek || 'Proyek Bersama Tambang Pulau Kemuning',
        anggotaMitraIds: Array.isArray(cfg?.anggotaMitraIds) ? cfg.anggotaMitraIds : [],
        updatedAt: cfg?.updatedAt || '',
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.put('/nota-silang/tambang-config', async (req, res) => {
  try {
    const body = req.body || {};
    const saved = await dbManager.executeTransaction((db) => {
      const idMitraTambang =
        String(body.idMitraTambang || db.tambangProyekConfig?.idMitraTambang || 'MTR-274657').trim() ||
        'MTR-274657';
      const namaProyek =
        String(
          body.namaProyek ||
            db.tambangProyekConfig?.namaProyek ||
            'Proyek Bersama Tambang Pulau Kemuning'
        ).trim() || 'Proyek Bersama Tambang Pulau Kemuning';
      const rawIds = Array.isArray(body.anggotaMitraIds) ? body.anggotaMitraIds : [];
      const validSet = new Set(db.mitra.map((m) => m.id));
      const anggotaMitraIds = Array.from(
        new Set(
          rawIds
            .map((x: unknown) => String(x || '').trim())
            .filter((id: string) => Boolean(id) && id !== idMitraTambang && validSet.has(id))
        )
      ) as string[];
      const updatedAt = new Date().toISOString();
      db.tambangProyekConfig = {
        idMitraTambang,
        namaProyek,
        anggotaMitraIds,
        updatedAt,
      };
      return db.tambangProyekConfig;
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// =========================================================================
// AUTO-SYNC 4 MASTER PRODUK MATERIAL PULAU KEMUNING (STOK PENJUALAN)
// =========================================================================
const TAMBANG_PKM_MATERIAL_PRODUCTS = [
  {
    jenis: 'KORAL' as const,
    kode: 'PRD-PKM-KORAL',
    nama: 'KORAL PULAU KEMUNING',
    satuan: 'RIT L300',
    kategori: 'MATERIAL',
  },
  {
    jenis: 'PASIR' as const,
    kode: 'PRD-PKM-PASIR',
    nama: 'PASIR PULAU KEMUNING',
    satuan: 'RIT L300',
    kategori: 'MATERIAL',
  },
  {
    jenis: 'SPLIT' as const,
    kode: 'PRD-PKM-SPLIT',
    nama: 'SPLIT PULAU KEMUNING',
    satuan: 'RIT L300',
    kategori: 'MATERIAL',
  },
  {
    jenis: 'BATU' as const,
    kode: 'PRD-PKM-BATU',
    nama: 'BATU PULAU KEMUNING',
    satuan: 'RIT L300',
    kategori: 'MATERIAL',
  },
];

function findTambangPkmProduct(
  list: Array<{ kode?: string; nama?: string }>,
  def: (typeof TAMBANG_PKM_MATERIAL_PRODUCTS)[number]
) {
  return list.find(
    (p) =>
      String(p.kode || '').trim().toUpperCase() === def.kode ||
      String(p.nama || '').trim().toUpperCase() === def.nama
  );
}

function isOldKubikUnit(satuan?: string): boolean {
  const s = String(satuan || '').trim().toUpperCase();
  return !s || s === 'METER KUBIK' || s === 'M3' || s === 'M³';
}

function needsTambangPulauKemuningProduk(db: ReturnType<typeof dbManager.get>): boolean {
  const prods = Array.isArray(db.produk) ? db.produk : [];
  const stoks = Array.isArray(db.stokBarang) ? db.stokBarang : [];
  const needsProdOrStok = TAMBANG_PKM_MATERIAL_PRODUCTS.some((def) => {
    const prod = findTambangPkmProduct(prods, def) as any;
    if (!prod) return true;
    if (isOldKubikUnit(prod.satuan)) return true;
    const kode = String(prod.kode || def.kode).trim().toUpperCase();
    const st = stoks.find((s) => String(s.kode || '').trim().toUpperCase() === kode);
    if (!st) return true;
    if (isOldKubikUnit(st.satuan)) return true;
    return false;
  });
  if (needsProdOrStok) return true;
  return (Array.isArray(db.gajiHarianTambang) ? db.gajiHarianTambang : []).some(
    (g) => g.kodeProdukMaterial && /^PRD-PKM-/i.test(g.kodeProdukMaterial) && isOldKubikUnit(g.satuanMaterial)
  );
}

function ensureTambangPulauKemuningProduk(db: ReturnType<typeof dbManager.get>): boolean {
  if (!Array.isArray(db.produk)) db.produk = [];
  if (!Array.isArray(db.stokBarang)) db.stokBarang = [];
  const { iso } = getWIBDateTime();
  let changed = false;

  for (const def of TAMBANG_PKM_MATERIAL_PRODUCTS) {
    let prod = findTambangPkmProduct(db.produk, def) as any;
    if (!prod) {
      prod = {
        kode: def.kode,
        kategori: def.kategori,
        nama: def.nama,
        satuan: def.satuan,
        hargaBeli: 0,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        status: 'AKTIF',
        tanpaStok: false,
      };
      db.produk.push(prod);
      changed = true;
    } else if (isOldKubikUnit(prod.satuan)) {
      prod.satuan = def.satuan;
      changed = true;
    }

    const cleanKode = String(prod.kode || def.kode).trim().toUpperCase();
    const existingStok = db.stokBarang.find(
      (s) => String(s.kode || '').trim().toUpperCase() === cleanKode
    );
    if (!existingStok) {
      db.stokBarang.push({
        kode: prod.kode,
        namaProduk: prod.nama,
        satuan: prod.satuan || def.satuan,
        kategori: prod.kategori || def.kategori,
        stok: 0,
        stokAwal: 0,
        minimum: 0,
        tanpaStok: false,
        updateTerakhir: iso,
      } as any);
      changed = true;
    } else if (isOldKubikUnit(existingStok.satuan)) {
      existingStok.satuan = def.satuan;
      existingStok.updateTerakhir = iso;
      changed = true;
    }
  }

  // Perbarui catatan gaji harian tambang lama yang masih menyimpan label METER KUBIK
  if (Array.isArray(db.gajiHarianTambang)) {
    for (const g of db.gajiHarianTambang) {
      if (g.kodeProdukMaterial && /^PRD-PKM-/i.test(g.kodeProdukMaterial) && isOldKubikUnit(g.satuanMaterial)) {
        g.satuanMaterial = 'RIT L300';
        changed = true;
      }
    }
  }
  return changed;
}

// =========================================================================
// AUTO-SYNC STOK HASIL BUMI -> MASTER PRODUK (PENJUALAN ECERAN / NON-BUYER)
// =========================================================================
function isSellableStokHasilBumi(hb: any): boolean {
  if (!hb) return false;
  if (hb.isBelumPutusHarga) return false;
  const kode = String(hb.kode || '').trim().toUpperCase();
  const nama = String(hb.nama || '').trim().toUpperCase();
  if (!kode || !nama) return false;
  if (
    kode === 'PINJAMAN_DANA' ||
    kode === 'TITIP_DANA' ||
    kode === 'NOTA_SILANG' ||
    kode === 'HB-08' && nama.includes('TITIP')
  ) {
    return false;
  }
  return true;
}

function getStokHbProdukKode(hbKode: string): string {
  return `PRD-HB-${String(hbKode || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()}`;
}

function needsStokHasilBumiProduk(db: ReturnType<typeof dbManager.get>): boolean {
  const hbList = (Array.isArray(db.stokHasilBumi) ? db.stokHasilBumi : []).filter(isSellableStokHasilBumi);
  if (hbList.length === 0) return false;
  const prods = Array.isArray(db.produk) ? db.produk : [];
  const stoks = Array.isArray(db.stokBarang) ? db.stokBarang : [];
  return hbList.some((hb) => {
    const hbKode = String(hb.kode || '').trim().toUpperCase();
    const expectedKode = getStokHbProdukKode(hbKode);
    const existing = prods.find(
      (p: any) =>
        String(p.kode || '').trim().toUpperCase() === expectedKode ||
        (String(p.kategori || '').trim().toUpperCase() === 'HASIL BUMI' &&
          String(p.sumberStokHasilBumiKode || '').trim().toUpperCase() === hbKode)
    ) as any;
    if (!existing) return true;
    const stokRow = stoks.find(
      (s: any) => String(s.kode || '').trim().toUpperCase() === String(existing.kode || expectedKode).trim().toUpperCase()
    );
    if (!stokRow) return true;
    if (!existing.tanpaStok || String(existing.sumberStokHasilBumiKode || '').toUpperCase() !== hbKode) return true;
    return false;
  });
}

function ensureStokHasilBumiProduk(db: ReturnType<typeof dbManager.get>): boolean {
  const hbList = (Array.isArray(db.stokHasilBumi) ? db.stokHasilBumi : []).filter(isSellableStokHasilBumi);
  if (hbList.length === 0) return false;
  if (!Array.isArray(db.produk)) db.produk = [];
  if (!Array.isArray(db.stokBarang)) db.stokBarang = [];
  const { iso } = getWIBDateTime();
  let changed = false;

  for (const hb of hbList) {
    const hbKode = String(hb.kode || '').trim().toUpperCase();
    const expectedKode = getStokHbProdukKode(hbKode);
    const modalStandar = Math.max(0, Math.round(Number(hb.hargaBeliStandar) || 0));

    let prod = db.produk.find(
      (p: any) =>
        String(p.kode || '').trim().toUpperCase() === expectedKode ||
        (String(p.kategori || '').trim().toUpperCase() === 'HASIL BUMI' &&
          String(p.sumberStokHasilBumiKode || '').trim().toUpperCase() === hbKode)
    ) as any;

    if (!prod) {
      prod = {
        kode: expectedKode,
        kategori: 'HASIL BUMI',
        nama: String(hb.nama || hbKode).trim(),
        satuan: 'Kg',
        hargaBeli: modalStandar,
        hargaJual: 0,
        hargaKhususRekanan: 0,
        status: 'AKTIF',
        tanpaStok: true,
        sumberStokHasilBumiKode: hbKode,
      };
      db.produk.push(prod);
      changed = true;
    } else {
      if (!prod.tanpaStok) {
        prod.tanpaStok = true;
        changed = true;
      }
      if (String(prod.sumberStokHasilBumiKode || '').trim().toUpperCase() !== hbKode) {
        prod.sumberStokHasilBumiKode = hbKode;
        changed = true;
      }
    }

    const cleanKode = String(prod.kode || expectedKode).trim().toUpperCase();
    const existingStok = db.stokBarang.find(
      (s: any) => String(s.kode || '').trim().toUpperCase() === cleanKode
    ) as any;
    if (!existingStok) {
      db.stokBarang.push({
        kode: prod.kode,
        namaProduk: prod.nama,
        satuan: prod.satuan || 'Kg',
        kategori: prod.kategori || 'HASIL BUMI',
        stok: 0,
        stokAwal: 0,
        minimum: 0,
        tanpaStok: true,
        sumberStokHasilBumiKode: hbKode,
        updateTerakhir: iso,
      } as any);
      changed = true;
    } else if (!existingStok.tanpaStok) {
      existingStok.tanpaStok = true;
      existingStok.sumberStokHasilBumiKode = hbKode;
      existingStok.updateTerakhir = iso;
      changed = true;
    }
  }
  return changed;
}

// =========================================================================
// KARYAWAN & GAJI HARIAN KHUSUS TAMBANG (Gaji terpisah dari PT; Kasbon & RK gabung di Mitra)
// =========================================================================
function syncKaryawanTambangToMitra(db: ReturnType<typeof dbManager.get>): boolean {
  if (!Array.isArray(db.karyawanTambang) || db.karyawanTambang.length === 0) return false;
  if (!Array.isArray(db.mitra)) db.mitra = [];
  let changed = false;

  const existingCodes = new Set(db.mitra.map((m) => String(m.kode || '').toUpperCase()));
  let nextSeq = 1;
  const allocKode = (): string => {
    while (existingCodes.has(`KTMB${String(nextSeq).padStart(2, '0')}`)) {
      nextSeq += 1;
    }
    const kode = `KTMB${String(nextSeq).padStart(2, '0')}`;
    existingCodes.add(kode);
    nextSeq += 1;
    return kode;
  };

  for (const kt of db.karyawanTambang) {
    if (!kt || !kt.id) continue;
    const expectedMitraId = kt.idMitraLink || `MTR-${kt.id}`;
    let mtr = db.mitra.find((m) => m.id === expectedMitraId);
    const catatanText = `Karyawan Khusus Tambang: ${kt.jabatan || 'Pekerja Tambang'} (Gaji harian terpisah di menu Proyek Tambang)`;

    if (!mtr) {
      const kode = kt.kodeMitraLink && !existingCodes.has(kt.kodeMitraLink.toUpperCase())
        ? kt.kodeMitraLink
        : allocKode();
      existingCodes.add(kode.toUpperCase());
      mtr = {
        id: expectedMitraId,
        kode,
        nama: kt.nama,
        role: 'KARYAWAN',
        telepon: kt.noHp || '-',
        alamat: kt.alamat || '-',
        status: kt.status || 'AKTIF',
        isKaryawan: true,
        catatan: catatanText,
      };
      db.mitra.push(mtr);
      kt.idMitraLink = mtr.id;
      kt.kodeMitraLink = mtr.kode;
      changed = true;
    } else {
      if (kt.idMitraLink !== mtr.id) {
        kt.idMitraLink = mtr.id;
        changed = true;
      }
      if (kt.kodeMitraLink !== mtr.kode) {
        kt.kodeMitraLink = mtr.kode;
        changed = true;
      }
      if (mtr.nama !== kt.nama) {
        mtr.nama = kt.nama;
        changed = true;
      }
      if (mtr.role !== 'KARYAWAN' || !mtr.isKaryawan) {
        mtr.role = 'KARYAWAN';
        mtr.isKaryawan = true;
        changed = true;
      }
      const nextTel = kt.noHp || '-';
      if (mtr.telepon !== nextTel) {
        mtr.telepon = nextTel;
        changed = true;
      }
      const nextAlamat = kt.alamat || '-';
      if (mtr.alamat !== nextAlamat) {
        mtr.alamat = nextAlamat;
        changed = true;
      }
      if (mtr.status !== (kt.status || 'AKTIF')) {
        mtr.status = kt.status || 'AKTIF';
        changed = true;
      }
      if (!mtr.catatan || !mtr.catatan.includes('Karyawan Khusus Tambang')) {
        mtr.catatan = catatanText;
        changed = true;
      }
    }
  }
  return changed;
}

apiRouter.get('/tambang/karyawan', async (_req, res) => {
  try {
    const db = dbManager.get();
    const list = Array.isArray(db.karyawanTambang) ? db.karyawanTambang : [];
    const needsSync = list.some(
      (kt) => !kt.idMitraLink || !db.mitra.some((m) => m.id === kt.idMitraLink)
    );
    if (needsSync) {
      const synced = await dbManager.executeTransaction((txDb) => {
        syncKaryawanTambangToMitra(txDb);
        return Array.isArray(txDb.karyawanTambang) ? txDb.karyawanTambang : [];
      });
      return res.json({ success: true, data: synced });
    }
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/karyawan', async (req, res) => {
  try {
    const body = req.body || {};
    const nama = String(body.nama || '').trim();
    if (!nama) {
      return res.status(400).json({ success: false, message: 'Nama karyawan tambang wajib diisi' });
    }
    const saved = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
      const nowIso = new Date().toISOString();
      const tipeGaji: 'RIT' | 'HARIAN' = body.tipeGaji === 'HARIAN' ? 'HARIAN' : 'RIT';
      const defaultJabatan = tipeGaji === 'HARIAN' ? 'Kuli Tambang' : 'Sopir L300';
      const item: any = {
        id: `KTMB-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        nama: nama.toUpperCase(),
        jabatan: String(body.jabatan || defaultJabatan).trim() || defaultJabatan,
        tipeGaji,
        upahHarianDefault: Math.max(0, Math.round(Number(body.upahHarianDefault) || 0)),
        noHp: String(body.noHp || '').trim() || undefined,
        alamat: String(body.alamat || '').trim() || undefined,
        status: (body.status === 'NONAKTIF' ? 'NONAKTIF' : 'AKTIF') as 'AKTIF' | 'NONAKTIF',
        keterangan: String(body.keterangan || '').trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.karyawanTambang.unshift(item);
      // Otomatis buatkan akun Mitra (role KARYAWAN, tanpa masuk payroll PT) agar muncul di Kasbon & Nota Lalu + RK Mitra
      syncKaryawanTambangToMitra(db);
      return item;
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/tambang/karyawan/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const body = req.body || {};
    const saved = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
      const idx = db.karyawanTambang.findIndex((k) => k.id === id);
      if (idx === -1) throw new Error('Data karyawan tambang tidak ditemukan');
      const cur = db.karyawanTambang[idx];
      const nextNama =
        body.nama !== undefined ? String(body.nama || '').trim().toUpperCase() : cur.nama;
      if (!nextNama) throw new Error('Nama karyawan tambang wajib diisi');
      const nextTipeGaji: 'RIT' | 'HARIAN' =
        body.tipeGaji === 'HARIAN'
          ? 'HARIAN'
          : body.tipeGaji === 'RIT'
          ? 'RIT'
          : cur.tipeGaji === 'HARIAN'
          ? 'HARIAN'
          : 'RIT';
      const updated = {
        ...cur,
        nama: nextNama,
        jabatan:
          body.jabatan !== undefined
            ? String(body.jabatan || '').trim() || (nextTipeGaji === 'HARIAN' ? 'Kuli Tambang' : 'Sopir L300')
            : cur.jabatan,
        tipeGaji: nextTipeGaji,
        upahHarianDefault:
          body.upahHarianDefault !== undefined
            ? Math.max(0, Math.round(Number(body.upahHarianDefault) || 0))
            : cur.upahHarianDefault,
        noHp: body.noHp !== undefined ? String(body.noHp || '').trim() || undefined : cur.noHp,
        alamat:
          body.alamat !== undefined ? String(body.alamat || '').trim() || undefined : cur.alamat,
        status: (
          body.status === 'NONAKTIF'
            ? 'NONAKTIF'
            : body.status === 'AKTIF'
            ? 'AKTIF'
            : cur.status
        ) as 'AKTIF' | 'NONAKTIF',
        keterangan:
          body.keterangan !== undefined
            ? String(body.keterangan || '').trim() || undefined
            : cur.keterangan,
        updatedAt: new Date().toISOString(),
      };
      db.karyawanTambang[idx] = updated;
      // Sync perubahan nama/alamat/noHp/status ke akun Mitra & Rekening Koran utama
      syncKaryawanTambangToMitra(db);
      // Keep display name in sync on wage records & mutasi rekening koran for this worker
      if (Array.isArray(db.gajiHarianTambang) && nextNama !== cur.nama) {
        for (const gh of db.gajiHarianTambang) {
          if (gh.idKaryawanTambang === id) {
            gh.namaKaryawanTambang = nextNama;
            gh.updatedAt = updated.updatedAt;
          }
        }
      }
      if (Array.isArray(db.mutasiKaryawanTambang) && nextNama !== cur.nama) {
        for (const m of db.mutasiKaryawanTambang) {
          if (m.idKaryawanTambang === id) {
            m.namaKaryawanTambang = nextNama;
            m.updatedAt = updated.updatedAt;
          }
        }
      }
      return updated;
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/tambang/karyawan/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
      const idx = db.karyawanTambang.findIndex((k) => k.id === id);
      if (idx === -1) throw new Error('Data karyawan tambang tidak ditemukan');
      const cur = db.karyawanTambang[idx];
      const hasWages = (db.gajiHarianTambang || []).some((g) => g.idKaryawanTambang === id);
      const hasMutasi = (db.mutasiKaryawanTambang || []).some((m) => m.idKaryawanTambang === id);
      if (hasWages || hasMutasi) {
        throw new Error(
          'Karyawan ini masih memiliki riwayat gaji harian atau kasbon. Nonaktifkan saja atau hapus riwayatnya terlebih dahulu.'
        );
      }
      const linkedMitraId = cur.idMitraLink || `MTR-${id}`;
      const hasMitraTx =
        (db.kasbonUang || []).some((x) => x.idMitra === linkedMitraId) ||
        (db.bayarBon || []).some((x) => x.idMitra === linkedMitraId) ||
        (db.penjualan || []).some((x) => x.idMitra === linkedMitraId) ||
        (db.pembelianHasilBumi || []).some((x) => x.idMitra === linkedMitraId);
      if (hasMitraTx) {
        throw new Error(
          'Akun Rekening Koran / Kasbon karyawan ini sudah memiliki transaksi di menu Kasbon & Nota Lalu. Nonaktifkan saja agar riwayat tetap aman.'
        );
      }
      db.karyawanTambang.splice(idx, 1);
      // Hapus juga akun mitra terkait yang belum pernah dipakai transaksi
      db.mitra = db.mitra.filter((m) => m.id !== linkedMitraId);
      if (!Array.isArray(db.deletedTransactionIds)) db.deletedTransactionIds = [];
      if (!db.deletedTransactionIds.includes(id)) db.deletedTransactionIds.push(id);
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/tambang/gaji-harian', (_req, res) => {
  try {
    const db = dbManager.get();
    const list = Array.isArray(db.gajiHarianTambang) ? db.gajiHarianTambang : [];
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

const getTambangProyekMitraInfo = (db: any): { idMitra: string; namaMitra: string } => {
  const targetId =
    String(db.tambangProyekConfig?.idMitraTambang || 'MTR-274657').trim() || 'MTR-274657';
  const found = (db.mitra || []).find(
    (m: any) =>
      m.id === targetId ||
      String(m.nama || '').trim().toUpperCase() === 'TAMBANG PULAU KEMUNING'
  );
  return {
    idMitra: found?.id || targetId,
    namaMitra: found?.nama || 'TAMBANG PULAU KEMUNING',
  };
};

const formatGajiTambangSummaryLine = (entries: any[]): string => {
  const sorted = [...entries].sort((a, b) =>
    String(a.tanggal || '').localeCompare(String(b.tanggal || ''))
  );
  const first = sorted[0] || {};
  const workerName = String(first.namaKaryawanTambang || 'Karyawan Tambang');
  const isHarian = first.tipeGaji === 'HARIAN';
  const totalUnit = sorted.reduce(
    (s, x) =>
      s +
      (x.tipeGaji === 'HARIAN'
        ? Number(x.jumlahHari) > 0
          ? Number(x.jumlahHari)
          : 1
        : Number(x.jumlahRit) || Number(x.qtyMaterial) || 1),
    0
  );
  const unitLabel = isHarian ? 'hari' : 'rit';
  const dates = Array.from(new Set(sorted.map((x) => String(x.tanggal || '').trim()).filter(Boolean))).join(', ');
  const tarifSet = new Set(sorted.map((x) => Math.max(0, Number(x.tarifHarian) || 0)));
  const tarifTxt =
    tarifSet.size === 1
      ? ` × Rp ${Array.from(tarifSet)[0].toLocaleString('id-ID')}`
      : '';
  return `Pembayaran Gaji ${isHarian ? 'Kuli Tambang' : 'Karyawan Tambang'}: ${workerName} (${dates} — ${totalUnit} ${unitLabel}${tarifTxt})`;
};

const createKasbonTambangForPaidEntries = (
  db: any,
  opts: {
    entries: any[];
    rekObj: any;
    tanggalBayar: string;
    jam: string;
    idPrefix?: string;
    customId?: string;
  }
) => {
  if (!Array.isArray(db.kasbonUang)) db.kasbonUang = [];
  const validEntries = opts.entries.filter((e) => (Number(e.totalUpah) || 0) > 0);
  if (validEntries.length === 0) return [];
  const { idMitra, namaMitra } = getTambangProyekMitraInfo(db);
  const byWorker = new Map<string, any[]>();
  for (const e of validEntries) {
    const arr = byWorker.get(e.idKaryawanTambang) || [];
    arr.push(e);
    byWorker.set(e.idKaryawanTambang, arr);
  }
  const createdIds: string[] = [];
  for (const [, workerEntries] of byWorker.entries()) {
    const totalNom = workerEntries.reduce((s, e) => s + (Number(e.totalUpah) || 0), 0);
    if (totalNom <= 0) continue;
    const isCash =
      opts.rekObj.kode.toUpperCase() === 'KAS01' || opts.rekObj.kode.toUpperCase() === 'BRK01';
    const newId =
      opts.customId && byWorker.size === 1
        ? opts.customId
        : `${opts.idPrefix || 'KBU-GHT'}-${Date.now().toString().slice(-6)}-${Math.random()
            .toString(36)
            .slice(2, 6)
            .toUpperCase()}`;
    const existing = db.kasbonUang.find((k: any) => k.idTransaksi === newId);
    if (!existing) {
      db.kasbonUang.unshift({
        idTransaksi: newId,
        tanggal: opts.tanggalBayar,
        jam: opts.jam,
        idMitra,
        namaMitra,
        jenisTransaksi: 'KASBON UANG',
        metode: isCash ? 'TUNAI' : 'TRANSFER',
        rekeningSumber: opts.rekObj.kode,
        nominal: totalNom,
        sisaKasbon: totalNom,
        keterangan: formatGajiTambangSummaryLine(workerEntries),
        status: 'BELUM LUNAS',
      });
    }
    for (const e of workerEntries) {
      e.refKasbonTambangId = newId;
    }
    createdIds.push(newId);
  }
  return createdIds;
};

const revertKasbonTambangForWage = (db: any, gh: any) => {
  const refId = String(gh.refKasbonTambangId || '').trim();
  if (!refId || !Array.isArray(db.kasbonUang)) return false;
  const idx = db.kasbonUang.findIndex((k: any) => k.idTransaksi === refId);
  if (idx === -1) return false;
  const kb = db.kasbonUang[idx];
  const amt = Math.max(0, Number(gh.totalUpah) || 0);
  const remainingLinked = (db.gajiHarianTambang || []).filter(
    (x: any) => x.id !== gh.id && x.refKasbonTambangId === refId && x.statusBayar === 'SUDAH_DIBAYAR'
  );
  if (remainingLinked.length === 0 || (Number(kb.nominal) || 0) - amt <= 0) {
    db.kasbonUang.splice(idx, 1);
    if (!Array.isArray(db.deletedTransactionIds)) db.deletedTransactionIds = [];
    if (!db.deletedTransactionIds.includes(refId)) db.deletedTransactionIds.push(refId);
  } else {
    kb.nominal = Math.max(0, Math.round((Number(kb.nominal) || 0) - amt));
    kb.sisaKasbon = Math.max(0, Math.round((Number(kb.sisaKasbon) || 0) - amt));
    if (kb.sisaKasbon === 0) kb.status = 'LUNAS';
    kb.keterangan = formatGajiTambangSummaryLine(remainingLinked);
  }
  return true;
};

export const runSyncPaidGajiTambangToKasbonAndPiutang = async () => {
  const curDb = dbManager.get();
  const hasPending = (Array.isArray(curDb.gajiHarianTambang) ? curDb.gajiHarianTambang : []).some(
    (g) =>
      g.statusBayar === 'SUDAH_DIBAYAR' &&
      g.dibayarDariKasPt &&
      g.rekeningPembayaran &&
      g.rekeningPembayaran !== 'MANUAL_TAMBANG' &&
      !g.refKasbonTambangId &&
      (Number(g.totalUpah) || 0) > 0
  );
  if (!hasPending) return { syncedCount: 0, synced: [] as Array<any> };

  return await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];
    if (!Array.isArray(db.kasbonUang)) db.kasbonUang = [];
    const deletedSet = new Set(Array.isArray(db.deletedTransactionIds) ? db.deletedTransactionIds : []);
    const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();

    const pendingBackfill = db.gajiHarianTambang.filter(
      (g) =>
        g.statusBayar === 'SUDAH_DIBAYAR' &&
        g.dibayarDariKasPt &&
        g.rekeningPembayaran &&
        g.rekeningPembayaran !== 'MANUAL_TAMBANG' &&
        !g.refKasbonTambangId &&
        (Number(g.totalUpah) || 0) > 0
    );

    const groups = new Map<string, any[]>();
    for (const g of pendingBackfill) {
      const tglBayar = String(g.tanggalBayar || g.tanggal || todayDmy).trim() || todayDmy;
      const rekKode = String(g.rekeningPembayaran || 'KAS01').trim().toUpperCase();
      const key = `${g.idKaryawanTambang}__${tglBayar}__${rekKode}`;
      const arr = groups.get(key) || [];
      arr.push(g);
      groups.set(key, arr);
    }

    const synced: Array<{ idKasbon: string; nama: string; tanggalBayar: string; rekening: string; nominal: number; count: number }> = [];
    for (const [, entries] of groups.entries()) {
      const first = entries[0];
      const tglBayar = String(first.tanggalBayar || first.tanggal || todayDmy).trim() || todayDmy;
      const rekKode = String(first.rekeningPembayaran || 'KAS01').trim().toUpperCase();
      const rekObj = db.rekening.find((r) => r.kode.toUpperCase() === rekKode);
      if (!rekObj) continue;

      const shortDate = tglBayar.replace(/\//g, '');
      const shortWorker = String(first.idKaryawanTambang || '').slice(-4).toUpperCase();
      const customId = `KBU-GHT-${shortDate}-${shortWorker}`;
      if (deletedSet.has(customId)) continue;

      const wibJam =
        first.updatedAt && String(first.updatedAt).includes('T')
          ? new Date(first.updatedAt)
              .toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false })
              .replace(/\./g, ':')
          : jam;

      const createdIds = createKasbonTambangForPaidEntries(db, {
        entries,
        rekObj,
        tanggalBayar: tglBayar,
        jam: wibJam,
        customId,
      });
      const totalNom = entries.reduce((s, e) => s + (Number(e.totalUpah) || 0), 0);
      if (createdIds.length > 0) {
        synced.push({
          idKasbon: createdIds[0],
          nama: first.namaKaryawanTambang,
          tanggalBayar: tglBayar,
          rekening: rekObj.kode,
          nominal: totalNom,
          count: entries.length,
        });
        db.auditLogs.unshift({
          id: `LOG-SYNC-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          tanggal: todayDmy,
          jam,
          user: 'KasirWap',
          jenisTransaksi: 'CREATE',
          idTransaksi: createdIds[0],
          rekeningTerkait: rekObj.kode,
          detail: `Sinkron pembayaran gaji tambang ke Arus Kas & Piutang TAMBANG PULAU KEMUNING: ${first.namaKaryawanTambang} (tgl bayar ${tglBayar}, ${entries.length} catatan) sebesar Rp ${totalNom.toLocaleString('id-ID')} via ${rekObj.nama}`,
          nominal: totalNom,
        });
      }
    }
    return { syncedCount: synced.length, synced };
  });
};

apiRouter.post('/tambang/sync-gaji-ke-kas-dan-piutang', async (_req, res) => {
  try {
    const result = await runSyncPaidGajiTambangToKasbonAndPiutang();
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian', async (req, res) => {
  try {
    const body = req.body || {};
    const saved = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
      if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];

      const idKaryawan = String(body.idKaryawanTambang || '').trim();
      const worker = db.karyawanTambang.find((k) => k.id === idKaryawan);
      if (!worker) throw new Error('Pilih karyawan khusus tambang terlebih dahulu');

      const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();
      const tanggal = String(body.tanggal || todayDmy).trim() || todayDmy;

      const normDateKey = (tgl?: string): string => {
        const s = String(tgl || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
          const [y, m, d] = s.split('-');
          return `${d}/${m}/${y}`;
        }
        const parts = s.split('/');
        if (parts.length === 3) {
          return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
        }
        return s;
      };

      const targetDateKey = normDateKey(tanggal);
      const effectiveTipeGaji: 'RIT' | 'HARIAN' =
        worker.tipeGaji === 'HARIAN' || body.tipeGaji === 'HARIAN' ? 'HARIAN' : 'RIT';
      const isHarianMode = effectiveTipeGaji === 'HARIAN';

      const sameDateEntries = db.gajiHarianTambang.filter(
        (g) => g.idKaryawanTambang === worker.id && normDateKey(g.tanggal) === targetDateKey
      );

      let isExtraDiffMaterialSameDay = false;
      let jumlahHari = 1;
      let jumlahRit: number | undefined;

      const tarifHarian = Math.max(0, Math.round(Number(body.tarifHarian) || 0));
      const bonusLembur = Math.max(0, Math.round(Number(body.bonusLembur) || 0));
      const potongan = Math.max(0, Math.round(Number(body.potongan) || 0));
      let totalUpah = 0;

      if (isHarianMode) {
        if (sameDateEntries.length > 0) {
          throw new Error(
            `Gaji harian ${worker.nama} pada tanggal ${targetDateKey} sudah tercatat. Karyawan harian hanya 1x input per hari.`
          );
        }
        const rawHariInput =
          body.jumlahHari !== undefined && body.jumlahHari !== '' && body.jumlahHari !== null
            ? Number(body.jumlahHari)
            : 1;
        jumlahHari =
          Number.isFinite(rawHariInput) && rawHariInput > 0
            ? Math.round(rawHariInput * 100) / 100
            : 0;
        if (jumlahHari <= 0) {
          throw new Error('Jumlah Hari kerja harus lebih dari 0');
        }
        jumlahRit = undefined;
        totalUpah = Math.max(0, Math.round(jumlahHari * tarifHarian) + bonusLembur - potongan);
        if (totalUpah <= 0) {
          throw new Error('Total upah harian (Jumlah Hari × Upah per Hari) harus lebih dari Rp 0');
        }
      } else {
        const rawJenisMatEarly = String(body.jenisMaterial || '').trim().toUpperCase();
        const validMatEarly = TAMBANG_PKM_MATERIAL_PRODUCTS.find((m) => m.jenis === rawJenisMatEarly);
        const matKey = validMatEarly ? validMatEarly.jenis : '';

        const isDuplicateMaterial = sameDateEntries.some(
          (g) => String(g.jenisMaterial || '').trim().toUpperCase() === matKey
        );
        if (isDuplicateMaterial) {
          const matLabel = matKey ? `material ${matKey}` : 'tanpa material';
          throw new Error(
            `Gaji harian ${worker.nama} pada tanggal ${targetDateKey} untuk ${matLabel} sudah tercatat. Satu hari hanya 1x input kecuali beda material.`
          );
        }

        isExtraDiffMaterialSameDay = sameDateEntries.length > 0;
        jumlahHari = isExtraDiffMaterialSameDay ? 0 : 1;

        const rawRitInput =
          body.jumlahRit !== undefined && body.jumlahRit !== '' && body.jumlahRit !== null
            ? Number(body.jumlahRit)
            : body.qtyMaterial !== undefined && body.qtyMaterial !== '' && body.qtyMaterial !== null
            ? Number(body.qtyMaterial)
            : 1;
        const parsedRit =
          Number.isFinite(rawRitInput) && rawRitInput > 0
            ? Math.round(rawRitInput * 10000) / 10000
            : 0;
        if (parsedRit <= 0) {
          throw new Error('Jumlah Rit (L300) harus lebih dari 0');
        }
        jumlahRit = parsedRit;

        const subtotalRit = Math.round(parsedRit * tarifHarian);
        totalUpah = Math.max(0, subtotalRit + bonusLembur - potongan);

        if (!isExtraDiffMaterialSameDay && totalUpah <= 0) {
          throw new Error('Total upah (Jumlah Rit × Tarif per Rit) harus lebih dari Rp 0');
        }
      }

      const isZeroExtra = !isHarianMode && isExtraDiffMaterialSameDay && totalUpah === 0;
      const isSudahBayar = isZeroExtra || body.statusBayar === 'SUDAH_DIBAYAR';
      let dibayarDariKasPt = false;
      let rekeningPembayaran: string | undefined;
      let namaRekeningPembayaran: string | undefined;
      let tanggalBayar: string | undefined;

      if (isZeroExtra) {
        tanggalBayar = targetDateKey;
        rekeningPembayaran = 'TERMASUK_HARI_SAMA';
        namaRekeningPembayaran = 'Termasuk Gaji Hari yang Sama';
      } else if (isSudahBayar) {
        tanggalBayar = String(body.tanggalBayar || tanggal).trim() || tanggal;
        const rekKode = String(body.rekeningPembayaran || 'MANUAL_TAMBANG').trim();
        if (rekKode && rekKode !== 'MANUAL_TAMBANG' && Boolean(body.dibayarDariKasPt)) {
          const rek = db.rekening.find((r) => r.kode.toUpperCase() === rekKode.toUpperCase());
          if (!rek) throw new Error(`Rekening "${rekKode}" tidak ditemukan`);
          if (rek.isVirtual || rek.kode === 'BON01' || rek.kode === 'TIT01') {
            throw new Error(`Pilih rekening Kas/Bank riil perusahaan untuk pembayaran`);
          }
          if (rek.status !== 'AKTIF') throw new Error(`Rekening "${rek.nama}" berstatus NONAKTIF`);
          rek.saldoSaatIni -= totalUpah;
          dibayarDariKasPt = true;
          rekeningPembayaran = rek.kode;
          namaRekeningPembayaran = rek.nama;
        } else {
          rekeningPembayaran = 'MANUAL_TAMBANG';
          namaRekeningPembayaran = 'Buku Kas Tambang (Terpisah dari Kas PT)';
        }
      }

      // Auto-sync 4 Master Produk Material Pulau Kemuning
      ensureTambangPulauKemuningProduk(db);

      const rawTujuan = String(body.tujuanAntar || '').trim().toUpperCase();
      const rawJenisMat = String(body.jenisMaterial || '').trim().toUpperCase();
      const matDef = TAMBANG_PKM_MATERIAL_PRODUCTS.find((m) => m.jenis === rawJenisMat);

      let tujuanAntar: 'WIJAYA_KARYA' | 'TEMPAT_LAIN' | undefined;
      let namaTujuanLain: string | undefined;
      let jenisMaterial: 'KORAL' | 'PASIR' | 'SPLIT' | 'BATU' | undefined;
      let kodeProdukMaterial: string | undefined;
      let namaProdukMaterial: string | undefined;
      let qtyMaterial: number | undefined;
      let satuanMaterial: string | undefined;
      let stokDitambahkan = false;

      if (!isHarianMode && matDef) {
        jenisMaterial = matDef.jenis;
        tujuanAntar = rawTujuan === 'TEMPAT_LAIN' ? 'TEMPAT_LAIN' : 'WIJAYA_KARYA';
        const prodMat = findTambangPkmProduct(db.produk, matDef) as any;
        const cleanKodeMat = String(prodMat?.kode || matDef.kode).trim().toUpperCase();
        kodeProdukMaterial = prodMat?.kode || matDef.kode;
        namaProdukMaterial = prodMat?.nama || matDef.nama;
        satuanMaterial = prodMat?.satuan || matDef.satuan;

        if (tujuanAntar === 'WIJAYA_KARYA') {
          const rawQty =
            body.qtyMaterial !== undefined && body.qtyMaterial !== '' && body.qtyMaterial !== null
              ? Number(body.qtyMaterial)
              : jumlahRit || 0;
          if (!Number.isFinite(rawQty) || rawQty <= 0) {
            throw new Error(
              `Masukkan jumlah "${namaProdukMaterial}" (> 0 RIT L300) untuk ditambahkan ke stok Wijaya Karya`
            );
          }
          qtyMaterial = Math.round(rawQty * 10000) / 10000;
          let stokItem = db.stokBarang.find(
            (s) => String(s.kode || '').trim().toUpperCase() === cleanKodeMat
          );
          if (!stokItem) {
            const newStokItem = {
              kode: kodeProdukMaterial,
              namaProduk: namaProdukMaterial,
              satuan: satuanMaterial,
              kategori: 'MATERIAL',
              stok: 0,
              stokAwal: 0,
              minimum: 0,
              tanpaStok: false,
              updateTerakhir: nowIso,
            } as any;
            db.stokBarang.push(newStokItem);
            stokItem = newStokItem;
          }
          const targetStok = stokItem!;
          const stokSebelum = Math.round((Number(targetStok.stok) || 0) * 10000) / 10000;
          const stokSetelah = Math.round((stokSebelum + qtyMaterial) * 10000) / 10000;
          targetStok.stok = stokSetelah;
          targetStok.updateTerakhir = nowIso;
          stokDitambahkan = true;

          db.auditLogs.unshift({
            id: `LOG-STOK-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            tanggal: todayDmy,
            jam,
            user: 'KasirWap',
            jenisTransaksi: 'UPDATE',
            idTransaksi: `ADJ-${cleanKodeMat}`,
            detail: `Masuk stok dari Gaji Tambang (${worker.nama}, tgl ${tanggal} — Tujuan Wijaya Karya) ${namaProdukMaterial}: ${stokSebelum} -> ${stokSetelah} (+${qtyMaterial})`,
            nominal: 0,
          });
        } else {
          // Diantar ke tempat lain: jangan tambah stok Wijaya Karya!
          namaTujuanLain = String(body.namaTujuanLain || '').trim() || undefined;
          qtyMaterial = undefined;
          stokDitambahkan = false;
        }
      }

      const entry = {
        id: `GHT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        idKaryawanTambang: worker.id,
        namaKaryawanTambang: worker.nama,
        tanggal,
        tipeGaji: effectiveTipeGaji,
        jumlahHari,
        jumlahRit,
        tarifHarian,
        bonusLembur,
        potongan,
        totalUpah,
        statusBayar: (isSudahBayar ? 'SUDAH_DIBAYAR' : 'BELUM_DIBAYAR') as
          | 'BELUM_DIBAYAR'
          | 'SUDAH_DIBAYAR',
        tanggalBayar,
        dibayarDariKasPt,
        rekeningPembayaran,
        namaRekeningPembayaran,
        keterangan: String(body.keterangan || '').trim() || undefined,
        tujuanAntar,
        namaTujuanLain,
        jenisMaterial,
        kodeProdukMaterial,
        namaProdukMaterial,
        qtyMaterial,
        satuanMaterial,
        stokDitambahkan,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.gajiHarianTambang.unshift(entry);

      // Opsional: catat potongan gaji sebagai pelunasan/cicilan kasbon di Rekening Koran Karyawan Tambang
      if (potongan > 0 && Boolean(body.catatPotonganKeRekeningKoran)) {
        if (!Array.isArray(db.mutasiKaryawanTambang)) db.mutasiKaryawanTambang = [];
        db.mutasiKaryawanTambang.unshift({
          id: `MKT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          idKaryawanTambang: worker.id,
          namaKaryawanTambang: worker.nama,
          tanggal,
          jenis: 'POTONG_GAJI',
          nominal: potongan,
          terkaitKasPt: false,
          rekeningKode: 'POTONG_GAJI',
          namaRekening: 'Potong Gaji Harian Tambang',
          refGajiHarianId: entry.id,
          keterangan: `Potong kasbon dari gaji harian ${tanggal} (${jumlahHari} hari)${entry.keterangan ? ` · ${entry.keterangan}` : ''}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (dibayarDariKasPt && rekeningPembayaran) {
        const rekPaid = db.rekening.find(
          (r) => r.kode.toUpperCase() === rekeningPembayaran!.toUpperCase()
        );
        if (rekPaid) {
          createKasbonTambangForPaidEntries(db, {
            entries: [entry],
            rekObj: rekPaid,
            tanggalBayar: tanggalBayar || tanggal,
            jam,
          });
        }
        const qtyLogLabel = isHarianMode ? `${jumlahHari} hari` : `${jumlahRit} rit`;
        db.auditLogs.unshift({
          id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          tanggal: todayDmy,
          jam,
          user: 'KasirWap',
          jenisTransaksi: 'CREATE',
          idTransaksi: entry.id,
          rekeningTerkait: rekeningPembayaran,
          detail: `Bayar Gaji ${isHarianMode ? 'Kuli Tambang' : 'Tambang'}: ${worker.nama} (${qtyLogLabel} × Rp ${tarifHarian.toLocaleString('id-ID')}, tgl ${tanggal}) sebesar Rp ${totalUpah.toLocaleString('id-ID')} dari ${namaRekeningPembayaran} (Piutang TAMBANG PULAU KEMUNING)`,
          nominal: totalUpah,
        });
      }

      return entry;
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian/bayar', async (req, res) => {
  try {
    const body = req.body || {};
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];
    if (ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Pilih minimal 1 catatan gaji harian' });
    }
    const result = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];
      const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();
      const tanggalBayar = String(body.tanggalBayar || todayDmy).trim() || todayDmy;
      const useKasPt = Boolean(body.dibayarDariKasPt);
      const rekKode = String(body.rekeningPembayaran || 'MANUAL_TAMBANG').trim();

      let rekObj: any = null;
      if (useKasPt && rekKode && rekKode !== 'MANUAL_TAMBANG') {
        rekObj = db.rekening.find((r) => r.kode.toUpperCase() === rekKode.toUpperCase());
        if (!rekObj) throw new Error(`Rekening "${rekKode}" tidak ditemukan`);
        if (rekObj.isVirtual || rekObj.kode === 'BON01' || rekObj.kode === 'TIT01') {
          throw new Error(`Pilih rekening Kas/Bank riil perusahaan untuk pembayaran`);
        }
        if (rekObj.status !== 'AKTIF') {
          throw new Error(`Rekening "${rekObj.nama}" berstatus NONAKTIF`);
        }
      }

      let countPaid = 0;
      let totalPaid = 0;
      const paidEntries: any[] = [];
      const idSet = new Set(ids);
      for (const gh of db.gajiHarianTambang) {
        if (!idSet.has(gh.id) || gh.statusBayar === 'SUDAH_DIBAYAR') continue;
        gh.statusBayar = 'SUDAH_DIBAYAR';
        gh.tanggalBayar = tanggalBayar;
        gh.dibayarDariKasPt = Boolean(rekObj);
        gh.rekeningPembayaran = rekObj ? rekObj.kode : 'MANUAL_TAMBANG';
        gh.namaRekeningPembayaran = rekObj
          ? rekObj.nama
          : 'Buku Kas Tambang (Terpisah dari Kas PT)';
        gh.updatedAt = nowIso;
        countPaid += 1;
        totalPaid += Number(gh.totalUpah) || 0;
        paidEntries.push(gh);
      }

      if (countPaid === 0) {
        throw new Error('Tidak ada catatan gaji harian belum dibayar yang dipilih');
      }

      if (rekObj && totalPaid > 0) {
        rekObj.saldoSaatIni -= totalPaid;
        const kasbonIds = createKasbonTambangForPaidEntries(db, {
          entries: paidEntries,
          rekObj,
          tanggalBayar,
          jam,
        });
        db.auditLogs.unshift({
          id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          tanggal: todayDmy,
          jam,
          user: 'KasirWap',
          jenisTransaksi: 'UPDATE',
          idTransaksi: kasbonIds[0] || `BAYAR-GHT-${Date.now()}`,
          rekeningTerkait: rekObj.kode,
          detail: `Pembayaran ${countPaid} gaji harian karyawan tambang sebesar Rp ${totalPaid.toLocaleString('id-ID')} dari ${rekObj.nama} (Piutang TAMBANG PULAU KEMUNING, tgl bayar ${tanggalBayar})`,
          nominal: totalPaid,
        });
      }

      return { countPaid, totalPaid };
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian/:id/batal-bayar', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const updated = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];
      const gh = db.gajiHarianTambang.find((x) => x.id === id);
      if (!gh) throw new Error('Catatan gaji harian tambang tidak ditemukan');
      if (gh.statusBayar !== 'SUDAH_DIBAYAR') {
        throw new Error('Catatan ini belum dibayar');
      }
      const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();
      if (gh.dibayarDariKasPt && gh.rekeningPembayaran) {
        revertKasbonTambangForWage(db, gh);
        const rek = db.rekening.find(
          (r) => r.kode.toUpperCase() === gh.rekeningPembayaran!.toUpperCase()
        );
        if (rek) {
          rek.saldoSaatIni += Number(gh.totalUpah) || 0;
          db.auditLogs.unshift({
            id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            tanggal: todayDmy,
            jam,
            user: 'KasirWap',
            jenisTransaksi: 'UPDATE',
            idTransaksi: gh.id,
            rekeningTerkait: rek.kode,
            detail: `Batal bayar gaji harian tambang ${gh.namaKaryawanTambang} (${gh.tanggal}) — refund Rp ${(Number(gh.totalUpah) || 0).toLocaleString('id-ID')} ke ${rek.nama}`,
            nominal: Number(gh.totalUpah) || 0,
          });
        }
      }
      gh.statusBayar = 'BELUM_DIBAYAR';
      gh.tanggalBayar = undefined;
      gh.dibayarDariKasPt = false;
      gh.rekeningPembayaran = undefined;
      gh.namaRekeningPembayaran = undefined;
      gh.refKasbonTambangId = undefined;
      gh.updatedAt = nowIso;
      return gh;
    });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

const deleteGajiHarianTambangRecord = async (rawId: string) => {
  const id = String(rawId || '').trim();
  if (!id) throw new Error('ID catatan gaji harian tambang tidak valid');
  return await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];
    const idx = db.gajiHarianTambang.findIndex((x) => x.id === id);
    if (idx === -1) throw new Error('Catatan gaji harian tambang tidak ditemukan');
    const gh = db.gajiHarianTambang[idx];
    const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();
    let refundedRekName = '';
    let refundedRekKode = '';
    if (gh.statusBayar === 'SUDAH_DIBAYAR' && gh.dibayarDariKasPt && gh.rekeningPembayaran) {
      revertKasbonTambangForWage(db, gh);
      const rek = db.rekening.find(
        (r) => r.kode.toUpperCase() === gh.rekeningPembayaran!.toUpperCase()
      );
      if (rek) {
        rek.saldoSaatIni += Number(gh.totalUpah) || 0;
        refundedRekName = rek.nama;
        refundedRekKode = rek.kode;
      }
    }
    // Kembalikan stok Master Produk Pulau Kemuning jika catatan gaji ini sebelumnya menambah stok Wijaya Karya
    let revertedStokInfo = '';
    if (gh.stokDitambahkan && gh.kodeProdukMaterial && (Number(gh.qtyMaterial) || 0) > 0) {
      const cleanKodeMat = String(gh.kodeProdukMaterial).trim().toUpperCase();
      const stokItem = (db.stokBarang || []).find(
        (s) => String(s.kode || '').trim().toUpperCase() === cleanKodeMat
      );
      if (stokItem) {
        const qtyRevert = Math.round((Number(gh.qtyMaterial) || 0) * 10000) / 10000;
        const stokSebelum = Math.round((Number(stokItem.stok) || 0) * 10000) / 10000;
        const stokSetelah = Math.round((stokSebelum - qtyRevert) * 10000) / 10000;
        stokItem.stok = stokSetelah;
        stokItem.updateTerakhir = nowIso;
        revertedStokInfo = ` & stok ${gh.namaProdukMaterial || cleanKodeMat} ${stokSebelum} -> ${stokSetelah} (-${qtyRevert} ${gh.satuanMaterial || 'RIT L300'})`;
        db.auditLogs.unshift({
          id: `LOG-STOK-DEL-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          tanggal: todayDmy,
          jam,
          user: 'KasirWap',
          jenisTransaksi: 'VOID',
          idTransaksi: `ADJ-${cleanKodeMat}`,
          detail: `Batal/Hapus stok dari Gaji Tambang (${gh.namaKaryawanTambang}, tgl ${gh.tanggal}) ${gh.namaProdukMaterial || cleanKodeMat}: ${stokSebelum} -> ${stokSetelah} (-${qtyRevert})`,
          nominal: 0,
        });
      }
    }
    // Selalu catat log VOID penghapusan catatan gaji harian tambang (baik lunas Kas PT, manual tambang, maupun belum dibayar)
    db.auditLogs.unshift({
      id: `LOG-DEL-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowIso,
      tanggal: todayDmy,
      jam,
      user: 'KasirWap',
      jenisTransaksi: 'VOID',
      idTransaksi: gh.id,
      ...(refundedRekKode ? { rekeningTerkait: refundedRekKode } : {}),
      detail: `Hapus gaji harian tambang ${gh.namaKaryawanTambang} (tgl ${gh.tanggal}, Rp ${(Number(gh.totalUpah) || 0).toLocaleString('id-ID')})${
        refundedRekName
          ? ` — refund Rp ${(Number(gh.totalUpah) || 0).toLocaleString('id-ID')} ke ${refundedRekName}`
          : gh.statusBayar === 'BELUM_DIBAYAR'
          ? ' — status belum dibayar'
          : ' — buku tambang'
      }${revertedStokInfo}`,
      nominal: Number(gh.totalUpah) || 0,
    });
    db.gajiHarianTambang.splice(idx, 1);
    if (!Array.isArray(db.deletedTransactionIds)) db.deletedTransactionIds = [];
    if (!db.deletedTransactionIds.includes(id)) db.deletedTransactionIds.push(id);
    // Hapus juga mutasi POTONG_GAJI yang tertaut ke catatan gaji harian ini
    if (Array.isArray(db.mutasiKaryawanTambang)) {
      const linked = db.mutasiKaryawanTambang.filter((m) => m.refGajiHarianId === id);
      if (linked.length > 0) {
        for (const lm of linked) {
          if (!db.deletedTransactionIds.includes(lm.id)) db.deletedTransactionIds.push(lm.id);
        }
        db.mutasiKaryawanTambang = db.mutasiKaryawanTambang.filter((m) => m.refGajiHarianId !== id);
      }
    }
    return {
      deletedId: id,
      namaKaryawanTambang: gh.namaKaryawanTambang,
      tanggal: gh.tanggal,
      totalUpah: Number(gh.totalUpah) || 0,
      stokReverted: Boolean(revertedStokInfo),
    };
  });
};

apiRouter.delete('/tambang/gaji-harian/:id', async (req, res) => {
  try {
    const result = await deleteGajiHarianTambangRecord(String(req.params.id || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian/:id/delete', async (req, res) => {
  try {
    const result = await deleteGajiHarianTambangRecord(String(req.params.id || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian/delete', async (req, res) => {
  try {
    const result = await deleteGajiHarianTambangRecord(String(req.body?.id || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

const updateGajiHarianTambangRecord = async (rawId: string, body: any) => {
  const id = String(rawId || '').trim();
  if (!id) throw new Error('ID catatan gaji harian tambang tidak valid');

  return await dbManager.executeTransaction((db) => {
    if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
    if (!Array.isArray(db.gajiHarianTambang)) db.gajiHarianTambang = [];

    const gh = db.gajiHarianTambang.find((x) => x.id === id);
    if (!gh) throw new Error('Catatan gaji harian tambang tidak ditemukan');

    const worker = db.karyawanTambang.find((k) => k.id === gh.idKaryawanTambang);
    const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();

    const normDateKey = (tgl?: string): string => {
      const s = String(tgl || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const [y, m, d] = s.split('-');
        return `${d}/${m}/${y}`;
      }
      const parts = s.split('/');
      if (parts.length === 3) {
        return `${parts[0].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[2]}`;
      }
      return s;
    };

    const oldTanggal = gh.tanggal;
    const oldTotalUpah = Math.max(0, Math.round(Number(gh.totalUpah) || 0));
    const oldStatusBayar = gh.statusBayar;
    const oldDibayarDariKasPt = Boolean(gh.dibayarDariKasPt);
    const oldRekKode = String(gh.rekeningPembayaran || '').trim();
    const oldTanggalBayar = gh.tanggalBayar;
    const oldRefKasbonId = String(gh.refKasbonTambangId || '').trim();
    const oldQtyLabel =
      gh.tipeGaji === 'HARIAN'
        ? `${Number(gh.jumlahHari) || 0} hari`
        : `${Number(gh.jumlahRit) || Number(gh.qtyMaterial) || 0} rit`;

    const newTanggalRaw = String(body.tanggal !== undefined ? body.tanggal : gh.tanggal).trim();
    const newTanggal = normDateKey(newTanggalRaw || gh.tanggal);
    const targetDateKey = newTanggal;

    const effectiveTipeGaji: 'RIT' | 'HARIAN' =
      gh.tipeGaji === 'HARIAN' || (!gh.tipeGaji && worker?.tipeGaji === 'HARIAN')
        ? 'HARIAN'
        : 'RIT';
    const isHarianMode = effectiveTipeGaji === 'HARIAN';

    const otherSameDateEntries = db.gajiHarianTambang.filter(
      (g) =>
        g.id !== gh.id &&
        g.idKaryawanTambang === gh.idKaryawanTambang &&
        normDateKey(g.tanggal) === targetDateKey
    );

    const tarifHarian =
      body.tarifHarian !== undefined
        ? Math.max(0, Math.round(Number(body.tarifHarian) || 0))
        : Math.max(0, Math.round(Number(gh.tarifHarian) || 0));
    const bonusLembur =
      body.bonusLembur !== undefined
        ? Math.max(0, Math.round(Number(body.bonusLembur) || 0))
        : Math.max(0, Math.round(Number(gh.bonusLembur) || 0));
    const potongan =
      body.potongan !== undefined
        ? Math.max(0, Math.round(Number(body.potongan) || 0))
        : Math.max(0, Math.round(Number(gh.potongan) || 0));

    let jumlahHari = gh.jumlahHari;
    let jumlahRit: number | undefined = gh.jumlahRit;
    let totalUpah = 0;
    let isExtraDiffMaterialSameDay = false;

    const rawJenisMatEarly =
      body.jenisMaterial !== undefined
        ? String(body.jenisMaterial || '').trim().toUpperCase()
        : String(gh.jenisMaterial || '').trim().toUpperCase();
    const validMatEarly = TAMBANG_PKM_MATERIAL_PRODUCTS.find((m) => m.jenis === rawJenisMatEarly);
    const matKey = validMatEarly ? validMatEarly.jenis : '';

    if (isHarianMode) {
      if (otherSameDateEntries.length > 0) {
        throw new Error(
          `Gaji harian ${gh.namaKaryawanTambang} pada tanggal ${targetDateKey} sudah tercatat di baris lain. Karyawan harian hanya 1x input per hari.`
        );
      }
      const rawHariInput =
        body.jumlahHari !== undefined && body.jumlahHari !== '' && body.jumlahHari !== null
          ? Number(body.jumlahHari)
          : Number(gh.jumlahHari) || 1;
      jumlahHari =
        Number.isFinite(rawHariInput) && rawHariInput > 0
          ? Math.round(rawHariInput * 100) / 100
          : 0;
      if (jumlahHari <= 0) {
        throw new Error('Jumlah Hari kerja harus lebih dari 0');
      }
      jumlahRit = undefined;
      totalUpah = Math.max(0, Math.round(jumlahHari * tarifHarian) + bonusLembur - potongan);
      if (totalUpah <= 0) {
        throw new Error('Total upah harian (Jumlah Hari × Upah per Hari) harus lebih dari Rp 0');
      }
    } else {
      const isDuplicateMaterial = otherSameDateEntries.some(
        (g) => String(g.jenisMaterial || '').trim().toUpperCase() === matKey
      );
      if (isDuplicateMaterial) {
        const matLabel = matKey ? `material ${matKey}` : 'tanpa material';
        throw new Error(
          `Gaji harian ${gh.namaKaryawanTambang} pada tanggal ${targetDateKey} untuk ${matLabel} sudah tercatat di baris lain.`
        );
      }

      isExtraDiffMaterialSameDay = otherSameDateEntries.length > 0;
      jumlahHari = isExtraDiffMaterialSameDay ? 0 : 1;

      const fallbackRit =
        gh.jumlahRit !== undefined && gh.jumlahRit > 0
          ? gh.jumlahRit
          : gh.qtyMaterial !== undefined && gh.qtyMaterial > 0
          ? gh.qtyMaterial
          : 1;
      const rawRitInput =
        body.jumlahRit !== undefined && body.jumlahRit !== '' && body.jumlahRit !== null
          ? Number(body.jumlahRit)
          : fallbackRit;
      const parsedRit =
        Number.isFinite(rawRitInput) && rawRitInput > 0
          ? Math.round(rawRitInput * 10000) / 10000
          : 0;
      if (parsedRit <= 0) {
        throw new Error('Jumlah Rit (L300) harus lebih dari 0');
      }
      jumlahRit = parsedRit;
      totalUpah = Math.max(0, Math.round(parsedRit * tarifHarian) + bonusLembur - potongan);
      if (!isExtraDiffMaterialSameDay && totalUpah <= 0) {
        throw new Error('Total upah (Jumlah Rit × Tarif per Rit) harus lebih dari Rp 0');
      }
    }

    // 1. Update payment/Kas PT/Piutang TAMBANG PULAU KEMUNING if entry is already SUDAH_DIBAYAR
    const isZeroExtra = !isHarianMode && isExtraDiffMaterialSameDay && totalUpah === 0;
    const isOldTermasukHariSama = oldRekKode === 'TERMASUK_HARI_SAMA';
    if (oldStatusBayar === 'SUDAH_DIBAYAR' && !isOldTermasukHariSama) {
      const targetTanggalBayar =
        body.tanggalBayar !== undefined && String(body.tanggalBayar || '').trim()
          ? normDateKey(String(body.tanggalBayar))
          : oldTanggalBayar || newTanggal;
      const targetUseKasPt =
        body.dibayarDariKasPt !== undefined
          ? Boolean(body.dibayarDariKasPt)
          : oldDibayarDariKasPt;
      const targetRekKode =
        body.rekeningPembayaran !== undefined && String(body.rekeningPembayaran || '').trim()
          ? String(body.rekeningPembayaran).trim()
          : oldRekKode || 'MANUAL_TAMBANG';

      const newRekObj =
        !isZeroExtra && targetUseKasPt && targetRekKode !== 'MANUAL_TAMBANG'
          ? db.rekening.find((r) => r.kode.toUpperCase() === targetRekKode.toUpperCase())
          : null;

      if (!isZeroExtra && targetUseKasPt && targetRekKode !== 'MANUAL_TAMBANG') {
        if (!newRekObj) throw new Error(`Rekening "${targetRekKode}" tidak ditemukan`);
        if (newRekObj.isVirtual || newRekObj.kode === 'BON01' || newRekObj.kode === 'TIT01') {
          throw new Error('Pilih rekening Kas/Bank riil perusahaan untuk pembayaran');
        }
        if (newRekObj.status !== 'AKTIF') {
          throw new Error(`Rekening "${newRekObj.nama}" berstatus NONAKTIF`);
        }
      }

      // Check if old kasbon is shared with other entries on the same rekening & tanggalBayar
      const oldSharedKasbon =
        oldRefKasbonId && Array.isArray(db.kasbonUang)
          ? db.kasbonUang.find((k: any) => k.idTransaksi === oldRefKasbonId)
          : undefined;
      const otherLinkedToOldKasbon = oldRefKasbonId
        ? db.gajiHarianTambang.filter(
            (x) =>
              x.id !== gh.id &&
              x.refKasbonTambangId === oldRefKasbonId &&
              x.statusBayar === 'SUDAH_DIBAYAR'
          )
        : [];
      const canUpdateSharedKasbonInPlace = Boolean(
        oldSharedKasbon &&
          otherLinkedToOldKasbon.length > 0 &&
          newRekObj &&
          oldDibayarDariKasPt &&
          newRekObj.kode.toUpperCase() === oldRekKode.toUpperCase() &&
          targetTanggalBayar === (oldTanggalBayar || oldTanggal)
      );

      // Revert old rekening balance first
      if (oldDibayarDariKasPt && oldRekKode) {
        const oldRek = db.rekening.find((r) => r.kode.toUpperCase() === oldRekKode.toUpperCase());
        if (oldRek) {
          oldRek.saldoSaatIni += oldTotalUpah;
        }
        if (!canUpdateSharedKasbonInPlace) {
          revertKasbonTambangForWage(db, gh);
        }
      }

      // Apply updated core fields before refreshing kasbon summary text
      gh.tanggal = newTanggal;
      gh.tipeGaji = effectiveTipeGaji;
      gh.jumlahHari = jumlahHari;
      gh.jumlahRit = jumlahRit;
      gh.tarifHarian = tarifHarian;
      gh.bonusLembur = bonusLembur;
      gh.potongan = potongan;
      gh.totalUpah = totalUpah;

      if (isZeroExtra) {
        gh.statusBayar = 'SUDAH_DIBAYAR';
        gh.tanggalBayar = targetDateKey;
        gh.dibayarDariKasPt = false;
        gh.rekeningPembayaran = 'TERMASUK_HARI_SAMA';
        gh.namaRekeningPembayaran = 'Termasuk Gaji Hari yang Sama';
        gh.refKasbonTambangId = undefined;
      } else if (newRekObj) {
        newRekObj.saldoSaatIni -= totalUpah;
        gh.tanggalBayar = targetTanggalBayar;
        gh.dibayarDariKasPt = true;
        gh.rekeningPembayaran = newRekObj.kode;
        gh.namaRekeningPembayaran = newRekObj.nama;
        if (canUpdateSharedKasbonInPlace && oldSharedKasbon) {
          const delta = totalUpah - oldTotalUpah;
          oldSharedKasbon.nominal = Math.max(0, Math.round((Number(oldSharedKasbon.nominal) || 0) + delta));
          oldSharedKasbon.sisaKasbon = Math.max(0, Math.round((Number(oldSharedKasbon.sisaKasbon) || 0) + delta));
          oldSharedKasbon.status = oldSharedKasbon.sisaKasbon > 0 ? 'BELUM LUNAS' : 'LUNAS';
          oldSharedKasbon.keterangan = formatGajiTambangSummaryLine([gh, ...otherLinkedToOldKasbon]);
          gh.refKasbonTambangId = oldRefKasbonId;
        } else {
          gh.refKasbonTambangId = undefined;
          createKasbonTambangForPaidEntries(db, {
            entries: [gh],
            rekObj: newRekObj,
            tanggalBayar: targetTanggalBayar,
            jam,
          });
        }
      } else {
        gh.tanggalBayar = targetTanggalBayar;
        gh.dibayarDariKasPt = false;
        gh.rekeningPembayaran = 'MANUAL_TAMBANG';
        gh.namaRekeningPembayaran = 'Buku Kas Tambang (Terpisah dari Kas PT)';
        gh.refKasbonTambangId = undefined;
      }
    } else {
      gh.tanggal = newTanggal;
      gh.tipeGaji = effectiveTipeGaji;
      gh.jumlahHari = jumlahHari;
      gh.jumlahRit = jumlahRit;
      gh.tarifHarian = tarifHarian;
      gh.bonusLembur = bonusLembur;
      gh.potongan = potongan;
      gh.totalUpah = totalUpah;
      if (isZeroExtra) {
        gh.statusBayar = 'SUDAH_DIBAYAR';
        gh.tanggalBayar = targetDateKey;
        gh.dibayarDariKasPt = false;
        gh.rekeningPembayaran = 'TERMASUK_HARI_SAMA';
        gh.namaRekeningPembayaran = 'Termasuk Gaji Hari yang Sama';
        gh.refKasbonTambangId = undefined;
      } else if (isOldTermasukHariSama && totalUpah > 0) {
        gh.statusBayar = 'BELUM_DIBAYAR';
        gh.tanggalBayar = undefined;
        gh.dibayarDariKasPt = false;
        gh.rekeningPembayaran = undefined;
        gh.namaRekeningPembayaran = undefined;
        gh.refKasbonTambangId = undefined;
      }
    }

    // 2. Sync material stock Pulau Kemuning (revert old if added, apply new if WIJAYA_KARYA)
    const oldStokKode = gh.stokDitambahkan ? String(gh.kodeProdukMaterial || '').trim().toUpperCase() : '';
    const oldStokQty = gh.stokDitambahkan ? Math.round((Number(gh.qtyMaterial) || 0) * 10000) / 10000 : 0;

    if (oldStokKode && oldStokQty > 0) {
      const oldStokItem = (db.stokBarang || []).find(
        (s) => String(s.kode || '').trim().toUpperCase() === oldStokKode
      );
      if (oldStokItem) {
        oldStokItem.stok = Math.round(((Number(oldStokItem.stok) || 0) - oldStokQty) * 10000) / 10000;
        oldStokItem.updateTerakhir = nowIso;
      }
    }

    let stokAuditNote = '';
    if (!isHarianMode && validMatEarly) {
      ensureTambangPulauKemuningProduk(db);
      const rawTujuan =
        body.tujuanAntar !== undefined
          ? String(body.tujuanAntar || '').trim().toUpperCase()
          : String(gh.tujuanAntar || 'WIJAYA_KARYA').trim().toUpperCase();
      const tujuanAntar: 'WIJAYA_KARYA' | 'TEMPAT_LAIN' =
        rawTujuan === 'TEMPAT_LAIN' ? 'TEMPAT_LAIN' : 'WIJAYA_KARYA';
      const prodMat = findTambangPkmProduct(db.produk, validMatEarly) as any;
      const cleanKodeMat = String(prodMat?.kode || validMatEarly.kode).trim().toUpperCase();
      gh.jenisMaterial = validMatEarly.jenis;
      gh.tujuanAntar = tujuanAntar;
      gh.kodeProdukMaterial = prodMat?.kode || validMatEarly.kode;
      gh.namaProdukMaterial = prodMat?.nama || validMatEarly.nama;
      gh.satuanMaterial = prodMat?.satuan || validMatEarly.satuan;

      if (tujuanAntar === 'WIJAYA_KARYA') {
        const rawQty =
          body.qtyMaterial !== undefined && body.qtyMaterial !== '' && body.qtyMaterial !== null
            ? Number(body.qtyMaterial)
            : jumlahRit || 0;
        if (!Number.isFinite(rawQty) || rawQty <= 0) {
          throw new Error(
            `Masukkan jumlah "${gh.namaProdukMaterial}" (> 0 RIT L300) untuk stok Wijaya Karya`
          );
        }
        const newQtyMat = Math.round(rawQty * 10000) / 10000;
        let stokItem = (db.stokBarang || []).find(
          (s) => String(s.kode || '').trim().toUpperCase() === cleanKodeMat
        );
        if (!stokItem) {
          const newStokItem = {
            kode: gh.kodeProdukMaterial,
            namaProduk: gh.namaProdukMaterial,
            satuan: gh.satuanMaterial,
            kategori: 'MATERIAL',
            stok: 0,
            stokAwal: 0,
            minimum: 0,
            tanpaStok: false,
            updateTerakhir: nowIso,
          } as any;
          db.stokBarang.push(newStokItem);
          stokItem = newStokItem;
        }
        const targetStok = stokItem!;
        targetStok.stok = Math.round(((Number(targetStok.stok) || 0) + newQtyMat) * 10000) / 10000;
        targetStok.updateTerakhir = nowIso;
        gh.qtyMaterial = newQtyMat;
        gh.namaTujuanLain = undefined;
        gh.stokDitambahkan = true;

        if (cleanKodeMat !== oldStokKode || newQtyMat !== oldStokQty) {
          stokAuditNote = ` · Stok ${gh.namaProdukMaterial}: +${oldStokQty} → +${newQtyMat}`;
          db.auditLogs.unshift({
            id: `LOG-STOK-EDT-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            tanggal: todayDmy,
            jam,
            user: 'KasirWap',
            jenisTransaksi: 'UPDATE',
            idTransaksi: `ADJ-${cleanKodeMat}`,
            detail: `Edit stok dari Gaji Tambang (${gh.namaKaryawanTambang}, tgl ${gh.tanggal}) ${gh.namaProdukMaterial}: penyesuaian ${oldStokKode === cleanKodeMat ? `${oldStokQty} → ${newQtyMat}` : `masuk +${newQtyMat}`} (stok kini ${targetStok.stok})`,
            nominal: 0,
          });
        }
      } else {
        gh.namaTujuanLain =
          body.namaTujuanLain !== undefined
            ? String(body.namaTujuanLain || '').trim() || undefined
            : gh.namaTujuanLain;
        gh.qtyMaterial = undefined;
        gh.stokDitambahkan = false;
        if (oldStokKode && oldStokQty > 0) {
          stokAuditNote = ` · Stok ${oldStokKode} dikembalikan (−${oldStokQty})`;
        }
      }
    } else {
      gh.tujuanAntar = undefined;
      gh.namaTujuanLain = undefined;
      gh.jenisMaterial = undefined;
      gh.kodeProdukMaterial = undefined;
      gh.namaProdukMaterial = undefined;
      gh.qtyMaterial = undefined;
      gh.satuanMaterial = undefined;
      gh.stokDitambahkan = false;
      if (oldStokKode && oldStokQty > 0) {
        stokAuditNote = ` · Stok ${oldStokKode} dikembalikan (−${oldStokQty})`;
      }
    }

    if (body.keterangan !== undefined) {
      gh.keterangan = String(body.keterangan || '').trim() || undefined;
    }
    gh.updatedAt = nowIso;

    // 3. Sync linked POTONG_GAJI mutasi if present
    if (Array.isArray(db.mutasiKaryawanTambang)) {
      const linkedIdx = db.mutasiKaryawanTambang.findIndex((m) => m.refGajiHarianId === gh.id);
      if (linkedIdx !== -1) {
        if (potongan > 0) {
          const lm = db.mutasiKaryawanTambang[linkedIdx];
          lm.nominal = potongan;
          lm.tanggal = newTanggal;
          lm.keterangan = `Potong kasbon dari gaji harian ${newTanggal} (${isHarianMode ? `${jumlahHari} hari` : `${jumlahRit} rit`})${gh.keterangan ? ` · ${gh.keterangan}` : ''}`;
          lm.updatedAt = nowIso;
        } else {
          const removed = db.mutasiKaryawanTambang.splice(linkedIdx, 1)[0];
          if (!Array.isArray(db.deletedTransactionIds)) db.deletedTransactionIds = [];
          if (removed && !db.deletedTransactionIds.includes(removed.id)) {
            db.deletedTransactionIds.push(removed.id);
          }
        }
      }
    }

    const newQtyLabel = isHarianMode ? `${jumlahHari} hari` : `${jumlahRit} rit`;
    db.auditLogs.unshift({
      id: `LOG-EDT-GHT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: nowIso,
      tanggal: todayDmy,
      jam,
      user: 'KasirWap',
      jenisTransaksi: 'UPDATE',
      idTransaksi: gh.id,
      ...(gh.dibayarDariKasPt && gh.rekeningPembayaran
        ? { rekeningTerkait: gh.rekeningPembayaran }
        : oldDibayarDariKasPt && oldRekKode
        ? { rekeningTerkait: oldRekKode }
        : {}),
      detail: `Edit Gaji ${isHarianMode ? 'Kuli Tambang' : 'Tambang'} ${gh.namaKaryawanTambang}: tgl ${oldTanggal} → ${gh.tanggal}, ${oldQtyLabel} → ${newQtyLabel}, Rp ${oldTotalUpah.toLocaleString('id-ID')} → Rp ${totalUpah.toLocaleString('id-ID')}${stokAuditNote}`,
      nominal: totalUpah,
    });

    return gh;
  });
};

apiRouter.put('/tambang/gaji-harian/:id', async (req, res) => {
  try {
    const updated = await updateGajiHarianTambangRecord(String(req.params.id || ''), req.body || {});
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/gaji-harian/:id/update', async (req, res) => {
  try {
    const updated = await updateGajiHarianTambangRecord(String(req.params.id || ''), req.body || {});
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Mutasi Rekening Koran Karyawan Tambang (Kasbon / Piutang / Bayar / Potong Gaji)
apiRouter.get('/tambang/mutasi', (_req, res) => {
  try {
    const db = dbManager.get();
    const list = Array.isArray(db.mutasiKaryawanTambang) ? db.mutasiKaryawanTambang : [];
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tambang/mutasi', async (req, res) => {
  try {
    const body = req.body || {};
    const saved = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawanTambang)) db.karyawanTambang = [];
      if (!Array.isArray(db.mutasiKaryawanTambang)) db.mutasiKaryawanTambang = [];

      const idKaryawan = String(body.idKaryawanTambang || '').trim();
      const worker = db.karyawanTambang.find((k) => k.id === idKaryawan);
      if (!worker) throw new Error('Pilih karyawan tambang terlebih dahulu');

      const jenis =
        body.jenis === 'BAYAR_KASBON'
          ? 'BAYAR_KASBON'
          : body.jenis === 'POTONG_GAJI'
          ? 'POTONG_GAJI'
          : 'KASBON';
      const nominal = Math.max(0, Math.round(Number(body.nominal) || 0));
      if (nominal <= 0) throw new Error('Nominal harus lebih dari Rp 0');

      const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();
      const tanggal = String(body.tanggal || todayDmy).trim() || todayDmy;

      let terkaitKasPt = false;
      let rekeningKode: string | undefined;
      let namaRekening: string | undefined;

      if (jenis === 'POTONG_GAJI') {
        rekeningKode = 'POTONG_GAJI';
        namaRekening = 'Potong Gaji (Non-Kas)';
      } else {
        const useKasPt = Boolean(body.terkaitKasPt);
        const kode = String(body.rekeningKode || 'MANUAL_TAMBANG').trim();
        if (useKasPt && kode && kode !== 'MANUAL_TAMBANG') {
          const rek = db.rekening.find((r) => r.kode.toUpperCase() === kode.toUpperCase());
          if (!rek) throw new Error(`Rekening "${kode}" tidak ditemukan`);
          if (rek.isVirtual || rek.kode === 'BON01' || rek.kode === 'TIT01') {
            throw new Error('Pilih rekening Kas/Bank riil perusahaan');
          }
          if (rek.status !== 'AKTIF') throw new Error(`Rekening "${rek.nama}" berstatus NONAKTIF`);
          if (jenis === 'KASBON') {
            rek.saldoSaatIni -= nominal;
          } else {
            rek.saldoSaatIni += nominal;
          }
          terkaitKasPt = true;
          rekeningKode = rek.kode;
          namaRekening = rek.nama;
        } else {
          rekeningKode = 'MANUAL_TAMBANG';
          namaRekening = 'Buku Kas Tambang (Terpisah dari Kas PT)';
        }
      }

      const item = {
        id: `MKT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        idKaryawanTambang: worker.id,
        namaKaryawanTambang: worker.nama,
        tanggal,
        jenis: jenis as 'KASBON' | 'BAYAR_KASBON' | 'POTONG_GAJI',
        nominal,
        terkaitKasPt,
        rekeningKode,
        namaRekening,
        keterangan: String(body.keterangan || '').trim() || undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.mutasiKaryawanTambang.unshift(item);

      if (terkaitKasPt && rekeningKode) {
        db.auditLogs.unshift({
          id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: nowIso,
          tanggal: todayDmy,
          jam,
          user: 'KasirWap',
          jenisTransaksi: jenis === 'KASBON' ? 'CREATE' : 'PAYMENT',
          idTransaksi: item.id,
          rekeningTerkait: rekeningKode,
          detail:
            jenis === 'KASBON'
              ? `Kasbon Karyawan Tambang: ${worker.nama} (${tanggal}) sebesar Rp ${nominal.toLocaleString('id-ID')} keluar dari ${namaRekening}`
              : `Bayar Kasbon Karyawan Tambang: ${worker.nama} (${tanggal}) sebesar Rp ${nominal.toLocaleString('id-ID')} masuk ke ${namaRekening}`,
          nominal,
        });
      }

      return item;
    });
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/tambang/mutasi/:id', async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.mutasiKaryawanTambang)) db.mutasiKaryawanTambang = [];
      const idx = db.mutasiKaryawanTambang.findIndex((m) => m.id === id);
      if (idx === -1) throw new Error('Mutasi rekening koran karyawan tambang tidak ditemukan');
      const m = db.mutasiKaryawanTambang[idx];
      const { tanggal: todayDmy, iso: nowIso, jam } = getWIBDateTime();

      if (m.terkaitKasPt && m.rekeningKode) {
        const rek = db.rekening.find(
          (r) => r.kode.toUpperCase() === m.rekeningKode!.toUpperCase()
        );
        if (rek) {
          if (m.jenis === 'KASBON') {
            rek.saldoSaatIni += Number(m.nominal) || 0;
          } else if (m.jenis === 'BAYAR_KASBON') {
            rek.saldoSaatIni -= Number(m.nominal) || 0;
          }
          db.auditLogs.unshift({
            id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            tanggal: todayDmy,
            jam,
            user: 'KasirWap',
            jenisTransaksi: 'VOID',
            idTransaksi: m.id,
            rekeningTerkait: rek.kode,
            detail: `Hapus ${m.jenis === 'KASBON' ? 'kasbon' : 'bayar kasbon'} karyawan tambang ${m.namaKaryawanTambang} (${m.tanggal}) — balik saldo Rp ${(Number(m.nominal) || 0).toLocaleString('id-ID')} pada ${rek.nama}`,
            nominal: Number(m.nominal) || 0,
          });
        }
      }

      db.mutasiKaryawanTambang.splice(idx, 1);
      if (!Array.isArray(db.deletedTransactionIds)) db.deletedTransactionIds = [];
      if (!db.deletedTransactionIds.includes(id)) db.deletedTransactionIds.push(id);
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Transaksi BRILink (Uang Masuk: Adm Tarik Tunai | Uang Keluar: Adm Tukar Cash Rupiah PT)
apiRouter.get('/transaksi/brilink', (_req, res) => {
  try {
    const list = TransactionService.getBrilinkList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/brilink', async (req, res) => {
  try {
    const record = await TransactionService.processBrilink(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/brilink/delete', async (req, res) => {
  try {
    const targetId = req.body?.idTransaksi || req.body?.id;
    const result = await TransactionService.deleteBrilink(String(targetId || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/brilink/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteBrilink(req.params.id);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Transaksi Uang Masuk (+) & Realisasi Penjualan Hasil Bumi Belum Putus Harga
apiRouter.get('/transaksi/uang-masuk', (_req, res) => {
  try {
    const list = TransactionService.getUangMasukList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/uang-masuk', async (req, res) => {
  try {
    const record = await TransactionService.processUangMasuk(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/uang-masuk/delete', async (req, res) => {
  try {
    const targetId = req.body?.idTransaksi || req.body?.id;
    const result = await TransactionService.deleteUangMasuk(String(targetId || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/uang-masuk/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteUangMasuk(req.params.id);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Surat Jalan & Invoice Titip Jual Mitra
apiRouter.get('/surat-jalan', async (_req, res) => {
  try {
    const list = await TransactionService.getInvoiceSuratJalanList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/surat-jalan', async (req, res) => {
  try {
    const record = await TransactionService.createInvoiceSuratJalan(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/surat-jalan/:id', async (req, res) => {
  try {
    const record = await TransactionService.updateInvoiceSuratJalan(req.params.id, req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/surat-jalan/terima-uang-buyer', async (req, res) => {
  try {
    const { idInvoice, rekeningTujuan, tanggal, nominalMasuk, catatan } = req.body;
    const record = await TransactionService.terimaUangBuyerSuratJalan(idInvoice, {
      rekeningTujuan,
      tanggal,
      nominalMasuk,
      catatan,
    });
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/surat-jalan/batal-terima-uang-buyer', async (req, res) => {
  try {
    const { idInvoice } = req.body;
    const record = await TransactionService.batalTerimaUangBuyerSuratJalan(idInvoice);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/surat-jalan/cairkan', async (req, res) => {
  try {
    const { idInvoice, rekeningSumber, tanggal, catatArusKas } = req.body;
    const record = await TransactionService.cairkanInvoiceSuratJalan(idInvoice, {
      rekeningSumber,
      tanggal,
      catatArusKas,
    });
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/surat-jalan/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteInvoiceSuratJalan(req.params.id);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Rekap CTR Surat Jalan (REKAP CTR WAP)
apiRouter.get('/rekap-ctr', async (_req, res) => {
  try {
    const list = await TransactionService.getRekapCtrList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.put('/rekap-ctr', async (req, res) => {
  try {
    const contracts = Array.isArray(req.body?.contracts) ? req.body.contracts : [];
    const saved = await TransactionService.saveRekapCtrList(contracts);
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/rekap-ctr/sync', async (_req, res) => {
  try {
    const result = await TransactionService.syncRekapCtrFromErp();
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// TAGIHAN PIUTANG MITRA (JADWAL RUTIN SENIN)
// ==========================================
apiRouter.get('/tagihan-piutang-mitra', (_req, res) => {
  try {
    const summary = TransactionService.getTagihanPiutangMitraSummary();
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tagihan-piutang-mitra', async (req, res) => {
  try {
    const result = await TransactionService.addTagihanPiutangMitra(req.body || {});
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/tagihan-piutang-mitra/:id', async (req, res) => {
  try {
    const id = decodeURIComponent(String(req.params.id || ''));
    const summary = await TransactionService.updateTagihanPiutangMitra(id, req.body || {});
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tagihan-piutang-mitra/:id/ditagihkan', async (req, res) => {
  try {
    const id = decodeURIComponent(String(req.params.id || ''));
    const ditagihkan = req.body?.ditagihkan !== false;
    const rawFmt = String(req.body?.format || 'MANUAL').toUpperCase();
    const format = (['PDF', 'JPG', 'PNG', 'MANUAL'].includes(rawFmt) ? rawFmt : 'MANUAL') as
      | 'PDF'
      | 'JPG'
      | 'PNG'
      | 'MANUAL';
    const summary = await TransactionService.setTagihanPiutangDitagihkan(id, { ditagihkan, format });
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/tagihan-piutang-mitra/:id', async (req, res) => {
  try {
    const id = decodeURIComponent(String(req.params.id || ''));
    const result = await TransactionService.removeTagihanPiutangMitra([id]);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tagihan-piutang-mitra/remove-bulk', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const result = await TransactionService.removeTagihanPiutangMitra(ids);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Penjualan / Pengiriman Hasil Bumi Keluar Gudang & Ringkasan Bulanan
apiRouter.get('/transaksi/penjualan-hasil-bumi', (_req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.penjualanHasilBumi) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/penjualan-hasil-bumi', async (req, res) => {
  try {
    const record = await TransactionService.processPenjualanHasilBumi(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/transaksi/penjualan-hasil-bumi/:noPenjualan/finalisasi', async (req, res) => {
  try {
    const result = await TransactionService.updateFinalisasiPenjualanHasilBumi(
      req.params.noPenjualan,
      req.body
    );
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/penjualan-hasil-bumi/:noPenjualan', async (req, res) => {
  try {
    const result = await TransactionService.deletePenjualanHasilBumi(req.params.noPenjualan);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/laporan/ringkasan-hasil-bumi-bulanan', (req, res) => {
  try {
    const { bulan, tahun, kodeKomoditas } = req.query;
    const summary = TransactionService.getRingkasanStokHasilBumiBulanan({
      bulan: bulan ? Number(bulan) : undefined,
      tahun: tahun ? Number(tahun) : undefined,
      kodeKomoditas: kodeKomoditas ? String(kodeKomoditas) : undefined,
    });
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/kasbon-uang', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'kasbon');
    const record = await TransactionService.processKasbonUang(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/kasbon-uang', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.kasbonUang) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Input Saldo Awal / Nota Lalu Mitra (Piutang Barang Masa Lalu & Titipan Uang/Panen)
apiRouter.post('/transaksi/nota-lalu', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'nota_lalu');
    const result = await TransactionService.processInputNotaLalu(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Daftar Bukti Nota Lalu (dengan filter nama & waktu)
apiRouter.get('/transaksi/bukti-nota-lalu', (req, res) => {
  try {
    const { idMitra, waktuFilter, beforeDate, startDate, endDate, search, hanyaNotaLalu } = req.query;
    const data = TransactionService.getDaftarBuktiNotaLalu({
      idMitra: idMitra ? String(idMitra) : undefined,
      waktuFilter: waktuFilter ? (String(waktuFilter) as any) : undefined,
      beforeDate: beforeDate ? String(beforeDate) : undefined,
      startDate: startDate ? String(startDate) : undefined,
      endDate: endDate ? String(endDate) : undefined,
      search: search ? String(search) : undefined,
      hanyaNotaLalu: hanyaNotaLalu === 'true' || hanyaNotaLalu === '1',
    });
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Bersihkan Bukti Nota Lalu & Otomatis Sinkronkan Rekening Mitra
apiRouter.post('/transaksi/bersihkan-bukti-nota-lalu', async (req, res) => {
  try {
    const result = await TransactionService.bersihkanBuktiNotaLalu(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Reset / bersihkan seluruh foto capture nota lalu yang salah dari database
apiRouter.post('/transaksi/reset-seluruh-foto-nota-salah', async (req, res) => {
  try {
    const result = await TransactionService.bersihkanSeluruhFotoNotaLaluSalah(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Ganti / unggah ulang capture foto nota lalu pada transaksi (Rekening Koran Mitra)
apiRouter.post('/transaksi/ganti-foto-nota', async (req, res) => {
  try {
    await ensureMultiAttachmentPersisted(req.body, 'nota_lalu');
    const result = await TransactionService.gantiFotoNotaTransaksi(req.body);
    res.json({ success: true, data: result, message: result.message });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Pinjam Uang dari PT ke Mitra (Masuk Saldo Titip Mitra)
apiRouter.post('/mitra/pinjam-uang', async (req, res) => {
  try {
    const result = await TransactionService.processPinjamanUangDariMitra(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/bayar-bon', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'bayar_bon');
    const record = await TransactionService.processBayarBon(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/bayar-bon', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.bayarBon) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/transfer-rekening', async (req, res) => {
  try {
    const record = await TransactionService.processTransferRekening(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/transfer-rekening', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.transferRekening) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// PENCAIRAN TITIPAN HASIL BUMI
// ==========================================
apiRouter.post('/transaksi/cairkan-titipan', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'cairkan_titipan');
    const record = await TransactionService.processPencairanTitipan(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/cairkan-titipan', (_req, res) => {
  try {
    const list = TransactionService.getPencairanTitipanList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// PENGELUARAN & BIAYA OPERASIONAL DIVISI
// ==========================================
apiRouter.post('/pengeluaran', async (req, res) => {
  try {
    await ensureAttachmentPersisted(req.body, 'pengeluaran');
    const record = await TransactionService.processPengeluaran(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/pengeluaran', (_req, res) => {
  try {
    const list = TransactionService.getPengeluaranList();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/pengeluaran/:id', async (req, res) => {
  try {
    const result = await TransactionService.deletePengeluaran(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Master Item Pengeluaran (SOLAR, OLI, SPAREPART, dll.)
apiRouter.get('/master-item-pengeluaran', (_req, res) => {
  try {
    const list = TransactionService.getMasterItemPengeluaran();
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/master-item-pengeluaran', async (req, res) => {
  try {
    const item = await TransactionService.createMasterItemPengeluaran(req.body);
    res.json({ success: true, data: item });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/master-item-pengeluaran/delete', async (req, res) => {
  try {
    const idOrNama = req.body?.idOrNama || req.body?.id || req.body?.nama;
    const result = await TransactionService.deleteMasterItemPengeluaran(String(idOrNama || ''));
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/master-item-pengeluaran/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteMasterItemPengeluaran(req.params.id);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// MASTER INVENTARIS & ARMADA KENDARAAN PT
// ==========================================
apiRouter.get('/inventaris', (_req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: db.inventaris || [] });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/inventaris', async (req, res) => {
  try {
    const {
      kode,
      namaItem,
      kategori,
      nomorPlat,
      merkTipe,
      tahunKeluaran,
      warna,
      nomorRangka,
      nomorMesin,
      driverPenanggungJawab,
      idKaryawanDriver,
      teleponDriver,
      divisi,
      tanggalPajakTahunan,
      tanggalPajakLimaTahunan,
      tanggalKir,
      kondisi,
      nilaiPerolehan,
      tanggalBeli,
      fotoItem,
      fotoStnk,
      catatan,
    } = req.body || {};

    if (!namaItem || !String(namaItem).trim()) {
      return res.status(400).json({ success: false, message: 'Nama item / kendaraan inventaris wajib diisi' });
    }

    const { iso, tanggal, jam } = getWIBDateTime();

    const created = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.inventaris)) db.inventaris = [];

      const cleanPlat = nomorPlat ? String(nomorPlat).trim().toUpperCase() : '';
      if (
        cleanPlat &&
        cleanPlat !== '-' &&
        db.inventaris.some(
          (item) => (item.nomorPlat || '').replace(/\s+/g, '').toUpperCase() === cleanPlat.replace(/\s+/g, '')
        )
      ) {
        throw new Error(`Kendaraan dengan Nomor Plat ${cleanPlat} sudah terdaftar di Inventaris PT`);
      }

      let maxNum = 0;
      for (const inv of db.inventaris) {
        const m = /^INV-(\d+)$/i.exec(inv.kode || '');
        if (m) {
          const n = parseInt(m[1], 10);
          if (!Number.isNaN(n) && n > maxNum) maxNum = n;
        }
      }
      const cleanKode = kode
        ? String(kode).trim().toUpperCase()
        : `INV-${String(maxNum + 1).padStart(3, '0')}`;

      const newItem = {
        id: `INV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
        kode: cleanKode,
        namaItem: String(namaItem).trim(),
        kategori: kategori || 'TRUCK_ANGKUTAN',
        nomorPlat: cleanPlat || '-',
        merkTipe: String(merkTipe || '-').trim(),
        tahunKeluaran: String(tahunKeluaran || '-').trim(),
        warna: warna ? String(warna).trim() : '',
        nomorRangka: nomorRangka ? String(nomorRangka).trim().toUpperCase() : '',
        nomorMesin: nomorMesin ? String(nomorMesin).trim().toUpperCase() : '',
        driverPenanggungJawab: String(driverPenanggungJawab || '-').trim(),
        idKaryawanDriver: idKaryawanDriver ? String(idKaryawanDriver).trim() : undefined,
        teleponDriver: teleponDriver ? String(teleponDriver).trim() : '',
        divisi: String(divisi || 'Wijaya Transport').trim(),
        tanggalPajakTahunan: String(tanggalPajakTahunan || '').trim(),
        tanggalPajakLimaTahunan: tanggalPajakLimaTahunan ? String(tanggalPajakLimaTahunan).trim() : '',
        tanggalKir: tanggalKir ? String(tanggalKir).trim() : '',
        kondisi: kondisi || 'BAIK',
        nilaiPerolehan: nilaiPerolehan !== undefined ? Math.max(0, Number(nilaiPerolehan) || 0) : 0,
        tanggalBeli: tanggalBeli ? String(tanggalBeli).trim() : '',
        fotoItem: fotoItem || undefined,
        fotoStnk: fotoStnk || undefined,
        catatan: catatan ? String(catatan).trim() : '',
        status: 'AKTIF' as const,
        createdAt: iso,
        updatedAt: iso,
      };

      db.inventaris.unshift(newItem);

      db.auditLogs.unshift({
        id: `LOG-INV-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin Inventaris',
        jenisTransaksi: 'CREATE',
        idTransaksi: newItem.kode,
        detail: `Tambah Inventaris PT: ${newItem.namaItem} (${newItem.nomorPlat !== '-' ? newItem.nomorPlat : newItem.kode}) — Driver: ${newItem.driverPenanggungJawab}, Tahun: ${newItem.tahunKeluaran}`,
        nominal: newItem.nilaiPerolehan || 0,
      });

      return newItem;
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/inventaris/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const { iso, tanggal, jam } = getWIBDateTime();

    const updated = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.inventaris)) db.inventaris = [];
      const item = db.inventaris.find((inv) => inv.id === id || inv.kode === id);
      if (!item) throw new Error('Item inventaris tidak ditemukan');

      if (body.nomorPlat !== undefined) {
        const cleanPlat = String(body.nomorPlat || '').trim().toUpperCase();
        if (
          cleanPlat &&
          cleanPlat !== '-' &&
          db.inventaris.some(
            (other) =>
              other.id !== item.id &&
              (other.nomorPlat || '').replace(/\s+/g, '').toUpperCase() === cleanPlat.replace(/\s+/g, '')
          )
        ) {
          throw new Error(`Nomor Plat ${cleanPlat} sudah digunakan pada unit inventaris lain`);
        }
        item.nomorPlat = cleanPlat || '-';
      }

      if (body.namaItem !== undefined && String(body.namaItem).trim()) {
        item.namaItem = String(body.namaItem).trim();
      }
      if (body.kategori !== undefined) item.kategori = body.kategori;
      if (body.merkTipe !== undefined) item.merkTipe = String(body.merkTipe || '-').trim();
      if (body.tahunKeluaran !== undefined) item.tahunKeluaran = String(body.tahunKeluaran || '-').trim();
      if (body.warna !== undefined) item.warna = String(body.warna || '').trim();
      if (body.nomorRangka !== undefined) item.nomorRangka = String(body.nomorRangka || '').trim().toUpperCase();
      if (body.nomorMesin !== undefined) item.nomorMesin = String(body.nomorMesin || '').trim().toUpperCase();
      if (body.driverPenanggungJawab !== undefined) {
        item.driverPenanggungJawab = String(body.driverPenanggungJawab || '-').trim();
      }
      if (body.idKaryawanDriver !== undefined) {
        item.idKaryawanDriver = body.idKaryawanDriver ? String(body.idKaryawanDriver).trim() : undefined;
      }
      if (body.teleponDriver !== undefined) item.teleponDriver = String(body.teleponDriver || '').trim();
      if (body.divisi !== undefined) item.divisi = String(body.divisi || 'Wijaya Transport').trim();
      if (body.tanggalPajakTahunan !== undefined) {
        item.tanggalPajakTahunan = String(body.tanggalPajakTahunan || '').trim();
      }
      if (body.tanggalPajakLimaTahunan !== undefined) {
        item.tanggalPajakLimaTahunan = String(body.tanggalPajakLimaTahunan || '').trim();
      }
      if (body.tanggalKir !== undefined) item.tanggalKir = String(body.tanggalKir || '').trim();
      if (body.kondisi !== undefined) item.kondisi = body.kondisi;
      if (body.nilaiPerolehan !== undefined) {
        item.nilaiPerolehan = Math.max(0, Number(body.nilaiPerolehan) || 0);
      }
      if (body.tanggalBeli !== undefined) item.tanggalBeli = String(body.tanggalBeli || '').trim();
      if (body.fotoItem !== undefined) item.fotoItem = body.fotoItem || undefined;
      if (body.fotoStnk !== undefined) item.fotoStnk = body.fotoStnk || undefined;
      if (body.catatan !== undefined) item.catatan = String(body.catatan || '').trim();
      if (body.status !== undefined) item.status = body.status;

      item.updatedAt = iso;

      db.auditLogs.unshift({
        id: `LOG-INV-UPD-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin Inventaris',
        jenisTransaksi: 'UPDATE',
        idTransaksi: item.kode,
        detail: `Update Profil Inventaris: ${item.namaItem} (${item.nomorPlat}) — Driver: ${item.driverPenanggungJawab}, Pajak: ${item.tanggalPajakTahunan || '-'}`,
        nominal: item.nilaiPerolehan || 0,
      });

      return item;
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/inventaris/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { iso, tanggal, jam } = getWIBDateTime();

    const result = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.inventaris)) db.inventaris = [];
      const idx = db.inventaris.findIndex((inv) => inv.id === id || inv.kode === id);
      if (idx === -1) throw new Error('Item inventaris tidak ditemukan');
      const removed = db.inventaris[idx];
      db.inventaris.splice(idx, 1);

      db.auditLogs.unshift({
        id: `LOG-INV-DEL-${Date.now()}`,
        timestamp: iso,
        tanggal,
        jam,
        user: 'Admin Inventaris',
        jenisTransaksi: 'VOID',
        idTransaksi: removed.kode,
        detail: `Hapus Item Inventaris PT: ${removed.namaItem} (${removed.nomorPlat})`,
        nominal: 0,
      });

      return { id: removed.id, kode: removed.kode, namaItem: removed.namaItem };
    });

    res.json({ success: true, data: result, message: 'Item inventaris berhasil dihapus' });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// EDIT / NEGO TRANSAKSI DARI REKENING KORAN MITRA
// ==========================================
apiRouter.put('/transaksi/update-statement-entry', async (req, res) => {
  try {
    const result = await TransactionService.updateTransactionFromStatement(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// UNIVERSAL DETAIL & EDIT TRANSAKSI (NOMINAL, TONASE, QTY, HARGA, REKENING, TANGGAL)
// ==========================================
apiRouter.get('/transaksi/detail', (req, res) => {
  try {
    const id = String(req.query.id || '').trim();
    const jenis = req.query.jenis ? String(req.query.jenis).trim() : undefined;
    const data = TransactionService.getTransactionDetail(id, jenis);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/detail', (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    const jenis = req.body?.jenis ? String(req.body.jenis).trim() : undefined;
    const data = TransactionService.getTransactionDetail(id, jenis);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/edit-detail', async (req, res) => {
  try {
    const result = await TransactionService.editTransactionDetail(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/transaksi/edit-detail', async (req, res) => {
  try {
    const result = await TransactionService.editTransactionDetail(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/delete-universal', async (req, res) => {
  try {
    const idTransaksi = String(req.body?.idTransaksi || req.body?.id || '').trim();
    const jenis = req.body?.jenis ? String(req.body.jenis).trim() : undefined;
    const result = await TransactionService.deleteTransactionUniversal({ idTransaksi, jenis });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/transaksi/universal/:id', async (req, res) => {
  try {
    const idTransaksi = String(req.params.id || '').trim();
    const jenis = req.query.jenis ? String(req.query.jenis).trim() : undefined;
    const result = await TransactionService.deleteTransactionUniversal({ idTransaksi, jenis });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// PROFIL PERUSAHAAN (PT. WIJAYA AGRO PERKASA)
// ==========================================
apiRouter.get('/profil-perusahaan', (_req, res) => {
  try {
    const profile = TransactionService.getProfilPerusahaan();
    res.json({ success: true, data: profile });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.put('/profil-perusahaan', async (req, res) => {
  try {
    const profile = await TransactionService.updateProfilPerusahaan(req.body);
    res.json({ success: true, data: profile });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// REKENING KORAN MITRA & DASHBOARD
// ==========================================
apiRouter.get('/rekening-koran-mitra/:id', (req, res) => {
  try {
    const summary = TransactionService.getRekeningKoranMitra(req.params.id);
    res.json({ success: true, data: summary });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/dashboard', (req, res) => {
  try {
    const stats = TransactionService.getDashboardStats();
    res.json({ success: true, data: stats });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/laporan/arus-kas-harian', (req, res) => {
  try {
    const tanggal = req.query.tanggal as string | undefined;
    const data = TransactionService.getRekapHarianKas(tanggal);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Rekapan Semua Transaksi Terpadu (Semua Transaksi Hari Ini / Filter Tanggal, Arus Uang, Jenis, Nama)
apiRouter.get('/transaksi/semua', (req, res) => {
  try {
    const { tanggal, arusUang, kategori, pihakTerkait, search, hanyaKasir } = req.query as {
      tanggal?: string;
      arusUang?: string;
      kategori?: string;
      pihakTerkait?: string;
      search?: string;
      hanyaKasir?: string;
    };
    const result = TransactionService.getAllUnifiedTransactions({
      tanggal,
      arusUang,
      kategori,
      pihakTerkait,
      search,
      hanyaKasir: hanyaKasir === 'true' || hanyaKasir === '1',
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/audit-logs', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: db.auditLogs });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// MASTER KARYAWAN & PENGGAJIAN
// ==========================================
apiRouter.get('/karyawan', (req, res) => {
  try {
    const db = dbManager.get();
    const list = (db.karyawan || []).map((k) => {
      const mitraId = k.idMitraTerkait || `MTR-${k.id}`;
      const outstandingBarang =
        (db.penjualan || [])
          .filter((p) => p.idMitra === mitraId && p.metode === 'KASBON' && p.statusPembayaran === 'BELUM_BAYAR')
          .reduce((sum, p) => sum + (p.sisaPiutang || 0), 0) +
        (db.penjualanHasilBumi || [])
          .filter((j) => j.idMitra === mitraId && j.metodePembayaran === 'PIUTANG' && j.statusPembayaran === 'BELUM_BAYAR')
          .reduce((sum, j) => sum + (j.sisaPiutang || 0), 0);

      const outstandingUang = (db.kasbonUang || [])
        .filter((ku) => ku.idMitra === mitraId && ku.status !== 'LUNAS')
        .reduce((sum, ku) => sum + (ku.sisaKasbon || 0), 0);

      const unpaidRows = (db.upahHarian || []).filter(
        (u) => u.idKaryawan === k.id && u.status === 'TERCATAT'
      );
      const totalUpahBelumDibayar = unpaidRows.reduce((sum, u) => sum + (u.totalUpahHarian || 0), 0);
      const totalHariBelumDibayar = unpaidRows.filter((u) => !u.isSisaGajiTermin).length;
      const totalSisaGajiTermin = unpaidRows
        .filter((u) => Boolean(u.isSisaGajiTermin))
        .reduce((sum, u) => sum + (u.totalUpahHarian || 0), 0);

      const totalGajiSudahDibayar = (db.penggajian || [])
        .filter((g) => g.idKaryawan === k.id)
        .reduce(
          (sum, g) =>
            sum + (g.totalGajiKotor || (g.gajiPokok || 0) + (g.tunjangan || 0) + (g.bonus || 0)),
          0
        );

      const titipPanenKotor = (db.pembelianHasilBumi || [])
        .filter((b) => b.idMitra === mitraId && b.metodePembayaran === 'TITIP')
        .reduce((sum, b) => sum + (b.totalNominal || 0), 0);

      const hutangKulakan = (db.pembelianBarang || [])
        .filter(
          (pb) =>
            pb.idMitra === mitraId &&
            pb.metodePembayaran === 'HUTANG' &&
            pb.status !== 'LUNAS'
        )
        .reduce((sum, pb) => sum + (pb.totalNominal || 0), 0);

      const totalSudahDicairkan = (db.pencairanTitipan || [])
        .filter((pt) => pt.idMitra === mitraId)
        .reduce((sum, pt) => sum + (pt.nominalPencairan || 0), 0);

      const totalTitipHasilPanen = Math.max(0, titipPanenKotor + hutangKulakan - totalSudahDicairkan);
      const totalKasbonAktif = outstandingBarang + outstandingUang;

      return {
        ...k,
        idMitraTerkait: mitraId,
        kasbonBarang: outstandingBarang,
        kasbonUang: outstandingUang,
        totalKasbonAktif,
        totalUpahBelumDibayar,
        totalHariBelumDibayar,
        totalSisaGajiTermin,
        totalGajiSudahDibayar,
        totalTitipHasilPanen,
        saldoBersihTerpaduMitra: totalTitipHasilPanen + totalUpahBelumDibayar - totalKasbonAktif,
      };
    });
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/karyawan/rekap', (_req, res) => {
  try {
    const rekap = TransactionService.getRekapMasterKaryawan();
    res.json({ success: true, data: rekap });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/karyawan/upah-harian', (_req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.upahHarian) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan/kerja-harian', async (req, res) => {
  try {
    const result = await TransactionService.recordKerjaHarian(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/karyawan/kerja-harian/:id', async (req, res) => {
  try {
    const result = await TransactionService.updateKerjaHarian(req.params.id, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/karyawan/kerja-harian/:id', async (req, res) => {
  try {
    const result = await TransactionService.deleteKerjaHarian(req.params.id);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan/kerja-harian/batch', async (req, res) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows)) throw new Error('Format data batch harus berupa array rows');
    const results = [];
    for (const r of rows) {
      const resRow = await TransactionService.recordKerjaHarian(r);
      results.push(resRow);
    }
    res.json({ success: true, data: results, count: results.length });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/karyawan/:id/detail-harian', (req, res) => {
  try {
    const detail = TransactionService.getDetailHarianKaryawan(req.params.id);
    res.json({ success: true, data: detail });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan/:id/settle-gaji', async (req, res) => {
  try {
    const record = await TransactionService.settleHakUpahKaryawan({
      ...req.body,
      idKaryawan: req.params.id,
    });
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan/penggajian/:idPayroll/kembalikan-titip-ke-belum-cair', async (req, res) => {
  try {
    const idPayroll = String(req.params.idPayroll || '').trim();
    if (!idPayroll) {
      return res.status(400).json({ success: false, message: 'ID Slip Penggajian wajib diisi.' });
    }
    const { nominalDikembalikan, keterangan } = req.body || {};
    const result = await TransactionService.kembalikanTitipGajiKeBelumCair({
      idPayroll,
      nominalDikembalikan:
        nominalDikembalikan !== undefined && nominalDikembalikan !== null && nominalDikembalikan !== ''
          ? Number(nominalDikembalikan)
          : undefined,
      keterangan: typeof keterangan === 'string' ? keterangan : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan/penggajian/:idPayroll/lepas-upah-harian', async (req, res) => {
  try {
    const idPayroll = String(req.params.idPayroll || '').trim();
    if (!idPayroll) {
      return res.status(400).json({ success: false, message: 'ID Slip Penggajian wajib diisi.' });
    }
    const { upahHarianIds, periodeBulanBaru, alasan } = req.body || {};
    const result = await TransactionService.lepasUpahHarianDariSlip({
      idPayroll,
      upahHarianIds: Array.isArray(upahHarianIds) ? upahHarianIds : [],
      periodeBulanBaru: typeof periodeBulanBaru === 'string' ? periodeBulanBaru : undefined,
      alasan: typeof alasan === 'string' ? alasan : undefined,
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/karyawan', async (req, res) => {
  try {
    const {
      nik,
      nama,
      jabatan,
      divisi,
      departemen,
      telepon,
      alamat,
      tanggalMasuk,
      catatan,
      fotoUrl,
    } = req.body;
    if (!nama || !jabatan) {
      return res.status(400).json({ success: false, message: 'Nama dan Jabatan karyawan wajib diisi' });
    }

    const created = await dbManager.executeTransaction((db) => {
      if (!db.karyawan) db.karyawan = [];
      const cleanNik = nik ? String(nik).trim().toUpperCase() : `KRY-${String(db.karyawan.length + 1).padStart(3, '0')}`;
      if (db.karyawan.some((k) => k.nik === cleanNik)) {
        throw new Error(`Karyawan dengan NIK ${cleanNik} sudah terdaftar`);
      }

      let id = `KRY-${Date.now().toString().slice(-6)}`;
      while ((db.karyawan || []).some((k) => k.id === id) || (db.mitra || []).some((m) => m.id === `MTR-${id}`)) {
        id = `KRY-${Math.floor(100000 + Math.random() * 900000)}`;
      }
      const idMitra = `MTR-${id}`;
      const rawDiv = String(divisi || departemen || 'Gudang Wijaya Agro').trim();
      const selectedDivisi = rawDiv || 'Gudang Wijaya Agro';
      const tglMasukVal = tanggalMasuk || getWIBDateTime().tanggal;

      const initialRiwayat: RiwayatDivisiKaryawan[] = [
        {
          id: `RWD-${Date.now()}`,
          tanggal: tglMasukVal,
          divisiBaru: selectedDivisi,
          jabatanBaru: String(jabatan).trim(),
          catatan: 'Penempatan divisi awal karyawan',
        },
      ];

      const newKaryawan: any = {
        id,
        nik: cleanNik,
        nama: String(nama).trim(),
        jabatan: String(jabatan).trim(),
        divisi: selectedDivisi,
        departemen: selectedDivisi,
        gajiPokok: 0,
        tunjanganTetap: 0,
        telepon: telepon || '-',
        alamat: alamat || '-',
        tanggalMasuk: tglMasukVal,
        status: 'AKTIF',
        fotoUrl: fotoUrl ? String(fotoUrl) : undefined,
        riwayatDivisi: initialRiwayat,
        idMitraTerkait: idMitra,
        catatan: catatan || '',
      };

      db.karyawan.push(newKaryawan);

      // Otomatis hubungkan ke entitas Mitra yang sudah ada atau buat baru (1 Akun Terpadu: Karyawan dan Mitra)
      const existingMitraIdx = db.mitra.findIndex(
        (m) =>
          m.id === idMitra ||
          m.kode === cleanNik ||
          (!m.isAnakPerusahaan &&
            m.role !== 'ANAK_PERUSAHAAN' &&
            String(m.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim().toLowerCase() ===
              newKaryawan.nama.toLowerCase())
      );
      if (existingMitraIdx >= 0) {
        newKaryawan.idMitraTerkait = db.mitra[existingMitraIdx].id;
        db.mitra[existingMitraIdx].nama = newKaryawan.nama;
        db.mitra[existingMitraIdx].role = 'KARYAWAN';
        db.mitra[existingMitraIdx].isKaryawan = true;
        db.mitra[existingMitraIdx].idKaryawanTerkait = newKaryawan.id;
        if (newKaryawan.fotoUrl) {
          db.mitra[existingMitraIdx].fotoUrl = newKaryawan.fotoUrl;
        }
        if (newKaryawan.telepon && newKaryawan.telepon !== '-') {
          db.mitra[existingMitraIdx].telepon = newKaryawan.telepon;
        }
        if (newKaryawan.alamat && newKaryawan.alamat !== '-') {
          db.mitra[existingMitraIdx].alamat = newKaryawan.alamat;
        }
        db.mitra[existingMitraIdx].status = 'AKTIF';
        db.mitra[existingMitraIdx].catatan = isExcludedFromDivisi(newKaryawan.divisi)
          ? `Karyawan Anak Perusahaan: ${newKaryawan.jabatan} (${newKaryawan.divisi})`
          : `Karyawan: ${newKaryawan.jabatan} (Divisi ${newKaryawan.divisi})`;
      } else {
        db.mitra.push({
          id: idMitra,
          kode: cleanNik,
          nama: newKaryawan.nama,
          role: 'KARYAWAN',
          telepon: newKaryawan.telepon,
          alamat: newKaryawan.alamat,
          status: 'AKTIF',
          fotoUrl: newKaryawan.fotoUrl,
          isKaryawan: true,
          idKaryawanTerkait: newKaryawan.id,
          catatan: isExcludedFromDivisi(newKaryawan.divisi)
            ? `Karyawan Anak Perusahaan: ${newKaryawan.jabatan} (${newKaryawan.divisi})`
            : `Karyawan: ${newKaryawan.jabatan} (Divisi ${newKaryawan.divisi})`,
        });
      }

      return newKaryawan;
    });

    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

async function executeUpdateProfilKaryawan(id: string, body: any) {
  const {
    nik,
    nama,
    jabatan,
    divisi,
    departemen,
    telepon,
    alamat,
    tanggalMasuk,
    status,
    catatan,
    fotoUrl,
    catatanMutasiDivisi,
    tanggalEfektifMutasi,
    periodeBulanMutasi,
  } = body || {};

  return dbManager.executeTransaction((db) => {
    const kry = (db.karyawan || []).find((k) => k.id === id);
    if (!kry) throw new Error(`Karyawan dengan ID ${id} tidak ditemukan`);

    const oldDivisi = String(kry.divisi || kry.departemen || 'Gudang Wijaya Agro').trim();
    const oldJabatan = String(kry.jabatan || '').trim();
    const oldNama = kry.nama;
    const oldNik = kry.nik;

    if (nik) {
      const cleanNik = String(nik).trim().toUpperCase();
      if (cleanNik !== kry.nik && db.karyawan.some((k) => k.id !== kry.id && k.nik === cleanNik)) {
        throw new Error(`NIK ${cleanNik} sudah digunakan oleh karyawan lain`);
      }
      kry.nik = cleanNik;
    }
    if (nama) kry.nama = String(nama).trim();
    if (jabatan) kry.jabatan = String(jabatan).trim();

    let newDivisi = oldDivisi;
    if (divisi) {
      newDivisi = String(divisi).trim();
      kry.divisi = newDivisi;
      kry.departemen = newDivisi;
    } else if (departemen) {
      newDivisi = String(departemen).trim();
      kry.divisi = newDivisi;
      kry.departemen = newDivisi;
    }

    kry.gajiPokok = 0;
    kry.tunjanganTetap = 0;
    if (telepon !== undefined) kry.telepon = telepon || '-';
    if (alamat !== undefined) kry.alamat = alamat || '-';
    if (tanggalMasuk) kry.tanggalMasuk = String(tanggalMasuk).trim();
    if (status) kry.status = status;
    if (catatan !== undefined) kry.catatan = catatan;
    if (fotoUrl !== undefined) {
      kry.fotoUrl = fotoUrl ? String(fotoUrl) : undefined;
    }

    // Rekam riwayat upgrade / mutasi divisi & jabatan lintas bulan
    if (!Array.isArray(kry.riwayatDivisi)) {
      kry.riwayatDivisi = [];
    }
    const newJabatan = String(kry.jabatan || '').trim();
    const isDivisiChanged = newDivisi !== oldDivisi;
    const isJabatanChanged = newJabatan !== oldJabatan;
    const hasMutasiNote = Boolean(catatanMutasiDivisi && String(catatanMutasiDivisi).trim());

    if (isDivisiChanged || isJabatanChanged || hasMutasiNote) {
      const now = getWIBDateTime();
      const tglMutasi = tanggalEfektifMutasi ? String(tanggalEfektifMutasi).trim() : now.tanggal;
      const defaultNote = isDivisiChanged
        ? `Upgrade / mutasi divisi dari ${oldDivisi} ke ${newDivisi}`
        : isJabatanChanged
        ? `Perubahan jabatan dari ${oldJabatan} menjadi ${newJabatan}`
        : 'Pembaruan profil penempatan karyawan';

      // Jika riwayat masih kosong, simpan juga jejak divisi asal agar histori bulan sebelumnya terlihat utuh
      if (kry.riwayatDivisi.length === 0 && isDivisiChanged) {
        kry.riwayatDivisi.push({
          id: `RWD-INIT-${Date.now() - 1}`,
          tanggal: kry.tanggalMasuk || now.tanggal,
          divisiBaru: oldDivisi,
          jabatanBaru: oldJabatan,
          catatan: `Penempatan sebelumnya di ${oldDivisi}`,
        });
      }

      kry.riwayatDivisi.push({
        id: `RWD-${Date.now()}`,
        tanggal: tglMutasi,
        periodeBulan: periodeBulanMutasi ? String(periodeBulanMutasi).trim() : undefined,
        divisiSebelumnya: oldDivisi,
        divisiBaru: newDivisi,
        jabatanSebelumnya: oldJabatan,
        jabatanBaru: newJabatan,
        catatan: hasMutasiNote ? String(catatanMutasiDivisi).trim() : defaultNote,
      });

      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `AUD-${Date.now()}`,
        timestamp: new Date().toISOString(),
        tanggal: now.tanggal,
        jam: now.jam,
        user: 'BOS / ADMIN',
        jenisTransaksi: 'UPDATE',
        idTransaksi: kry.id,
        detail: `[${isDivisiChanged ? 'UPGRADE DIVISI' : 'PROFIL KARYAWAN'}] ${kry.nama} (${kry.nik}): ${
          hasMutasiNote ? String(catatanMutasiDivisi).trim() : defaultNote
        }`,
        nominal: 0,
      });
    }

    // Sinkronkan perubahan nama/NIK di log upah harian & penggajian
    if (kry.nama !== oldNama || kry.nik !== oldNik) {
      for (const u of db.upahHarian || []) {
        if (u.idKaryawan === kry.id) {
          u.namaKaryawan = kry.nama;
          u.nikKaryawan = kry.nik;
        }
      }
      for (const g of db.penggajian || []) {
        if (g.idKaryawan === kry.id) {
          g.namaKaryawan = kry.nama;
          g.nikKaryawan = kry.nik;
        }
      }
    }

    // Sync ke entitas Mitra terpadu (Role: Karyawan dan Mitra)
    const mitraId = kry.idMitraTerkait || `MTR-${kry.id}`;
    const mtr = db.mitra.find(
      (m) =>
        m.id === mitraId ||
        m.idKaryawanTerkait === kry.id ||
        m.kode === oldNik ||
        m.kode === kry.nik ||
        (!m.isAnakPerusahaan &&
          m.role !== 'ANAK_PERUSAHAAN' &&
          String(m.nama || '').replace(/\s*\(Karyawan\)$/i, '').trim().toLowerCase() ===
            kry.nama.toLowerCase())
    );
    if (mtr) {
      kry.idMitraTerkait = mtr.id;
      mtr.nama = kry.nama;
      mtr.kode = kry.nik || mtr.kode;
      mtr.role = 'KARYAWAN';
      mtr.isKaryawan = true;
      mtr.idKaryawanTerkait = kry.id;
      if (fotoUrl !== undefined) mtr.fotoUrl = kry.fotoUrl;
      if (kry.telepon && kry.telepon !== '-') mtr.telepon = kry.telepon;
      if (kry.alamat && kry.alamat !== '-') mtr.alamat = kry.alamat;
      mtr.status = kry.status;
      mtr.catatan = `Karyawan: ${kry.jabatan} (Divisi ${kry.divisi || kry.departemen})`;
    } else {
      db.mitra.push({
        id: mitraId,
        kode: kry.nik || kry.id,
        nama: kry.nama,
        role: 'KARYAWAN',
        telepon: kry.telepon || '-',
        alamat: kry.alamat || '-',
        status: kry.status || 'AKTIF',
        fotoUrl: kry.fotoUrl,
        isKaryawan: true,
        idKaryawanTerkait: kry.id,
        catatan: `Karyawan: ${kry.jabatan} (Divisi ${kry.divisi || kry.departemen})`,
      });
    }

    return kry;
  });
}

apiRouter.post('/karyawan/update-profil', async (req, res) => {
  try {
    const id = String(req.body?.id || req.body?.idKaryawan || '').trim();
    if (!id) {
      return res.status(400).json({ success: false, message: 'ID karyawan wajib disertakan' });
    }
    const updated = await executeUpdateProfilKaryawan(id, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Pemindahbukuan Piutang / Bon Karyawan Anak Perusahaan (mis. DP Parabot) ke Rekening Koran Anak Perusahaan
apiRouter.post('/karyawan/pemindahbukuan-anak-perusahaan', async (req, res) => {
  try {
    const result = await TransactionService.pemindahbukuanBonAnakPerusahaan(req.body || {});
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.put('/karyawan/:id', async (req, res) => {
  try {
    const updated = await executeUpdateProfilKaryawan(req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/karyawan/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updated = await dbManager.executeTransaction((db) => {
      const kry = db.karyawan.find((k) => k.id === id);
      if (!kry) throw new Error(`Karyawan dengan ID ${id} tidak ditemukan`);
      kry.status = kry.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';

      // Sync status mitra
      const mitraId = kry.idMitraTerkait || `MTR-${kry.id}`;
      const mtr = db.mitra.find((m) => m.id === mitraId || m.kode === kry.nik);
      if (mtr) {
        mtr.status = kry.status;
      }
      return kry;
    });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/karyawan/:id/permanent', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.karyawan)) db.karyawan = [];
      const idx = db.karyawan.findIndex((k) => k.id === id);
      if (idx === -1) throw new Error(`Karyawan dengan ID ${id} tidak ditemukan`);
      const kry = db.karyawan[idx];
      const mitraId = kry.idMitraTerkait || `MTR-${kry.id}`;

      // Hapus dari list karyawan
      db.karyawan.splice(idx, 1);

      // Cek apakah akun Mitra terkait memiliki histori transaksi panen / bon (Karyawan juga bisa jadi Mitra)
      if (Array.isArray(db.mitra)) {
        const mIdx = db.mitra.findIndex((m) => m.id === mitraId || m.kode === kry.nik);
        if (mIdx !== -1) {
          const targetMid = db.mitra[mIdx].id;
          const hasMitraTransactions =
            (db.pembelianHasilBumi || []).some((x) => x.idMitra === targetMid) ||
            (db.penjualan || []).some((x) => x.idMitra === targetMid) ||
            (db.kasbonUang || []).some((x) => x.idMitra === targetMid) ||
            (db.bayarBon || []).some((x) => x.idMitra === targetMid) ||
            (db.pencairanTitipan || []).some((x) => x.idMitra === targetMid);

          if (hasMitraTransactions) {
            db.mitra[mIdx].role = 'MITRA_TANI';
            db.mitra[mIdx].isKaryawan = false;
            db.mitra[mIdx].idKaryawanTerkait = undefined;
          } else {
            db.mitra.splice(mIdx, 1);
          }
        }
      }

      // Hapus catatan upah harian terkait yang belum cair
      if (Array.isArray(db.upahHarian)) {
        db.upahHarian = db.upahHarian.filter((u) => u.idKaryawan !== id);
      }

      return true;
    });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/penggajian', async (req, res) => {
  try {
    const record = await TransactionService.processPenggajian(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/penggajian/batch', async (req, res) => {
  try {
    const records = await TransactionService.processBatchPenggajianHarian(req.body);
    res.json({ success: true, data: records });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/transaksi/penggajian/bonus', async (req, res) => {
  try {
    const record = await TransactionService.processBonusKaryawan(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/penggajian', (req, res) => {
  try {
    const db = dbManager.get();
    res.json({ success: true, data: sortTransactionsByDateDesc(db.penggajian) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/transaksi/upah-harian', (req, res) => {
  try {
    const db = dbManager.get();
    let list = (db.upahHarian || []).map((u) => {
      const tglNorm = normalizeDateToDmy(u.tanggalKerja, u.tanggalKerja);
      return {
        ...u,
        tanggalKerja: tglNorm,
        hariTanggal: formatHariTanggalLabel(tglNorm) || u.hariTanggal,
      };
    });
    const { idKaryawan, divisi, bulan, tahun } = req.query;
    if (idKaryawan) {
      list = list.filter((u) => u.idKaryawan === idKaryawan);
    }
    if (divisi && divisi !== 'ALL') {
      list = list.filter((u) => u.divisi === divisi);
    }
    if (bulan && tahun) {
      const bNum = Number(bulan);
      const tNum = Number(tahun);
      list = list.filter((u) => {
        const parts = (u.tanggalKerja || '').split('/');
        return parts.length >= 3 && Number(parts[1]) === bNum && Number(parts[2]) === tNum;
      });
    }
    res.json({ success: true, data: sortTransactionsByDateDesc(list) });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/payroll/rekap-bulanan', (req, res) => {
  try {
    const bulan = req.query.bulan ? Number(req.query.bulan) : undefined;
    const tahun = req.query.tahun ? Number(req.query.tahun) : undefined;
    const divisi = req.query.divisi ? String(req.query.divisi) : undefined;
    const rekap = TransactionService.getRekapBulananPayroll({ bulan, tahun, divisi });
    res.json({ success: true, data: rekap });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// DIVISI & PERGERAKAN KEUANGAN DIVISI
// ==========================================
apiRouter.get('/divisi', (_req, res) => {
  try {
    const data = dbManager.getDivisiList();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/divisi', async (req, res) => {
  try {
    const { nama, deskripsi, penanggungJawab, logoUrl } = req.body;
    if (!nama || !nama.trim()) {
      return res.status(400).json({ success: false, message: 'Nama divisi wajib diisi' });
    }
    const created = await dbManager.addDivisi(nama, deskripsi, penanggungJawab, logoUrl);
    res.json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

const handleUpdateDivisiProfil = async (req: any, res: any) => {
  try {
    const { idOrNama, penanggungJawab, deskripsi, logoUrl } = req.body || {};
    if (!idOrNama || !String(idOrNama).trim()) {
      return res.status(400).json({ success: false, message: 'Identitas divisi wajib dikirim' });
    }
    const updated = await dbManager.updateDivisiProfil({
      idOrNama: String(idOrNama).trim(),
      penanggungJawab,
      deskripsi,
      logoUrl,
    });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
};

apiRouter.put('/divisi/profil', handleUpdateDivisiProfil);
apiRouter.post('/divisi/profil', handleUpdateDivisiProfil);

apiRouter.get('/divisi/keuangan', (_req, res) => {
  try {
    const data = TransactionService.getPergerakanKeuanganDivisi();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// PEMBERSIHAN DATA UNTUK INPUT DATA RIIL (RESET)
// ==========================================
apiRouter.post('/system/reset-data', async (_req, res) => {
  try {
    await dbManager.resetAllData();
    res.json({
      success: true,
      message: 'Seluruh data transaksi, piutang, mutasi, data mitra, dan karyawan berhasil dikosongkan. Sistem siap menerima data riil!',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// BILLBOARD / LIVE COMMAND CENTER MONITORING
// ==========================================
apiRouter.get('/billboard', (_req, res) => {
  try {
    const db = dbManager.get();
    const { tanggal: todayTanggal } = getWIBDateTime();

    // 1. Unified Real Cashflow Calculation (Single Source Formula)
    const rekapKasHariIni = TransactionService.getRekapHarianKas(todayTanggal);
    const uangMasukHariIni = rekapKasHariIni.totalUangMasuk;
    const uangKeluarHariIni = rekapKasHariIni.totalUangKeluar;

    // Real Company Balances
    const kas01 = db.rekening.find((r) => r.kode === 'KAS01');
    const bankAccounts = db.rekening.filter(
      (r) =>
        (r.kategori === 'PERUSAHAAN' || (!r.isVirtual && !r.kode.startsWith('REK-'))) &&
        !r.isVirtual &&
        !r.isRekeningTitip &&
        !r.isAnakPerusahaan &&
        r.kode !== 'KAS01' &&
        r.status === 'AKTIF'
    );
    const totalBank = bankAccounts.reduce((sum, r) => sum + r.saldoSaatIni, 0);
    const bon01 = db.rekening.find((r) => r.kode === 'BON01');
    const tit01 = db.rekening.find((r) => r.kode === 'TIT01');

    // 2. Division status
    const divisiKeuangan = TransactionService.getPergerakanKeuanganDivisi();

    // 3. Employee Jobs Today ("karyawan ini sedang bekerja untuk apa")
    const upahList = (db.upahHarian || []).slice(0, 30);
    const karyawanMap = new Map(db.karyawan.map((k) => [k.id, k]));

    const activeJobs = upahList.map((u) => {
      const kry = karyawanMap.get(u.idKaryawan);
      return {
        id: u.id,
        idKaryawan: u.idKaryawan,
        nik: u.nikKaryawan || kry?.nik || u.idKaryawan,
        namaKaryawan: u.namaKaryawan || kry?.nama || 'Karyawan',
        jabatan: u.jabatan || kry?.jabatan || '-',
        divisi: u.divisi,
        tugasPekerjaan: u.keterangan || `Operasional tugas harian di unit ${u.divisi}`,
        tanggalKerja: u.tanggalKerja,
        upahHarian: u.upahHarian,
        uangMakanLembur: u.uangMakanLembur,
        totalUpah: u.totalUpahHarian,
        status: u.status,
      };
    });

    // 4. Live Feed of System Mutations
    const liveFeed = (db.auditLogs || []).slice(0, 25).map((log) => ({
      id: log.id,
      timestamp: log.timestamp,
      tanggal: log.tanggal,
      jam: log.jam,
      user: log.user,
      jenis: log.jenisTransaksi,
      nominal: log.nominal,
      rekeningTerkait: log.rekeningTerkait || '-',
      detail: log.detail,
    }));

    // 5. Commodity Stock Volume
    const stokKomoditas = (db.stokHasilBumi || []).map((hb) => ({
      kode: hb.kode,
      nama: hb.nama,
      totalKg: hb.stok,
      totalTon: (hb.stok / 1000).toFixed(2),
      satuan: hb.satuan,
      hargaStandar: hb.hargaBeliStandar,
    }));

    res.json({
      success: true,
      data: {
        todayDate: todayTanggal,
        cashflow: {
          masuk: uangMasukHariIni,
          keluar: uangKeluarHariIni,
          net: uangMasukHariIni - uangKeluarHariIni,
          kasKasir: kas01?.saldoSaatIni || 0,
          totalBank,
          totalKasDanBank: (kas01?.saldoSaatIni || 0) + totalBank,
          piutangBon: bon01?.saldoSaatIni || 0,
          titipHasilBumi: tit01?.saldoSaatIni || 0,
        },
        divisiList: divisiKeuangan,
        karyawanJobs: activeJobs,
        liveFeed,
        stokKomoditas,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Reset / Kosongkan Data (Supplier, Karyawan, Barang Toko, Hasil Bumi)
apiRouter.post('/database/reset-clean', async (_req, res) => {
  try {
    await dbManager.resetCleanData();
    res.json({
      success: true,
      message: 'Database berhasil dikosongkan: Data supplier, karyawan, barang toko, dan hasil bumi telah dibersihkan dan siap untuk input data asli.',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Download Cadangan JSON Lengkap (Anti Kehilangan Data)
apiRouter.get('/database/backup-json', (_req, res) => {
  try {
    const { writeAuthConfig: _omitAuth, ...safeData } = dbManager.get();
    const d = new Date();
    const dateStr = d.toISOString().split('T')[0];
    const filename = `wijaya_agro_erp_backup_${dateStr}_${d.getHours()}h.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(safeData, null, 2));
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Paket Backup Full Terpadu (Raw DB + Rekap Mitra & Nota Kunci) untuk Sinkronisasi Google Sheets / Cache Darurat
apiRouter.get('/database/backup-full-bundle', (_req, res) => {
  try {
    const { writeAuthConfig: _omitAuth, ...safeDb } = dbManager.get();
    const rekapMitra = TransactionService.getRekapMasterMitra();
    const serverTime = getWIBDateTime();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      data: {
        db: safeDb,
        rekapMitra,
        serverTime,
        source: 'SERVER_LIVE',
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Rekap Eksekutif Spreadsheet TV Monitor (100% Live Integrated ERP Data — Sinkron Per Bulan)
apiRouter.get('/billboard/rekap-eksekutif', (req, res) => {
  try {
    const bulan = req.query.bulan ? Number(req.query.bulan) : undefined;
    const tahun = req.query.tahun ? Number(req.query.tahun) : undefined;
    const data = getBillboardRekapEksekutif({ periode: 'BULAN', bulan, tahun });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// TUTUP BUKU BULANAN & ARSIP LENGKAP BULANAN (NON-DESTRUKTIF)
// ==========================================
apiRouter.get('/tutup-buku', (_req, res) => {
  try {
    const data = listTutupBukuSummary();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/tutup-buku/preview', (req, res) => {
  try {
    const bulan = req.query.bulan ? Number(req.query.bulan) : undefined;
    const tahun = req.query.tahun ? Number(req.query.tahun) : undefined;
    const data = getTutupBukuPreview({ bulan, tahun });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/tutup-buku/arsip-lengkap', (req, res) => {
  try {
    const bulan = req.query.bulan ? Number(req.query.bulan) : undefined;
    const tahun = req.query.tahun ? Number(req.query.tahun) : undefined;
    const useSavedSnapshot =
      req.query.useSavedSnapshot === 'false' || req.query.useSavedSnapshot === '0' ? false : true;
    const data = getArsipTutupBukuLengkapBundle({ bulan, tahun, useSavedSnapshot });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/tutup-buku/simpan', async (req, res) => {
  try {
    const { bulan, tahun, ditutupOleh, catatanTutupBuku, sudahStokOpname } = req.body || {};
    const numBulan = Number(bulan);
    const numTahun = Number(tahun);
    if (!numBulan || numBulan < 1 || numBulan > 12 || !numTahun || numTahun < 2020) {
      return res.status(400).json({ success: false, message: 'Bulan dan tahun tutup buku tidak valid' });
    }
    const saved = await simpanTutupBukuBulanan({
      bulan: numBulan,
      tahun: numTahun,
      ditutupOleh,
      catatanTutupBuku,
      sudahStokOpname: typeof sudahStokOpname === 'boolean' ? sudahStokOpname : undefined,
    });
    res.json({
      success: true,
      message: `Arsip Tutup Buku ${saved.periodeLabel} berhasil disimpan. Seluruh saldo kas, stok hasil bumi, dan stok barang telah dikunci sebagai Modal Pembuka ${saved.periodeBerikutnyaLabel}.`,
      data: saved,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.delete('/tutup-buku/:periodeKey', async (req, res) => {
  try {
    const periodeKey = decodeURIComponent(String(req.params.periodeKey || '')).trim();
    const { dihapusOleh, alasan } = req.body || {};
    const removed = await hapusTutupBukuBulanan({ periodeKey, dihapusOleh, alasan });
    res.json({
      success: true,
      message: `Tutup Buku ${removed.periodeLabel} berhasil dibatalkan. Periode ${removed.periodeLabel} kembali terbuka dan data transaksi/saldo tetap utuh.`,
      data: removed,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal membatalkan tutup buku bulanan' });
  }
});

// Ringkasan Mutasi Semua Rekening Perusahaan Per Periode (Desember, November, Cut-off Aktif, Semua Histori)
apiRouter.get('/audit/mutasi-rekening-ringkasan', (req, res) => {
  try {
    const rawMode = String(req.query?.periodeMode || '').trim().toUpperCase();
    const periodeMode: AuditPeriodeMode | undefined =
      rawMode === 'BULAN' || rawMode === 'SEMUA_HISTORI' || rawMode === 'CUTOFF_AKTIF'
        ? (rawMode as AuditPeriodeMode)
        : undefined;
    const monthKey = String(req.query?.monthKey || '').trim() || undefined;
    const data = getRingkasanMutasiRekeningPerusahaan({ periodeMode, monthKey });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memuat ringkasan mutasi rekening' });
  }
});

// Audit Mutasi Rekening Kas & Bank Fisik (dengan Rekonsiliasi Saldo Awal + Masuk - Keluar & Filter Periode)
apiRouter.get('/audit/mutasi-rekening/:kode', (req, res) => {
  try {
    const kode = decodeURIComponent(String(req.params.kode || '')).trim();
    if (!kode) {
      return res.status(400).json({ success: false, message: 'Kode rekening wajib diisi' });
    }
    const rawMode = String(req.query?.periodeMode || '').trim().toUpperCase();
    const periodeMode: AuditPeriodeMode | undefined =
      rawMode === 'BULAN' || rawMode === 'SEMUA_HISTORI' || rawMode === 'CUTOFF_AKTIF'
        ? (rawMode as AuditPeriodeMode)
        : undefined;
    const monthKey = String(req.query?.monthKey || '').trim() || undefined;
    const data = getMutasiRekeningKas(kode, { periodeMode, monthKey });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memuat mutasi rekening' });
  }
});

// Audit Mutasi Keuangan Per Divisi (Laba/Rugi + Dropping + Saldo Berjalan)
apiRouter.get('/audit/mutasi-divisi/:namaOrKode', (req, res) => {
  try {
    const namaOrKode = decodeURIComponent(String(req.params.namaOrKode || '')).trim();
    if (!namaOrKode) {
      return res.status(400).json({ success: false, message: 'Nama atau kode divisi wajib diisi' });
    }
    const rawMode = String(req.query?.periodeMode || '').trim().toUpperCase();
    const periodeMode: AuditPeriodeMode | undefined =
      rawMode === 'BULAN' || rawMode === 'SEMUA_HISTORI' || rawMode === 'CUTOFF_AKTIF'
        ? (rawMode as AuditPeriodeMode)
        : undefined;
    const monthKey = String(req.query?.monthKey || '').trim() || undefined;
    const data = getMutasiDivisi(namaOrKode, { periodeMode, monthKey });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal memuat mutasi divisi' });
  }
});

// Rekonsiliasi 1-Klik: Sinkronkan Saldo Sistem Rekening Kas/Bank ke Hasil Mutasi Riil
apiRouter.post('/audit/mutasi-rekening/:kode/sinkron-saldo', async (req, res) => {
  try {
    const kode = decodeURIComponent(String(req.params.kode || '')).trim();
    if (!kode) {
      return res.status(400).json({ success: false, message: 'Kode rekening wajib diisi' });
    }
    const data = await sinkronkanSaldoRekeningKeMutasi(kode);
    res.json({
      success: true,
      data,
      message: `Saldo ${data.nama} (${data.kode}) berhasil disinkronkan ke hasil mutasi riil Rp ${data.saldoSesudah.toLocaleString('id-ID')}.`,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message || 'Gagal menyinkronkan saldo rekening' });
  }
});

// Download Langsung Spreadsheet Excel (.xlsx) 21-Sheet Lengkap dari Server
apiRouter.get('/database/backup-xlsx', (_req, res) => {
  try {
    const db = dbManager.get();
    const rekapMitra = TransactionService.getRekapMasterMitra();
    const serverTime = getWIBDateTime();
    const xlsxBuffer = generateFullBackupXlsxBuffer({
      db,
      rekapMitra,
      serverTime,
      source: 'SERVER_LIVE',
    });
    const safeDate = serverTime.tanggal.split('/').reverse().join('-');
    const safeHour = serverTime.jam.slice(0, 5).replace(':', '');
    const filename = `BACKUP_FULL_SPREADSHEET_WIJAYA_AGRO_${safeDate}_${safeHour}.xlsx`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(xlsxBuffer);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Pulihkan Data dari File Cadangan JSON
apiRouter.post('/database/restore-json', async (req, res) => {
  try {
    const { data } = req.body;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ success: false, message: 'Format data JSON cadangan tidak valid' });
    }
    const success = await dbManager.restoreDatabase(data);
    res.json({
      success,
      message: 'Database berhasil dipulihkan dari file JSON cadangan! Seluruh data transaksi, mitra, dan karyawan telah disinkronkan kembali.',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// SUPABASE AUTO-SYNC & PERSISTENT CLOUD DATABASE
// ==========================================

// Real-time Cross-Module & Supabase Single Source Integrity Status
apiRouter.get('/database/integrity-status', (_req, res) => {
  try {
    const status = dbManager.getIntegrityStatus();
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get Supabase status & config
apiRouter.get('/supabase/status', (_req, res) => {
  try {
    const status = supabaseSyncEngine.getStatus();
    res.json({ success: true, data: status });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update Supabase configuration (URL & API Key) - Cloud-First Smart Sync (Never Overwrites Existing Cloud Data!)
apiRouter.post('/supabase/config', async (req, res) => {
  try {
    const { url, key, autoSync } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, message: 'Supabase URL wajib diisi' });
    }
    supabaseSyncEngine.updateConfig({ url, key, autoSync });
    const testResult = await supabaseSyncEngine.testConnection();
    let initialSyncMessage = '';
    if (testResult.success) {
      try {
        const smartSync = await supabaseSyncEngine.syncSmartWithCloud(dbManager);
        if (smartSync.message) {
          initialSyncMessage = ` ${smartSync.message}`;
        }
      } catch (e: any) {
        console.warn('Initial smart sync with Supabase warning:', e);
      }
    }
    const latestStatus = supabaseSyncEngine.getStatus();
    res.json({
      success: true,
      data: latestStatus,
      cloudReconnectBundle: supabaseSyncEngine.getReconnectBundle(),
      testResult: {
        ...testResult,
        message: `${testResult.message}${initialSyncMessage}`,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Automatic silent background reconnection for Android / mobile wake-ups after container cold starts
apiRouter.post('/supabase/auto-connect', async (req, res) => {
  try {
    if (!supabaseSyncEngine.isConfigured()) {
      const { bundle, url, key } = req.body || {};
      const parsed = supabaseSyncEngine.parseReconnectBundle(bundle);
      if (parsed) {
        supabaseSyncEngine.updateConfig({
          url: parsed.url,
          key: parsed.key,
          autoSync: parsed.autoSync,
        });
      } else if (url && key) {
        supabaseSyncEngine.updateConfig({
          url: String(url),
          key: String(key),
          autoSync: true,
        });
      }
    }

    if (supabaseSyncEngine.isConfigured()) {
      await supabaseSyncEngine.ensureFreshCloudState(dbManager, 0);
    }

    const latestStatus = supabaseSyncEngine.getStatus();
    res.json({
      success: true,
      configured: latestStatus.configured,
      data: latestStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message || 'Gagal auto-connect database' });
  }
});

// Test connection to Supabase
apiRouter.post('/supabase/test', async (_req, res) => {
  try {
    const result = await supabaseSyncEngine.testConnection();
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Push entire ERP database to Supabase
apiRouter.post('/supabase/sync-push', async (_req, res) => {
  try {
    const db = dbManager.get();
    const result = await supabaseSyncEngine.pushToSupabase(db, { allowOverwrite: true });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Pull ERP database from Supabase & hydrate locally without feedback loop
apiRouter.post('/supabase/sync-pull', async (_req, res) => {
  try {
    const pullResult = await supabaseSyncEngine.pullFromSupabase();
    if (!pullResult.success || !pullResult.data) {
      return res.status(400).json({ success: false, message: pullResult.message });
    }
    await dbManager.hydrateFromSupabase(pullResult.data);
    res.json({
      success: true,
      message: 'Berhasil menarik & menyinkronkan data terbaru dari Cloud Supabase ke seluruh modul aplikasi!',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get SQL DDL Schema for Supabase SQL Editor
apiRouter.get('/supabase/sql-schema', (_req, res) => {
  try {
    const sql = supabaseSyncEngine.getSqlSchemaScript();
    res.json({ success: true, data: sql });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// All data synchronization is now managed 24/7 via Supabase Cloud PostgreSQL.

// ==========================================
// PUSAT KONTROL KASIR: KLIRING SILANG, AUDIT NAMA KEMBAR & CASH OPNAME
// ==========================================
apiRouter.get('/kontrol-kasir/overview', (_req, res) => {
  try {
    const overview = TransactionService.getSmartControlOverview();
    res.json({ success: true, data: overview });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kontrol-kasir/kliring-silang', async (req, res) => {
  try {
    const result = await TransactionService.processKliringSilangMitra(req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kontrol-kasir/kliring-massal', async (req, res) => {
  try {
    const { mitraIds } = req.body || {};
    const result = await TransactionService.processBatchKliringOtomatis(
      Array.isArray(mitraIds) ? mitraIds : undefined
    );
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kontrol-kasir/gabung-mitra', async (req, res) => {
  try {
    const result = await TransactionService.mergeDuplicateMitra(req.body);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

apiRouter.post('/kontrol-kasir/cash-opname', async (req, res) => {
  try {
    const record = await TransactionService.recordCashOpname(req.body);
    res.json({ success: true, data: record });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ==========================================
// UNIFIED HIGH-SPEED SNAPSHOT & BUKTI PHOTO OFFLOAD
// ==========================================
apiRouter.get('/erp-snapshot', (_req, res) => {
  try {
    const db = dbManager.get();

    // Ensure karyawan <-> mitra link is healthy without blocking
    let modified = false;
    for (const kry of db.karyawan || []) {
      const idMitra = kry.idMitraTerkait || `MTR-${kry.id}`;
      const existing = db.mitra.find(
        (m) =>
          m.id === idMitra ||
          m.kode === kry.nik ||
          (m.role === 'KARYAWAN' && m.nama.toLowerCase() === kry.nama.toLowerCase())
      );
      if (!existing) {
        db.mitra.push({
          id: idMitra,
          kode: kry.nik || kry.id,
          nama: kry.nama,
          role: 'KARYAWAN',
          telepon: kry.telepon || '-',
          alamat: kry.alamat || '-',
          status: kry.status || 'AKTIF',
          catatan: `Karyawan: ${kry.jabatan || 'Staff'} (Divisi ${kry.divisi || kry.departemen || 'Gudang'})`,
        });
        modified = true;
      } else if (existing.nama.endsWith(' (Karyawan)')) {
        existing.nama = kry.nama;
        modified = true;
      }
    }
    if (modified) {
      dbManager.save();
    }

    // Pre-index outstanding kasbon per mitra in O(N) instead of O(K * N)
    const outstandingBarangByMitra = new Map<string, number>();
    for (const p of db.penjualan || []) {
      if (p.metode === 'KASBON' && p.statusPembayaran === 'BELUM_BAYAR' && p.idMitra) {
        outstandingBarangByMitra.set(
          p.idMitra,
          (outstandingBarangByMitra.get(p.idMitra) || 0) + (p.sisaPiutang || 0)
        );
      }
    }
    for (const j of db.penjualanHasilBumi || []) {
      if (j.metodePembayaran === 'PIUTANG' && j.statusPembayaran === 'BELUM_BAYAR' && j.idMitra) {
        outstandingBarangByMitra.set(
          j.idMitra,
          (outstandingBarangByMitra.get(j.idMitra) || 0) + (j.sisaPiutang || 0)
        );
      }
    }
    const outstandingUangByMitra = new Map<string, number>();
    for (const ku of db.kasbonUang || []) {
      if (ku.status !== 'LUNAS' && ku.idMitra) {
        outstandingUangByMitra.set(
          ku.idMitra,
          (outstandingUangByMitra.get(ku.idMitra) || 0) + (ku.sisaKasbon || 0)
        );
      }
    }

    const karyawanEnriched = (db.karyawan || []).map((k) => {
      const mitraId = k.idMitraTerkait || `MTR-${k.id}`;
      const outstandingBarang = outstandingBarangByMitra.get(mitraId) || 0;
      const outstandingUang = outstandingUangByMitra.get(mitraId) || 0;
      return {
        ...k,
        kasbonBarang: outstandingBarang,
        kasbonUang: outstandingUang,
        totalKasbonAktif: outstandingBarang + outstandingUang,
      };
    });

    // Kategori produk summary
    const savedKat = Array.isArray(db.kategoriProduk) ? db.kategoriProduk : [];
    const produkArr = Array.isArray(db.produk) ? db.produk : [];
    const katMap = new Map<
      string,
      { nama: string; deskripsi: string; jumlahProduk: number; isSaved: boolean; tanpaStok: boolean }
    >();
    for (const k of savedKat) {
      const norm = normalizeKategoriName(k.nama);
      katMap.set(norm, {
        nama: norm,
        deskripsi: k.deskripsi || '',
        jumlahProduk: 0,
        isSaved: true,
        tanpaStok: typeof k.tanpaStok === 'boolean' ? k.tanpaStok : isKategoriAlatNonStok(norm),
      });
    }
    for (const p of produkArr) {
      const norm = normalizeKategoriName(p.kategori);
      const cur = katMap.get(norm);
      if (cur) {
        cur.jumlahProduk += 1;
      } else {
        katMap.set(norm, {
          nama: norm,
          deskripsi: '',
          jumlahProduk: 1,
          isSaved: false,
          tanpaStok: isKategoriAlatNonStok(norm),
        });
      }
    }
    if (!katMap.has('ALAT')) {
      katMap.set('ALAT', {
        nama: 'ALAT',
        deskripsi: KATEGORI_ALAT_DEFAULT_DESC,
        jumlahProduk: 0,
        isSaved: true,
        tanpaStok: true,
      });
    }
    const kategoriProduk = Array.from(katMap.values()).sort((a, b) => {
      if (b.jumlahProduk !== a.jumlahProduk) return b.jumlahProduk - a.jumlahProduk;
      return a.nama.localeCompare(b.nama, 'id');
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      data: {
        dashboard: TransactionService.getDashboardStats(),
        rekening: db.rekening || [],
        mitra: db.mitra || [],
        karyawan: karyawanEnriched,
        upahHarian: sortTransactionsByDateDesc(db.upahHarian),
        produk: db.produk || [],
        kategoriProduk,
        stokBarang: (db.stokBarang || []).map((s) => {
          const p = produkArr.find((pr) => pr.kode === s.kode);
          return {
            ...s,
            kategori: p?.kategori || s.kategori || 'LAINNYA',
            tanpaStok: isProdukTanpaStok(p || s, savedKat),
          };
        }),
        stokHasilBumi: db.stokHasilBumi || [],
        penjualan: sortTransactionsByDateDesc(db.penjualan),
        pembelianHasilBumi: sortTransactionsByDateDesc(db.pembelianHasilBumi),
        penjualanHasilBumi: sortTransactionsByDateDesc(db.penjualanHasilBumi),
        pembelianBarang: sortTransactionsByDateDesc(db.pembelianBarang),
        brilink: TransactionService.getBrilinkList(),
        uangMasuk: TransactionService.getUangMasukList(),
        pencairanTitipan: TransactionService.getPencairanTitipanList(),
        kasbonUang: sortTransactionsByDateDesc(db.kasbonUang),
        bayarBon: sortTransactionsByDateDesc(db.bayarBon),
        pengeluaran: TransactionService.getPengeluaranList(),
        masterItemPengeluaran: TransactionService.getMasterItemPengeluaran(),
        notaSilang: TransactionService.getNotaSilangList(),
        transferRekening: sortTransactionsByDateDesc(db.transferRekening),
        penggajian: sortTransactionsByDateDesc(db.penggajian),
        auditLogs: db.auditLogs || [],
        profilPerusahaan: TransactionService.getProfilPerusahaan(),
        inventaris: db.inventaris || [],
        divisiList: dbManager.getDivisiList(),
        supabaseStatus: supabaseSyncEngine.getStatus(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/bukti-image/:imageId', async (req, res) => {
  try {
    const img = await supabaseSyncEngine.getBuktiImage(req.params.imageId);
    if (!img) {
      return res.status(404).json({ success: false, message: 'Gambar bukti nota tidak ditemukan' });
    }
    res.setHeader('Content-Type', img.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.send(img.buffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Gagal memuat gambar bukti' });
  }
});

apiRouter.post('/upload-bukti', async (req, res) => {
  try {
    const { dataUrl, prefix } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ success: false, message: 'Data gambar wajib dikirim' });
    }
    // If already an external URL, Cloud DB image path, or static asset path, return accurately
    if (/^https?:\/\//i.test(dataUrl)) {
      return res.json({
        success: true,
        data: { url: dataUrl, attachment_url: dataUrl, storage: 'SUPABASE_STORAGE' },
      });
    }
    if (dataUrl.startsWith('/api/bukti-image/')) {
      return res.json({
        success: true,
        data: { url: dataUrl, attachment_url: dataUrl, storage: 'SUPABASE_CLOUD' },
      });
    }
    if (dataUrl.startsWith('/assets/')) {
      return res.json({
        success: true,
        data: { url: dataUrl, attachment_url: dataUrl, storage: 'LOCAL_ASSET' },
      });
    }
    const cloudResult = await supabaseSyncEngine.uploadBuktiImageWithStorageInfo(dataUrl, prefix || 'nota', true);
    let finalUrl: string | null = cloudResult?.url || null;
    let storageType: string = cloudResult?.storage || 'LOCAL_ASSET';
    if (!finalUrl && dataUrl.startsWith('data:image/')) {
      try {
        const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (match) {
          const contentType = match[1];
          const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
          const safePrefix = String(prefix || 'nota').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'nota';
          const filename = `${safePrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
          const destDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
          if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
          fs.writeFileSync(path.join(destDir, filename), Buffer.from(match[2], 'base64'));
          finalUrl = `/assets/aistudio/${filename}`;
        }
      } catch (e) {
        console.warn('Fallback local file save error:', e);
      }
    }
    if (!finalUrl) {
      finalUrl = dataUrl;
      storageType = 'INLINE_COMPRESSED';
    }
    res.json({
      success: true,
      data: {
        url: finalUrl,
        attachment_url: finalUrl,
        storage: storageType,
      },
    });
  } catch (err: any) {
    // Graceful fallback so cashier upload never fails
    res.json({
      success: true,
      data: {
        url: req.body?.dataUrl || '',
        attachment_url: req.body?.dataUrl || '',
        storage: 'INLINE_COMPRESSED',
      },
    });
  }
});

// ==========================================
// PORTAL EKSEKUTIF BOS & KUNCI PIN 2-PERAN (BOS vs KASIR)
// ==========================================
apiRouter.get('/bos-snapshot', (_req, res) => {
  try {
    const db = dbManager.get();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      success: true,
      data: {
        profilPerusahaan: TransactionService.getProfilPerusahaan(),
        rekening: db.rekening || [],
        stokBarang: db.stokBarang || [],
        stokHasilBumi: db.stokHasilBumi || [],
        inventaris: db.inventaris || [],
        divisiList: dbManager.getDivisiList(),
        supabaseStatus: supabaseSyncEngine.getStatus(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/bos/rekap-harian-lengkap', (req, res) => {
  try {
    const tanggal = req.query.tanggal ? String(req.query.tanggal).trim() : undefined;
    const data = TransactionService.getRekapHarianBosLengkap(tanggal);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/access/status', (_req, res) => {
  try {
    const profil = TransactionService.getProfilPerusahaan();
    const pinBos = (process.env.PIN_BOS || profil?.pinBos || '888888').trim();
    const sup = supabaseSyncEngine.getStatus();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      data: {
        namaPerusahaan: profil?.namaPerusahaan || 'PT. WIJAYA AGRO PERKASA',
        badanHukum: profil?.badanHukum || 'PT (Perseroan Terbatas)',
        logoUrl: profil?.logoUrl || '/assets/aistudio/unnamed_cbf747dc.jpg',
        wajibPinPublik: profil?.wajibPinPublik !== false,
        pinLengthHint: pinBos.length,
        supabaseConfigured: sup.configured,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/access/verify-pin', async (req, res) => {
  try {
    const inputPin = String(req.body?.pin || '').trim();
    if (!inputPin) {
      return res.status(400).json({ success: false, message: 'Masukkan sandi terlebih dahulu.' });
    }

    // If Android/client provides cached cloud credentials on a cold-started server, auto-connect & hydrate before checking PIN
    if (!supabaseSyncEngine.isConfigured()) {
      const { reconnectBundle, supabaseUrl, supabaseKey } = req.body || {};
      const parsed = supabaseSyncEngine.parseReconnectBundle(reconnectBundle);
      if (parsed) {
        supabaseSyncEngine.updateConfig({
          url: parsed.url,
          key: parsed.key,
          autoSync: parsed.autoSync,
        });
      } else if (supabaseUrl && supabaseKey) {
        supabaseSyncEngine.updateConfig({
          url: String(supabaseUrl),
          key: String(supabaseKey),
          autoSync: true,
        });
      }
    }

    if (supabaseSyncEngine.isConfigured()) {
      await supabaseSyncEngine.ensureFreshCloudState(dbManager, 1500);
    }

    const profil = TransactionService.getProfilPerusahaan();
    const activePinBos = (process.env.PIN_BOS || profil?.pinBos || '888888').trim();
    const activePinKasir = (process.env.PIN_KASIR || profil?.pinKasir || '123456').trim();
    const sessionDurationMs = 60 * 60 * 1000; // 1 Jam (3.600.000 ms)

    if (inputPin === activePinBos) {
      return res.json({
        success: true,
        data: {
          role: 'BOS' as const,
          label: 'Portal Eksekutif Pimpinan (Tampilan Bos)',
          sessionDurationMs,
          cloudReconnectBundle: supabaseSyncEngine.getReconnectBundle(),
        },
      });
    }

    if (inputPin === activePinKasir) {
      return res.json({
        success: true,
        data: {
          role: 'KASIR' as const,
          label: 'Operasional Admin & Kasir (Tampilan Admin)',
          sessionDurationMs,
          cloudReconnectBundle: supabaseSyncEngine.getReconnectBundle(),
        },
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Sandi tidak sesuai. Masukkan Sandi Bos untuk Tampilan Bos atau Sandi Admin untuk Tampilan Admin.',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.get('/access/admin-config', (_req, res) => {
  try {
    const profil = TransactionService.getProfilPerusahaan();
    const sup = supabaseSyncEngine.getStatus();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      data: {
        pinBos: (profil?.pinBos || '888888').trim(),
        pinKasir: (profil?.pinKasir || '123456').trim(),
        wajibPinPublik: profil?.wajibPinPublik !== false,
        supabaseConfigured: sup.configured,
        supabaseUrl: sup.fullUrl || '',
        supabaseKeyPreview: sup.keyPreview || '',
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

apiRouter.post('/access/admin-config', async (req, res) => {
  try {
    const pinBos = String(req.body?.pinBos || '').replace(/\D/g, '').trim();
    const pinKasir = String(req.body?.pinKasir || '').replace(/\D/g, '').trim();
    const wajibPinPublik = req.body?.wajibPinPublik !== false;

    if (pinBos.length < 4 || pinBos.length > 8) {
      return res.status(400).json({ success: false, message: 'PIN Bos wajib terdiri dari 4 hingga 8 angka.' });
    }
    if (pinKasir.length < 4 || pinKasir.length > 8) {
      return res.status(400).json({ success: false, message: 'PIN Kasir wajib terdiri dari 4 hingga 8 angka.' });
    }
    if (pinBos === pinKasir) {
      return res.status(400).json({
        success: false,
        message: 'PIN Bos dan PIN Kasir harus berbeda agar sistem otomatis mengarahkan tampilan Bos vs Kasir.',
      });
    }

    await TransactionService.updateProfilPerusahaan({
      pinBos,
      pinKasir,
      wajibPinPublik,
    });

    res.json({
      success: true,
      data: {
        pinBos,
        pinKasir,
        wajibPinPublik,
      },
      message: 'PIN Bos & PIN Kasir berhasil diperbarui dan tersinkron ke Cloud Supabase.',
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});


