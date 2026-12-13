// File: src/database/persistentStorage.ts
import { RequestPersistence } from '../contracts/backup';

/** Ask the browser for permanent storage (null: phone app, nothing to ask) */
export const requestPersistentStorage: RequestPersistence = async () => {
  if (typeof document === 'undefined') return null;
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!storage?.persist) return false;
  return (await storage.persisted()) || (await storage.persist());
};
