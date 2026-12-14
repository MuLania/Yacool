/*
 * Yacool — content script (pop-up card UI).
 *
 * Injected on demand by background.js, which then sends a YACOOL_SHOW message
 * with everything the card needs (results, labels, settings, CSS). This file
 * only renders — it never searches or reads the database — so the data, the
 * wording (_locales) and the sections (src/config.js) can all change without
 * touching this file.
 *
 * The card lives in a closed Shadow DOM so the host page's CSS cannot break it
 * and our CSS cannot leak into the page.
 *
 * It also runs outside the extension (viewer.html fallback window and
 * design/prototype.html) through window.__yacoolCard.show(payload, options).
 */
(() => {
  'use strict';

  if (window.__yacoolCard) return; // already injected into this page

  const HOST_ID = 'yacool-card-host';
  const MESSAGE_SHOW = 'YACOOL_SHOW';
  const VIEWPORT_MARGIN = 12;
  const ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null;

  // Register bundled offline Thai fonts on document.fonts so Chrome applies them
  // inside our closed Shadow DOM without injecting any <style> into the page.
  let fontsLoaded = false;
  const FALLBACK_FONTS = [
    { name: 'IBM Plex Sans Thai', slug: 'ibm-plex-sans-thai', weights: ['400', '500', '600', '700'] },
    { name: 'Sarabun', slug: 'sarabun', weights: ['400', '600', '700'] },
    { name: 'Noto Sans Thai', slug: 'noto-sans-thai', weights: ['400', '600', '700'] },
    { name: 'Prompt', slug: 'prompt', weights: ['400', '600', '700'] },
  ];
  function ensureBundledFonts(baseUrl, fontDescriptors) {
    if (fontsLoaded || typeof FontFace === 'undefined' || !document.fonts) return;
    const base = baseUrl || (ext?.runtime?.getURL ? ext.runtime.getURL('fonts/') : null);
    if (!base) return;
    fontsLoaded = true;
    const ranges = {
      thai: 'U+0E01-0E5B, U+200C-200D, U+25CC',
      latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    };
    const families = Array.isArray(fontDescriptors) && fontDescriptors.length && fontDescriptors[0]?.slug
      ? fontDescriptors
      : FALLBACK_FONTS;
    for (const fam of families) {
      for (const weight of fam.weights || ['400', '600', '700']) {
        for (const [sub, unicodeRange] of Object.entries(ranges)) {
          const face = new FontFace(fam.name, `url("${base}${fam.slug}-${sub}-${weight}-normal.woff2") format("woff2")`, {
            weight,
            style: 'normal',
            unicodeRange,
          });
          document.fonts.add(face);
          face.load().catch(() => {});
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Static icons (trusted markup — never mixed with page or database text)
  // ---------------------------------------------------------------------------
  const ICON_PATHS = {
    pill: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.2 9.2l5.6 5.6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    warning: '<path d="M12 3.5 2.5 20h19L12 3.5z"/><path d="M12 10v4.5"/><path d="M12 17.5h.01"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
    speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.3a8 8 0 0 1 0 11.4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5h.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    star: '<polygon points="12 2.5 15 8.8 22 9.7 16.9 14.5 18.2 21.4 12 18 5.8 21.4 7.1 14.5 2 9.7 9 8.8 12 2.5"/>',
    starFill: '<polygon points="12 2.5 15 8.8 22 9.7 16.9 14.5 18.2 21.4 12 18 5.8 21.4 7.1 14.5 2 9.7 9 8.8 12 2.5" fill="currentColor"/>',
    missed: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  };

  function icon(name) {
    const paths = ICON_PATHS[name] || ICON_PATHS.info;
    return `<svg class="yc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  const LOGO =
    '<svg class="yc-logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false">' +
    '<rect width="32" height="32" rx="9" fill="rgba(255,255,255,0.95)"/>' +
    '<g transform="rotate(-45 16 16)"><rect x="5" y="11" width="22" height="10" rx="5" fill="#0F3D6E"/>' +
    '<rect x="16" y="11" width="11" height="10" rx="5" fill="#0EA5A4"/><rect x="16" y="11" width="5" height="10" fill="#0EA5A4"/></g>' +
    '</svg>';

  // ---------------------------------------------------------------------------
  // Small DOM helper — text always goes through textContent (no HTML injection)
  // ---------------------------------------------------------------------------
  function h(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'icon') node.insertAdjacentHTML('afterbegin', icon(value));
      else if (key === 'markup') node.insertAdjacentHTML('afterbegin', value); // static markup only
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }

  // ---------------------------------------------------------------------------
  // User state bridge — delegates to background UserState in extension mode,
  // or falls back to localStorage when running standalone (prototype / selftest)
  // ---------------------------------------------------------------------------
  const uiThemeKey = () => ui().uiThemeKey || 'yacoolUiTheme';
  const defaultUiTheme = () => ui().defaultUiTheme || 'liquid-glass';
  const prefKey = () => ui().prefKey || 'yacoolPrefs';
  const bookmarksKey = () => ui().bookmarksKey || 'yacoolBookmarks';
  const canUseExtensionState = () => Boolean(ext?.runtime?.sendMessage);
  const canCacheLocally = () => !ext?.storage?.local || window.location.protocol === 'chrome-extension:';

  function readLocalJson(key, fallback = null) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeLocalJson(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  const userStateClient = {
    /**
     * In-flight write counters (extension mode). While our own write is pending,
     * storage.onChanged echoes of *earlier* writes are ignored so rapid clicks
     * (e.g. A+ A+ A+) never snap the card back to a stale value. The reply of
     * the last write is applied instead: the service worker serializes writes,
     * so that reply already includes any change another surface made before it.
     */
    pending: { prefs: 0, bookmarks: 0 },
    getCachedUiTheme() {
      if (!canCacheLocally()) return null;
      try { return window.localStorage.getItem(uiThemeKey()); } catch { return null; }
    },
    setCachedUiTheme(value) {
      if (!canCacheLocally()) return;
      try { window.localStorage.setItem(uiThemeKey(), String(value)); } catch { /* ignore */ }
    },
    async load() {
      if (canUseExtensionState()) {
        try {
          const res = await ext.runtime.sendMessage({ type: 'YACOOL_STATE_GET' });
          if (res && typeof res === 'object' && !res.reason) return res;
        } catch { /* fall through */ }
      }
      return {
        prefs: readLocalJson(prefKey(), {}),
        bookmarks: readLocalJson(bookmarksKey(), []),
        uiTheme: this.getCachedUiTheme() || defaultUiTheme(),
      };
    },
    async updatePrefs(patch) {
      if (canUseExtensionState()) {
        this.pending.prefs += 1;
        try {
          const res = await ext.runtime.sendMessage({ type: 'YACOOL_PREFS_UPDATE', patch });
          return res?.prefs && typeof res.prefs === 'object' ? res.prefs : null;
        } catch {
          return null;
        } finally {
          this.pending.prefs -= 1;
        }
      }
      // Standalone (prototype / self-test): mirror UserState.updatePrefs semantics.
      const prev = readLocalJson(prefKey(), {});
      const input = { ...patch };
      if ('highContrast' in input && !('theme' in input)) {
        input.theme = input.highContrast ? 'contrast' : (ui().defaultTheme || 'default');
      }
      const next = { ...(prev && typeof prev === 'object' ? prev : {}), ...input };
      if ('theme' in next) next.highContrast = next.theme === 'contrast';
      writeLocalJson(prefKey(), next);
      return next;
    },
    async toggleBookmark(drugId) {
      if (canUseExtensionState()) {
        this.pending.bookmarks += 1;
        try { return await ext.runtime.sendMessage({ type: 'YACOOL_BOOKMARK_TOGGLE', drugId }); } catch { return null; } finally { this.pending.bookmarks -= 1; }
      }
      const stored = readLocalJson(bookmarksKey(), []);
      const list = Array.isArray(stored) ? stored : [];
      const exists = list.includes(drugId);
      const next = exists ? list.filter((id) => id !== drugId) : [...list, drugId];
      writeLocalJson(bookmarksKey(), next);
      return { bookmarks: next, added: !exists };
    },
    async setUiTheme(theme) {
      this.setCachedUiTheme(theme);
      if (canUseExtensionState()) {
        try { await ext.runtime.sendMessage({ type: 'YACOOL_UI_THEME_SET', uiTheme: theme }); } catch { /* ignore */ }
      }
    },
  };

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const state = {
    payload: null,
    options: {},
    host: null,
    rootWrap: null,
    card: null,
    body: null,
    panel: null,
    live: null,
    toast: null,
    popover: null,
    fontBadge: null,
    toolsOpen: false,
    tabs: [],
    active: 0,
    secTabs: [],
    secPanels: [],
    activeSec: 0,
    fontStep: 1,
    fontFamily: 'plex',
    theme: 'default',
    uiTheme: 'liquid-glass',
    lastNonContrastTheme: 'default',
    windowSize: null, // { width, height } when user freely resizes
    ttsRate: null,
    closeOnOutsideClick: false,
    contrast: false,
    bookmarks: new Set(),
    anchor: null,
    restoreFocus: null,
    cleanups: [],
  };

  const t = (key, vars) => {
    let text = state.payload?.strings?.[key] ?? key;
    for (const [name, value] of Object.entries(vars || {})) text = text.split(`{${name}}`).join(String(value));
    return text;
  };
  const tOr = (key, fallback, vars) => {
    const has = state.payload?.strings?.[key] != null;
    let text = has ? state.payload.strings[key] : fallback;
    for (const [name, value] of Object.entries(vars || {})) text = text.split(`{${name}}`).join(String(value));
    return text;
  };
  const ui = () => state.payload?.ui ?? {};
  const scales = () => (Array.isArray(ui().fontScales) && ui().fontScales.length ? ui().fontScales : [1]);
  const clampStep = (step) => Math.min(Math.max(Number(step) || 0, 0), scales().length - 1);

  function listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    state.cleanups.push(() => target.removeEventListener(type, handler, options));
  }

  /** Next animation frame, with a timer fallback (rAF is paused in hidden/headless tabs). */
  function nextFrame() {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(finish);
      setTimeout(finish, 50);
    });
  }

  function getSelectionRect() {
    try {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        }
      }
      const active = document.activeElement;
      if (active && typeof active.selectionStart === 'number' && active.selectionStart !== active.selectionEnd) {
        const rect = active.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Text-to-speech (Web Speech API — Thai & English)
  // ---------------------------------------------------------------------------
  const tts = {
    supported: typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined',
    speaking: false,
    runId: 0,
    queue: [], // keep references so Chrome does not garbage-collect utterances
    voiceChecked: false,

    async ensureVoices() {
      const synth = window.speechSynthesis;
      let voices = synth.getVoices();
      if (voices.length === 0) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 1200);
          synth.addEventListener('voiceschanged', () => { clearTimeout(timer); resolve(); }, { once: true });
        });
        voices = synth.getVoices();
      }
      return voices;
    },

    pickVoice(voices, lang) {
      const target = lang.toLowerCase();
      const base = target.split('-')[0];
      return (
        voices.find((v) => v.lang?.toLowerCase() === target && v.localService) ||
        voices.find((v) => v.lang?.toLowerCase() === target) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(base) && v.localService) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(base)) ||
        null
      );
    },

    /** Collect what to read from the card body: [{ text, lang, target }] */
    collectChunks() {
      if (!state.body) return [];
      const defaultLang = ui().ttsLang || 'th-TH';
      return [...state.body.querySelectorAll('[data-tts]')]
        .map((node) => {
          const rawLang = node.closest('[lang]')?.getAttribute('lang') || '';
          const lang = rawLang.toLowerCase().startsWith('en') ? 'en-US' : defaultLang;
          return {
            text: node.textContent.replace(/\s+/g, ' ').trim(),
            lang,
            target: node.closest('[data-tts-group]') || node,
          };
        })
        .filter((chunk) => chunk.text);
    },

    async start() {
      if (!tts.supported) { showToast(t('ttsUnsupported')); return; }
      const hadActiveSpeech = tts.speaking || window.speechSynthesis.speaking || window.speechSynthesis.pending;
      tts.stop();
      const id = ++tts.runId;
      const defaultLang = ui().ttsLang || 'th-TH';
      const voices = await tts.ensureVoices();
      if (hadActiveSpeech) await new Promise((r) => setTimeout(r, 50));
      if (id !== tts.runId || !state.card) return;

      const thVoice = tts.pickVoice(voices, defaultLang);
      const enVoice = tts.pickVoice(voices, 'en-US');
      if (!thVoice && !tts.voiceChecked) showToast(t('ttsNoThaiVoice'));
      tts.voiceChecked = true;

      const chunks = tts.collectChunks();
      if (chunks.length === 0) return;
      tts.speaking = true;
      updateSpeakButton();

      chunks.forEach((chunk, i) => {
        const utterance = new SpeechSynthesisUtterance(chunk.text);
        utterance.lang = chunk.lang;
        utterance.rate = Number(state.ttsRate ?? ui().ttsRate) || 1;
        const voice = chunk.lang.startsWith('en') ? enVoice : thVoice;
        if (voice) utterance.voice = voice;
        utterance.onstart = () => { if (id === tts.runId) markReading(chunk.target); };
        utterance.onend = () => {
          if (id === tts.runId && i === chunks.length - 1) tts.resetState();
        };
        utterance.onerror = (event) => {
          if (id === tts.runId && event.error !== 'interrupted' && event.error !== 'canceled') tts.stop();
        };
        tts.queue.push(utterance);
        window.speechSynthesis.speak(utterance);
      });
    },

    resetState() {
      tts.speaking = false;
      tts.queue = [];
      markReading(null);
      updateSpeakButton();
    },

    stop() {
      tts.runId += 1;
      if (!tts.supported) return;
      const wasSpeaking = tts.speaking;
      if (wasSpeaking || window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      tts.resetState();
    },
  };

  function markReading(target) {
    state.card?.querySelectorAll('.yc-reading').forEach((node) => node.classList.remove('yc-reading'));
    if (!target) return;
    const sec = target.closest?.('.yc-section[data-sec-index]');
    if (sec) {
      const idx = Number(sec.dataset.secIndex);
      if (!Number.isNaN(idx) && idx !== state.activeSec) selectSection(idx, { focus: false });
    }
    target.classList.add('yc-reading');
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function updateSpeakButton() {
    const button = state.card?.querySelector('[data-action="speak"]');
    if (!button) return;
    button.setAttribute('aria-pressed', String(tts.speaking));
    button.title = t(tts.speaking ? 'btnStopSpeak' : 'btnSpeak');
    button.replaceChildren(
      h('span', { class: 'yc-fab-icon', markup: icon(tts.speaking ? 'stop' : 'speaker') }),
      h('span', { class: 'yc-fab-label', text: t(tts.speaking ? 'lblStopSpeak' : 'lblSpeak') }),
    );
  }

  // ---------------------------------------------------------------------------
  // Feedback: screen-reader announcements and visible toast
  // ---------------------------------------------------------------------------
  function announce(text) {
    if (!state.live) return;
    state.live.textContent = '';
    setTimeout(() => { if (state.live) state.live.textContent = text; }, 50);
  }

  let toastTimer = null;
  function showToast(text) {
    if (!state.toast) return;
    state.toast.textContent = text;
    state.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (state.toast) state.toast.hidden = true; }, 7000);
  }

  // ---------------------------------------------------------------------------
  // Accessibility controls
  // ---------------------------------------------------------------------------
  function applyFontStep(step, { save = true, speak = true } = {}) {
    state.fontStep = clampStep(step);
    const scale = scales()[state.fontStep];
    const percent = Math.round(scale * 100);
    state.card.style.setProperty('--yc-scale', String(scale));
    state.card.querySelector('[data-action="font-dec"]').disabled = state.fontStep === 0;
    state.card.querySelector('[data-action="font-inc"]').disabled = state.fontStep === scales().length - 1;
    if (state.fontBadge) state.fontBadge.textContent = `${percent}%`;
    if (speak) announce(t('fontSizeStatus', { percent }));
    if (save) userStateClient.updatePrefs({ fontStep: state.fontStep });
    nextFrame().then(keepInViewport);
  }

  function toggleTools(open) {
    state.toolsOpen = typeof open === 'boolean' ? open : !state.toolsOpen;
    if (state.popover) state.popover.hidden = !state.toolsOpen;
    const btn = state.card?.querySelector('[data-action="tools-toggle"]');
    if (btn) btn.setAttribute('aria-expanded', String(state.toolsOpen));
  }

  function applyWindowSize(size, { save = true } = {}) {
    if (state.options.mode === 'page') return;
    if (!size || typeof size.width !== 'number' || typeof size.height !== 'number') {
      state.windowSize = null;
      state.card.style.width = '';
      state.card.style.height = '';
      state.card.style.maxHeight = '';
    } else {
      const { width: vw, height: vh } = viewport();
      const minW = Number(ui().minCardWidth) || 320;
      const maxW = Math.min(Number(ui().maxCardWidth) || 760, vw - VIEWPORT_MARGIN * 2);
      const minH = Number(ui().minCardHeight) || 340;
      const maxH = vh - VIEWPORT_MARGIN * 2;
      const w = Math.round(Math.min(Math.max(size.width, minW), Math.max(minW, maxW)));
      const h = Math.round(Math.min(Math.max(size.height, minH), Math.max(minH, maxH)));
      state.windowSize = { width: w, height: h };
      state.card.style.width = `${w}px`;
      state.card.style.height = `${h}px`;
      state.card.style.maxHeight = 'none';
    }
    if (save) userStateClient.updatePrefs({ windowSize: state.windowSize });
    nextFrame().then(keepInViewport);
  }

  function applyTheme(theme, { save = true, speak = false } = {}) {
    const allowed = Array.isArray(ui().themes) && ui().themes.length ? ui().themes : ['default', 'sepia', 'mint', 'dark', 'contrast'];
    const next = allowed.includes(theme) ? theme : 'default';
    if (next !== 'contrast') state.lastNonContrastTheme = next;
    state.theme = next;
    state.contrast = next === 'contrast';
    state.card.dataset.theme = next;
    state.card.querySelector('[data-action="contrast"]')?.setAttribute('aria-pressed', String(state.contrast));
    state.card.querySelectorAll('[data-action="theme"]').forEach((sw) => {
      sw.setAttribute('aria-pressed', String(sw.dataset.theme === next));
    });
    if (speak) announce(t(state.contrast ? 'contrastOn' : 'contrastOff'));
    if (save) userStateClient.updatePrefs({ theme: state.theme });
  }

  function applyContrast(on, { save = true, speak = true } = {}) {
    const target = on ? 'contrast' : (state.lastNonContrastTheme || 'default');
    applyTheme(target, { save, speak });
  }

  function applyUiTheme(uiTheme, { save = true } = {}) {
    const next = uiTheme === 'classic' ? 'classic' : defaultUiTheme();
    state.uiTheme = next;
    if (state.rootWrap) state.rootWrap.dataset.theme = next;
    userStateClient.setCachedUiTheme(next);
    const isGlass = next === 'liquid-glass';
    const btn = state.card?.querySelector('[data-action="ui-theme"]');
    if (btn) {
      btn.setAttribute('aria-pressed', String(isGlass));
      const label = btn.querySelector('.yc-ui-theme-label');
      if (label) label.textContent = isGlass ? '✦ Liquid Glass' : 'Classic';
    }
    if (save) userStateClient.setUiTheme(next);
  }

  function applyFontFamily(fontId, { save = true } = {}) {
    const allowed = Array.isArray(ui().fonts) && ui().fonts.length ? ui().fonts.map((f) => f.id) : ['plex', 'sarabun', 'noto', 'prompt'];
    state.fontFamily = allowed.includes(fontId) ? fontId : (ui().defaultFont || 'plex');
    state.card.dataset.font = state.fontFamily;
    if (save) userStateClient.updatePrefs({ fontFamily: state.fontFamily });
  }

  async function copyActiveResult() {
    const result = state.payload?.results?.[state.active];
    if (!result) return;
    const text = result.copyText || [result.title, result.subtitle].filter(Boolean).join('\n');
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await Promise.race([
          navigator.clipboard.writeText(text).then(() => { copied = true; }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 150)),
        ]);
      } catch { /* fall back to execCommand */ }
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0';
      document.body.append(ta);
      ta.select();
      try { copied = Boolean(document.execCommand('copy')); } catch { copied = false; }
      ta.remove();
    }
    if (copied) {
      showToast(t('copiedNotice'));
      announce(t('copiedNotice'));
    }
  }

  function updateBookmarkButton() {
    const btn = state.card?.querySelector('[data-action="bookmark"]');
    if (!btn) return;
    const id = btn.dataset.drugId;
    const saved = Boolean(id && state.bookmarks.has(id));
    btn.setAttribute('aria-pressed', String(saved));
    btn.setAttribute('aria-label', t(saved ? 'btnBookmarked' : 'btnBookmark'));
    btn.title = t(saved ? 'btnBookmarked' : 'btnBookmark');
    btn.replaceChildren(h('span', { class: 'yc-bookmark-icon', markup: icon(saved ? 'starFill' : 'star') }));
  }

  async function toggleBookmark(drugId) {
    if (!drugId) return;
    const added = !state.bookmarks.has(drugId);
    if (added) state.bookmarks.add(drugId);
    else state.bookmarks.delete(drugId);
    updateBookmarkButton();
    const res = await userStateClient.toggleBookmark(drugId);
    if (res && Array.isArray(res.bookmarks)) {
      state.bookmarks = new Set(res.bookmarks);
      updateBookmarkButton();
    }
    showToast(t(added ? 'bookmarkAdded' : 'bookmarkRemoved'));
    announce(t(added ? 'bookmarkAdded' : 'bookmarkRemoved'));
  }

  // ---------------------------------------------------------------------------
  // Building the card
  // ---------------------------------------------------------------------------
  const themeSwatches = () => (
    Array.isArray(ui().themeMeta) && ui().themeMeta.length
      ? ui().themeMeta
      : [
          { id: 'default', labelKey: 'themeDefault' },
          { id: 'sepia', labelKey: 'themeSepia' },
          { id: 'mint', labelKey: 'themeMint' },
          { id: 'dark', labelKey: 'themeDark' },
          { id: 'contrast', labelKey: 'themeContrast' },
        ]
  );

  const safetyTagKey = (tag) => {
    if (!tag) return null;
    return ui().tagKeys?.[tag] ?? ({ household: 'tagHousehold', dangerous: 'tagDangerous', controlled: 'tagControlled', external: 'tagExternal' }[tag] ?? null);
  };

  function buildToolsPopover() {
    state.fontBadge = h('span', { class: 'yc-font-badge', 'aria-hidden': 'true', text: '100%' });
    const fontBtn = (action, glyph, key, labelKey) =>
      h(
        'button',
        { type: 'button', class: 'yc-pop-btn', 'data-action': action, title: t(key), 'aria-label': t(key) },
        h('span', { class: 'yc-pop-glyph', 'aria-hidden': 'true', text: glyph }),
        h('span', { class: 'yc-pop-label', text: t(labelKey) }),
      );

    state.popover = h(
      'div',
      { class: 'yc-popover', id: 'yc-tools-popover', role: 'toolbar', 'aria-label': t('toolbarLabel'), hidden: true },
      h('div', { class: 'yc-pop-row' }, fontBtn('font-dec', 'A−', 'btnFontDecrease', 'lblFontDecrease'), state.fontBadge, fontBtn('font-inc', 'A+', 'btnFontIncrease', 'lblFontIncrease')),
      h(
        'div',
        { class: 'yc-swatch-row', role: 'group', 'aria-label': t('lblTheme') },
        ...themeSwatches().map((th) =>
          h('button', {
            type: 'button',
            class: 'yc-swatch',
            'data-action': 'theme',
            'data-theme': th.id,
            'aria-pressed': String(th.id === 'default'),
            'aria-label': t(th.labelKey),
            title: t(th.labelKey),
          }),
        ),
      ),
      h(
        'button',
        { type: 'button', class: 'yc-pop-contrast', 'data-action': 'contrast', title: t('btnContrast'), 'aria-pressed': 'false' },
        h('span', { class: 'yc-tool-glyph', markup: icon('contrast') }),
        h('span', { text: t('lblContrast') }),
      ),
      h(
        'button',
        { type: 'button', class: 'yc-pop-contrast yc-pop-ui-theme', 'data-action': 'ui-theme', title: 'Switch UI Style: Liquid Glass / Classic', 'aria-pressed': 'true' },
        h('span', { class: 'yc-ui-theme-label', text: '✦ Liquid Glass' }),
      ),
    );
    return state.popover;
  }

  function buildCard() {
    const pageMode = state.options.mode === 'page';
    const header = h(
      'header',
      { class: 'yc-header', title: pageMode ? null : t('dragHint') },
      h('div', { class: 'yc-brand', markup: LOGO }, h('span', { class: 'yc-brand-name', text: t('brandName') })),
      h(
        'button',
        { type: 'button', class: 'yc-close', 'data-action': 'close', 'aria-label': t('btnClose'), title: t('btnClose') },
        h('span', { class: 'yc-tool-glyph', markup: icon('close') }),
        h('span', { class: 'yc-close-label', text: t('lblClose') }),
      ),
    );

    const toolsWrap = h(
      'div',
      { class: 'yc-tools-wrap' },
      buildToolsPopover(),
      h(
        'button',
        {
          type: 'button',
          class: 'yc-fab yc-fab-tools',
          'data-action': 'tools-toggle',
          'aria-expanded': 'false',
          'aria-controls': 'yc-tools-popover',
          'aria-label': t('btnTools'),
          title: t('btnTools'),
        },
        h('span', { class: 'yc-fab-aa', 'aria-hidden': 'true', text: 'Aa' }),
      ),
    );

    const voiceBtn = h(
      'button',
      { type: 'button', class: 'yc-fab yc-fab-voice', 'data-action': 'speak', 'aria-pressed': 'false', title: t('btnSpeak') },
      h('span', { class: 'yc-fab-icon', markup: icon('speaker') }),
      h('span', { class: 'yc-fab-label', text: t('lblSpeak') }),
    );

    state.panel = h('div', { class: 'yc-panel', id: 'yc-panel' });
    state.body = h('div', { class: 'yc-body' });
    state.live = h('div', { class: 'yc-sr-only', 'aria-live': 'polite', role: 'status' });
    state.toast = h('div', { class: 'yc-toast', role: 'status', hidden: true });
    const resizeHandle = pageMode ? null : h('div', { class: 'yc-resize-handle', title: t('resizeHint'), 'aria-hidden': 'true' });

    const ambient = h(
      'div',
      { class: 'yc-ambient', 'aria-hidden': 'true' },
      h('span', { class: 'yc-orb yc-orb-1' }),
      h('span', { class: 'yc-orb yc-orb-2' }),
    );

    const card = h(
      'section',
      {
        class: `yc-card${pageMode ? ' yc-card--page' : ''}`,
        role: 'dialog',
        'aria-modal': 'false',
        'aria-labelledby': 'yc-title',
        'data-theme': 'default',
        lang: 'th',
      },
      ambient,
      header,
      state.body,
      h('div', { class: 'yc-dock' }, toolsWrap, voiceBtn),
      resizeHandle,
      state.toast,
      state.live,
    );
    state.card = card;

    buildBody();

    card.addEventListener('click', onCardClick);
    card.addEventListener('keydown', onCardKeydown);
    card.addEventListener('pointermove', (e) => {
      if (state.uiTheme !== 'liquid-glass') return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`);
      card.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`);
    }, { passive: true });
    if (!pageMode) {
      enableDrag(header);
      if (resizeHandle) enableResize(resizeHandle);
    }
    return card;
  }

  function buildBody() {
    const { results = [], error } = state.payload;
    state.body.replaceChildren();
    state.tabs = [];

    if (!error && results.length > 0 && (state.payload.matchMode === 'symptom' || results.every((r) => r.matchType === 'symptom'))) {
      state.body.append(
        h(
          'p',
          { class: 'yc-notice yc-notice-symptom', icon: 'warning' },
          h('span', { 'data-tts': '', text: t('symptomMatchNotice', { query: shorten(state.payload.query, 40) }) }),
        ),
      );
    } else if (!error && results.length > 0 && results.every((r) => r.matchType === 'partial')) {
      state.body.append(h('p', { class: 'yc-notice', icon: 'info' }, h('span', { text: t('partialMatchNotice') })));
    }

    if (!error && results.length > 1) {
      const tablist = h('div', { class: 'yc-tabs', role: 'tablist', 'aria-label': t('resultsTabsLabel') });
      results.forEach((result, index) => {
        const tab = h('button', {
          type: 'button',
          class: 'yc-tab',
          role: 'tab',
          id: `yc-tab-${index}`,
          'aria-controls': 'yc-panel',
          'data-index': String(index),
          text: result.title,
        });
        state.tabs.push(tab);
        tablist.append(tab);
      });
      state.body.append(tablist);
      state.panel.setAttribute('role', 'tabpanel');
    } else {
      state.panel.removeAttribute('role');
    }

    state.body.append(state.panel);
    state.body.append(buildFooter());
    selectResult(0, { focus: false });
  }

  function buildFooter() {
    const updated = state.payload?.meta?.lastUpdated;
    return h(
      'div',
      { class: 'yc-footer', 'data-tts-group': '' },
      h('p', { class: 'yc-disclaimer', icon: 'info' }, h('span', { 'data-tts': '', text: t('disclaimer') })),
      updated ? h('p', { class: 'yc-meta-updated', text: t('dbUpdatedLabel', { date: updated }) }) : null,
    );
  }

  function selectResult(index, { focus = true } = {}) {
    tts.stop();
    const { results = [] } = state.payload;
    state.active = Math.min(Math.max(index, 0), Math.max(results.length - 1, 0));

    state.tabs.forEach((tab, i) => {
      const selected = i === state.active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (state.tabs.length) state.panel.setAttribute('aria-labelledby', `yc-tab-${state.active}`);
    if (focus && state.tabs[state.active]) state.tabs[state.active].focus();

    state.panel.replaceChildren(...renderPanelContent(results[state.active]));
    state.body.scrollTop = 0;
  }

  function selectSection(index, { focus = false } = {}) {
    if (state.secTabs.length === 0) return;
    state.activeSec = Math.min(Math.max(index, 0), state.secTabs.length - 1);
    state.secTabs.forEach((tab, i) => {
      const selected = i === state.activeSec;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    state.secPanels.forEach((panel, i) => {
      panel.hidden = i !== state.activeSec;
    });
    if (focus && state.secTabs[state.activeSec]) state.secTabs[state.activeSec].focus();
  }

  function renderItemList(items) {
    return h('ul', { class: 'yc-list' }, items.map((item) => h('li', { 'data-tts': '', text: item })));
  }

  function buildSectionPanel(section, index, isTabbed) {
    return h(
      'section',
      {
        class: `yc-section yc-tone-${section.tone || 'neutral'}`,
        id: `yc-sec-panel-${section.key}`,
        role: isTabbed ? 'tabpanel' : null,
        'aria-labelledby': isTabbed ? `yc-sec-tab-${section.key}` : `yc-sec-${section.key}`,
        'data-sec-index': String(index),
        'data-tts-group': '',
        hidden: isTabbed && index !== 0,
      },
      h(
        'h3',
        { class: isTabbed ? 'yc-section-title yc-sr-only' : 'yc-section-title', id: `yc-sec-${section.key}` },
        isTabbed ? null : h('span', { class: 'yc-section-icon', markup: icon(section.icon) }),
        h('span', { 'data-tts': '', text: section.label }),
      ),
      renderItemList(section.items),
      ...(section.subSections || []).map((sub) =>
        h(
          'div',
          { class: 'yc-subsection' },
          h('h4', { class: 'yc-subsection-title' }, h('span', { class: 'yc-section-icon', markup: icon(sub.icon) }), h('span', { 'data-tts': '', text: sub.label })),
          renderItemList(sub.items),
        ),
      ),
    );
  }

  function renderPanelContent(result) {
    state.secTabs = [];
    state.secPanels = [];
    state.activeSec = 0;

    const { error } = state.payload;
    if (error) {
      return [
        h('div', { class: 'yc-empty', icon: 'warning' }),
        h('h2', { class: 'yc-title', id: 'yc-title', tabindex: '-1', 'data-tts': '', text: t('errorTitle') }),
        h('p', { class: 'yc-hint', text: error }),
      ];
    }
    if (!result) {
      const prefill = String(state.payload.query || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const suggestInput = h('input', {
        type: 'text',
        id: 'yc-suggest-input',
        class: 'yc-suggest-input',
        maxlength: '80',
        placeholder: t('suggestPlaceholder'),
        'aria-label': t('suggestPrompt'),
        onkeydown: (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            ev.stopPropagation();
            submitSuggestionFromCard();
            return;
          }
          if (ev.key !== 'Escape' && ev.key !== 'Tab') {
            ev.stopPropagation();
          }
        },
        onkeyup: (ev) => ev.stopPropagation(),
        onkeypress: (ev) => ev.stopPropagation(),
      });
      suggestInput.value = prefill;
      const alreadySent = Boolean(prefill && (state.payload?.alreadySuggested || (!ext?.runtime?.sendMessage && hasLocalSuggestedTerm(prefill))));
      const suggestBtn = h('button', {
        type: 'button',
        class: 'yc-suggest-btn',
        'data-action': 'suggest-drug',
        text: alreadySent ? tOr('suggestSentButton', '✓ ส่งแล้ว') : t('suggestButton'),
        disabled: alreadySent,
        'data-submitted': alreadySent ? 'true' : null,
      });
      const suggestStatus = h('p', {
        class: 'yc-suggest-status',
        id: 'yc-suggest-status',
        role: 'status',
        'data-state': alreadySent ? 'ok' : null,
        text: alreadySent ? tOr('suggestAlreadySent', 'คุณเคยเสนอเพิ่มยา “{query}” แล้ว ขอบคุณครับ', { query: prefill }) : null,
        hidden: !alreadySent,
      });
      if (alreadySent) suggestInput.disabled = true;
      return [
        h('div', { class: 'yc-empty', icon: 'search' }),
        h('h2', { class: 'yc-title', id: 'yc-title', tabindex: '-1', 'data-tts': '', text: t('notFoundTitle', { query: shorten(state.payload.query, 60) }) }),
        h('p', { class: 'yc-hint', 'data-tts': '', text: t('notFoundHint') }),
        h(
          'div',
          { class: 'yc-suggest-box', 'data-state': alreadySent ? 'sent' : null },
          h('label', { class: 'yc-suggest-label', for: 'yc-suggest-input', text: t('suggestPrompt') }),
          h(
            'div',
            { class: 'yc-suggest-row' },
            suggestInput,
            suggestBtn,
          ),
          suggestStatus,
        ),
      ];
    }

    const queryText = shorten(state.payload.query, 28);
    const saved = Boolean(result.id && state.bookmarks.has(result.id));
    const tagKey = safetyTagKey(result.safetyTag);
    const metaRow = queryText || tagKey
      ? h(
          'div',
          { class: 'yc-meta-row' },
          queryText
            ? h('span', { class: 'yc-query-pill', title: `${t('highlightedLabel')}: ${state.payload.query}` }, h('span', { class: 'yc-query-icon', markup: icon('search') }), h('span', { text: `“${queryText}”` }))
            : null,
          tagKey ? h('span', { class: `yc-safety-tag yc-tag-${result.safetyTag}`, text: t(tagKey) }) : null,
        )
      : null;

    const nodes = [
      h(
        'div',
        { class: 'yc-heading', 'data-tts-group': '' },
        metaRow,
        h(
          'div',
          { class: 'yc-title-row' },
          h('h2', { class: 'yc-title', id: 'yc-title', tabindex: '-1', 'data-tts': '', text: result.title }),
          h(
            'div',
            { class: 'yc-title-actions' },
            h('button', { type: 'button', class: 'yc-copy-btn', 'data-action': 'copy', 'aria-label': t('btnCopy'), title: t('btnCopy') }, h('span', { class: 'yc-bookmark-icon', markup: icon('copy') })),
            h(
              'button',
              {
                type: 'button',
                class: 'yc-bookmark-btn',
                'data-action': 'bookmark',
                'data-drug-id': result.id,
                'aria-pressed': String(saved),
                'aria-label': t(saved ? 'btnBookmarked' : 'btnBookmark'),
                title: t(saved ? 'btnBookmarked' : 'btnBookmark'),
              },
              h('span', { class: 'yc-bookmark-icon', markup: icon(saved ? 'starFill' : 'star') }),
            ),
          ),
        ),
        result.subtitle ? h('p', { class: 'yc-subtitle', lang: 'en', 'data-tts': '', text: result.subtitle }) : null,
      ),
    ];

    const sections = result.sections || [];
    const isTabbed = sections.length > 1;
    if (isTabbed) {
      const secTablist = h('div', { class: 'yc-sec-tabs', role: 'tablist', 'aria-label': result.title });
      sections.forEach((section, index) => {
        const secTab = h(
          'button',
          {
            type: 'button',
            class: `yc-sec-tab yc-tone-${section.tone || 'neutral'}`,
            role: 'tab',
            id: `yc-sec-tab-${section.key}`,
            'aria-controls': `yc-sec-panel-${section.key}`,
            'aria-selected': String(index === 0),
            tabindex: index === 0 ? '0' : '-1',
            'data-sec-index': String(index),
          },
          h('span', { class: 'yc-sec-tab-icon', markup: icon(section.icon) }),
          h('span', { class: 'yc-sec-tab-label', text: section.label }),
        );
        state.secTabs.push(secTab);
        secTablist.append(secTab);
      });
      nodes.push(secTablist);
    }

    sections.forEach((section, index) => {
      const panel = buildSectionPanel(section, index, isTabbed);
      state.secPanels.push(panel);
      nodes.push(panel);
    });
    if (Array.isArray(result.references) && result.references.length > 0) {
      nodes.push(
        h(
          'p',
          { class: 'yc-meta-sources' },
          h('strong', { text: `${t('referencesLabel')}: ` }),
          result.references.map((r) => r.name).join(' · '),
        ),
      );
    }
    return nodes;
  }

  function shorten(text, max) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }

  function validateLocalSuggestion(rawText) {
    const trimmed = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (trimmed.length < 2 || trimmed.length > 80) return null;
    if (/\S+@\S+\.\S+/.test(trimmed)) return null;
    if (/(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|co\.th|ac\.th|go\.th|io|app|dev|me)\b)/i.test(trimmed)) return null;
    if (/(?:[0-9\u0E50-\u0E59][\s\-./]*){7,}/.test(trimmed)) return null;
    if (/^[0-9\u0E50-\u0E59]+$/.test(trimmed.replace(/\s+/g, ''))) return null;
    return trimmed;
  }

  function hasLocalSuggestedTerm(rawText) {
    const key = String(rawText || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key) return false;
    try {
      const prev = JSON.parse(window.localStorage.getItem('yacoolTelemetry') || '{}');
      return Array.isArray(prev.suggestions)
        && prev.suggestions.some((s) => s && String(s.query || '').toLowerCase().replace(/\s+/g, ' ').trim() === key);
    } catch {
      return false;
    }
  }

  async function submitSuggestionFromCard() {
    const box = state.card?.querySelector('.yc-suggest-box');
    const input = state.card?.querySelector('#yc-suggest-input');
    const btn = state.card?.querySelector('[data-action="suggest-drug"]');
    const status = state.card?.querySelector('#yc-suggest-status');
    if (!box || !input || !btn || !status) return;
    if (btn.disabled || btn.dataset.submitting === 'true') return;

    const raw = input.value;
    const term = validateLocalSuggestion(raw);
    if (!term) {
      status.textContent = t('suggestInvalid');
      status.dataset.state = 'err';
      status.hidden = false;
      input.focus();
      return;
    }

    btn.dataset.submitting = 'true';
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = tOr('suggestSending', 'กำลังส่ง...');
    input.disabled = true;
    box.dataset.state = 'sending';
    status.textContent = tOr('suggestSendingStatus', 'กำลังส่งคำเสนอเพิ่มยา “{query}”...', { query: term });
    status.dataset.state = 'sending';
    status.hidden = false;

    let res = { ok: false, reason: 'invalid' };
    try {
      if (ext?.runtime?.sendMessage) {
        try {
          res = await ext.runtime.sendMessage({ type: 'YACOOL_SUGGEST_DRUG', query: term, source: 'card' });
        } catch {
          res = { ok: false, reason: 'error' };
        }
      } else {
        try {
          const prev = JSON.parse(window.localStorage.getItem('yacoolTelemetry') || '{}');
          const list = Array.isArray(prev.suggestions) ? prev.suggestions : [];
          const date = new Date().toISOString().slice(0, 10);
          const normKey = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
          const existing = list.find((s) => s && normKey(s.query) === normKey(term));
          if (existing) {
            existing.count = (Number(existing.count) || 1) + 1;
            existing.unsyncedCount = (Number(existing.unsyncedCount) || 0) + 1;
            existing.date = date;
            existing.synced = false;
          } else {
            list.unshift({ query: term, count: 1, unsyncedCount: 1, date, source: 'card', synced: false });
          }
          window.localStorage.setItem('yacoolTelemetry', JSON.stringify({ ...prev, suggestions: list.slice(0, 100) }));
        } catch { /* ignore */ }
        res = { ok: true, term };
      }
    } finally {
      delete btn.dataset.submitting;
    }

    if (res?.ok) {
      const msgText = t('suggestSent', { query: res.term });
      box.dataset.state = 'sent';
      input.value = res.term;
      input.disabled = true;
      btn.disabled = true;
      btn.removeAttribute('aria-busy');
      btn.dataset.submitted = 'true';
      btn.textContent = tOr('suggestSentButton', '✓ ส่งแล้ว');
      status.textContent = msgText;
      status.dataset.state = 'ok';
      status.hidden = false;
      showToast(msgText);
      announce(msgText);
    } else {
      delete box.dataset.state;
      input.disabled = false;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = t('suggestButton');
      status.textContent = t('suggestInvalid');
      status.dataset.state = 'err';
      status.hidden = false;
      input.focus();
    }
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function onCardClick(event) {
    if (state.toolsOpen && !event.target.closest('.yc-tools-wrap')) toggleTools(false);

    const tab = event.target.closest('.yc-tab');
    if (tab) { selectResult(Number(tab.dataset.index)); return; }

    const secTab = event.target.closest('.yc-sec-tab');
    if (secTab) { selectSection(Number(secTab.dataset.secIndex), { focus: true }); return; }

    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case 'tools-toggle': toggleTools(); break;
      case 'font-dec': applyFontStep(state.fontStep - 1); break;
      case 'font-inc': applyFontStep(state.fontStep + 1); break;
      case 'theme': applyTheme(button.dataset.theme); break;
      case 'contrast': applyContrast(!state.contrast); break;
      case 'ui-theme': applyUiTheme(state.uiTheme === 'liquid-glass' ? 'classic' : 'liquid-glass'); break;
      case 'bookmark': toggleBookmark(button.dataset.drugId); break;
      case 'copy': copyActiveResult(); break;
      case 'suggest-drug': submitSuggestionFromCard(); break;
      case 'speak': if (tts.speaking) tts.stop(); else tts.start(); break;
      case 'close': close(); break;
      default: break;
    }
  }

  function handleTablistKey(event, tabs, activeIndex, onSelect) {
    const count = tabs.length;
    if (count < 2) return;
    const moves = { ArrowRight: activeIndex + 1, ArrowLeft: activeIndex - 1, Home: 0, End: count - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    onSelect((moves[event.key] + count) % count);
  }

  function onCardKeydown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (state.toolsOpen) {
        toggleTools(false);
        state.card?.querySelector('[data-action="tools-toggle"]')?.focus();
      } else {
        close();
      }
      return;
    }
    if (event.key === 'Tab') {
      event.stopPropagation();
      const focusable = [...state.card.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(
        (el) => el.tabIndex >= 0 && el.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const last = focusable.length - 1;
      const idx = focusable.indexOf(state.card.getRootNode().activeElement);
      let wrapTo = -1;
      if (idx === -1) wrapTo = event.shiftKey ? last : 0;
      else if (!event.shiftKey && idx === last) wrapTo = 0;
      else if (event.shiftKey && idx === 0) wrapTo = last;
      if (wrapTo !== -1) {
        event.preventDefault();
        focusable[wrapTo].focus();
      }
      return;
    }
    if (event.target.closest?.('.yc-sec-tab')) {
      handleTablistKey(event, state.secTabs, state.activeSec, (next) => selectSection(next, { focus: true }));
      return;
    }
    if (event.target.closest?.('.yc-tab')) {
      handleTablistKey(event, state.tabs, state.active, selectResult);
    }
  }

  function attachPointerDrag(handle, activeClass, onStart, onMove, onEnd) {
    let start = null;
    handle.addEventListener('pointerdown', (event) => {
      const initial = onStart(event);
      if (!initial) return;
      start = initial;
      try { handle.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
      handle.classList.add(activeClass);
    });
    handle.addEventListener('pointermove', (event) => {
      if (start) onMove(event, start);
    });
    const end = (event) => {
      if (!start) return;
      start = null;
      handle.classList.remove(activeClass);
      if (handle.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture(event.pointerId);
      onEnd?.();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  function enableDrag(handle) {
    attachPointerDrag(
      handle,
      'yc-dragging',
      (event) => {
        if (event.button !== 0 || event.target.closest('button')) return null;
        const rect = state.card.getBoundingClientRect();
        return { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      },
      (event, s) => placeCard(s.left + event.clientX - s.x, s.top + event.clientY - s.y),
    );
  }

  function enableResize(handle) {
    attachPointerDrag(
      handle,
      'yc-resizing',
      (event) => {
        if (event.button !== 0) return null;
        event.preventDefault();
        const rect = state.card.getBoundingClientRect();
        return { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
      },
      (event, s) => applyWindowSize({ width: s.width + (event.clientX - s.x), height: s.height + (event.clientY - s.y) }, { save: false }),
      () => userStateClient.updatePrefs({ windowSize: state.windowSize }),
    );
    handle.addEventListener('dblclick', () => applyWindowSize(null, { save: true }));
  }

  // ---------------------------------------------------------------------------
  // Positioning
  // ---------------------------------------------------------------------------
  function viewport() {
    return { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight };
  }

  function placeCard(left, top) {
    const { width, height } = viewport();
    const rect = state.card.getBoundingClientRect();
    const maxLeft = Math.max(VIEWPORT_MARGIN, width - rect.width - VIEWPORT_MARGIN);
    const maxTop = Math.max(VIEWPORT_MARGIN, height - rect.height - VIEWPORT_MARGIN);
    state.card.style.left = `${Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft)}px`;
    state.card.style.top = `${Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop)}px`;
  }

  function initialPosition() {
    if (state.options.mode === 'page') return;
    const { width, height } = viewport();
    const rect = state.card.getBoundingClientRect();
    const a = state.anchor;
    const gap = 10;
    if (!a || a.bottom <= 0 || a.top >= height) {
      placeCard(width - rect.width - VIEWPORT_MARGIN * 2, VIEWPORT_MARGIN * 2);
      return;
    }
    // Prefer below the selection, then above, then beside it, so the
    // selected word stays visible whenever there is room.
    if (a.bottom + gap + rect.height <= height - VIEWPORT_MARGIN) {
      placeCard(a.left, a.bottom + gap);
    } else if (a.top - gap - rect.height >= VIEWPORT_MARGIN) {
      placeCard(a.left, a.top - gap - rect.height);
    } else if (a.right + gap + rect.width <= width - VIEWPORT_MARGIN) {
      placeCard(a.right + gap, a.top - rect.height / 3);
    } else if (a.left - gap - rect.width >= VIEWPORT_MARGIN) {
      placeCard(a.left - gap - rect.width, a.top - rect.height / 3);
    } else {
      placeCard(a.left, height - rect.height - VIEWPORT_MARGIN);
    }
  }

  function keepInViewport() {
    if (!state.card || state.options.mode === 'page') return;
    const rect = state.card.getBoundingClientRect();
    placeCard(rect.left, rect.top);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  async function show(payload, options = {}) {
    ensureBundledFonts(options.fontsBase, payload?.ui?.fonts);
    const anchor = options.mode === 'page' ? null : (options.anchor ?? getSelectionRect());
    const previousFocus = state.card ? state.restoreFocus : document.activeElement;
    close({ restoreFocus: false, notify: false }); // replace any card already open

    state.payload = payload || { results: [] };
    state.options = options;
    state.anchor = anchor;
    state.restoreFocus = previousFocus;
    state.fontStep = clampStep(ui().defaultFontStep ?? 0);

    const host = document.createElement('div');
    host.id = HOST_ID;
    // Inline !important so generic page rules (div { display:none }) cannot hide the host.
    // Overlay mode: a zero-size fixed anchor; the card itself is position:fixed.
    // Page mode (fallback window): a normal block that fills the window.
    const pageMode = options.mode === 'page';
    for (const [prop, value] of Object.entries({
      all: 'initial',
      display: 'block',
      position: pageMode ? 'static' : 'fixed',
      inset: pageMode ? 'auto' : '0 auto auto 0',
      width: pageMode ? '100%' : '0',
      height: pageMode ? 'auto' : '0',
      'z-index': '2147483647',
    })) host.style.setProperty(prop, value, 'important');

    const root = host.attachShadow({ mode: options.shadowMode || 'closed' });
    if (state.payload.cssText) {
      root.append(h('style', { text: state.payload.cssText }));
    } else if (options.cssUrl) {
      root.append(h('link', { rel: 'stylesheet', href: options.cssUrl }));
    }
    const card = buildCard();
    card.style.visibility = 'hidden';
    const initialUiTheme = userStateClient.getCachedUiTheme() || (window.location.protocol === 'chrome-extension:' ? document.documentElement.dataset.theme : null) || defaultUiTheme();
    const rootWrap = h('div', { class: 'yc-root', 'data-theme': initialUiTheme === 'classic' ? 'classic' : 'liquid-glass' }, card);
    state.rootWrap = rootWrap;
    root.append(rootWrap);
    (options.container || document.body || document.documentElement).append(host);
    state.host = host;

    function applyPrefsState(rawPrefs, { initial = false } = {}) {
      const prefs = rawPrefs && typeof rawPrefs === 'object' ? rawPrefs : {};
      state.ttsRate = typeof prefs.ttsRate === 'number' ? prefs.ttsRate : null;
      state.closeOnOutsideClick = Boolean(prefs.closeOnOutsideClick);
      applyFontStep(prefs.fontStep ?? state.fontStep, { save: false, speak: false });
      applyFontFamily(prefs.fontFamily ?? ui().defaultFont ?? 'plex', { save: false });
      if (!initial || prefs.windowSize) applyWindowSize(prefs.windowSize ?? null, { save: false });
      const nextTheme = prefs.theme || (prefs.highContrast ? 'contrast' : (ui().defaultTheme || 'default'));
      applyTheme(nextTheme, { save: false, speak: false });
    }

    function applyBookmarksState(rawBookmarks) {
      state.bookmarks = new Set(Array.isArray(rawBookmarks) ? rawBookmarks : []);
      updateBookmarkButton();
    }

    function applyUserState(loaded, { initial = false } = {}) {
      applyBookmarksState(loaded?.bookmarks);
      applyPrefsState(loaded?.prefs, { initial });
      if (loaded?.uiTheme) applyUiTheme(loaded.uiTheme, { save: false });
    }

    const loadedState = await userStateClient.load();
    if (state.card !== card) return; // closed or replaced while loading prefs
    applyUserState(loadedState, { initial: true });

    // Wait for layout (and for a <link> stylesheet if used) so we measure real sizes.
    await nextFrame();
    if (state.card !== card) return;
    initialPosition();
    card.style.visibility = '';
    card.querySelector('#yc-title')?.focus({ preventScroll: true });

    listen(window, 'resize', keepInViewport);
    listen(window, 'pagehide', () => tts.stop());
    listen(document, 'pointerdown', (event) => {
      if (!state.closeOnOutsideClick || state.options.mode === 'page' || !state.host) return;
      if (!event.composedPath().includes(state.host)) close();
    }, true);

    if (ext?.storage?.onChanged) {
      const onStorageChange = (changes, area) => {
        if (state.card !== card) return;
        const utk = uiThemeKey();
        const pk = prefKey();
        const bk = bookmarksKey();
        if (area === 'local' && Object.prototype.hasOwnProperty.call(changes, utk)) {
          applyUiTheme(changes[utk].newValue ?? defaultUiTheme(), { save: false });
          return;
        }
        if (area === 'sync') {
          if (Object.prototype.hasOwnProperty.call(changes, pk) && userStateClient.pending.prefs === 0) {
            applyPrefsState(changes[pk].newValue);
          }
          if (Object.prototype.hasOwnProperty.call(changes, bk) && userStateClient.pending.bookmarks === 0) {
            applyBookmarksState(changes[bk].newValue);
          }
        }
      };
      ext.storage.onChanged.addListener(onStorageChange);
      state.cleanups.push(() => ext.storage.onChanged.removeListener(onStorageChange));
    }
  }

  function close({ restoreFocus = true, notify = true } = {}) {
    if (!state.host) return;
    tts.stop();
    state.cleanups.splice(0).forEach((fn) => fn());
    state.host.remove();
    const focusTarget = state.restoreFocus;
    const onClose = state.options.onClose;
    Object.assign(state, {
      host: null, rootWrap: null, card: null, body: null, panel: null, live: null, toast: null,
      popover: null, fontBadge: null, toolsOpen: false, tabs: [], secTabs: [], secPanels: [],
    });
    if (restoreFocus && focusTarget && typeof focusTarget.focus === 'function' && focusTarget.isConnected) {
      try { focusTarget.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    if (notify && typeof onClose === 'function') onClose();
  }

  window.__yacoolCard = { show, close };

  if (ext?.runtime?.onMessage) {
    ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== MESSAGE_SHOW) return false;
      show(message.payload);
      sendResponse({ ok: true });
      return false;
    });
  }
})();
