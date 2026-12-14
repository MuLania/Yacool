/**
 * Yacool — Extension Main Popup DOM shell.
 *
 * Delegates state, search, telemetry, speech, and clipboard logic to
 * PopupController and ReadAloud so this file focuses purely on DOM rendering
 * and user interaction wiring.
 */
import { CONFIG } from './src/config.js';
import { loadCatalog, buildSections, formatResultText } from './src/catalog.js';
import { getTranslatorForLanguage, normalizeLanguage } from './src/i18n.js';
import { createRemoteUserState, createRuntimeMessenger, clampFontStep } from './src/user_state.js';
import { createTelemetryClient, sanitizeManualSuggestion } from './src/telemetry.js';
import { createPopupController } from './src/popup_controller.js';
import { createReadAloud, buildEntryChunks, copyText } from './src/read_aloud.js';
import { createVoiceSearch } from './src/voice_search.js';

const ext = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null;
// In the extension every write goes through the service worker (one write
// chain for the whole extension); standalone pages fall back to localStorage.
const sendMessage = createRuntimeMessenger(ext);
const userState = createRemoteUserState({ sendMessage });
const telemetryClient = createTelemetryClient({ sendMessage });

const THAI_FALLBACK = {
  themeDefault: 'บลูกลาส', themeSepia: 'ถนอมสายตา', themeMint: 'มินต์คลินิก', themeDark: 'โหมดมืด', themeContrast: 'คมชัดสูง',
  fontPlex: 'IBM Plex', fontSarabun: 'สารบัญ', fontNoto: 'Noto Sans', fontPrompt: 'Prompt',
  tagHousehold: 'ยาสามัญประจำบ้าน', tagDangerous: 'ยาอันตราย', tagControlled: 'ยาควบคุมพิเศษ', tagExternal: 'ยาใช้ภายนอก',
  popupNavLabel: 'เมนูหลัก Yacool', popupSearchLabel: 'ค้นหายา', popupClearSearch: 'ล้างคำค้นหา',
  popupCategoriesLabel: 'หมวดหมู่ยา', popupBookmarkCount: 'ยาที่บันทึกไว้ {count} รายการ',
  popupSectionTabsLabel: 'หัวข้อข้อมูลยา', popupToggleOn: 'เปิด', popupToggleOff: 'ปิด',
  btnFontDecrease: 'ลดขนาดตัวอักษร', btnFontIncrease: 'เพิ่มขนาดตัวอักษร',
  btnBookmark: 'บันทึกยานี้ไว้ดูภายหลัง', btnBookmarked: 'บันทึกแล้ว (กดเพื่อนำออก)',
  ttsNoThaiVoice: 'ไม่พบเสียงภาษาไทยในเครื่อง โปรดติดตั้งเสียงภาษาไทยในระบบ',
  ttsUnsupported: 'เบราว์เซอร์นี้ไม่รองรับการอ่านออกเสียง',
  suggestSending: 'กำลังส่ง...',
  suggestSendingStatus: 'กำลังส่งคำเสนอเพิ่มยา “{query}”...',
  suggestSentButton: '✓ ส่งแล้ว',
  suggestAlreadySent: 'คุณเคยเสนอเพิ่มยา “{query}” แล้ว ขอบคุณครับ',
};
let activeLang = CONFIG.UI.DEFAULT_LANGUAGE;
let translate = (key, fallback = key) => THAI_FALLBACK[key] || fallback;
const msg = (key, fallback = key) => translate(key, THAI_FALLBACK[key] || fallback);

const uiState = {
  activeTab: 'bookmarks',
  lastFocusedTrigger: null,
  telemetryPreviewOpen: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const controller = createPopupController({
  loadCatalog,
  userState,
  telemetry: telemetryClient,
  onStateChange(changed) {
    if (changed.uiTheme) applyUiThemeDom(changed.uiTheme);
    if (changed.prefs) {
      if (normalizeLanguage(changed.prefs.language) !== activeLang) {
        applyLanguage(changed.prefs.language);
      } else {
        renderSettings();
      }
    }
    if (changed.bookmarks) {
      renderHeaderCount();
      if (controller.state.detailId) {
        setStarState($('#detail-star'), controller.state.bookmarks.has(controller.state.detailId));
      } else if (uiState.activeTab === 'bookmarks') {
        renderBookmarks();
      } else if (uiState.activeTab === 'search') {
        renderSearch($('#search-input').value);
      }
    }
    if (changed.history && uiState.activeTab === 'bookmarks' && !controller.state.detailId) {
      renderBookmarks();
    }
    if (changed.telemetryData) renderTelemetrySettings();
  },
});

const readAloud = createReadAloud({
  onStateChange(speaking) {
    const btn = $('#detail-speak');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(speaking));
    btn.textContent = speaking
      ? `⏹ ${msg('lblStopSpeak', 'หยุดเสียง')}`
      : `🔊 ${msg('lblSpeak', 'ฟังเสียง')}`;
  },
  onNotice(key) {
    showToast(msg(key));
  },
});

const voiceSearch = createVoiceSearch({
  onStateChange(listening) {
    const btn = $('#search-voice');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(listening));
    const label = msg(listening ? 'popupBtnVoiceStop' : 'popupBtnVoice');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.textContent = listening ? '⏹' : '🎤';
  },
  onResult(transcript) {
    const input = $('#search-input');
    if (!input) return;
    input.value = transcript;
    controller.setCategory('all');
    renderCategories();
    renderSearch(transcript, { commitMissed: true });
    input.focus();
  },
  onError(code) {
    const key = code === 'not-allowed' || code === 'service-not-allowed'
      ? 'popupVoiceDenied'
      : 'popupVoiceError';
    showToast(msg(key));
  },
});

