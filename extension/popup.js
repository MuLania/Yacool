/**
 * Yacool — Redesigned Extension Main Popup (Bookmarks, Recent History,
 * Category Search across 125 drugs, 5 Themes, 4 Fonts, Read-Aloud & Copy).
 */
import { CONFIG } from './src/config.js';
import { loadDatabase } from './src/db.js';
import { buildIndex, search } from './src/search.js';

const ext = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome : null;
const THAI_FALLBACK = {
  themeDefault: 'บลูกลาส', themeSepia: 'ถนอมสายตา', themeMint: 'มินต์คลินิก', themeDark: 'โหมดมืด', themeContrast: 'คมชัดสูง',
  fontPlex: 'IBM Plex', fontSarabun: 'สารบัญ', fontNoto: 'Noto Sans', fontPrompt: 'Prompt',
  tagHousehold: 'ยาสามัญประจำบ้าน', tagDangerous: 'ยาอันตราย', tagControlled: 'ยาควบคุมพิเศษ', tagExternal: 'ยาใช้ภายนอก',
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
    } catch { /* ignore */ }
  },
};

const THEME_META = [
  { id: 'default', labelKey: 'themeDefault', swatch: 'linear-gradient(135deg, #f8fafc 50%, #0f3d6e 50%)' },
  { id: 'sepia', labelKey: 'themeSepia', swatch: 'linear-gradient(135deg, #fbf7ee 50%, #5c341d 50%)' },
  { id: 'mint', labelKey: 'themeMint', swatch: 'linear-gradient(135deg, #f2fbf7 50%, #064e3b 50%)' },
  { id: 'dark', labelKey: 'themeDark', swatch: 'linear-gradient(135deg, #1e293b 50%, #7dd3fc 50%)' },
  { id: 'contrast', labelKey: 'themeContrast', swatch: 'linear-gradient(135deg, #090b10 50%, #ffd166 50%)' },
];

const TAG_KEY = {
  household: 'tagHousehold',
  dangerous: 'tagDangerous',
  controlled: 'tagControlled',
  external: 'tagExternal',
};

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
  speaking: false,
  uiTheme: DEFAULT_UI_THEME,
};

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

let toastTimer = null;
function showToast(text) {
  const el = $('#pp-toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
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
  for (const sec of CONFIG.SECTIONS) {
    const items = entry[sec.key];
    if (!Array.isArray(items) || items.length === 0) continue;
    const labelKey = sec.labelByRoute?.[entry.route] ?? sec.labelKey;
    parts.push(msg(labelKey, sec.key), ...items);
    for (const sub of sec.subSections ?? []) {
      const subItems = entry[sub.key];
      if (Array.isArray(subItems) && subItems.length) parts.push(msg(sub.labelKey, sub.key), ...subItems);
    }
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
  $('#tab-bookmarks').textContent = msg('popupTabBookmarks', 'ที่บันทึกไว้');
  $('#tab-search').textContent = msg('popupTabSearch', 'ค้นหายา');
  $('#tab-settings').textContent = msg('popupTabSettings', 'ตั้งค่า');
  $('#lbl-recent-title').textContent = msg('popupRecentTitle', 'ดูล่าสุด');
  $('#btn-clear-history').textContent = msg('popupClearHistory', 'ล้างประวัติ');
  $('#search-input').placeholder = msg('popupSearchPlaceholder', 'พิมพ์ชื่อยา...');
  $('#lbl-theme-setting').textContent = msg('lblTheme', 'ธีมสี');
  $('#lbl-font-family').textContent = msg('lblFontFamily', 'รูปแบบตัวอักษร');
  $('#lbl-size-setting').textContent = msg('lblWindowSize', 'ขนาดหน้าต่าง');
  $('#lbl-rate-setting').textContent = msg('popupRateLabel', 'ความเร็วเสียงอ่าน');
  $('#lbl-outside-close').textContent = msg('popupCloseOutside', 'คลิกนอกหน้าต่างเพื่อปิดการ์ด');
  $('#settings-hint').textContent = msg('popupSettingsHint', '');
  $('#settings-preview-text').textContent = msg('popupPreviewText', 'ตัวอย่าง: ยาพาราเซตามอล 500 มก.');
  $('#detail-back').textContent = `← ${msg('popupBack', 'กลับ')}`;
  $('#detail-copy').textContent = msg('btnCopy', 'คัดลอก').replace('ข้อมูลยา', '');
  $('#detail-speak').textContent = `🔊 ${msg('lblSpeak', 'ฟังเสียง')}`;
  $('#set-size-reset').textContent = msg('resetWindowSize', 'รีเซ็ตขนาดเริ่มต้น');
}

function buildSettingPickers() {
  const themeGrid = $('#theme-grid');
  themeGrid.replaceChildren();
  THEME_META.forEach((th) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pp-theme-btn';
    btn.dataset.themeId = th.id;
    const dot = document.createElement('span');
    dot.className = 'pp-theme-dot';
    dot.style.background = th.swatch;
    const label = document.createElement('span');
    label.textContent = msg(th.labelKey, th.id);
    btn.append(dot, label);
    btn.addEventListener('click', () => {
      state.prefs.theme = th.id;
      state.prefs.highContrast = th.id === 'contrast';
      savePrefs();
    });
    themeGrid.append(btn);
  });

  const fontGrid = $('#font-grid');
  fontGrid.replaceChildren();
  CONFIG.UI.FONTS.forEach((f) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pp-font-btn';
    btn.dataset.fontId = f.id;
    btn.style.fontFamily = f.stack;
    const name = document.createElement('strong');
    const rawLabel = msg(f.labelKey, f.id);
    name.textContent = rawLabel.replace(/\s*\(.*\)$/, '');
    const sample = document.createElement('small');
    sample.textContent = f.sample;
    btn.append(name, sample);
    btn.addEventListener('click', () => {
      state.prefs.fontFamily = f.id;
      savePrefs();
    });
    fontGrid.append(btn);
  });
}

