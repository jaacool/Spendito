// File: src/services/dataChanges.ts
/**
 * Tells the Auto-Sicherung that app data changed, and remembers data that could
 * not be written to the device storage (so a backup still contains it).
 */
const listeners = new Set<() => void>();
const unsavedData = new Map<string, string>();

export function onDataChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportSaved(key: string): void {
  unsavedData.delete(key);
  listeners.forEach(listener => listener());
}

export function reportSaveFailed(key: string, value: string): void {
  unsavedData.set(key, value);
  listeners.forEach(listener => listener());
}

export const getUnsavedData = (): ReadonlyMap<string, string> => unsavedData;
