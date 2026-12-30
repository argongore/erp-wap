import fs from 'fs';
import os from 'os';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatabaseSchema } from './db.ts';
import { getWIBDateTime } from './db.ts';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY
);
const RUNTIME_CACHE_DIR = path.join(os.tmpdir(), 'wijaya_agro_erp_runtime');
const CONFIG_FILE = path.join(RUNTIME_CACHE_DIR, 'supabase_config.json');
const LEGACY_CONFIG_FILE = path.resolve(process.cwd(), 'data', 'supabase_config.json');
const TAGIHAN_CLOUD_ROW_ID = 'TAGIHAN_PIUTANG_MITRA';
const RIWAYAT_SALDO_CLOUD_ROW_ID = 'RIWAYAT_UBAH_SALDO';

function mergeRiwayatSaldoSnapshots(primaryList?: any[], secondaryList?: any[]): any[] {
  const byId = new Map<string, any>();
  const ingest = (list?: any[]) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || !item.id) continue;
      const id = String(item.id).trim();
      if (!id) continue;
      const prev = byId.get(id);
      if (!prev) {
        byId.set(id, item);
      } else {
        const prevMs = Date.parse(prev.timestamp || '') || 0;
        const nextMs = Date.parse(item.timestamp || '') || 0;
        if (nextMs >= prevMs) {
          byId.set(id, { ...prev, ...item });
        }
      }
    }
  };
  ingest(secondaryList);
  ingest(primaryList);
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0)
  );
}

function normalizeTagihanId(raw: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function getTagihanItemTimestamp(item: any): number {
  if (!item) return 0;
  const raw =
    item.updateTerakhir ||
    item.terakhirDitagihkanPada ||
    item.ditambahkanPada ||
    0;
  return new Date(raw).getTime() || 0;
}

function mergeTagihanLists(
  primaryList: any[] | undefined,
  secondaryList: any[] | undefined,
  deletedIdSet: Set<string>
): any[] {
  const byId = new Map<string, any>();
  const ingest = (list?: any[]) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || !item.id) continue;
      const normId = normalizeTagihanId(item.id);
      if (!normId || deletedIdSet.has(normId)) continue;
      const normalizedItem = {
        ...item,
        klasifikasi:
          String(item.klasifikasi || '').trim().toUpperCase() === 'MUSIMAN'
            ? 'MUSIMAN'
            : 'MINGGUAN',
      };
      const existing = byId.get(normId);
      if (!existing || getTagihanItemTimestamp(normalizedItem) >= getTagihanItemTimestamp(existing)) {
        byId.set(normId, normalizedItem);
      }
    }
  };

  ingest(secondaryList);
  ingest(primaryList);

  // Deduplicate by idMitra (keep most recently updated entry)
  const byMitra = new Map<string, any>();
  for (const item of byId.values()) {
    const mitraKey = String(item.idMitra || item.id).trim();
    const existing = byMitra.get(mitraKey);
    if (!existing || getTagihanItemTimestamp(item) > getTagihanItemTimestamp(existing)) {
      byMitra.set(mitraKey, item);
    }
  }

  return Array.from(byMitra.values()).sort(
    (a, b) => (Number(a.urutan ?? 9999) || 9999) - (Number(b.urutan ?? 9999) || 9999)
  );
}

export interface SupabaseConfig {
  url: string;
  key: string;
  autoSync: boolean;
  lastSyncTime?: string;
  lastSyncStatus?: 'SUCCESS' | 'ERROR';
  lastSyncMessage?: string;
}

/**
 * Automatically clean and extract base Supabase Project URL.
 * Handles cases where user enters dashboard URL, project name, or appends /rest/v1/...
 */
export function sanitizeSupabaseUrl(rawUrl: string, key?: string): string {
  let url = (rawUrl || '').trim();

  const dashboardMatch = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9_-]+)/i);
  if (dashboardMatch) {
    return `https://${dashboardMatch[1]}.supabase.co`;
  }

  const coMatch = url.match(/([a-z0-9_-]+)\.supabase\.co/i);
  if (coMatch) {
    return `https://${coMatch[1]}.supabase.co`;
  }

  if (/^[a-z0-9]{15,30}$/i.test(url)) {
    return `https://${url}.supabase.co`;
  }

  if (key && key.includes('.')) {
    try {
      const parts = key.split('.');
      if (parts.length >= 2) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
        if (payload.ref) {
          return `https://${payload.ref}.supabase.co`;
        }
      }
    } catch {}
  }

  url = url.replace(/\/rest\/v1.*$/i, '').replace(/\/+$/, '');
  if (url && !/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  return url;
}

function countAllTransactions(data: Partial<DatabaseSchema> | undefined | null): number {
  if (!data) return 0;
  return (
    (data.penjualan?.length || 0) +
    (data.pembelianBarang?.length || 0) +
    (data.pembelianHasilBumi?.length || 0) +
    (data.penjualanHasilBumi?.length || 0) +
    (data.pencairanTitipan?.length || 0) +
    (data.kasbonUang?.length || 0) +
    (data.bayarBon?.length || 0) +
    (data.pengeluaran?.length || 0) +
    (data.uangMasuk?.length || 0) +
    (data.transferRekening?.length || 0) +
    (data.brilink?.length || 0) +
    (data.penggajian?.length || 0) +
    (data.upahHarian?.length || 0) +
    (data.suratJalan?.length || 0)
  );
}

class SupabaseSyncEngine {
  private client: SupabaseClient | null = null;
  private config: SupabaseConfig = {
    url: '',
    key: '',
    autoSync: true,
  };
  private isSyncing = false;
  private queuedData: DatabaseSchema | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private hydrationPromise: Promise<void> | null = null;
  private storageUnavailableUntil = 0;
  private hasVerifiedCloudState = false;
  private serverlessInitialized = false;
  private lastCloudCheckAt = 0;
  private activeFreshCheckPromise: Promise<void> | null = null;
  private hasUnsyncedLocalChanges = false;
  private pendingAllowOverwrite = false;
  private lastLocalMutationAt = 0;
  private lastMirrorFingerprint = '';
  private retryTimer: NodeJS.Timeout | null = null;
  private consecutiveFailures = 0;
  private activeDrainPromise: Promise<void> | null = null;
  private unavailableRelationalTables = new Set<string>();
  private buktiImageCache = new Map<string, { buffer: Buffer; contentType: string }>();

  constructor() {
    this.loadConfig();
    this.initClient();
  }

  private loadConfig() {
    const isLikelyValidKey = (k?: string | null): boolean => {
      const s = String(k || '').trim();
      return s.length >= 20 && !/^https?:\/\//i.test(s);
    };

    const envKey = [
      process.env.SUPABASE_KEY,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      process.env.VITE_SUPABASE_ANON_KEY,
    ].find((k) => isLikelyValidKey(k)) || '';
    const envUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';

    const candidateFiles = [CONFIG_FILE, LEGACY_CONFIG_FILE];
    for (const file of candidateFiles) {
      try {
        if (fs.existsSync(file)) {
          const raw = fs.readFileSync(file, 'utf-8');
          const parsed = JSON.parse(raw);
          const candidateKey = isLikelyValidKey(parsed.key) ? String(parsed.key).trim() : '';
          const rawKey =
            (parsed.lastSyncStatus === 'ERROR' && envKey ? envKey : candidateKey) || envKey;
          const rawUrl = parsed.url || envUrl;
          if (rawUrl && rawKey) {
            this.config = {
              url: sanitizeSupabaseUrl(rawUrl, rawKey),
              key: rawKey,
              autoSync: parsed.autoSync !== undefined ? parsed.autoSync : true,
              lastSyncTime: parsed.lastSyncTime,
              lastSyncStatus: parsed.lastSyncStatus,
              lastSyncMessage: parsed.lastSyncMessage,
            };
            return;
          }
        }
      } catch (e) {
        console.warn('Failed to load supabase_config.json:', e);
      }
    }

    this.config = {
      url: sanitizeSupabaseUrl(envUrl, envKey),
      key: envKey,
      autoSync: true,
    };
  }

  private saveConfig() {
    const jsonPayload = JSON.stringify(this.config, null, 2);
    try {
      if (!fs.existsSync(RUNTIME_CACHE_DIR)) {
        fs.mkdirSync(RUNTIME_CACHE_DIR, { recursive: true });
      }
      fs.writeFileSync(CONFIG_FILE, jsonPayload, 'utf-8');
    } catch (e) {
      console.warn('Runtime supabase config cache skipped:', e);
    }

    // Mirror to workspace data/supabase_config.json (gitignored) when writable so dev/preview restarts auto-connect
    if (!IS_SERVERLESS) {
      try {
        const legacyDir = path.dirname(LEGACY_CONFIG_FILE);
        if (!fs.existsSync(legacyDir)) {
          fs.mkdirSync(legacyDir, { recursive: true });
        }
        fs.writeFileSync(LEGACY_CONFIG_FILE, jsonPayload, 'utf-8');
      } catch {
        // Ignore on read-only containers
      }
    }
  }

  public reloadConfigIfMissing(): boolean {
    if (this.client && this.config.url && this.config.key) {
      return true;
    }
    this.loadConfig();
    this.initClient();
    return Boolean(this.client && this.config.url && this.config.key);
  }

  public getReconnectBundle(): string | null {
    if (!this.config.url || !this.config.key) {
      this.reloadConfigIfMissing();
    }
    if (!this.config.url || !this.config.key) {
      return null;
    }
    try {
      return Buffer.from(
        JSON.stringify({
          u: this.config.url,
          k: this.config.key,
          a: this.config.autoSync !== false,
        }),
        'utf-8'
      ).toString('base64');
    } catch {
      return null;
    }
  }

