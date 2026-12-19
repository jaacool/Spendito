// File: src/services/backup.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
// Expo SDK 54 moved the classic API (cacheDirectory, EncodingType, ...) to "legacy"
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';
import { BackupData, BackupSource } from '../contracts/backup';
import { getUnsavedData, onDataChanged, reportSaved } from './dataChanges';

const BACKUP_VERSION = '1.1.0';
const TRANSACTIONS_KEY = '@spendito_transactions';
const LAST_EXPORT_KEY = 'spendito_last_export_at';

// Copy of the data before an import overwrote it (one step "undo" for support cases)
const PRE_IMPORT_BACKUP_KEY = 'spendito_pre_import_backup';

// Keys that belong into a backup: app data only. Access tokens, API keys and
// bank login data are deliberately NOT exported (a backup file is easily shared).
const isBackupKey = (key: string): boolean =>
  key.startsWith('@spendito_') || key === 'paypal_connected';

// Keys whose value must be a JSON array, otherwise the app would not start
const JSON_ARRAY_KEYS = ['@spendito_transactions', '@spendito_category_rules'];

function countTransactions(value: string | null | undefined): number {
  try {
    const parsed = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

class BackupService implements BackupSource {
  onDataChanged = onDataChanged;

  hasUnsavedData(): boolean {
    return getUnsavedData().size > 0;
  }

  getLastExportAt(): Promise<string | null> {
    return AsyncStorage.getItem(LAST_EXPORT_KEY);
  }

  /** All app data as JSON. Timestamp and count must stay in front of "storage". */
  async createBackup(): Promise<{ json: string; transactionCount: number }> {
    const allKeys = await AsyncStorage.getAllKeys();
    const pairs = await AsyncStorage.multiGet(allKeys.filter(isBackupKey));
    const storage: Record<string, string | null> = Object.fromEntries(pairs);
    // Newer than the stored value (the device storage refused it)
    getUnsavedData().forEach((value, key) => {
      storage[key] = value;
    });

    const transactionCount = countTransactions(storage[TRANSACTIONS_KEY]);
    const backup: BackupData = {
      version: BACKUP_VERSION,
      timestamp: new Date().toISOString(),
      transactionCount,
      storage,
    };
    return { json: JSON.stringify(backup, null, 2), transactionCount };
  }

  /**
   * Erstellt einen Export aller relevanten AsyncStorage-Daten
   */
  async exportData(): Promise<void> {
    try {
      const { json } = await this.createBackup();
      const fileName = `spendito_backup_${new Date().toISOString().split('T')[0]}.json`;
      await this.saveFile(json, fileName, 'application/json');
      // Only for the reminder: a full device storage must not fail the export
      await AsyncStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString()).catch(() => {});
    } catch (error) {
      console.error('[Backup] Export failed:', error instanceof Error ? error.name : 'Error');
      throw new Error('Export fehlgeschlagen. Bitte erneut versuchen.');
    }
  }

  /**
   * Save a text file: download in the browser, share sheet on the phone.
   */
  async saveFile(content: string, fileName: string, mimeType: string): Promise<void> {
    if (Platform.OS === 'web') {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return;
    }

    const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(fileUri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('Teilen ist auf diesem Gerät nicht verfügbar');
    }
    await Sharing.shareAsync(fileUri, { mimeType });
  }

  /** Opens the file picker. Returns null if cancelled. */
  async pickFile(): Promise<string | null> {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/json',
      copyToCacheDirectory: true,
    });
    if (result.canceled) return null;

    const asset = result.assets[0];
    try {
      if (Platform.OS === 'web') {
        return asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text();
      }
      return await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
    } catch {
      throw new Error('Die Datei konnte nicht gelesen werden.');
    }
  }

  /**
   * Importiert Daten aus einer JSON-Datei
   */
  async importData(): Promise<{ success: boolean; message: string }> {
    const jsonContent = await this.pickFile();
    if (jsonContent === null) {
      return { success: false, message: 'Import abgebrochen' };
    }

    const count = await this.writeBackupToStorage(jsonContent);
    if (count === 0) {
      return { success: false, message: 'Keine Daten im Backup gefunden' };
    }
    return { success: true, message: 'Die Sicherung wurde geladen.' };
  }

  async restoreBackup(json: string): Promise<void> {
    if ((await this.writeBackupToStorage(json)) === 0) {
      throw new Error('Diese Sicherung enthält keine Daten.');
    }
  }

  /** Validates the backup and replaces the app data. Returns the number of entries. */
  private async writeBackupToStorage(jsonContent: string): Promise<number> {
    const pairs = this.validateBackup(jsonContent);
    if (pairs.length === 0) return 0;

    // Keep the current data before overwriting it
    const currentKeys = (await AsyncStorage.getAllKeys()).filter(isBackupKey);
    const current = await AsyncStorage.multiGet(currentKeys);
    await AsyncStorage.setItem(PRE_IMPORT_BACKUP_KEY, JSON.stringify({
      timestamp: new Date().toISOString(),
      storage: Object.fromEntries(current),
    }));

    await AsyncStorage.multiSet(pairs);
    pairs.forEach(([key]) => reportSaved(key));
    return pairs.length;
  }

  /**
   * Check the backup file before anything is written. Only known app keys are
   * accepted, and the main data must be readable - a broken file must never
   * replace working data.
   */
  private validateBackup(jsonContent: string): [string, string][] {
    let backup: BackupData;
    try {
      backup = JSON.parse(jsonContent);
    } catch {
      throw new Error('Datei konnte nicht als JSON gelesen werden. Ist es ein gültiges Backup?');
    }

    if (!backup || typeof backup.version !== 'string' || !backup.storage || typeof backup.storage !== 'object') {
      throw new Error('Ungültiges Backup-Format');
    }

    const pairs: [string, string][] = [];
    for (const [key, value] of Object.entries(backup.storage)) {
      if (!isBackupKey(key) || typeof value !== 'string') continue;
      if (JSON_ARRAY_KEYS.includes(key)) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(value);
        } catch {
          parsed = null;
        }
        if (!Array.isArray(parsed)) {
          throw new Error('Das Backup ist beschädigt (Buchungen oder Regeln nicht lesbar). Es wurde nichts geändert.');
        }
      }
      pairs.push([key, value]);
    }
    return pairs;
  }
}

export const backupService = new BackupService();
