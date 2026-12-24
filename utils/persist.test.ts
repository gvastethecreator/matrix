import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG_STORAGE_KEY, factoryConfig } from '../config/configState.ts';
import { createPersistScheduler, loadConfig } from './persist.ts';

const memory = (stored: string | null = null) => ({
  stored,
  writes: 0,
  getItem(key: string) {
    return key === CONFIG_STORAGE_KEY ? this.stored : null;
  },
  setItem(key: string, value: string) {
    assert.equal(key, 'matrix_config', 'saved looks live under this key');
    this.writes += 1;
    this.stored = value;
  },
});

test('rapid edits become one write of the last value, which loads back', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const storage = memory();
  const persist = createPersistScheduler(storage);
  for (const numColumns of [11, 12, 13]) persist.push({ ...factoryConfig(), numColumns });
  assert.equal(storage.writes, 0);
  t.mock.timers.tick(1000);
  assert.equal(storage.writes, 1);
  assert.deepEqual(loadConfig(storage), { ...factoryConfig(), numColumns: 13 });
});

test('flush writes pending changes at once and skips a value that is already stored', () => {
  const config = factoryConfig();
  const storage = memory(JSON.stringify(config));
  const persist = createPersistScheduler(storage);
  persist.push(config);
  persist.flush();
  assert.equal(storage.writes, 0);
  persist.push({ ...config, numColumns: 80 });
  persist.flush();
  assert.equal(storage.writes, 1);
});

test('a failed write is reported', () => {
  const results: boolean[] = [];
  const full = {
    getItem: () => null,
    setItem() {
      throw new Error('quota');
    },
  };
  const persist = createPersistScheduler(full, (saved) => results.push(saved));
  persist.push(factoryConfig());
  persist.flush();
  assert.deepEqual(results, [false]);
});
