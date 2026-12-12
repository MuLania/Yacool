// Yacool — fallback window: shows the last lookup saved by background.js.
import { CONFIG } from './src/config.js';

const { yacoolLastPayload: payload } = await chrome.storage.session.get('yacoolLastPayload');
if (payload?.results?.[0]?.title) document.title = `Yacool — ${payload.results[0].title}`;

const fallbackStrings = Object.fromEntries(
  CONFIG.UI_STRING_KEYS.map((key) => [key, chrome.i18n.getMessage(key) || key]),
);

window.__yacoolCard.show(payload ?? { query: '', results: [], strings: fallbackStrings }, {
  mode: 'page',
  cssUrl: chrome.runtime.getURL('styles.css'),
  onClose: () => window.close(),
});
