// File: src/components/backup/BackupBanner.tsx
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ShieldAlert, ShieldCheck, X } from 'lucide-react-native';
import { BackupNotice } from '../../contracts/backup';

interface BackupBannerProps {
  notice: BackupNotice | null;
  onAction: () => void;
  onDismiss?: () => void;
}

const TEXTS: Record<BackupNotice, { label: string; action: string; tone: 'danger' | 'warning' | 'info' }> = {
  saveFailed: { label: 'Speichern fehlgeschlagen', action: 'Exportieren', tone: 'danger' },
  restoreAvailable: { label: 'Sicherung gefunden', action: 'Wiederherstellen', tone: 'info' },
  disconnected: { label: 'Keine Sicherung', action: 'Ordner wählen', tone: 'warning' },
  permission: { label: 'Sicherung pausiert', action: 'Fortsetzen', tone: 'warning' },
  missing: { label: 'Ordner fehlt', action: 'Ordner wählen', tone: 'danger' },
  failed: { label: 'Sicherung fehlgeschlagen', action: 'Erneut', tone: 'danger' },
  exportDue: { label: 'Sicherung fällig', action: 'Exportieren', tone: 'warning' },
  notPersistent: { label: 'Speicher ungeschützt', action: 'Exportieren', tone: 'warning' },
};

const COLORS = {
  danger: { background: '#fef2f2', foreground: '#b91c1c' },
  warning: { background: '#fffbeb', foreground: '#b45309' },
  info: { background: '#eff6ff', foreground: '#1d4ed8' },
};

/** "BackupBanner": one line at the top of the window, only visible if something is wrong */
export function BackupBanner({ notice, onAction, onDismiss }: BackupBannerProps) {
  if (!notice) return null;
  const { label, action, tone } = TEXTS[notice];
  const { background, foreground } = COLORS[tone];
  const Icon = tone === 'info' ? ShieldCheck : ShieldAlert;

  return (
    <View style={[styles.banner, { backgroundColor: background }]} accessibilityRole="alert">
      <Icon size={18} color={foreground} />
      <Text style={[styles.label, { color: foreground }]}>{label}</Text>
      <Pressable style={[styles.button, { backgroundColor: foreground }]} onPress={onAction} accessibilityRole="button">
        <Text style={styles.buttonText}>{action}</Text>
      </Pressable>
      {onDismiss && (
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Ausblenden" hitSlop={8}>
          <X size={16} color={foreground} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  label: { fontSize: 14, fontWeight: '600' },
  button: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
