// File: src/components/backup/RestoreDialog.tsx
import React from 'react';
import { View, Text, Modal, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { X } from 'lucide-react-native';
import { BackupSnapshot } from '../../contracts/backup';

interface RestoreDialogProps {
  isOpen: boolean;
  /** null = still loading */
  snapshots: BackupSnapshot[] | null;
  isRestoring: boolean;
  onRestore: (snapshot: BackupSnapshot) => void;
  onClose: () => void;
}

const formatTime = (timestamp: string) =>
  new Date(timestamp).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** "RestoreDialog": list of all backups in the folder, newest first */
export function RestoreDialog({ isOpen, snapshots, isRestoring, onRestore, onClose }: RestoreDialogProps) {
  return (
    <Modal visible={isOpen} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={e => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Wiederherstellen</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen" hitSlop={8}>
              <X size={20} color="#6b7280" />
            </Pressable>
          </View>
          {snapshots === null || isRestoring ? (
            <ActivityIndicator style={styles.center} color="#0ea5e9" />
          ) : snapshots.length === 0 ? (
            <Text style={[styles.center, styles.meta]}>Keine Sicherung gefunden</Text>
          ) : (
            <ScrollView>
              {snapshots.map(snapshot => (
                <View key={snapshot.fileName} style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={styles.date}>{formatTime(snapshot.timestamp)}</Text>
                    <Text style={styles.meta}>{snapshot.transactionCount} Buchungen</Text>
                  </View>
                  <Pressable style={styles.button} onPress={() => onRestore(snapshot)} accessibilityRole="button">
                    <Text style={styles.buttonText}>Laden</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '80%', backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#1f2937' },
  center: { paddingVertical: 32, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  rowText: { flex: 1 },
  date: { fontSize: 14, fontWeight: '600', color: '#1f2937' },
  meta: { fontSize: 13, color: '#6b7280' },
  button: { backgroundColor: '#0ea5e9', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});
