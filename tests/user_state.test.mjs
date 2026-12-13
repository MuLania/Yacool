// Unit tests for UserState normalization, migration, serialized writes,
// and cross-area live sync over the in-memory StorageAdapter.
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../extension/src/config.js';
import {
  createMemoryStorage,
  createUserState,
  createRemoteUserState,
  normalizePrefs,
  normalizeUiTheme,
} from '../extension/src/user_state.js';

test('normalizePrefs applies defaults, clamps fontStep, migrates legacy highContrast, and keeps unknown keys', () => {
  const fresh = normalizePrefs(null);
  assert.equal(fresh.language, 'th');
  assert.equal(fresh.fontStep, CONFIG.UI.DEFAULT_FONT_STEP);
  assert.equal(fresh.fontFamily, CONFIG.UI.DEFAULT_FONT);
  assert.equal(fresh.theme, 'default');
  assert.equal(fresh.highContrast, false);
  assert.equal(fresh.windowSize, null);
  assert.equal(fresh.ttsRate, CONFIG.UI.TTS_RATE);
  assert.equal(fresh.closeOnOutsideClick, false);

  const migrated = normalizePrefs({
    language: 'fr',
    fontStep: 99,
    fontFamily: 'unknown-font',
    highContrast: true,
    windowSize: { width: 410.4, height: 520.6 },
    futureSetting: 'keep-me',
  });
  assert.equal(migrated.language, 'th');
  assert.equal(normalizePrefs({ language: 'en' }).language, 'en');
  assert.equal(migrated.fontStep, CONFIG.UI.FONT_SCALES.length - 1);
  assert.equal(migrated.fontFamily, CONFIG.UI.DEFAULT_FONT);
  assert.equal(migrated.theme, 'contrast');
  assert.equal(migrated.highContrast, true);
  assert.deepEqual(migrated.windowSize, { width: 410, height: 521 });
  assert.equal(migrated.futureSetting, 'keep-me');
});

test('updatePrefs merges patches without clobbering unrelated fields and syncs highContrast flag', async () => {
  const storage = createMemoryStorage({
    sync: {
      [CONFIG.UI.PREF_KEY]: {
        fontStep: 3,
        fontFamily: 'sarabun',
        theme: 'contrast',
        highContrast: true,
        ttsRate: 1.1,
        windowSize: { width: 440, height: 600 },
        closeOnOutsideClick: true,
      },
    },
  });
  const state = createUserState(storage);

  const afterTheme = await state.updatePrefs({ theme: 'sepia' });
  assert.equal(afterTheme.theme, 'sepia');
  assert.equal(afterTheme.highContrast, false);
  assert.equal(afterTheme.fontStep, 3);
  assert.equal(afterTheme.fontFamily, 'sarabun');
  assert.equal(afterTheme.ttsRate, 1.1);
  assert.deepEqual(afterTheme.windowSize, { width: 440, height: 600 });
  assert.equal(afterTheme.closeOnOutsideClick, true);

  const afterLegacy = await state.updatePrefs({ highContrast: true });
  assert.equal(afterLegacy.theme, 'contrast');
  assert.equal(afterLegacy.highContrast, true);
});

test('concurrent recordHistory and toggleBookmark serialize cleanly and respect MAX_HISTORY', async () => {
  const storage = createMemoryStorage();
  const state = createUserState(storage);

  // Concurrent bookmark toggles for distinct IDs must not drop each other.
  await Promise.all([
    state.toggleBookmark('paracetamol'),
    state.toggleBookmark('senna'),
    state.toggleBookmark('aspirin'),
  ]);
  assert.deepEqual(await state.getBookmarks(), ['paracetamol', 'senna', 'aspirin']);

  const removed = await state.toggleBookmark('senna');
  assert.equal(removed.added, false);
  assert.deepEqual(removed.bookmarks, ['paracetamol', 'aspirin']);

  // Record more than MAX_HISTORY entries + duplicates.
  const ids = Array.from({ length: CONFIG.UI.MAX_HISTORY + 5 }, (_, i) => `drug-${i}`);
  await Promise.all(ids.map((id) => state.recordHistory(id)));
  const history = await state.getHistory();
  assert.equal(history.length, CONFIG.UI.MAX_HISTORY);
  assert.equal(history[0], `drug-${CONFIG.UI.MAX_HISTORY + 4}`);

  const reordered = await state.recordHistory(history[3]);
  assert.equal(reordered[0], history[3]);
  assert.equal(reordered.length, CONFIG.UI.MAX_HISTORY);

  assert.deepEqual(await state.clearHistory(), []);
  assert.deepEqual(await state.getHistory(), []);
});