  public parseReconnectBundle(bundle?: string): { url: string; key: string; autoSync: boolean } | null {
    if (!bundle || typeof bundle !== 'string') return null;
    try {
      const decoded = Buffer.from(bundle.trim(), 'base64').toString('utf-8');
      const parsed = JSON.parse(decoded);
      const url = sanitizeSupabaseUrl(String(parsed?.u || parsed?.url || ''), String(parsed?.k || parsed?.key || ''));
      const key = String(parsed?.k || parsed?.key || '').trim();
      if (url && key) {
        return {
          url,
          key,
          autoSync: parsed?.a !== false && parsed?.autoSync !== false,
        };
      }
    } catch {}
    return null;
  }

  private initClient() {
    if (this.config.url && this.config.key) {
      try {
        this.client = createClient(this.config.url, this.config.key, {
          auth: { persistSession: false },
        });
      } catch (err) {
        console.error('Failed to initialize Supabase client:', err);
        this.client = null;
      }
    } else {
      this.client = null;
    }
  }

  public isConfigured(): boolean {
    if (!this.client || !this.config.url || !this.config.key) {
      this.reloadConfigIfMissing();
    }
    return Boolean(this.client && this.config.url && this.config.key);
  }

  public getStatus() {
    return {
      configured: Boolean(this.config.url && this.config.key),
      url: this.config.url ? this.config.url.replace(/(https?:\/\/)(.{4}).+(.{4}\.supabase\.co)/, '$1$2***$3') : '',
      fullUrl: this.config.url || '',
      hasKey: Boolean(this.config.key),
      keyPreview: this.config.key ? `${this.config.key.slice(0, 6)}...${this.config.key.slice(-4)}` : '',
      autoSync: this.config.autoSync,
      lastSyncTime: this.config.lastSyncTime || null,
      lastSyncStatus: this.config.lastSyncStatus || null,
      lastSyncMessage: this.config.lastSyncMessage || null,
    };
  }

  public updateConfig(newConfig: { url: string; key: string; autoSync?: boolean }) {
    const candidateKey = String(newConfig.key || '').trim();
    const isValidCandidate = candidateKey.length >= 20 && !/^https?:\/\//i.test(candidateKey);
    const rawKey = isValidCandidate ? candidateKey : this.config.key;
    this.config.key = rawKey;
    this.config.url = sanitizeSupabaseUrl(newConfig.url, rawKey);
    if (newConfig.autoSync !== undefined) {
      this.config.autoSync = newConfig.autoSync;
    }
    this.storageUnavailableUntil = 0;
    this.hasVerifiedCloudState = false;
    this.saveConfig();
    this.initClient();
    return this.getStatus();
  }

  /**
   * Ensure initial hydration from Supabase has completed before serving API requests
   */
  public async ensureHydrated(): Promise<void> {
    if (this.hydrationPromise) {
      try {
        await this.hydrationPromise;
      } catch {}
    }
  }

  public isCloudStateVerified(): boolean {
    return this.hasVerifiedCloudState;
  }

  public markLocalMutation(data: DatabaseSchema, options?: { allowOverwrite?: boolean }) {
    this.hasUnsyncedLocalChanges = true;
    this.lastLocalMutationAt = Date.now();
    this.queuedData = data;
    if (options?.allowOverwrite) {
      this.pendingAllowOverwrite = true;
    }
  }

  public hasPendingLocalChanges(): boolean {
    return (
      this.hasUnsyncedLocalChanges ||
      this.isSyncing ||
      this.queuedData !== null ||
      Date.now() - this.lastLocalMutationAt < 60000
    );
  }

  public async ensureInitializedOnce(dbManager: any): Promise<void> {
    await this.ensureHydrated();
    if (!this.isConfigured() || !this.client) return;
    if (!this.serverlessInitialized) {
      await this.initOnServerStart(dbManager);
    }
  }

