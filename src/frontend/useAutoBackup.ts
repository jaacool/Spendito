// File: src/frontend/useAutoBackup.ts
import { useState, useSyncExternalStore } from 'react';
import { getBackupNotice } from '../business/backupRules';
import { useBackupService } from '../context/BackupContext';
import { BackupNotice, BackupSnapshot } from '../contracts/backup';
import { askConfirm, showMessage } from '../services/dialogs';

/** "Auto-Sicherung": state, the notice for the BackupBanner and the restore dialog */
export function useAutoBackup(refreshData: () => Promise<void>) {
  const service = useBackupService();
  const state = useSyncExternalStore(service.subscribe, service.getState, service.getState);
  const [snapshots, setSnapshots] = useState<BackupSnapshot[] | null>(null);
  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isNoticeDismissed, setIsNoticeDismissed] = useState(false);

  const exportNow = async () => {
    try {
      await service.exportManually();
    } catch (error) {
      await showMessage('Fehler', error instanceof Error ? error.message : 'Export fehlgeschlagen.');
    }
  };

  const openRestore = async () => {
    setSnapshots(null);
    setIsRestoreOpen(true);
    try {
      setSnapshots(await service.listSnapshots());
    } catch {
      setIsRestoreOpen(false);
      await showMessage('Fehler', 'Der Sicherungsordner ist nicht erreichbar.');
    }
  };

  const restore = async (snapshot: BackupSnapshot) => {
    if (state.transactionCount > 0) {
      const isConfirmed = await askConfirm(
        'Stand laden?',
        'Die aktuellen Daten werden ersetzt und vorher gesichert.',
        'Laden'
      );
      if (!isConfirmed) return;
    }
    setIsRestoring(true);
    try {
      await service.restore(snapshot.fileName);
      await refreshData();
      setIsRestoreOpen(false);
    } catch {
      await showMessage('Fehler', 'Diese Sicherung konnte nicht geladen werden.');
    } finally {
      setIsRestoring(false);
    }
  };

  const current = getBackupNotice(state);
  const notice = current === 'notPersistent' && isNoticeDismissed ? null : current;

  const noticeActions: Record<BackupNotice, () => Promise<void>> = {
    saveFailed: exportNow,
    restoreAvailable: openRestore,
    disconnected: () => service.chooseFolder(),
    permission: () => service.resume(),
    missing: () => service.chooseFolder(),
    failed: () => service.resume(),
    exportDue: exportNow,
    notPersistent: exportNow,
  };

  return {
    state,
    notice,
    runNoticeAction: () => notice && void noticeActions[notice](),
    dismissNotice: notice === 'notPersistent' ? () => setIsNoticeDismissed(true) : undefined,
    chooseFolder: () => void service.chooseFolder(),
    secureCopy: () => service.secureCopy(),
    startNewSeries: () => service.startNewSeries(),
    restoreDialog: {
      isOpen: isRestoreOpen,
      isRestoring,
      snapshots,
      open: openRestore,
      close: () => setIsRestoreOpen(false),
      restore,
    },
  };
}
