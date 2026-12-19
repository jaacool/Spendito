// File: src/database/guideProgressStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GuideProgressStore } from '../contracts/setupGuide';

// Without "@spendito_" on purpose: this must not travel inside a backup file
const DONE_KEY = 'spendito_setup_guide_2026_12_done';

export const guideProgressStore: GuideProgressStore = {
  isDone: async () => (await AsyncStorage.getItem(DONE_KEY)) !== null,
  markDone: () => AsyncStorage.setItem(DONE_KEY, new Date().toISOString()),
};
