/**
 * Yacool Telemetry & Missing-Drug Suggestion Collector (Google Apps Script)
 *
 * Schema: yacool-telemetry-v1
 * Receives anonymous delta-only JSON payloads via CORS-safe `text/plain` POST
 * from the Yacool Chrome/Edge Extension and Mobile PWA, deduplicates rows, and
 * accumulates counts into 3 tabs inside the bound Google Sheet:
 *   - Suggestions    (query | count | last_date | source)
 *   - MissedQueries  (term  | count | last_date)
 *   - FoundCounts    (drug_id | count | last_date)
 *
 * Zero URLs, zero user IDs, zero IP addresses stored.
 */

const MAX_BODY_BYTES = 32768;
const MAX_ITEMS_PER_BATCH = 200;
const EMAIL_RE = /\S+@\S+\.\S+/;
const URL_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|co\.th|ac\.th|go\.th|io|app|dev|me)\b)/i;
const DIGIT_RUN_RE = /(?:[0-9\u0E50-\u0E59][\s\-./]*){7,}/;
const DRUG_ID_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isSafeTerm(str, maxLen) {
  if (typeof str !== 'string') return false;
  const s = str.replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > maxLen) return false;
  if (EMAIL_RE.test(s) || URL_RE.test(s) || DIGIT_RUN_RE.test(s)) return false;
  return true;
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertCountRows(sheet, incomingMap, dateStr, sourceMap) {
  const keys = Object.keys(incomingMap);
  if (keys.length === 0) return;

  const lastRow = sheet.getLastRow();
  const existingIndex = {};
  if (lastRow > 1) {
    const existingKeys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < existingKeys.length; i++) {
      const k = String(existingKeys[i][0] || '').trim().toLowerCase();
      if (k) existingIndex[k] = i + 2;
    }
  }

  const newRows = [];
  for (let i = 0; i < keys.length; i++) {
    const rawKey = keys[i];
    const delta = Math.max(1, Math.min(1000, Math.trunc(Number(incomingMap[rawKey]) || 1)));
    const lookup = rawKey.trim().toLowerCase();
    const rowNum = existingIndex[lookup];
    if (rowNum) {
      const prevCount = Number(sheet.getRange(rowNum, 2).getValue()) || 0;
      sheet.getRange(rowNum, 2, 1, 2).setValues([[prevCount + delta, dateStr]]);
    } else if (sourceMap) {
      newRows.push([rawKey, delta, dateStr, sourceMap[rawKey] || 'card']);
    } else {
      newRows.push([rawKey, delta, dateStr]);
    }
  }

  if (newRows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
  }
}

function doGet() {
  return jsonResponse({ ok: true, service: 'yacool-telemetry-v1' });
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw || raw.length > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: 'invalid_size' });
    }

    const payload = JSON.parse(raw);
    if (!payload || payload.schema !== 'yacool-telemetry-v1') {
      return jsonResponse({ ok: false, error: 'invalid_schema' });
    }

    const dateStr = typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date)
      ? payload.date
      : Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) {
      return jsonResponse({ ok: false, error: 'busy' });
    }

    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();

      // 1. Manual drug suggestions
      if (Array.isArray(payload.suggestions) && payload.suggestions.length > 0) {
        const sheet = getOrCreateSheet(ss, 'Suggestions', ['query', 'count', 'last_date', 'source']);
        const counts = {};
        const sources = {};
        for (let i = 0; i < Math.min(payload.suggestions.length, MAX_ITEMS_PER_BATCH); i++) {
          const item = payload.suggestions[i];
          if (!item || !isSafeTerm(item.query, 80)) continue;
          const q = item.query.replace(/\s+/g, ' ').trim();
          const c = Math.max(1, Math.min(100, Math.trunc(Number(item.count) || 1)));
          counts[q] = (counts[q] || 0) + c;
          sources[q] = item.source === 'popup' ? 'popup' : 'card';
        }
        upsertCountRows(sheet, counts, dateStr, sources);
      }

      // 2. Opt-in missed queries
      if (payload.missedQueries && typeof payload.missedQueries === 'object') {
        const sheet = getOrCreateSheet(ss, 'MissedQueries', ['term', 'count', 'last_date']);
        const counts = {};
        const entries = Object.entries(payload.missedQueries).slice(0, MAX_ITEMS_PER_BATCH);
        for (let i = 0; i < entries.length; i++) {
          const term = entries[i][0];
          const count = entries[i][1];
          if (!isSafeTerm(term, 60)) continue;
          counts[term.trim()] = Math.max(1, Math.min(1000, Math.trunc(Number(count) || 1)));
        }
        upsertCountRows(sheet, counts, dateStr, null);
      }

      // 3. Opt-in matched drug counts
      if (payload.foundCounts && typeof payload.foundCounts === 'object') {
        const sheet = getOrCreateSheet(ss, 'FoundCounts', ['drug_id', 'count', 'last_date']);
        const counts = {};
        const entries = Object.entries(payload.foundCounts).slice(0, MAX_ITEMS_PER_BATCH);
        for (let i = 0; i < entries.length; i++) {
          const id = entries[i][0];
          const count = entries[i][1];
          if (!DRUG_ID_RE.test(id)) continue;
          counts[id] = Math.max(1, Math.min(1000, Math.trunc(Number(count) || 1)));
        }
        upsertCountRows(sheet, counts, dateStr, null);
      }
    } finally {
      lock.releaseLock();
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'server_error' });
  }
}
