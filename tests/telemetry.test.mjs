// Unit tests for telemetry PII filtering, opt-in consent, manual suggestions,
// JSON export, and configurable endpoint sync.
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeQueryForTelemetry,
  sanitizeManualSuggestion,
  hasSuggestedTerm,
  getTelemetryConsent,
  setTelemetryConsent,
  getTelemetryData,
  clearTelemetryData,
  recordFoundDrug,
  recordMissedQuery,
  submitDrugSuggestion,
  buildExportPayload,
  flushTelemetry,
} from '../extension/src/telemetry.js';

function memoryStore() {
  const local = new Map();
  const consent = new Map();
  return {
    async getLocal(k) { return local.get(k) ?? null; },
    async setLocal(k, v) { local.set(k, structuredClone(v)); },
    async getConsent(k) { return consent.get(k) ?? null; },
    async setConsent(k, v) { consent.set(k, structuredClone(v)); },
  };
}

test('sanitizeQueryForTelemetry rejects PII and long prose, accepts drug names', () => {
  assert.equal(sanitizeQueryForTelemetry('วิตามินซี 500 มก.').ok, true);
  assert.equal(sanitizeQueryForTelemetry('Augmentin 1g').ok, true);
  assert.equal(sanitizeQueryForTelemetry('a').reason, 'too_short');
  assert.equal(sanitizeQueryForTelemetry('user@example.com').reason, 'pii_email');
  assert.equal(sanitizeQueryForTelemetry('https://example.com/drug').reason, 'pii_url');
  assert.equal(sanitizeQueryForTelemetry('081-234-5678').reason, 'pii_digits');
  assert.equal(sanitizeQueryForTelemetry('โทร ๐๘๑-๒๓๔-๕๖๗๘').reason, 'pii_digits');
  assert.equal(sanitizeQueryForTelemetry('1-1004-00123-45-6').reason, 'pii_digits');
  assert.equal(sanitizeManualSuggestion('โทร ๐๘๑-๒๓๔-๕๖๗๘').reason, 'pii_digits');
  assert.equal(sanitizeQueryForTelemetry('บรรทัดหนึ่ง\nบรรทัดสอง').reason, 'multiline');
  assert.equal(sanitizeQueryForTelemetry('คำ หนึ่ง สอง สาม สี่ ห้า เจ็ด แปด').reason, 'too_many_words');
  assert.equal(sanitizeQueryForTelemetry('12345').reason, 'digits_only');
});

test('opt-in consent defaults to disabled and blocks automatic recording', async () => {
  const store = memoryStore();
  const initial = await getTelemetryConsent(store);
  assert.deepEqual(initial, { enabled: false, prompted: false });

  assert.equal(await recordFoundDrug('paracetamol', { store }), false);
  assert.deepEqual(await recordMissedQuery('วิตามินซี', { store }), { recorded: false, reason: 'opt_out' });

  const data = await getTelemetryData(store);
  assert.deepEqual(data.foundCounts, {});
  assert.deepEqual(data.missedQueries, {});
});

test('when opted in, records PII-filtered missed queries and matched drug counts', async () => {
  const store = memoryStore();
  await setTelemetryConsent({ enabled: true, prompted: true }, store);

  await recordFoundDrug('paracetamol', { store });
  await recordFoundDrug('paracetamol', { store });
  await recordFoundDrug('senna', { store });
  await recordMissedQuery('วิตามินซี 500', { store });
  await recordMissedQuery('  วิตามินซี 500 ', { store });
  const blocked = await recordMissedQuery('โทร 089-123-4567', { store });
  assert.equal(blocked.recorded, false);

  const data = await getTelemetryData(store);
  assert.deepEqual(data.foundCounts, { paracetamol: 2, senna: 1 });
  assert.deepEqual(data.missedQueries, { 'วิตามินซี 500': 2 });

  const exported = buildExportPayload(data, { extensionVersion: '0.1.0' });
  assert.equal(exported.schema, 'yacool-telemetry-v1');
  assert.deepEqual(Object.keys(exported.foundCounts), ['paracetamol', 'senna']);
  assert.deepEqual(exported.missedQueries, { 'วิตามินซี 500': 2 });

  await clearTelemetryData(store);
  const cleared = await getTelemetryData(store);
  assert.deepEqual(cleared.foundCounts, {});
  assert.deepEqual(cleared.missedQueries, {});
});

