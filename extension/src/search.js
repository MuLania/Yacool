/**
 * Yacool — search logic.
 *
 * Pure functions (no chrome.* APIs) so they can be unit-tested with Node.
 *
 * Matching rules, strongest first:
 *   exact    the whole selection equals a keyword            (keywords + exact_keywords + names)
 *   contains the selection contains a keyword                (keywords + names only)
 *   partial  the selection is part of a keyword (e.g. "พาราเซต") — shown as "possibly related"
 * Comparison ignores case, all whitespace, common punctuation and zero-width
 * characters, and folds Thai digits and the decomposed SARA AM.
 */

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const PUNCTUATION = /[\u2018\u2019\u201C\u201D"'`´()[\]{}<>«»,.;:!?|\\/_*~^+=#@$%&-]+/g;
const THAI_DIGITS = /[\u0E50-\u0E59]/g;
// NIKHAHIT + SARA AA (often produced by PDF copy) -> SARA AM
const DECOMPOSED_SARA_AM = /\u0E4D\u0E32/g;

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(DECOMPOSED_SARA_AM, '\u0E33')
    .replace(THAI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0e50))
    .toLowerCase()
    .replace(PUNCTUATION, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalised text with every space removed — used as the comparison key. */
export function compact(text) {
  return normalize(text).replace(/ /g, '');
}

const SCORE = { exact: 1000, contains: 500, partial: 100 };

/**
 * Build a reusable index from normalised database entries.
 * @param {Array<object>} entries
 */
export function buildIndex(entries) {
  const index = [];
  entries.forEach((entry, position) => {
    const seen = new Set();
    const add = (text, mode) => {
      const key = compact(text);
      if (!key || seen.has(key + mode)) return;
      seen.add(key + mode);
      index.push({ key, mode, position, entry });
    };
    const nameMode = entry.type === 'term' ? 'exact' : 'contain';
    [entry.thai_name, entry.generic_name].forEach((k) => add(k, nameMode));
    (entry.keywords ?? []).forEach((k) => add(k, 'contain'));
    (entry.exact_keywords ?? []).forEach((k) => add(k, 'exact'));
  });
  return index;
}

/**
 * @param {string} query   raw selected text
 * @param {Array} index    result of buildIndex
 * @param {object} options { maxQueryLength, minContainLength, minPartialLength, maxResults }
 * @returns {{ query: string, results: Array<{ entry, matchType, matchedKeyword, score }> }}
 */
export function search(query, index, options = {}) {
  const {
    maxQueryLength = 200,
    minContainLength = 3,
    minPartialLength = 4,
    maxResults = 5,
  } = options;

  const cleanQuery = normalize(String(query ?? '').slice(0, maxQueryLength));
  const q = cleanQuery.replace(/ /g, '');
  if (!q) return { query: cleanQuery, results: [] };

  const best = new Map(); // entry.id -> match
  for (const item of index) {
    let matchType = null;
    let score = 0;
    if (q === item.key) {
      matchType = 'exact';
      score = SCORE.exact + item.key.length;
    } else if (item.mode === 'contain' && item.key.length >= minContainLength && q.includes(item.key)) {
      matchType = 'contains';
      score = SCORE.contains + item.key.length;
    } else if (item.mode === 'contain' && q.length >= minPartialLength && item.key.startsWith(q)) {
      matchType = 'partial';
      score = SCORE.partial + q.length;
    }
    if (!matchType) continue;

    const previous = best.get(item.entry.id);
    if (!previous || score > previous.score) {
      best.set(item.entry.id, {
        entry: item.entry,
        matchType,
        matchedKeyword: item.key,
        score,
        position: item.position,
      });
    }
  }

  // Only keep the strongest tier: exact beats contains beats partial
  // (e.g. "ยาน้ำพาราเซตามอล" shows only the syrup, not every paracetamol).
  let results = [...best.values()];
  const tier = ['exact', 'contains', 'partial'].find((type) => results.some((r) => r.matchType === type));
  results = results.filter((r) => r.matchType === tier);
  // Within "contains", if one match's keyword strictly contains another's
  // (e.g. "พาราเซตามอล500" > "พาราเซตามอล"), drop the less-specific ones.
  if (tier === 'contains' && results.length > 1) {
    results = results.filter(
      (r) => !results.some((other) => other !== r && other.matchedKeyword.length > r.matchedKeyword.length && other.matchedKeyword.includes(r.matchedKeyword)),
    );
  }
  results.sort((a, b) => b.score - a.score || a.position - b.position);

  return {
    query: cleanQuery,
    results: results.slice(0, maxResults).map(({ position, ...rest }) => rest),
  };
}
