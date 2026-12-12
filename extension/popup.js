/**
 * Yacool — Extension Main Popup (Bookmarks, Recent History,
 * Category Search across 125 drugs, 5 Themes, 4 Fonts, Read-Aloud & Copy).
 */
import { CONFIG } from './src/config.js';
import { loadDatabase } from './src/db.js';
import { buildSections, formatResultText } from './src/payload.js';
import { buildIndex, search } from './src/search.js';
import {
  getTelemetryConsent,
  setTelemetryConsent,
  getTelemetryData,
  clearTelemetryData,
  recordFoundDrug,
  recordMissedQuery,
  submitDrugSuggestion,
  buildExportPayload,
} from './src/telemetry.js';

const ext = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null;
const THAI_FALLBACK = {
  themeDefault: 'บลูกลาส', themeSepia: 'ถนอมสายตา', themeMint: 'มินต์คลินิก', themeDark: 'โหมดมืด', themeContrast: 'คมชัดสูง',
  fontPlex: 'IBM Plex', fontSarabun: 'สารบัญ', fontNoto: 'Noto Sans', fontPrompt: 'Prompt',
  tagHousehold: 'ยาสามัญประจำบ้าน', tagDangerous: 'ยาอันตราย', tagControlled: 'ยาควบคุมพิเศษ', tagExternal: 'ยาใช้ภายนอก',
  popupNavLabel: 'เมนูหลัก Yacool', popupSearchLabel: 'ค้นหายา', popupClearSearch: 'ล้างคำค้นหา',
  popupCategoriesLabel: 'หมวดหมู่ยา', popupBookmarkCount: 'ยาที่บันทึกไว้ {count} รายการ',
  popupSectionTabsLabel: 'หัวข้อข้อมูลยา', popupToggleOn: 'เปิด', popupToggleOff: 'ปิด',
  btnFontDecrease: 'ลดขนาดตัวอักษร', btnFontIncrease: 'เพิ่มขนาดตัวอักษร',
  btnBookmark: 'บันทึกยานี้ไว้ดูภายหลัง', btnBookmarked: 'บันทึกแล้ว (กดเพื่อนำออก)',
};
const msg = (key, fallback = key) => ext?.i18n?.getMessage(key) || THAI_FALLBACK[key] || fallback;

const UI_THEME_KEY = 'yacoolUiTheme';
const DEFAULT_UI_THEME = 'liquid-glass';

