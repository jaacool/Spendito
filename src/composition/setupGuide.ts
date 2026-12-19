// File: src/composition/setupGuide.ts
/** Wiring of the Einrichtungshilfe */
import { SetupGuideService } from '../business/setupGuide';
import { EncryptedHandover } from '../database/encryptedHandover';
import { guideProgressStore } from '../database/guideProgressStore';
import { backupService } from '../services/backup';
import { BACKEND_URL } from '../services/paypalAuth';
import { HANDOVER_PUBLIC_KEY } from './handoverKey';

export const setupGuideService = new SetupGuideService(
  backupService,
  new EncryptedHandover(BACKEND_URL, HANDOVER_PUBLIC_KEY),
  guideProgressStore
);
