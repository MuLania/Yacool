/**
 * Yacool — deep drug catalog module.
 *
 * Consolidates database normalization, single-cache loading, index & byId
 * lookup, search defaults, section formatting, and card/fallback payload
 * assembly behind one coherent interface.
 */
import { CONFIG } from './config.js';
import { buildIndex, search as searchIndex } from './search.js';

export const PAYLOAD_VERSION = 1;

const DEFAULT_SEARCH_OPTIONS = Object.freeze({
  maxQueryLength: CONFIG.SEARCH.MAX_QUERY_LENGTH,
  minContainLength: CONFIG.SEARCH.MIN_CONTAIN_LENGTH,
  minPartialLength: CONFIG.SEARCH.MIN_PARTIAL_LENGTH,
  minSymptomContainLength: CONFIG.SEARCH.MIN_SYMPTOM_CONTAIN_LENGTH,
  maxResults: CONFIG.SEARCH.MAX_RESULTS,
});

let cachedCatalog = null;

function toList(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.filter((v) => typeof v === 'string' && v.trim() !== '');
  if (typeof value === 'string' && value.trim() !== '') return [value];
  return [];
}

function collectStrings(getMessage) {
  const strings = {};
  for (const key of CONFIG.UI_STRING_KEYS) strings[key] = getMessage(key) || key;
  return strings;
}

function uiSettings() {
  return {
    fontScales: CONFIG.UI.FONT_SCALES,
    defaultFontStep: CONFIG.UI.DEFAULT_FONT_STEP,
    fonts: CONFIG.UI.FONTS,
    defaultFont: CONFIG.UI.DEFAULT_FONT,
    themes: CONFIG.UI.THEMES,
    themeMeta: CONFIG.UI.THEME_META,
    defaultTheme: CONFIG.UI.DEFAULT_THEME,
    tagKeys: CONFIG.UI.TAG_KEYS,
    uiThemes: CONFIG.UI.UI_THEMES,
    defaultUiTheme: CONFIG.UI.DEFAULT_UI_THEME,
    uiThemeKey: CONFIG.UI.UI_THEME_KEY,
    minCardWidth: CONFIG.UI.MIN_CARD_WIDTH,
    maxCardWidth: CONFIG.UI.MAX_CARD_WIDTH,
    minCardHeight: CONFIG.UI.MIN_CARD_HEIGHT,
    ttsLang: CONFIG.UI.TTS_LANG,
    ttsRate: CONFIG.UI.TTS_RATE,
    prefKey: CONFIG.UI.PREF_KEY,
    bookmarksKey: CONFIG.UI.BOOKMARKS_KEY,
  };
}

export function normalizeDatabase(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Database is not an object');

  const major = Number(String(raw.schema_version ?? '').split('.')[0]);
  if (!CONFIG.DATABASE.SUPPORTED_SCHEMA_MAJOR.includes(major)) {
    throw new Error(`Unsupported database schema_version "${raw.schema_version}"`);
  }

  // Schema 1.0 uses "entries"; accept the older working name "drugs" too.
  const rawEntries = Array.isArray(raw.entries) ? raw.entries : Array.isArray(raw.drugs) ? raw.drugs : [];

  const entries = rawEntries
    .filter((e) => e && typeof e.id === 'string' && typeof e.thai_name === 'string')
    .map((e) => {
      const entry = { ...e, type: e.type ?? 'drug', route: e.route ?? (e.type === 'term' ? 'other' : 'oral') };
      for (const field of CONFIG.DATABASE.LIST_FIELDS) entry[field] = toList(e[field]);
      return entry;
    });

  return {
    meta: {
      schemaVersion: raw.schema_version,
      databaseVersion: raw.database_version ?? '',
      lastUpdated: raw.last_updated ?? '',
      status: raw.status ?? 'published',
    },
    sources: Array.isArray(raw.sources)
      ? raw.sources.filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
      : [],
    categories: Array.isArray(raw.categories) ? raw.categories : [],
    entries,
  };
}

