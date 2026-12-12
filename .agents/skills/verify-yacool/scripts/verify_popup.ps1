param(
  [string]$RunId = (Get-Date -Format "yyyyMMdd-HHmmss"),
  [int]$Port = 0,
  [string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path
Set-Location $repoRoot

if ($Port -eq 0) {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $Port = ($listener.LocalEndpoint).Port
  $listener.Stop()
}

$proofDir = Join-Path $repoRoot "tmp\verify-yacool\$RunId"
$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) "yacool-verify-$RunId"
New-Item -ItemType Directory -Force $proofDir | Out-Null
New-Item -ItemType Directory -Force $profileDir | Out-Null

$serverLog = Join-Path $profileDir "http-server.log"
$serverErr = Join-Path $profileDir "http-server.err.log"
$server = Start-Process -FilePath "python" `
  -ArgumentList @("-m", "http.server", "$Port", "--bind", "127.0.0.1") `
  -WorkingDirectory $repoRoot `
  -PassThru -NoNewWindow `
  -RedirectStandardOutput $serverLog `
  -RedirectStandardError $serverErr

try {
  $url = "http://127.0.0.1:$Port/extension/popup.html"
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    try {
      $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
      if ($resp.StatusCode -eq 200) { $ready = $true; break }
    } catch {
      Start-Sleep -Milliseconds 200
    }
  }
  if (-not $ready) {
    throw "Popup server at $url did not become ready in time."
  }

  $domPath = Join-Path $proofDir "popup-dom.html"
  $shotPath = Join-Path $proofDir "popup.png"
  $chromeErr = Join-Path $profileDir "chrome.err.log"

  $pDom = Start-Process -FilePath $Chrome -Wait -PassThru -NoNewWindow `
    -RedirectStandardOutput $domPath -RedirectStandardError $chromeErr `
    -ArgumentList @(
      "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
      "--user-data-dir=$profileDir", "--window-size=440,680",
      "--virtual-time-budget=5000", "--dump-dom", $url
    )
  if ($pDom.ExitCode -ne 0) {
    throw "Chrome --dump-dom failed with exit code $($pDom.ExitCode)"
  }

  $pShot = Start-Process -FilePath $Chrome -Wait -PassThru -NoNewWindow `
    -RedirectStandardError $chromeErr `
    -ArgumentList @(
      "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run",
      "--user-data-dir=$profileDir", "--window-size=440,680",
      "--virtual-time-budget=5000", "--screenshot=$shotPath", $url
    )
  if ($pShot.ExitCode -ne 0) {
    throw "Chrome --screenshot failed with exit code $($pShot.ExitCode)"
  }

  $dbJson = Get-Content (Join-Path $repoRoot "extension\data\drugs_database.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $expectedCount = $dbJson.entries.Count
  $dom = Get-Content $domPath -Raw -Encoding UTF8
  if ($dom -notmatch "$expectedCount รายการ") {
    throw "Popup DOM did not render expected database count '$expectedCount รายการ'."
  }
  if (-not (Test-Path $shotPath)) {
    throw "Screenshot was not created at $shotPath"
  }

  Write-Host "[PASS] Popup rendered $expectedCount entries at $url"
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
