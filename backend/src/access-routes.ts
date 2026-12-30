// File: backend/src/access-routes.ts
/**
 * KI-Zugang: a device asks for access, the owner approves it on the page /freigabe.
 * The owner proves who he is with a random token; only its SHA-256 hash is known here.
 */
import { timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { createRequest, findByToken, listDevices, removeDevice, setStatus, sha256, usedToday } from './access-store.js';
import { ACCESS_ADMIN_TOKEN_HASH, ACCESS_NOTIFY_URL, AI_DEVICE_LIMIT, AI_SHARED_ENABLED, isAllowedOrigin } from './config.js';

const HOUR_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_HOUR = 20;
const MAX_REQUESTS_PER_HOUR_AND_IP = 5;

let recentRequests: { time: number; ip: string }[] = [];

export const bearerToken = (req: Request): string => (req.headers.authorization ?? '').replace(/^Bearer /, '');

function requireOwner(req: Request, res: Response, next: NextFunction): void {
  const expected = Buffer.from(ACCESS_ADMIN_TOKEN_HASH, 'hex');
  const actual = Buffer.from(sha256(bearerToken(req)), 'hex');
  if (expected.length === actual.length && timingSafeEqual(expected, actual)) return next();
  res.status(401).json({ code: 'UNAUTHORIZED', error: 'Kein Zugriff.' });
}

/** Optional push to the owner. Contains no name, the service in between is not ours. */
function notifyOwner(): void {
  if (!ACCESS_NOTIFY_URL) return;
  fetch(ACCESS_NOTIFY_URL, {
    method: 'POST',
    body: 'Spendito: neue Zugangsanfrage',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => console.warn('[Access] Notification failed'));
}

const router = Router();

router.get('/', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!AI_SHARED_ENABLED) {
    res.json({ status: 'unavailable' });
    return;
  }
  const device = findByToken(bearerToken(req));
  res.json(device ? { status: device.status, code: device.code } : { status: 'none' });
});

router.post('/', (req, res) => {
  if (!isAllowedOrigin(req.headers.origin)) {
    res.status(403).json({ code: 'FORBIDDEN', error: 'Kein Zugriff.' });
    return;
  }
  if (!AI_SHARED_ENABLED) {
    res.status(503).json({ code: 'UNAVAILABLE', error: 'Zugang ist gerade nicht möglich.' });
    return;
  }
  const raw = req.body?.name;
  const name = typeof raw === 'string' ? raw.replace(/[\p{C}\s]+/gu, ' ').trim() : '';
  if (name.length < 2 || name.length > 40) {
    res.status(400).json({ code: 'INVALID_INPUT', error: 'Bitte gib deinen Namen ein (2 bis 40 Zeichen).' });
    return;
  }
  const ip = req.ip ?? '';
  recentRequests = recentRequests.filter(r => Date.now() - r.time < HOUR_MS);
  const tooMany = recentRequests.length >= MAX_REQUESTS_PER_HOUR ||
    recentRequests.filter(r => r.ip === ip).length >= MAX_REQUESTS_PER_HOUR_AND_IP;
  const created = tooMany ? null : createRequest(name);
  if (!created) {
    res.status(429).json({ code: 'TOO_MANY', error: 'Zu viele Anfragen. Bitte später erneut versuchen.' });
    return;
  }
  recentRequests.push({ time: Date.now(), ip });
  notifyOwner();
  res.status(201).json({ token: created.token, status: created.device.status, code: created.device.code });
});

router.get('/devices', requireOwner, (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    limit: AI_DEVICE_LIMIT,
    devices: listDevices().map(d => ({
      id: d.id, name: d.name, code: d.code, status: d.status, createdAt: d.createdAt, usedToday: usedToday(d),
    })),
  });
});

router.post('/devices/:id', requireOwner, (req, res) => {
  const id = String(req.params.id);
  const action = req.body?.action;
  if (action === 'remove') {
    removeDevice(id);
  } else if (action === 'approve' || action === 'block') {
    if (!setStatus(id, action === 'approve' ? 'approved' : 'blocked')) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Gerät nicht gefunden.' });
      return;
    }
  } else {
    res.status(400).json({ code: 'INVALID_INPUT', error: 'Ungültige Anfrage.' });
    return;
  }
  res.json({ ok: true });
});

export default router;
