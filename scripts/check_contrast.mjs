// Live WCAG 2.2 contrast check parsed directly from extension/styles.css and extension/popup.css.
// Covers both Classic and Liquid Glass UI themes, with proper alpha compositing for rgba() tokens.
// Policy:
//   - Card reading text (body, headings, sections, notices): WCAG AAA (>= 7:1)
//   - Card control buttons (voice button, FAB) & Popup UI:   WCAG AA  (>= 4.5:1)
// Usage: node scripts/check_contrast.mjs   (exit code 1 if any pair falls below target)
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../extension/src/config.js';

const extFile = (rel) => fileURLToPath(new URL(`../extension/${rel}`, import.meta.url));
const stylesCss = await readFile(extFile('styles.css'), 'utf8');
const popupCss = await readFile(extFile('popup.css'), 'utf8');

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseBlockVars(css, selector) {
  const clean = stripComments(css);
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'g');
  const vars = {};
  for (const match of clean.matchAll(re)) {
    for (const decl of match[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars[decl[1].trim()] = decl[2].trim();
    }
  }
  return vars;
}

function parseHexRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0')).join('');
}

function compositeOver(r, g, b, alpha, backdropHex) {
  const a = Math.max(0, Math.min(1, Number(alpha)));
  if (a >= 0.999) return rgbToHex(r, g, b);
  const [br, bg, bb] = parseHexRgb(backdropHex);
  return rgbToHex(
    a * r + (1 - a) * br,
    a * g + (1 - a) * bg,
    a * b + (1 - a) * bb,
  );
}

function extractHexColors(cssValue, backdropHex = '#ffffff') {
  if (!cssValue) return [];
  const colors = [];
  for (const m of cssValue.matchAll(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi)) {
    const raw = m[1].toLowerCase();
    colors.push(raw.length === 3 ? `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}` : `#${raw}`);
  }
  for (const m of cssValue.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/gi)) {
    const alpha = m[4] !== undefined ? Number(m[4]) : 1;
    colors.push(compositeOver(Number(m[1]), Number(m[2]), Number(m[3]), alpha, backdropHex));
  }
  return [...new Set(colors)];
}

