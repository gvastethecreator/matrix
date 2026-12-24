import type { Config } from '../types.ts';
import { CONFIG_STORAGE_KEY, parseStoredConfig } from '../config/configState.ts';

type KvStorage = Pick<Storage, 'getItem' | 'setItem'>;

const DELAY_MS = 250;

export const loadConfig = (storage: KvStorage): Config => parseStoredConfig(storage.getItem(CONFIG_STORAGE_KEY));

/** Batches rapid edits into one write and skips unchanged values. `onResult` reports whether a write succeeded. */
export const createPersistScheduler = (storage: KvStorage, onResult?: (saved: boolean) => void) => {
  let stored = storage.getItem(CONFIG_STORAGE_KEY);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Config | null = null;

  const flush = (): void => {
    clearTimeout(timer);
    if (!pending) return;
    const next = JSON.stringify(pending);
    pending = null;
    if (next === stored) return;
    try {
      storage.setItem(CONFIG_STORAGE_KEY, next);
      stored = next;
      onResult?.(true);
    } catch {
      onResult?.(false);
    }
  };

  return {
    push(config: Config): void {
      pending = config;
      clearTimeout(timer);
      timer = setTimeout(flush, DELAY_MS);
    },
    flush,
  };
};
