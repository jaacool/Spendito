// File: src/frontend/useSetupGuide.ts
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { SetupGuideService } from '../business/setupGuide';
import type { AutoBackupPhase } from '../contracts/backup';
import { GuideStep, WrongFileError } from '../contracts/setupGuide';

interface SetupGuideDeps {
  service: SetupGuideService;
  backupPhase: AutoBackupPhase;
  pickFile: () => Promise<string | null>;
  chooseFolder: () => Promise<void>;
  startNewSeries: () => Promise<void>;
  refreshData: () => Promise<void>;
}

/** "Einrichtungshilfe": which step is shown and what its main button does */
export function useSetupGuide(deps: SetupGuideDeps) {
  const { service, backupPhase } = deps;
  const [steps, setSteps] = useState<GuideStep[]>([]);
  const [index, setIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSent, setIsSent] = useState(false);
  const [transactionCount, setTransactionCount] = useState(0);
  const isChecked = useRef(false);

  // Wait until the Auto-Sicherung knows whether a folder is already connected
  useEffect(() => {
    if (Platform.OS !== 'web' || backupPhase === 'loading' || isChecked.current) return;
    isChecked.current = true;
    void (async () => {
      if (!(await service.isNeeded())) return;
      const needsFolder = backupPhase === 'disconnected' || backupPhase === 'missing';
      setSteps(await service.getSteps(needsFolder));
      setIsOpen(true);
    })().catch(() => console.error('[SetupGuide] Start failed'));
  }, [backupPhase, service]);

  const step = steps[index] ?? 'hello';

  const goNext = async () => {
    const next = steps[index + 1];
    if (next === 'done') {
      const result = await service.finish();
      setIsSent(result.isSent);
      setTransactionCount(result.transactionCount);
    }
    setIndex(index + 1);
  };

  const actions: Record<GuideStep, () => Promise<void>> = {
    hello: goNext,
    secure: async () => {
      await service.secure();
      await goNext();
    },
    mail: goNext,
    file: async () => {
      const json = await deps.pickFile();
      if (json === null) return; // cancelled: stay on this step
      // The loaded data must not overwrite today's automatic backup
      await deps.startNewSeries();
      await service.loadPreparedFile(json);
      await deps.refreshData();
      await goNext();
    },
    // Continues in the effect below, as soon as the folder is really connected
    folder: () => deps.chooseFolder(),
    done: async () => setIsOpen(false),
  };

  useEffect(() => {
    if (isOpen && step === 'folder' && backupPhase === 'ready') void goNext();
  }, [isOpen, step, backupPhase]);

  const runStep = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await actions[step]();
    } catch (problem) {
      setError(problem instanceof WrongFileError ? 'Falsche Datei' : 'Hat nicht geklappt');
    } finally {
      setIsBusy(false);
    }
  };

  return {
    isOpen,
    step,
    stepNumber: index + 1,
    stepCount: steps.length,
    isBusy,
    error,
    isSent,
    transactionCount,
    runStep,
    goBack: index > 0 && step !== 'done' ? () => { setError(null); setIndex(index - 1); } : undefined,
    postpone: () => setIsOpen(false),
  };
}