function applyUiThemeDom(theme) {
  const next = theme === 'classic' ? 'classic' : CONFIG.UI.DEFAULT_UI_THEME;
  document.documentElement.dataset.theme = next;
  const isGlass = next === 'liquid-glass';
  const toggle = $('#pp-ui-theme-toggle');
  const label = $('#pp-ui-theme-label');
  if (toggle) toggle.setAttribute('aria-pressed', String(isGlass));
  if (label) label.textContent = isGlass ? 'Liquid Glass' : 'Classic';
  $$('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => savePrefs({ language: btn.dataset.lang }));
  });
  $$('[data-ui-theme]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.uiTheme === next));
  });
}

async function applyUiTheme(theme, { save = false } = {}) {
  const next = theme === 'classic' ? 'classic' : CONFIG.UI.DEFAULT_UI_THEME;
  applyUiThemeDom(next);
  if (save) await controller.setUiTheme(next);
}

function initSpecularTracking() {
  const selector = '.pp-item, .pp-setting-card, .pp-preview-card, .pp-detail-card, .pp-ui-toggle, .pp-btn';
  let activeEl = null;
  document.addEventListener('pointermove', (e) => {
    if (controller.state.uiTheme !== 'liquid-glass') return;
    const target = e.target.closest?.(selector);
    if (activeEl && activeEl !== target) {
      activeEl.style.removeProperty('--mx');
      activeEl.style.removeProperty('--my');
    }
    activeEl = target || null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    target.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
    target.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
  }, { passive: true });
}

function el(tag, props, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child != null && child !== false) node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

function createSafetyTag(safetyTag) {
  const key = safetyTag && CONFIG.UI.TAG_KEYS[safetyTag];
  return key ? el('span', { class: `pp-tag pp-tag-${safetyTag}`, text: msg(key, safetyTag) }) : null;
}

function setStarState(btn, saved) {
  btn.setAttribute('aria-pressed', String(saved));
  btn.setAttribute('aria-label', msg(saved ? 'btnBookmarked' : 'btnBookmark'));
  btn.textContent = saved ? '★' : '☆';
}

function handleTablistKey(event, tabs, activeIndex, onSelect) {
  const count = tabs.length;
  if (count < 2) return;
  const moves = { ArrowRight: activeIndex + 1, ArrowLeft: activeIndex - 1, Home: 0, End: count - 1 };
  if (!(event.key in moves)) return;
  event.preventDefault();
  onSelect((moves[event.key] + count) % count, { focus: true });
}

