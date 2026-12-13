// File: src/context/BackupContext.tsx
import React, { createContext, useContext, useEffect, ReactNode } from 'react';
import { AutoBackupService } from '../business/autoBackup';
import { useApp } from './AppContext';

const BackupContext = createContext<AutoBackupService | undefined>(undefined);

/** Hands the Auto-Sicherung to the hooks and starts it once the app data is loaded */
export function BackupProvider({ service, children }: { service: AutoBackupService; children: ReactNode }) {
  const { isLoading } = useApp();

  useEffect(() => {
    if (!isLoading) void service.start();
  }, [isLoading, service]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    // Closing the window always hides it first: do not wait for the save delay then
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') void service.start().then(() => service.flush());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [service]);

  return <BackupContext.Provider value={service}>{children}</BackupContext.Provider>;
}

export function useBackupService(): AutoBackupService {
  const service = useContext(BackupContext);
  if (!service) throw new Error('useBackupService must be used within a BackupProvider');
  return service;
}
