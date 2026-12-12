/**
 * Yacool — Redesigned Extension Main Popup (Bookmarks, Recent History,
 * Category Search across 125 drugs, 5 Themes, 4 Fonts, Read-Aloud & Copy).
 */
import { CONFIG } from './src/config.js';
import { loadDatabase } from './src/db.js';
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
};
const msg = (key, fallback = key) => ext?.i18n?.getMessage(key) || THAI_FALLBACK[key] || fallback;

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
  telemetryConsent: { enabled: false, prompted: false },
  telemetryData: null,
  telemetryPreviewOpen: false,
};

let missedLogTimer = null;
let lastLoggedMissed = '';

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
  $('#search-input').placeholder = msg('popupSearchPlaceholder', 'พิมพ์ชื่อยา หรือ อาการ เช่น พาราเซตามอล, ปวดหัว, ท้องเสีย...');
  $('#lbl-quick-symptoms').textContent = msg('popupQuickSymptomsLabel', 'อาการยอดฮิต');
  $('#consent-title').textContent = msg('popupConsentTitle', 'ช่วยพัฒนาฐานข้อมูลยา Yacool');
  $('#consent-body').textContent = msg('popupConsentBody', 'อนุญาตให้เก็บสถิติคำที่ค้นไม่เจอและรหัสยาที่ดูบ่อย (แบบไม่ระบุตัวตน ไม่เก็บ URL หน้าเว็บ) เพื่อเพิ่มยาใหม่ไหมครับ?');
  $('#consent-allow').textContent = msg('popupConsentAllow', 'อนุญาต');
  $('#consent-decline').textContent = msg('popupConsentDecline', 'ไม่เป็นไร');
  $('#lbl-theme-setting').textContent = msg('lblTheme', 'ธีมสี');
  $('#lbl-font-family').textContent = msg('lblFontFamily', 'รูปแบบตัวอักษร');
  $('#lbl-size-setting').textContent = msg('lblWindowSize', 'ขนาดหน้าต่าง');
  $('#lbl-rate-setting').textContent = msg('popupRateLabel', 'ความเร็วเสียงอ่าน');
  $('#lbl-outside-close').textContent = msg('popupCloseOutside', 'คลิกนอกหน้าต่างเพื่อปิดการ์ด');
  $('#lbl-telemetry-title').textContent = msg('popupTelemetryTitle', 'ช่วยพัฒนาฐานข้อมูลยา (Opt-in)');
  $('#lbl-telemetry-desc').textContent = msg('popupTelemetryDesc', 'เก็บเฉพาะจำนวนคำที่ค้นไม่เจอ (ผ่านตัวกรองข้อมูลส่วนตัว) และรหัสยาที่ค้นเจอ ไม่เก็บ URL หรือตัวตนผู้ใช้');
  $('#btn-telemetry-export').textContent = msg('popupTelemetryExport', 'ส่งออก JSON');
  $('#btn-telemetry-clear').textContent = msg('popupTelemetryClear', 'ล้างข้อมูล');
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
  if (name === 'settings') {
    renderSettings();
    refreshTelemetryUI();
  }
}

function makeDrugRow(entry, { showSnippet = false } = {}) {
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

  if (showSnippet && Array.isArray(entry.indications) && entry.indications[0]) {
    const snip = document.createElement('div');
    snip.className = 'pp-item-snippet';
    snip.textContent = entry.indications[0];
    bodyBtn.append(snip);
  }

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
    const empty = document.createElement('div');
    empty.className = 'pp-empty';
    empty.textContent = msg('notFoundTitle', 'ไม่พบข้อมูล').replace('{query}', q || state.activeCat);
    box.append(empty);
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

function openDetail(id) {
  const entry = state.byId.get(id);
  if (!entry) return;
  stopSpeech();
  recordHistory(id);
  recordFoundDrug(id).then((ok) => { if (ok) refreshTelemetryUI(); });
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
  toggle.textContent = on ? 'ON' : 'OFF';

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
        ? JSON.stringify(buildExportPayload(data, { extensionVersion: ext?.runtime?.getManifest?.().version || '0.1.0' }), null, 2)
        : msg('popupTelemetryEmpty', 'ยังไม่มีข้อมูลที่เก็บไว้ในเครื่อง');
    }
  }
}

async function exportTelemetryJson() {
  const data = await getTelemetryData();
  const payload = buildExportPayload(data, { extensionVersion: ext?.runtime?.getManifest?.().version || '0.1.0' });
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
  const [db, rawCatDb, savedBookmarks, savedHistory, savedPrefs, telemetryConsent, telemetryData] = await Promise.all([
    loadDatabase(),
    fetch(ext?.runtime?.getURL ? ext.runtime.getURL(CONFIG.DATABASE.PATH) : 'data/drugs_database.json').then((r) => r.json()).catch(() => ({})),
    store.get(CONFIG.UI.BOOKMARKS_KEY),
    store.get(CONFIG.UI.HISTORY_KEY),
    store.get(CONFIG.UI.PREF_KEY),
    getTelemetryConsent(),
    getTelemetryData(),
  ]);
  state.entries = db.entries;
  state.categories = Array.isArray(rawCatDb.categories) ? rawCatDb.categories : [];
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

  $$('.pp-nav-btn').forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));
  $('#search-input').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') renderSearch(e.target.value, { commitMissed: true });
  });
  $('#search-clear').addEventListener('click', () => { $('#search-input').value = ''; renderSearch(''); $('#search-input').focus(); });
  $('#btn-clear-history').addEventListener('click', async () => { state.history = []; await store.set(CONFIG.UI.HISTORY_KEY, []); renderBookmarks(); });

  $('#consent-allow').addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: true, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#consent-decline').addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: false, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#set-telemetry-optin').addEventListener('click', async () => {
    state.telemetryConsent = await setTelemetryConsent({ enabled: !state.telemetryConsent.enabled, prompted: true });
    renderConsentBanner();
    renderTelemetrySettings();
  });
  $('#btn-telemetry-view').addEventListener('click', async () => {
    state.telemetryPreviewOpen = !state.telemetryPreviewOpen;
    await refreshTelemetryUI();
  });
  $('#btn-telemetry-export').addEventListener('click', exportTelemetryJson);
  $('#btn-telemetry-clear').addEventListener('click', async () => {
    state.telemetryData = await clearTelemetryData();
    lastLoggedMissed = '';
    renderTelemetrySettings();
    showToast(msg('popupTelemetryCleared', 'ล้างข้อมูลสถิติและคำเสนอเพิ่มยาในเครื่องแล้ว'));
  });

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