let toastTimer = null;
function showToast(text) {
  const toast = $('#pp-toast');
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function speakEntry(entry) {
  if (!entry) return;
  if (readAloud.isSpeaking()) {
    readAloud.stop();
    return;
  }
  const sections = buildSections(entry, (k) => msg(k));
  const chunks = buildEntryChunks(entry, sections, CONFIG.UI.TTS_LANG);
  readAloud.start(chunks, {
    rate: controller.state.prefs.ttsRate,
    defaultLang: CONFIG.UI.TTS_LANG,
  });
}

function applyLabels() {
  const textMap = {
    '#tab-bookmarks': msg('popupTabBookmarks', 'ที่บันทึกไว้'),
    '#tab-search': msg('popupTabSearch', 'ค้นหายา'),
    '#tab-settings': msg('popupTabSettings', 'ตั้งค่า'),
    '#lbl-recent-title': msg('popupRecentTitle', 'ดูล่าสุด'),
    '#btn-clear-history': msg('popupClearHistory', 'ล้างประวัติ'),
    '#lbl-quick-symptoms': msg('popupQuickSymptomsLabel', 'อาการยอดฮิต'),
    '#consent-title': msg('popupConsentTitle', 'ช่วยพัฒนาฐานข้อมูลยา Yacool'),
    '#consent-body': msg('popupConsentBody', 'อนุญาตให้เก็บสถิติคำที่ค้นไม่เจอและรหัสยาที่ดูบ่อย (แบบไม่ระบุตัวตน ไม่เก็บ URL หน้าเว็บ) เพื่อเพิ่มยาใหม่ไหมครับ?'),
    '#consent-allow': msg('popupConsentAllow', 'อนุญาต'),
    '#consent-decline': msg('popupConsentDecline', 'ไม่เป็นไร'),
    '#lbl-theme-setting': msg('lblTheme', 'ธีมสี'),
    '#lbl-lang-setting': msg('popupLangSetting', 'ภาษา (Language)'),
    '#set-lang-th': msg('popupLangThai', 'ไทย'),
    '#set-lang-en': msg('popupLangEnglish', 'English'),
    '#lbl-ui-style-setting': msg('popupUiStyleSetting', 'สไตล์อินเทอร์เฟซ'),
    '#lbl-font-setting': msg('popupFontSizeSetting', 'ขนาดตัวอักษรบนการ์ด'),
    '#lbl-font-family': msg('lblFontFamily', 'รูปแบบตัวอักษร'),
    '#lbl-size-setting': msg('lblWindowSize', 'ขนาดหน้าต่าง'),
    '#lbl-rate-setting': msg('popupRateLabel', 'ความเร็วเสียงอ่าน'),
    '#lbl-outside-close': msg('popupCloseOutside', 'คลิกนอกหน้าต่างเพื่อปิดการ์ด'),
    '#lbl-telemetry-title': msg('popupTelemetryTitle', 'ช่วยพัฒนาฐานข้อมูลยา (Opt-in)'),
    '#lbl-telemetry-desc': msg('popupTelemetryDesc', 'เก็บเฉพาะจำนวนคำที่ค้นไม่เจอ (ผ่านตัวกรองข้อมูลส่วนตัว) และรหัสยาที่ค้นเจอ ไม่เก็บ URL หรือตัวตนผู้ใช้'),
    '#btn-telemetry-export': msg('popupTelemetryExport', 'ส่งออก JSON'),
    '#btn-telemetry-clear': msg('popupTelemetryClear', 'ล้างข้อมูล'),
    '#settings-hint': msg('popupSettingsHint', ''),
    '#settings-preview-text': msg('popupPreviewText', 'ตัวอย่าง: ยาพาราเซตามอล 500 มก.'),
    '#detail-back': `← ${msg('popupBack', 'กลับ')}`,
    '#detail-copy': msg('btnCopy', 'คัดลอก').replace('ข้อมูลยา', ''),
    '#detail-share': msg('popupBtnShare', 'แชร์'),
    '#detail-speak': `🔊 ${msg('lblSpeak', 'ฟังเสียง')}`,
    '#search-paste': `📋 ${msg('popupBtnPaste', 'วางคำค้น')}`,
    '#set-size-reset': msg('resetWindowSize', 'รีเซ็ตขนาดเริ่มต้น'),
    '#lbl-search-input': msg('popupSearchLabel', 'ค้นหายา'),
    '#lbl-cat-select': msg('popupCategoriesLabel', 'หมวดหมู่ยา'),
  };
  for (const [sel, text] of Object.entries(textMap)) {
    const node = $(sel);
    if (node) node.textContent = text;
  }
  const ariaMap = {
    '#pp-nav': msg('popupNavLabel', 'เมนูหลัก Yacool'),
    '#search-clear': msg('popupClearSearch', 'ล้างคำค้นหา'),
    '#search-voice': msg(voiceSearch.isListening() ? 'popupBtnVoiceStop' : 'popupBtnVoice', 'ค้นหาด้วยเสียงพูด'),
    '#search-paste': msg('popupBtnPaste', 'วางคำค้น'),
    '#set-font-dec': msg('btnFontDecrease', 'ลดขนาดตัวอักษร'),
    '#set-font-inc': msg('btnFontIncrease', 'เพิ่มขนาดตัวอักษร'),
  };
  for (const [sel, label] of Object.entries(ariaMap)) {
    const node = $(sel);
    if (node) {
      node.setAttribute('aria-label', label);
      if (sel === '#search-voice' || sel === '#search-paste') node.title = label;
    }
  }
  $('#search-input').placeholder = msg('popupSearchPlaceholder', 'พิมพ์ชื่อยา หรือ อาการ เช่น พาราเซตามอล, ปวดหัว, ท้องเสีย...');
}

function buildSettingPickers() {
  $('#theme-grid').replaceChildren(
    ...CONFIG.UI.THEME_META.map((th) => {
      const dot = el('span', { class: 'pp-theme-dot' });
      dot.style.background = th.swatch;
      return el(
        'button',
        {
          type: 'button',
          class: 'pp-theme-btn',
          'data-theme-id': th.id,
          onclick: () => savePrefs({ theme: th.id }),
        },
        dot,
        el('span', { text: msg(th.labelKey, th.id) }),
      );
    }),
    );

  $('#font-grid').replaceChildren(
    ...CONFIG.UI.FONTS.map((f) => {
      const btn = el(
        'button',
        {
          type: 'button',
          class: 'pp-font-btn',
          'data-font-id': f.id,
          onclick: () => savePrefs({ fontFamily: f.id }),
        },
        el('strong', { text: msg(f.labelKey, f.id).replace(/\s*\(.*\)$/, '') }),
        el('small', { text: f.sample }),
      );
      btn.style.fontFamily = f.stack;
      return btn;
    }),
  );
}

function renderQuickSymptoms(activeQuery = '') {
  const bar = $('#symptom-bar');
  if (!bar) return;
  bar.replaceChildren();
  const normalizedActive = String(activeQuery).trim();
  CONFIG.SEARCH.QUICK_SYMPTOMS.forEach((sym) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pp-sym-chip';
    btn.textContent = sym.label;
    btn.dataset.symptomQuery = sym.query;
    btn.setAttribute('aria-pressed', String(normalizedActive === sym.query));
    btn.addEventListener('click', () => {
      const next = normalizedActive === sym.query ? '' : sym.query;
      $('#search-input').value = next;
      controller.setCategory('all');
      renderCategories();
      renderSearch(next);
    });
    bar.append(btn);
  });
}

function renderCategories() {
  const select = $('#cat-select');
  const entries = controller.state.catalog?.entries ?? [];
  const categories = controller.state.catalog?.categories ?? [];
  const options = [
    { id: 'all', label: `${msg('popupAllCategories', 'ทั้งหมด')} (${entries.length})` },
    ...categories.map((cat) => ({ id: cat.id, label: cat.thai_name })),
  ];
  select.replaceChildren(
    ...options.map((cat) => el('option', { value: cat.id, text: cat.label })),
  );
  select.value = controller.state.activeCat;
}

