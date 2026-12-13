// Tests for BackgroundController using isolated in-memory adapters
// (no globalThis.chrome mutation, no polling timers).
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCatalog } from '../extension/src/catalog.js';
import { createMemoryStorage, createUserState } from '../extension/src/user_state.js';
import {
  getTelemetryData,
  getTelemetryConsent,
  setTelemetryConsent,
  clearTelemetryData,
  recordFoundDrug,
  recordMissedQuery,
  submitDrugSuggestion,
} from '../extension/src/telemetry.js';
import { createBackgroundController } from '../extension/src/background_controller.js';

const EXT = new URL('../extension/', import.meta.url);
const rawDb = JSON.parse(await readFile(new URL('data/drugs_database.json', EXT), 'utf8'));
const messagesTh = JSON.parse(await readFile(new URL('_locales/th/messages.json', EXT), 'utf8'));
const messagesEn = JSON.parse(await readFile(new URL('_locales/en/messages.json', EXT), 'utf8'));
const stylesCss = await readFile(new URL('styles.css', EXT), 'utf8');
const catalog = createCatalog(rawDb);

function createHarness({ failInjection = false, failCatalog = false, pageSelection = '' } = {}) {
  const storage = createMemoryStorage();
  const userState = createUserState(storage);
  const calls = [];
  const logs = [];

  const browser = {
    tabIdNone: -1,
    createContextMenu(opts) {
      calls.push(['createContextMenu', opts]);
    },
    async showInTab(tabId, payload) {
      calls.push(['showInTab', tabId, payload]);
      if (failInjection) throw new Error('Cannot access a chrome:// URL');
    },
    async showInWindow(payload) {
      calls.push(['showInWindow', payload]);
    },
    async readSelectionFromTab(tabId) {
      calls.push(['readSelectionFromTab', tabId]);
      return pageSelection;
    },
  };

  const telemetry = {
    recordFoundDrug: (id) => recordFoundDrug(id, { store: storage }),
    recordMissedQuery: (q) => recordMissedQuery(q, { store: storage }),
    submitDrugSuggestion: (q, opts) => submitDrugSuggestion(q, { ...opts, store: storage }),
    setTelemetryConsent: (consent) => setTelemetryConsent(consent, storage),
    clearTelemetryData: () => clearTelemetryData(storage),
  };

  const controller = createBackgroundController({
    loadCatalog: async () => {
      if (failCatalog) throw new Error('Database load failed');
      return catalog;
    },
    getCssText: async () => stylesCss,
    getMessage: (key) => messagesTh[key]?.message ?? '',
    getTranslator: async (lang) => {
      const dict = lang === 'en' ? messagesEn : messagesTh;
      return (key) => dict[key]?.message ?? '';
    },
    userState,
    telemetry,
    browser,
    logger: {
      warn: (...args) => logs.push(['warn', ...args]),
      error: (...args) => logs.push(['error', ...args]),
    },
  });

  const find = (name) => calls.filter((c) => c[0] === name);
  return { controller, storage, userState, calls, find, logs };
}

test('creates the right-click menu on setup', async () => {
  const { controller, find } = createHarness();
  await controller.setupContextMenu();
  const [[, opts]] = find('createContextMenu');
  assert.equal(opts.title, 'ค้นหาข้อมูลยาด้วย Yacool');
  assert.deepEqual(opts.contexts, ['selection']);
});

test('uses Thai by default and switches card & context menu language when prefs.language changes', async () => {
  const { controller, find } = createHarness();
  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'มะขามแขก' }, { id: 1 });
  assert.equal(find('showInTab')[0][2].strings.lblSpeak, 'ฟังเสียง');

  await controller.handleMessage({ type: 'YACOOL_PREFS_UPDATE', patch: { language: 'en' } });
  const menus = find('createContextMenu');
  assert.equal(menus.at(-1)[1].title, 'Look up drug with Yacool');

  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'มะขามแขก' }, { id: 2 });
  assert.equal(find('showInTab').at(-1)[2].strings.lblSpeak, 'Listen');
});

