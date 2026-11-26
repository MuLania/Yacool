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
  '01-single'      = 'state=single&theme=default&font=1'
  '02-multiple'    = 'state=multiple&theme=default&font=1'
  '03-rectal'      = 'state=rectal&theme=default&font=1'
  '04-partial'     = 'state=partial&theme=default&font=1'
  '05-notfound'    = 'state=notfound&theme=default&font=1'
  '06-contrast'    = 'state=single&theme=contrast&font=1'
  '07-large-text'  = 'state=multiple&theme=default&font=4'
  '08-contrast-large' = 'state=rectal&theme=contrast&font=5'
  '09-fallback-window' = 'state=single&theme=default&font=1&mode=page'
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