const localStore = {
  getCached(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setCached(key, value) {
    try { localStorage.setItem(key, String(value)); } catch { /* ignore */ }
  },
  async get(key) {
    try {
      if (ext?.storage?.local) return (await ext.storage.local.get(key))[key] ?? null;
      return localStorage.getItem(key);
    } catch { return null; }
  },
  async set(key, value) {
    this.setCached(key, value);
    try {
      if (ext?.storage?.local) await ext.storage.local.set({ [key]: value });
    } catch { /* ignore */ }
  },
};

const store = {
  async get(key) {
    try {
      if (ext?.storage?.sync) return (await ext.storage.sync.get(key))[key] ?? null;
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch { return null; }
  },
  async set(key, value) {
    try {
      if (ext?.storage?.sync) await ext.storage.sync.set({ [key]: value });
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* preferences are optional */ }
  },
};

const THEME_META = [
  { id: 'default', labelKey: 'themeDefault', swatch: 'linear-gradient(135deg, #f8fafc 50%, #0f3d6e 50%)' },
  { id: 'sepia', labelKey: 'themeSepia', swatch: 'linear-gradient(135deg, #fbf7ee 50%, #5c341d 50%)' },
  { id: 'mint', labelKey: 'themeMint', swatch: 'linear-gradient(135deg, #f2fbf7 50%, #064e3b 50%)' },
  { id: 'dark', labelKey: 'themeDark', swatch: 'linear-gradient(135deg, #1e293b 50%, #7dd3fc 50%)' },
  { id: 'contrast', labelKey: 'themeContrast', swatch: 'linear-gradient(135deg, #090b10 50%, #ffd166 50%)' },
];

const state = {
  entries: [],
  categories: [],
  byId: new Map(),
  index: [],
  bookmarks: new Set(),
  history: [],
  activeCat: 'all',
  prefs: {
    fontStep: CONFIG.UI.DEFAULT_FONT_STEP,
    fontFamily: CONFIG.UI.DEFAULT_FONT,
    theme: CONFIG.UI.DEFAULT_THEME,
    highContrast: false,
    windowSize: null,
    ttsRate: CONFIG.UI.TTS_RATE,
    closeOnOutsideClick: false,
  },
  activeTab: 'bookmarks',
  detailId: null,
  lastFocusedTrigger: null,
  speaking: false,
  uiTheme: DEFAULT_UI_THEME,
  telemetryConsent: { enabled: false, prompted: false },
  telemetryData: null,
  telemetryPreviewOpen: false,
};

let missedLogTimer = null;
let lastLoggedMissed = '';

function applyUiTheme(theme, { save = false } = {}) {
  const next = theme === 'classic' ? 'classic' : 'liquid-glass';
  state.uiTheme = next;
  document.documentElement.dataset.theme = next;
  localStore.setCached(UI_THEME_KEY, next);
  const isGlass = next === 'liquid-glass';
  const toggle = $('#pp-ui-theme-toggle');
  const label = $('#pp-ui-theme-label');
  if (toggle) toggle.setAttribute('aria-pressed', String(isGlass));
  if (label) label.textContent = isGlass ? 'Liquid Glass' : 'Classic';
  $$('[data-ui-theme]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.uiTheme === next));
  });
  if (save) localStore.set(UI_THEME_KEY, next);
}

function initSpecularTracking() {
  const selector = '.pp-item, .pp-setting-card, .pp-preview-card, .pp-detail-card, .pp-ui-toggle, .pp-btn';
  let activeEl = null;
  document.addEventListener('pointermove', (e) => {
    if (state.uiTheme !== 'liquid-glass') return;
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

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const clampFontStep = (step) => Math.min(Math.max(Number(step) || 0, 0), CONFIG.UI.FONT_SCALES.length - 1);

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

function stopSpeech() {
  state.speaking = false;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  const btn = $('#detail-speak');
  if (btn) {
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = `🔊 ${msg('lblSpeak', 'ฟังเสียง')}`;
  }
}

function speakEntry(entry) {
  if (typeof speechSynthesis === 'undefined' || !entry) return;
  if (state.speaking) { stopSpeech(); return; }
  stopSpeech();

  const parts = [entry.thai_name];
  for (const sec of buildSections(entry, (k) => msg(k))) {
    parts.push(sec.label, ...sec.items);
    for (const sub of sec.subSections) parts.push(sub.label, ...sub.items);
  }
  state.speaking = true;
  const btn = $('#detail-speak');
  btn.setAttribute('aria-pressed', 'true');
  btn.textContent = `⏹ ${msg('lblStopSpeak', 'หยุดเสียง')}`;

  parts.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = CONFIG.UI.TTS_LANG;
    u.rate = Number(state.prefs.ttsRate) || 0.9;
    if (i === parts.length - 1) u.onend = () => stopSpeech();
    u.onerror = () => stopSpeech();
    speechSynthesis.speak(u);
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
    '#detail-speak': `🔊 ${msg('lblSpeak', 'ฟังเสียง')}`,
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
    '#set-font-dec': msg('btnFontDecrease', 'ลดขนาดตัวอักษร'),
    '#set-font-inc': msg('btnFontIncrease', 'เพิ่มขนาดตัวอักษร'),
  };
  for (const [sel, label] of Object.entries(ariaMap)) {
    const node = $(sel);
    if (node) node.setAttribute('aria-label', label);
  }
  $('#search-input').placeholder = msg('popupSearchPlaceholder', 'พิมพ์ชื่อยา หรือ อาการ เช่น พาราเซตามอล, ปวดหัว, ท้องเสีย...');
}

function buildSettingPickers() {
  $('#theme-grid').replaceChildren(
    ...THEME_META.map((th) => {
      const dot = el('span', { class: 'pp-theme-dot' });
      dot.style.background = th.swatch;
      return el(
        'button',
        {
          type: 'button',
          class: 'pp-theme-btn',
          'data-theme-id': th.id,
          onclick: () => {
            state.prefs.theme = th.id;
            state.prefs.highContrast = th.id === 'contrast';
            savePrefs();
          },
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
          onclick: () => { state.prefs.fontFamily = f.id; savePrefs(); },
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
      state.activeCat = 'all';
      renderCategories();
      renderSearch(next);
    });
    bar.append(btn);
  });
}

function renderCategories() {
  const select = $('#cat-select');
  const options = [
    { id: 'all', label: `${msg('popupAllCategories', 'ทั้งหมด')} (${state.entries.length})` },
    ...state.categories.map((cat) => ({ id: cat.id, label: cat.thai_name })),
  ];
  select.replaceChildren(
    ...options.map((cat) => el('option', { value: cat.id, text: cat.label })),
  );
  select.value = state.activeCat;
}

function renderHeaderCount() {
  const count = state.bookmarks.size;
  const badge = $('#pp-bookmark-count');
  badge.textContent = `★ ${count}`;
  badge.setAttribute('aria-label', msg('popupBookmarkCount', 'ยาที่บันทึกไว้ {count} รายการ').replace('{count}', String(count)));
  $('#pp-db-count').textContent = `${state.entries.length} รายการ`;
}

function setTab(name, { focus = false, restoreFocus = false } = {}) {
  stopSpeech();
  state.activeTab = name;
  state.detailId = null;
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
    refreshTelemetryUI();
  }
  if (restoreFocus && state.lastFocusedTrigger?.isConnected) {
    state.lastFocusedTrigger.focus();
    state.lastFocusedTrigger = null;
  }
}

function makeDrugRow(entry, { showSnippet = false } = {}) {
  const star = el('button', {
    type: 'button',
    class: 'pp-btn pp-star',
    onclick: () => toggleBookmark(entry.id),
  });
  setStarState(star, state.bookmarks.has(entry.id));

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
  const items = [...state.bookmarks].map((id) => state.byId.get(id)).filter(Boolean);
  $('#bookmarks-list').replaceChildren(
    ...(items.length
      ? items.map(makeDrugRow)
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

  const recentItems = state.history.map((id) => state.byId.get(id)).filter(Boolean);
  $('#recent-block').hidden = recentItems.length === 0;
  $('#recent-list').replaceChildren(...recentItems.map(makeDrugRow));
}

function scheduleMissedLog(q, immediate = false) {
  clearTimeout(missedLogTimer);
  if (!q || q === lastLoggedMissed) return;
  const run = async () => {
    const current = $('#search-input')?.value?.trim() || '';
    if (current !== q || q === lastLoggedMissed) return;
    lastLoggedMissed = q;
    const res = await recordMissedQuery(q);
    if (res?.recorded) refreshTelemetryUI();
  };
  if (immediate) run();
  else missedLogTimer = setTimeout(run, 1500);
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

  const submit = async () => {
    const res = await submitDrugSuggestion(input.value, { source: 'popup' });
    if (res.ok) {
      const text = msg('suggestSent', 'บันทึกคำเสนอเพิ่มยา “{query}” เรียบร้อยแล้ว ขอบคุณครับ').replace('{query}', res.term);
      status.textContent = text;
      status.dataset.state = 'ok';
      status.hidden = false;
      input.disabled = true;
      btn.disabled = true;
      showToast(text);
      refreshTelemetryUI();
    } else {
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
  const q = String(query ?? '').trim();
  $('#search-clear').hidden = q.length === 0;
  renderQuickSymptoms(q);

  const searchRes = q
    ? search(q, state.index, {
        maxResults: 30,
        minSymptomContainLength: CONFIG.SEARCH.MIN_SYMPTOM_CONTAIN_LENGTH,
      })
    : { matchMode: 'none', results: [] };
  const isSymptomMode = searchRes.matchMode === 'symptom';
  let items = q ? searchRes.results.map((r) => r.entry) : state.entries;
  if (state.activeCat !== 'all') items = items.filter((e) => e.category_id === state.activeCat);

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

  $('#search-meta').textContent = `${items.length} รายการ`;
  if (items.length === 0) {
    box.append(el('div', { class: 'pp-empty', text: msg('notFoundTitle', 'ไม่พบข้อมูล').replace('{query}', q || state.activeCat) }));
    if (q && searchRes.results.length === 0) {
      box.append(buildPopupSuggestBox(q));
      scheduleMissedLog(q, commitMissed);
    }
    return;
  }
  clearTimeout(missedLogTimer);
  items.forEach((entry) => box.append(makeDrugRow(entry, { showSnippet: isSymptomMode })));
}

async function recordHistory(id) {
  state.history = [id, ...state.history.filter((x) => x !== id)].slice(0, CONFIG.UI.MAX_HISTORY);
  await store.set(CONFIG.UI.HISTORY_KEY, state.history);
}

function openDetail(id, triggerEl = null) {
  const entry = state.byId.get(id);
  if (!entry) return;
  stopSpeech();
  recordHistory(id);
  recordFoundDrug(id).then((ok) => { if (ok) refreshTelemetryUI(); });
  state.detailId = id;
  if (triggerEl) state.lastFocusedTrigger = triggerEl;
  for (const name of ['bookmarks', 'search', 'settings']) $(`#view-${name}`).hidden = true;
  $('#view-detail').hidden = false;
  setStarState($('#detail-star'), state.bookmarks.has(id));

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
    ),
  );
  titleEl.focus();
}

async function copyDetail() {
  const entry = state.byId.get(state.detailId);
  if (!entry) return;
  const text = formatResultText(entry.thai_name, entry.generic_name, buildSections(entry, (k) => msg(k)));
  await navigator.clipboard?.writeText(text).catch(() => {});
  showToast(msg('copiedNotice', 'คัดลอกข้อมูลยาแล้ว'));
}

async function toggleBookmark(id) {
  const added = !state.bookmarks.has(id);
  if (added) state.bookmarks.add(id);
  else state.bookmarks.delete(id);
  await store.set(CONFIG.UI.BOOKMARKS_KEY, [...state.bookmarks]);
  renderHeaderCount();
  showToast(msg(added ? 'bookmarkAdded' : 'bookmarkRemoved'));
  if (state.detailId === id) setStarState($('#detail-star'), added);
  else if (state.activeTab === 'bookmarks') renderBookmarks();
  else if (state.activeTab === 'search') renderSearch($('#search-input').value);
}

function renderSettings() {
  const scales = CONFIG.UI.FONT_SCALES;
  const step = clampFontStep(state.prefs.fontStep);
  const pct = `${Math.round(scales[step] * 100)}%`;
  $('#set-font-val').textContent = pct;
  $('#preview-meta').textContent = pct;
  document.documentElement.style.setProperty('--scale', String(scales[step]));
  $('#set-font-dec').disabled = step === 0;
  $('#set-font-inc').disabled = step === scales.length - 1;

  const theme = state.prefs.theme || (state.prefs.highContrast ? 'contrast' : 'default');
  document.body.dataset.theme = theme;
  $$('.pp-theme-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeId === theme)));

  const fontId = state.prefs.fontFamily || CONFIG.UI.DEFAULT_FONT;
  document.body.dataset.font = fontId;
  $$('.pp-font-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fontId === fontId)));

  const ws = state.prefs.windowSize;
  $('#set-size-val').textContent = ws?.width && ws?.height ? `${ws.width} × ${ws.height} px` : msg('windowSizeAuto', 'อัตโนมัติ');
  $('#set-size-reset').disabled = !ws;
  $$('[data-rate]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === Number(state.prefs.ttsRate))));

  const outsideOn = Boolean(state.prefs.closeOnOutsideClick);
  $('#set-outside-close').setAttribute('aria-pressed', String(outsideOn));
  $('#set-outside-close').textContent = outsideOn ? msg('popupToggleOn', 'เปิด') : msg('popupToggleOff', 'ปิด');

  renderTelemetrySettings();
}

function renderConsentBanner() {
  const banner = $('#consent-banner');
  if (!banner) return;
  banner.hidden = Boolean(state.telemetryConsent?.prompted);
}

async function refreshTelemetryUI() {
  state.telemetryData = await getTelemetryData();
  renderTelemetrySettings();
}

function renderTelemetrySettings() {
  const toggle = $('#set-telemetry-optin');
  const summary = $('#telemetry-summary');
  const viewBtn = $('#btn-telemetry-view');
  const preview = $('#telemetry-preview');
  if (!toggle || !summary) return;

  const on = Boolean(state.telemetryConsent?.enabled);
  toggle.setAttribute('aria-pressed', String(on));
  toggle.textContent = on ? msg('popupToggleOn', 'เปิด') : msg('popupToggleOff', 'ปิด');

  const data = state.telemetryData || { missedQueries: {}, foundCounts: {}, suggestions: [] };
  const missedCount = Object.keys(data.missedQueries || {}).length;
  const suggestedCount = (data.suggestions || []).length;
  const foundTotal = Object.values(data.foundCounts || {}).reduce((acc, n) => acc + (Number(n) || 0), 0);
  summary.textContent = msg(
    'popupTelemetrySummary',
    'ค้นไม่เจอ {missed} คำ · เสนอเพิ่มยา {suggested} รายการ · สถิติยาที่ดู {found} ครั้ง',
  )
    .replace('{missed}', String(missedCount))
    .replace('{suggested}', String(suggestedCount))
    .replace('{found}', String(foundTotal));

  if (viewBtn && preview) {
    viewBtn.textContent = msg(
      state.telemetryPreviewOpen ? 'popupTelemetryHide' : 'popupTelemetryView',
      state.telemetryPreviewOpen ? 'ซ่อนข้อมูล' : 'ดูข้อมูล',
    );
    preview.hidden = !state.telemetryPreviewOpen;
    if (state.telemetryPreviewOpen) {
      const hasAny = missedCount > 0 || suggestedCount > 0 || foundTotal > 0;
      preview.textContent = hasAny
        ? JSON.stringify(buildExportPayload(data, { extensionVersion: ext?.runtime?.getManifest?.().version || '0.4.0' }), null, 2)
        : msg('popupTelemetryEmpty', 'ยังไม่มีข้อมูลที่เก็บไว้ในเครื่อง');
    }
  }
}

async function exportTelemetryJson() {
  const data = await getTelemetryData();
  const payload = buildExportPayload(data, { extensionVersion: ext?.runtime?.getManifest?.().version || '0.4.0' });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yacool-telemetry-${payload.exportedDate}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(msg('popupTelemetryExported', 'ดาวน์โหลดไฟล์สถิติ JSON แล้ว'));
}

async function savePrefs() {
  await store.set(CONFIG.UI.PREF_KEY, { ...state.prefs });
  renderSettings();
}

async function init() {
  applyLabels();
  buildSettingPickers();
  applyUiTheme(localStore.getCached(UI_THEME_KEY) || DEFAULT_UI_THEME, { save: false });
  initSpecularTracking();
  let db, savedBookmarks, savedHistory, savedPrefs, savedUiTheme, telemetryConsent, telemetryData;
  try {
    [db, savedBookmarks, savedHistory, savedPrefs, savedUiTheme, telemetryConsent, telemetryData] = await Promise.all([
      loadDatabase(),
      store.get(CONFIG.UI.BOOKMARKS_KEY),
      store.get(CONFIG.UI.HISTORY_KEY),
      store.get(CONFIG.UI.PREF_KEY),
      localStore.get(UI_THEME_KEY),
      getTelemetryConsent(),
      getTelemetryData(),
    ]);
  } catch (err) {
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
  if (savedUiTheme) applyUiTheme(savedUiTheme, { save: false });
  state.entries = db.entries;
  state.categories = db.categories;
  state.byId = new Map(db.entries.map((e) => [e.id, e]));
  state.index = buildIndex(db.entries);
  state.bookmarks = new Set(Array.isArray(savedBookmarks) ? savedBookmarks : []);
  state.history = Array.isArray(savedHistory) ? savedHistory : [];
  state.telemetryConsent = telemetryConsent;
  state.telemetryData = telemetryData;
  if (savedPrefs && typeof savedPrefs === 'object') {
    state.prefs = { ...state.prefs, ...savedPrefs };
    if (!savedPrefs.theme && savedPrefs.highContrast) state.prefs.theme = 'contrast';
  }

  renderHeaderCount();
  renderConsentBanner();
  renderQuickSymptoms();
  renderCategories();
  renderSettings();
  const hashTab = new URLSearchParams(location.hash.slice(1)).get('tab');
  setTab(['bookmarks', 'search', 'settings'].includes(hashTab) ? hashTab : 'bookmarks');

  $('#pp-ui-theme-toggle')?.addEventListener('click', () => {
    applyUiTheme(state.uiTheme === 'liquid-glass' ? 'classic' : 'liquid-glass', { save: true });
  });
  $$('[data-ui-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyUiTheme(btn.dataset.uiTheme, { save: true }));
  });
  if (ext?.storage?.onChanged) {
    ext.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[UI_THEME_KEY]?.newValue) {
        applyUiTheme(changes[UI_THEME_KEY].newValue, { save: false });
      }
    });
  }

  const navBtns = $$('.pp-nav-btn');
  navBtns.forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  $('#pp-nav').addEventListener('keydown', (e) => {
    const activeIdx = Math.max(0, navBtns.findIndex((b) => b.dataset.tab === state.activeTab));
    handleTablistKey(e, navBtns, activeIdx, (idx, opts) => setTab(navBtns[idx].dataset.tab, opts));
  });
  $('#search-input').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderSearch(e.target.value, { commitMissed: true });
  });
  $('#search-clear').addEventListener('click', () => { $('#search-input').value = ''; renderSearch(''); $('#search-input').focus(); });
  $('#cat-select').addEventListener('change', (e) => { state.activeCat = e.target.value; renderSearch($('#search-input').value); });
  $('#btn-clear-history').addEventListener('click', async () => { state.history = []; await store.set(CONFIG.UI.HISTORY_KEY, []); renderBookmarks(); });

  $('#consent-allow')?.addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: true, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#consent-decline')?.addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: false, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#set-telemetry-optin')?.addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: !state.telemetryConsent.enabled, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#btn-telemetry-view')?.addEventListener('click', async () => {
    state.telemetryPreviewOpen = !state.telemetryPreviewOpen;
    await refreshTelemetryUI();
  });
  $('#btn-telemetry-export')?.addEventListener('click', exportTelemetryJson);
  $('#btn-telemetry-clear')?.addEventListener('click', async () => {
    state.telemetryData = await clearTelemetryData();
    lastLoggedMissed = '';
    renderTelemetrySettings();
    showToast(msg('popupTelemetryCleared', 'ล้างข้อมูลสถิติและคำเสนอเพิ่มยาในเครื่องแล้ว'));
  });

  $('#detail-back').addEventListener('click', () => setTab(state.activeTab, { restoreFocus: true }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.detailId) {
      e.preventDefault();
      setTab(state.activeTab, { restoreFocus: true });
    }
  });
  $('#detail-star').addEventListener('click', () => state.detailId && toggleBookmark(state.detailId));
  $('#detail-copy').addEventListener('click', copyDetail);
  $('#detail-speak').addEventListener('click', () => state.detailId && speakEntry(state.byId.get(state.detailId)));

  $('#set-font-dec').addEventListener('click', () => { state.prefs.fontStep = clampFontStep(state.prefs.fontStep - 1); savePrefs(); });
  $('#set-font-inc').addEventListener('click', () => { state.prefs.fontStep = clampFontStep(state.prefs.fontStep + 1); savePrefs(); });
  $('#set-size-reset').addEventListener('click', () => { state.prefs.windowSize = null; savePrefs(); });
  $$('[data-rate]').forEach((b) => b.addEventListener('click', () => { state.prefs.ttsRate = Number(b.dataset.rate); savePrefs(); }));
  $('#set-outside-close').addEventListener('click', () => { state.prefs.closeOnOutsideClick = !state.prefs.closeOnOutsideClick; savePrefs(); });
}

init();
