// File: src/business/autoBackup.ts
import {
  AutoBackupState,
  BackupFolder,
  BackupFolderError,
  BackupMeta,
  BackupMetaStore,
  BackupSnapshot,
  BackupSource,
  RequestPersistence,
} from '../contracts/backup';
import { buildAutoFileName, isBackupFileName, selectFilesToPrune } from './backupRules';

const SAVE_DELAY_MS = 1000;
// Timestamp and booking count are at the very start of the file
const HEAD_BYTES = 300;

/**
 * "Auto-Sicherung": writes the app data into a folder after every change.
 *
 * Safety rules:
 * - An empty app never writes a backup.
 * - If bookings disappeared, a new file series starts, so the fuller
 *   file of the same day is not overwritten.
 */
export class AutoBackupService {
  private state: AutoBackupState = {
    phase: 'loading',
    isBusy: false,
    folderLabel: null,
    lastBackupAt: null,
    lastExportAt: null,
    transactionCount: 0,
    hasSnapshots: false,
    isPersistent: null,
    hasSaveError: false,
  };
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  // All folder work runs one after the other
  private queue: Promise<unknown> = Promise.resolve();
  private startPromise: Promise<void> | null = null;

  constructor(
    private readonly folder: BackupFolder,
    private readonly source: BackupSource,
    private readonly metaStore: BackupMetaStore,
    private readonly requestPersistence: RequestPersistence
  ) {}

  getState = (): AutoBackupState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Safe to call several times */
  start(): Promise<void> {
    if (!this.startPromise) this.startPromise = this.initialize();
    return this.startPromise;
  }

  private async initialize(): Promise<void> {
    this.source.onDataChanged(() => this.schedule());
    const isPersistent = await this.requestPersistence().catch(() => false);
    const meta = await this.metaStore.load();
    this.update({ isPersistent, lastBackupAt: meta?.lastBackupAt ?? null });

    if (!this.folder.isSupported()) {
      await this.refreshSourceInfo();
      this.update({ phase: 'unsupported' });
      return;
    }
    try {
      const isConnected = await this.folder.restoreConnection();
      if (isConnected) {
        await this.backupNow();
      } else {
        await this.refreshSourceInfo();
        this.update({ phase: 'disconnected' });
      }
    } catch (error) {
      this.handleError(error);
    }
  }

  /** Back up shortly after the last change (many changes = one file write) */
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  /** Back up right away, e.g. when the window gets hidden */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.backupNow();
  }

  /** Opens the folder picker. Must be called directly from a click. */
  async chooseFolder(): Promise<void> {
    try {
      if (await this.folder.choose()) await this.backupNow(true);
    } catch (error) {
      this.handleError(error);
    }
  }

  /** Continue after the browser withdrew the permission, or retry after an error */
  async resume(): Promise<void> {
    try {
      if (await this.folder.requestAccess()) await this.backupNow(true);
    } catch (error) {
      this.handleError(error);
    }
  }

  async exportManually(): Promise<void> {
    await this.source.exportData();
    await this.refreshSourceInfo();
  }

  /**
   * Guarantees a copy before data gets deleted or replaced: folder if possible,
   * otherwise a download. Throws if neither works.
   */
  async secureCopy(): Promise<void> {
    await this.refreshSourceInfo();
    if (this.state.transactionCount === 0) return;
    if (await this.backupNow()) return;
    await this.exportManually();
  }

  async listSnapshots(): Promise<BackupSnapshot[]> {
    return this.enqueue(async () => {
      const files = (await this.folder.list()).filter(f => isBackupFileName(f.name));
      const snapshots = await Promise.all(files.map(f => this.readSnapshot(f.name)));
      return snapshots
        .filter((s): s is BackupSnapshot => s !== null && s.transactionCount > 0)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    });
  }

  async restore(fileName: string): Promise<void> {
    const json = await this.enqueue(() => this.folder.read(fileName));
    await this.secureCopy();
    await this.startNewSeries();
    await this.source.restoreBackup(json);
    await this.flush();
  }

  /** Following backups go into new files, the existing ones stay untouched */
  async startNewSeries(): Promise<void> {
    await this.enqueue(async () => {
      const meta = await this.metaStore.load();
      await this.metaStore.save({ ...createMeta(), lastBackupAt: meta?.lastBackupAt ?? null });
    });
  }

  /** Returns true only if the current data is safely in the folder */
  private backupNow(isReconnect = false): Promise<boolean> {
    return this.enqueue(async () => {
      try {
        const { json, transactionCount } = await this.refreshSourceInfo();
        const { phase } = this.state;
        if (phase === 'unsupported') return false;
        // Without access only a click of the user helps (see resume / chooseFolder)
        if (!isReconnect && (phase === 'disconnected' || phase === 'permission')) return false;

        this.update({ isBusy: true, folderLabel: this.folder.getLabel() });
        if (transactionCount === 0) {
          const hasSnapshots = (await this.folder.list()).some(f => isBackupFileName(f.name));
          this.update({ phase: 'ready', hasSnapshots });
          return false;
        }

        let meta = (await this.metaStore.load()) ?? createMeta();
        if (transactionCount < meta.lastCount) meta = createMeta();
        const now = new Date();
        await this.folder.write(buildAutoFileName(now, meta.seriesId), json);
        const lastBackupAt = now.toISOString();
        await this.metaStore.save({ ...meta, lastCount: transactionCount, lastBackupAt });
        this.update({ phase: 'ready', lastBackupAt, hasSnapshots: true });
        await this.prune();
        return true;
      } catch (error) {
        this.handleError(error);
        return false;
      } finally {
        this.update({ isBusy: false });
      }
    });
  }

  /** Cleaning up is optional - a problem here must not look like a failed backup */
  private async prune(): Promise<void> {
    try {
      for (const name of selectFilesToPrune(await this.folder.list())) {
        await this.folder.remove(name);
      }
    } catch {
      console.warn('[AutoBackup] Old files could not be cleaned up');
    }
  }

  private async readSnapshot(fileName: string): Promise<BackupSnapshot | null> {
    try {
      const head = await this.folder.read(fileName, HEAD_BYTES);
      const timestamp = /"timestamp":\s*"([^"]+)"/.exec(head)?.[1];
      const count = /"transactionCount":\s*(\d+)/.exec(head)?.[1];
      if (timestamp && count) return { fileName, timestamp, transactionCount: Number(count) };

      // Files written before version 1.1.0 have no booking count
      const data = JSON.parse(await this.folder.read(fileName));
      const transactions = JSON.parse(data.storage['@spendito_transactions']);
      return { fileName, timestamp: data.timestamp, transactionCount: transactions.length };
    } catch {
      return null; // unreadable or foreign file: not offered
    }
  }

  private async refreshSourceInfo() {
    const backup = await this.source.createBackup();
    this.update({
      transactionCount: backup.transactionCount,
      lastExportAt: await this.source.getLastExportAt(),
      hasSaveError: this.source.hasUnsavedData(),
    });
    return backup;
  }

  private handleError(error: unknown): void {
    const phase = error instanceof BackupFolderError ? error.code : 'failed';
    console.error('[AutoBackup]', phase);
    this.update({ phase, folderLabel: this.folder.getLabel() });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }

  private update(changes: Partial<AutoBackupState>): void {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach(listener => listener());
  }
}

function createMeta(): BackupMeta {
  return { seriesId: Math.random().toString(36).slice(2, 8) || 'a', lastCount: 0, lastBackupAt: null };
}