function renderHeaderCount() {
  const count = controller.state.bookmarks.size;
  const badge = $('#pp-bookmark-count');
  badge.textContent = `★ ${count}`;
  badge.setAttribute('aria-label', msg('popupBookmarkCount', 'ยาที่บันทึกไว้ {count} รายการ').replace('{count}', String(count)));
  $('#pp-db-count').textContent = msg('popupDbCount', '{count} รายการ').replace('{count}', String(controller.state.catalog?.entries.length ?? 0));
}

async function applyLanguage(lang, { rerender = true } = {}) {
  const next = normalizeLanguage(lang);
  activeLang = next;
  translate = await getTranslatorForLanguage(next);
  document.documentElement.lang = next;
  applyLabels();
  buildSettingPickers();
  if (!rerender || !controller.state.catalog) return;
  renderHeaderCount();
  renderCategories();
  renderSettings();
  if (controller.state.detailId) openDetail(controller.state.detailId);
  else if (uiState.activeTab === 'bookmarks') renderBookmarks();
  else if (uiState.activeTab === 'search') renderSearch($('#search-input').value);
}

function setTab(name, { focus = false, restoreFocus = false } = {}) {
  readAloud.stop();
  voiceSearch.stop();
  uiState.activeTab = name;
  controller.closeDetail();
  $('#view-detail').hidden = true;
  $$('.pp-nav-btn').forEach((btn) => {
    const selected = btn.dataset.tab === name;
    btn.setAttribute('aria-selected', String(selected));
    btn.tabIndex = selected ? 0 : -1;
    if (focus && selected) btn.focus();
  });
  for (const id of ['bookmarks', 'search', 'settings']) $(`#view-${id}`).hidden = id !== name;
  if (name === 'bookmarks') renderBookmarks();
  else if (name === 'search') renderSearch($('#search-input').value);
  else if (name === 'settings') {
    renderSettings();
    controller.refreshTelemetry();
  }
  if (restoreFocus && uiState.lastFocusedTrigger?.isConnected) {
    uiState.lastFocusedTrigger.focus();
    uiState.lastFocusedTrigger = null;
  }
}

function makeDrugRow(entry, { showSnippet = false } = {}) {
  const star = el('button', {
    type: 'button',
    class: 'pp-btn pp-star',
    onclick: () => toggleBookmark(entry.id),
  });
  setStarState(star, controller.state.bookmarks.has(entry.id));

  const snippet = showSnippet && Array.isArray(entry.indications) && entry.indications[0]
    ? el('div', { class: 'pp-item-snippet', text: entry.indications[0] })
    : null;

  return el(
    'div',
    { class: 'pp-item' },
    el(
      'button',
      { type: 'button', class: 'pp-item-body', onclick: (e) => openDetail(entry.id, e.currentTarget) },
      el('div', { class: 'pp-item-top' }, el('span', { class: 'pp-item-title', text: entry.thai_name }), createSafetyTag(entry.safety_tag)),
      el('div', { class: 'pp-item-sub', text: entry.generic_name || '' }),
      snippet,
    ),
    star,
  );
}

function renderBookmarks() {
  const items = [...controller.state.bookmarks]
    .map((id) => controller.state.catalog?.getById(id))
    .filter(Boolean);
  $('#bookmarks-list').replaceChildren(
    ...(items.length
      ? items.map((entry) => makeDrugRow(entry))
      : [
        el(
          'div',
          { class: 'pp-empty' },
          el('p', {
            class: 'pp-empty-text',
            text: msg('popupBookmarksEmpty', 'ยังไม่มีรายการยาที่บันทึกไว้ กดรูปดาว (☆) บนการ์ดยาเพื่อเก็บไว้ดูภายหลัง'),
          }),
          el('button', {
            type: 'button',
            class: 'pp-btn pp-empty-cta',
            text: `${msg('popupTabSearch', 'ค้นหายา')} →`,
            onclick: () => {
              setTab('search');
              $('#search-input').focus();
            },
          }),
        ),
      ]),
  );

  const recentItems = controller.state.history
    .map((id) => controller.state.catalog?.getById(id))
    .filter(Boolean);
  $('#recent-block').hidden = recentItems.length === 0;
  $('#recent-list').replaceChildren(...recentItems.map((entry) => makeDrugRow(entry)));
}

