/**
 * Yacool — unified user state and storage adapter seam.
 *
 * Owns accessibility/display preferences, bookmarks, recent lookup history,
 * and UI surface theme (`liquid-glass` / `classic`). Hides defaults, clamping,
 * legacy `highContrast` migration, serialized writes, and cross-area change
 * subscriptions behind one interface backed by a pluggable StorageAdapter.
 */
import { CONFIG } from './config.js';

const VALID_FONTS = new Set(CONFIG.UI.FONTS.map((f) => f.id));
const VALID_THEMES = new Set(CONFIG.UI.THEMES);
const VALID_LANGUAGES = new Set(CONFIG.UI.LANGUAGES);

export function clampFontStep(step) {
  const n = Number(step);
  if (!Number.isFinite(n)) return CONFIG.UI.DEFAULT_FONT_STEP;
  return Math.min(Math.max(Math.trunc(n), 0), CONFIG.UI.FONT_SCALES.length - 1);
}

export function normalizeUiTheme(raw) {
  return raw === 'classic' ? 'classic' : CONFIG.UI.DEFAULT_UI_THEME;
}

export function normalizeWindowSize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

export function normalizePrefs(raw) {
  const base = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
  const theme = VALID_THEMES.has(base.theme)
    ? base.theme
    : base.highContrast
      ? 'contrast'
      : CONFIG.UI.DEFAULT_THEME;
  const fontFamily = VALID_FONTS.has(base.fontFamily) ? base.fontFamily : CONFIG.UI.DEFAULT_FONT;
  const language = VALID_LANGUAGES.has(base.language) ? base.language : CONFIG.UI.DEFAULT_LANGUAGE;
  const rawRate = Number(base.ttsRate);
  const ttsRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : CONFIG.UI.TTS_RATE;

  return {
    ...base,
    language,
    fontStep: clampFontStep(base.fontStep ?? CONFIG.UI.DEFAULT_FONT_STEP),
    fontFamily,
    theme,
    highContrast: theme === 'contrast',
    windowSize: normalizeWindowSize(base.windowSize),
    ttsRate,
    closeOnOutsideClick: Boolean(base.closeOnOutsideClick),
  };
}

export function normalizeBookmarks(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  for (const id of raw) {
    if (typeof id === 'string' && id.trim() !== '') seen.add(id);
  }
  return [...seen];
}

export function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  for (const id of raw) {
    if (typeof id === 'string' && id.trim() !== '') seen.add(id);
    if (seen.size >= CONFIG.UI.MAX_HISTORY) break;
  }
  return [...seen];
}

