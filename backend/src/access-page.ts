// File: backend/src/access-page.ts
/**
 * Page "Freigaben" (/freigabe): the owner approves or blocks devices.
 * Opened once with the personal link (/freigabe#<token>). The part after # is never sent to a
 * server; the page remembers it and removes it from the address bar.
 */
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#e8f4fc;color:#1f2937;font:16px system-ui,sans-serif}
main{max-width:520px;margin:0 auto;padding:32px 16px}
h1{font-size:24px;margin:0 0 20px}
h2{font-size:13px;color:#4b5563;margin:24px 0 8px}
.card{background:#fff;border-radius:12px;padding:14px 16px;margin-bottom:8px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.info{flex:1 1 160px;min-width:0;overflow-wrap:anywhere}
.name{font-weight:600}
.meta{font-size:13px;color:#4b5563;margin-top:2px}
button{border:0;border-radius:8px;padding:11px 16px;font:600 14px system-ui,sans-serif;cursor:pointer;background:#f3f4f6;color:#374151}
button.main{background:#0369a1;color:#fff}
button:disabled{opacity:.5;cursor:default}
button:focus-visible{outline:3px solid #0ea5e9;outline-offset:2px}
.note{background:#fff;border-radius:12px;padding:24px;text-align:center;color:#4b5563}
.error{color:#b91c1c}
`;

const SCRIPT = `
const KEY = 'spendito_owner_token';
const fromLink = location.hash.slice(1);
if (fromLink) { localStorage.setItem(KEY, fromLink); history.replaceState(null, '', location.pathname); }
const root = document.getElementById('list');
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const note = (text, isError) => root.replaceChildren(el('div', 'note' + (isError ? ' error' : ''), text));
const call = async (path, body) => {
  const response = await fetch('/api/access/devices' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + (localStorage.getItem(KEY) || ''), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) throw new Error('Bitte persönlichen Link öffnen');
  if (!response.ok) throw new Error('Hat nicht geklappt');
  return response.json();
};
let busy = false;
const act = async (id, action) => {
  busy = true;
  root.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try { await call('/' + id, { action }); busy = false; await load(); }
  catch (error) { note(error.message, true); }
  finally { busy = false; }
};
const button = (label, id, action, isMain) => {
  const node = el('button', isMain ? 'main' : '', label);
  node.onclick = () => act(id, action);
  return node;
};
const card = (d, limit) => {
  const box = el('div', 'card');
  const info = el('div', 'info');
  info.append(el('div', 'name', d.name));
  info.append(el('div', 'meta', d.status === 'approved'
    ? 'Heute ' + d.usedToday + ' von ' + limit
    : 'Code ' + d.code + ' · ' + new Date(d.createdAt).toLocaleDateString('de-DE')));
  box.append(info);
  if (d.status === 'pending') box.append(button('Ablehnen', d.id, 'block'), button('Freigeben', d.id, 'approve', true));
  if (d.status === 'approved') box.append(button('Sperren', d.id, 'block'));
  if (d.status === 'blocked') box.append(button('Entfernen', d.id, 'remove'), button('Freigeben', d.id, 'approve'));
  return box;
};
let shown = '';
const load = async () => {
  if (busy) return;
  try {
    const data = await call('');
    if (busy) return;
    const next = JSON.stringify(data);
    if (next === shown && root.querySelector('.card')) return;
    shown = next;
    const nodes = [];
    for (const [status, title] of [['pending', 'Neue Anfragen'], ['approved', 'Freigegeben'], ['blocked', 'Gesperrt']]) {
      const devices = data.devices.filter(d => d.status === status);
      if (devices.length) nodes.push(el('h2', '', title), ...devices.map(d => card(d, data.limit)));
    }
    if (nodes.length) root.replaceChildren(...nodes); else note('Keine Anfragen');
  } catch (error) {
    note(error instanceof TypeError ? 'Keine Verbindung' : error.message, true);
  }
};
load();
setInterval(() => { if (!document.hidden) load(); }, 10000);
`;

export function sendAccessPage(_req: Request, res: Response): void {
  const nonce = randomBytes(16).toString('base64');
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Content-Security-Policy':
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; ` +
      `base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  });
  res.type('html').send(`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spendito Freigaben</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body><main><h1>Freigaben</h1><div id="list" aria-live="polite"><div class="note">Lädt …</div></div></main>
<script nonce="${nonce}">${SCRIPT}</script></body>
</html>`);
}