function buildPopupSuggestBox(initialQuery) {
  const wrap = document.createElement('div');
  wrap.className = 'pp-suggest-box';

  const label = document.createElement('label');
  label.className = 'pp-suggest-label';
  label.htmlFor = 'popup-suggest-input';
  label.textContent = msg('suggestPrompt', 'ไม่พบยานี้ในฐานข้อมูล? เสนอชื่อยาเพื่อให้ทีมเพิ่มในรุ่นถัดไป');

  const row = document.createElement('div');
  row.className = 'pp-suggest-row';

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'popup-suggest-input';
  input.className = 'pp-suggest-input';
  input.maxLength = 80;
  input.placeholder = msg('suggestPlaceholder', 'แก้ไขหรือพิมพ์ชื่อยา');
  input.value = String(initialQuery || '').replace(/\s+/g, ' ').trim().slice(0, 60);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'popup-suggest-btn';
  btn.className = 'pp-btn pp-btn-primary';
  btn.textContent = msg('suggestButton', 'เสนอเพิ่มยานี้');

  const status = document.createElement('p');
  status.className = 'pp-suggest-status';
  status.setAttribute('role', 'status');
  status.hidden = true;

  const markSent = (term, { already = false } = {}) => {
    const key = already ? 'suggestAlreadySent' : 'suggestSent';
    const fallback = already
      ? 'คุณเคยเสนอเพิ่มยา “{query}” แล้ว ขอบคุณครับ'
      : 'บันทึกคำเสนอเพิ่มยา “{query}” เรียบร้อยแล้ว ขอบคุณครับ';
    const text = msg(key, fallback).replace('{query}', term);
    wrap.dataset.state = 'sent';
    input.value = term;
    input.disabled = true;
    btn.disabled = true;
    btn.removeAttribute('aria-busy');
    btn.dataset.submitted = 'true';
    btn.textContent = msg('suggestSentButton', '✓ ส่งแล้ว');
    status.textContent = text;
    status.dataset.state = 'ok';
    status.hidden = false;
    return text;
  };

  if (input.value && controller.hasSuggested(input.value)) {
    markSent(input.value, { already: true });
  }

  const submit = async () => {
    if (btn.disabled || btn.dataset.submitting === 'true') return;
    const check = sanitizeManualSuggestion(input.value);
    if (!check.ok) {
      status.textContent = msg('suggestInvalid', 'กรุณากรอกเฉพาะชื่อยา (2–80 ตัวอักษร และไม่มีลิงก์ อีเมล หรือเบอร์โทร)');
      status.dataset.state = 'err';
      status.hidden = false;
      input.focus();
      return;
    }

    btn.dataset.submitting = 'true';
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = msg('suggestSending', 'กำลังส่ง...');
    input.disabled = true;
    wrap.dataset.state = 'sending';
    status.textContent = msg('suggestSendingStatus', 'กำลังส่งคำเสนอเพิ่มยา “{query}”...').replace('{query}', check.term);
    status.dataset.state = 'sending';
    status.hidden = false;

    let res = { ok: false };
    try {
      res = await controller.submitSuggestion(check.term);
    } catch {
      res = { ok: false };
    } finally {
      delete btn.dataset.submitting;
    }

    if (res?.ok) {
      const text = markSent(res.term);
      showToast(text);
    } else {
      delete wrap.dataset.state;
      input.disabled = false;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = msg('suggestButton', 'เสนอเพิ่มยานี้');
      status.textContent = msg('suggestInvalid', 'กรุณากรอกเฉพาะชื่อยา (2–80 ตัวอักษร และไม่มีลิงก์ อีเมล หรือเบอร์โทร)');
      status.dataset.state = 'err';
      status.hidden = false;
      input.focus();
    }
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  });

  row.append(input, btn);
  wrap.append(label, row, status);
  return wrap;
}

function renderSearch(query, { commitMissed = false } = {}) {
  const box = $('#search-list');
  box.replaceChildren();
  const { query: q, items, isSymptomMode, showSuggestBox } = controller.search(query, {
    category: controller.state.activeCat,
    commitMissed,
  });
  $('#search-clear').hidden = q.length === 0;
  renderQuickSymptoms(q);

  const noticeEl = $('#symptom-notice');
  if (noticeEl) {
    if (isSymptomMode && items.length > 0) {
      noticeEl.textContent = msg(
        'symptomMatchNotice',
        'ผลการค้นหาตามอาการ “{query}” — ข้อมูลอ้างอิงเบื้องต้น ไม่ใช่การวินิจฉัยหรือสั่งจ่ายยา โปรดปรึกษาแพทย์หรือเภสัชกรก่อนใช้ยา',
      ).replace('{query}', q.slice(0, 40));
      noticeEl.hidden = false;
    } else {
      noticeEl.hidden = true;
    }
  }

  $('#search-meta').textContent = msg('popupResultCount', '{count} รายการ').replace('{count}', String(items.length));
  if (items.length === 0) {
    box.append(el('div', { class: 'pp-empty', text: msg('notFoundTitle', 'ไม่พบข้อมูล').replace('{query}', q || controller.state.activeCat) }));
    if (showSuggestBox) box.append(buildPopupSuggestBox(q));
    return;
  }
  items.forEach((entry) => box.append(makeDrugRow(entry, { showSnippet: isSymptomMode })));
}

