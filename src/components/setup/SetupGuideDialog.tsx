// File: src/components/setup/SetupGuideDialog.tsx
import React from 'react';
import { View, Text, Modal, Pressable, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { CheckCircle2, Dog, FileDown, FolderPlus, Mail, ShieldCheck } from 'lucide-react-native';
import type { GuideStep } from '../../contracts/setupGuide';

interface SetupGuideDialogProps {
  isOpen: boolean;
  step: GuideStep;
  stepNumber: number;
  stepCount: number;
  isBusy: boolean;
  error: string | null;
  isSent: boolean;
  transactionCount: number;
  onNext: () => void;
  onBack?: () => void;
  onPostpone: () => void;
}

interface StepContent {
  icon: typeof Dog;
  title: string;
  hints: string[];
  button: string;
}

// This window replaces a phone call, so (unlike the rest of the app) it explains every click
const STEPS: Record<GuideStep, StepContent> = {
  hello: {
    icon: Dog,
    title: 'Hallo, schön, dass du da bist!',
    hints: ['Wir richten Spendito kurz zusammen ein.', 'Es geht nichts verloren.'],
    button: 'Los geht’s',
  },
  secure: {
    icon: ShieldCheck,
    title: 'Zuerst alles sichern',
    hints: ['Eine Kopie bleibt auf deinem Computer.', 'Eine Kopie geht verschlüsselt an Aaron.'],
    button: 'Jetzt sichern',
  },
  mail: {
    icon: Mail,
    title: 'Mail von Aaron öffnen',
    hints: [
      'Betreff „Re: SRH“, vom 13. Dezember.',
      'Den Anhang herunterladen.',
      'Dann hierher zurückkommen.',
    ],
    button: 'Ist heruntergeladen',
  },
  file: {
    icon: FileDown,
    title: 'Datei auswählen',
    hints: ['Links auf „Downloads“ klicken.', 'Datei mit „zusammengefuehrt“ im Namen doppelklicken.'],
    button: 'Datei auswählen',
  },
  folder: {
    icon: FolderPlus,
    title: 'Ordner für Sicherungen',
    hints: [
      'Links auf „Dokumente“ klicken.',
      'Oben „Neuer Ordner“ klicken und „Spendito“ eintippen.',
      'Den Ordner anklicken, dann „Ordner auswählen“.',
      'Fragt Chrome nach, erlauben.',
    ],
    button: 'Ordner auswählen',
  },
  done: { icon: CheckCircle2, title: 'Geschafft!', hints: [], button: 'Fertig' },
};

/** "Einrichtungshilfe": one step per page, one big button */
export function SetupGuideDialog(props: SetupGuideDialogProps) {
  const { icon: Icon, title, hints, button } = STEPS[props.step];
  const isDone = props.step === 'done';
  const lines = isDone
    ? [
        `${props.transactionCount.toLocaleString('de-DE')} Buchungen sind da.`,
        // The answer is the signal for Aaron's mail app that the copy can be checked
        `Antworte jetzt noch auf Aarons Mail: ${props.isSent ? '„Fertig“' : '„Fertig, ohne Kopie“'}.`,
      ]
    : hints;
  const isNumbered = lines.length > 2 || props.step === 'file';

  return (
    <Modal visible={props.isOpen} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.progress}>Schritt {props.stepNumber} von {props.stepCount}</Text>
            <View style={[styles.icon, isDone && styles.iconDone]}>
              <Icon size={40} color={isDone ? '#16a34a' : '#0ea5e9'} />
            </View>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <View style={styles.hints}>
              {lines.map((line, i) => (
                <View key={line} style={styles.hintRow}>
                  {isNumbered && <Text style={styles.number}>{i + 1}</Text>}
                  <Text style={[styles.hint, !isNumbered && styles.hintCentered]}>{line}</Text>
                </View>
              ))}
            </View>
            {props.error && <Text style={styles.error} accessibilityRole="alert">{props.error}</Text>}
            <Pressable
              style={[styles.button, props.isBusy && styles.buttonBusy]}
              onPress={props.onNext}
              disabled={props.isBusy}
              accessibilityRole="button"
              accessibilityLabel={button}
            >
              {props.isBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{button}</Text>}
            </Pressable>
            {!isDone && (
              <View style={styles.links}>
                {props.onBack && (
                  <Pressable onPress={props.onBack} disabled={props.isBusy} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.link}>Zurück</Text>
                  </Pressable>
                )}
                <Pressable onPress={props.onPostpone} disabled={props.isBusy} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.link}>Später</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 520, maxHeight: '95%', backgroundColor: '#fff', borderRadius: 20 },
  content: { padding: 28, alignItems: 'center' },
  progress: { fontSize: 15, color: '#6b7280' },
  icon: { marginVertical: 18, padding: 18, borderRadius: 999, backgroundColor: '#e0f2fe' },
  iconDone: { backgroundColor: '#dcfce7' },
  title: { fontSize: 26, fontWeight: '700', color: '#1f2937', textAlign: 'center' },
  hints: { alignSelf: 'stretch', gap: 12, marginVertical: 22 },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  number: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: '#e0f2fe', color: '#0369a1',
    fontSize: 16, fontWeight: '700', lineHeight: 28, textAlign: 'center',
  },
  hint: { flex: 1, fontSize: 18, lineHeight: 28, color: '#374151' },
  hintCentered: { textAlign: 'center' },
  error: { fontSize: 17, fontWeight: '600', color: '#b91c1c', marginBottom: 14 },
  button: {
    alignSelf: 'stretch', minHeight: 56, borderRadius: 14, backgroundColor: '#0284c7',
    alignItems: 'center', justifyContent: 'center',
  },
  buttonBusy: { opacity: 0.7 },
  buttonText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  links: { flexDirection: 'row', gap: 32, marginTop: 18 },
  link: { fontSize: 16, color: '#6b7280' },
});
