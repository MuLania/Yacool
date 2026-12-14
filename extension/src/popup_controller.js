/**
 * Yacool — DOM-free PopupController.
 *
 * Owns popup state, category + symptom search, debounced missed-query policy,
 * bookmark/history mutations, preferences, live UserState sync, and telemetry
 * summary/export formatting so extension/popup.js stays a thin DOM shell.
 */
import { CONFIG } from './config.js';
import { hasSuggestedTerm } from './telemetry.js';

export function createPopupController({
  loadCatalog,
  userState,
  telemetry,
  timers = {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  },
  onStateChange = () => {},
}) {
  const state = {
    catalog: null,
    prefs: { ...CONFIG.UI.DEFAULT_PREFS },
    bookmarks: new Set(),
    history: [],
    uiTheme: CONFIG.UI.DEFAULT_UI_THEME,
    activeCat: 'all',
    lastQuery: '',
    detailId: null,
    telemetryConsent: { enabled: false, prompted: false },
    telemetryData: null,
  };

  let missedLogTimer = null;
  let lastLoggedMissed = '';
  let unsubscribe = () => {};

  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /**
   * Apply a state patch and notify the view once. Keys whose value already
   * matches current state are dropped, so the storage.onChanged echo of a write
   * this controller just made does not trigger a second render.
   */
  function applyPatch(patch) {
    const changed = {};
    if ('prefs' in patch && !sameJson(patch.prefs, state.prefs)) {
      state.prefs = patch.prefs;
      changed.prefs = patch.prefs;
    }
    if ('bookmarks' in patch && !sameJson(patch.bookmarks, [...state.bookmarks])) {
      state.bookmarks = new Set(patch.bookmarks);
      changed.bookmarks = patch.bookmarks;
    }
    if ('history' in patch && !sameJson(patch.history, state.history)) {
      state.history = patch.history;
      changed.history = patch.history;
    }
    if ('uiTheme' in patch && patch.uiTheme !== state.uiTheme) {
      state.uiTheme = patch.uiTheme;
      changed.uiTheme = patch.uiTheme;
    }
    if (Object.keys(changed).length > 0) onStateChange(changed);
    return changed;
  }

  function clearMissedTimer() {
    if (missedLogTimer != null) {
      timers.clearTimeout(missedLogTimer);
      missedLogTimer = null;
    }
  }

  function scheduleMissedLog(query, immediate = false) {
    clearMissedTimer();
    if (!query || query === lastLoggedMissed) return;
    const run = async () => {
      missedLogTimer = null;
      if (state.lastQuery !== query || query === lastLoggedMissed) return;
      lastLoggedMissed = query;
      const res = await telemetry.recordMissedQuery(query);
      if (res?.recorded) await refreshTelemetry();
    };
    if (immediate) run();
    else missedLogTimer = timers.setTimeout(run, 1500);
  }

  async function refreshTelemetry() {
    state.telemetryData = await telemetry.getTelemetryData();
    onStateChange({ telemetryData: state.telemetryData });
    return state.telemetryData;
  }

  async function init() {
    const [catalog, loadedState, telemetryConsent, telemetryData] = await Promise.all([
      loadCatalog(),
      userState.load(),
      telemetry.getTelemetryConsent(),
      telemetry.getTelemetryData(),
    ]);

    state.catalog = catalog;
    state.prefs = loadedState.prefs;
    state.bookmarks = new Set(loadedState.bookmarks);
    state.history = loadedState.history;
    state.uiTheme = loadedState.uiTheme;
    state.telemetryConsent = telemetryConsent;
    state.telemetryData = telemetryData;

    unsubscribe();
    unsubscribe = userState.subscribe((changed) => applyPatch(changed));

    return {
      catalog,
      prefs: state.prefs,
      bookmarks: [...state.bookmarks],
      history: state.history,
      uiTheme: state.uiTheme,
      telemetryConsent: state.telemetryConsent,
      telemetryData: state.telemetryData,
    };
  }

  function dispose() {
    clearMissedTimer();
    unsubscribe();
    unsubscribe = () => {};
  }

  function setCategory(category) {
    state.activeCat = typeof category === 'string' && category ? category : 'all';
    return state.activeCat;
  }

  function search(rawQuery, { category = state.activeCat, commitMissed = false } = {}) {
    setCategory(category);
    const q = String(rawQuery ?? '').trim();
    state.lastQuery = q;

    const searchRes = q && state.catalog
      ? state.catalog.search(q, { maxResults: 30 })
      : { matchMode: 'none', results: [] };
    const isSymptomMode = searchRes.matchMode === 'symptom';
    let items = q ? searchRes.results.map((r) => r.entry) : (state.catalog?.entries ?? []);
    if (category !== 'all') {
      items = items.filter((e) => e.category_id === category);
    }

    const showSuggestBox = Boolean(q && searchRes.results.length === 0);
    if (items.length === 0 && showSuggestBox) {
      scheduleMissedLog(q, commitMissed);
    } else {
      clearMissedTimer();
    }

    return { query: q, items, isSymptomMode, showSuggestBox };
  }

  async function openDetail(id) {
    const entry = state.catalog?.getById(id) ?? null;
    if (!entry) return null;
    state.detailId = id;
    const [history, recorded] = await Promise.all([
      userState.recordHistory(id),
      telemetry.recordFoundDrug(id),
    ]);
    applyPatch({ history });
    if (recorded) await refreshTelemetry();
    return entry;
  }

  function closeDetail() {
    state.detailId = null;
  }

  async function toggleBookmark(id) {
    const { bookmarks, added } = await userState.toggleBookmark(id);
    applyPatch({ bookmarks });
    return { bookmarks, added };
  }

  async function clearHistory() {
    applyPatch({ history: await userState.clearHistory() });
    return state.history;
  }

  async function updatePrefs(patch) {
    applyPatch({ prefs: await userState.updatePrefs(patch) });
    return state.prefs;
  }

  async function setUiTheme(theme) {
    applyPatch({ uiTheme: await userState.setUiTheme(theme) });
    return state.uiTheme;
  }

  async function setConsent(enabled, prompted = true) {
    state.telemetryConsent = await telemetry.setTelemetryConsent({ enabled, prompted });
    return state.telemetryConsent;
  }

  async function submitSuggestion(rawQuery) {
    const res = await telemetry.submitDrugSuggestion(rawQuery, { source: 'popup' });
    if (res?.ok) await refreshTelemetry();
    return res;
  }

  async function clearTelemetry() {
    state.telemetryData = await telemetry.clearTelemetryData();
    lastLoggedMissed = '';
    return state.telemetryData;
  }

  function getTelemetrySummary() {
    const data = state.telemetryData || { missedQueries: {}, foundCounts: {}, suggestions: [] };
    const missedCount = Object.keys(data.missedQueries || {}).length;
    const suggestedCount = (data.suggestions || []).length;
    const foundTotal = Object.values(data.foundCounts || {}).reduce((acc, n) => acc + (Number(n) || 0), 0);
    return {
      missedCount,
      suggestedCount,
      foundTotal,
      hasAny: missedCount > 0 || suggestedCount > 0 || foundTotal > 0,
    };
  }

  function hasSuggested(query) {
    return hasSuggestedTerm(state.telemetryData, query);
  }

  function buildTelemetryExport(extensionVersion = CONFIG.VERSION) {
    const data = state.telemetryData || { missedQueries: {}, foundCounts: {}, suggestions: [] };
    return telemetry.buildExportPayload(data, { extensionVersion });
  }

  return {
    state,
    init,
    dispose,
    setCategory,
    search,
    openDetail,
    closeDetail,
    toggleBookmark,
    clearHistory,
    updatePrefs,
    setUiTheme,
    setConsent,
    submitSuggestion,
    hasSuggested,
    refreshTelemetry,
    clearTelemetry,
    getTelemetrySummary,
    buildTelemetryExport,
  };
}
