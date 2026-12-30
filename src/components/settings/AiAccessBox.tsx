// File: src/components/settings/AiAccessBox.tsx
import React from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ban, Clock, ShieldCheck } from 'lucide-react-native';
import type { AiAccessState } from '../../contracts/aiAccess';
import { settingsStyles as styles } from './settingsStyles';

export interface AiAccessBoxProps {
  state: AiAccessState;
  name: string;
  isSending: boolean;
  error: string | null;
  onNameChange: (value: string) => void;
  onRequest: () => void;
}

/** "KI-Zugang": request access, waiting, approved or blocked */
export function AiAccessBox({ state, name, isSending, error, onNameChange, onRequest }: AiAccessBoxProps) {
  if (state.status === 'approved') {
    return (
      <View style={styles.keyStatusBox}>
        <View style={styles.keyStatusInfo}>
          <ShieldCheck size={18} color="#22c55e" />
          <Text style={styles.keyStatusText}>Freigegeben</Text>
        </View>
      </View>
    );
  }
  if (state.status === 'pending') {
    return (
      <View style={[styles.keyStatusBox, styles.accessPendingBox]}>
        <View style={styles.keyStatusInfo}>
          <Clock size={18} color="#b45309" />
          <Text style={[styles.keyStatusText, styles.accessPendingText]}>Wartet auf Freigabe</Text>
        </View>
        <Text style={[styles.keyStatusText, styles.accessPendingText]}>Code {state.code}</Text>
      </View>
    );
  }
  if (state.status === 'blocked') {
    return (
      <View style={[styles.keyStatusBox, styles.accessBlockedBox]}>
        <View style={styles.keyStatusInfo}>
          <Ban size={18} color="#b91c1c" />
          <Text style={[styles.keyStatusText, styles.accessErrorText]}>Nicht freigegeben</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.accessForm}>
      <TextInput
        style={[styles.keyInput, styles.accessNameInput]}
        value={name}
        onChangeText={onNameChange}
        onSubmitEditing={onRequest}
        placeholder="Dein Name"
        accessibilityLabel="Dein Name"
        maxLength={40}
      />
      <TouchableOpacity
        style={[styles.saveKeyButton, styles.accessRequestButton, isSending && styles.buttonDisabled]}
        onPress={onRequest}
        disabled={isSending}
        accessibilityRole="button"
      >
        {isSending
          ? <ActivityIndicator size="small" color="#ffffff" />
          : <Text style={styles.saveKeyButtonText}>Zugang anfragen</Text>}
      </TouchableOpacity>
      {error && <Text style={[styles.keyStatusText, styles.accessErrorText]}>{error}</Text>}
    </View>
  );
}