test('right-click lookup delivers payload to tab and records history', async () => {
  const { controller, userState, find } = createHarness();
  const res = await controller.handleContextMenuClick(
    { menuItemId: 'yacool-lookup', selectionText: ' มะขามแขก ', frameId: 3 },
    { id: 7 },
  );
  assert.equal(res.delivered, 'tab');
  const [[, tabId, payload]] = find('showInTab');
  assert.equal(tabId, 7);
  assert.equal(payload.query, 'มะขามแขก');
  assert.equal(payload.results[0].id, 'senna');
  assert.deepEqual(payload.results[0].sections.map((s) => s.label), ['สรรพคุณ', 'วิธีรับประทาน', 'ข้อควรระวัง']);
  assert.equal(payload.results[0].sections[2].subSections[0].label, 'เมื่อลืมยา');
  assert.ok(payload.cssText.includes('.yc-card'), 'stylesheet is sent along');
  assert.equal(payload.strings.lblSpeak, 'ฟังเสียง');
  assert.deepEqual(await userState.getHistory(), ['senna']);
});

test('non-oral drugs use the "วิธีใช้" heading', async () => {
  const { controller, find } = createHarness();
  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'เบนแซค' }, { id: 7 });
  const [[, , payload]] = find('showInTab');
  assert.equal(payload.results[0].id, 'benzoyl-peroxide');
  assert.equal(payload.results[0].sections[1].label, 'วิธีใช้');
});

test('ignores other menu items', async () => {
  const { controller, calls } = createHarness();
  const res = await controller.handleContextMenuClick({ menuItemId: 'something-else', selectionText: 'มะขามแขก' }, { id: 7 });
  assert.equal(res, null);
  assert.equal(calls.length, 0);
});

test('restricted pages fall back to the Yacool window', async () => {
  const { controller, find } = createHarness({ failInjection: true });
  const res = await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'ยาสมมติไม่มีในระบบ' }, { id: 9 });
  assert.equal(res.delivered, 'window');
  const [[, payload]] = find('showInWindow');
  assert.deepEqual(payload.results, []);
});

test('catalog load failure delivers an error payload without crashing', async () => {
  const { controller, find } = createHarness({ failCatalog: true });
  const res = await controller.lookup('มะขามแขก', { id: 5 });
  assert.equal(res.delivered, 'tab');
  const [[, , payload]] = find('showInTab');
  assert.equal(payload.results.length, 0);
  assert.match(payload.error, /Database load failed/);
  assert.ok(payload.ui.prefKey);
});

test('keyboard shortcut reads the selection and shows the card', async () => {
  const { controller, find } = createHarness({ pageSelection: 'แอสไพริน' });
  await controller.handleCommand('lookup-selection', { id: 11 });
  const [[, , payload]] = find('showInTab');
  assert.equal(payload.results.length, 2);
});

test('keyboard shortcut with nothing selected does nothing', async () => {
  const { controller, find } = createHarness({ pageSelection: '   ' });
  const res = await controller.handleCommand('lookup-selection', { id: 11 });
  assert.equal(res, null);
  assert.equal(find('showInTab').length, 0);
  assert.equal(find('showInWindow').length, 0);
});

test('symptom lookup sends matchMode=symptom with household drug first and does not pollute history', async () => {
  const { controller, userState, find } = createHarness();
  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'ปวดหัว' }, { id: 12 });
  const [[, , payload]] = find('showInTab');
  assert.equal(payload.matchMode, 'symptom');
  assert.equal(payload.results[0].id, 'paracetamol');
  assert.deepEqual(await userState.getHistory(), []);
});

test('manual drug suggestion message saves suggestion even when opted out', async () => {
  const { controller, storage } = createHarness();
  const reply = await controller.handleMessage({ type: 'YACOOL_SUGGEST_DRUG', query: 'วิตามินซี 500 มก.', source: 'card' });
  assert.equal(reply.ok, true);
  assert.equal(reply.term, 'วิตามินซี 500 มก.');
  const saved = await getTelemetryData(storage);
  assert.equal(saved.suggestions[0].query, 'วิตามินซี 500 มก.');
});

