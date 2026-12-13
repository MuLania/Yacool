// Yacool — interactive onboarding page script (MV3 CSP-safe).
import { CONFIG } from './src/config.js';
import { loadCatalog } from './src/catalog.js';
import { createUserState } from './src/user_state.js';
import { getTranslatorForLanguage } from './src/i18n.js';

const ext = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null;
const userState = createUserState();

let cssTextPromise = null;
function loadCssText() {
  if (!cssTextPromise) {
    const url = ext?.runtime?.getURL ? ext.runtime.getURL('styles.css') : 'styles.css';
    cssTextPromise = fetch(url).then((r) => (r.ok ? r.text() : '')).catch(() => '');
  }
  return cssTextPromise;
}

async function openDemoCard(query, anchorEl) {
  const [catalog, cssText, prefs] = await Promise.all([
    loadCatalog(),
    loadCssText(),
    userState.getPrefs(),
  ]);
  const getMessage = await getTranslatorForLanguage(prefs.language);
  const payload = catalog.lookupPayload({ selectionText: query, cssText, getMessage });
  const rect = anchorEl?.getBoundingClientRect?.();
  const anchor = rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null;
  window.__yacoolCard?.show(payload, { anchor });
}

document.querySelectorAll('[data-demo-query]').forEach((btn) => {
  btn.addEventListener('click', () => openDemoCard(btn.dataset.demoQuery, btn));
});

loadCatalog()
  .then((catalog) => {
    const meta = document.getElementById('welcome-meta');
    if (meta && catalog.meta?.lastUpdated) {
      meta.textContent = `Yacool v${CONFIG.VERSION} · ฐานข้อมูล ${catalog.entries.length} รายการ (อัปเดต ${catalog.meta.lastUpdated}) — ข้อมูลเบื้องต้น โปรดอ่านฉลากหรือปรึกษาเภสัชกรก่อนใช้ยา`;
    }
  })
  .catch(() => {});
