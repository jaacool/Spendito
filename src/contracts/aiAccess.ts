// File: src/contracts/aiAccess.ts
/** Contracts of the "KI-Zugang": this device asks for access, the owner approves it */

/** unavailable = server not reachable or feature off, then only an own key works */
export type AiAccessStatus = 'none' | 'pending' | 'approved' | 'blocked' | 'unavailable';

export interface AiAccessState {
  status: AiAccessStatus;
  /** Shown here and on the owner's page, so both can compare it */
  code?: string;
}

export interface AiAccessGateway {
  getState(): Promise<AiAccessState>;
  requestAccess(name: string): Promise<AiAccessState>;
  /** Sends a prompt with the owner's key, returns the answer (JSON text) */
  generate(prompt: string): Promise<string>;
}

/** Remembers the token this device is recognised by */
export interface AiAccessTokenStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

/** `message` is a German text that can be shown to the user */
export class AiAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiAccessError';
  }
}
