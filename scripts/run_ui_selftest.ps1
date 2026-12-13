# Run tests/ui_selftest.html and tests/popup_selftest.html in headless Chrome.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts/run_ui_selftest.ps1
param([string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe")
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
node scripts/build_prototype_data.mjs | Out-Null

$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'yacool-selftest-profile'
New-Item -ItemType Directory -Force $profileDir | Out-Null

function Invoke-HeadlessSelfTest {
  param([string]$Label, [string]$Url, [string]$OutFile)
  Start-Process -FilePath $Chrome -Wait -NoNewWindow -RedirectStandardOutput $OutFile -RedirectStandardError (Join-Path $profileDir 'stderr.txt') -ArgumentList @(
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', "--user-data-dir=$profileDir",
    '--window-size=1280,900', '--virtual-time-budget=12000', '--dump-dom', "`"$Url`""
  )

  $html = Get-Content $OutFile -Raw -Encoding UTF8
  $status = [regex]::Match($html, 'data-status="(\w+)"').Groups[1].Value
  $json = [System.Net.WebUtility]::HtmlDecode([regex]::Match($html, '<pre id="result">([\s\S]*?)</pre>').Groups[1].Value)
  $data = $json | ConvertFrom-Json
  foreach ($r in $data.results) {
    $mark = if ($r.ok) { 'PASS' } else { 'FAIL' }
    $detail = if ($r.ok -or $null -eq $r.detail) { '' } else { "  -> $($r.detail | ConvertTo-Json -Compress)" }
    Write-Host "[$mark] $($r.name)$detail"
  }
  Write-Host "`n$Label`: $status ($($data.passed) passed, $($data.failed) failed)`n"
  if ($status -ne 'PASS') { exit 1 }
}

# 1. Shadow DOM card self-test (works over file://)
$cardUrl = 'file:///' + ((Resolve-Path 'tests\ui_selftest.html').Path -replace '\\', '/')
Invoke-HeadlessSelfTest -Label 'UI self-test (content.js)' -Url $cardUrl -OutFile (Join-Path $profileDir 'dom-card.html')

# 2. Popup E2E self-test (served over localhost because popup.html uses ES modules + fetch)
$portFile = Join-Path $profileDir 'port.txt'
if (Test-Path $portFile) { Remove-Item $portFile -Force }
$serverScript = @"
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root = process.argv[2];
const portFile = process.argv[3];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const filePath = path.resolve(root, '.' + reqPath);
    if (!filePath.startsWith(path.resolve(root))) { res.writeHead(403); res.end(); return; }
    const data = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});
server.listen(0, '127.0.0.1', async () => {
  await fs.writeFile(portFile, String(server.address().port), 'utf8');
});
"@
$serverFile = Join-Path $profileDir 'serve.mjs'
Set-Content -Path $serverFile -Value $serverScript -Encoding UTF8
$serverProc = Start-Process -FilePath 'node' -ArgumentList @($serverFile, $root, $portFile) -PassThru -NoNewWindow
try {
  for ($i = 0; $i -lt 50; $i++) {
    if (Test-Path $portFile) { break }
    Start-Sleep -Milliseconds 100
  }
  if (-not (Test-Path $portFile)) { throw 'Temporary HTTP server failed to start for popup_selftest.html' }
  $port = (Get-Content $portFile -Raw).Trim()
  Invoke-HeadlessSelfTest -Label 'Popup self-test (popup.html)' -Url "http://127.0.0.1:$port/tests/popup_selftest.html" -OutFile (Join-Path $profileDir 'dom-popup.html')
} finally {
  if ($serverProc -and -not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue }
}