export function buildSections(entry, getMessage) {
  return CONFIG.SECTIONS.map((section) => {
    const items = entry[section.key] ?? [];
    const subSections = (section.subSections ?? [])
      .map((sub) => {
        const subItems = entry[sub.key] ?? [];
        if (subItems.length === 0) return null;
        return { key: sub.key, label: getMessage(sub.labelKey) || sub.labelKey, icon: sub.icon, items: subItems };
      })
      .filter(Boolean);
    if (items.length === 0 && subSections.length === 0) return null;
    const labelKey = section.labelByRoute?.[entry.route] ?? section.labelKey;
    return {
      key: section.key,
      label: getMessage(labelKey) || labelKey,
      icon: section.icon,
      tone: section.tone,
      items,
      subSections,
    };
  }).filter(Boolean);
}

export function formatResultText(title, subtitle, sections) {
  const lines = [title, subtitle].filter(Boolean);
  for (const sec of sections || []) {
    lines.push('', `[${sec.label}]`, ...(sec.items || []).map((x) => `• ${x}`));
    for (const sub of sec.subSections || []) {
      lines.push(`${sub.label}:`, ...(sub.items || []).map((x) => `• ${x}`));
    }
  }
  return lines.join('\n');
}

function toCardResult({ entry, matchType }, getMessage, getSources) {
  const sections = buildSections(entry, getMessage);
  const subtitle = entry.generic_name ?? '';
  return {
    id: entry.id,
    title: entry.thai_name,
    subtitle,
    safetyTag: entry.safety_tag ?? null,
    matchType,
    sections,
    references: getSources(entry.references),
    copyText: formatResultText(entry.thai_name, subtitle, sections),
  };
}

export function buildErrorPayload({ selectionText, error, cssText, getMessage }) {
  return {
    payloadVersion: PAYLOAD_VERSION,
    query: String(selectionText ?? '').trim(),
    results: [],
    error: String(error?.message ?? error),
    strings: collectStrings(getMessage),
    ui: uiSettings(),
    cssText: cssText ?? '',
  };
}

export function buildFallbackPayload({ getMessage, cssText = '' }) {
  return {
    payloadVersion: PAYLOAD_VERSION,
    query: '',
    matchMode: 'none',
    results: [],
    strings: collectStrings(getMessage),
    ui: uiSettings(),
    cssText,
  };
}

export function createCatalog(rawOrNormalized) {
  const db = rawOrNormalized?.meta && Array.isArray(rawOrNormalized?.entries)
    ? rawOrNormalized
    : normalizeDatabase(rawOrNormalized);
  const byId = new Map(db.entries.map((entry) => [entry.id, entry]));
  const sourcesById = new Map((db.sources || []).map((source) => [source.id, source]));
  const index = buildIndex(db.entries);
  const getSources = (refIds) => (Array.isArray(refIds) ? refIds.map((id) => sourcesById.get(id)).filter(Boolean) : []);

  return {
    meta: db.meta,
    sources: db.sources || [],
    categories: db.categories,
    entries: db.entries,

    getById(id) {
      return byId.get(id) ?? null;
    },

    getSources,

    search(query, options = {}) {
      return searchIndex(query, index, { ...DEFAULT_SEARCH_OPTIONS, ...options });
    },

    lookupPayload({ selectionText, cssText = '', getMessage, searchOptions = {} }) {
      const { results, matchMode } = this.search(selectionText, searchOptions);
      return {
        payloadVersion: PAYLOAD_VERSION,
        query: String(selectionText ?? '').trim().slice(0, CONFIG.SEARCH.MAX_QUERY_LENGTH),
        matchMode,
        results: results.map((r) => toCardResult(r, getMessage, getSources)),
        meta: db.meta,
        strings: collectStrings(getMessage),
        ui: uiSettings(),
        cssText: cssText ?? '',
      };
    },
  };
}

export async function loadCatalog({ fetchImpl = fetch, url, forceReload = false } = {}) {
  if (cachedCatalog && !forceReload) return cachedCatalog;
  const targetUrl =
    url ??
    (typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL(CONFIG.DATABASE.PATH)
      : CONFIG.DATABASE.PATH);
  const response = await fetchImpl(targetUrl);
  if (!response.ok) throw new Error(`Cannot load database (${response.status})`);
  cachedCatalog = createCatalog(await response.json());
  return cachedCatalog;
}

export function invalidateCatalog() {
  cachedCatalog = null;
}
