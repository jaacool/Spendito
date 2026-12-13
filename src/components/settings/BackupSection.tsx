// File: src/components/settings/BackupSection.tsx
import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Download, Upload, Database, FolderSync, History } from 'lucide-react-native';
import { AutoBackupPhase, AutoBackupState } from '../../contracts/backup';
import { settingsStyles as styles } from './settingsStyles';

interface BackupSectionProps {
  isBusy: boolean;
  autoBackup: AutoBackupState;
  onChooseFolder: () => void;
  onOpenRestore: () => void;
  onExport: () => void;
  onImport: () => void;
  onExportDatabase: () => void;
}

const PHASE_LABELS: Record<Exclude<AutoBackupPhase, 'ready' | 'unsupported'>, string> = {
  loading: 'Prüfe…',
  disconnected: 'Aus',
  permission: 'Pausiert',
  missing: 'Ordner fehlt',
  failed: 'Fehlgeschlagen',
};

function getStatusLabel({ phase, lastBackupAt }: AutoBackupState): string {
  if (phase === 'unsupported') return 'Nur in Chrome / Edge';
  if (phase !== 'ready') return PHASE_LABELS[phase];
  if (!lastBackupAt) return 'Bereit';
  return `Gesichert ${new Date(lastBackupAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`;
}

/** "Datensicherung": Auto-Sicherung (folder) + Export / Import / DB Export */
export function BackupSection({
  isBusy,
  autoBackup,
  onChooseFolder,
  onOpenRestore,
  onExport,
  onImport,
  onExportDatabase,
}: BackupSectionProps) {
  const isReady = autoBackup.phase === 'ready';
  const statusColor = isReady ? '#16a34a' : '#b45309';
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Download size={16} color="#6b7280" />
        <Text style={styles.sectionTitle}>Datensicherung</Text>
      </View>
      <View style={styles.autoBackupRow}>
        <View style={styles.autoBackupText}>
          <Text style={[styles.autoBackupStatus, { color: statusColor }]}>{getStatusLabel(autoBackup)}</Text>
          {autoBackup.folderLabel && (
            <Text style={styles.autoBackupFolder} numberOfLines={1}>{autoBackup.folderLabel}</Text>
          )}
        </View>
        {autoBackup.phase !== 'unsupported' && (
          <TouchableOpacity style={[styles.connectButton, { backgroundColor: '#0ea5e915' }]} onPress={onChooseFolder}>
            <FolderSync size={12} color="#0ea5e9" />
            <Text style={[styles.connectButtonText, { color: '#0ea5e9' }]}>Ordner wählen</Text>
          </TouchableOpacity>
        )}
        {isReady && autoBackup.hasSnapshots && (
          <TouchableOpacity style={[styles.connectButton, { backgroundColor: '#16a34a15' }]} onPress={onOpenRestore}>
            <History size={12} color="#16a34a" />
            <Text style={[styles.connectButtonText, { color: '#16a34a' }]}>Wiederherstellen</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.backupButtonsContainer}>
        <TouchableOpacity style={[styles.connectButton, { backgroundColor: '#6366f115' }]} onPress={onExport} disabled={isBusy}>
          <Download size={12} color="#6366f1" />
          <Text style={[styles.connectButtonText, { color: '#6366f1' }]}>Export</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.connectButton, { backgroundColor: '#8b5cf615' }]} onPress={onImport} disabled={isBusy}>
          {isBusy ? <ActivityIndicator size="small" color="#8b5cf6" /> : (
            <><Upload size={12} color="#8b5cf6" /><Text style={[styles.connectButtonText, { color: '#8b5cf6' }]}>Import</Text></>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={[styles.connectButton, { backgroundColor: '#f59e0b15' }]} onPress={onExportDatabase} disabled={isBusy}>
          <Database size={12} color="#f59e0b" />
          <Text style={[styles.connectButtonText, { color: '#f59e0b' }]}>DB Export</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
