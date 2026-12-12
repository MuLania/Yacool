// Wiring test for background.js with a mocked chrome.* API.
// Checks: menu creation, right-click -> inject content.js -> send payload,
// fallback window for restricted pages, and the keyboard shortcut.
// Run: node --test "tests/*.test.mjs"
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXT = new URL('../extension/', import.meta.url);
const messages = JSON.parse(await readFile(new URL('_locales/th/messages.json', EXT), 'utf8'));

function event() {
  const listeners = [];
  return { addListener: (fn) => listeners.push(fn), listeners, fire: (...args) => listeners.map((fn) => fn(...args)) };
}

const calls = [];
let failInjection = false;
let pageSelection = '';

const chrome = {
  runtime: {
    id: 'test',
    getURL: (p) => new URL(p, EXT).href,
    onInstalled: event(),
    onStartup: event(),
  },
  i18n: { getMessage: (key) => messages[key]?.message ?? '' },
  contextMenus: {
    removeAll: (cb) => { calls.push(['contextMenus.removeAll']); cb?.(); },
    create: (opts) => calls.push(['contextMenus.create', opts]),
    onClicked: event(),
  },
  commands: { onCommand: event() },
  scripting: {
    executeScript: async (opts) => {
      calls.push(['scripting.executeScript', opts]);
      if (failInjection) throw new Error('Cannot access a chrome:// URL');
      if (opts.func) return [{ result: pageSelection }];
      return [{ result: undefined }];
    },
  },
  tabs: {
    TAB_ID_NONE: -1,
    sendMessage: async (tabId, message, options) => { calls.push(['tabs.sendMessage', tabId, message, options]); },
  },
  storage: { session: { set: async (data) => calls.push(['storage.session.set', data]) } },
  windows: { create: async (opts) => calls.push(['windows.create', opts]) },
};

before(async () => {
  globalThis.chrome = chrome;
  // Node's fetch cannot read file:// URLs — serve extension files from disk.
  globalThis.fetch = async (url) => {
    const text = await readFile(fileURLToPath(url), 'utf8');
    return { ok: true, status: 200, text: async () => text, json: async () => JSON.parse(text) };
  };
  await import(pathToFileURL(fileURLToPath(new URL('background.js', EXT))).href);
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
const find = (name) => calls.filter((c) => c[0] === name);

test('creates the right-click menu on install', () => {
  chrome.runtime.onInstalled.fire();
  const [[, opts]] = find('contextMenus.create');
  assert.equal(opts.title, 'ค้นหาข้อมูลยาด้วย Yacool');
  assert.deepEqual(opts.contexts, ['selection']);
});

test('right-click lookup injects content.js and sends the result to the top frame', async () => {
  calls.length = 0;
  chrome.contextMenus.onClicked.fire({ menuItemId: 'yacool-lookup', selectionText: ' มะขามแขก ', frameId: 3 }, { id: 7 });
  await settle();
  const [[, inject]] = find('scripting.executeScript');
  assert.deepEqual(inject, { target: { tabId: 7, frameIds: [0] }, files: ['content.js'] });
  const [[, tabId, message, options]] = find('tabs.sendMessage');
  assert.equal(tabId, 7);
  assert.deepEqual(options, { frameId: 0 });
  assert.equal(message.type, 'YACOOL_SHOW');
  const { payload } = message;
  assert.equal(payload.query, 'มะขามแขก');
  assert.equal(payload.results[0].id, 'senna');
  assert.deepEqual(payload.results[0].sections.map((s) => s.label), ['สรรพคุณ', 'วิธีรับประทาน', 'ข้อควรระวัง']);
  assert.equal(payload.results[0].sections[2].subSections[0].label, 'เมื่อลืมยา');
  assert.ok(payload.cssText.includes('.yc-card'), 'stylesheet is sent along');
  assert.equal(payload.strings.lblSpeak, 'ฟังเสียง');
});

test('non-oral drugs use the "วิธีใช้" heading', async () => {
  calls.length = 0;
  chrome.contextMenus.onClicked.fire({ menuItemId: 'yacool-lookup', selectionText: 'เบนแซค' }, { id: 7 });
  await settle();
  const [[, , { payload }]] = find('tabs.sendMessage');
  assert.equal(payload.results[0].id, 'benzoyl-peroxide');
  assert.equal(payload.results[0].sections[1].label, 'วิธีใช้');
});

test('ignores other menu items', async () => {
  calls.length = 0;
  chrome.contextMenus.onClicked.fire({ menuItemId: 'something-else', selectionText: 'มะขามแขก' }, { id: 7 });
  await settle();
  assert.equal(find('scripting.executeScript').length, 0);
});

test('restricted pages fall back to the Yacool window', async () => {
  calls.length = 0;
  failInjection = true;
  chrome.contextMenus.onClicked.fire({ menuItemId: 'yacool-lookup', selectionText: 'ยาสมมติไม่มีในระบบ' }, { id: 9 });
  await settle();
  failInjection = false;
  const [[, saved]] = find('storage.session.set');
  assert.deepEqual(saved.yacoolLastPayload.results, []);
  const [[, win]] = find('windows.create');
  assert.ok(win.url.endsWith('viewer.html'));
  assert.equal(win.type, 'popup');
});

test('keyboard shortcut reads the selection and shows the card', async () => {
  calls.length = 0;
  pageSelection = 'แอสไพริน';
  chrome.commands.onCommand.fire('lookup-selection', { id: 11 });
  await settle();
  const [[, , { payload }]] = find('tabs.sendMessage');
  assert.equal(payload.results.length, 2);
});

test('keyboard shortcut with nothing selected does nothing', async () => {
  calls.length = 0;
  pageSelection = '   ';
  chrome.commands.onCommand.fire('lookup-selection', { id: 11 });
  await settle();
  assert.equal(find('tabs.sendMessage').length, 0);
  assert.equal(find('windows.create').length, 0);
});
