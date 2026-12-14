/**
 * Yacool — privacy-first drug suggestion & opt-in search telemetry.
 *
 * Design guarantees:
 *  - Zero page URLs, zero page titles, zero user IDs, zero fine-grained timestamps.
 *  - Automatic collection (missedQueries + foundCounts) is OFF by default and
 *    only records when the user explicitly opts in (`consent.enabled === true`).
 *  - Manual drug suggestions ("เสนอเพิ่มยานี้") work regardless of opt-in status.
 *  - PII filter rejects URLs, emails, phone/ID digit runs (ASCII & Thai digits),
 *    multiline or long text.
 *  - Works 100% offline by default (queued in chrome.storage.local & exportable
 *    as JSON from Settings). Setting CONFIG.TELEMETRY.ENDPOINT_URL enables
 *    delta-only JSON POST delivery to Cloudflare Worker / Supabase / Apps Script
 *    so a stateless anonymous collector can sum incoming counts without
 *    double-counting prior batches.
 *
 * Expected POST JSON payload when ENDPOINT_URL is configured (deltas since last sync):
 * {
 *   "schema": "yacool-telemetry-v1",
 *   "kind": "suggestion" | "batch",
 *   "date": "YYYY-MM-DD",
 *   "suggestions": [{ "query": "ชื่อยา", "count": 1, "date": "YYYY-MM-DD", "source": "card" | "popup" }],
 *   "missedQueries": { "<normalized-query>": 3 },
 *   "foundCounts": { "<drug-id>": 12 }
 * }
 */
import { CONFIG } from './config.js';
import { normalize } from './search.js';
import { createBrowserStorage } from './user_state.js';

const EMAIL_RE = /\S+@\S+\.\S+/;
const URL_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|co\.th|ac\.th|go\.th|io|app|dev|me)\b)/i;
const DIGIT_RUN_RE = /(?:[0-9\u0E50-\u0E59][\s\-./]*){7,}/;
const DIGITS_ONLY_RE = /^[0-9\u0E50-\u0E59]+$/;

let writeChain = Promise.resolve();
function withWriteLock(fn) {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function emptyTelemetryState() {
  return {
    missedQueries: {},
    foundCounts: {},
    unsyncedMissed: {},
    unsyncedFound: {},
    suggestions: [],
    pendingCount: 0,
    lastSyncedDate: null,
  };
}

function copyCountMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  return { ...obj };
}

function normalizeTelemetryState(raw) {
  const base = emptyTelemetryState();
  if (!raw || typeof raw !== 'object') return base;
  base.missedQueries = copyCountMap(raw.missedQueries);
  base.foundCounts = copyCountMap(raw.foundCounts);
  base.unsyncedMissed = copyCountMap(raw.unsyncedMissed);
  base.unsyncedFound = copyCountMap(raw.unsyncedFound);
  if (Array.isArray(raw.suggestions)) {
    base.suggestions = raw.suggestions
      .filter((s) => s && typeof s.query === 'string' && s.query.trim())
      .map((s) => {
        const count = Number(s.count) || 1;
        const synced = Boolean(s.synced);
        const unsyncedCount = typeof s.unsyncedCount === 'number' ? s.unsyncedCount : (synced ? 0 : count);
        return { ...s, count, synced: unsyncedCount === 0, unsyncedCount };
      });
  }
  base.pendingCount = Number(raw.pendingCount) || 0;
  base.lastSyncedDate = typeof raw.lastSyncedDate === 'string' ? raw.lastSyncedDate : null;
  return base;
}

/**
 * Validate and sanitize a query before storing or transmitting.
 * Rejects PII-like patterns (URLs, emails, phone/national IDs in ASCII or Thai digits)
 * and long prose.
 *
 * @param {string} rawText
 * @param {object} [opts]
 * @returns {{ ok: true, term: string } | { ok: false, reason: string }}
 */
