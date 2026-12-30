// File: src/frontend/useAiAccess.ts
import { useCallback, useEffect, useState } from 'react';
import { AiAccessError, type AiAccessGateway, type AiAccessState } from '../contracts/aiAccess';

const POLL_MS = 10_000;

/**
 * KI-Zugang of this device: state, request, and waiting for the approval.
 * `state` is null while loading.
 */
export function useAiAccess(gateway: AiAccessGateway, isActive: boolean) {
  const [state, setState] = useState<AiAccessState | null>(null);
  const [name, setName] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const next = await gateway.getState();
    // A short connection problem must not hide a waiting request
    setState(prev => (next.status === 'unavailable' && prev?.status === 'pending' ? prev : next));
  }, [gateway]);

  useEffect(() => {
    if (isActive) load();
  }, [isActive, load]);

  const isWaiting = isActive && state?.status === 'pending';
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [isWaiting, load]);

  const request = async () => {
    if (isSending) return;
    setError(null);
    if (name.trim().length < 2) {
      setError('Bitte Namen eingeben');
      return;
    }
    setIsSending(true);
    try {
      setState(await gateway.requestAccess(name.trim()));
    } catch (e) {
      setError(e instanceof AiAccessError ? e.message : 'Die Anfrage hat nicht geklappt.');
    } finally {
      setIsSending(false);
    }
  };

  return { state, name, setName, isSending, error, request };
}
