// WCAG 2.2 contrast check for the colour pairs used in extension/styles.css.
// Usage: node scripts/check_contrast.mjs   (exit code 1 if any text pair < 7:1)

const PAIRS = [
  // [theme, usage, foreground, background, kind]  kind: text (needs 7:1 for AAA) | ui (needs 3:1)
  ['default', 'Body text', '#1f1f1f', '#ffffff', 'text'],
  ['default', 'Secondary text', '#474747', '#ffffff', 'text'],
  ['default', 'Header text on brand bar', '#ffffff', '#005a61', 'text'],
  ['default', 'Toolbar button text', '#005a61', '#ffffff', 'text'],
  ['default', 'Pressed button text', '#ffffff', '#005a61', 'text'],
  ['default', 'Category chip', '#00474d', '#eef5f5', 'text'],
  ['default', 'สรรพคุณ heading', '#14501f', '#eaf6ec', 'text'],
  ['default', 'สรรพคุณ body', '#1f1f1f', '#eaf6ec', 'text'],
  ['default', 'วิธีใช้ heading', '#143c6c', '#e8f1fb', 'text'],
  ['default', 'วิธีใช้ body', '#1f1f1f', '#e8f1fb', 'text'],
  ['default', 'ข้อควรระวัง heading', '#8a1414', '#fdecec', 'text'],
  ['default', 'ข้อควรระวัง body', '#1f1f1f', '#fdecec', 'text'],
  ['default', 'Partial-match notice', '#5c3b00', '#fff4e0', 'text'],
  ['default', 'Text being read aloud', '#1f1f1f', '#fff6c7', 'text'],
  ['default', 'Toast', '#ffffff', '#1f1f1f', 'text'],
  ['default', 'Focus ring vs card', '#1a4fd1', '#ffffff', 'ui'],
  ['default', 'Button border vs toolbar', '#005a61', '#eef5f5', 'ui'],
  ['default', 'Green accent bar vs card', '#1e6b2e', '#ffffff', 'ui'],
  ['default', 'Blue accent bar vs card', '#1d4e89', '#ffffff', 'ui'],
  ['default', 'Red accent bar vs card', '#a61b1b', '#ffffff', 'ui'],
  ['contrast', 'Body text', '#ffffff', '#000000', 'text'],
  ['contrast', 'Header / chip text', '#ffff00', '#000000', 'text'],
  ['contrast', 'สรรพคุณ heading', '#7dff8f', '#000000', 'text'],
  ['contrast', 'วิธีใช้ heading', '#8fd0ff', '#000000', 'text'],
  ['contrast', 'ข้อควรระวัง heading', '#ffadad', '#000000', 'text'],
  ['contrast', 'Pressed button text', '#000000', '#ffff00', 'text'],
  ['contrast', 'Toast', '#000000', '#ffff00', 'text'],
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
  const need = kind === 'text' ? 7 : 3;
  const pass = r >= need;
  if (!pass) failed += 1;
  const level = kind === 'text' ? (r >= 7 ? 'AAA' : r >= 4.5 ? 'AA' : 'FAIL') : r >= 3 ? 'Pass (≥3:1)' : 'FAIL';
  return `| ${theme} | ${usage} | \`${fg}\` | \`${bg}\` | ${r.toFixed(2)}:1 | ${level} |`;
});

console.log('| Theme | Usage | Foreground | Background | Ratio | WCAG |');
console.log('|---|---|---|---|---|---|');
console.log(rows.join('\n'));
if (failed) {
  console.error(`\n✖ ${failed} pair(s) below target`);
  process.exit(1);
}