test('uiTheme normalizes values, syncs local cache, and subscribe emits both sync and local changes', async () => {
  const storage = createMemoryStorage();
  const state = createUserState(storage);
  const events = [];
  const unsubscribe = state.subscribe((patch) => events.push(patch));

  assert.equal(normalizeUiTheme('anything'), 'liquid-glass');
  assert.equal(await state.getUiTheme(), 'liquid-glass');

  await state.setUiTheme('classic');
  assert.equal(state.getCachedUiTheme(), 'classic');
  await state.updatePrefs({ fontStep: 4 });
  await state.toggleBookmark('paracetamol');
  await state.recordHistory('paracetamol');

  assert.equal(events.length, 4);
  assert.equal(events[0].uiTheme, 'classic');
  assert.equal(events[1].prefs.fontStep, 4);
  assert.deepEqual(events[2].bookmarks, ['paracetamol']);
  assert.deepEqual(events[3].history, ['paracetamol']);

  unsubscribe();
  await state.setUiTheme('liquid-glass');
  assert.equal(events.length, 4);
});

test('createRemoteUserState routes writes via sendMessage and falls back to storage without messenger', async () => {
  const storage = createMemoryStorage();
  const workerState = createUserState(storage);
  const sent = [];

  const remote = createRemoteUserState({
    storage,
    async sendMessage(message) {
      sent.push(message.type);
      switch (message.type) {
        case CONFIG.MESSAGES.PREFS_UPDATE:
          return { ok: true, prefs: await workerState.updatePrefs(message.patch) };
        case CONFIG.MESSAGES.BOOKMARK_TOGGLE:
          return workerState.toggleBookmark(message.drugId);
        case CONFIG.MESSAGES.HISTORY_RECORD:
          return { ok: true, history: await workerState.recordHistory(message.drugId) };
        case CONFIG.MESSAGES.HISTORY_CLEAR:
          return { ok: true, history: await workerState.clearHistory() };
        case CONFIG.MESSAGES.UI_THEME_SET:
          return { ok: true, uiTheme: await workerState.setUiTheme(message.uiTheme) };
        default:
          return { ok: false };
      }
    },
  });

  const prefs = await remote.updatePrefs({ theme: 'mint', fontStep: 3 });
  assert.equal(prefs.theme, 'mint');
  assert.equal(prefs.fontStep, 3);
  const bm = await remote.toggleBookmark('senna');
  assert.equal(bm.added, true);
  assert.deepEqual(await remote.recordHistory('senna'), ['senna']);
  assert.deepEqual(await remote.clearHistory(), []);
  assert.equal(await remote.setUiTheme('classic'), 'classic');
  assert.equal(remote.getCachedUiTheme(), 'classic');
  assert.deepEqual(sent, [
    CONFIG.MESSAGES.PREFS_UPDATE,
    CONFIG.MESSAGES.BOOKMARK_TOGGLE,
    CONFIG.MESSAGES.HISTORY_RECORD,
    CONFIG.MESSAGES.HISTORY_CLEAR,
    CONFIG.MESSAGES.UI_THEME_SET,
  ]);

  // Without sendMessage (standalone), writes directly to storage.
  const standalone = createRemoteUserState({ storage: createMemoryStorage() });
  assert.equal((await standalone.updatePrefs({ theme: 'sepia' })).theme, 'sepia');
});
