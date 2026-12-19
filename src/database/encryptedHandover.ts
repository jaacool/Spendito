// File: src/database/encryptedHandover.ts
import type { HandoverSender, HandoverStage } from '../contracts/setupGuide';

const TIMEOUT_MS = 30_000;

const toBase64 = (buffer: ArrayBuffer): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([buffer]));
  });

/**
 * Encrypts a backup in the browser and leaves it on the backend for pickup.
 * Every backup has its own AES key, which only the private key can open.
 * The backend and everybody in between see nothing but encrypted data.
 */
export class EncryptedHandover implements HandoverSender {
  constructor(private readonly backendUrl: string, private readonly publicKey: JsonWebKey) {}

  async send(stage: HandoverStage, json: string): Promise<void> {
    const rsaKey = await crypto.subtle.importKey(
      'jwk', this.publicKey, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']
    );
    const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const zipped = await new Response(
      new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))
    ).arrayBuffer();

    const [data, rawKey] = await Promise.all([
      crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, zipped),
      crypto.subtle.exportKey('raw', aesKey),
    ]);
    const key = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, rsaKey, rawKey);

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${this.backendUrl}/api/handover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage,
          key: await toBase64(key),
          iv: await toBase64(iv.buffer),
          data: await toBase64(data),
        }),
        signal: abort.signal,
      });
      if (!response.ok) throw new Error(`Handover failed: ${response.status}`);
    } finally {
      clearTimeout(timer);
    }
  }
}
