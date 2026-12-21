import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getDb } from './server/db.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';
import apiRouter from './server/routes.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  // Initialize SQLite schema and auto-import CSV files on first start
  const db = getDb();
  const seedResult = seedDatabaseIfEmpty(db);
  console.log(`[SQLite] ${seedResult.summary}`);

  const isProd = process.env.NODE_ENV === 'production';
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Build explicit CORS origin allowlist (never wildcard '*')
  const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, ''))
    .map((s) => {
      try {
        return new URL(s).origin;
      } catch {
        return s;
      }
    })
    .filter(Boolean);
  const appUrlOrigin = (() => {
    const raw = (process.env.APP_URL ?? '').trim();
    if (!raw || raw === 'MY_APP_URL') return null;
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  })();
  const allowedOrigins = new Set<string>([
    ...configuredOrigins,
    ...(appUrlOrigin ? [appUrlOrigin] : []),
    ...(!isProd
      ? [
          'http://localhost:3000',
          'http://localhost:5173',
          'http://127.0.0.1:3000',
          'http://127.0.0.1:5173',
        ]
      : []),
  ]);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin?.replace(/\/+$/, '');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(origin && allowedOrigins.has(origin) ? 204 : 403).end();
      return;
    }
    next();
  });

  // API Routes
  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const PORT = Number(process.env.PORT ?? 3000);
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({ service: 'FieldPulse TN API', status: 'ok', health: '/api/health' });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] FieldPulse TN running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
