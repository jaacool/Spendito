// File: src/database/aiAccessGateway.ts
/** KI-Zugang over the Spendito backend (backend/src/access-routes.ts, ai-routes.ts) */
import { AiAccessError, type AiAccessGateway, type AiAccessState, type AiAccessStatus, type AiAccessTokenStore } from '../contracts/aiAccess';

const STATUSES: AiAccessStatus[] = ['none', 'pending', 'approved', 'blocked', 'unavailable'];

function toState(data: any): AiAccessState {
  if (!STATUSES.includes(data?.status)) return { status: 'unavailable' };
  return { status: data.status, code: typeof data.code === 'string' ? data.code : undefined };
}

export class BackendAiAccess implements AiAccessGateway {
  constructor(private readonly backendUrl: string, private readonly tokens: AiAccessTokenStore) {}

  async getState(): Promise<AiAccessState> {
    try {
      const token = await this.tokens.get();
      const response = await fetch(`${this.backendUrl}/api/access`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      return response.ok ? toState(await response.json()) : { status: 'unavailable' };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async requestAccess(name: string): Promise<AiAccessState> {
    const data = await this.post('/api/access', { name });
    if (typeof data?.token !== 'string') throw new AiAccessError('Die Anfrage hat nicht geklappt.');
    await this.tokens.set(data.token);
    return toState(data);
  }

  async generate(prompt: string): Promise<string> {
    const data = await this.post('/api/ai/generate', { prompt }, await this.tokens.get());
    if (typeof data?.text !== 'string') throw new AiAccessError('Die KI ist gerade nicht erreichbar.');
    return data.text;
  }

  private async post(path: string, body: object, token?: string | null): Promise<any> {
    let response: Response;
    try {
      response = await fetch(this.backendUrl + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      });
    } catch {
      throw new AiAccessError('Keine Verbindung. Bitte Internet prüfen.');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new AiAccessError(typeof data?.error === 'string' ? data.error : 'Der Server ist gerade nicht erreichbar.');
    }
    return data;
  }
}
