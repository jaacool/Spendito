// File: src/database/browserBackupFolder.ts
import { BackupFileInfo, BackupFolder, BackupFolderError } from '../contracts/backup';

/**
 * BackupFolder for Chrome / Edge (File System Access API).
 * The folder permission is remembered in IndexedDB. If the browser data gets
 * cleared, only this memory is lost - the files on the PC stay.
 */

const SUBFOLDER = 'Spendito-Sicherung';
const DB_NAME = 'spendito_backup_folder';
const STORE = 'handles';
const HANDLE_KEY = 'folder';

// These parts of the API are missing in the TypeScript DOM types
interface DirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
  values(): AsyncIterableIterator<FileSystemHandle>;
}
type DirectoryPicker = (options: { id: string; mode: 'readwrite'; startIn: 'documents' }) => Promise<DirectoryHandle>;

const getPicker = (): DirectoryPicker | undefined =>
  typeof window === 'undefined' ? undefined : (window as any).showDirectoryPicker?.bind(window);

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      transaction.onerror = transaction.onabort = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}

function toFolderError(error: unknown): BackupFolderError {
  if (error instanceof BackupFolderError) return error;
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError') return new BackupFolderError('permission');
  if (name === 'NotFoundError') return new BackupFolderError('missing');
  return new BackupFolderError('failed');
}

export class BrowserBackupFolder implements BackupFolder {
  private root: DirectoryHandle | null = null;

  isSupported(): boolean {
    return !!getPicker() && typeof indexedDB !== 'undefined';
  }

  async restoreConnection(): Promise<boolean> {
    return this.guard(async () => {
      this.root = (await withStore('readonly', s => s.get(HANDLE_KEY))) ?? null;
      if (!this.root) return false;
      if ((await this.root.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        throw new BackupFolderError('permission');
      }
      return true;
    });
  }

  async choose(): Promise<boolean> {
    return this.guard(async () => {
      let picked: DirectoryHandle;
      try {
        picked = await getPicker()!({ id: 'spendito', mode: 'readwrite', startIn: 'documents' });
      } catch (error) {
        if ((error as { name?: string }).name === 'AbortError') return false;
        throw error;
      }
      this.root = picked;
      await withStore('readwrite', s => s.put(picked, HANDLE_KEY));
      return true;
    });
  }

  async requestAccess(): Promise<boolean> {
    return this.guard(async () => {
      if (!this.root) return false;
      return (await this.root.requestPermission({ mode: 'readwrite' })) === 'granted';
    });
  }

  getLabel(): string | null {
    if (!this.root) return null;
    return this.root.name === SUBFOLDER ? SUBFOLDER : `${this.root.name} › ${SUBFOLDER}`;
  }

  async list(): Promise<BackupFileInfo[]> {
    return this.guard(async () => {
      const folder = await this.openFolder();
      const files: BackupFileInfo[] = [];
      for await (const handle of folder.values()) {
        if (handle.kind !== 'file') continue;
        const file = await (handle as FileSystemFileHandle).getFile();
        files.push({ name: file.name, size: file.size, lastModified: file.lastModified });
      }
      return files;
    });
  }

  async read(fileName: string, maxBytes?: number): Promise<string> {
    return this.guard(async () => {
      const folder = await this.openFolder();
      const file = await (await folder.getFileHandle(fileName)).getFile();
      return (maxBytes ? file.slice(0, maxBytes) : file).text();
    });
  }

  async write(fileName: string, content: string): Promise<void> {
    await this.guard(async () => {
      const folder = await this.openFolder();
      const handle = await folder.getFileHandle(fileName, { create: true });
      // The browser writes to a temporary file and swaps it on close(), so an
      // interrupted write never destroys the previous backup.
      const stream = await handle.createWritable();
      try {
        await stream.write(content);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
      // Trust is good: read the file back
      if ((await (await handle.getFile()).text()) !== content) throw new BackupFolderError('failed');
    });
  }

  async remove(fileName: string): Promise<void> {
    await this.guard(async () => (await this.openFolder()).removeEntry(fileName));
  }

  /** Own subfolder, unless the user picked exactly this subfolder */
  private async openFolder(): Promise<DirectoryHandle> {
    if (!this.root) throw new BackupFolderError('missing');
    if (this.root.name === SUBFOLDER) return this.root;
    return (await this.root.getDirectoryHandle(SUBFOLDER, { create: true })) as DirectoryHandle;
  }

  private async guard<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      throw toFolderError(error);
    }
  }
}
