// Yacool — fallback window: shows the last lookup saved by background.js.
import { CONFIG } from './src/config.js';
import { buildFallbackPayload } from './src/catalog.js';
import { createUserState } from './src/user_state.js';
import { getTranslatorForLanguage } from './src/i18n.js';

const key = CONFIG.MESSAGES.SESSION_PAYLOAD_KEY;
const userState = createUserState();
const [{ [key]: payload }, prefs] = await Promise.all([
  chrome.storage.session.get(key),
  userState.getPrefs(),
]);
const getMessage = await getTranslatorForLanguage(prefs.language);
if (payload?.results?.[0]?.title) document.title = `Yacool — ${payload.results[0].title}`;

const fallback = buildFallbackPayload({ getMessage });

window.__yacoolCard.show(payload ?? fallback, {
  mode: 'page',
  cssUrl: chrome.runtime.getURL('styles.css'),
  onClose: () => window.close(),
});
