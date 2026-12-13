// File: src/composition/autoBackup.ts
/** Wiring of the Auto-Sicherung: the only place that knows the concrete parts */
import { AutoBackupService } from '../business/autoBackup';
import { backupMetaStore } from '../database/backupMetaStore';
import { BrowserBackupFolder } from '../database/browserBackupFolder';
import { requestPersistentStorage } from '../database/persistentStorage';
import { backupService } from '../services/backup';

export const autoBackupService = new AutoBackupService(
  new BrowserBackupFolder(),
  backupService,
  backupMetaStore,
  requestPersistentStorage
);