function openDetail(id, triggerEl = null) {
  const entry = controller.state.catalog?.getById(id);
  if (!entry) return;
  readAloud.stop();
  controller.openDetail(id).catch((error) => console.warn('[Yacool] openDetail failed:', error));
  if (triggerEl) uiState.lastFocusedTrigger = triggerEl;
  for (const name of ['bookmarks', 'search', 'settings']) $(`#view-${name}`).hidden = true;
  $('#view-detail').hidden = false;
  setStarState($('#detail-star'), controller.state.bookmarks.has(id));

  const sections = buildSections(entry, (k) => msg(k));
  const panels = [];
  const tabs = [];
  let activeSec = 0;
  const tabBar = el('div', {
    class: 'pp-sec-tabs',
    role: 'tablist',
    'aria-label': msg('popupSectionTabsLabel', 'หัวข้อข้อมูลยา'),
  });

  function selectSection(idx, { focus = false } = {}) {
    activeSec = idx;
    tabs.forEach((b, j) => {
      const selected = j === idx;
      b.setAttribute('aria-selected', String(selected));
      b.tabIndex = selected ? 0 : -1;
      if (focus && selected) b.focus();
    });
    panels.forEach((p, j) => { p.hidden = j !== idx; });
  }

  sections.forEach((sec, idx) => {
    const tabId = `pp-sec-tab-${idx}`;
    const panelId = `pp-sec-panel-${idx}`;
    const tabBtn = el('button', {
      type: 'button',
      class: 'pp-sec-tab',
      id: tabId,
      role: 'tab',
      'aria-selected': String(idx === 0),
      'aria-controls': panelId,
      tabindex: idx === 0 ? '0' : '-1',
      text: sec.label,
      onclick: () => selectSection(idx),
    });
    tabs.push(tabBtn);
    tabBar.append(tabBtn);

    const panel = el(
      'div',
      {
        class: 'pp-detail-sec',
        id: panelId,
        role: 'tabpanel',
        'aria-labelledby': tabId,
        'data-tone': sec.tone,
        hidden: idx !== 0,
      },
      el('ul', null, sec.items.map((txt) => el('li', { text: txt }))),
      ...sec.subSections.flatMap((sub) => [
        el('h3', { class: 'pp-subhead', text: `↺ ${sub.label}` }),
        el('ul', null, sub.items.map((txt) => el('li', { text: txt }))),
      ]),
    );
    panels.push(panel);
  });

  tabBar.addEventListener('keydown', (e) => handleTablistKey(e, tabs, activeSec, selectSection));

  const sources = controller.state.catalog?.getSources?.(entry.references) ?? [];
  const lastUpdated = controller.state.catalog?.meta?.lastUpdated;
  const refsBlock = sources.length > 0 || lastUpdated
    ? el(
        'div',
        { class: 'pp-detail-refs' },
        sources.length > 0 ? el('p', { class: 'pp-detail-refs-title', text: msg('referencesLabel', 'แหล่งอ้างอิง') }) : null,
        sources.length > 0
          ? el(
              'ul',
              null,
              sources.map((src) =>
                el(
                  'li',
                  null,
                  src.url
                    ? el('a', { href: src.url, target: '_blank', rel: 'noopener noreferrer', text: src.name })
                    : src.name,
                ),
              ),
            )
          : null,
        lastUpdated
          ? el('p', { class: 'pp-detail-updated', text: msg('dbUpdatedLabel', 'อัปเดตฐานข้อมูล {date}').replace('{date}', lastUpdated) })
          : null,
      )
    : null;

  const titleEl = el('h2', { class: 'pp-detail-title', id: 'detail-title', tabindex: '-1', text: entry.thai_name });
  $('#detail-content').replaceChildren(
    el(
      'div',
      { class: 'pp-detail-card' },
      createSafetyTag(entry.safety_tag),
      titleEl,
      el('p', { class: 'pp-detail-sub', text: entry.generic_name || '' }),
      tabBar,
      ...panels,
      refsBlock,
    ),
  );
  titleEl.focus();
}

async function copyDetail() {
  const entry = controller.state.catalog?.getById(controller.state.detailId);
  if (!entry) return;
  const text = formatResultText(entry.thai_name, entry.generic_name, buildSections(entry, (k) => msg(k)));
  const ok = await copyText(text);
  if (ok) showToast(msg('copiedNotice', 'คัดลอกข้อมูลยาแล้ว'));
}

async function shareDetail() {
  const entry = controller.state.catalog?.getById(controller.state.detailId);
  if (!entry) return;
  const text = formatResultText(entry.thai_name, entry.generic_name, buildSections(entry, (k) => msg(k)));
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: `Yacool — ${entry.thai_name}`, text });
      showToast(msg('popupSharedNotice', 'แชร์ข้อมูลยาแล้ว'));
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  const ok = await copyText(text);
  if (ok) showToast(msg('copiedNotice', 'คัดลอกข้อมูลยาแล้ว'));
}

async function pasteAndSearch() {
  if (!navigator.clipboard?.readText) {
    showToast(msg('popupPasteDenied', 'ไม่สามารถอ่านคลิปบอร์ดได้ กดวางในช่องค้นหาโดยตรง'));
    $('#search-input')?.focus();
    return;
  }
  try {
    const pasted = String((await navigator.clipboard.readText()) || '').replace(/\s+/g, ' ').trim();
    if (!pasted) {
      showToast(msg('popupPasteEmpty', 'ไม่พบข้อความในคลิปบอร์ด'));
      return;
    }
    $('#search-input').value = pasted;
    controller.setCategory('all');
    renderCategories();
    renderSearch(pasted, { commitMissed: true });
  } catch {
    showToast(msg('popupPasteDenied', 'ไม่สามารถอ่านคลิปบอร์ดได้ กดวางในช่องค้นหาโดยตรง'));
    $('#search-input')?.focus();
  }
}

async function toggleBookmark(id) {
  // Rendering of the star / lists happens once via onStateChange.
  const { added } = await controller.toggleBookmark(id);
  showToast(msg(added ? 'bookmarkAdded' : 'bookmarkRemoved'));
}

