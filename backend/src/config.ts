// File: backend/src/config.ts
/**
 * Central backend configuration (read once from environment variables).
 *
 * ALLOWED_ORIGINS: comma separated list of frontend origins that may call
 * this API (CORS) and that may receive the PayPal OAuth result via
 * window.postMessage. Example:
 *   ALLOWED_ORIGINS=https://spendito.vercel.app,http://localhost:8081
 * If it is empty, all cross-origin browser requests are rejected (fail closed).
 */

function parseOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const origins: string[] = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      // Normalise to a bare origin (scheme://host[:port]) - paths are ignored
      const url = new URL(trimmed);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
      origins.push(url.origin);
    } catch {
      console.warn(`[Config] Ignoring invalid entry in ALLOWED_ORIGINS: "${trimmed}"`);
    }
  }
  return Array.from(new Set(origins));
}

export const ALLOWED_ORIGINS: string[] = parseOrigins(process.env.ALLOWED_ORIGINS);

export function isAllowedOrigin(origin: string | undefined | null): origin is string {
  return !!origin && ALLOWED_ORIGINS.includes(origin);
}

export const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID || '';
export const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET || '';

// Public URL of this backend (needed for the PayPal OAuth redirect URI)
export const BACKEND_URL = process.env.RAILWAY_PUBLIC_DOMAIN
  ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
  : `http://localhost:${process.env.PORT || 3001}`;

/** Whole number from an environment variable, otherwise the default */
function parseLimit(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return raw && Number.isInteger(value) && value >= 0 ? value : fallback;
}

// KI-Zugang: approved devices use the AI with this key (see access-routes.ts, ai-routes.ts)
export const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
export const GEMINI_API_URL = process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com';
// SHA-256 of the owner's token (scripts/freigabe.mjs prints it)
export const ACCESS_ADMIN_TOKEN_HASH = (process.env.ACCESS_ADMIN_TOKEN_HASH || '').trim().toLowerCase();
export const ACCESS_NOTIFY_URL = process.env.ACCESS_NOTIFY_URL || '';
// AI requests per day (one request = up to 40 bookings)
export const AI_DEVICE_LIMIT = parseLimit(process.env.AI_DEVICE_LIMIT, 100);
export const AI_TOTAL_LIMIT = parseLimit(process.env.AI_TOTAL_LIMIT, 300);
// Without key or owner nobody could be approved -> the app then only offers an own key
export const AI_SHARED_ENABLED = !!GEMINI_API_KEY && /^[0-9a-f]{64}$/.test(ACCESS_ADMIN_TOKEN_HASH);
