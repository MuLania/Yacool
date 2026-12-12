// WCAG 2.2 contrast check across all 5 themes in extension/styles.css and extension/popup.css.
// Usage: node scripts/check_contrast.mjs   (exit code 1 if any card text pair < 7:1 or popup text pair < 4.5:1)

const PAIRS = [
  // Default (Ocean Glass)
  ['default', 'Body text', '#0f172a', '#f8fafc', 'text'],
  ['default', 'Secondary text', '#475569', '#ffffff', 'text'],
  ['default', 'Header sapphire', '#ffffff', '#0f3d6e', 'text'],
  ['default', 'Header ocean', '#ffffff', '#115e73', 'text'],
  ['default', 'Segmented tab (inactive)', '#1e293b', '#e2e8f0', 'text'],
  ['default', 'Segmented tab (active)', '#0f3d6e', '#ffffff', 'text'],
  ['default', 'Voice button', '#ffffff', '#0f3d6e', 'text'],
  ['default', 'สรรพคุณ heading', '#065f46', '#ecfdf5', 'text'],
  ['default', 'วิธีใช้ heading', '#1e3a8a', '#eff6ff', 'text'],
  ['default', 'ข้อควรระวัง heading', '#881337', '#fff1f2', 'text'],
  ['default', 'เมื่อลืมยา heading', '#78350f', '#fffbeb', 'text'],

  // Sepia (Warm Paper)
  ['sepia', 'Body text', '#261c14', '#fbf7ee', 'text'],
  ['sepia', 'Secondary text', '#524133', '#fffdf8', 'text'],
  ['sepia', 'Header cocoa', '#ffffff', '#5c341d', 'text'],
  ['sepia', 'Header amber-brown', '#ffffff', '#784421', 'text'],
  ['sepia', 'Segmented tab (inactive)', '#2e2016', '#ebe1d0', 'text'],
  ['sepia', 'Segmented tab (active)', '#5c341d', '#fffdf8', 'text'],
  ['sepia', 'Category chip', '#5c341d', '#f3e8d8', 'text'],

  // Mint (Mint Clinical Care)
  ['mint', 'Body text', '#06281e', '#f2fbf7', 'text'],
  ['mint', 'Secondary text', '#2c5245', '#ffffff', 'text'],
  ['mint', 'Header forest', '#ffffff', '#064e3b', 'text'],
  ['mint', 'Header teal', '#ffffff', '#0f6259', 'text'],
  ['mint', 'Segmented tab (inactive)', '#063729', '#d7efe6', 'text'],
  ['mint', 'Segmented tab (active)', '#064e3b', '#ffffff', 'text'],
  ['mint', 'Category chip', '#064e3b', '#d1fae5', 'text'],

  // Dark (Slate Night)
  ['dark', 'Body text', '#f1f5f9', '#0f172a', 'text'],
  ['dark', 'Secondary text', '#cbd5e1', '#1e293b', 'text'],
  ['dark', 'Header navy', '#f8fafc', '#172554', 'text'],
  ['dark', 'Header deep cyan', '#f8fafc', '#164e63', 'text'],
  ['dark', 'Segmented tab (inactive)', '#e2e8f0', '#0b1120', 'text'],
  ['dark', 'Segmented tab (active)', '#7dd3fc', '#1e293b', 'text'],
  ['dark', 'Voice button', '#ffffff', '#1e40af', 'text'],
  ['dark', 'Voice button gradient end', '#ffffff', '#075985', 'text'],
  ['dark', 'สรรพคุณ heading', '#6ee7b7', '#0c2922', 'text'],
  ['dark', 'วิธีใช้ heading', '#93c5fd', '#132342', 'text'],
  ['dark', 'ข้อควรระวัง heading', '#fda4af', '#311320', 'text'],
  ['dark', 'เมื่อลืมยา heading', '#fde68a', '#2a1d08', 'text'],

  // High Contrast (Obsidian + Amber)
  ['contrast', 'Body text on obsidian', '#f8fafc', '#090b10', 'text'],
  ['contrast', 'Header / chip / focus amber', '#ffd166', '#090b10', 'text'],
  ['contrast', 'Active tab / voice button', '#090b10', '#ffd166', 'text'],
  ['contrast', 'สรรพคุณ heading', '#6ee7b7', '#111520', 'text'],
  ['contrast', 'วิธีใช้ heading', '#7dd3fc', '#111520', 'text'],
  ['contrast', 'ข้อควรระวัง heading', '#fda4af', '#111520', 'text'],
  ['contrast', 'เมื่อลืมยา heading', '#fde68a', '#111520', 'text'],

  // Popup-specific pairs (WCAG AA >= 4.5:1)
  ['default', 'Popup muted on bg', '#475569', '#f1f5f9', 'aa'],
  ['default', 'Popup chip', '#0c4a6e', '#e0f2fe', 'aa'],
  ['default', 'Popup dangerous tag', '#713f12', '#fef3c7', 'aa'],
  ['default', 'Popup star active', '#92400e', '#fef3c7', 'aa'],
  ['default', 'Popup link button', '#0f3d6e', '#ffffff', 'aa'],
  ['sepia', 'Popup muted on bg', '#524133', '#f4eee1', 'aa'],
  ['sepia', 'Popup star active', '#92400e', '#fef3c7', 'aa'],
  ['mint', 'Popup muted on bg', '#2c5245', '#eaf7f1', 'aa'],
  ['mint', 'Popup star active', '#92400e', '#fef3c7', 'aa'],
  ['dark', 'Popup muted on bg', '#cbd5e1', '#0f172a', 'aa'],
  ['dark', 'Popup dangerous tag', '#fde68a', '#2a1d08', 'aa'],
  ['dark', 'Popup link button', '#7dd3fc', '#1e293b', 'aa'],
  ['contrast', 'Popup muted on surface', '#e2e8f0', '#111520', 'aa'],
  ['contrast', 'Popup toast', '#090b10', '#ffd166', 'aa'],
];

function luminance(hex) {
  const [r, g, b] = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg, bg) {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

let failed = 0;
const rows = PAIRS.map(([theme, usage, fg, bg, kind]) => {
  const r = ratio(fg, bg);
  const need = kind === 'text' ? 7 : kind === 'aa' ? 4.5 : 3;
  const pass = r >= need;
  if (!pass) failed += 1;
  const level = kind === 'ui' ? (r >= 3 ? 'Pass (≥3:1)' : 'FAIL') : (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : 'FAIL');
  return `| ${theme} | ${usage} | \`${fg}\` | \`${bg}\` | ${r.toFixed(2)}:1 | ${level} |`;
});

console.log('| Theme | Usage | Foreground | Background | Ratio | WCAG |');
console.log('|---|---|---|---|---|---|');
console.log(rows.join('\n'));
if (failed) {
  console.error(`\n✖ ${failed} pair(s) below target`);
  process.exit(1);
}