  /**
   * Compacts JSONB state before upserting to Supabase so wijaya_agro_erp_state never hits Postgres statement_timeout:
   * 1. Caps auditLogs to latest 200 entries.
   * 2. Deduplicates identical base64 strings between fotoNota and fotoNotaList.
   * 3. Offloads heavy inline base64 images (>25KB) to Supabase Storage bucket ('erp-bukti-nota') incrementally.
   *    In fastMode (interactive create/edit/delete flush), enforces a strict 1.5s budget so Supabase state upsert
   *    always completes immediately before the HTTP response returns.
   */
  private async prepareCompactCloudData(
    data: DatabaseSchema,
    options?: { fastMode?: boolean }
  ): Promise<void> {
    if (Array.isArray(data.auditLogs) && data.auditLogs.length > 500) {
      data.auditLogs = data.auditLogs.slice(0, 500);
    }

    const fastMode = Boolean(options?.fastMode);
    const storageSkipped = Date.now() < this.storageUnavailableUntil;
    const deadlineAt = fastMode ? Date.now() + 1500 : Date.now() + 12000;
    let uploadsRemaining = storageSkipped ? 0 : fastMode ? 2 : 15;
    const perUploadTimeoutMs = fastMode ? 1200 : 4500;

    const uploadWithFastTimeout = async (base64: string, prefix: string): Promise<string | null> => {
      if (Date.now() >= deadlineAt || Date.now() < this.storageUnavailableUntil) {
        uploadsRemaining = 0;
        return null;
      }
      const remainingBudget = Math.max(250, Math.min(perUploadTimeoutMs, deadlineAt - Date.now()));
      try {
        return await Promise.race([
          this.uploadBuktiImage(base64, prefix),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), remainingBudget)),
        ]);
      } catch {
        return null;
      }
    };

    const maybeOffloadField = async (obj: any, field: string, prefix: string) => {
      if (!obj || uploadsRemaining <= 0) return;
      const val = obj[field];
      if (typeof val !== 'string' || !val) return;

      if (val.includes('|||')) {
        const parts = val.split('|||').map((s) => s.trim()).filter(Boolean);
        let changed = false;
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].startsWith('data:image/') && parts[i].length > 25000 && uploadsRemaining > 0) {
            uploadsRemaining--;
            const uploadedUrl = await uploadWithFastTimeout(parts[i], `${prefix}_${i}`);
            if (uploadedUrl) {
              parts[i] = uploadedUrl;
              changed = true;
            }
          }
        }
        if (changed) {
          obj[field] = parts.join('|||');
        }
        return;
      }

      if (val.startsWith('data:image/') && val.length > 25000) {
        uploadsRemaining--;
        const uploadedUrl = await uploadWithFastTimeout(val, prefix);
        if (uploadedUrl) {
          obj[field] = uploadedUrl;
        }
      }
    };

    const collectionsWithPhotos: Array<{ list?: any[]; field: string; listField?: string; prefix: string }> = [
      { list: data.pembelianHasilBumi, field: 'fotoNota', listField: 'fotoNotaList', prefix: 'phb' },
      { list: data.kasbonUang, field: 'fotoNota', listField: 'fotoNotaList', prefix: 'ksb' },
      { list: data.pembelianBarang, field: 'fotoNota', prefix: 'pbr' },
      { list: data.penjualan, field: 'fotoNota', prefix: 'pnj' },
      { list: data.bayarBon, field: 'fotoNota', prefix: 'byb' },
      { list: data.bayarBon, field: 'fotoBukti', prefix: 'byb' },
      { list: data.pengeluaran, field: 'fotoKuitansi', prefix: 'exp' },
      { list: data.brilink, field: 'fotoBukti', prefix: 'bri' },
      { list: data.uangMasuk, field: 'fotoBukti', prefix: 'ums' },
      { list: data.inventaris, field: 'fotoItem', prefix: 'inv' },
      { list: data.inventaris, field: 'fotoStnk', prefix: 'stnk' },
    ];

    for (const col of collectionsWithPhotos) {
      if (!Array.isArray(col.list)) continue;
      for (const item of col.list) {
        if (!item) continue;
        // Deduplicate identical inline base64 stored in both fotoNota and fotoNotaList[0]
        if (
          col.listField &&
          Array.isArray(item[col.listField]) &&
          item[col.listField].length === 1 &&
          typeof item[col.field] === 'string' &&
          item[col.listField][0] === item[col.field] &&
          item[col.field].startsWith('data:image/')
        ) {
          await maybeOffloadField(item, col.field, col.prefix);
          if (typeof item[col.field] === 'string' && !item[col.field].startsWith('data:image/')) {
            item[col.listField] = [item[col.field]];
            if (item.attachment_url && String(item.attachment_url).startsWith('data:image/')) {
              item.attachment_url = item[col.field];
            }
          } else {
            // Avoid storing two copies of a large base64 string in the same JSON object
            delete item[col.listField];
          }
          continue;
        }

        if (uploadsRemaining > 0) {
          await maybeOffloadField(item, col.field, col.prefix);
        }
        if (col.listField && Array.isArray(item[col.listField]) && uploadsRemaining > 0) {
          for (let idx = 0; idx < item[col.listField].length; idx++) {
            const v = item[col.listField][idx];
            if (typeof v === 'string' && v.startsWith('data:image/') && v.length > 25000 && uploadsRemaining > 0) {
              uploadsRemaining--;
              const url = await uploadWithFastTimeout(v, `${col.prefix}_${idx}`);
              if (url) {
                item[col.listField][idx] = url;
                if (idx === 0 && (!item[col.field] || item[col.field] === v)) {
                  item[col.field] = url;
                }
                if (idx === 0 && (!item.attachment_url || String(item.attachment_url).startsWith('data:image/'))) {
                  item.attachment_url = url;
                }
              }
            }
          }
        }
      }
    }
  }

  /**
   * Test connection to Supabase
   */
  public async testConnection(): Promise<{ success: boolean; message: string; tableExists?: boolean }> {
    if (!this.client) {
      return {
        success: false,
        message: 'Supabase URL dan API Key belum dikonfigurasi.',
      };
    }

    try {
      const { error } = await this.client
        .from('wijaya_agro_erp_state')
        .select('id, updated_at')
        .limit(1);

      if (error) {
        if (error.code === '42P01' || error.message.includes('does not exist')) {
          return {
            success: true,
            tableExists: false,
            message: 'Terkoneksi ke Supabase! Tabel "wijaya_agro_erp_state" belum dibuat. Buka skrip SQL inisialisasi di bawah pada Supabase SQL Editor.',
          };
        }
        throw error;
      }

      return {
        success: true,
        tableExists: true,
        message: 'Koneksi ke Cloud Supabase aktif & stabil (Single Source of Truth).',
      };
    } catch (err: any) {
      return {
        success: false,
        message: `Gagal terhubung ke Supabase: ${err.message || 'Periksa kembali URL & Key'}`,
      };
    }
  }

  private deepStripImagesForCloud(obj: any): any {
    if (!obj) return obj;
    if (Array.isArray(obj)) {
      return obj
        .map((item) => {
          if (typeof item === 'string' && (item.startsWith('data:image/') || item.length > 50000)) return '';
          return this.deepStripImagesForCloud(item);
        })
        .filter((x) => x !== '');
    }
    if (typeof obj === 'object') {
      const res: any = {};
      for (const [k, v] of Object.entries(obj)) {
        if (
          typeof v === 'string' &&
          (v.startsWith('data:image/') || (v.length > 50000 && /^[A-Za-z0-9+/=]+$/.test(v.slice(0, 100))))
        ) {
          res[k] = '';
        } else {
          res[k] = this.deepStripImagesForCloud(v);
        }
      }
      return res;
    }
    return obj;
  }

  /**
   * Push complete ERP data to Supabase (Upsert canonical state into wijaya_agro_erp_state + relational mirrors)
   */
  public async pushToSupabase(
    data: DatabaseSchema,
    options?: { allowOverwrite?: boolean; awaitMirrors?: boolean; fastMode?: boolean }
  ): Promise<{ success: boolean; message: string }> {
    if (!this.client) {
      return { success: false, message: 'Supabase belum dikonfigurasi' };
    }

    try {
      const now = getWIBDateTime();
      const txCount = countAllTransactions(data);
      const produkCount = data.produk?.length || 0;
      const karyawanCount = data.karyawan?.length || 0;
      const mitraCount = data.mitra?.length || 0;

      // Safety guard for Cloud Run / AI Studio cold-container restarts:
      // Never allow an unverified EMPTY cold container to wipe out populated Cloud Supabase state,
      // while NEVER blocking genuine user deletions (which reduce localScore by 1 or a few rows).
      const latestAudit = data.auditLogs?.[0];
      const latestAuditId = latestAudit?.idTransaksi || '';
      const isExplicitAdminResetOrRestore =
        options?.allowOverwrite ||
        latestAuditId === 'SYS-RESET' ||
        latestAuditId === 'SYS-CLEAN-DATA' ||
        latestAuditId === 'SYS-RESTORE';

      if (!this.hasVerifiedCloudState && !isExplicitAdminResetOrRestore) {
        const { data: remoteMeta, error: metaErr } = await this.client
          .from('wijaya_agro_erp_state')
          .select('mitra_count, karyawan_count, transaksi_count')
          .eq('id', 'MAIN_DATABASE')
          .maybeSingle();

        if (!metaErr && remoteMeta) {
          const cloudScore =
            (remoteMeta.mitra_count || 0) +
            (remoteMeta.karyawan_count || 0) +
            (remoteMeta.transaksi_count || 0);
          const localScore = mitraCount + karyawanCount + txCount;
          const isCatastrophicColdWipe =
            (localScore === 0 && cloudScore > 0) ||
            (cloudScore >= 20 && localScore < Math.floor(cloudScore * 0.5));
          if (isCatastrophicColdWipe) {
            console.warn(
              `[SupabaseSyncEngine] Menahan timpaan dari container baru (Cloud=${cloudScore} >> Lokal=${localScore}).`
            );
            this.hasUnsyncedLocalChanges = true;
            return {
              success: false,
              message: 'Proteksi aktif: Mencegah penimpaan data Cloud oleh container kosong.',
            };
          }
        }
        this.hasVerifiedCloudState = true;
      }

      // Deep clone before stripping so local in-memory DB keeps physical nota captures intact
      const dataCopy: DatabaseSchema = JSON.parse(JSON.stringify(data));
      await this.prepareCompactCloudData(dataCopy, { fastMode: options?.fastMode });
      const compactData = this.deepStripImagesForCloud(dataCopy);
      if (Array.isArray(compactData.auditLogs) && compactData.auditLogs.length > 500) {
        compactData.auditLogs = compactData.auditLogs.slice(0, 500);
      }
      if (Array.isArray(compactData.deletedArchive) && compactData.deletedArchive.length > 300) {
        compactData.deletedArchive = compactData.deletedArchive.slice(0, 300);
      }

      const payload = {
        id: 'MAIN_DATABASE',
        data: compactData,
        karyawan_count: karyawanCount,
        mitra_count: mitraCount,
        transaksi_count: txCount,
        updated_at: now.iso,
        updated_by: 'KasirWap ERP',
      };

      // Helper to detect PostgreSQL statement timeout (Error 57014)
      const isStatementTimeout = (err: any): boolean => {
        if (!err) return false;
        const msg = String(err.message || '').toLowerCase();
        const details = String(err.details || '').toLowerCase();
        return (
          err.code === '57014' ||
          msg.includes('statement timeout') ||
          msg.includes('canceling statement') ||
          details.includes('statement timeout')
        );
      };

      // 1. State Upsert with Exponential Backoff Retry (1s, 2s, 4s, 8s)
      let stateError: any = null;
      const MAX_STATE_ATTEMPTS = 4;
      for (let attempt = 1; attempt <= MAX_STATE_ATTEMPTS; attempt++) {
        const res = await this.client
          .from('wijaya_agro_erp_state')
          .upsert(payload, { onConflict: 'id' });
        stateError = res.error;
        if (!stateError) break;

        // If table doesn't exist, don't waste time retrying
        if (stateError.code === '42P01' || String(stateError.message || '').includes('does not exist')) {
          break;
        }

        if (attempt < MAX_STATE_ATTEMPTS) {
          const isTimeout = isStatementTimeout(stateError);
          const backoffDelay = 1000 * Math.pow(2, attempt - 1); // 1000ms, 2000ms, 4000ms, 8000ms
          console.warn(
            `[SupabaseSyncEngine] Upsert attempt ${attempt} failed (${isTimeout ? 'Statement Timeout 57014' : stateError.message}). Retrying in ${backoffDelay}ms...`
          );
          if (isTimeout && Array.isArray((payload.data as any).auditLogs)) {
            // Trim logs moderately if statement timeout occurs (never wipe deletedArchive)
            (payload.data as any).auditLogs = (payload.data as any).auditLogs.slice(0, 150);
          }
          await new Promise((r) => setTimeout(r, backoffDelay));
        }
      }

      if (stateError) {
        if (stateError.code === '42P01' || String(stateError.message || '').includes('does not exist')) {
          throw new Error(
            'Tabel "wijaya_agro_erp_state" belum ada di Supabase. Silakan jalankan skrip SQL inisialisasi di Supabase SQL Editor.'
          );
        }
        throw stateError;
      }

      // Mirror Tagihan Piutang Mitra into its own isolated Cloud row so older deployed builds
      // that only know MAIN_DATABASE can NEVER strip or overwrite Daftar Tagihan Piutang Mitra.
      const tagihanItems = Array.isArray(compactData.tagihanPiutangMitra) ? compactData.tagihanPiutangMitra : [];
      const tghTombstones = Array.isArray(compactData.deletedTransactionIds)
        ? compactData.deletedTransactionIds.filter((x: string) => normalizeTagihanId(x).startsWith('TGH-'))
        : [];
      if (tagihanItems.length > 0 || tghTombstones.length > 0) {
        await this.pushTagihanPiutangSnapshot(tagihanItems, compactData.deletedTransactionIds).catch((err) =>
          console.warn('[SupabaseSyncEngine] Isolated Tagihan Piutang mirror warning:', err?.message || err)
        );
      }

      // Mirror Riwayat Perubahan Saldo & Tutup Buku Rekening into their isolated Cloud row so
      // auditLogs truncation (150/500 cap) NEVER deletes historical balance cut-off or adjustment records.
      const riwayatSaldoItems = Array.isArray(compactData.riwayatUbahSaldo)
        ? compactData.riwayatUbahSaldo
        : [];
      const tutupBukuRekeningItems = Array.isArray(compactData.tutupBukuRekening)
        ? compactData.tutupBukuRekening
        : [];
      if (riwayatSaldoItems.length > 0 || tutupBukuRekeningItems.length > 0) {
        await this.pushRiwayatUbahSaldoSnapshot(riwayatSaldoItems, tutupBukuRekeningItems).catch((err) =>
          console.warn('[SupabaseSyncEngine] Isolated Riwayat Ubah Saldo mirror warning:', err?.message || err)
        );
      }

      this.hasVerifiedCloudState = true;
      if (this.queuedData === null) {
        this.hasUnsyncedLocalChanges = false;
        this.pendingAllowOverwrite = false;
      }
      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }

      // Mirror into optional relational tables ONLY when master counts/fingerprints change (prevents request storms)
      const stokFingerprintSum = (data.stokBarang || []).reduce((acc, s) => acc + (Number(s.stok) || 0), 0);
      const mirrorFp = `${produkCount}:${mitraCount}:${karyawanCount}:${stokFingerprintSum}:${data.produk?.[0]?.hargaBeli || 0}:${data.mitra?.[mitraCount - 1]?.id || ''}:${data.karyawan?.[karyawanCount - 1]?.id || ''}`;
      const shouldMirror = Boolean(options?.awaitMirrors) || mirrorFp !== this.lastMirrorFingerprint;

      if (shouldMirror) {
        this.lastMirrorFingerprint = mirrorFp;
        const clientRef = this.client;

        // Chunking and exponential backoff helper for relational table batches
        const BATCH_SIZE = 30;
        const isTableMissingError = (err: any): boolean => {
          if (!err) return false;
          const msg = String(err.message || '').toLowerCase();
          const details = String(err.details || '').toLowerCase();
          const hint = String(err.hint || '').toLowerCase();
          return (
            err.code === '42P01' ||
            err.code === 'PGRST204' ||
            err.code === 'PGRST205' ||
            msg.includes('does not exist') ||
            msg.includes('schema cache') ||
            msg.includes('could not find the table') ||
            details.includes('does not exist') ||
            hint.includes('does not exist')
          );
        };

        const batchUpsertWithRetry = async (
          tableName: string,
          rows: any[],
          onConflict: string
        ): Promise<void> => {
          if (!rows || rows.length === 0) return;
          if (this.unavailableRelationalTables.has(tableName)) return;

          for (let i = 0; i < rows.length; i += BATCH_SIZE) {
            const chunk = rows.slice(i, i + BATCH_SIZE);
            let chunkErr: any = null;
            for (let a = 1; a <= 3; a++) {
              const res = await clientRef.from(tableName).upsert(chunk, { onConflict });
              chunkErr = res.error;
              if (!chunkErr) break;
              if (isTableMissingError(chunkErr)) {
                // Relational mirror table doesn't exist yet in Supabase SQL schema; record and skip gracefully
                this.unavailableRelationalTables.add(tableName);
                return;
              }
              if (a < 3) {
                const delay = 800 * Math.pow(2, a - 1);
                await new Promise((r) => setTimeout(r, delay));
              }
            }
            if (chunkErr && !isTableMissingError(chunkErr)) {
              console.warn(`[SupabaseSyncEngine] Relational mirror chunk on "${tableName}" failed:`, chunkErr.message);
            }
          }
        };

        const runMirrors = async () => {
          const mirrorTasks: Promise<any>[] = [];

          if (data.karyawan && data.karyawan.length > 0) {
            const kRows = data.karyawan.map((k) => ({
              id: k.id,
              nik: k.nik,
              nama: k.nama,
              jabatan: k.jabatan,
              divisi: k.divisi || k.departemen || 'Gudang',
              telepon: k.telepon,
              status: k.status,
              upah_harian_standar: (k as any).upahHarianStandar || k.gajiPokok || 0,
              uang_makan_standar: (k as any).uangMakanStandar || k.tunjanganTetap || 0,
              updated_at: now.iso,
            }));
            mirrorTasks.push(batchUpsertWithRetry('karyawan', kRows, 'id'));
          }

          if (data.mitra && data.mitra.length > 0) {
            const mRows = data.mitra.map((m) => ({
              id: m.id,
              kode: m.kode,
              nama: m.nama,
              role: m.role,
              telepon: m.telepon,
              alamat: m.alamat,
              status: m.status,
              updated_at: now.iso,
            }));
            mirrorTasks.push(batchUpsertWithRetry('mitra', mRows, 'id'));
          }

          if (data.produk && data.produk.length > 0) {
            const stokMap = new Map((data.stokBarang || []).map((s) => [s.kode, s.stok]));
            const pRows = data.produk.map((p) => ({
              kode: p.kode,
              nama: p.nama,
              kategori: p.kategori,
              satuan: p.satuan,
              harga_beli: p.hargaBeli || 0,
              harga_jual: p.hargaJual || 0,
              harga_khusus_rekanan: p.hargaKhususRekanan || p.hargaJual || 0,
              stok: stokMap.get(p.kode) ?? 0,
              status: p.status || 'AKTIF',
              updated_at: now.iso,
            }));
            mirrorTasks.push(batchUpsertWithRetry('produk', pRows, 'kode'));
          }

          if (mirrorTasks.length > 0) {
            await Promise.allSettled(mirrorTasks);
          }
        };

        if (options?.awaitMirrors) {
          await runMirrors();
        } else {
          void runMirrors().catch(() => {});
        }
      }

      this.consecutiveFailures = 0;
      this.config.lastSyncTime = now.iso;
      this.config.lastSyncStatus = 'SUCCESS';
      this.config.lastSyncMessage = `Tersinkron ke Supabase (${produkCount} produk, ${mitraCount} mitra, ${karyawanCount} karyawan, ${txCount} transaksi)`;
      this.saveConfig();

      return {
        success: true,
        message: this.config.lastSyncMessage,
      };
    } catch (err: any) {
      this.consecutiveFailures += 1;
      this.hasUnsyncedLocalChanges = true;
      if (!this.queuedData) {
        this.queuedData = data;
      }
      if (!this.retryTimer && !IS_SERVERLESS) {
        const backoffMs = Math.min(30000, 1500 * Math.pow(2, Math.min(this.consecutiveFailures - 1, 5))) + Math.floor(Math.random() * 400);
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.drainQueue();
        }, backoffMs);
      }
      this.config.lastSyncStatus = 'ERROR';
      this.config.lastSyncMessage = err.message || 'Gagal sinkron ke Supabase';
      this.saveConfig();
      return { success: false, message: this.config.lastSyncMessage || 'Gagal sinkron ke Supabase' };
    }
  }

  /**
   * Persist Tagihan Piutang Mitra in its own dedicated Cloud Supabase row (`TAGIHAN_PIUTANG_MITRA`)
   * so older deployed app instances pushing `MAIN_DATABASE` without this field can never wipe it.
   */
  public async pushTagihanPiutangSnapshot(
    items: any[] | undefined,
    deletedTransactionIds?: string[]
  ): Promise<boolean> {
    if (!this.client) return false;
    try {
      const now = getWIBDateTime();
      const cleanItems = Array.isArray(items) ? items : [];
      const tghDeletedIds = Array.from(
        new Set(
          (Array.isArray(deletedTransactionIds) ? deletedTransactionIds : [])
            .map((id) => String(id || '').trim())
            .filter((id) => id.toUpperCase().startsWith('TGH-'))
        )
      );

      const { error } = await this.client
        .from('wijaya_agro_erp_state')
        .upsert(
          {
            id: TAGIHAN_CLOUD_ROW_ID,
            data: {
              kind: 'TAGIHAN_PIUTANG_MITRA',
              items: cleanItems,
              deletedIds: tghDeletedIds,
              updatedAt: now.iso,
            },
            karyawan_count: 0,
            mitra_count: cleanItems.length,
            transaksi_count: cleanItems.length,
            updated_at: now.iso,
            updated_by: 'KasirWap Tagihan',
          },
          { onConflict: 'id' }
        );

      if (error) {
        console.warn('[SupabaseSyncEngine] Push TAGIHAN_PIUTANG_MITRA warning:', error.message);
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn('[SupabaseSyncEngine] Push TAGIHAN_PIUTANG_MITRA exception:', err?.message || err);
      return false;
    }
  }

  /**
   * Persist Riwayat Perubahan Saldo in its own dedicated Cloud Supabase row (`RIWAYAT_UBAH_SALDO`)
   * so capping `MAIN_DATABASE.auditLogs` (500/150) NEVER truncates balance change audit history.
   */
  public async pushRiwayatUbahSaldoSnapshot(
    items: any[] | undefined,
    tutupBukuRekening?: any[] | undefined
  ): Promise<boolean> {
    if (!this.client) return false;
    try {
      const now = getWIBDateTime();
      const cleanItems = mergeRiwayatSaldoSnapshots(Array.isArray(items) ? items : []);
      const cleanTutupBukuRek = mergeRiwayatSaldoSnapshots(
        Array.isArray(tutupBukuRekening)
          ? tutupBukuRekening.map((t) => ({ ...t, timestamp: t.createdAt || t.timestamp }))
          : []
      ).map(({ timestamp: _ts, ...rest }) => rest);
      const { error } = await this.client
        .from('wijaya_agro_erp_state')
        .upsert(
          {
            id: RIWAYAT_SALDO_CLOUD_ROW_ID,
            data: {
              kind: 'RIWAYAT_UBAH_SALDO',
              items: cleanItems,
              tutupBukuRekening: cleanTutupBukuRek,
              updatedAt: now.iso,
            },
            karyawan_count: 0,
            mitra_count: 0,
            transaksi_count: cleanItems.length + cleanTutupBukuRek.length,
            updated_at: now.iso,
            updated_by: 'KasirWap Audit Saldo',
          },
          { onConflict: 'id' }
        );

      if (error) {
        console.warn('[SupabaseSyncEngine] Push RIWAYAT_UBAH_SALDO warning:', error.message);
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn('[SupabaseSyncEngine] Push RIWAYAT_UBAH_SALDO exception:', err?.message || err);
      return false;
    }
  }

  /**
   * Pull canonical ERP data from Supabase (MAIN_DATABASE + isolated TAGIHAN_PIUTANG_MITRA + RIWAYAT_UBAH_SALDO rows)
   */
  public async pullFromSupabase(): Promise<{
    success: boolean;
    data?: DatabaseSchema;
    updatedAt?: string;
    isEmpty?: boolean;
    message: string;
  }> {
    if (!this.client) {
      return { success: false, message: 'Supabase belum dikonfigurasi' };
    }

    try {
      const { data: rows, error } = await this.client
        .from('wijaya_agro_erp_state')
        .select('*')
        .in('id', ['MAIN_DATABASE', TAGIHAN_CLOUD_ROW_ID, RIWAYAT_SALDO_CLOUD_ROW_ID]);

      if (error) throw error;
      const list = Array.isArray(rows) ? rows : [];
      const mainRow = list.find((r: any) => r?.id === 'MAIN_DATABASE');
      const tagihanRow = list.find((r: any) => r?.id === TAGIHAN_CLOUD_ROW_ID);
      const riwayatSaldoRow = list.find((r: any) => r?.id === RIWAYAT_SALDO_CLOUD_ROW_ID);

      if (!mainRow || !mainRow.data) {
        this.hasVerifiedCloudState = true;
        return {
          success: false,
          isEmpty: true,
          message: 'Snapshot MAIN_DATABASE belum ada di tabel wijaya_agro_erp_state',
        };
      }

      const mainData = mainRow.data as DatabaseSchema;

      // Merge isolated TAGIHAN_PIUTANG_MITRA row so older builds stripping MAIN_DATABASE.tagihanPiutangMitra never wipe data
      if (tagihanRow?.data) {
        const isolatedDeletedIds: string[] = Array.isArray(tagihanRow.data.deletedIds)
          ? tagihanRow.data.deletedIds
          : [];
        const existingDeleted: string[] = Array.isArray(mainData.deletedTransactionIds)
          ? mainData.deletedTransactionIds
          : [];

        const mergedDeleted: string[] = [];
        const deletedSeen = new Set<string>();
        for (const raw of [...existingDeleted, ...isolatedDeletedIds]) {
          const clean = String(raw || '').trim();
          const norm = normalizeTagihanId(clean);
          if (clean && !deletedSeen.has(norm)) {
            deletedSeen.add(norm);
            mergedDeleted.push(clean);
          }
        }
        mainData.deletedTransactionIds = mergedDeleted;

        const isolatedItems = Array.isArray(tagihanRow.data.items) ? tagihanRow.data.items : [];
        const mainItems = Array.isArray(mainData.tagihanPiutangMitra) ? mainData.tagihanPiutangMitra : [];
        const mergedTagihan = mergeTagihanLists(mainItems, isolatedItems, deletedSeen);
        if (mergedTagihan.length > 0 || Array.isArray(mainData.tagihanPiutangMitra) || isolatedItems.length > 0) {
          mainData.tagihanPiutangMitra = mergedTagihan;
        }
      }

      // Merge isolated RIWAYAT_UBAH_SALDO row so balance adjustment & monthly cut-off logs are never truncated or lost
      if (riwayatSaldoRow?.data) {
        const isolatedRiwayat = Array.isArray(riwayatSaldoRow.data.items)
          ? riwayatSaldoRow.data.items
          : [];
        const mainRiwayat = Array.isArray(mainData.riwayatUbahSaldo)
          ? mainData.riwayatUbahSaldo
          : [];
        const mergedRiwayat = mergeRiwayatSaldoSnapshots(mainRiwayat, isolatedRiwayat);
        if (mergedRiwayat.length > 0 || Array.isArray(mainData.riwayatUbahSaldo)) {
          mainData.riwayatUbahSaldo = mergedRiwayat;
        }

        const isolatedTutupBuku = Array.isArray(riwayatSaldoRow.data.tutupBukuRekening)
          ? riwayatSaldoRow.data.tutupBukuRekening
          : [];
        const mainTutupBuku = Array.isArray(mainData.tutupBukuRekening)
          ? mainData.tutupBukuRekening
          : [];
        const mergedTutupBuku = mergeRiwayatSaldoSnapshots(
          mainTutupBuku.map((t) => ({ ...t, timestamp: t.createdAt })),
          isolatedTutupBuku.map((t: any) => ({ ...t, timestamp: t.createdAt }))
        ).map(({ timestamp: _ts, ...rest }) => rest);
        if (mergedTutupBuku.length > 0 || Array.isArray(mainData.tutupBukuRekening)) {
          mainData.tutupBukuRekening = mergedTutupBuku as any;
        }
      }

      const mainTs = new Date(mainRow.updated_at || 0).getTime() || 0;
      const tagihanTs = new Date(tagihanRow?.updated_at || 0).getTime() || 0;
      const riwayatTs = new Date(riwayatSaldoRow?.updated_at || 0).getTime() || 0;
      let effectiveUpdatedAt = mainRow.updated_at;
      if (tagihanTs > mainTs && tagihanRow?.updated_at) {
        effectiveUpdatedAt = tagihanRow.updated_at;
      }
      if (riwayatTs > (new Date(effectiveUpdatedAt || 0).getTime() || 0) && riwayatSaldoRow?.updated_at) {
        effectiveUpdatedAt = riwayatSaldoRow.updated_at;
      }

      this.hasVerifiedCloudState = true;
      const now = getWIBDateTime();
      this.config.lastSyncTime = effectiveUpdatedAt || now.iso;
      this.config.lastSyncStatus = 'SUCCESS';
      this.config.lastSyncMessage = 'Database aktif terhubung langsung dari Cloud Supabase';
      this.saveConfig();

      return {
        success: true,
        data: mainData,
        updatedAt: effectiveUpdatedAt,
        message: this.config.lastSyncMessage,
      };
    } catch (err: any) {
      this.config.lastSyncStatus = 'ERROR';
      this.config.lastSyncMessage = err.message || 'Gagal menarik data dari Supabase';
      this.saveConfig();
      return { success: false, message: this.config.lastSyncMessage || 'Gagal menarik data dari Supabase' };
    }
  }

  private async drainQueue(): Promise<void> {
    if (this.activeDrainPromise) {
      await this.activeDrainPromise;
      return;
    }
    this.isSyncing = true;
    this.activeDrainPromise = (async () => {
      try {
        while (this.queuedData) {
          const snapshot = this.queuedData;
          const allowOverwrite = this.pendingAllowOverwrite || this.hasVerifiedCloudState;
          this.queuedData = null;
          let pushed = false;
          for (let attempt = 0; attempt < 3; attempt++) {
            const res = await this.pushToSupabase(snapshot, {
              allowOverwrite,
              fastMode: true,
            });
            if (res.success) {
              pushed = true;
              break;
            }
            if (attempt < 2) {
              const delayMs = 400 * Math.pow(2, attempt) + Math.floor(Math.random() * 150);
              await new Promise((r) => setTimeout(r, delayMs));
            }
          }
          if (!pushed) {
            // Keep latest snapshot queued and preserve unsynced flag so background polling NEVER overwrites local deletes/edits
            this.hasUnsyncedLocalChanges = true;
            this.pendingAllowOverwrite = this.pendingAllowOverwrite || allowOverwrite;
            if (!this.queuedData) {
              this.queuedData = snapshot;
            }
            if (!this.retryTimer && !IS_SERVERLESS) {
              this.retryTimer = setTimeout(() => {
                this.retryTimer = null;
                void this.drainQueue();
              }, 3000);
            }
            break;
          }
        }
      } catch (e) {
        console.warn('[SupabaseSyncEngine] Auto-sync queue error:', e);
      } finally {
        this.isSyncing = false;
        this.activeDrainPromise = null;
      }
    })();
    await this.activeDrainPromise;
  }

  /**
   * Immediate write-through flush to Supabase with bounded wait so mutations (create/edit/delete) persist right away
   */
  public async flushSync(
    data: DatabaseSchema,
    maxWaitMs = 4500,
    options?: { allowOverwrite?: boolean }
  ): Promise<void> {
    if (!this.config.autoSync || !this.client) return;
    this.markLocalMutation(data, { allowOverwrite: options?.allowOverwrite ?? true });
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }

    const syncTask = this.drainQueue();
    await Promise.race([
      syncTask,
      new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs)),
    ]);
  }

  /**
   * Non-blocking debounced trigger (for synchronous callers)
   */
  public triggerAutoSync(data: DatabaseSchema) {
    if (!this.config.autoSync || !this.client) return;
    this.markLocalMutation(data, { allowOverwrite: true });

    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
    }

    this.syncTimer = setTimeout(() => {
      void this.drainQueue();
    }, 150);
  }

  /**
   * Safe Cloud-First Reconnection:
   * Always pulls existing cloud data from Supabase FIRST so ephemeral container restarts NEVER overwrite cloud data
   * or resurrect deleted transactions from a stale local JSON cache.
   * Only pushes local data if Supabase has no MAIN_DATABASE row yet, Cloud is empty, OR this live process explicitly
   * has unsynced local mutations waiting to be flushed.
   */
  public async syncSmartWithCloud(dbManager: any): Promise<{
    direction: 'PULLED_FROM_SUPABASE' | 'PUSHED_TO_SUPABASE' | 'SKIPPED';
    message: string;
  }> {
    if (!this.client || !this.config.url || !this.config.key) {
      return { direction: 'SKIPPED', message: 'Supabase belum dikonfigurasi.' };
    }

    const pullResult = await this.pullFromSupabase();
    if (pullResult.success && pullResult.data) {
      const cloud = pullResult.data;
      const local: DatabaseSchema = dbManager.get();

      const cloudScore =
        (cloud.mitra?.length || 0) +
        (cloud.karyawan?.length || 0) +
        countAllTransactions(cloud);
      const localScore =
        (local.mitra?.length || 0) +
        (local.karyawan?.length || 0) +
        countAllTransactions(local);

      if ((cloudScore === 0 && localScore > 0) || this.hasUnsyncedLocalChanges) {
        console.log(
          `[SupabaseSyncEngine] Memprioritaskan push lokal ke Cloud Supabase (cloudScore=${cloudScore}, localScore=${localScore}, unsynced=${this.hasUnsyncedLocalChanges}).`
        );
        const pushRes = await this.pushToSupabase(local, { allowOverwrite: true, fastMode: true });
        return {
          direction: 'PUSHED_TO_SUPABASE',
          message: `Data lokal (${localScore} entitas) berhasil disimpan ke Cloud Supabase: ${pushRes.message}`,
        };
      }

      await dbManager.hydrateFromSupabase(cloud);

      // Hanya dorong balik ke Cloud jika pembersihan sistem tertentu memang mengubah record lama di Cloud
      // (JANGAN pernah dorong balik hanya karena jumlah transaksi lokal lebih banyak — itu penyebab data hapus bangkit lagi!)
      const mergedLocal = dbManager.get();
      const cloudHadSweep = (cloud.transferRekening || []).some((t: any) => t.noTransfer === 'TRF2611099999');
      const cloudHadSupplierSj =
        (cloud.pengeluaran || []).some((e: any) => String(e.kategori || '').trim().toUpperCase() === 'PEMBAYARAN_SUPPLIER_SJ') ||
        (cloud.masterItemPengeluaran || []).some((m: any) => String(m.nama || '').trim().toUpperCase() === 'PEMBAYARAN_SUPPLIER_SJ');
      const cloudKas01Saldo = (cloud.rekening || []).find((r: any) => r.kode === 'KAS01')?.saldoSaatIni;
      const mergedKas01Saldo = (mergedLocal.rekening || []).find((r: any) => r.kode === 'KAS01')?.saldoSaatIni;
      const anyDivisiSaldoChanged = (mergedLocal.rekening || []).some((mr: any) => {
        if (!String(mr?.kode || '').toUpperCase().startsWith('REK-')) return false;
        const cr = (cloud.rekening || []).find((r: any) => r.kode === mr.kode);
        return (cr?.saldoSaatIni ?? null) !== (mr?.saldoSaatIni ?? null);
      });
      const anyRekeningKategoriChanged = (mergedLocal.rekening || []).some((mr: any) => {
        const cr = (cloud.rekening || []).find((r: any) => r.kode === mr.kode);
        if (!cr) return false;
        return (
          (cr.kategori ?? null) !== (mr.kategori ?? null) ||
          Boolean(cr.isVirtual) !== Boolean(mr.isVirtual) ||
          (typeof cr.bolehMinus !== 'boolean' && typeof mr.bolehMinus === 'boolean')
        );
      });
      const cloudPenjualanDivByNo = new Map(
        (cloud.penjualan || []).map((p: any) => [p?.noPenjualan, p?.divisi])
      );
      const anyPenjualanDivisiChanged = (mergedLocal.penjualan || []).some(
        (mp: any) => mp?.noPenjualan && cloudPenjualanDivByNo.get(mp.noPenjualan) !== mp.divisi
      );
      const cloudPenjualanHbMitraByNo = new Map(
        (cloud.penjualanHasilBumi || []).map((j: any) => [j?.noPenjualan, j?.idMitra])
      );
      const anyPenjualanHbMitraChanged = (mergedLocal.penjualanHasilBumi || []).some(
        (mj: any) =>
          mj?.noPenjualan && cloudPenjualanHbMitraByNo.get(mj.noPenjualan) !== mj.idMitra
      );
      const cloudHadDupRedy = (cloud.penggajian || []).some((g: any) => g.id === 'GAJI2611047892');
      const cloudArgonDiv = (cloud.penggajian || []).find((g: any) => g.id === 'GAJI2611042435')?.divisi;
      const mergedArgonDiv = (mergedLocal.penggajian || []).find((g: any) => g.id === 'GAJI2611042435')?.divisi;
      const cloudTagihanCount = Array.isArray(cloud.tagihanPiutangMitra) ? cloud.tagihanPiutangMitra.length : -1;
      const mergedTagihanCount = Array.isArray(mergedLocal.tagihanPiutangMitra) ? mergedLocal.tagihanPiutangMitra.length : 0;
      const tagihanRecoveredOrProtected = mergedTagihanCount > Math.max(0, cloudTagihanCount);

      if (
        tagihanRecoveredOrProtected ||
        cloudHadDupRedy ||
        anyDivisiSaldoChanged ||
        anyRekeningKategoriChanged ||
        anyPenjualanDivisiChanged ||
        anyPenjualanHbMitraChanged ||
        cloudArgonDiv !== mergedArgonDiv
      ) {
        if (mergedTagihanCount > 0) {
          await this.pushTagihanPiutangSnapshot(
            mergedLocal.tagihanPiutangMitra,
            mergedLocal.deletedTransactionIds
          ).catch(() => {});
        }
        await this.pushToSupabase(mergedLocal, { allowOverwrite: true, fastMode: true }).catch((err) =>
          console.warn('[SupabaseSyncEngine] Push normalized state warning:', err)
        );
      } else if (cloudHadSweep || cloudHadSupplierSj || cloudKas01Saldo !== mergedKas01Saldo) {
        void this.pushToSupabase(mergedLocal, { allowOverwrite: true, fastMode: true }).catch((err) =>
          console.warn('[SupabaseSyncEngine] Push merged state warning:', err)
        );
      } else if (mergedTagihanCount > 0) {
        // Ensure isolated TAGIHAN_PIUTANG_MITRA mirror row is always populated on boot
        void this.pushTagihanPiutangSnapshot(
          mergedLocal.tagihanPiutangMitra,
          mergedLocal.deletedTransactionIds
        ).catch(() => {});
      }

      const mergedRiwayatCount = Array.isArray(mergedLocal.riwayatUbahSaldo)
        ? mergedLocal.riwayatUbahSaldo.length
        : 0;
      const cloudRiwayatCount = Array.isArray(cloud.riwayatUbahSaldo) ? cloud.riwayatUbahSaldo.length : 0;
      const mergedTutupRekCount = Array.isArray(mergedLocal.tutupBukuRekening)
        ? mergedLocal.tutupBukuRekening.length
        : 0;
      const cloudTutupRekCount = Array.isArray(cloud.tutupBukuRekening)
        ? cloud.tutupBukuRekening.length
        : 0;
      if (
        (mergedRiwayatCount > 0 && mergedRiwayatCount > cloudRiwayatCount) ||
        (mergedTutupRekCount > 0 && mergedTutupRekCount > cloudTutupRekCount)
      ) {
        void this.pushRiwayatUbahSaldoSnapshot(
          mergedLocal.riwayatUbahSaldo,
          mergedLocal.tutupBukuRekening
        ).catch(() => {});
      }

      return {
        direction: 'PULLED_FROM_SUPABASE',
        message: `Data utama berhasil dimuat dari Cloud Supabase (${cloud.produk?.length || 0} produk, ${cloud.mitra?.length || 0} mitra, ${cloud.karyawan?.length || 0} karyawan, ${countAllTransactions(mergedLocal)} transaksi).`,
      };
    }

    if (pullResult.isEmpty) {
      const pushRes = await this.pushToSupabase(dbManager.get());
      return {
        direction: 'PUSHED_TO_SUPABASE',
        message: pushRes.success
          ? `Inisialisasi database ke Cloud Supabase berhasil (${pushRes.message}).`
          : pushRes.message,
      };
    }

    return {
      direction: 'SKIPPED',
      message: pullResult.message,
    };
  }

  private startBackgroundPolling(dbManager: any) {
    if (IS_SERVERLESS) {
      return;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }

    this.pollTimer = setInterval(async () => {
      try {
        if (!this.isConfigured() || !this.config.autoSync || !this.client) {
          return;
        }

        // ANTI-ROLLBACK GUARD: Never pull stale cloud snapshot while local mutations are pending/unsynced
        if (this.hasPendingLocalChanges()) {
          if (this.hasUnsyncedLocalChanges && !this.isSyncing && this.queuedData) {
            void this.drainQueue();
          }
          return;
        }

        // Self-heal if initial hydration had not yet verified cloud state (e.g. boot network blip)
        if (!this.hasVerifiedCloudState) {
          const healRes = await this.syncSmartWithCloud(dbManager);
          if (healRes.direction !== 'SKIPPED') {
            console.log(`[SupabaseSyncEngine] Auto-reconnected di background: ${healRes.message}`);
          }
          return;
        }

        const { data: rows, error } = await this.client
          .from('wijaya_agro_erp_state')
          .select('id, updated_at')
          .in('id', ['MAIN_DATABASE', TAGIHAN_CLOUD_ROW_ID, RIWAYAT_SALDO_CLOUD_ROW_ID]);

        const remoteTime = Array.isArray(rows)
          ? rows.reduce((max, r: any) => Math.max(max, new Date(r?.updated_at || 0).getTime() || 0), 0)
          : 0;

        if (!error && remoteTime > 0 && !this.hasPendingLocalChanges()) {
          const localSyncTime = this.config.lastSyncTime ? new Date(this.config.lastSyncTime).getTime() : 0;
          if (remoteTime > localSyncTime + 2500) {
            console.log('[SupabaseSyncEngine] Pembaruan terdeteksi di Cloud Supabase. Menyinkronkan...');
            const pull = await this.pullFromSupabase();
            if (pull.success && pull.data && !this.hasPendingLocalChanges()) {
              await dbManager.hydrateFromSupabase(pull.data);
              console.log('[SupabaseSyncEngine] Database berhasil diperbarui dari Cloud Supabase.');
            }
          }
        }
      } catch {
        // Silent background check
      }
    }, 25000);
  }

  /**
   * Ensures cold starts hydrate from Cloud Supabase AND warm instances automatically
   * self-heal / pull fresh snapshots whenever Cloud Supabase changes.
   */
  public async ensureFreshCloudState(dbManager: any, maxAgeMs = 30000): Promise<void> {
    await this.ensureHydrated();
    if (!this.isConfigured() || !this.client) {
      return;
    }

    // ANTI-ROLLBACK GUARD: If local mutations exist or were just committed, push them out — NEVER overwrite local memory!
    if (this.hasPendingLocalChanges()) {
      if (this.hasUnsyncedLocalChanges && !this.isSyncing && this.queuedData) {
        void this.drainQueue();
      }
      return;
    }

    const now = Date.now();
    const needsImmediateRecovery = !this.serverlessInitialized || !this.hasVerifiedCloudState;
    if (!needsImmediateRecovery && (now - this.lastCloudCheckAt < maxAgeMs || this.isSyncing || this.queuedData)) {
      return;
    }

    if (this.activeFreshCheckPromise) {
      await this.activeFreshCheckPromise;
      return;
    }

    this.activeFreshCheckPromise = (async () => {
      try {
        if (!this.serverlessInitialized) {
          await this.initOnServerStart(dbManager);
          return;
        }

        this.lastCloudCheckAt = Date.now();

        if (this.hasPendingLocalChanges()) return;

        if (!this.hasVerifiedCloudState) {
          await this.syncSmartWithCloud(dbManager);
          return;
        }

        if (!this.client) return;
        const { data: rows, error } = await this.client
          .from('wijaya_agro_erp_state')
          .select('id, updated_at')
          .in('id', ['MAIN_DATABASE', TAGIHAN_CLOUD_ROW_ID, RIWAYAT_SALDO_CLOUD_ROW_ID]);

        const remoteTime = Array.isArray(rows)
          ? rows.reduce((max, r: any) => Math.max(max, new Date(r?.updated_at || 0).getTime() || 0), 0)
          : 0;

        if (!error && remoteTime > 0 && !this.hasPendingLocalChanges()) {
          const localSyncTime = this.config.lastSyncTime ? new Date(this.config.lastSyncTime).getTime() : 0;
          if (remoteTime > localSyncTime + 2000) {
            const pull = await this.pullFromSupabase();
            if (pull.success && pull.data && !this.hasPendingLocalChanges()) {
              await dbManager.hydrateFromSupabase(pull.data);
            }
          }
        }
      } catch {
        // Non-fatal check on warm request
      } finally {
        this.activeFreshCheckPromise = null;
      }
    })();

    await this.activeFreshCheckPromise;
  }

  /**
   * Server startup initialization:
   * Hydrates database from Supabase BEFORE serving requests so Supabase is the single source of truth.
   * Always starts background self-healing polling even if initial network check experiences a transient blip.
   */
  public async initOnServerStart(dbManager: any) {
    const runHydration = async () => {
      if (!this.isConfigured() || !this.client) {
        console.log('[SupabaseSyncEngine] Menunggu kredensial Cloud Supabase.');
        return;
      }

      this.serverlessInitialized = true;
      this.startBackgroundPolling(dbManager);

      console.log('[SupabaseSyncEngine] Menghubungkan ke Single Source of Truth Cloud Supabase...');
      try {
        const test = await this.testConnection();
        if (!test.success) {
          console.warn('[SupabaseSyncEngine] Koneksi Supabase belum merespons saat startup (akan auto-retry):', test.message);
          return;
        }

        if (test.tableExists !== false) {
          const syncRes = await this.syncSmartWithCloud(dbManager);
          console.log(`[SupabaseSyncEngine] [${syncRes.direction}] ${syncRes.message}`);
        }

        this.lastCloudCheckAt = Date.now();
      } catch (err) {
        console.warn('[SupabaseSyncEngine] Error saat inisialisasi startup (akan auto-retry):', err);
      }
    };

    this.hydrationPromise = Promise.race([
      runHydration(),
      new Promise<void>((resolve) => setTimeout(resolve, IS_SERVERLESS ? 8500 : 12000)),
    ]);

    await this.hydrationPromise;
    this.hydrationPromise = null;
  }

  /**
   * Generate SQL DDL script for setting up Supabase tables
   */
  public getSqlSchemaScript(): string {
    return `-- ==========================================================
-- SKRIP INISIALISASI DATABASE SUPABASE: PT. WIJAYA AGRO PERKASA
-- Jalankan skrip ini di: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ==========================================================

-- 1. Tabel Utama Single Source of Truth ERP (Seluruh Modul Terpadu)
CREATE TABLE IF NOT EXISTS wijaya_agro_erp_state (
  id TEXT PRIMARY KEY DEFAULT 'MAIN_DATABASE',
  data JSONB NOT NULL,
  karyawan_count INT DEFAULT 0,
  mitra_count INT DEFAULT 0,
  transaksi_count INT DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by TEXT DEFAULT 'KasirWap ERP'
);

CREATE INDEX IF NOT EXISTS idx_erp_state_updated ON wijaya_agro_erp_state (updated_at);

-- 2. Tabel Relasional Produk & Stok Barang
CREATE TABLE IF NOT EXISTS produk (
  kode TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  kategori TEXT DEFAULT 'LAINNYA',
  satuan TEXT DEFAULT 'SAK',
  harga_beli NUMERIC DEFAULT 0,
  harga_jual NUMERIC DEFAULT 0,
  harga_khusus_rekanan NUMERIC DEFAULT 0,
  stok NUMERIC DEFAULT 0,
  status TEXT DEFAULT 'AKTIF',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Tabel Relasional Karyawan
CREATE TABLE IF NOT EXISTS karyawan (
  id TEXT PRIMARY KEY,
  nik TEXT,
  nama TEXT NOT NULL,
  jabatan TEXT,
  divisi TEXT,
  telepon TEXT,
  status TEXT DEFAULT 'AKTIF',
  upah_harian_standar NUMERIC DEFAULT 0,
  uang_makan_standar NUMERIC DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Tabel Relasional Mitra (Petani, Supplier, Customer, Karyawan)
CREATE TABLE IF NOT EXISTS mitra (
  id TEXT PRIMARY KEY,
  kode TEXT,
  nama TEXT NOT NULL,
  role TEXT DEFAULT 'MITRA_TANI',
  telepon TEXT,
  alamat TEXT,
  status TEXT DEFAULT 'AKTIF',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Enable Row Level Security (RLS) & Policy Akses Aplikasi
ALTER TABLE wijaya_agro_erp_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE karyawan ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitra ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all for authenticated/anon" ON wijaya_agro_erp_state;
CREATE POLICY "Allow all for authenticated/anon" ON wijaya_agro_erp_state FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for authenticated/anon" ON produk;
CREATE POLICY "Allow all for authenticated/anon" ON produk FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for authenticated/anon" ON karyawan;
CREATE POLICY "Allow all for authenticated/anon" ON karyawan FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all for authenticated/anon" ON mitra;
CREATE POLICY "Allow all for authenticated/anon" ON mitra FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 6. Bucket Supabase Storage untuk Foto Bukti Nota & Inventaris (Anti-Bloat JSONB)
INSERT INTO storage.buckets (id, name, public)
VALUES ('erp-bukti-nota', 'erp-bukti-nota', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public Access erp-bukti-nota" ON storage.objects;
CREATE POLICY "Public Access erp-bukti-nota"
ON storage.objects FOR ALL TO anon, authenticated
USING (bucket_id = 'erp-bukti-nota')
WITH CHECK (bucket_id = 'erp-bukti-nota');
`;
  }

  /**
   * Offloads base64 receipt/evidence photos to Cloud Supabase:
   * 1. Tries Supabase Storage bucket ('erp-bukti-nota') if active.
   * 2. Automatically persists to dedicated Cloud Supabase row (`BUKTI_IMG_*` in `wijaya_agro_erp_state`)
   *    so images remain 100% persistent across server restarts/refreshes even when storage bucket SQL hasn't been run.
   */
  public async uploadBuktiImageWithStorageInfo(
    dataUrl: string,
    prefix = 'bukti',
    forceRetry = false
  ): Promise<{ url: string; storage: 'SUPABASE_STORAGE' | 'SUPABASE_CLOUD' } | null> {
    if (!this.client || !dataUrl || !dataUrl.startsWith('data:image/')) {
      return null;
    }

    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) return null;

    const contentType = match[1];
    const base64Body = match[2];
    const buffer = Buffer.from(base64Body, 'base64');
    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
    const safePrefix = String(prefix || 'bukti').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'bukti';
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const rand = Math.random().toString(36).slice(2, 8);
    const ts = Date.now();
    const objectPath = `${ym}/${safePrefix}_${ts}_${rand}.${ext}`;
    const bucketName = 'erp-bukti-nota';

    // Layer 1: Try Supabase Storage Bucket ('erp-bukti-nota')
    const shouldTryBucket = forceRetry || Date.now() >= this.storageUnavailableUntil;
    if (shouldTryBucket) {
      try {
        let { error: uploadErr } = await this.client.storage
          .from(bucketName)
          .upload(objectPath, buffer, { contentType, upsert: true });

        if (
          !forceRetry &&
          uploadErr &&
          (uploadErr.message?.toLowerCase().includes('not found') ||
            uploadErr.message?.toLowerCase().includes('bucket'))
        ) {
          try {
            await this.client.storage.createBucket(bucketName, { public: true });
            const retry = await this.client.storage
              .from(bucketName)
              .upload(objectPath, buffer, { contentType, upsert: true });
            uploadErr = retry.error;
          } catch {
            // Bucket creation blocked by anon RLS — fall through to Cloud DB layer
          }
        }

        if (!uploadErr) {
          this.storageUnavailableUntil = 0;
          const { data: pub } = this.client.storage.from(bucketName).getPublicUrl(objectPath);
          if (pub?.publicUrl) {
            return { url: pub.publicUrl, storage: 'SUPABASE_STORAGE' };
          }
        } else {
          // Cache bucket unavailability for 2 minutes so batch offloads stay fast via Cloud DB layer
          this.storageUnavailableUntil = Date.now() + 2 * 60 * 1000;
        }
      } catch {
        this.storageUnavailableUntil = Date.now() + 2 * 60 * 1000;
      }
    }

    // Layer 2: Automatic Permanent Cloud DB Storage (`wijaya_agro_erp_state` dedicated image row)
    try {
      const imgRowId = `BUKTI_IMG_${safePrefix}_${ts}_${rand}`;
      const { error: dbImgErr } = await this.client
        .from('wijaya_agro_erp_state')
        .upsert(
          {
            id: imgRowId,
            data: {
              kind: 'BUKTI_IMAGE',
              contentType,
              dataUrl,
              createdAt: now.toISOString(),
            },
            karyawan_count: 0,
            mitra_count: 0,
            transaksi_count: 0,
            updated_at: now.toISOString(),
            updated_by: 'KasirWap Evidence',
          },
          { onConflict: 'id' }
        );

      if (!dbImgErr) {
        if (this.buktiImageCache.size > 200) {
          const oldestKey = this.buktiImageCache.keys().next().value;
          if (oldestKey) this.buktiImageCache.delete(oldestKey);
        }
        this.buktiImageCache.set(imgRowId, { buffer, contentType });
        return {
          url: `/api/bukti-image/${imgRowId}`,
          storage: 'SUPABASE_CLOUD',
        };
      }
      console.warn('[SupabaseSyncEngine] Cloud DB image upsert failed:', dbImgErr.message);
    } catch (err: any) {
      console.warn('[SupabaseSyncEngine] Cloud DB image exception:', err?.message || err);
    }

    return null;
  }

  public async uploadBuktiImage(
    dataUrl: string,
    prefix = 'bukti',
    forceRetry = false
  ): Promise<string | null> {
    const res = await this.uploadBuktiImageWithStorageInfo(dataUrl, prefix, forceRetry);
    return res?.url || null;
  }

  public async getBuktiImage(
    imageId: string
  ): Promise<{ buffer: Buffer; contentType: string } | null> {
    const cleanId = String(imageId || '').trim();
    if (!/^BUKTI_IMG_[a-zA-Z0-9_-]+$/.test(cleanId)) {
      return null;
    }

    const cached = this.buktiImageCache.get(cleanId);
    if (cached) {
      return cached;
    }

    if (!this.client) {
      this.reloadConfigIfMissing();
    }
    if (!this.client) {
      return null;
    }

    try {
      const { data, error } = await this.client
        .from('wijaya_agro_erp_state')
        .select('data')
        .eq('id', cleanId)
        .maybeSingle();

      if (error || !data?.data?.dataUrl) {
        return null;
      }

      const rawDataUrl = String(data.data.dataUrl);
      const match = rawDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return null;
      }

      const result = {
        contentType: match[1],
        buffer: Buffer.from(match[2], 'base64'),
      };

      if (this.buktiImageCache.size > 200) {
        const oldestKey = this.buktiImageCache.keys().next().value;
        if (oldestKey) this.buktiImageCache.delete(oldestKey);
      }
      this.buktiImageCache.set(cleanId, result);
      return result;
    } catch {
      return null;
    }
  }

  /**
   * Persist an uploaded company document binary file to Supabase Cloud:
   * 1. Tries Supabase Storage Bucket ('erp-bukti-nota' under `company-docs/`)
   * 2. Automatically falls back to a dedicated Cloud row (`DOC_FILE_<docId>`) in `wijaya_agro_erp_state`
   *    so files remain downloadable after restarts or across devices.
   */
  public async uploadCompanyDocumentFile(params: {
    docId: string;
    buffer: Buffer;
    contentType: string;
    ekstensi: string;
    namaFileAsli: string;
  }): Promise<{
    storageMode: 'SUPABASE_STORAGE' | 'SUPABASE_CLOUD';
    cloudRowId?: string;
    cloudStoragePath?: string;
    cloudUrl?: string;
  } | null> {
    if (!this.client) {
      this.reloadConfigIfMissing();
    }
    if (!this.client) {
      return null;
    }

    const safeDocId = String(params.docId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeDocId) return null;

    const safeExt = String(params.ekstensi || 'bin').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const objectPath = `company-docs/${ym}/${safeDocId}.${safeExt}`;
    const bucketName = 'erp-bukti-nota';

    // Layer 1: Try Supabase Storage Bucket
    if (Date.now() >= this.storageUnavailableUntil) {
      try {
        const { error: uploadErr } = await this.client.storage
          .from(bucketName)
          .upload(objectPath, params.buffer, {
            contentType: params.contentType || 'application/octet-stream',
            upsert: true,
          });
        if (!uploadErr) {
          this.storageUnavailableUntil = 0;
          const { data: pub } = this.client.storage.from(bucketName).getPublicUrl(objectPath);
          return {
            storageMode: 'SUPABASE_STORAGE',
            cloudStoragePath: objectPath,
            cloudUrl: pub?.publicUrl || undefined,
          };
        }
        this.storageUnavailableUntil = Date.now() + 2 * 60 * 1000;
      } catch {
        this.storageUnavailableUntil = Date.now() + 2 * 60 * 1000;
      }
    }

    // Layer 2: Dedicated row in wijaya_agro_erp_state (safe for files up to ~15MB)
    try {
      const cloudRowId = `DOC_FILE_${safeDocId}`;
      const { error: dbErr } = await this.client
        .from('wijaya_agro_erp_state')
        .upsert(
          {
            id: cloudRowId,
            data: {
              kind: 'COMPANY_DOCUMENT',
              docId: safeDocId,
              namaFileAsli: params.namaFileAsli,
              contentType: params.contentType || 'application/octet-stream',
              dataBase64: params.buffer.toString('base64'),
              createdAt: now.toISOString(),
            },
            karyawan_count: 0,
            mitra_count: 0,
            transaksi_count: 0,
            updated_at: now.toISOString(),
            updated_by: 'Company Docs Archive',
          },
          { onConflict: 'id' }
        );
      if (!dbErr) {
        return {
          storageMode: 'SUPABASE_CLOUD',
          cloudRowId,
        };
      }
      console.warn('[SupabaseSyncEngine] Company document Cloud DB upsert failed:', dbErr.message);
    } catch (err: any) {
      console.warn('[SupabaseSyncEngine] Company document Cloud DB exception:', err?.message || err);
    }

    return null;
  }

  public async getCompanyDocumentFile(params: {
    docId: string;
    cloudRowId?: string;
    cloudStoragePath?: string;
  }): Promise<{ buffer: Buffer; contentType?: string } | null> {
    if (!this.client) {
      this.reloadConfigIfMissing();
    }
    if (!this.client) {
      return null;
    }

    const safeDocId = String(params.docId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeDocId) return null;

    // Try Storage bucket first if path recorded
    if (params.cloudStoragePath) {
      try {
        const { data, error } = await this.client.storage
          .from('erp-bukti-nota')
          .download(params.cloudStoragePath);
        if (!error && data) {
          const arrBuf = await data.arrayBuffer();
          return {
            buffer: Buffer.from(arrBuf),
            contentType: data.type || undefined,
          };
        }
      } catch {
        // Fall through to Cloud DB row check
      }
    }

    // Try dedicated Cloud DB row
    const rowId =
      params.cloudRowId && /^DOC_FILE_[a-zA-Z0-9_-]+$/.test(params.cloudRowId)
        ? params.cloudRowId
        : `DOC_FILE_${safeDocId}`;
    try {
      const { data, error } = await this.client
        .from('wijaya_agro_erp_state')
        .select('data')
        .eq('id', rowId)
        .maybeSingle();
      if (!error && data?.data?.dataBase64) {
        return {
          buffer: Buffer.from(String(data.data.dataBase64), 'base64'),
          contentType: typeof data.data.contentType === 'string' ? data.data.contentType : undefined,
        };
      }
    } catch {
      return null;
    }

    return null;
  }

  public async deleteCompanyDocumentFile(params: {
    docId: string;
    cloudRowId?: string;
    cloudStoragePath?: string;
  }): Promise<void> {
    if (!this.client) {
      this.reloadConfigIfMissing();
    }
    if (!this.client) return;

    const safeDocId = String(params.docId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeDocId) return;

    if (params.cloudStoragePath) {
      try {
        await this.client.storage.from('erp-bukti-nota').remove([params.cloudStoragePath]);
      } catch {
        // Ignore storage cleanup error
      }
    }

    const rowId =
      params.cloudRowId && /^DOC_FILE_[a-zA-Z0-9_-]+$/.test(params.cloudRowId)
        ? params.cloudRowId
        : `DOC_FILE_${safeDocId}`;
    try {
      await this.client.from('wijaya_agro_erp_state').delete().eq('id', rowId);
    } catch {
      // Ignore DB cleanup error
    }
  }
}

export const supabaseSyncEngine = new SupabaseSyncEngine();
