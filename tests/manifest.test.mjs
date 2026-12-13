// Validates manifest.json, i18n message completeness (th + en, including popup.js),
// version parity, schema alignment, and all referenced runtime files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../extension/src/config.js';
import { buildExportPayload } from '../extension/src/telemetry.js';

const rootUrl = (rel) => new URL(`../${rel}`, import.meta.url);
const extUrl = (rel) => new URL(`../extension/${rel}`, import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));
const exists = async (rel) => {
  try {
    await access(fileURLToPath(extUrl(rel)));
    return true;
  } catch {
    return false;
  }
};

const manifest = await readJson(extUrl('manifest.json'));
const pkg = await readJson(rootUrl('package.json'));
const schema = await readJson(extUrl('data/drugs_database.schema.json'));
const popupSource = await readFile(extUrl('popup.js'), 'utf8');
const themeInitSource = await readFile(extUrl('theme-init.js'), 'utf8');
const locales = {
  th: await readJson(extUrl('_locales/th/messages.json')),
  en: await readJson(extUrl('_locales/en/messages.json')),
};

test('manifest.json follows Manifest V3 and declares required permissions', () => {
  assert.equal(manifest.manifest_version, 3);
  for (const perm of ['contextMenus', 'activeTab', 'scripting', 'storage']) {
    assert.ok(manifest.permissions.includes(perm), `missing permission "${perm}"`);
  }
  assert.equal(manifest.background?.type, 'module');
  assert.equal(manifest.default_locale, 'th');
});

test('version is consistent across manifest.json, package.json, CONFIG, and telemetry export', () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(CONFIG.VERSION, pkg.version);
  assert.equal(buildExportPayload({}).extensionVersion, pkg.version);
});

test('drugs_database.schema.json aligns with CONFIG.DATABASE contract', () => {
  const entryProps = schema.$defs.entry.properties;
  assert.deepEqual(entryProps.route.enum, [...CONFIG.DATABASE.ROUTES]);
  assert.deepEqual(entryProps.type.enum, [...CONFIG.DATABASE.ENTRY_TYPES]);
  for (const tag of CONFIG.DATABASE.SAFETY_TAGS) {
    assert.ok(entryProps.safety_tag.enum.includes(tag), `schema safety_tag missing "${tag}"`);
  }
  assert.ok(entryProps.missed_dose, 'schema must define missed_dose');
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
    'welcome.html',
    'welcome.js',
    'theme-init.js',
    'src/i18n.js',
    'src/voice_search.js',
    ...CONFIG.UI.FONTS.flatMap((f) =>
      f.weights.flatMap((w) => [
        `fonts/${f.slug}-thai-${w}-normal.woff2`,
        `fonts/${f.slug}-latin-${w}-normal.woff2`,
      ]),
    ),
  ].filter(Boolean);
  for (const rel of requiredFiles) {
    assert.equal(await exists(rel), true, `missing extension file: ${rel}`);
  }
  assert.ok(
    themeInitSource.includes(`'${CONFIG.UI.UI_THEME_KEY}'`),
    `theme-init.js must reference CONFIG.UI.UI_THEME_KEY ("${CONFIG.UI.UI_THEME_KEY}")`,
  );
});

test('every __MSG_*__, card, popup, section, and font i18n key exists in both th and en locales', () => {
  const msgRefs = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
  const popupKeys = [...popupSource.matchAll(/\bmsg\(\s*'([^']+)'/g)].map((m) => m[1]);
  const sectionKeys = CONFIG.SECTIONS.flatMap((s) => [
    s.labelKey,
    ...Object.values(s.labelByRoute ?? {}),
    ...(s.subSections ?? []).map((sub) => sub.labelKey),
  ]);
  const fontKeys = CONFIG.UI.FONTS.map((f) => f.labelKey);
  const themeKeys = CONFIG.UI.THEME_META.map((t) => t.labelKey);
  const requiredKeys = new Set([
    'contextMenuTitle',
    ...msgRefs,
    ...CONFIG.UI_STRING_KEYS,
    ...popupKeys,
    ...sectionKeys,
    ...fontKeys,
    ...themeKeys,
  ]);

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