test('opt-in telemetry records missed and found lookups only when enabled', async () => {
  const { controller, storage } = createHarness();
  await setTelemetryConsent({ enabled: true, prompted: true }, storage);
  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'ยาสมมติไม่มีในระบบ' }, { id: 13 });
  await controller.handleContextMenuClick({ menuItemId: 'yacool-lookup', selectionText: 'มะขามแขก' }, { id: 13 });
  const saved = await getTelemetryData(storage);
  assert.equal(saved.missedQueries['ยาสมมติไม่มีในระบบ'], 1);
  assert.equal(saved.foundCounts.senna, 1);
});

test('handles user state messages (get, update prefs, toggle bookmark, set uiTheme)', async () => {
  const { controller } = createHarness();

  const initial = await controller.handleMessage({ type: 'YACOOL_STATE_GET' });
  assert.equal(initial.prefs.theme, 'default');
  assert.deepEqual(initial.bookmarks, []);
  assert.equal(initial.uiTheme, 'liquid-glass');

  const updated = await controller.handleMessage({ type: 'YACOOL_PREFS_UPDATE', patch: { fontStep: 4, theme: 'sepia' } });
  assert.equal(updated.ok, true);
  assert.equal(updated.prefs.fontStep, 4);
  assert.equal(updated.prefs.theme, 'sepia');

  const bm1 = await controller.handleMessage({ type: 'YACOOL_BOOKMARK_TOGGLE', drugId: 'paracetamol' });
  assert.equal(bm1.added, true);
  assert.deepEqual(bm1.bookmarks, ['paracetamol']);

  const themeRes = await controller.handleMessage({ type: 'YACOOL_UI_THEME_SET', uiTheme: 'classic' });
  assert.equal(themeRes.ok, true);
  assert.equal(themeRes.uiTheme, 'classic');

  const reloaded = await controller.handleMessage({ type: 'YACOOL_STATE_GET' });
  assert.equal(reloaded.prefs.fontStep, 4);
  assert.deepEqual(reloaded.bookmarks, ['paracetamol']);
  assert.equal(reloaded.uiTheme, 'classic');

  assert.equal(controller.handleMessage({ type: 'UNKNOWN_MESSAGE' }), null);
});

test('handles single-writer history and telemetry messages from popup', async () => {
  const { controller, storage } = createHarness();

  const h1 = await controller.handleMessage({ type: 'YACOOL_HISTORY_RECORD', drugId: 'paracetamol' });
  assert.equal(h1.ok, true);
  assert.deepEqual(h1.history, ['paracetamol']);

  const h2 = await controller.handleMessage({ type: 'YACOOL_HISTORY_CLEAR' });
  assert.equal(h2.ok, true);
  assert.deepEqual(h2.history, []);

  const consentRes = await controller.handleMessage({
    type: 'YACOOL_TELEMETRY_CONSENT_SET',
    consent: { enabled: true, prompted: true },
  });
  assert.equal(consentRes.ok, true);
  assert.deepEqual(await getTelemetryConsent(storage), { enabled: true, prompted: true });

  const foundRes = await controller.handleMessage({ type: 'YACOOL_TELEMETRY_RECORD_FOUND', drugId: 'senna' });
  assert.equal(foundRes.ok, true);
  assert.equal(foundRes.recorded, true);

  const missedRes = await controller.handleMessage({ type: 'YACOOL_TELEMETRY_RECORD_MISSED', query: 'ยาสมมติไม่มีในระบบ' });
  assert.equal(missedRes.ok, true);
  assert.equal(missedRes.result.recorded, true);

  const saved = await getTelemetryData(storage);
  assert.equal(saved.foundCounts.senna, 1);
  assert.equal(saved.missedQueries['ยาสมมติไม่มีในระบบ'], 1);

  const cleared = await controller.handleMessage({ type: 'YACOOL_TELEMETRY_CLEAR' });
  assert.equal(cleared.ok, true);
  assert.deepEqual(cleared.data.foundCounts, {});
  assert.deepEqual(cleared.data.missedQueries, {});
});