function renderSettings() {
  const prefs = controller.state.prefs;
  const scales = CONFIG.UI.FONT_SCALES;
  const step = clampFontStep(prefs.fontStep);
  const pct = `${Math.round(scales[step] * 100)}%`;
  $('#set-font-val').textContent = pct;
  $('#preview-meta').textContent = pct;
  document.documentElement.style.setProperty('--scale', String(scales[step]));
  $('#set-font-dec').disabled = step === 0;
  $('#set-font-inc').disabled = step === scales.length - 1;

  document.body.dataset.theme = prefs.theme;
  $$('.pp-theme-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeId === prefs.theme)));
  const lang = normalizeLanguage(prefs.language);
  $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));

  const fontId = prefs.fontFamily || CONFIG.UI.DEFAULT_FONT;
  document.body.dataset.font = fontId;
  $$('.pp-font-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fontId === fontId)));

  const ws = prefs.windowSize;
  $('#set-size-val').textContent = ws?.width && ws?.height ? `${ws.width} × ${ws.height} px` : msg('windowSizeAuto', 'อัตโนมัติ');
  $('#set-size-reset').disabled = !ws;
  $$('[data-rate]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === Number(prefs.ttsRate))));

  const outsideOn = Boolean(prefs.closeOnOutsideClick);
  $('#set-outside-close').setAttribute('aria-pressed', String(outsideOn));
  $('#set-outside-close').textContent = outsideOn ? msg('popupToggleOn', 'เปิด') : msg('popupToggleOff', 'ปิด');

  const metaNode = $('#settings-app-meta');
  if (metaNode) {
    const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
    const date = controller.state.catalog?.meta?.lastUpdated || '';
    metaNode.textContent = msg('popupAppMeta', 'Yacool v{version} · อัปเดตฐานข้อมูล {date}')
      .replace('{version}', version)
      .replace('{date}', date);
  }

  renderTelemetrySettings();
}

function renderConsentBanner() {
  const banner = $('#consent-banner');
  if (!banner) return;
  banner.hidden = Boolean(controller.state.telemetryConsent?.prompted);
}

function renderTelemetrySettings() {
  const toggle = $('#set-telemetry-optin');
  const summary = $('#telemetry-summary');
  const viewBtn = $('#btn-telemetry-view');
  const preview = $('#telemetry-preview');
  if (!toggle || !summary) return;

  const on = Boolean(controller.state.telemetryConsent?.enabled);
  toggle.setAttribute('aria-pressed', String(on));
  toggle.textContent = on ? msg('popupToggleOn', 'เปิด') : msg('popupToggleOff', 'ปิด');

  const { missedCount, suggestedCount, foundTotal, hasAny } = controller.getTelemetrySummary();
  summary.textContent = msg(
    'popupTelemetrySummary',
    'ค้นไม่เจอ {missed} คำ · เสนอเพิ่มยา {suggested} รายการ · สถิติยาที่ดู {found} ครั้ง',
  )
    .replace('{missed}', String(missedCount))
    .replace('{suggested}', String(suggestedCount))
    .replace('{found}', String(foundTotal));

  if (viewBtn && preview) {
    viewBtn.textContent = msg(
      uiState.telemetryPreviewOpen ? 'popupTelemetryHide' : 'popupTelemetryView',
      uiState.telemetryPreviewOpen ? 'ซ่อนข้อมูล' : 'ดูข้อมูล',
    );
    preview.hidden = !uiState.telemetryPreviewOpen;
    if (uiState.telemetryPreviewOpen) {
      const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
      preview.textContent = hasAny
        ? JSON.stringify(controller.buildTelemetryExport(version), null, 2)
        : msg('popupTelemetryEmpty', 'ยังไม่มีข้อมูลที่เก็บไว้ในเครื่อง');
    }
  }
}

async function exportTelemetryJson() {
  await controller.refreshTelemetry();
  const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
  const payload = controller.buildTelemetryExport(version);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yacool-telemetry-${payload.exportedDate}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(msg('popupTelemetryExported', 'ดาวน์โหลดไฟล์สถิติ JSON แล้ว'));
}

async function savePrefs(patch) {
  // renderSettings() runs via onStateChange when prefs actually change.
  await controller.updatePrefs(patch);
}

async function init() {
  applyLabels();
  buildSettingPickers();
  applyUiThemeDom(userState.getCachedUiTheme() || CONFIG.UI.DEFAULT_UI_THEME);
  initSpecularTracking();

  try {
    await controller.init();
  } catch {
    const box = $('#bookmarks-list');
    if (box) {
      box.replaceChildren();
      const errBox = document.createElement('div');
      errBox.className = 'pp-error';
      errBox.setAttribute('role', 'alert');
      errBox.textContent = msg('errorTitle', 'ไม่สามารถโหลดข้อมูลยาได้');
      box.append(errBox);
    }
    return;
  }

  await applyLanguage(controller.state.prefs.language, { rerender: false });
  applyUiThemeDom(controller.state.uiTheme);
  renderHeaderCount();
  renderConsentBanner();
  renderQuickSymptoms();
  renderCategories();
  renderSettings();
  const hashTab = new URLSearchParams(location.hash.slice(1)).get('tab');
  const urlParams = new URLSearchParams(location.search);
  const sharedQuery = (urlParams.get('q') || urlParams.get('text') || urlParams.get('title') || '').trim();
  if (sharedQuery) {
    $('#search-input').value = sharedQuery;
    setTab('search');
    const quick = controller.search(sharedQuery);
    if (!quick.isSymptomMode && quick.items.length === 1) {
      openDetail(quick.items[0].id);
    }
  } else {
    setTab(['bookmarks', 'search', 'settings'].includes(hashTab) ? hashTab : 'bookmarks');
  }

  if (voiceSearch.supported) {
    const voiceBtn = $('#search-voice');
    if (voiceBtn) {
      voiceBtn.hidden = false;
      voiceBtn.addEventListener('click', () => {
        if (voiceSearch.isListening()) {
          voiceSearch.stop();
          return;
        }
        const speechLang = normalizeLanguage(controller.state.prefs.language) === 'en' ? 'en-US' : 'th-TH';
        if (voiceSearch.start({ lang: speechLang })) {
          showToast(msg('popupVoiceListening', 'กำลังฟัง... พูดชื่อยาหรืออาการ'));
        }
      });
    }
  }

  if (document.body.classList.contains('pwa-mode')) {
    const pasteBtn = $('#search-paste');
    if (pasteBtn) {
      pasteBtn.hidden = false;
      pasteBtn.addEventListener('click', pasteAndSearch);
    }
  }

  $('#pp-ui-theme-toggle')?.addEventListener('click', () => {
    applyUiTheme(controller.state.uiTheme === 'liquid-glass' ? 'classic' : 'liquid-glass', { save: true });
  });
  $$('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => savePrefs({ language: btn.dataset.lang }));
  });
  $$('[data-ui-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyUiTheme(btn.dataset.uiTheme, { save: true }));
  });

  const navBtns = $$('.pp-nav-btn');
  navBtns.forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  $('#pp-nav').addEventListener('keydown', (e) => {
    const activeIdx = Math.max(0, navBtns.findIndex((b) => b.dataset.tab === uiState.activeTab));
    handleTablistKey(e, navBtns, activeIdx, (idx, opts) => setTab(navBtns[idx].dataset.tab, opts));
  });
  $('#search-input').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderSearch(e.target.value, { commitMissed: true });
  });
  $('#search-clear').addEventListener('click', () => { $('#search-input').value = ''; renderSearch(''); $('#search-input').focus(); });
  $('#cat-select').addEventListener('change', (e) => { controller.setCategory(e.target.value); renderSearch($('#search-input').value); });
  $('#btn-clear-history').addEventListener('click', () => controller.clearHistory());

  $('#consent-allow')?.addEventListener('click', async () => {
    await controller.setConsent(true, true);
    renderConsentBanner();
    const metaNode = $('#settings-app-meta');
  if (metaNode) {
    const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
    const date = controller.state.catalog?.meta?.lastUpdated || '';
    metaNode.textContent = msg('popupAppMeta', 'Yacool v{version} · อัปเดตฐานข้อมูล {date}')
      .replace('{version}', version)
      .replace('{date}', date);
  }

  renderTelemetrySettings();
  });
  $('#consent-decline')?.addEventListener('click', async () => {
    await controller.setConsent(false, true);
    renderConsentBanner();
    const metaNode = $('#settings-app-meta');
  if (metaNode) {
    const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
    const date = controller.state.catalog?.meta?.lastUpdated || '';
    metaNode.textContent = msg('popupAppMeta', 'Yacool v{version} · อัปเดตฐานข้อมูล {date}')
      .replace('{version}', version)
      .replace('{date}', date);
  }

  renderTelemetrySettings();
  });
  $('#set-telemetry-optin')?.addEventListener('click', async () => {
    await controller.setConsent(!controller.state.telemetryConsent.enabled, true);
    renderConsentBanner();
    const metaNode = $('#settings-app-meta');
  if (metaNode) {
    const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
    const date = controller.state.catalog?.meta?.lastUpdated || '';
    metaNode.textContent = msg('popupAppMeta', 'Yacool v{version} · อัปเดตฐานข้อมูล {date}')
      .replace('{version}', version)
      .replace('{date}', date);
  }

  renderTelemetrySettings();
  });
  $('#btn-telemetry-view')?.addEventListener('click', async () => {
    uiState.telemetryPreviewOpen = !uiState.telemetryPreviewOpen;
    await controller.refreshTelemetry();
  });
  $('#btn-telemetry-export')?.addEventListener('click', exportTelemetryJson);
  $('#btn-telemetry-clear')?.addEventListener('click', async () => {
    await controller.clearTelemetry();
    const metaNode = $('#settings-app-meta');
  if (metaNode) {
    const version = ext?.runtime?.getManifest?.().version || CONFIG.VERSION;
    const date = controller.state.catalog?.meta?.lastUpdated || '';
    metaNode.textContent = msg('popupAppMeta', 'Yacool v{version} · อัปเดตฐานข้อมูล {date}')
      .replace('{version}', version)
      .replace('{date}', date);
  }

  renderTelemetrySettings();
    showToast(msg('popupTelemetryCleared', 'ล้างข้อมูลสถิติและคำเสนอเพิ่มยาในเครื่องแล้ว'));
  });

  $('#detail-back').addEventListener('click', () => setTab(uiState.activeTab, { restoreFocus: true }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && controller.state.detailId) {
      e.preventDefault();
      setTab(uiState.activeTab, { restoreFocus: true });
    }
  });
  $('#detail-star').addEventListener('click', () => controller.state.detailId && toggleBookmark(controller.state.detailId));
  $('#detail-copy').addEventListener('click', copyDetail);
  $('#detail-share')?.addEventListener('click', shareDetail);
  $('#detail-speak').addEventListener('click', () => {
    const entry = controller.state.catalog?.getById(controller.state.detailId);
    if (entry) speakEntry(entry);
  });

  $('#set-font-dec').addEventListener('click', () => savePrefs({ fontStep: controller.state.prefs.fontStep - 1 }));
  $('#set-font-inc').addEventListener('click', () => savePrefs({ fontStep: controller.state.prefs.fontStep + 1 }));
  $('#set-size-reset').addEventListener('click', () => savePrefs({ windowSize: null }));
  $$('[data-rate]').forEach((b) => b.addEventListener('click', () => savePrefs({ ttsRate: Number(b.dataset.rate) })));
  $('#set-outside-close').addEventListener('click', () => savePrefs({ closeOnOutsideClick: !controller.state.prefs.closeOnOutsideClick }));
}

init();
