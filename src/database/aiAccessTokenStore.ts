// File: src/database/aiAccessTokenStore.ts
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { AiAccessTokenStore } from '../contracts/aiAccess';

// Without the "@spendito_" prefix on purpose: must not end up in backup files
const KEY = 'spendito_ai_access_token';

export const aiAccessTokenStore: AiAccessTokenStore = {
  async get() {
    return Platform.OS === 'web' ? localStorage.getItem(KEY) : SecureStore.getItemAsync(KEY);
  },
  async set(token) {
    if (Platform.OS === 'web') localStorage.setItem(KEY, token);
    else await SecureStore.setItemAsync(KEY, token);
  },
  async clear() {
    if (Platform.OS === 'web') localStorage.removeItem(KEY);
    else await SecureStore.deleteItemAsync(KEY);
  },
};
