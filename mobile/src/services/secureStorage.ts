import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
// Versioned chunks avoid native secure-store item-size limits. The manifest is committed last.
export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web')
      return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key);
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return null;
    const { generation, count } = JSON.parse(raw) as { generation: string; count: number };
    if (!Number.isInteger(count) || count < 1 || count > 100)
      throw new Error('Invalid secure session.');
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.getItemAsync(`${key}.${generation}.${i}`),
      ),
    );
    if (chunks.some((c) => c === null))
      throw new Error('Incomplete secure session. Sign in again.');
    return chunks.join('');
  },
  async setItem(key: string, value: string) {
    if (Platform.OS === 'web') {
      sessionStorage.setItem(key, value);
      return;
    }
    const old = await SecureStore.getItemAsync(key);
    const generation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const chunks = value.match(/[\s\S]{1,1500}/g) ?? [''];
    for (const [i, chunk] of chunks.entries())
      await SecureStore.setItemAsync(`${key}.${generation}.${i}`, chunk);
    await SecureStore.setItemAsync(key, JSON.stringify({ generation, count: chunks.length }));
    if (old) {
      const previous = JSON.parse(old);
      await Promise.all(
        Array.from({ length: previous.count }, (_, i) =>
          SecureStore.deleteItemAsync(`${key}.${previous.generation}.${i}`),
        ),
      );
    }
  },
  async removeItem(key: string) {
    if (Platform.OS === 'web') {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
      return;
    }
    const raw = await SecureStore.getItemAsync(key);
    await SecureStore.deleteItemAsync(key);
    if (raw) {
      const previous = JSON.parse(raw);
      await Promise.all(
        Array.from({ length: previous.count }, (_, i) =>
          SecureStore.deleteItemAsync(`${key}.${previous.generation}.${i}`),
        ),
      );
    }
  },
};
