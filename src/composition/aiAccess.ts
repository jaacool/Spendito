// File: src/composition/aiAccess.ts
/** Wiring of the KI-Zugang */
import type { AiAccessGateway } from '../contracts/aiAccess';
import { BackendAiAccess } from '../database/aiAccessGateway';
import { aiAccessTokenStore } from '../database/aiAccessTokenStore';
import { BACKEND_URL } from '../services/paypalAuth';

export const aiAccess: AiAccessGateway = new BackendAiAccess(BACKEND_URL, aiAccessTokenStore);