export function sanitizeQueryForTelemetry(rawText, opts = {}) {
  const maxLength = opts.maxLength ?? CONFIG.TELEMETRY.MAX_QUERY_LENGTH;
  const maxWords = opts.maxWords ?? CONFIG.TELEMETRY.MAX_WORDS;
  const raw = String(rawText ?? '').trim();

  if (!raw) return { ok: false, reason: 'empty' };
  if (/[\r\n]/.test(raw)) return { ok: false, reason: 'multiline' };
  if (raw.length > maxLength) return { ok: false, reason: 'too_long' };
  if (EMAIL_RE.test(raw)) return { ok: false, reason: 'pii_email' };
  if (URL_RE.test(raw)) return { ok: false, reason: 'pii_url' };
  if (DIGIT_RUN_RE.test(raw)) return { ok: false, reason: 'pii_digits' };

  const cleaned = normalize(raw);
  if (cleaned.length < 2) return { ok: false, reason: 'too_short' };
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > maxWords) return { ok: false, reason: 'too_many_words' };
  if (DIGITS_ONLY_RE.test(cleaned.replace(/ /g, ''))) return { ok: false, reason: 'digits_only' };

  return { ok: true, term: cleaned };
}

/**
 * Slightly more permissive sanitizer for explicit user-typed drug suggestions:
 * preserves display casing/hyphens while still blocking emails, URLs, and IDs.
 */
export function hasSuggestedTerm(data, rawQuery) {
  const key = normalize(rawQuery);
  if (!key || !Array.isArray(data?.suggestions)) return false;
  return data.suggestions.some((s) => s && normalize(s.query) === key);
}

export function sanitizeManualSuggestion(rawText) {
  const trimmed = String(rawText ?? '').replace(/\s+/g, ' ').trim();
  if (!trimmed || trimmed.length < 2) return { ok: false, reason: 'too_short' };
  if (trimmed.length > 80) return { ok: false, reason: 'too_long' };
  if (EMAIL_RE.test(trimmed)) return { ok: false, reason: 'pii_email' };
  if (URL_RE.test(trimmed)) return { ok: false, reason: 'pii_url' };
  if (DIGIT_RUN_RE.test(trimmed)) return { ok: false, reason: 'pii_digits' };
  if (DIGITS_ONLY_RE.test(trimmed.replace(/\s+/g, ''))) return { ok: false, reason: 'digits_only' };
  return { ok: true, term: trimmed };
}

const defaultStore = () => createBrowserStorage();

export async function getTelemetryConsent(store = defaultStore()) {
  const raw = await store.getConsent(CONFIG.TELEMETRY.CONSENT_KEY);
  return {
    enabled: Boolean(raw?.enabled),
    prompted: Boolean(raw?.prompted),
  };
}

export async function setTelemetryConsent({ enabled, prompted = true }, store = defaultStore()) {
  const next = { enabled: Boolean(enabled), prompted: Boolean(prompted) };
  await store.setConsent(CONFIG.TELEMETRY.CONSENT_KEY, next);
  return next;
}

export async function getTelemetryData(store = defaultStore()) {
  const raw = await store.getLocal(CONFIG.TELEMETRY.STORAGE_KEY);
  return normalizeTelemetryState(raw);
}

async function saveTelemetryData(data, store = defaultStore()) {
  await store.setLocal(CONFIG.TELEMETRY.STORAGE_KEY, data);
}

export async function clearTelemetryData(store = defaultStore()) {
  return withWriteLock(async () => {
    const empty = emptyTelemetryState();
    await saveTelemetryData(empty, store);
    return empty;
  });
}

/**
 * Record a matched drug lookup (only when opt-in consent is enabled).
 */
export async function recordFoundDrug(drugId, { store = defaultStore(), endpointUrl = CONFIG.TELEMETRY.ENDPOINT_URL, fetchImpl } = {}) {
  if (!drugId || typeof drugId !== 'string') return false;
  const consent = await getTelemetryConsent(store);
  if (!consent.enabled) return false;

  const shouldFlush = await withWriteLock(async () => {
    const data = await getTelemetryData(store);
    data.foundCounts[drugId] = (Number(data.foundCounts[drugId]) || 0) + 1;
    data.unsyncedFound[drugId] = (Number(data.unsyncedFound[drugId]) || 0) + 1;
    data.pendingCount += 1;
    await saveTelemetryData(data, store);
    return Boolean(endpointUrl && data.pendingCount >= CONFIG.TELEMETRY.SYNC_BATCH_THRESHOLD);
  });

  if (shouldFlush) {
    await flushTelemetry({ store, endpointUrl, fetchImpl });
  }
  return true;
}

