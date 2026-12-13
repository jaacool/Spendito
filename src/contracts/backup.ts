// File: src/contracts/backup.ts
/**
 * Contracts of the automatic folder backup ("Auto-Sicherung").
 * The business logic only knows these interfaces - not the browser API behind them.
 */

/** Content of a backup file (manual export and automatic backup use the same format) */
export interface BackupData {
  version: string;
  timestamp: string;
  /** Missing in files written before version 1.1.0 */
  transactionCount?: number;
  storage: Record<string, string | null>;
}

export interface BackupSnapshot {
  fileName: string;
  timestamp: string;
  transactionCount: number;
}

export interface BackupFileInfo {
  name: string;
  size: number;
  lastModified: number;
}

export type BackupFolderErrorCode = 'permission' | 'missing' | 'failed';

export class BackupFolderError extends Error {
  constructor(public readonly code: BackupFolderErrorCode) {
    super(`Backup folder: ${code}`);
    this.name = 'BackupFolderError';
  }
}

/** A folder chosen by the user. All methods throw BackupFolderError. */
export interface BackupFolder {
  isSupported(): boolean;
  /** Reconnect the folder of the last visit. Returns false if there is none. */
  restoreConnection(): Promise<boolean>;
  /** Opens the folder picker (needs a click). Returns false if cancelled. */
  choose(): Promise<boolean>;
  /** Ask for write access again (needs a click) */
  requestAccess(): Promise<boolean>;
  getLabel(): string | null;
  list(): Promise<BackupFileInfo[]>;
  read(fileName: string, maxBytes?: number): Promise<string>;
  write(fileName: string, content: string): Promise<void>;
  remove(fileName: string): Promise<void>;
}

/** Access to the app data that gets backed up */
export interface BackupSource {
  createBackup(): Promise<{ json: string; transactionCount: number }>;
  restoreBackup(json: string): Promise<void>;
  /** Manual export as a download / share sheet */
  exportData(): Promise<void>;
  getLastExportAt(): Promise<string | null>;
  /** True while the newest changes could not be written to the device storage */
  hasUnsavedData(): boolean;
  onDataChanged(listener: () => void): () => void;
}

/** Bookkeeping of the automatic backup, survives a reload */
export interface BackupMeta {
  seriesId: string;
  lastCount: number;
  lastBackupAt: string | null;
}

export interface BackupMetaStore {
  load(): Promise<BackupMeta | null>;
  save(meta: BackupMeta): Promise<void>;
}

/** Asks the browser not to delete our data. null = not available on this platform. */
export type RequestPersistence = () => Promise<boolean | null>;

export type AutoBackupPhase =
  | 'loading'
  | 'unsupported'
  | 'disconnected'
  | 'permission'
  | 'missing'
  | 'failed'
  | 'ready';

export interface AutoBackupState {
  phase: AutoBackupPhase;
  isBusy: boolean;
  folderLabel: string | null;
  lastBackupAt: string | null;
  lastExportAt: string | null;
  transactionCount: number;
  hasSnapshots: boolean;
  isPersistent: boolean | null;
  hasSaveError: boolean;
}

/** The one thing the user should know right now (shown in the BackupBanner) */
export type BackupNotice =
  | 'saveFailed'
  | 'restoreAvailable'
  | 'disconnected'
  | 'permission'
  | 'missing'
  | 'failed'
  | 'exportDue'
  | 'notPersistent';