function renderCategories() {
  const bar = $('#cat-bar');
  bar.replaceChildren();
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'pp-cat-pill';
  allBtn.textContent = msg('popupAllCategories', 'ทั้งหมด');
  allBtn.setAttribute('aria-pressed', String(state.activeCat === 'all'));
  allBtn.addEventListener('click', () => { state.activeCat = 'all'; renderCategories(); renderSearch($('#search-input').value); });
  bar.append(allBtn);

  state.categories.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pp-cat-pill';
    btn.textContent = cat.thai_name.replace(/^ยา/, '').slice(0, 22);
    btn.title = cat.thai_name;
    btn.setAttribute('aria-pressed', String(state.activeCat === cat.id));
    btn.addEventListener('click', () => { state.activeCat = cat.id; renderCategories(); renderSearch($('#search-input').value); });
    bar.append(btn);
  });
}

function renderHeaderCount() {
  $('#pp-bookmark-count').textContent = `★ ${state.bookmarks.size}`;
  $('#pp-db-count').textContent = `${state.entries.length} รายการ`;
}

function setTab(name) {
  stopSpeech();
  state.activeTab = name;
  state.detailId = null;
  $('#view-detail').hidden = true;
  $$('.pp-nav-btn').forEach((btn) => btn.setAttribute('aria-selected', String(btn.dataset.tab === name)));
  for (const id of ['bookmarks', 'search', 'settings']) $(`#view-${id}`).hidden = id !== name;
  if (name === 'bookmarks') renderBookmarks();
  if (name === 'search') renderSearch($('#search-input').value);
  if (name === 'settings') renderSettings();
}

function makeDrugRow(entry) {
  const saved = state.bookmarks.has(entry.id);
  const row = document.createElement('div');
  row.className = 'pp-item';

  const bodyBtn = document.createElement('button');
  bodyBtn.type = 'button';
  bodyBtn.className = 'pp-item-body';
  bodyBtn.addEventListener('click', () => openDetail(entry.id));

  const top = document.createElement('div');
  top.className = 'pp-item-top';
  const title = document.createElement('span');
  title.className = 'pp-item-title';
  title.textContent = entry.thai_name;
  top.append(title);

  if (entry.safety_tag && TAG_KEY[entry.safety_tag]) {
    const tag = document.createElement('span');
    tag.className = `pp-tag pp-tag-${entry.safety_tag}`;
    tag.textContent = msg(TAG_KEY[entry.safety_tag], entry.safety_tag);
    top.append(tag);
  }

  const sub = document.createElement('div');
  sub.className = 'pp-item-sub';
  sub.textContent = entry.generic_name || '';
  bodyBtn.append(top, sub);

  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'pp-btn pp-star';
  star.setAttribute('aria-pressed', String(saved));
  star.setAttribute('aria-label', msg(saved ? 'btnBookmarked' : 'btnBookmark'));
  star.textContent = saved ? '★' : '☆';
  star.addEventListener('click', () => toggleBookmark(entry.id));

  row.append(bodyBtn, star);
  return row;
}

function renderBookmarks() {
  const box = $('#bookmarks-list');
  box.replaceChildren();
  const items = [...state.bookmarks].map((id) => state.byId.get(id)).filter(Boolean);
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'pp-empty';
    empty.textContent = msg('popupBookmarksEmpty', 'ยังไม่มีรายการยาที่บันทึกไว้');
    box.append(empty);
  } else {
    items.forEach((entry) => box.append(makeDrugRow(entry)));
  }

  const recentItems = state.history.map((id) => state.byId.get(id)).filter(Boolean);
  const recentBlock = $('#recent-block');
  const recentList = $('#recent-list');
  recentList.replaceChildren();
  recentBlock.hidden = recentItems.length === 0;
  recentItems.forEach((entry) => recentList.append(makeDrugRow(entry)));
}