/**
 * Record an unmatched search query (only when opt-in consent is enabled and
 * the query passes the PII filter).
 */
export async function recordMissedQuery(rawQuery, { store = defaultStore(), endpointUrl = CONFIG.TELEMETRY.ENDPOINT_URL, fetchImpl } = {}) {
  const consent = await getTelemetryConsent(store);
  if (!consent.enabled) return { recorded: false, reason: 'opt_out' };

  const check = sanitizeQueryForTelemetry(rawQuery);
  if (!check.ok) return { recorded: false, reason: check.reason };

  const shouldFlush = await withWriteLock(async () => {
    const data = await getTelemetryData(store);
    const keys = Object.keys(data.missedQueries);
    if (!(check.term in data.missedQueries) && keys.length >= CONFIG.TELEMETRY.MAX_MISSED_TERMS) {
      keys.sort((a, b) => (data.missedQueries[a] || 0) - (data.missedQueries[b] || 0));
      delete data.missedQueries[keys[0]];
      delete data.unsyncedMissed[keys[0]];
    }
    data.missedQueries[check.term] = (Number(data.missedQueries[check.term]) || 0) + 1;
    data.unsyncedMissed[check.term] = (Number(data.unsyncedMissed[check.term]) || 0) + 1;
    data.pendingCount += 1;
    await saveTelemetryData(data, store);
    return Boolean(endpointUrl && data.pendingCount >= CONFIG.TELEMETRY.SYNC_BATCH_THRESHOLD);
  });

  if (shouldFlush) {
    await flushTelemetry({ store, endpointUrl, fetchImpl });
  }
  return { recorded: true, term: check.term };
}

/**
 * Submit a user-initiated missing-drug suggestion ("เสนอเพิ่มยานี้").
 * Works regardless of automatic opt-in setting.
 */
export async function submitDrugSuggestion(
  rawQuery,
  { source = 'card', store = defaultStore(), endpointUrl = CONFIG.TELEMETRY.ENDPOINT_URL, fetchImpl } = {},
) {
  const check = sanitizeManualSuggestion(rawQuery);
  if (!check.ok) return { ok: false, reason: check.reason };

  await withWriteLock(async () => {
    const data = await getTelemetryData(store);
    const date = todayIsoDate();
    const normNew = normalize(check.term);
    const existing = data.suggestions.find((s) => normalize(s.query) === normNew);
    if (existing) {
      existing.count = (Number(existing.count) || 1) + 1;
      existing.unsyncedCount = (Number(existing.unsyncedCount) || 0) + 1;
      existing.date = date;
      existing.synced = false;
    } else {
      data.suggestions.unshift({
        query: check.term,
        count: 1,
        unsyncedCount: 1,
        date,
        source: source === 'popup' ? 'popup' : 'card',
        synced: false,
      });
      if (data.suggestions.length > CONFIG.TELEMETRY.MAX_SUGGESTIONS) {
        data.suggestions.length = CONFIG.TELEMETRY.MAX_SUGGESTIONS;
      }
    }
    await saveTelemetryData(data, store);
  });

  let synced = false;
  if (endpointUrl) {
    const res = await flushTelemetry({ store, endpointUrl, fetchImpl, kind: 'suggestion' });
    synced = res.synced;
  }
  return { ok: true, term: check.term, synced };
}

/**
 * Build a clean, deterministic JSON export payload for developers/pharmacists
 * showing cumulative local data stored on the device.
 */
export function buildExportPayload(data, { extensionVersion = CONFIG.VERSION } = {}) {
  const safe = normalizeTelemetryState(data);
  const sortCounts = (obj) =>
    Object.fromEntries(Object.entries(obj).sort(([, a], [, b]) => b - a));
  return {
    schema: 'yacool-telemetry-v1',
    exportedDate: todayIsoDate(),
    extensionVersion,
    missedQueries: sortCounts(safe.missedQueries),
    foundCounts: sortCounts(safe.foundCounts),
    suggestions: safe.suggestions.map(({ query, count, date, source }) => ({
      query,
      count: Number(count) || 1,
      date,
      source,
    })),
  };
}

/**
 * Telemetry facade for extension pages that are NOT the service worker (popup).
 *
 * Reads stay local; writes go through the service worker so there is exactly
 * one telemetry write chain for the extension (see createRemoteUserState).
 * Without `sendMessage` (standalone pages, Node tests) every call runs directly
 * against `store`.
 */
