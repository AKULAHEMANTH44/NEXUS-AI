/**
 * Local Memory Module
 * Provides 100% offline, local-first client storage for user memory, assistant preferences,
 * saved tasks, and local notes with zero external transmission.
 */

const STORAGE_PREFIX = 'nexus_mem_';

export interface UserPreference {
  theme: 'dark' | 'hologram';
  voiceSpeed: number;
  voicePitch: number;
  selectedVoice: string;
  selectedVoiceLang?: string;
  sttLanguage: string;
  continuousMode: boolean;
  sentenceStreaming: boolean;
  autoListenAfterSpeech: boolean;
  silenceTimeoutMs: number;
  enableSoundFx: boolean;
  autoDryRun: boolean;
  privacyMaskDefault: boolean;
  localAIEndpoint: string;
  ollamaModel: string;
  demoModeActive: boolean;
}

export const DEFAULT_PREFERENCES: UserPreference = {
  theme: 'hologram',
  voiceSpeed: 1.0,
  voicePitch: 1.0,
  selectedVoice: '',
  selectedVoiceLang: 'all',
  sttLanguage: 'en-US',
  continuousMode: false,
  sentenceStreaming: true,
  autoListenAfterSpeech: true,
  silenceTimeoutMs: 1500,
  enableSoundFx: true,
  autoDryRun: true,
  privacyMaskDefault: true,
  localAIEndpoint: 'http://localhost:11434',
  ollamaModel: 'llama3:latest',
  demoModeActive: false,
};

export function resolveInitialPreferences(storedJson: string | null): UserPreference {
  if (!storedJson) {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(storedJson) };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export class LocalMemory {
  private getStorage(): Storage | null {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  }

  /**
   * Retrieves user preferences from local storage
   */
  public getPreferences(): UserPreference {
    try {
      const storage = this.getStorage();
      const stored = storage ? storage.getItem(`${STORAGE_PREFIX}prefs`) : null;
      return resolveInitialPreferences(stored);
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  /**
   * Saves updated user preferences
   */
  public savePreferences(prefs: Partial<UserPreference>): UserPreference {
    const current = this.getPreferences();
    const updated = { ...current, ...prefs };
    const storage = this.getStorage();
    if (storage) {
      storage.setItem(`${STORAGE_PREFIX}prefs`, JSON.stringify(updated));
    }
    return updated;
  }

  /**
   * Generic key-value get
   */
  public getItem<T>(key: string, defaultValue: T): T {
    try {
      const storage = this.getStorage();
      const item = storage ? storage.getItem(`${STORAGE_PREFIX}${key}`) : null;
      return item ? JSON.parse(item) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  /**
   * Generic key-value set
   */
  public setItem<T>(key: string, value: T): void {
    try {
      const storage = this.getStorage();
      if (storage) {
        storage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
      }
    } catch (e) {
      console.warn('LocalStorage write failed:', e);
    }
  }

  /**
   * Calculates approximate storage usage in bytes
   */
  public getStorageUsage(): { bytesUsed: number; formatted: string; itemCount: number } {
    const storage = this.getStorage();
    if (!storage) {
      return { bytesUsed: 0, formatted: '0 B', itemCount: 0 };
    }
    let totalBytes = 0;
    let count = 0;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        const val = storage.getItem(key) || '';
        totalBytes += (key.length + val.length) * 2;
        count++;
      }
    }

    const formatted = totalBytes < 1024 
      ? `${totalBytes} B` 
      : `${(totalBytes / 1024).toFixed(1)} KB`;

    return { bytesUsed: totalBytes, formatted, itemCount: count };
  }

  /**
   * Exports all NEXUS local memory to a downloadable JSON object
   */
  public exportAll(): string {
    const storage = this.getStorage();
    const dump: Record<string, unknown> = {};
    if (!storage) return '{}';
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        try {
          dump[key.replace(STORAGE_PREFIX, '')] = JSON.parse(storage.getItem(key) || 'null');
        } catch {
          dump[key.replace(STORAGE_PREFIX, '')] = storage.getItem(key);
        }
      }
    }
    return JSON.stringify(dump, null, 2);
  }

  /**
   * Completely purges all local assistant memory
   */
  public purgeAll(): void {
    const storage = this.getStorage();
    if (!storage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => storage.removeItem(k));
  }
}

export const localMemory = new LocalMemory();
