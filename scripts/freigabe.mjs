// File: scripts/freigabe.mjs
/**
 * Öffnet die Seite "Freigaben" mit dem persönlichen Link. Aufruf:  node scripts/freigabe.mjs
 * Beim ersten Mal wird der Zugang erzeugt: ~/.spendito/freigabe.json (nie im Projekt).
 * Gibt nur den Prüfwert für Railway aus; aus ihm lässt sich der Link nicht berechnen.
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const API = process.env.BACKEND_URL ?? 'https://spendito-production.up.railway.app';
const FOLDER = `${homedir()}/.spendito`;
const FILE = `${FOLDER}/freigabe.json`;

if (!existsSync(FILE)) {
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  writeFileSync(FILE, JSON.stringify({ token: randomBytes(32).toString('base64url') }), { mode: 0o600 });
}
const { token } = JSON.parse(readFileSync(FILE, 'utf8'));
console.log(`ACCESS_ADMIN_TOKEN_HASH=${createHash('sha256').update(token).digest('hex')}`);
execFileSync('open', [`${API}/freigabe#${token}`]);
