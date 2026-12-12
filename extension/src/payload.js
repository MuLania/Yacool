/**
 * Yacool — builds the message the content script renders.
 *
 * Pure (no chrome.* calls): the i18n lookup is passed in, so the same code
 * serves background.js and scripts/build_prototype_data.mjs.
 */
import { CONFIG } from './config.js';
import { search } from './search.js';

export const PAYLOAD_VERSION = 1;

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
    defaultTheme: CONFIG.UI.DEFAULT_THEME,
    minCardWidth: CONFIG.UI.MIN_CARD_WIDTH,
    maxCardWidth: CONFIG.UI.MAX_CARD_WIDTH,
    minCardHeight: CONFIG.UI.MIN_CARD_HEIGHT,
    ttsLang: CONFIG.UI.TTS_LANG,
    ttsRate: CONFIG.UI.TTS_RATE,
    prefKey: CONFIG.UI.PREF_KEY,
    bookmarksKey: CONFIG.UI.BOOKMARKS_KEY,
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

function toCardResult({ entry, matchType }, getMessage) {
  return {
    id: entry.id,
    title: entry.thai_name,
    subtitle: entry.generic_name ?? '',
    safetyTag: entry.safety_tag ?? null,
    matchType,
    sections: buildSections(entry, getMessage),
  };
}

/**
 * @param {object} args
 * @param {string} args.selectionText  text the user selected
 * @param {Array}  args.index          from buildIndex()
 * @param {object} args.meta           database meta (from normalizeDatabase)
 * @param {string} args.cssText        styles.css contents
 * @param {(key: string) => string} args.getMessage  i18n lookup
 */
export function buildPayload({ selectionText, index, meta, cssText, getMessage }) {
  const { results, matchMode } = search(selectionText, index, {
    maxQueryLength: CONFIG.SEARCH.MAX_QUERY_LENGTH,
    minContainLength: CONFIG.SEARCH.MIN_CONTAIN_LENGTH,
    minPartialLength: CONFIG.SEARCH.MIN_PARTIAL_LENGTH,
    minSymptomContainLength: CONFIG.SEARCH.MIN_SYMPTOM_CONTAIN_LENGTH,
    maxResults: CONFIG.SEARCH.MAX_RESULTS,
  });
  return {
    payloadVersion: PAYLOAD_VERSION,
    query: String(selectionText ?? '').trim().slice(0, CONFIG.SEARCH.MAX_QUERY_LENGTH),
    matchMode,
    results: results.map((r) => toCardResult(r, getMessage)),
    meta,
    strings: collectStrings(getMessage),
    ui: uiSettings(),
    cssText: cssText ?? '',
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
