// File: backend/src/ai-routes.ts
/**
 * Passes AI requests of approved devices on to Gemini. The API key never leaves the server.
 * Prompt and answer contain donor names: never log or store them.
 */
import { Router } from 'express';
import { bearerToken } from './access-routes.js';
import { countUse, findByToken } from './access-store.js';
import { AI_DEVICE_LIMIT, AI_SHARED_ENABLED, AI_TOTAL_LIMIT, GEMINI_API_KEY, GEMINI_API_URL, GEMINI_MODEL } from './config.js';

const MAX_PROMPT_LENGTH = 60_000;
const MAX_ANSWER_TOKENS = 16_384;
const TIMEOUT_MS = 90_000;

const router = Router();

router.post('/generate', async (req, res) => {
  const device = findByToken(bearerToken(req));
  if (!AI_SHARED_ENABLED || device?.status !== 'approved') {
    res.status(403).json({ code: 'NO_ACCESS', error: 'Dieses Gerät ist nicht freigeschaltet.' });
    return;
  }
  const prompt = req.body?.prompt;
  if (typeof prompt !== 'string' || !prompt || prompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ code: 'INVALID_INPUT', error: 'Ungültige Anfrage.' });
    return;
  }
  if (countUse(device, AI_DEVICE_LIMIT, AI_TOTAL_LIMIT) !== 'ok') {
    res.status(429).json({ code: 'LIMIT', error: 'Das Tageslimit ist erreicht.' });
    return;
  }

  try {
    const response = await fetch(`${GEMINI_API_URL}/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: MAX_ANSWER_TOKENS },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error('[AI] Gemini answered with status', response.status);
      if (response.status === 429) res.status(429).json({ code: 'LIMIT', error: 'Das KI-Kontingent ist aufgebraucht.' });
      else res.status(502).json({ code: 'AI_FAILED', error: 'Die KI ist gerade nicht erreichbar.' });
      return;
    }
    const data: any = await response.json();
    const parts: any[] = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.filter(p => typeof p?.text === 'string' && !p.thought).map(p => p.text).join('');
    if (!text) throw new Error('empty answer');
    res.set('Cache-Control', 'no-store').json({ text });
  } catch (error) {
    console.error('[AI] Request failed:', error instanceof Error ? error.name : 'unknown error');
    res.status(502).json({ code: 'AI_FAILED', error: 'Die KI ist gerade nicht erreichbar.' });
  }
});

export default router;
