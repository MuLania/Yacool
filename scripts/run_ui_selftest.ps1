# Run tests/ui_selftest.html in headless Chrome and print the result.
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts/run_ui_selftest.ps1
param([string]$Chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe")
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
node scripts/build_prototype_data.mjs | Out-Null

$profileDir = Join-Path ([System.IO.Path]::GetTempPath()) 'yacool-selftest-profile'
New-Item -ItemType Directory -Force $profileDir | Out-Null
$dom = Join-Path $profileDir 'dom.html'
$url = 'file:///' + ((Resolve-Path 'tests\ui_selftest.html').Path -replace '\\', '/')

Start-Process -FilePath $Chrome -Wait -NoNewWindow -RedirectStandardOutput $dom -RedirectStandardError (Join-Path $profileDir 'stderr.txt') -ArgumentList @(
  '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', "--user-data-dir=$profileDir",
  '--window-size=1280,900', '--virtual-time-budget=10000', '--dump-dom', "`"$url`""
)

$html = Get-Content $dom -Raw -Encoding UTF8
$status = [regex]::Match($html, 'data-status="(\w+)"').Groups[1].Value
$json = [System.Net.WebUtility]::HtmlDecode([regex]::Match($html, '<pre id="result">([\s\S]*?)</pre>').Groups[1].Value)
$data = $json | ConvertFrom-Json
foreach ($r in $data.results) {
  $mark = if ($r.ok) { 'PASS' } else { 'FAIL' }
  $detail = if ($r.ok -or $null -eq $r.detail) { '' } else { "  -> $($r.detail | ConvertTo-Json -Compress)" }
  Write-Host "[$mark] $($r.name)$detail"
}
Write-Host "`nUI self-test: $status ($($data.passed) passed, $($data.failed) failed)"
if ($status -ne 'PASS') { exit 1 }
