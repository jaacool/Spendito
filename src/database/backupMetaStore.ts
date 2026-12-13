// File: src/database/backupMetaStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BackupMeta, BackupMetaStore } from '../contracts/backup';

// No "@spendito_" prefix: must not become part of a backup itself
const KEY = 'spendito_auto_backup_meta';

export const backupMetaStore: BackupMetaStore = {
  async load() {
    try {
      const meta = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as BackupMeta | null;
      return meta && typeof meta.seriesId === 'string' ? meta : null;
    } catch {
      return null;
    }
  },
  async save(meta) {
    await AsyncStorage.setItem(KEY, JSON.stringify(meta));
  },
};
