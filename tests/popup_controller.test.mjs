// Unit tests for PopupController (in-process over real DrugCatalog + memory UserState).
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCatalog } from '../extension/src/catalog.js';
import { createMemoryStorage, createUserState } from '../extension/src/user_state.js';
import {
  getTelemetryConsent,
  setTelemetryConsent,
  getTelemetryData,
  clearTelemetryData,
  recordFoundDrug,
  recordMissedQuery,
  submitDrugSuggestion,
  buildExportPayload,
} from '../extension/src/telemetry.js';
import { createPopupController } from '../extension/src/popup_controller.js';

const EXT = new URL('../extension/', import.meta.url);
const rawDb = JSON.parse(await readFile(new URL('data/drugs_database.json', EXT), 'utf8'));
const catalog = createCatalog(rawDb);

function createTestPopup() {
  const storage = createMemoryStorage();
  const userState = createUserState(storage);
  const events = [];
  const scheduled = [];

  const controller = createPopupController({
    loadCatalog: async () => catalog,
    userState,
    telemetry: {
      getTelemetryConsent: () => getTelemetryConsent(storage),
      setTelemetryConsent: (opts) => setTelemetryConsent(opts, storage),
      getTelemetryData: () => getTelemetryData(storage),
      clearTelemetryData: () => clearTelemetryData(storage),
      recordFoundDrug: (id) => recordFoundDrug(id, { store: storage }),
      recordMissedQuery: (q) => recordMissedQuery(q, { store: storage }),
      submitDrugSuggestion: (q, opts) => submitDrugSuggestion(q, { ...opts, store: storage }),
      buildExportPayload,
    },
    timers: {
      setTimeout: (fn) => {
        const token = { fn, cleared: false };
        scheduled.push(token);
        return token;
      },
      clearTimeout: (token) => {
        if (token) token.cleared = true;
      },
    },
    onStateChange: (patch) => events.push(patch),
  });

  return { controller, storage, userState, events, scheduled };
}

test('PopupController initializes catalog/user state and reacts to live sync updates', async () => {
  const { controller, userState, events } = createTestPopup();
  const initial = await controller.init();
  assert.ok(initial.catalog.entries.length > 500);
  assert.equal(initial.uiTheme, 'liquid-glass');

  // External change (e.g. from on-page card) flows through UserState subscription.
  await userState.toggleBookmark('paracetamol');
  await userState.setUiTheme('classic');
  assert.equal(controller.state.bookmarks.has('paracetamol'), true);
  assert.equal(controller.state.uiTheme, 'classic');
  assert.ok(events.some((e) => Array.isArray(e.bookmarks)));
  assert.ok(events.some((e) => e.uiTheme === 'classic'));
  controller.dispose();
});

test('PopupController filters by symptom and category and keeps suggest box visible for missing drugs', async () => {
  const { controller } = createTestPopup();
  await controller.init();

  const headache = controller.search('ปวดหัว');
  assert.equal(headache.isSymptomMode, true);
  assert.equal(headache.items[0].id, 'paracetamol');
  assert.equal(headache.showSuggestBox, false);

  const catId = catalog.categories.at(-1).id;
  assert.equal(controller.setCategory(catId), catId);
  assert.equal(controller.state.activeCat, catId);
  const missing = controller.search('ยาสมมติไม่มีในระบบ');
  assert.equal(missing.items.length, 0);
  assert.equal(missing.showSuggestBox, true);
  assert.equal(controller.setCategory(''), 'all');
  controller.dispose();
});

test('PopupController emits onStateChange once per write without duplicating storage echo', async () => {
  const { controller, events } = createTestPopup();
  await controller.init();
  events.length = 0;

  await controller.updatePrefs({ fontStep: 3 });
  const prefEvents = events.filter((e) => e.prefs);
  assert.equal(prefEvents.length, 1);
  assert.equal(prefEvents[0].prefs.fontStep, 3);

  events.length = 0;
  await controller.toggleBookmark('paracetamol');
  const bmEvents = events.filter((e) => e.bookmarks);
  assert.equal(bmEvents.length, 1);
  assert.deepEqual(bmEvents[0].bookmarks, ['paracetamol']);
  controller.dispose();
});

test('PopupController debounces missed queries, records detail views, and manages telemetry lifecycle', async () => {
  const { controller, scheduled } = createTestPopup();
  await controller.init();
  await controller.setConsent(true, true);

  // Debounced search -> not recorded until timer fires.
  controller.search('ยาสมมติไม่มีในระบบ');
  assert.equal(scheduled.length, 1);
  await scheduled[0].fn();
  assert.equal(controller.getTelemetrySummary().missedCount, 1);

  // Immediate commit of same query is deduplicated.
  controller.search('ยาสมมติไม่มีในระบบ', { commitMissed: true });
  assert.equal(controller.getTelemetrySummary().missedCount, 1);

  // Open detail records history + found drug count.
  const entry = await controller.openDetail('paracetamol');
  assert.equal(entry.id, 'paracetamol');
  assert.deepEqual(controller.state.history, ['paracetamol']);
  assert.equal(controller.getTelemetrySummary().foundTotal, 1);

  // Submit suggestion + export + clear.
  assert.equal(controller.hasSuggested('วิตามินซี 500 มก.'), false);
  const res = await controller.submitSuggestion('วิตามินซี 500 มก.');
  assert.equal(res.ok, true);
  assert.equal(controller.hasSuggested('  วิตามินซี 500 มก. '), true);
  assert.equal(controller.getTelemetrySummary().suggestedCount, 1);

  const exported = controller.buildTelemetryExport('1.0.0');
  assert.equal(exported.extensionVersion, '1.0.0');
  assert.equal(exported.suggestions[0].query, 'วิตามินซี 500 มก.');

  await controller.clearTelemetry();
  assert.equal(controller.getTelemetrySummary().hasAny, false);
  controller.dispose();
});
