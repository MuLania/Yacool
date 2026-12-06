# Render the 5 ground-up design concepts in headless Chrome and save PNGs to design/concepts/.
# Usage (from the repo root): powershell -ExecutionPolicy Bypass -File scripts/screenshot_concepts.ps1
param(
  [string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe",
  [int]$Width = 1360,
  [int]$Height = 920
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$outDir = Join-Path $root 'design\concepts'
New-Item -ItemType Directory -Force $outDir | Out-Null
$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'yacool-concepts-profile'
New-Item -ItemType Directory -Force $profileDir | Out-Null
$base = 'file:///' + ((Resolve-Path 'design\concepts.html').Path -replace '\\', '/')

$shots = [ordered]@{
  '01-rx-pharmacy-label' = 'concept=1&drug=ibuprofen'
  '02-bento-health-grid' = 'concept=2&drug=ibuprofen'
  '03-edge-side-panel'   = 'concept=3&drug=ibuprofen'
  '04-spotlight-hud'     = 'concept=4&drug=ibuprofen'
  '05-two-stage-sheet'   = 'concept=5&drug=ibuprofen'
}

foreach ($name in $shots.Keys) {
  $out = Join-Path $outDir "$name.png"
  $url = "`"$base#$($shots[$name])`""
  Start-Process -FilePath $Chrome -Wait -NoNewWindow -RedirectStandardError (Join-Path $profileDir 'stderr.txt') -ArgumentList @(
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    "--user-data-dir=$profileDir", "--window-size=$Width,$Height", '--virtual-time-budget=4000',
    "--screenshot=$out", $url
  )
  Write-Host "wrote design/concepts/$name.png"
}