function renderSearch(query) {
  const box = $('#search-list');
  box.replaceChildren();
  const q = String(query ?? '').trim();
  $('#search-clear').hidden = q.length === 0;

  let items = q ? search(q, state.index, { maxResults: 30 }).results.map((r) => r.entry) : state.entries;
  if (state.activeCat !== 'all') items = items.filter((e) => e.category_id === state.activeCat);

  $('#search-meta').textContent = `${items.length} รายการ`;
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'pp-empty';
    empty.textContent = msg('notFoundTitle', 'ไม่พบข้อมูล').replace('{query}', q || state.activeCat);
    box.append(empty);
    return;
  }
  items.forEach((entry) => box.append(makeDrugRow(entry)));
}

async function recordHistory(id) {
  state.history = [id, ...state.history.filter((x) => x !== id)].slice(0, CONFIG.UI.MAX_HISTORY);
  await store.set(CONFIG.UI.HISTORY_KEY, state.history);
}

function openDetail(id) {
  const entry = state.byId.get(id);
  if (!entry) return;
  stopSpeech();
  recordHistory(id);
  state.detailId = id;
  for (const name of ['bookmarks', 'search', 'settings']) $(`#view-${name}`).hidden = true;
  $('#view-detail').hidden = false;

  const saved = state.bookmarks.has(id);
  const star = $('#detail-star');
  star.setAttribute('aria-pressed', String(saved));
  star.textContent = saved ? '★' : '☆';

  const host = $('#detail-content');
  host.replaceChildren();
  const card = document.createElement('div');
  card.className = 'pp-detail-card';

  if (entry.safety_tag && TAG_KEY[entry.safety_tag]) {
    const tag = document.createElement('span');
    tag.className = `pp-tag pp-tag-${entry.safety_tag}`;
    tag.textContent = msg(TAG_KEY[entry.safety_tag], entry.safety_tag);
    card.append(tag);
  }

  const title = document.createElement('h2');
  title.className = 'pp-detail-title';
  title.textContent = entry.thai_name;
  const sub = document.createElement('p');
  sub.className = 'pp-detail-sub';
  sub.textContent = entry.generic_name || '';
  card.append(title, sub);

  const secs = CONFIG.SECTIONS
    .map((sec) => {
      const items = entry[sec.key];
      if (!Array.isArray(items) || items.length === 0) return null;
      const labelKey = sec.labelByRoute?.[entry.route] ?? sec.labelKey;
      return { sec, label: msg(labelKey, sec.key), items };
    })
    .filter(Boolean);

  const tabBar = document.createElement('div');
  tabBar.className = 'pp-sec-tabs';
  tabBar.setAttribute('role', 'tablist');
  const panels = [];

  secs.forEach((item, idx) => {
    const tBtn = document.createElement('button');
    tBtn.type = 'button';
    tBtn.className = 'pp-sec-tab';
    tBtn.setAttribute('role', 'tab');
    tBtn.setAttribute('aria-selected', String(idx === 0));
    tBtn.textContent = item.label;
    tBtn.addEventListener('click', () => {
      tabBar.querySelectorAll('.pp-sec-tab').forEach((b, j) => b.setAttribute('aria-selected', String(j === idx)));
      panels.forEach((p, j) => { p.hidden = j !== idx; });
    });
    tabBar.append(tBtn);

    const panel = document.createElement('div');
    panel.className = 'pp-detail-sec';
    panel.dataset.tone = item.sec.tone;
    panel.hidden = idx !== 0;
    const ul = document.createElement('ul');
    item.items.forEach((txt) => {
      const li = document.createElement('li');
      li.textContent = txt;
      ul.append(li);
    });
    panel.append(ul);

    for (const subSec of item.sec.subSections ?? []) {
      const subItems = entry[subSec.key];
      if (!Array.isArray(subItems) || subItems.length === 0) continue;
      const sh = document.createElement('h4');
      sh.className = 'pp-subhead';
      sh.textContent = `↺ ${msg(subSec.labelKey, subSec.key)}`;
      const sul = document.createElement('ul');
      subItems.forEach((txt) => {
        const li = document.createElement('li');
        li.textContent = txt;
        sul.append(li);
      });
      panel.append(sh, sul);
    }
    panels.push(panel);
  });

  card.append(tabBar, ...panels);
  host.append(card);
}

