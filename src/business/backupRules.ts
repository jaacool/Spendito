// File: src/business/backupRules.ts
import { AutoBackupState, BackupFileInfo, BackupNotice } from '../contracts/backup';

const AUTO_FILE_PATTERN = /^spendito_auto_(\d{4}-\d{2})-\d{2}_[a-z0-9]+\.json$/;
const KEEP_NEWEST = 60;
const EXPORT_REMINDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One file per day and series (a new series never overwrites older files) */
export function buildAutoFileName(date: Date, seriesId: string): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `spendito_auto_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${seriesId}.json`;
}

/** Any Spendito file can be offered for restoring, including manual exports */
export function isBackupFileName(name: string): boolean {
  return /^spendito_.*\.json$/.test(name) && !name.startsWith('spendito_db_export');
}

/**
 * Old automatic files that may be deleted. Always kept: the newest 60 and, per
 * month, the newest and the biggest file (the biggest protects the full data if
 * somebody continued with a nearly empty app). Manual exports are never touched.
 */
export function selectFilesToPrune(files: BackupFileInfo[]): string[] {
  const auto = files
    .filter(f => AUTO_FILE_PATTERN.test(f.name))
    .sort((a, b) => b.lastModified - a.lastModified);
  const keep = new Set(auto.slice(0, KEEP_NEWEST).map(f => f.name));
  const newest = new Set<string>();
  const biggest = new Map<string, BackupFileInfo>();
  for (const file of auto) {
    const month = AUTO_FILE_PATTERN.exec(file.name)![1];
    if (!newest.has(month)) {
      newest.add(month);
      keep.add(file.name);
    }
    const current = biggest.get(month);
    if (!current || file.size > current.size) biggest.set(month, file);
  }
  biggest.forEach(f => keep.add(f.name));
  return auto.filter(f => !keep.has(f.name)).map(f => f.name);
}

/** Most important notice first, null = everything is fine */
export function getBackupNotice(state: AutoBackupState, now = Date.now()): BackupNotice | null {
  if (state.phase === 'loading') return null;
  if (state.hasSaveError) return 'saveFailed';
  if (state.phase === 'unsupported') {
    const age = state.lastExportAt ? now - Date.parse(state.lastExportAt) : Infinity;
    if (state.transactionCount > 0 && age > EXPORT_REMINDER_DAYS * DAY_MS) return 'exportDue';
  } else if (state.phase !== 'ready') {
    return state.phase;
  } else if (state.transactionCount === 0 && state.hasSnapshots) {
    return 'restoreAvailable';
  }
  return state.isPersistent === false ? 'notPersistent' : null;
}
