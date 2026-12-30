import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.resolve(distPath, 'index.html');

  const isDevCommand =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev';

  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (!isDevCommand && fs.existsSync(distIndexPath));

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Lazy-initialize ERP backend modules asynchronously so HTTP port 3000 binds in <50ms
  let apiRouterInstance: express.Router | null = null;
  let supabaseConfiguredFlag = false;

  let supabaseEngineRef: { isConfigured: () => boolean } | null = null;

  const backendReadyPromise = (async () => {
    const [{ apiRouter, runSyncPaidGajiTambangToKasbonAndPiutang }, { dbManager }, { supabaseSyncEngine }] = await Promise.all([
      import('./src/server/routes.ts'),
      import('./src/server/db.ts'),
      import('./src/server/supabase.ts'),
    ]);
    apiRouterInstance = apiRouter;
    supabaseEngineRef = supabaseSyncEngine;
    supabaseConfiguredFlag = supabaseSyncEngine.isConfigured();

    supabaseSyncEngine
      .initOnServerStart(dbManager)
      .then(async () => {
        supabaseConfiguredFlag = supabaseSyncEngine.isConfigured();
        try {
          const syncRes = await runSyncPaidGajiTambangToKasbonAndPiutang();
          if (syncRes.syncedCount > 0) {
            console.log(
              `[TambangSync] ${syncRes.syncedCount} pembayaran gaji tambang disinkronkan ke Arus Kas & Piutang TAMBANG PULAU KEMUNING.`
            );
          }
        } catch (syncErr) {
          console.warn('[TambangSync] Gagal sinkronisasi otomatis gaji tambang:', syncErr);
        }
      })
      .catch((err) => {
        console.warn('[SupabaseSyncEngine] Error during initOnServerStart:', err);
      });

    return { apiRouter, dbManager, supabaseSyncEngine };
  })();

  // Instant health check (responds immediately during cold start)
  app.get('/api/health', (_req, res) => {
    const isCloud = supabaseEngineRef ? supabaseEngineRef.isConfigured() : supabaseConfiguredFlag;
    res.json({
      status: 'ok',
      app: 'ERP Wijaya Agro',
      mode: isProduction ? 'production' : 'development',
      singleSource: isCloud ? 'SUPABASE_CLOUD' : 'LOCAL_READY',
      timestamp: new Date().toISOString(),
    });
  });

  interface CachedMutationResponse {
    status: number;
    body: any;
    expiresAt: number;
  }

  const completedIdempotencyMap = new Map<string, CachedMutationResponse>();
  const inFlightMutationMap = new Map<string, Promise<{ status: number; body: any }>>();
  const recentPayloadFingerprintMap = new Map<string, CachedMutationResponse>();

  const pruneIdempotencyStores = () => {
    const now = Date.now();
    for (const [k, v] of completedIdempotencyMap.entries()) {
      if (v.expiresAt <= now) completedIdempotencyMap.delete(k);
    }
    for (const [k, v] of recentPayloadFingerprintMap.entries()) {
      if (v.expiresAt <= now) recentPayloadFingerprintMap.delete(k);
    }
  };

  // Ensure backend modules, fresh Cloud Supabase hydration & idempotency guard settle before serving /api/* routes
  app.use('/api', async (req, res, next) => {
    try {
      const { dbManager, supabaseSyncEngine } = await backendReadyPromise;
      const method = String(req.method || 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') {
        if (!String(req.path || '').startsWith('/bukti-image/')) {
          await supabaseSyncEngine.ensureFreshCloudState(dbManager, 30000);
        }
        if (apiRouterInstance) {
          return apiRouterInstance(req, res, next);
        }
        return next();
      }

      await supabaseSyncEngine.ensureInitializedOnce(dbManager);

      // Exclude stateless read/lookup/auth POST endpoints from mutation deduplication
      const subPath = String(req.path || '').toLowerCase();
      const isReadOnlyPost =
        subPath === '/transaksi/detail' ||
        subPath === '/access/verify-pin' ||
        subPath === '/upload-bukti' ||
        subPath.startsWith('/supabase/');

      if (!isReadOnlyPost && (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')) {
        pruneIdempotencyStores();

        const rawIdemHeader = String(req.headers['x-idempotency-key'] || '').trim();
        const idemKey = rawIdemHeader ? `idem:${method}:${subPath}:${rawIdemHeader}` : '';

        // 4.5-second identical payload fingerprint guard for POST transaction creation endpoints
        const bodyJson = req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
        const payloadHash =
          method === 'POST' && bodyJson.length > 2
            ? `fp:${method}:${subPath}:${crypto.createHash('sha256').update(bodyJson).digest('hex')}`
            : '';

        if (idemKey) {
          const cached = completedIdempotencyMap.get(idemKey);
          if (cached && cached.expiresAt > Date.now()) {
            res.setHeader('X-Idempotent-Replay', 'true');
            return res.status(cached.status).json(cached.body);
          }
          const inFlight = inFlightMutationMap.get(idemKey);
          if (inFlight) {
            const shared = await inFlight;
            res.setHeader('X-Idempotent-Replay', 'coalesced');
            return res.status(shared.status).json(shared.body);
          }
        }

        if (payloadHash) {
          const recentDup = recentPayloadFingerprintMap.get(payloadHash);
          if (recentDup && recentDup.expiresAt > Date.now()) {
            res.setHeader('X-Duplicate-Prevented', 'true');
            return res.status(recentDup.status).json(recentDup.body);
          }
          const inFlightDup = inFlightMutationMap.get(payloadHash);
          if (inFlightDup) {
            const shared = await inFlightDup;
            res.setHeader('X-Duplicate-Prevented', 'coalesced');
            return res.status(shared.status).json(shared.body);
          }
        }

        let settleFlight: ((val: { status: number; body: any }) => void) | null = null;
        let rejectFlight: ((err: any) => void) | null = null;
        const flightPromise = new Promise<{ status: number; body: any }>((resolve, reject) => {
          settleFlight = resolve;
          rejectFlight = reject;
        });
        // Prevent unhandled rejection if no duplicate waiter attaches
        flightPromise.catch(() => {});

        if (idemKey) inFlightMutationMap.set(idemKey, flightPromise);
        if (payloadHash) inFlightMutationMap.set(payloadHash, flightPromise);

        let settled = false;
        const cleanupFlight = () => {
          if (idemKey) inFlightMutationMap.delete(idemKey);
          if (payloadHash) inFlightMutationMap.delete(payloadHash);
        };

        const origJson = res.json.bind(res);
        res.json = ((body: any) => {
          if (!settled) {
            settled = true;
            const status = res.statusCode || 200;
            const isSuccess = status >= 200 && status < 300 && body?.success !== false;
            if (isSuccess) {
              const now = Date.now();
              if (idemKey) {
                completedIdempotencyMap.set(idemKey, {
                  status,
                  body,
                  expiresAt: now + 10 * 60 * 1000, // 10 minutes TTL
                });
              }
              if (payloadHash) {
                recentPayloadFingerprintMap.set(payloadHash, {
                  status,
                  body,
                  expiresAt: now + 4500, // 4.5 seconds rapid double-submit window
                });
              }
            }
            cleanupFlight();
            settleFlight?.({ status, body });
          }
          return origJson(body);
        }) as any;

        res.once('close', () => {
          if (!settled) {
            settled = true;
            cleanupFlight();
            rejectFlight?.(new Error('Koneksi permintaan sebelumnya terputus'));
          }
        });
      }

      if (apiRouterInstance) {
        return apiRouterInstance(req, res, next);
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  // Strict JSON 404 catch-all for unmatched /api/* routes so they NEVER fall through to SPA index.html
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      message: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl}`,
    });
  });

  if (!isProduction) {
    // Auto-heal any browser that previously installed VitePWA dev-sw.js or sw.js on this dev host
    const selfDestructSwScript = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      } catch {}
      try {
        await self.registration.unregister();
      } catch {}
      try {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.navigate(client.url);
        }
      } catch {}
    })()
  );
});
`.trim();

    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.send(selfDestructSwScript);
    });

    const disableHmr = process.env.DISABLE_HMR === 'true';

    // Development mode: attach Vite middleware lazily so port 3000 listens immediately
    let viteMiddleware: any = null;
    const viteInitPromise = import('vite')
      .then(({ createServer }) =>
        createServer({
          server: {
            allowedHosts: true,
            middlewareMode: disableHmr ? true : { server: httpServer },
            ws: disableHmr ? false : { server: httpServer },
            hmr: disableHmr
              ? false
              : {
                  server: httpServer,
                  overlay: false,
                },
            watch: disableHmr
              ? null
              : {
                  ignored: ['**/data/**', '**/dist/**'],
                },
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteInitPromise;
        }
        return viteMiddleware(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    // Production mode: serve prebuilt static files from dist/
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(distIndexPath);
    });
  }

  // Global error handler — always return valid JSON for /api/* errors
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    if (req.originalUrl.startsWith('/api')) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({
        success: false,
        message: err?.message || 'Terjadi kesalahan internal pada server API',
      });
    }
    next(err);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERP Wijaya Agro] Server started on port ${PORT} (isProd: ${isProduction})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
