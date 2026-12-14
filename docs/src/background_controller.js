/**
 * Yacool — background lookup & message controller.
 *
 * Pure orchestration module accepting catalog, CSS, userState, telemetry,
 * and browser adapters so extension/background.js stays a thin Chrome event
 * wiring shell and tests run synchronously with isolated in-memory adapters.
 */
import { CONFIG } from './config.js';
import { buildErrorPayload } from './catalog.js';
import { hasSuggestedTerm } from './telemetry.js';

const {
  SUGGEST_DRUG: MESSAGE_SUGGEST,
  STATE_GET: MESSAGE_STATE_GET,
  PREFS_UPDATE: MESSAGE_PREFS_UPDATE,
  BOOKMARK_TOGGLE: MESSAGE_BOOKMARK_TOGGLE,
  HISTORY_RECORD: MESSAGE_HISTORY_RECORD,
  HISTORY_CLEAR: MESSAGE_HISTORY_CLEAR,
  UI_THEME_SET: MESSAGE_UI_THEME_SET,
  TELEMETRY_CONSENT_SET: MESSAGE_TELEMETRY_CONSENT_SET,
  TELEMETRY_RECORD_FOUND: MESSAGE_TELEMETRY_RECORD_FOUND,
  TELEMETRY_RECORD_MISSED: MESSAGE_TELEMETRY_RECORD_MISSED,
  TELEMETRY_CLEAR: MESSAGE_TELEMETRY_CLEAR,
} = CONFIG.MESSAGES;

// Wrap a write so the reply always carries an explicit result key and never
// resolves to a bare falsy value (which chrome.runtime would drop).
const reply = (key) => (value) => ({ ok: true, [key]: value });

export function createBackgroundController({
  loadCatalog,
  getCssText,
  getMessage,
  getTranslator,
  userState,
  telemetry,
  browser,
  logger = console,
}) {
  let lastCssText = '';

  async function resolveCssText() {
    const css = await getCssText();
    lastCssText = css ?? '';
    return lastCssText;
  }

  async function resolveTranslator() {
    if (typeof getTranslator === 'function') {
      const prefs = await userState.getPrefs().catch(() => CONFIG.UI.DEFAULT_PREFS);
      return getTranslator(prefs?.language ?? CONFIG.UI.DEFAULT_LANGUAGE);
    }
    return getMessage;
  }

  async function setupContextMenu() {
    const t = await resolveTranslator();
    return browser.createContextMenu({
      id: CONFIG.MENU_ID,
      title: t('contextMenuTitle'),
      contexts: ['selection'],
    });
  }

  async function createPayload(selectionText) {
    const t = await resolveTranslator();
    try {
      const [catalog, cssText] = await Promise.all([loadCatalog(), resolveCssText()]);
      const payload = catalog.lookupPayload({ selectionText, cssText, getMessage: t });
      if (!payload.results?.length && typeof telemetry?.getTelemetryData === 'function') {
        const data = await telemetry.getTelemetryData().catch(() => null);
        if (data && hasSuggestedTerm(data, payload.query)) {
          payload.alreadySuggested = true;
        }
      }
      return payload;
    } catch (error) {
      logger.error?.('[Yacool]', error);
      return buildErrorPayload({ selectionText, error, cssText: lastCssText, getMessage: t });
    }
  }

  async function lookup(selectionText, tab) {
    const payload = await createPayload(selectionText);
    const sideEffects = [];

    if (payload?.results?.[0]?.id && payload.matchMode !== 'symptom') {
      const drugId = payload.results[0].id;
      sideEffects.push(userState.recordHistory(drugId));
      sideEffects.push(telemetry.recordFoundDrug(drugId));
    } else if (!payload?.error && (!payload?.results || payload.results.length === 0)) {
      sideEffects.push(telemetry.recordMissedQuery(selectionText));
    }

    let delivered = 'window';
    const deliver = async () => {
      if (tab?.id != null && tab.id !== browser.tabIdNone) {
        try {
          await browser.showInTab(tab.id, payload);
          delivered = 'tab';
          return;
        } catch (error) {
          logger.warn?.('[Yacool] Cannot draw on this page, opening a window instead:', error?.message);
        }
      }
      await browser.showInWindow(payload);
    };

    await Promise.allSettled([deliver(), ...sideEffects]);
    return { payload, delivered };
  }

  async function handleContextMenuClick(info, tab) {
    if (info?.menuItemId !== CONFIG.MENU_ID) return null;
    return lookup(info.selectionText ?? '', tab);
  }

  async function handleCommand(command, tab) {
    if (command !== 'lookup-selection' || tab?.id == null) return null;
    try {
      const selectionText = await browser.readSelectionFromTab(tab.id);
      if (!selectionText || !String(selectionText).trim()) return null;
      return await lookup(selectionText, tab);
    } catch (error) {
      logger.warn?.('[Yacool] Cannot read the selection on this page:', error?.message);
      return null;
    }
  }

  /**
   * Single-writer router: every surface (card, popup) sends writes here so the
   * service worker owns one UserState / telemetry write chain for the whole
   * extension. Returns a Promise for handled types, or null for unknown ones.
   */
  function handleMessage(message) {
    switch (message?.type) {
      case MESSAGE_SUGGEST:
        return telemetry.submitDrugSuggestion(message.query, { source: message.source || 'card' });
      case MESSAGE_STATE_GET:
        return userState.load();
      case MESSAGE_PREFS_UPDATE:
        return userState.updatePrefs(message.patch).then(async (prefs) => {
          if (message.patch && 'language' in message.patch) {
            await setupContextMenu().catch(() => {});
          }
          return { ok: true, prefs };
        });
      case MESSAGE_BOOKMARK_TOGGLE:
        return userState.toggleBookmark(message.drugId);
      case MESSAGE_HISTORY_RECORD:
        return userState.recordHistory(message.drugId).then(reply('history'));
      case MESSAGE_HISTORY_CLEAR:
        return userState.clearHistory().then(reply('history'));
      case MESSAGE_UI_THEME_SET:
        return userState.setUiTheme(message.uiTheme).then(reply('uiTheme'));
      case MESSAGE_TELEMETRY_CONSENT_SET:
        return telemetry.setTelemetryConsent(message.consent ?? {}).then(reply('consent'));
      case MESSAGE_TELEMETRY_RECORD_FOUND:
        return telemetry.recordFoundDrug(message.drugId).then(reply('recorded'));
      case MESSAGE_TELEMETRY_RECORD_MISSED:
        return telemetry.recordMissedQuery(message.query).then(reply('result'));
      case MESSAGE_TELEMETRY_CLEAR:
        return telemetry.clearTelemetryData().then(reply('data'));
      default:
        return null;
    }
  }

  return {
    setupContextMenu,
    createPayload,
    lookup,
    handleContextMenuClick,
    handleCommand,
    handleMessage,
  };
}
