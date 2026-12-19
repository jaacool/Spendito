// File: src/business/setupGuide.ts
import type { BackupData } from '../contracts/backup';
import {
  GuideData,
  GuideProgressStore,
  GuideStep,
  HandoverSender,
  HandoverStage,
  WrongFileError,
} from '../contracts/setupGuide';
import { containsPreparedData, mergeBackups } from './handoverMerge';

/** The prepared file from the mail - recognized by its content, not by its name */
const PREPARED_FILE = {
  timestamp: '2026-12-13T22:10:01.581Z',
  transactionCount: 1096,
  // Only this file contains bank bookings from before December 2025
  oldestBankBookingBefore: '2025-12-01',
};
// The guide is about one specific file. Later it would only bring back old data.
const GUIDE_ENDS_AT = '2027-03-01';

/**
 * "Einrichtungshilfe": leads through securing the data, loading the prepared file
 * and choosing the backup folder. Shown on every start until it was completed once.
 */
export class SetupGuideService {
  constructor(
    private readonly data: GuideData,
    private readonly sender: HandoverSender,
    private readonly progress: GuideProgressStore
  ) {}

  async isNeeded(now = new Date()): Promise<boolean> {
    return now.toISOString() < GUIDE_ENDS_AT && !(await this.progress.isDone());
  }

  /** Steps that are already done are left out */
  async getSteps(needsFolder: boolean): Promise<GuideStep[]> {
    const current = JSON.parse((await this.data.createBackup()).json) as BackupData;
    const isLoaded = containsPreparedData(
      current, PREPARED_FILE.transactionCount, PREPARED_FILE.oldestBankBookingBefore
    );
    return [
      'hello',
      'secure',
      ...(isLoaded ? [] : (['mail', 'file'] as const)),
      ...(needsFolder ? (['folder'] as const) : []),
      'done',
    ];
  }

  /**
   * Keeps a copy on this computer and hands one over.
   * Only the local copy is mandatory - without internet the guide must go on.
   */
  async secure(): Promise<{ isSent: boolean }> {
    const { json, transactionCount } = await this.data.createBackup();
    if (transactionCount > 0) {
      const day = new Date().toISOString().slice(0, 10);
      await this.data.saveFile(json, `spendito_vorher_${day}.json`, 'application/json');
    }
    return { isSent: await this.handOver('before', json) };
  }

  /** Loads the prepared file and keeps everything entered since. Throws WrongFileError. */
  async loadPreparedFile(json: string): Promise<void> {
    let prepared: BackupData;
    try {
      prepared = JSON.parse(json);
    } catch {
      throw new WrongFileError();
    }
    if (prepared?.timestamp !== PREPARED_FILE.timestamp ||
        prepared.transactionCount !== PREPARED_FILE.transactionCount) {
      throw new WrongFileError();
    }
    const current = JSON.parse((await this.data.createBackup()).json) as BackupData;
    await this.data.restoreBackup(JSON.stringify(mergeBackups(current, prepared)));
  }

  /** Hands over the final state and never shows the guide again */
  async finish(): Promise<{ isSent: boolean; transactionCount: number }> {
    await this.progress.markDone();
    const { json, transactionCount } = await this.data.createBackup();
    return { isSent: await this.handOver('after', json), transactionCount };
  }

  private async handOver(stage: HandoverStage, json: string): Promise<boolean> {
    try {
      await this.sender.send(stage, json);
      return true;
    } catch {
      console.warn('[SetupGuide] Handover failed:', stage);
      return false;
    }
  }
}
