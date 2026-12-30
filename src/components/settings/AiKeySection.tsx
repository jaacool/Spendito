// File: src/components/settings/AiKeySection.tsx
import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Key, ShieldCheck, Trash2 } from 'lucide-react-native';
import type { AiAccessState } from '../../contracts/aiAccess';
import { AiAccessBox, type AiAccessBoxProps } from './AiAccessBox';
import { settingsStyles as styles } from './settingsStyles';

interface AiKeySectionProps {
  hasKey: boolean;
  keyInput: string;
  isSaving: boolean;
  onKeyInputChange: (value: string) => void;
  onSave: () => void;
  onDelete: () => void;
  /** state null = still loading */
  access: Omit<AiAccessBoxProps, 'state'> & { state: AiAccessState | null };
}

/** "KI Analyse (Gemini)": KI-Zugang (request + approval) or own API key */
export function AiKeySection({ hasKey, keyInput, isSaving, onKeyInputChange, onSave, onDelete, access }: AiKeySectionProps) {
  const [isKeyInputOpen, setIsKeyInputOpen] = useState(false);
  const { state } = access;
  const isUnavailable = state?.status === 'unavailable';

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Key size={16} color="#6b7280" />
        <Text style={styles.sectionTitle}>KI Analyse (Gemini)</Text>
      </View>
      <View style={styles.aiKeyContainer}>
        {hasKey ? (
          <View style={styles.keyStatusBox}>
            <View style={styles.keyStatusInfo}>
              <ShieldCheck size={18} color="#22c55e" />
              <Text style={styles.keyStatusText}>Eigener Schlüssel</Text>
            </View>
            <TouchableOpacity onPress={onDelete} style={styles.deleteKeyButton} accessibilityRole="button" accessibilityLabel="Schlüssel löschen">
              <Trash2 size={14} color="#ef4444" />
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {!state && <ActivityIndicator size="small" color="#0ea5e9" />}
            {state && !isUnavailable && <AiAccessBox {...access} state={state} />}
            {state && !isUnavailable && state.status !== 'approved' && !isKeyInputOpen && (
              <TouchableOpacity onPress={() => setIsKeyInputOpen(true)} style={styles.ownKeyLink} accessibilityRole="button">
                <Text style={styles.ownKeyLinkText}>Eigener Schlüssel</Text>
              </TouchableOpacity>
            )}
            {(isUnavailable || (isKeyInputOpen && state?.status !== 'approved')) && (
              <View style={[styles.keyInputRow, !isUnavailable && styles.ownKeyRow]}>
                <TextInput
                  style={styles.keyInput}
                  value={keyInput}
                  onChangeText={onKeyInputChange}
                  placeholder="API-Key"
                  accessibilityLabel="API-Key"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity style={[styles.saveKeyButton, isSaving && styles.buttonDisabled]} onPress={onSave} disabled={isSaving}>
                  {isSaving ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={styles.saveKeyButtonText}>Speichern</Text>}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
        <Text style={styles.balanceHelpText}>Sendet Text, Name und Betrag an Google</Text>
      </View>
    </View>
  );
}
