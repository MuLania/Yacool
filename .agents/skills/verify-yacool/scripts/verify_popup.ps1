param(
  [string]$RunId = (Get-Date -Format "yyyyMMdd-HHmmss"),
  [ValidateSet('popup', 'pwa', 'welcome')]
  [string]$Surface = 'popup',
  [string]$Query = '',
  [int]$Port = 0,
  [string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path
Set-Location $repoRoot

$proofDir = Join-Path $repoRoot "tmp\verify-yacool\$RunId"
$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) "yacool-verify-$RunId"
$portFile = Join-Path $profileDir "port.txt"
$serverFile = Join-Path $profileDir "serve.mjs"
New-Item -ItemType Directory -Force $proofDir | Out-Null
New-Item -ItemType Directory -Force $profileDir | Out-Null

# Zero-dependency Node HTTP server (matches repo's Node >= 18 requirement)
$serverScript = @"
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
const root = process.argv[2];
const portFile = process.argv[3];
const requestedPort = Number(process.argv[4] || 0);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const server = http.createServer(async (req, res) => {
  try {
    let reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (reqPath.endsWith('/')) reqPath += 'index.html';
    const filePath = path.resolve(root, '.' + reqPath);
    if (!filePath.startsWith(path.resolve(root))) { res.writeHead(403); res.end(); return; }
    const data = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
});
server.listen(requestedPort, '127.0.0.1', async () => {
  await fs.writeFile(portFile, String(server.address().port), 'utf8');
});
"@
Set-Content -Path $serverFile -Value $serverScript -Encoding UTF8

$serverLog = Join-Path $profileDir "http-server.log"
$serverErr = Join-Path $profileDir "http-server.err.log"
$server = Start-Process -FilePath "node" `
  -ArgumentList @($serverFile, $repoRoot, $portFile, "$Port") `
  -WorkingDirectory $repoRoot `
  -PassThru -NoNewWindow `
  -RedirectStandardOutput $serverLog `
  -RedirectStandardError $serverErr

try {
  for ($i = 0; $i -lt 50; $i++) {
    if (Test-Path $portFile) { break }
    Start-Sleep -Milliseconds 100
  }
  if (-not (Test-Path $portFile)) {
    throw "Verification HTTP server failed to start."
  }
  $actualPort = (Get-Content $portFile -Raw).Trim()

  $relPath = switch ($Surface) {
    'popup' { 'extension/popup.html' }
    'pwa' { 'docs/index.html' }
    'welcome' { 'extension/welcome.html' }
  }
  $windowSize = if ($Surface -eq 'pwa') { '390,844' } elseif ($Surface -eq 'welcome') { '980,820' } else { '440,680' }
  $url = "http://127.0.0.1:$actualPort/$relPath"
  if ($Query) {
    $encoded = [System.Uri]::EscapeDataString($Query)
    $url = "$url`?q=$encoded"
  }

  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    try {
      $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
      if ($resp.StatusCode -eq 200) { $ready = $true; break }
    } catch {
      Start-Sleep -Milliseconds 150
    }
  }
  if (-not $ready) {
    throw "Surface at $url did not become ready in time."
  }

  $domPath = Join-Path $proofDir "$Surface-dom.html"
  $shotPath = Join-Path $proofDir "$Surface.png"
  $chromeErr = Join-Path $profileDir "chrome.err.log"

  $pDom = Start-Process -FilePath $Chrome -Wait -PassThru -NoNewWindow `
    -RedirectStandardOutput $domPath -RedirectStandardError $chromeErr `
    -ArgumentList @(
      "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
      "--user-data-dir=$profileDir", "--window-size=$windowSize",
      "--virtual-time-budget=6000", "--dump-dom", $url
    )
  if ($pDom.ExitCode -ne 0) {
    throw "Chrome --dump-dom failed with exit code $($pDom.ExitCode)"
  }

  $pShot = Start-Process -FilePath $Chrome -Wait -PassThru -NoNewWindow `
    -RedirectStandardError $chromeErr `
    -ArgumentList @(
      "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
      "--user-data-dir=$profileDir", "--window-size=$windowSize",
      "--virtual-time-budget=6000", "--screenshot=$shotPath", $url
    )
  if ($pShot.ExitCode -ne 0) {
    throw "Chrome --screenshot failed with exit code $($pShot.ExitCode)"
  }

  $dbJson = Get-Content (Join-Path $repoRoot "extension\data\drugs_database.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $expectedCount = $dbJson.entries.Count
  $dom = Get-Content $domPath -Raw -Encoding UTF8
  if ($dom -notmatch "$expectedCount รายการ") {
    throw "Surface '$Surface' DOM did not render expected database count '$expectedCount รายการ'."
  }
  if ($Surface -eq 'pwa' -and $Query -and ($dom -notmatch 'id="view-detail"[^>]*hidden=""' -or $dom -match $Query)) {
    # When ?q= matches a single entry or opens search, Query appears in #search-input or #detail-content
    if ($dom -notmatch [regex]::Escape($Query)) {
      throw "PWA deep-link ?q=$Query was not reflected in rendered DOM."
    }
  }
  if (-not (Test-Path $shotPath)) {
    throw "Screenshot was not created at $shotPath"
  }

  Write-Host "[PASS] Surface '$Surface' rendered $expectedCount entries at $url"
  Write-Host "[PROOF] DOM: $domPath"
  Write-Host "[PROOF] Screenshot: $shotPath"
}
finally {
  if ($server -and -not $server.HasExited) {
    Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path $profileDir) {
    Remove-Item -Recurse -Force $profileDir -ErrorAction SilentlyContinue
  }
}