test('manual drug suggestion works even when opted out, deduplicates, and syncs when endpoint configured', async () => {
  const store = memoryStore();
  assert.equal(sanitizeManualSuggestion('test@example.com').ok, false);

  const first = await submitDrugSuggestion('วิตามินซี 500 มก.', { source: 'card', store });
  assert.equal(first.ok, true);
  assert.equal(first.synced, false);

  const dup = await submitDrugSuggestion('วิตามินซี 500 มก.', { source: 'popup', store });
  assert.equal(dup.ok, true);

  let data = await getTelemetryData(store);
  assert.equal(data.suggestions.length, 1);
  assert.equal(data.suggestions[0].count, 2);
  assert.equal(data.suggestions[0].synced, false);

  // Sync to mock endpoint
  const posted = [];
  const mockFetch = async (url, init) => {
    posted.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return { ok: true, status: 200 };
  };
  const syncRes = await flushTelemetry({ store, endpointUrl: 'https://example.invalid/telemetry', fetchImpl: mockFetch });
  assert.equal(syncRes.synced, true);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].headers['Content-Type'], 'text/plain;charset=utf-8', 'uses CORS-safe simple Content-Type');
  assert.equal(posted[0].body.suggestions.length, 1);
  assert.deepEqual(posted[0].body.missedQueries, {}, 'opted-out user does not transmit automatic stats');

  data = await getTelemetryData(store);
  assert.equal(data.suggestions[0].synced, true);
});

test('concurrent writes do not lose counts and flushTelemetry sends deltas without double-counting', async () => {
  const store = memoryStore();
  await setTelemetryConsent({ enabled: true, prompted: true }, store);

  await Promise.all([
    recordFoundDrug('paracetamol', { store }),
    recordFoundDrug('paracetamol', { store }),
    recordFoundDrug('senna', { store }),
    recordMissedQuery('วิตามินซี', { store }),
    submitDrugSuggestion('ซิงค์ 15 มก.', { source: 'popup', store }),
  ]);

  const posted = [];
  const mockFetch = async (_url, init) => {
    posted.push(JSON.parse(init.body));
    return { ok: true, status: 200 };
  };

  // Batch 1 sends initial counts
  await flushTelemetry({ store, endpointUrl: 'https://example.invalid/telemetry', fetchImpl: mockFetch });
  assert.equal(posted.length, 1);
  assert.deepEqual(posted[0].foundCounts, { paracetamol: 2, senna: 1 });
  assert.deepEqual(posted[0].missedQueries, { วิตามินซี: 1 });
  assert.equal(posted[0].suggestions[0].count, 1);

  // One more lookup + one duplicate suggestion -> Batch 2 must send ONLY the new delta (1, not 3!)
  await recordFoundDrug('paracetamol', { store });
  await submitDrugSuggestion('ซิงค์ 15 มก.', { source: 'card', store });
  await flushTelemetry({ store, endpointUrl: 'https://example.invalid/telemetry', fetchImpl: mockFetch });
  assert.equal(posted.length, 2);
  assert.deepEqual(posted[1].foundCounts, { paracetamol: 1 });
  assert.deepEqual(posted[1].missedQueries, {});
  assert.equal(posted[1].suggestions[0].count, 1);

  // Meanwhile, local export preserves full cumulative totals on the user's device
  const cumulative = buildExportPayload(await getTelemetryData(store));
  assert.deepEqual(cumulative.foundCounts, { paracetamol: 3, senna: 1 });
  assert.equal(cumulative.suggestions[0].count, 2);
  assert.equal(hasSuggestedTerm(await getTelemetryData(store), '  ซิงค์ 15 มก. '), true);
  assert.equal(hasSuggestedTerm(await getTelemetryData(store), 'ยาอื่น'), false);
});
