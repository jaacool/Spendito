// File: src/contracts/setupGuide.ts
/** Contracts of the "Einrichtungshilfe" (step-by-step window after opening the app) */

export type GuideStep = 'hello' | 'secure' | 'mail' | 'file' | 'folder' | 'done';

/** Which state of the data is handed over: before or after loading the new file */
export type HandoverStage = 'before' | 'after';

/** Sends a backup to the developer, unreadable for everybody else */
export interface HandoverSender {
  send(stage: HandoverStage, json: string): Promise<void>;
}

export interface GuideData {
  createBackup(): Promise<{ json: string; transactionCount: number }>;
  restoreBackup(json: string): Promise<void>;
  saveFile(content: string, fileName: string, mimeType: string): Promise<void>;
}

/** Remembers that the guide was completed */
export interface GuideProgressStore {
  isDone(): Promise<boolean>;
  markDone(): Promise<void>;
}

export class WrongFileError extends Error {
  constructor() {
    super('Das ist nicht die richtige Datei.');
    this.name = 'WrongFileError';
  }
}