async function copyDetail() {
  const entry = state.byId.get(state.detailId);
  if (!entry) return;
  const lines = [entry.thai_name, entry.generic_name].filter(Boolean);
  for (const sec of CONFIG.SECTIONS) {
    const items = entry[sec.key];
    if (!Array.isArray(items) || items.length === 0) continue;
    lines.push('', `[${msg(sec.labelByRoute?.[entry.route] ?? sec.labelKey)}]`, ...items.map((x) => `• ${x}`));
    for (const sub of sec.subSections ?? []) {
      const subItems = entry[sub.key];
      if (Array.isArray(subItems) && subItems.length) lines.push(`${msg(sub.labelKey)}:`, ...subItems.map((x) => `• ${x}`));
    }
  }
  await navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
  showToast(msg('copiedNotice', 'คัดลอกข้อมูลยาแล้ว'));
}

async function toggleBookmark(id) {
  const added = !state.bookmarks.has(id);
  if (added) state.bookmarks.add(id);
  else state.bookmarks.delete(id);
  await store.set(CONFIG.UI.BOOKMARKS_KEY, [...state.bookmarks]);
  renderHeaderCount();
  showToast(msg(added ? 'bookmarkAdded' : 'bookmarkRemoved'));
  if (state.detailId === id) {
    $('#detail-star').setAttribute('aria-pressed', String(added));
    $('#detail-star').textContent = added ? '★' : '☆';
  } else if (state.activeTab === 'bookmarks') {
    renderBookmarks();
  } else if (state.activeTab === 'search') {
    renderSearch($('#search-input').value);
  }
}

function renderSettings() {
  const scales = CONFIG.UI.FONT_SCALES;
  const step = Math.min(Math.max(Number(state.prefs.fontStep) || 0, 0), scales.length - 1);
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
  $('#set-outside-close').textContent = outsideOn ? 'ON' : 'OFF';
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
  let db, rawCatDb, savedBookmarks, savedHistory, savedPrefs, savedUiTheme;
  try {
    [db, rawCatDb, savedBookmarks, savedHistory, savedPrefs, savedUiTheme] = await Promise.all([
      loadDatabase(),
      fetch(ext?.runtime?.getURL ? ext.runtime.getURL(CONFIG.DATABASE.PATH) : 'data/drugs_database.json').then((r) => r.json()).catch(() => ({})),
      store.get(CONFIG.UI.BOOKMARKS_KEY),
      store.get(CONFIG.UI.HISTORY_KEY),
      store.get(CONFIG.UI.PREF_KEY),
      localStore.get(UI_THEME_KEY),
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
  state.categories = Array.isArray(rawCatDb.categories) ? rawCatDb.categories : [];
  state.byId = new Map(db.entries.map((e) => [e.id, e]));
  state.index = buildIndex(db.entries);
  state.bookmarks = new Set(Array.isArray(savedBookmarks) ? savedBookmarks : []);
  state.history = Array.isArray(savedHistory) ? savedHistory : [];
  if (savedPrefs && typeof savedPrefs === 'object') {
    state.prefs = { ...state.prefs, ...savedPrefs };
    if (!savedPrefs.theme && savedPrefs.highContrast) state.prefs.theme = 'contrast';
  }

  renderHeaderCount();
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

  $$('.pp-nav-btn').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  $('#search-input').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#search-clear').addEventListener('click', () => { $('#search-input').value = ''; renderSearch(''); $('#search-input').focus(); });
  $('#btn-clear-history').addEventListener('click', async () => { state.history = []; await store.set(CONFIG.UI.HISTORY_KEY, []); renderBookmarks(); });

  $('#detail-back').addEventListener('click', () => setTab(state.activeTab));
  $('#detail-star').addEventListener('click', () => state.detailId && toggleBookmark(state.detailId));
  $('#detail-copy').addEventListener('click', copyDetail);
  $('#detail-speak').addEventListener('click', () => state.detailId && speakEntry(state.byId.get(state.detailId)));

  $('#set-font-dec').addEventListener('click', () => { state.prefs.fontStep = Math.max(0, state.prefs.fontStep - 1); savePrefs(); });
  $('#set-font-inc').addEventListener('click', () => { state.prefs.fontStep = Math.min(CONFIG.UI.FONT_SCALES.length - 1, state.prefs.fontStep + 1); savePrefs(); });
  $('#set-size-reset').addEventListener('click', () => { state.prefs.windowSize = null; savePrefs(); });
  $$('[data-rate]').forEach((b) => b.addEventListener('click', () => { state.prefs.ttsRate = Number(b.dataset.rate); savePrefs(); }));
  $('#set-outside-close').addEventListener('click', () => { state.prefs.closeOnOutsideClick = !state.prefs.closeOnOutsideClick; savePrefs(); });
}

init();
