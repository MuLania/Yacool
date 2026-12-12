// Validates manifest.json, i18n message completeness (th + en), and all
// referenced files so future updates cannot ship broken paths or missing keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../extension/src/config.js';

const extUrl = (rel) => new URL(`../extension/${rel}`, import.meta.url);
const readJson = async (rel) => JSON.parse(await readFile(extUrl(rel), 'utf8'));
const exists = async (rel) => {
  try {
    await access(fileURLToPath(extUrl(rel)));
    return true;
  } catch {
    return false;
  }
};

const manifest = await readJson('manifest.json');
const locales = {
  th: await readJson('_locales/th/messages.json'),
  en: await readJson('_locales/en/messages.json'),
};

test('manifest.json follows Manifest V3 and declares required permissions', () => {
  assert.equal(manifest.manifest_version, 3);
  for (const perm of ['contextMenus', 'activeTab', 'scripting', 'storage']) {
    assert.ok(manifest.permissions.includes(perm), `missing permission "${perm}"`);
  }
  assert.equal(manifest.background?.type, 'module');
  assert.equal(manifest.default_locale, 'th');
});

test('all files referenced by manifest.json and runtime exist', async () => {
  const requiredFiles = [
    manifest.background.service_worker,
    manifest.action?.default_popup,
    ...Object.values(manifest.icons ?? {}),
    CONFIG.DATABASE.PATH,
    'content.js',
    'styles.css',
    'fonts.css',
    'popup.css',
    'popup.js',
    'viewer.html',
    'viewer.js',
    ...CONFIG.UI.FONTS.flatMap((f) => {
      const slug = f.id === 'plex' ? 'ibm-plex-sans-thai' : f.id === 'noto' ? 'noto-sans-thai' : f.id;
      return [`fonts/${slug}-thai-400-normal.woff2`, `fonts/${slug}-latin-400-normal.woff2`];
    }),
  ].filter(Boolean);
  for (const rel of requiredFiles) {
    assert.equal(await exists(rel), true, `missing extension file: ${rel}`);
  }
});

test('every __MSG_*__ placeholder and UI/section key exists in both th and en locales', () => {
  const msgRefs = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
  const sectionKeys = CONFIG.SECTIONS.flatMap((s) => [
    s.labelKey,
    ...Object.values(s.labelByRoute ?? {}),
    ...(s.subSections ?? []).map((sub) => sub.labelKey),
  ]);
  const fontKeys = CONFIG.UI.FONTS.map((f) => f.labelKey);
  const requiredKeys = new Set(['contextMenuTitle', ...msgRefs, ...CONFIG.UI_STRING_KEYS, ...sectionKeys, ...fontKeys]);

  for (const [lang, dict] of Object.entries(locales)) {
    for (const key of requiredKeys) {
      const text = dict[key]?.message;
      assert.ok(typeof text === 'string' && text.trim().length > 0, `locale "${lang}" missing message "${key}"`);
    }
  }
  assert.deepEqual(
    Object.keys(locales.th).sort(),
    Object.keys(locales.en).sort(),
    'th and en locales must have the exact same set of keys',
  );
});
