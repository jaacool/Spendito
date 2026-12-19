// File: scripts/uebergabe.mjs
/**
 * Holt die verschlüsselten Sicherungen der "Übergabe" ab und vergleicht sie mit der
 * vorbereiteten Datei. Aufruf:  node scripts/uebergabe.mjs <vorbereitete-datei.json>
 * Schlüssel: ~/.spendito/uebergabe.json (nur auf diesem Computer, nie im Projekt).
 * Gibt nur Zahlen aus - keine Namen oder Buchungstexte.
 */
import { createPrivateKey, privateDecrypt, webcrypto } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { gunzipSync } from 'node:zlib';

const API = `${process.env.BACKEND_URL ?? 'https://spendito-production.up.railway.app'}/api/handover`;
const TARGET = new URL('../kundendaten/uebergabe/', import.meta.url);
const { privateKey, token } = JSON.parse(readFileSync(`${homedir()}/.spendito/uebergabe.json`, 'utf8'));
const headers = { Authorization: `Bearer ${token}` };

const call = async (path = '', method = 'GET') => {
  const response = await fetch(API + path, { method, headers });
  if (!response.ok) throw new Error(`Server antwortet mit ${response.status}`);
  return response.json();
};
const bookings = backup => JSON.parse(backup.storage['@spendito_transactions'] ?? '[]');
const keyOf = t => t.externalId || t.id;

async function open({ key, iv, data }) {
  const raw = privateDecrypt({ key: createPrivateKey(privateKey), oaepHash: 'sha256' }, Buffer.from(key, 'base64'));
  const aes = await webcrypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const zipped = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(iv, 'base64') }, aes, Buffer.from(data, 'base64'));
  return gunzipSync(Buffer.from(zipped)).toString('utf8');
}

function compare(backup, prepared) {
  const mine = new Map(bookings(backup).map(t => [keyOf(t), t]));
  const expected = bookings(prepared);
  const expectedKeys = new Set(expected.map(keyOf));
  const both = expected.filter(t => mine.has(keyOf(t)));
  return {
    Buchungen: mine.size,
    'davon bestätigt': [...mine.values()].filter(t => t.isUserConfirmed).length,
    'fehlen gegenüber Datei': expected.length - both.length,
    'neu gegenüber Datei': [...mine.keys()].filter(k => !expectedKeys.has(k)).length,
    'Betrag/Datum abweichend': both.filter(t => mine.get(keyOf(t)).amount !== t.amount || mine.get(keyOf(t)).date !== t.date).length,
    'Kategorie abweichend': both.filter(t => mine.get(keyOf(t)).category !== t.category).length,
    'Bestätigung verloren': both.filter(t => t.isUserConfirmed && !mine.get(keyOf(t)).isUserConfirmed).length,
  };
}

const { ids } = await call();
if (ids.length === 0) console.log('Noch nichts angekommen.');
else mkdirSync(TARGET, { recursive: true, mode: 0o700 });
for (const id of ids) {
  const json = await open(await call(`/${id}`));
  const [time, stage] = id.split('_');
  const name = `${new Date(Number(time)).toISOString().replace(/[:.]/g, '-')}_${stage === 'before' ? 'vorher' : 'nachher'}.json`;
  writeFileSync(new URL(name, TARGET), json, { mode: 0o600 });
  console.log(`\n${name}`);
  if (process.argv[2]) console.table(compare(JSON.parse(json), JSON.parse(readFileSync(process.argv[2], 'utf8'))));
  await call(`/${id}`, 'DELETE'); // only after it is safely stored here
}
