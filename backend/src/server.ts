// File: backend/src/server.ts
// Load .env BEFORE any other module reads process.env (ESM imports are hoisted)
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { AI_SHARED_ENABLED, ALLOWED_ORIGINS, isAllowedOrigin } from './config.js';
import { sendAccessPage } from './access-page.js';
import accessRoutes from './access-routes.js';
import aiRoutes from './ai-routes.js';
import handoverRoutes from './handover-routes.js';
import paypalRoutes from './paypal-routes.js';

/**
 * Spendito backend - PayPal OAuth/reporting proxy and shared AI access.
 *
 * The former FinTS/Volksbank integration and its SQLite storage were removed;
 * the server stores no bookings in readable form (see handover-routes.ts for encrypted backups,
 * access-store.ts for the list of approved devices).
 */

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by');
// Railway's proxy adds the visitor's address as the last entry (used for the request limit)
app.set('trust proxy', 1);

// CORS: only allow-listed frontend origins. Requests without an Origin header
// (health checks, server-to-server) are not affected by CORS anyway.
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || isAllowedOrigin(origin));
    },
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

// Before the general size limit: encrypted backups are larger
app.use('/api/handover', handoverRoutes);

app.use(express.json({ limit: '100kb' }));

// Health check (used by Railway)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// PayPal routes
app.use('/api/paypal', paypalRoutes);

// KI-Zugang: request + approval, AI requests of approved devices
app.get('/freigabe', sendAccessPage);
app.use('/api/access', accessRoutes);
app.use('/api/ai', aiRoutes);

// Unknown routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({ code: 'NOT_FOUND', error: 'Diese Funktion gibt es nicht.' });
});

// Central error handler (e.g. malformed JSON) - never leak internals
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(400).json({ code: 'INVALID_INPUT', error: 'Ungültige Anfrage.' });
    return;
  }
  console.error('[Server] Unhandled error:', err instanceof Error ? err.message : 'unknown error');
  res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Ein interner Fehler ist aufgetreten. Bitte versuche es später erneut.' });
});

app.listen(PORT, () => {
  console.log(`🚀 Spendito Backend running on port ${PORT}`);
  console.log(`🤖 Shared AI access: ${AI_SHARED_ENABLED ? 'on' : 'off'}`);
  if (ALLOWED_ORIGINS.length === 0) {
    console.warn('⚠️  ALLOWED_ORIGINS is not set - browser requests from the web app will be rejected (CORS).');
  } else {
    console.log(`🔒 Allowed origins: ${ALLOWED_ORIGINS.join(', ')}`);
  }
});

export default app;
