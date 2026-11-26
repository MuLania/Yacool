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
  };

  function icon(name) {
    const paths = ICON_PATHS[name] || ICON_PATHS.info;
    return `<svg class="yc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  const LOGO =
    '<svg class="yc-logo" viewBox="0 0 32 32" aria-hidden="true" focusable="false">' +
    '<rect width="32" height="32" rx="8" fill="#ffffff"/>' +
    '<g transform="rotate(-45 16 16)"><rect x="5" y="11" width="22" height="10" rx="5" fill="#005A61"/>' +
    '<rect x="16" y="11" width="11" height="10" rx="5" fill="#2BB3A3"/><rect x="16" y="11" width="5" height="10" fill="#2BB3A3"/></g>' +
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
  // Preferences (font size, contrast) — chrome.storage.sync, or localStorage
  // when running outside the extension (prototype page)
  // ---------------------------------------------------------------------------
  const prefStore = {
    async get(key) {
      try {
        if (ext?.storage?.sync) return (await ext.storage.sync.get(key))[key] ?? null;
        return JSON.parse(window.localStorage.getItem(key) || 'null');
      } catch {
        return null;
      }
    },
    async set(key, value) {
      try {
        if (ext?.storage?.sync) await ext.storage.sync.set({ [key]: value });
        else window.localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* preferences are optional */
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
    card: null,
    body: null,
    panel: null,
    live: null,
    toast: null,
    tabs: [],
    active: 0,
    fontStep: 1,
    contrast: false,
    anchor: null,
    restoreFocus: null,
    cleanups: [],
  };

  const t = (key, vars) => {
    let text = state.payload?.strings?.[key] ?? key;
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
      tts.stop();
      const id = ++tts.runId;
      const defaultLang = ui().ttsLang || 'th-TH';
      const voices = await tts.ensureVoices();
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
        utterance.rate = Number(ui().ttsRate) || 1;
        const voice = chunk.lang.startsWith('en') ? enVoice : thVoice;
        if (voice) utterance.voice = voice;
        utterance.onstart = () => { if (id === tts.runId) markReading(chunk.target); };
        const finish = () => {
          if (id === tts.runId && i === chunks.length - 1) tts.finish();
        };
        utterance.onend = finish;
        utterance.onerror = (event) => {
          if (id === tts.runId && event.error !== 'interrupted' && event.error !== 'canceled') tts.finish();
        };
        tts.queue.push(utterance);
        window.speechSynthesis.speak(utterance);
      });
    },

    stop() {
      tts.runId += 1;
      if (!tts.supported) return;
      const wasSpeaking = tts.speaking;
      tts.speaking = false;
      tts.queue = [];
      if (wasSpeaking || window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      markReading(null);
      updateSpeakButton();
    },

    finish() {
      tts.speaking = false;
      tts.queue = [];
      markReading(null);
      updateSpeakButton();
    },
  };

  function markReading(target) {
    state.card?.querySelectorAll('.yc-reading').forEach((node) => node.classList.remove('yc-reading'));
    if (target) {
      target.classList.add('yc-reading');
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function updateSpeakButton() {
    const button = state.card?.querySelector('[data-action="speak"]');
    if (!button) return;
    button.setAttribute('aria-pressed', String(tts.speaking));
    button.title = t(tts.speaking ? 'btnStopSpeak' : 'btnSpeak');
    button.replaceChildren(
      h('span', { class: 'yc-tool-glyph', markup: icon(tts.speaking ? 'stop' : 'speaker') }),
      h('span', { class: 'yc-tool-label', text: t(tts.speaking ? 'lblStopSpeak' : 'lblSpeak') }),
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
    state.card.style.setProperty('--yc-scale', String(scale));
    state.card.querySelector('[data-action="font-dec"]').disabled = state.fontStep === 0;
    state.card.querySelector('[data-action="font-inc"]').disabled = state.fontStep === scales().length - 1;
    if (speak) announce(t('fontSizeStatus', { percent: Math.round(scale * 100) }));
    if (save) savePrefs();
    nextFrame().then(keepInViewport);
  }

  function applyContrast(on, { save = true, speak = true } = {}) {
    state.contrast = Boolean(on);
    state.card.dataset.theme = state.contrast ? 'contrast' : 'default';
    state.card.querySelector('[data-action="contrast"]').setAttribute('aria-pressed', String(state.contrast));
    if (speak) announce(t(state.contrast ? 'contrastOn' : 'contrastOff'));
    if (save) savePrefs();
  }

  function savePrefs() {
    if (!ui().prefKey) return;
    prefStore.set(ui().prefKey, { fontStep: state.fontStep, highContrast: state.contrast });
  }

  // ---------------------------------------------------------------------------
  // Building the card
  // ---------------------------------------------------------------------------
  /**
   * Toolbar button with an icon (or text glyph) and a short visible label.
   * The visible label is the accessible name (WCAG 2.5.3); the longer
   * description goes in the tooltip.
   */
  function toolButton(action, { iconName, glyph, labelKey, descKey, attrs = {} }) {
    return h(
      'button',
      { type: 'button', class: 'yc-tool', 'data-action': action, title: t(descKey), ...attrs },
      iconName
        ? h('span', { class: 'yc-tool-glyph', markup: icon(iconName) })
        : h('span', { class: 'yc-tool-glyph yc-tool-text', 'aria-hidden': 'true', text: glyph }),
      h('span', { class: 'yc-tool-label', text: t(labelKey) }),
    );
  }

  function buildCard() {
    const header = h(
      'header',
      { class: 'yc-header', title: state.options.mode === 'page' ? null : t('dragHint') },
      h('div', { class: 'yc-brand', markup: LOGO }, h('span', { class: 'yc-brand-name', text: t('brandName') })),
      h(
        'button',
        { type: 'button', class: 'yc-close', 'data-action': 'close', title: t('btnClose') },
        h('span', { class: 'yc-tool-glyph', markup: icon('close') }),
        h('span', { class: 'yc-close-label', text: t('lblClose') }),
      ),
    );

    const toolbar = h(
      'div',
      { class: 'yc-toolbar', role: 'toolbar', 'aria-label': t('toolbarLabel') },
      toolButton('font-dec', { glyph: 'A−', labelKey: 'lblFontDecrease', descKey: 'btnFontDecrease' }),
      toolButton('font-inc', { glyph: 'A+', labelKey: 'lblFontIncrease', descKey: 'btnFontIncrease' }),
      toolButton('contrast', { iconName: 'contrast', labelKey: 'lblContrast', descKey: 'btnContrast', attrs: { 'aria-pressed': 'false' } }),
      toolButton('speak', { iconName: 'speaker', labelKey: 'lblSpeak', descKey: 'btnSpeak', attrs: { 'aria-pressed': 'false' } }),
    );

    state.panel = h('div', { class: 'yc-panel', id: 'yc-panel' });
    state.body = h('div', { class: 'yc-body', tabindex: '0', 'aria-label': t('brandName') });
    state.live = h('div', { class: 'yc-sr-only', 'aria-live': 'polite', role: 'status' });
    state.toast = h('div', { class: 'yc-toast', role: 'status', hidden: true });

    const card = h(
      'section',
      {
        class: `yc-card${state.options.mode === 'page' ? ' yc-card--page' : ''}`,
        role: 'dialog',
        'aria-modal': 'false',
        'aria-labelledby': 'yc-title',
        'data-theme': 'default',
        lang: 'th',
      },
      header,
      toolbar,
      state.body,
      state.toast,
      state.live,
    );
    state.card = card;

    buildBody();

    card.addEventListener('click', onCardClick);
    card.addEventListener('keydown', onCardKeydown);
    if (state.options.mode !== 'page') enableDrag(header);
    return card;
  }

  function buildBody() {
    const { results = [], error } = state.payload;
    state.body.replaceChildren();
    state.tabs = [];

    if (!error && results.length > 0 && results.every((r) => r.matchType === 'partial')) {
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
      state.body.append(h('p', { class: 'yc-tabs-label', text: t('resultsTabsLabel') }), tablist);
      state.panel.setAttribute('role', 'tabpanel');
    } else {
      state.panel.removeAttribute('role');
    }

    state.body.append(state.panel);
    state.body.append(buildFooter());
    selectResult(0, { focus: false });
  }

  function buildFooter() {
    const footer = h(
      'div',
      { class: 'yc-footer', 'data-tts-group': '' },
      h('p', { class: 'yc-disclaimer', icon: 'info' }, h('span', { 'data-tts': '', text: t('disclaimer') })),
    );
    if (state.payload.meta?.status === 'draft') {
      footer.append(h('p', { class: 'yc-draft', text: t('draftNotice') }));
    }
    return footer;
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

  function renderPanelContent(result) {
    const { error } = state.payload;
    if (error) {
      return [
        h('div', { class: 'yc-empty', icon: 'warning' }),
        h('h2', { class: 'yc-title', id: 'yc-title', tabindex: '-1', 'data-tts': '', text: t('errorTitle') }),
        h('p', { class: 'yc-hint', text: error }),
      ];
    }
    if (!result) {
      return [
        h('div', { class: 'yc-empty', icon: 'search' }),
        h('h2', {
          class: 'yc-title',
          id: 'yc-title',
          tabindex: '-1',
          'data-tts': '',
          text: t('notFoundTitle', { query: shorten(state.payload.query, 60) }),
        }),
        h('p', { class: 'yc-hint', 'data-tts': '', text: t('notFoundHint') }),
      ];
    }

    const nodes = [
      h(
        'div',
        { class: 'yc-heading', 'data-tts-group': '' },
        h('h2', { class: 'yc-title', id: 'yc-title', tabindex: '-1', 'data-tts': '', text: result.title }),
        result.subtitle ? h('p', { class: 'yc-subtitle', lang: 'en', 'data-tts': '', text: result.subtitle }) : null,
        result.category ? h('p', { class: 'yc-chip', text: result.category }) : null,
        result.summary ? h('p', { class: 'yc-summary', 'data-tts': '', text: result.summary }) : null,
      ),
    ];

    for (const section of result.sections || []) {
      nodes.push(
        h(
          'section',
          { class: `yc-section yc-tone-${section.tone || 'neutral'}`, 'data-tts-group': '', 'aria-labelledby': `yc-sec-${section.key}` },
          h(
            'h3',
            { class: 'yc-section-title', id: `yc-sec-${section.key}` },
            h('span', { class: 'yc-section-icon', markup: icon(section.icon) }),
            h('span', { 'data-tts': '', text: section.label }),
          ),
          h('ul', { class: 'yc-list' }, section.items.map((item) => h('li', { 'data-tts': '', text: item }))),
        ),
      );
    }
    return nodes;
  }

  function shorten(text, max) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function onCardClick(event) {
    const tab = event.target.closest('.yc-tab');
    if (tab) { selectResult(Number(tab.dataset.index)); return; }

    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    switch (button.dataset.action) {
      case 'font-dec': applyFontStep(state.fontStep - 1); break;
      case 'font-inc': applyFontStep(state.fontStep + 1); break;
      case 'contrast': applyContrast(!state.contrast); break;
      case 'speak': if (tts.speaking) tts.stop(); else tts.start(); break;
      case 'close': close(); break;
      default: break;
    }
  }

  function onCardKeydown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    const tab = event.target.closest?.('.yc-tab');
    if (!tab || state.tabs.length < 2) return;
    const last = state.tabs.length - 1;
    const moves = { ArrowRight: state.active + 1, ArrowLeft: state.active - 1, Home: 0, End: last };
    if (event.key in moves) {
      event.preventDefault();
      let next = moves[event.key];
      if (next > last) next = 0;
      if (next < 0) next = last;
      selectResult(next);
    }
  }

  function enableDrag(handle) {
    let start = null;
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.target.closest('button')) return;
      const rect = state.card.getBoundingClientRect();
      start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      try { handle.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
      handle.classList.add('yc-dragging');
    });
    handle.addEventListener('pointermove', (event) => {
      if (!start) return;
      placeCard(start.left + event.clientX - start.x, start.top + event.clientY - start.y);
    });
    const end = (event) => {
      if (!start) return;
      start = null;
      handle.classList.remove('yc-dragging');
      if (handle.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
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
    root.append(card);
    (options.container || document.body || document.documentElement).append(host);
    state.host = host;

    const prefs = ui().prefKey ? await prefStore.get(ui().prefKey) : null;
    if (state.card !== card) return; // closed or replaced while loading prefs
    applyFontStep(prefs?.fontStep ?? state.fontStep, { save: false, speak: false });
    applyContrast(Boolean(prefs?.highContrast), { save: false, speak: false });

    // Wait for layout (and for a <link> stylesheet if used) so we measure real sizes.
    await nextFrame();
    if (state.card !== card) return;
    initialPosition();
    card.style.visibility = '';
    card.querySelector('#yc-title')?.focus({ preventScroll: true });

    listen(window, 'resize', keepInViewport);
    listen(window, 'pagehide', () => tts.stop());
  }

  function close({ restoreFocus = true, notify = true } = {}) {
    if (!state.host) return;
    tts.stop();
    state.cleanups.splice(0).forEach((fn) => fn());
    state.host.remove();
    const focusTarget = state.restoreFocus;
    const onClose = state.options.onClose;
    Object.assign(state, { host: null, card: null, body: null, panel: null, live: null, toast: null, tabs: [] });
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
