# Render the design prototype in headless Chrome and save mockup PNGs to design/mockups/.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts/screenshot_mockups.ps1
param(
  [string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe",
  [int]$Width = 1280,
  [int]$Height = 900
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

node scripts/build_prototype_data.mjs

$outDir = Join-Path $root 'design\mockups'
New-Item -ItemType Directory -Force $outDir | Out-Null
$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'yacool-screenshot-profile'
New-Item -ItemType Directory -Force $profileDir | Out-Null
$base = 'file:///' + ((Resolve-Path 'design\prototype.html').Path -replace '\\', '/')

$shots = [ordered]@{
  '01-single'      = 'state=single&theme=default&font=1&sec=2'
  '02-multiple'    = 'state=multiple&theme=default&font=1'
  '03-rectal'      = 'state=rectal&theme=default&font=1'
  '04-partial'     = 'state=partial&theme=default&font=1'
  '05-notfound'    = 'state=notfound&theme=default&font=1'
  '06-contrast'    = 'state=single&theme=contrast&font=1'
  '07-large-text'  = 'state=multiple&theme=default&font=4'
  '08-contrast-large' = 'state=rectal&theme=contrast&font=5&sec=2'
  '09-fallback-window' = 'state=single&theme=default&font=1&mode=page&sec=1'
  '10-tools-popover' = 'state=single&theme=default&font=1&tools=open'
  '11-theme-sepia-sarabun' = 'state=single&theme=sepia&font=1&fontFamily=sarabun'
  '12-theme-dark' = 'state=single&theme=dark&font=1&fontFamily=noto&sec=1'
}
$sizes = @{ '09-fallback-window' = '520,760' }

foreach ($name in $shots.Keys) {
  $out = Join-Path $outDir "$name.png"
  $url = "`"$base#$($shots[$name])`""
  $size = if ($sizes.ContainsKey($name)) { $sizes[$name] } else { "$Width,$Height" }
  Start-Process -FilePath $Chrome -Wait -NoNewWindow -RedirectStandardError (Join-Path $profileDir 'stderr.txt') -ArgumentList @(
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    "--user-data-dir=$profileDir", "--window-size=$size", '--virtual-time-budget=4000',
    "--screenshot=$out", $url
  )
  Write-Host "wrote design/mockups/$name.png"
}

# Capture redesigned popup.html (Settings & Search) via a transient local server
$popupScript = @'
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve('extension');
const types = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.json': 'application/json;charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  const rel = (req.url.split('?')[0] === '/' ? '/popup.html' : req.url.split('?')[0]).replace(/^\/+/, '');
  const fp = path.join(root, rel);
  if (!fp.startsWith(root) || !fs.existsSync(fp)) { res.statusCode = 404; res.end(); return; }
  res.setHeader('Content-Type', types[path.extname(fp)] || 'application/octet-stream');
  fs.createReadStream(fp).pipe(res);
});
function runShot(chrome, prof, out, url) {
  return new Promise((resolve, reject) => {
    const p = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--hide-scrollbars', `--user-data-dir=${prof}`, '--window-size=420,595', '--virtual-time-budget=3000', `--screenshot=${out}`, url], { stdio: 'ignore' });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`chrome exit ${code}`))));
  });
}
srv.listen(0, '127.0.0.1', async () => {
  const { port } = srv.address();
  const chrome = process.argv[2];
  const prof = process.argv[3];
  try {
    await runShot(chrome, prof, path.resolve('design/mockups/13-popup-settings.png'), `http://127.0.0.1:${port}/popup.html#tab=settings`);
    console.log('wrote design/mockups/13-popup-settings.png');
    await runShot(chrome, prof, path.resolve('design/mockups/14-popup-search.png'), `http://127.0.0.1:${port}/popup.html#tab=search`);
    console.log('wrote design/mockups/14-popup-search.png');
  } finally {
    srv.close();
  }
});
'@
$tmpScript = Join-Path $profileDir 'shot_popup.cjs'
$popupProfileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'yacool-popup-shot-profile'
New-Item -ItemType Directory -Force $popupProfileDir | Out-Null
Set-Content -Path $tmpScript -Value $popupScript -Encoding UTF8
node $tmpScript $Chrome $popupProfileDir