function parseJsonOrRaw(raw) {
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * Runtime StorageAdapter backed by `chrome.storage` with `localStorage` fallback.
 * Also implements `getConsent` / `setConsent` so `telemetry.js` shares this seam.
 */
export function createBrowserStorage({ chromeApi, webStorage, canUseWebCache } = {}) {
  const ext = chromeApi !== undefined
    ? chromeApi
    : (typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null);
  const fallbackStorage = webStorage !== undefined
    ? webStorage
    : (typeof localStorage !== 'undefined' ? localStorage : null);

  const canCacheLocally = () => {
    if (typeof canUseWebCache === 'function') return Boolean(canUseWebCache());
    if (typeof canUseWebCache === 'boolean') return canUseWebCache;
    if (!ext?.storage?.local) return true;
    return typeof window !== 'undefined' && window.location?.protocol === 'chrome-extension:';
  };

  return {
    async getSync(key) {
      try {
        if (ext?.storage?.sync?.get) return (await ext.storage.sync.get(key))?.[key] ?? null;
        if (fallbackStorage) return JSON.parse(fallbackStorage.getItem(key) || 'null');
      } catch { /* ignore */ }
      return null;
    },
    async setSync(key, value) {
      try {
        if (ext?.storage?.sync?.set) { await ext.storage.sync.set({ [key]: value }); return; }
        if (fallbackStorage) fallbackStorage.setItem(key, JSON.stringify(value));
      } catch { /* ignore */ }
    },
    async getLocal(key) {
      try {
        if (ext?.storage?.local?.get) return (await ext.storage.local.get(key))?.[key] ?? null;
        if (fallbackStorage) return parseJsonOrRaw(fallbackStorage.getItem(key));
      } catch { /* ignore */ }
      return null;
    },
    async setLocal(key, value) {
      try {
        if (ext?.storage?.local?.set) { await ext.storage.local.set({ [key]: value }); return; }
        if (fallbackStorage) {
          fallbackStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        }
      } catch { /* ignore */ }
    },
    getLocalCache(key) {
      if (!canCacheLocally() || !fallbackStorage) return null;
      try { return fallbackStorage.getItem(key); } catch { return null; }
    },
    setLocalCache(key, value) {
      if (!canCacheLocally() || !fallbackStorage) return;
      try { fallbackStorage.setItem(key, String(value)); } catch { /* ignore */ }
    },
    async getConsent(key) {
      try {
        if (ext?.storage?.sync?.get) return (await ext.storage.sync.get(key))?.[key] ?? null;
        if (ext?.storage?.local?.get) return (await ext.storage.local.get(key))?.[key] ?? null;
        if (fallbackStorage) return JSON.parse(fallbackStorage.getItem(key) || 'null');
      } catch { /* ignore */ }
      return null;
    },
    async setConsent(key, value) {
      try {
        if (ext?.storage?.sync?.set) { await ext.storage.sync.set({ [key]: value }); return; }
        if (ext?.storage?.local?.set) { await ext.storage.local.set({ [key]: value }); return; }
        if (fallbackStorage) fallbackStorage.setItem(key, JSON.stringify(value));
      } catch { /* ignore */ }
    },
    onChanged(listener) {
      if (!ext?.storage?.onChanged?.addListener) return () => {};
      ext.storage.onChanged.addListener(listener);
      return () => ext.storage.onChanged.removeListener?.(listener);
    },
  };
}

/**
 * In-memory StorageAdapter for fast, deterministic Node tests.
 * Emits `onChanged` events across `sync` and `local` areas on writes.
 */
export function createMemoryStorage(initial = {}) {
  const sync = new Map(Object.entries(initial.sync || {}));
  const local = new Map(Object.entries(initial.local || {}));
  const localCache = new Map(Object.entries(initial.localCache || {}));
  const listeners = new Set();

  const emit = (area, key, oldValue, newValue) => {
    const changes = { [key]: { oldValue, newValue: structuredClone(newValue) } };
    for (const fn of listeners) fn(changes, area);
  };

  return {
    async getSync(key) { return sync.has(key) ? structuredClone(sync.get(key)) : null; },
    async setSync(key, value) {
      const prev = sync.has(key) ? structuredClone(sync.get(key)) : undefined;
      sync.set(key, structuredClone(value));
      emit('sync', key, prev, value);
    },
    async getLocal(key) { return local.has(key) ? structuredClone(local.get(key)) : null; },
    async setLocal(key, value) {
      const prev = local.has(key) ? structuredClone(local.get(key)) : undefined;
      local.set(key, structuredClone(value));
      emit('local', key, prev, value);
    },
    getLocalCache(key) { return localCache.get(key) ?? null; },
    setLocalCache(key, value) { localCache.set(key, String(value)); },
    async getConsent(key) { return this.getSync(key); },
    async setConsent(key, value) { return this.setSync(key, value); },
    onChanged(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createUserState(storage = createBrowserStorage()) {
  let writeChain = Promise.resolve();
  const withWriteLock = (fn) => {
    const run = writeChain.then(fn, fn);
    writeChain = run.catch(() => {});
    return run;
  };

  return {
    getCachedUiTheme() {
      const cached = storage.getLocalCache?.(CONFIG.UI.UI_THEME_KEY);
      return cached ? normalizeUiTheme(cached) : null;
    },

    async getPrefs() {
      return normalizePrefs(await storage.getSync(CONFIG.UI.PREF_KEY));
    },

    async updatePrefs(patch = {}) {
      return withWriteLock(async () => {
        const current = normalizePrefs(await storage.getSync(CONFIG.UI.PREF_KEY));
        const input = patch && typeof patch === 'object' ? { ...patch } : {};
        if ('highContrast' in input && !('theme' in input)) {
          input.theme = input.highContrast ? 'contrast' : CONFIG.UI.DEFAULT_THEME;
        }
        const next = normalizePrefs({ ...current, ...input });
        await storage.setSync(CONFIG.UI.PREF_KEY, next);
        return next;
      });
    },

    async getBookmarks() {
      return normalizeBookmarks(await storage.getSync(CONFIG.UI.BOOKMARKS_KEY));
    },

    async setBookmarks(ids) {
      return withWriteLock(async () => {
        const next = normalizeBookmarks(ids);
        await storage.setSync(CONFIG.UI.BOOKMARKS_KEY, next);
        return next;
      });
    },

    async toggleBookmark(drugId) {
      if (typeof drugId !== 'string' || !drugId.trim()) {
        return { bookmarks: await this.getBookmarks(), added: false };
      }
      return withWriteLock(async () => {
        const current = normalizeBookmarks(await storage.getSync(CONFIG.UI.BOOKMARKS_KEY));
        const exists = current.includes(drugId);
        const next = exists ? current.filter((id) => id !== drugId) : [...current, drugId];
        await storage.setSync(CONFIG.UI.BOOKMARKS_KEY, next);
        return { bookmarks: next, added: !exists };
      });
    },

    async getHistory() {
      return normalizeHistory(await storage.getSync(CONFIG.UI.HISTORY_KEY));
    },

    async recordHistory(drugId) {
      if (typeof drugId !== 'string' || !drugId.trim()) return this.getHistory();
      return withWriteLock(async () => {
        const current = normalizeHistory(await storage.getSync(CONFIG.UI.HISTORY_KEY));
        const next = [drugId, ...current.filter((id) => id !== drugId)].slice(0, CONFIG.UI.MAX_HISTORY);
        await storage.setSync(CONFIG.UI.HISTORY_KEY, next);
        return next;
      });
    },

    async clearHistory() {
      return withWriteLock(async () => {
        await storage.setSync(CONFIG.UI.HISTORY_KEY, []);
        return [];
      });
    },

    async getUiTheme() {
      const saved = await storage.getLocal(CONFIG.UI.UI_THEME_KEY);
      if (saved != null) return normalizeUiTheme(saved);
      const cached = this.getCachedUiTheme();
      return cached ?? CONFIG.UI.DEFAULT_UI_THEME;
    },

    async setUiTheme(theme) {
      const next = normalizeUiTheme(theme);
      storage.setLocalCache?.(CONFIG.UI.UI_THEME_KEY, next);
      await storage.setLocal(CONFIG.UI.UI_THEME_KEY, next);
      return next;
    },

    async load() {
      const [prefs, bookmarks, history, uiTheme] = await Promise.all([
        this.getPrefs(),
        this.getBookmarks(),
        this.getHistory(),
        this.getUiTheme(),
      ]);
      return { prefs, bookmarks, history, uiTheme };
    },

    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      return storage.onChanged((changes, area) => {
        const patch = {};
        if (area === 'local' && changes[CONFIG.UI.UI_THEME_KEY]) {
          const nextTheme = normalizeUiTheme(changes[CONFIG.UI.UI_THEME_KEY].newValue);
          storage.setLocalCache?.(CONFIG.UI.UI_THEME_KEY, nextTheme);
          patch.uiTheme = nextTheme;
        }
        if (area === 'sync') {
          if (changes[CONFIG.UI.PREF_KEY]) {
            patch.prefs = normalizePrefs(changes[CONFIG.UI.PREF_KEY].newValue);
          }
          if (changes[CONFIG.UI.BOOKMARKS_KEY]) {
            patch.bookmarks = normalizeBookmarks(changes[CONFIG.UI.BOOKMARKS_KEY].newValue);
          }
          if (changes[CONFIG.UI.HISTORY_KEY]) {
            patch.history = normalizeHistory(changes[CONFIG.UI.HISTORY_KEY].newValue);
          }
        }
        if (Object.keys(patch).length > 0) listener(patch);
      });
    },
  };
}

/**
 * Returns a `sendMessage(message)` function bound to the extension runtime, or
 * null when running standalone (prototype / self-test pages without chrome).
 */
export function createRuntimeMessenger(chromeApi) {
  const ext = chromeApi !== undefined
    ? chromeApi
    : (typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null);
  if (!ext?.runtime?.sendMessage) return null;
  return (message) => ext.runtime.sendMessage(message);
}

/**
 * UserState for extension pages that are NOT the service worker (popup).
 *
 * Reads and live subscriptions go straight to storage (cheap, always fresh),
 * but every write is sent to the service worker so the whole extension shares
 * exactly one serialized write chain. Writing directly from the popup would
 * create a second, independent lock in a process that dies when the popup
 * closes, which can drop or interleave writes.
 *
 * Without a messenger (standalone pages, Node tests) it behaves exactly like
 * `createUserState(storage)`.
 */
export function createRemoteUserState({ sendMessage, storage = createBrowserStorage() } = {}) {
  const local = createUserState(storage);
  if (typeof sendMessage !== 'function') return local;

  const M = CONFIG.MESSAGES;
  const send = async (message) => {
    const res = await sendMessage(message);
    if (!res || typeof res !== 'object' || res.ok === false) {
      throw new Error(`[Yacool] ${message.type} failed`);
    }
    return res;
  };

  return {
    ...local,
    async updatePrefs(patch = {}) {
      return normalizePrefs((await send({ type: M.PREFS_UPDATE, patch })).prefs);
    },
    async setBookmarks(ids) {
      // Rarely used; keep semantics by toggling the difference through the worker.
      const current = await local.getBookmarks();
      const target = normalizeBookmarks(ids);
      const diff = [...current.filter((id) => !target.includes(id)), ...target.filter((id) => !current.includes(id))];
      let bookmarks = current;
      for (const drugId of diff) bookmarks = (await this.toggleBookmark(drugId)).bookmarks;
      return bookmarks;
    },
    async toggleBookmark(drugId) {
      if (typeof drugId !== 'string' || !drugId.trim()) {
        return { bookmarks: await local.getBookmarks(), added: false };
      }
      const res = await send({ type: M.BOOKMARK_TOGGLE, drugId });
      return { bookmarks: normalizeBookmarks(res.bookmarks), added: Boolean(res.added) };
    },
    async recordHistory(drugId) {
      if (typeof drugId !== 'string' || !drugId.trim()) return local.getHistory();
      return normalizeHistory((await send({ type: M.HISTORY_RECORD, drugId })).history);
    },
    async clearHistory() {
      return normalizeHistory((await send({ type: M.HISTORY_CLEAR })).history);
    },
    async setUiTheme(theme) {
      const next = normalizeUiTheme(theme);
      // Update the synchronous pre-paint cache right away (theme-init.js reads it).
      storage.setLocalCache?.(CONFIG.UI.UI_THEME_KEY, next);
      return normalizeUiTheme((await send({ type: M.UI_THEME_SET, uiTheme: next })).uiTheme);
    },
  };
}
