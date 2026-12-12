/**
 * Yacool — service worker (Manifest V3).
 *
 * Flow: user selects text -> right-click "ค้นหาข้อมูลยาด้วย Yacool"
 *       (or presses the keyboard shortcut) -> search the bundled database
 *       -> inject content.js into the current tab -> send it the result
 *       -> content.js draws the pop-up card on the page.
 * If the page cannot be scripted (chrome:// pages, Chrome Web Store, file://
 * without permission, ...), the same card opens in a small Yacool window.
 */
import { CONFIG } from './src/config.js';
import { loadDatabase } from './src/db.js';
import { buildIndex } from './src/search.js';
import { buildPayload, buildErrorPayload } from './src/payload.js';
import { recordFoundDrug, recordMissedQuery, submitDrugSuggestion } from './src/telemetry.js';

const MESSAGE_SHOW = 'YACOOL_SHOW';
const MESSAGE_SUGGEST = 'YACOOL_SUGGEST_DRUG';
const SESSION_PAYLOAD_KEY = 'yacoolLastPayload'; // read by viewer.js

let searchIndex = null;
let cssText = null;

const getMessage = (key) => chrome.i18n.getMessage(key);

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONFIG.MENU_ID,
      title: getMessage('contextMenuTitle'),
      contexts: ['selection'],
    });
  });
}

chrome.runtime.onInstalled.addListener(createContextMenu);
chrome.runtime.onStartup.addListener(createContextMenu);

async function getIndex() {
  if (!searchIndex) {
    const db = await loadDatabase();
    searchIndex = { meta: db.meta, index: buildIndex(db.entries) };
  }
  return searchIndex;
}

async function getCssText() {
  if (cssText === null) {
    const response = await fetch(chrome.runtime.getURL('styles.css'));
    cssText = await response.text();
  }
  return cssText;
}

async function createPayload(selectionText) {
  try {
    const [{ meta, index }, css] = await Promise.all([getIndex(), getCssText()]);
    return buildPayload({ selectionText, index, meta, cssText: css, getMessage });
  } catch (error) {
    console.error('[Yacool]', error);
    return buildErrorPayload({ selectionText, error, cssText: cssText ?? '', getMessage });
  }
}

// ---------------------------------------------------------------------------
// Delivering the card
// ---------------------------------------------------------------------------

async function showInTab(tabId, payload) {
  // Always draw in the top frame so the card is never trapped in a small iframe.
  await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ['content.js'] });
  await chrome.tabs.sendMessage(tabId, { type: MESSAGE_SHOW, payload }, { frameId: 0 });
}

async function showInWindow(payload) {
  await chrome.storage.session.set({ [SESSION_PAYLOAD_KEY]: payload });
  await chrome.windows.create({
    url: chrome.runtime.getURL('viewer.html'),
    type: 'popup',
    width: 520,
    height: 760,
  });
}

async function recordHistory(drugId) {
  if (!drugId || !chrome.storage?.sync?.get) return;
  try {
    const key = CONFIG.UI.HISTORY_KEY;
    const data = await chrome.storage.sync.get(key);
    const prev = Array.isArray(data?.[key]) ? data[key] : [];
    const next = [drugId, ...prev.filter((id) => id !== drugId)].slice(0, CONFIG.UI.MAX_HISTORY);
    await chrome.storage.sync.set({ [key]: next });
  } catch {
    /* history is optional */
  }
}

async function lookup(selectionText, tab) {
  const payload = await createPayload(selectionText);
  if (payload?.results?.[0]?.id && payload.matchMode !== 'symptom') {
    recordHistory(payload.results[0].id);
    recordFoundDrug(payload.results[0].id);
  } else if (!payload?.error && (!payload?.results || payload.results.length === 0)) {
    recordMissedQuery(selectionText);
  }
  if (tab?.id != null && tab.id !== chrome.tabs.TAB_ID_NONE) {
    try {
      await showInTab(tab.id, payload);
      return;
    } catch (error) {
      console.warn('[Yacool] Cannot draw on this page, opening a window instead:', error?.message);
    }
  }
  await showInWindow(payload);
}

// Handle manual drug suggestions sent from content.js / viewer.js
chrome.runtime.onMessage?.addListener((message, _sender, sendResponse) => {
  if (message?.type !== MESSAGE_SUGGEST) return false;
  submitDrugSuggestion(message.query, { source: message.source || 'card' })
    .then((res) => sendResponse(res))
    .catch(() => sendResponse({ ok: false, reason: 'error' }));
  return true;
});

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONFIG.MENU_ID) return;
  lookup(info.selectionText ?? '', tab);
});

// Keyboard shortcut (see "commands" in manifest.json) — no mouse needed.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'lookup-selection' || tab?.id == null) return;
  let selectionText = '';
  try {
    const injections = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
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
    selectionText = injections.map((item) => item?.result ?? '').find((text) => text.trim()) ?? '';
  } catch (error) {
    console.warn('[Yacool] Cannot read the selection on this page:', error?.message);
  }
  if (selectionText.trim()) lookup(selectionText, tab);
});
