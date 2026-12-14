/**
 * Yacool — service worker (Manifest V3) Chrome event wiring.
 *
 * Connects Chrome extension adapters to BackgroundController.
 */
import { CONFIG } from './src/config.js';
import { loadCatalog } from './src/catalog.js';
import { getTranslatorForLanguage } from './src/i18n.js';
import { createUserState } from './src/user_state.js';
import {
  recordFoundDrug,
  recordMissedQuery,
  submitDrugSuggestion,
  getTelemetryData,
  setTelemetryConsent,
  clearTelemetryData,
} from './src/telemetry.js';
import { createBackgroundController } from './src/background_controller.js';

const { SHOW: MESSAGE_SHOW, SESSION_PAYLOAD_KEY } = CONFIG.MESSAGES;

let cssTextCache = null;

async function getCssText() {
  if (cssTextCache === null) {
    const response = await fetch(chrome.runtime.getURL('styles.css'));
    cssTextCache = await response.text();
  }
  return cssTextCache;
}

const chromeBrowserAdapter = {
  tabIdNone: chrome.tabs?.TAB_ID_NONE ?? -1,

  createContextMenu(opts) {
    chrome.contextMenus.removeAll(() => {
      // onInstalled and onStartup can both fire; swallow the duplicate-id error.
      chrome.contextMenus.create(opts, () => void chrome.runtime.lastError);
    });
  },

  async showInTab(tabId, payload) {
    // Always draw in the top frame so the card is never trapped in a small iframe.
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ['content.js'] });
    await chrome.tabs.sendMessage(tabId, { type: MESSAGE_SHOW, payload }, { frameId: 0 });
  },

  async showInWindow(payload) {
    await chrome.storage.session.set({ [SESSION_PAYLOAD_KEY]: payload });
    await chrome.windows.create({
      url: chrome.runtime.getURL('viewer.html'),
      type: 'popup',
      width: 520,
      height: 760,
    });
  },

  async readSelectionFromTab(tabId) {
    const injections = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const direct = String(window.getSelection?.() ?? '').trim();
        if (direct) return direct;
        const active = document.activeElement;
        if (active && typeof active.value === 'string' && typeof active.selectionStart === 'number') {
          return active.value.slice(active.selectionStart, active.selectionEnd).trim();
        }
        return '';
      },
    });
    return injections.map((item) => item?.result ?? '').find((text) => text.trim()) ?? '';
  },
};

const controller = createBackgroundController({
  loadCatalog,
  getCssText,
  getMessage: (key) => chrome.i18n.getMessage(key),
  getTranslator: getTranslatorForLanguage,
  userState: createUserState(),
  telemetry: { recordFoundDrug, recordMissedQuery, submitDrugSuggestion, getTelemetryData, setTelemetryConsent, clearTelemetryData },
  browser: chromeBrowserAdapter,
});

chrome.runtime.onInstalled.addListener((details) => {
  controller.setupContextMenu();
  if (details?.reason === 'install') {
    chrome.tabs?.create?.({ url: chrome.runtime.getURL('welcome.html') });
  }
});
chrome.runtime.onStartup.addListener(() => controller.setupContextMenu());

chrome.runtime.onMessage?.addListener((message, _sender, sendResponse) => {
  const result = controller.handleMessage(message);
  if (!result) return false;
  result.then(sendResponse).catch(() => sendResponse({ ok: false, reason: 'error' }));
  return true;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  controller.handleContextMenuClick(info, tab);
});

chrome.commands.onCommand.addListener((command, tab) => {
  controller.handleCommand(command, tab);
});