export function createTelemetryClient({ sendMessage, store } = {}) {
  const s = () => store ?? defaultStore();
  const direct = {
    getTelemetryConsent: () => getTelemetryConsent(s()),
    getTelemetryData: () => getTelemetryData(s()),
    setTelemetryConsent: (consent) => setTelemetryConsent(consent, s()),
    clearTelemetryData: () => clearTelemetryData(s()),
    recordFoundDrug: (drugId) => recordFoundDrug(drugId, { store: s() }),
    recordMissedQuery: (query) => recordMissedQuery(query, { store: s() }),
    submitDrugSuggestion: (query, opts = {}) => submitDrugSuggestion(query, { ...opts, store: s() }),
    buildExportPayload,
  };
  if (typeof sendMessage !== 'function') return direct;

  const M = CONFIG.MESSAGES;
  const send = async (message) => {
    const res = await sendMessage(message);
    if (!res || typeof res !== 'object') throw new Error(`[Yacool] ${message.type} failed`);
    return res;
  };

  return {
    ...direct,
    async setTelemetryConsent(consent) {
      return (await send({ type: M.TELEMETRY_CONSENT_SET, consent })).consent;
    },
    async clearTelemetryData() {
      return normalizeTelemetryState((await send({ type: M.TELEMETRY_CLEAR })).data);
    },
    async recordFoundDrug(drugId) {
      return Boolean((await send({ type: M.TELEMETRY_RECORD_FOUND, drugId })).recorded);
    },
    async recordMissedQuery(query) {
      return (await send({ type: M.TELEMETRY_RECORD_MISSED, query })).result;
    },
    async submitDrugSuggestion(query, { source = 'popup' } = {}) {
      return send({ type: M.SUGGEST_DRUG, query, source });
    },
  };
}

/**
 * Send unsynced deltas (suggestions + opt-in counts) to ENDPOINT_URL.
 * Safe no-op when ENDPOINT_URL is empty. Keeps cumulative totals intact for
 * local viewing/export while zeroing unsynced deltas upon HTTP 2xx so repeated
 * syncs never double-count.
 */
export async function flushTelemetry({
  store = defaultStore(),
  endpointUrl = CONFIG.TELEMETRY.ENDPOINT_URL,
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  kind = 'batch',
} = {}) {
  if (!endpointUrl || !fetchImpl) return { synced: false, reason: 'no_endpoint' };
  return withWriteLock(async () => {
    const [consent, data] = await Promise.all([getTelemetryConsent(store), getTelemetryData(store)]);
    const unsyncedSuggestions = data.suggestions.filter((s) => (Number(s.unsyncedCount) || 0) > 0);
    const missedDelta = consent.enabled ? data.unsyncedMissed : {};
    const foundDelta = consent.enabled ? data.unsyncedFound : {};
    const hasStats = Object.keys(missedDelta).length > 0 || Object.keys(foundDelta).length > 0;
    if (unsyncedSuggestions.length === 0 && !hasStats) return { synced: true, reason: 'empty' };

    const payload = {
      schema: 'yacool-telemetry-v1',
      kind,
      date: todayIsoDate(),
      suggestions: unsyncedSuggestions.map(({ query, unsyncedCount, date, source }) => ({
        query,
        count: Number(unsyncedCount) || 1,
        date,
        source,
      })),
      missedQueries: missedDelta,
      foundCounts: foundDelta,
    };

    try {
      // Use text/plain so browsers treat POST as a CORS simple request
      // (works with Google Apps Script Web Apps from both Extension & PWA
      // without triggering an OPTIONS preflight or extra host_permissions).
      const response = await fetchImpl(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
      if (!response?.ok) return { synced: false, reason: `http_${response?.status ?? 'err'}` };

      data.suggestions = data.suggestions.map((s) => ({ ...s, synced: true, unsyncedCount: 0 }));
      if (consent.enabled) {
        data.unsyncedMissed = {};
        data.unsyncedFound = {};
        data.pendingCount = 0;
      }
      data.lastSyncedDate = todayIsoDate();
      await saveTelemetryData(data, store);
      return { synced: true };
    } catch {
      return { synced: false, reason: 'network_error' };
    }
  });
}