function luminance(hex) {
  const [r, g, b] = parseHexRgb(hex)
    .map((x) => x / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg, bg) {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

function loadThemeMap(css, baseSelector, themeSelectorFn) {
  const base = parseBlockVars(css, baseSelector);
  const map = { default: base };
  for (const theme of CONFIG.UI.THEMES) {
    if (theme === 'default') continue;
    map[theme] = { ...base, ...parseBlockVars(css, themeSelectorFn(theme)) };
  }
  return map;
}

const cardThemes = loadThemeMap(stylesCss, '.yc-card', (t) => `.yc-card[data-theme='${t}']`);
const popupThemes = loadThemeMap(popupCss, ':root', (t) => `body[data-theme='${t}']`);

const cardLgBase = parseBlockVars(stylesCss, '.yc-root[data-theme="liquid-glass"]');
const cardLgThemes = {};
for (const theme of CONFIG.UI.THEMES) {
  const overrides = theme === 'default'
    ? {}
    : parseBlockVars(stylesCss, `.yc-root[data-theme="liquid-glass"] .yc-card[data-theme="${theme}"]`);
  cardLgThemes[theme] = { ...cardThemes[theme], ...cardLgBase, ...overrides };
}

const popupLgBase = parseBlockVars(popupCss, 'html[data-theme="liquid-glass"]');
const popupLgThemes = {};
for (const theme of CONFIG.UI.THEMES) {
  const overrides = theme === 'default'
    ? {}
    : parseBlockVars(popupCss, `html[data-theme="liquid-glass"] body[data-theme="${theme}"]`);
  popupLgThemes[theme] = { ...popupThemes[theme], ...popupLgBase, ...overrides };
}

const CARD_CHECKS = [
  ['Card body on surface', '--yc-text', '--yc-surface', 'aaa'],
  ['Card body on bg', '--yc-text', '--yc-bg', 'aaa'],
  ['Card muted on surface', '--yc-muted', '--yc-surface', 'aaa'],
  ['Card header', '--yc-on-brand', '--yc-brand-grad', 'aaa'],
  ['Card tab inactive', '--yc-seg-text', '--yc-seg-bg', 'aaa'],
  ['Card tab active', '--yc-seg-active-text', '--yc-seg-active-bg', 'aaa'],
  ['Card สรรพคุณ heading', '--yc-green-title', '--yc-green-bg', 'aaa'],
  ['Card วิธีใช้ heading', '--yc-blue-title', '--yc-blue-bg', 'aaa'],
  ['Card ข้อควรระวัง heading', '--yc-red-title', '--yc-red-bg', 'aaa'],
  ['Card นิยาม heading', '--yc-neutral-title', '--yc-neutral-bg', 'aaa'],
  ['Card notice', '--yc-notice-text', '--yc-notice-bg', 'aaa'],
  ['Card voice button', '--yc-voice-text', '--yc-voice-bg', 'aa'],
  ['Card tools FAB', '--yc-fab-text', '--yc-fab-bg', 'aa'],
  ['Card tools FAB active', '--yc-fab-active-text', '--yc-fab-active-bg', 'aa'],
];

const POPUP_CHECKS = [
  ['Popup body on surface', '--text', '--surface', 'aa'],
  ['Popup body on bg', '--text', '--bg', 'aa'],
  ['Popup muted on surface', '--muted', '--surface', 'aa'],
  ['Popup muted on bg', '--muted', '--bg', 'aa'],
  ['Popup header', '--on-brand', '--brand-grad', 'aa'],
  ['Popup tab', '--seg-text', '--seg-bg', 'aa'],
  ['Popup chip', '--chip-text', '--chip-bg', 'aa'],
  ['Popup สรรพคุณ heading', '--green-title', '--green-bg', 'aa'],
  ['Popup ข้อควรระวัง heading', '--red-title', '--red-bg', 'aa'],
];

const CARD_LG_CHECKS = [
  ['Card [LG] body on glass', '--yc-text', '--lg-card-bg', 'aaa'],
  ['Card [LG] header on glass', '--lg-header-text', '--lg-header-bg', 'aaa'],
  ['Card [LG] voice button', '#ffffff', '--lg-accent-grad', 'aa'],
];

const POPUP_LG_CHECKS = [
  ['Popup [LG] body on glass', '--text', '--lg-glass-bg', 'aa'],
  ['Popup [LG] muted on glass', '--muted', '--lg-glass-bg', 'aa'],
  ['Popup [LG] header text', '--lg-header-text', '--lg-header-bg', 'aa'],
  ['Popup [LG] header muted', '--lg-header-muted', '--lg-header-bg', 'aa'],
  ['Popup [LG] accent button', '#ffffff', '--lg-accent-grad', 'aa'],
];

let failed = 0;
const rows = [];

function resolveToken(vars, tokenOrHex, backdropHex) {
  if (tokenOrHex.startsWith('#')) return [tokenOrHex];
  return extractHexColors(vars[tokenOrHex], backdropHex);
}

function defaultBackdropFor(theme, vars) {
  if (vars['--lg-canvas']) {
    const canvas = extractHexColors(vars['--lg-canvas']);
    if (canvas[0]) return canvas[0];
  }
  return theme === 'dark' || theme === 'contrast' ? '#0f172a' : '#ffffff';
}

function runChecks(themeMap, checks, { skip = () => false } = {}) {
  for (const theme of CONFIG.UI.THEMES) {
    const vars = themeMap[theme];
    const backdrop = defaultBackdropFor(theme, vars);
    for (const [usage, fgToken, bgToken, target] of checks) {
      if (skip(theme, usage)) continue;
      const fgs = resolveToken(vars, fgToken, backdrop);
      const bgs = resolveToken(vars, bgToken, backdrop);
      if (fgs.length === 0 || bgs.length === 0) {
        failed += 1;
        rows.push(`| ${theme} | ${usage} | \`${fgToken}\` | \`${bgToken}\` | MISSING | FAIL |`);
        continue;
      }
      const need = target === 'aaa' ? 7 : 4.5;
      for (const fg of fgs) {
        for (const bg of bgs) {
          const r = ratio(fg, bg);
          const pass = r >= need;
          if (!pass) failed += 1;
          const level = pass ? (r >= 7 ? 'AAA' : 'AA') : `FAIL (<${need}:1)`;
          rows.push(`| ${theme} | ${usage} | \`${fg}\` | \`${bg}\` | ${r.toFixed(2)}:1 | ${level} |`);
        }
      }
    }
  }
}

runChecks(cardThemes, CARD_CHECKS);
runChecks(popupThemes, POPUP_CHECKS);
// High Contrast in Liquid Glass uses solid #090b10 card, classic brand header, and #ffd166 voice button.
runChecks(cardLgThemes, CARD_LG_CHECKS, {
  skip: (theme) => theme === 'contrast',
});
runChecks(popupLgThemes, POPUP_LG_CHECKS, {
  skip: (theme, usage) => theme === 'contrast' && usage.includes('accent button'),
});

console.log('| Theme | Usage | Foreground | Background | Ratio | WCAG |');
console.log('|---|---|---|---|---|---|');
console.log(rows.join('\n'));
console.log(`\nChecked ${rows.length} live CSS token pairs across ${CONFIG.UI.THEMES.length} themes (Classic + Liquid Glass).`);
if (failed) {
  console.error(`\n✖ ${failed} pair(s) below target`);
  process.exit(1);
}
