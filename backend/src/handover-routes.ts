// File: backend/src/handover-routes.ts
/**
 * "Übergabe": the app leaves an encrypted backup here, the developer picks it up.
 *
 * - The content is encrypted in the browser. This server cannot read it.
 * - Reading and deleting needs the pickup token. Only its SHA-256 hash is stored here,
 *   a random 256 bit token cannot be calculated from it.
 * - Files live in the temp folder: they are gone after a redeploy and after 30 days.
 */
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { isAllowedOrigin } from './config.js';

const FOLDER = join(tmpdir(), 'spendito-handover');
const PICKUP_TOKEN_HASH = '1326986c15a9514154598c0aaa583c89fa136cb9ad5799d43a9d558d97d95b6b';
const MAX_FILES = 20;
const MAX_UPLOADS_PER_HOUR = 20;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const ID = /^\d{13}_(before|after)_[0-9a-f-]{36}$/;

const router = Router();
let recentUploads: number[] = [];

const isBase64 = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' && value.length <= maxLength && BASE64.test(value);

function requireToken(req: Request, res: Response, next: NextFunction): void {
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const hash = createHash('sha256').update(token).digest();
  if (timingSafeEqual(hash, Buffer.from(PICKUP_TOKEN_HASH, 'hex'))) return next();
  res.status(401).json({ code: 'UNAUTHORIZED', error: 'Kein Zugriff.' });
}

async function listIds(): Promise<string[]> {
  await mkdir(FOLDER, { recursive: true });
  const ids: string[] = [];
  for (const name of await readdir(FOLDER)) {
    const path = join(FOLDER, name);
    if (Date.now() - (await stat(path)).mtimeMs > MAX_AGE_MS) await rm(path, { force: true });
    else ids.push(name);
  }
  return ids.sort();
}

router.post('/', express.json({ limit: '4mb' }), async (req, res) => {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'Kein Zugriff.' });
    return;
  }
  const { stage, key, iv, data } = req.body ?? {};
  if ((stage !== 'before' && stage !== 'after') ||
      !isBase64(key, 1000) || !isBase64(iv, 50) || !isBase64(data, 4_000_000)) {
    res.status(400).json({ code: 'INVALID_INPUT', error: 'Ungültige Anfrage.' });
    return;
  }
  recentUploads = recentUploads.filter(time => Date.now() - time < HOUR_MS);
  if (recentUploads.length >= MAX_UPLOADS_PER_HOUR || (await listIds()).length >= MAX_FILES) {
    res.status(429).json({ code: 'TOO_MANY', error: 'Gerade nicht möglich. Bitte später erneut versuchen.' });
    return;
  }
  recentUploads.push(Date.now());
  const id = `${Date.now()}_${stage}_${randomUUID()}`;
  await writeFile(join(FOLDER, id), JSON.stringify({ key, iv, data }), { mode: 0o600 });
  res.status(201).json({ ok: true });
});

router.get('/', requireToken, async (_req, res) => {
  res.json({ ids: await listIds() });
});

router.get('/:id', requireToken, async (req, res) => {
  const id = String(req.params.id);
  if (!ID.test(id) || !(await listIds()).includes(id)) {
    res.status(404).json({ code: 'NOT_FOUND', error: 'Nicht gefunden.' });
    return;
  }
  res.type('json').send(await readFile(join(FOLDER, id), 'utf8'));
});

router.delete('/:id', requireToken, async (req, res) => {
  const id = String(req.params.id);
  if (ID.test(id)) await rm(join(FOLDER, id), { force: true });
  res.json({ ok: true });
});

export default router;
