/**
 * Yacool — runtime i18n loader.
 *
 * Chrome's built-in `chrome.i18n.getMessage()` automatically follows the
 * browser UI language (so English Chrome picks `_locales/en/` even when
 * `default_locale` is `"th"`). Loading `_locales/<lang>/messages.json`
 * directly lets Yacool default to Thai (`"th"`) for all general users while
 * still supporting an explicit Thai / English switch in Settings.
 */
import { CONFIG } from './config.js';

const localeCache = new Map();

export function normalizeLanguage(raw) {
  return raw === 'en' ? 'en' : CONFIG.UI.DEFAULT_LANGUAGE;
}

export function createTranslator(dict, fallbackDict = null) {
  return (key, fallback = key) =>
    dict?.[key]?.message || fallbackDict?.[key]?.message || fallback;
}

export async function loadLocaleMessages(lang, { fetchImpl = fetch, url } = {}) {
  const code = normalizeLanguage(lang);
  if (localeCache.has(code)) return localeCache.get(code);

  const relPath = `_locales/${code}/messages.json`;
  const targetUrl =
    url ??
    (typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL(relPath)
      : relPath);

  const response = await fetchImpl(targetUrl);
  if (!response.ok) throw new Error(`Cannot load locale "${code}" (${response.status})`);
  const data = await response.json();
  localeCache.set(code, data);
  return data;
}

export async function getTranslatorForLanguage(lang, opts = {}) {
  const code = normalizeLanguage(lang);
  try {
    const dict = await loadLocaleMessages(code, opts);
    if (code === CONFIG.UI.DEFAULT_LANGUAGE) return createTranslator(dict);
    const fallbackDict = await loadLocaleMessages(CONFIG.UI.DEFAULT_LANGUAGE, opts).catch(() => null);
    return createTranslator(dict, fallbackDict);
  } catch {
    return (key, fallback = key) =>
      (typeof chrome !== 'undefined' && chrome.i18n?.getMessage?.(key)) || fallback;
  }
}

export function invalidateLocaleCache() {
  localeCache.clear();
}
