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

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // API Routes
  app.use('/api', apiRouter);

  const PORT = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';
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
      res.send('Run "npm run build" before starting in production mode.');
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
