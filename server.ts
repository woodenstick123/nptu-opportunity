import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_OPPORTUNITIES } from './src/data/initialOpportunities.ts';
import {
  getServiceConfigStatus,
  readFormalStoreFromFirestore,
  runFormalScanJob,
} from './server/formalScan.ts';
import { runNptuTrialFetch } from './server/trialFetch.ts';
import type { TrialFetchResponse } from './src/types/opportunity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function safeCompareSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isDev = process.argv.includes('--dev');

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'nptu-opportunities-hub' });
  });

  app.get('/api/opportunities', async (_req, res) => {
    const status = getServiceConfigStatus();
    if (!status.firestoreConfigured) {
      res.json({
        opportunities: INITIAL_OPPORTUNITIES,
        formalAddedCount: 0,
        pendingOpportunities: [],
        scanLogs: [],
        source: 'static-seed',
      });
      return;
    }

    try {
      const store = await readFormalStoreFromFirestore();
      res.json({
        opportunities: [...INITIAL_OPPORTUNITIES, ...store.addedOpportunities],
        formalAddedCount: store.addedOpportunities.length,
        pendingOpportunities: store.pendingOpportunities,
        scanLogs: store.scanLogs,
        source: 'firestore-merged',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '讀取正式資料庫失敗';
      res.status(200).json({
        opportunities: INITIAL_OPPORTUNITIES,
        formalAddedCount: 0,
        pendingOpportunities: [],
        scanLogs: [],
        source: 'static-fallback',
        error: message,
      });
    }
  });

  app.get('/api/admin/status', async (_req, res) => {
    const status = getServiceConfigStatus();
    if (status.firestoreConfigured) {
      try {
        const store = await readFormalStoreFromFirestore();
        status.formalAddedCount = store.addedOpportunities.length;
        status.pendingReviewCount = store.pendingOpportunities.length;
        if (store.scanLogs.length > 0) {
          const latest = store.scanLogs[store.scanLogs.length - 1];
          status.lastFormalScanAt = latest.executedAt;
        }
      } catch {
        // Keep base status if Firestore read fails
      }
    }
    res.json(status);
  });

  let inFlightTrialFetch: Promise<TrialFetchResponse> | null = null;
  app.post('/api/trial-fetch', async (_req, res) => {
    try {
      if (!inFlightTrialFetch) {
        inFlightTrialFetch = runNptuTrialFetch().finally(() => {
          inFlightTrialFetch = null;
        });
      }
      const data = await inFlightTrialFetch;
      res.json({ ok: true, data });
    } catch (err) {
      const message = err instanceof Error ? err.message : '試抓屏大公告時發生錯誤';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/admin/scan', async (req, res) => {
    const status = getServiceConfigStatus();
    const adminSecret = process.env.ADMIN_SCAN_SECRET?.trim();
    const providedSecret = String(req.headers['x-admin-token'] || '');

    if (!adminSecret || !status.formalScanReady) {
      res.status(503).json({
        ok: false,
        error: `正式掃描尚未啟用，缺少設定：${status.missingRequirements.join('、')}`,
        status,
      });
      return;
    }

    if (!providedSecret || !safeCompareSecret(providedSecret, adminSecret)) {
      res.status(401).json({
        ok: false,
        error: '管理者驗證權杖無效或未提供。',
      });
      return;
    }

    try {
      const result = await runFormalScanJob();
      res.json({ ok: true, result });
    } catch (err) {
      const message = err instanceof Error ? err.message : '正式掃描執行失敗';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/cron/daily-scan', async (req, res) => {
    const status = getServiceConfigStatus();
    const cronSecret = process.env.CRON_SECRET?.trim();
    const provided = String(req.headers['x-cron-secret'] || '');

    if (!cronSecret || !status.formalScanReady) {
      res.status(503).json({
        ok: false,
        error: `排程掃描尚未啟用：${status.missingRequirements.join('、')}`,
      });
      return;
    }

    if (!provided || !safeCompareSecret(provided, cronSecret)) {
      res.status(401).json({ ok: false, error: '排程驗證失敗' });
      return;
    }

    try {
      const result = await runFormalScanJob();
      res.json({ ok: true, result });
    } catch (err) {
      const message = err instanceof Error ? err.message : '排程掃描執行失敗';
      res.status(500).json({ ok: false, error: message });
    }
  });

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('尚未建置前端頁面，請先執行 npm run build 後再啟動 npm start。');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (${isDev ? 'dev' : 'production'})`);
  });
}

startServer();
