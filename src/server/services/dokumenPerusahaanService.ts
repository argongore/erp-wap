import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { dbManager, getWIBDateTime } from '../db.ts';
import { supabaseSyncEngine } from '../supabase.ts';
import type { DokumenPerusahaan, KategoriDokumenPerusahaan } from '../types.ts';

const RUNTIME_FILES_DIR = path.resolve(os.tmpdir(), 'wijaya_agro_erp_runtime', 'company_files');
const PROJECT_FILES_DIR = path.resolve(process.cwd(), 'data', 'company_files');

export const MAX_COMPANY_DOC_BYTES = 15 * 1024 * 1024; // 15 MB max per file

const VALID_KATEGORI = new Set<KategoriDokumenPerusahaan>([
  'LEGALITAS',
  'KONTRAK',
  'KEUANGAN',
  'SDM',
  'ARMADA_ASET',
  'OPERASIONAL',
  'LAINNYA',
]);

// Allowlist of safe business document extensions
const ALLOWED_EXTENSIONS = new Set<string>([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
  'txt',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'zip',
  'rar',
]);

// Explicit denylist for active/executable/scriptable formats
const BLOCKED_EXTENSIONS = new Set<string>([
  'exe',
  'bat',
  'cmd',
  'sh',
  'msi',
  'dll',
  'scr',
  'com',
  'ps1',
  'vbs',
  'js',
  'mjs',
  'cjs',
  'ts',
  'php',
  'py',
  'rb',
  'html',
  'htm',
  'xhtml',
  'svg',
  'xml',
  'jar',
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
};

const INLINE_PREVIEWABLE_MIMES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function resolveConfinedFilePath(baseDir: string, safeDocId: string): string {
  const normalizedBase = path.resolve(baseDir);
  const candidate = path.resolve(normalizedBase, `${safeDocId}.bin`);
  if (!candidate.startsWith(normalizedBase + path.sep)) {
    throw new Error('Path berkas tidak valid');
  }
  return candidate;
}

function sanitizeDocId(rawId: string): string {
  const clean = String(rawId || '').trim();
  if (!/^DOC-[A-Z0-9_-]{6,40}$/i.test(clean)) {
    throw new Error('ID berkas tidak valid');
  }
  return clean;
}

function sanitizeOriginalFilename(rawName: string): {
  cleanFileName: string;
  ext: string;
} {
  const baseName = path.basename(String(rawName || '').trim()).replace(/[\r\n\t\0<>:"/\\|?*]+/g, '_');
  const trimmed = baseName.slice(0, 160);
  if (!trimmed) {
    throw new Error('Nama file tidak boleh kosong');
  }

  const dotIdx = trimmed.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? trimmed.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  if (!rawExt || BLOCKED_EXTENSIONS.has(rawExt)) {
    throw new Error(
      `Format file .${rawExt || '(tanpa ekstensi)'} tidak diizinkan demi keamanan sistem.`
    );
  }
  if (!ALLOWED_EXTENSIONS.has(rawExt)) {
    throw new Error(
      `Format .${rawExt} belum didukung. Gunakan PDF, Word, Excel, CSV, PowerPoint, Gambar (PNG/JPG/WEBP), TXT, ZIP, atau RAR.`
    );
  }

  return { cleanFileName: trimmed, ext: rawExt };
}

function stripDataUrlPrefix(raw: string): string {
  const trimmed = String(raw || '').trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1);
  }
  return trimmed;
}

function writeLocalMirror(safeDocId: string, buffer: Buffer): void {
  ensureDir(RUNTIME_FILES_DIR);
  fs.writeFileSync(resolveConfinedFilePath(RUNTIME_FILES_DIR, safeDocId), buffer);
  try {
    ensureDir(PROJECT_FILES_DIR);
    fs.writeFileSync(resolveConfinedFilePath(PROJECT_FILES_DIR, safeDocId), buffer);
  } catch {
    // Non-fatal if workspace data dir is read-only in some environments
  }
}

function readLocalMirror(safeDocId: string): Buffer | null {
  try {
    const runtimePath = resolveConfinedFilePath(RUNTIME_FILES_DIR, safeDocId);
    if (fs.existsSync(runtimePath)) {
      return fs.readFileSync(runtimePath);
    }
  } catch {
    // Ignore and check project mirror
  }
  try {
    const projectPath = resolveConfinedFilePath(PROJECT_FILES_DIR, safeDocId);
    if (fs.existsSync(projectPath)) {
      const buf = fs.readFileSync(projectPath);
      try {
        ensureDir(RUNTIME_FILES_DIR);
        fs.writeFileSync(resolveConfinedFilePath(RUNTIME_FILES_DIR, safeDocId), buf);
      } catch {
        // Ignore re-cache failure
      }
      return buf;
    }
  } catch {
    // Ignore
  }
  return null;
}

function removeLocalMirror(safeDocId: string): void {
  for (const dir of [RUNTIME_FILES_DIR, PROJECT_FILES_DIR]) {
    try {
      const filePath = resolveConfinedFilePath(dir, safeDocId);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}

export class DokumenPerusahaanService {
  public static listDocuments(): DokumenPerusahaan[] {
    const docs = dbManager.get().dokumenPerusahaan || [];
    return [...docs].sort(
      (a, b) =>
        (new Date(b.createdAt || 0).getTime() || 0) -
        (new Date(a.createdAt || 0).getTime() || 0)
    );
  }

  public static async uploadDocument(params: {
    judul: string;
    kategori?: string;
    divisi?: string;
    catatan?: string;
    namaFileAsli: string;
    dataBase64: string;
    diunggahOleh?: string;
  }): Promise<DokumenPerusahaan> {
    const judulClean = String(params.judul || '').trim().slice(0, 140);
    if (!judulClean) {
      throw new Error('Judul berkas wajib diisi');
    }

    const rawKategori = String(params.kategori || 'LAINNYA').trim().toUpperCase() as KategoriDokumenPerusahaan;
    const kategori: KategoriDokumenPerusahaan = VALID_KATEGORI.has(rawKategori) ? rawKategori : 'LAINNYA';
    const divisi = String(params.divisi || 'Umum / Perusahaan').trim().slice(0, 80) || 'Umum / Perusahaan';
    const catatan = String(params.catatan || '').trim().slice(0, 500) || undefined;
    const diunggahOleh = String(params.diunggahOleh || 'Admin').trim().slice(0, 60) || 'Admin';

    const { cleanFileName, ext } = sanitizeOriginalFilename(params.namaFileAsli);
    const pureBase64 = stripDataUrlPrefix(params.dataBase64);
    if (!pureBase64) {
      throw new Error('Isi file tidak boleh kosong');
    }

    const buffer = Buffer.from(pureBase64, 'base64');
    if (buffer.length === 0) {
      throw new Error('File yang diunggah kosong atau rusak');
    }
    if (buffer.length > MAX_COMPANY_DOC_BYTES) {
      throw new Error('Ukuran file melebihi batas maksimal 15 MB per berkas');
    }

    const mimeType = EXTENSION_TO_MIME[ext] || 'application/octet-stream';
    const nowWib = getWIBDateTime();
    const yymmdd = `${nowWib.tanggal.slice(8, 10)}${nowWib.tanggal.slice(3, 5)}${nowWib.tanggal.slice(0, 2)}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const docId = `DOC-${yymmdd}-${rand}`;

    // 1. Write binary to local mirrors
    writeLocalMirror(docId, buffer);

    // 2. Upload binary to Cloud Supabase for durability across restarts & devices
    const cloudInfo = await supabaseSyncEngine.uploadCompanyDocumentFile({
      docId,
      buffer,
      contentType: mimeType,
      ekstensi: ext,
      namaFileAsli: cleanFileName,
    });

    const newDoc: DokumenPerusahaan = {
      id: docId,
      judul: judulClean,
      kategori,
      divisi,
      catatan,
      namaFileAsli: cleanFileName,
      ekstensi: ext,
      mimeType,
      ukuranByte: buffer.length,
      storageMode: cloudInfo ? cloudInfo.storageMode : 'LOCAL_ONLY',
      cloudRowId: cloudInfo?.cloudRowId,
      cloudStoragePath: cloudInfo?.cloudStoragePath,
      cloudUrl: cloudInfo?.cloudUrl,
      diunggahOleh,
      tanggalUnggah: nowWib.tanggal,
      jamUnggah: nowWib.jam,
      createdAt: nowWib.iso,
      updatedAt: nowWib.iso,
    };

    await dbManager.executeTransaction((db) => {
      if (!Array.isArray(db.dokumenPerusahaan)) {
        db.dokumenPerusahaan = [];
      }
      db.dokumenPerusahaan.unshift(newDoc);
      if (!Array.isArray(db.auditLogs)) {
        db.auditLogs = [];
      }
      db.auditLogs.unshift({
        id: `AUD-${Date.now()}-DOCUP`,
        timestamp: nowWib.iso,
        tanggal: nowWib.tanggal,
        jam: nowWib.jam,
        user: diunggahOleh,
        jenisTransaksi: 'CREATE',
        idTransaksi: docId,
        nominal: 0,
        rekeningTerkait: '-',
        detail: `Unggah berkas perusahaan "${judulClean}" (${cleanFileName}, ${(buffer.length / 1024).toFixed(1)} KB, kategori ${kategori})`,
      });
    });

    return newDoc;
  }

  public static async updateDocumentMetadata(
    rawId: string,
    params: {
      judul?: string;
      kategori?: string;
      divisi?: string;
      catatan?: string;
    }
  ): Promise<DokumenPerusahaan> {
    const docId = sanitizeDocId(rawId);
    const nowWib = getWIBDateTime();

    return dbManager.executeTransaction((db) => {
      const list = Array.isArray(db.dokumenPerusahaan) ? db.dokumenPerusahaan : [];
      const target = list.find((d) => d.id === docId);
      if (!target) {
        throw new Error('Berkas perusahaan tidak ditemukan');
      }

      if (params.judul !== undefined) {
        const cleanJudul = String(params.judul).trim().slice(0, 140);
        if (!cleanJudul) throw new Error('Judul berkas tidak boleh kosong');
        target.judul = cleanJudul;
      }
      if (params.kategori !== undefined) {
        const upperKat = String(params.kategori).trim().toUpperCase() as KategoriDokumenPerusahaan;
        if (VALID_KATEGORI.has(upperKat)) {
          target.kategori = upperKat;
        }
      }
      if (params.divisi !== undefined) {
        target.divisi = String(params.divisi).trim().slice(0, 80) || 'Umum / Perusahaan';
      }
      if (params.catatan !== undefined) {
        target.catatan = String(params.catatan).trim().slice(0, 500) || undefined;
      }
      target.updatedAt = nowWib.iso;

      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `AUD-${Date.now()}-DOCED`,
        timestamp: nowWib.iso,
        tanggal: nowWib.tanggal,
        jam: nowWib.jam,
        user: 'Admin',
        jenisTransaksi: 'UPDATE',
        idTransaksi: docId,
        nominal: 0,
        rekeningTerkait: '-',
        detail: `Perbarui info berkas "${target.judul}" (${target.kategori} · ${target.divisi})`,
      });

      return target;
    });
  }

  public static async deleteDocument(rawId: string): Promise<{ id: string; judul: string }> {
    const docId = sanitizeDocId(rawId);
    const nowWib = getWIBDateTime();

    const removed = await dbManager.executeTransaction((db) => {
      const list = Array.isArray(db.dokumenPerusahaan) ? db.dokumenPerusahaan : [];
      const target = list.find((d) => d.id === docId);
      if (!target) {
        throw new Error('Berkas perusahaan tidak ditemukan');
      }
      db.dokumenPerusahaan = list.filter((d) => d.id !== docId);

      if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `AUD-${Date.now()}-DOCDL`,
        timestamp: nowWib.iso,
        tanggal: nowWib.tanggal,
        jam: nowWib.jam,
        user: 'Admin',
        jenisTransaksi: 'VOID',
        idTransaksi: docId,
        nominal: 0,
        rekeningTerkait: '-',
        detail: `Hapus berkas perusahaan "${target.judul}" (${target.namaFileAsli})`,
      });

      return target;
    });

    // Clean up local disk & Cloud blob in background/best-effort
    removeLocalMirror(docId);
    await supabaseSyncEngine.deleteCompanyDocumentFile({
      docId,
      cloudRowId: removed.cloudRowId,
      cloudStoragePath: removed.cloudStoragePath,
    });

    return { id: removed.id, judul: removed.judul };
  }

  public static async getDocumentBinary(
    rawId: string,
    preferInline = false
  ): Promise<{
    doc: DokumenPerusahaan;
    buffer: Buffer;
    contentType: string;
    disposition: 'inline' | 'attachment';
  }> {
    const docId = sanitizeDocId(rawId);
    const list = dbManager.get().dokumenPerusahaan || [];
    const doc = list.find((d) => d.id === docId);
    if (!doc) {
      throw new Error('Berkas perusahaan tidak ditemukan');
    }

    let buffer = readLocalMirror(docId);
    if (!buffer) {
      const cloudRes = await supabaseSyncEngine.getCompanyDocumentFile({
        docId,
        cloudRowId: doc.cloudRowId,
        cloudStoragePath: doc.cloudStoragePath,
      });
      if (cloudRes?.buffer && cloudRes.buffer.length > 0) {
        buffer = cloudRes.buffer;
        try {
          writeLocalMirror(docId, buffer);
        } catch {
          // Ignore re-cache failure
        }
      }
    }

    if (!buffer) {
      throw new Error('File fisik berkas tidak ditemukan di penyimpanan lokal maupun Cloud');
    }

    const safeMime = EXTENSION_TO_MIME[doc.ekstensi?.toLowerCase() || ''] || 'application/octet-stream';
    const canInline = preferInline && INLINE_PREVIEWABLE_MIMES.has(safeMime);

    return {
      doc,
      buffer,
      contentType: safeMime,
      disposition: canInline ? 'inline' : 'attachment',
    };
  }
}
