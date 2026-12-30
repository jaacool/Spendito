// File: backend/src/access-store.ts
/**
 * "KI-Zugang": which devices may use the AI with the server's key.
 *
 * - A device is recognised by a random token. Only its SHA-256 hash is stored here.
 * - Everything lives in one small JSON file. On Railway it only survives a redeploy with a volume
 *   (RAILWAY_VOLUME_MOUNT_PATH is set by Railway); without one, devices must ask again.
 */
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type AccessStatus = 'pending' | 'approved' | 'blocked';

export interface Device {
  id: string;
  name: string;
  code: string;
  tokenHash: string;
  status: AccessStatus;
  createdAt: number;
  day: string;
  usedToday: number;
}

interface State {
  devices: Device[];
  day: string;
  usedToday: number;
}

export type UseResult = 'ok' | 'device-limit' | 'total-limit';

const PENDING_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_PENDING = 20;
const FOLDER = process.env.ACCESS_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || join(tmpdir(), 'spendito-access');
const FILE = join(FOLDER, 'access.json');

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const today = (): string => new Date().toISOString().slice(0, 10);

function load(): State {
  let raw: string;
  try {
    raw = readFileSync(FILE, 'utf8');
  } catch (error: any) {
    if (error?.code === 'ENOENT') return { devices: [], day: today(), usedToday: 0 };
    throw error;
  }
  // A damaged file must stop the start instead of silently removing all approvals
  return JSON.parse(raw) as State;
}

const state = load();

function save(): void {
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  // Write + rename: a crash never leaves half a file
  writeFileSync(`${FILE}.tmp`, JSON.stringify(state), { mode: 0o600 });
  renameSync(`${FILE}.tmp`, FILE);
}

function dropOldRequests(): void {
  state.devices = state.devices.filter(d => d.status !== 'pending' || Date.now() - d.createdAt < PENDING_MAX_AGE_MS);
}

export function listDevices(): Device[] {
  dropOldRequests();
  return state.devices;
}

export function findByToken(token: string): Device | undefined {
  if (!token) return undefined;
  const hash = sha256(token);
  return listDevices().find(d => d.tokenHash === hash);
}

/** Returns null if too many requests are waiting */
export function createRequest(name: string): { token: string; device: Device } | null {
  if (listDevices().filter(d => d.status === 'pending').length >= MAX_PENDING) return null;
  const token = randomBytes(32).toString('base64url');
  const device: Device = {
    id: randomUUID(),
    name,
    code: String(randomInt(1000, 10000)),
    tokenHash: sha256(token),
    status: 'pending',
    createdAt: Date.now(),
    day: today(),
    usedToday: 0,
  };
  state.devices.push(device);
  save();
  return { token, device };
}

export function setStatus(id: string, status: AccessStatus): boolean {
  const device = state.devices.find(d => d.id === id);
  if (!device) return false;
  device.status = status;
  save();
  return true;
}

export function removeDevice(id: string): void {
  state.devices = state.devices.filter(d => d.id !== id);
  save();
}

export const usedToday = (device: Device): number => (device.day === today() ? device.usedToday : 0);

/** Counts one AI request - before it is sent, so parallel requests cannot pass the limit */
export function countUse(device: Device, deviceLimit: number, totalLimit: number): UseResult {
  const day = today();
  if (state.day !== day) Object.assign(state, { day, usedToday: 0 });
  if (device.day !== day) Object.assign(device, { day, usedToday: 0 });
  if (device.usedToday >= deviceLimit) return 'device-limit';
  if (state.usedToday >= totalLimit) return 'total-limit';
  device.usedToday++;
  state.usedToday++;
  save();
  return 'ok';
}
