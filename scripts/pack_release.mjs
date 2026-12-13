// Packages extension/ into a clean zip archive ready for GitHub Releases,
// Microsoft Edge Add-ons, or Chrome Web Store submission (zero npm deps).
//
// Usage: node scripts/pack_release.mjs
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const EXT = path.join(ROOT, 'extension');
const DIST = path.join(ROOT, 'dist');

const manifest = JSON.parse(await readFile(path.join(EXT, 'manifest.json'), 'utf8'));
const zipName = `yacool-v${manifest.version}-chrome-edge.zip`;
const zipPath = path.join(DIST, zipName);

await mkdir(DIST, { recursive: true });
await rm(zipPath, { force: true });

if (process.platform === 'win32') {
  // Use .NET ZipFile directly (avoids Compress-Archive Write-Progress failure in non-interactive shells)
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `$ProgressPreference='SilentlyContinue'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${EXT}', '${zipPath}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-rq', zipPath, '.'], { cwd: EXT, stdio: 'inherit' });
}

const info = await stat(zipPath);
const sha256 = createHash('sha256').update(await readFile(zipPath)).digest('hex');
const kb = (info.size / 1024).toFixed(1);
console.log(`✔ Packed ${path.relative(ROOT, zipPath)} (${kb} KB)`);
console.log(`  SHA-256: ${sha256}`);
