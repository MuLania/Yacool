// Direct unit tests for DrugCatalog (normalization, caching, lookup payloads,
// fallback/error payloads, and text formatting).
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PAYLOAD_VERSION,
  createCatalog,
  loadCatalog,
  invalidateCatalog,
  buildSections,
  formatResultText,
  buildErrorPayload,
  buildFallbackPayload,
} from '../extension/src/catalog.js';

const EXT = new URL('../extension/', import.meta.url);
const rawDb = JSON.parse(await readFile(new URL('data/drugs_database.json', EXT), 'utf8'));
const messages = JSON.parse(await readFile(new URL('_locales/th/messages.json', EXT), 'utf8'));
const getMessage = (key) => messages[key]?.message ?? '';

test('createCatalog indexes entries, supports getById, and applies CONFIG.SEARCH defaults', () => {
  const catalog = createCatalog(rawDb);
  const para = catalog.getById('paracetamol');
  assert.ok(para);
  assert.equal(catalog.getById('does-not-exist'), null);
  assert.ok(catalog.sources.length >= 3);
  const paraSources = catalog.getSources(para.references);
  assert.ok(paraSources.length >= 1 && paraSources[0].name);
  const payload = catalog.lookupPayload({ selectionText: 'พาราเซตามอล', getMessage });
  assert.ok(Array.isArray(payload.results[0].references) && payload.results[0].references.length >= 1);

  const defaultRes = catalog.search('ปวดหัว');
  assert.equal(defaultRes.matchMode, 'symptom');
  assert.ok(defaultRes.results.length <= 5);

  const expandedRes = catalog.search('ปวดหัว', { maxResults: 30 });
  assert.ok(expandedRes.results.length >= defaultRes.results.length);
});

test('buildFallbackPayload and buildErrorPayload always include ui settings and strings', () => {
  const fallback = buildFallbackPayload({ getMessage });
  assert.equal(fallback.payloadVersion, PAYLOAD_VERSION);
  assert.deepEqual(fallback.results, []);
  assert.equal(fallback.ui.prefKey, 'yacoolPrefs');
  assert.equal(fallback.ui.uiThemeKey, 'yacoolUiTheme');
  assert.equal(fallback.strings.lblSpeak, 'ฟังเสียง');

  const errPayload = buildErrorPayload({
    selectionText: ' พารา ',
    error: new Error('boom'),
    cssText: '.yc-card{}',
    getMessage,
  });
  assert.equal(errPayload.query, 'พารา');
  assert.equal(errPayload.error, 'boom');
  assert.equal(errPayload.cssText, '.yc-card{}');
  assert.equal(errPayload.ui.defaultTheme, 'default');
});

test('formatResultText renders title, subtitle, sections, and subsections cleanly', () => {
  const catalog = createCatalog(rawDb);
  const senna = catalog.getById('senna');
  const sections = buildSections(senna, getMessage);
  const text = formatResultText(senna.thai_name, senna.generic_name, sections);
  assert.ok(text.includes(senna.thai_name));
  assert.ok(text.includes('[สรรพคุณ]'));
  assert.ok(text.includes('เมื่อลืมยา:'));
});

test('loadCatalog caches a single catalog instance until invalidateCatalog is called', async () => {
  invalidateCatalog();
  let fetchCalls = 0;
  const fakeFetch = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200, json: async () => rawDb };
  };

  const first = await loadCatalog({ fetchImpl: fakeFetch, url: 'mock://db.json' });
  const second = await loadCatalog({ fetchImpl: fakeFetch, url: 'mock://db.json' });
  assert.equal(first, second);
  assert.equal(fetchCalls, 1);

  invalidateCatalog();
  const third = await loadCatalog({ fetchImpl: fakeFetch, url: 'mock://db.json' });
  assert.notEqual(third, first);
  assert.equal(fetchCalls, 2);
  invalidateCatalog();
});
