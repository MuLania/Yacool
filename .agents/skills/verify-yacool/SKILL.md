---
name: verify-yacool
description: >-
  Verify Yacool v1.0.0 (Chrome/Edge Manifest V3 drug-lookup extension and
  offline Mobile/Web PWA) end to end: run DB, Live CSS contrast (Classic +
  Liquid Glass), prototype/PWA sync, and Node unit checks; drive Shadow DOM
  card & Popup E2E self-tests in headless Chrome; and capture live HTTP
  snapshots/screenshots for popup, Mobile PWA, and welcome pages. Use when
  verifying Yacool UI, search, i18n, accessibility, PWA, or release builds.
---

# Verify Yacool

Verification skill for **Yacool v1.0.0**, a zero-build Manifest V3 extension (`extension/`)
and synced offline Mobile/Web PWA (`docs/`):
- Floating closed Shadow DOM drug card (`extension/content.js`)
- Interactive popup (`extension/popup.html`) & Mobile/Web PWA (`docs/index.html`)
- First-install interactive onboarding (`extension/welcome.html`) & fallback window (`extension/viewer.html`)
- Node-based validation, live CSS contrast, build-sync, packaging, and unit suites (`scripts/`, `tests/`)

## 1. Doctor

Run this read-only check first whenever anything looks off:

```powershell
node -v; Test-Path "C:\Program Files\Google\Chrome\Application\chrome.exe"; Test-Path "extension\manifest.json"; Test-Path "docs\index.html"; npm run check
```

Expected:
- Node `>= 18`
- All three `Test-Path` calls return `True`
- `npm run check` exits `0` (`575 entries` valid, `203` Classic + Liquid Glass WCAG contrast pairs passing, `prototype-data.js` up to date, `docs/` PWA `52` files up to date, `62` passing Node unit tests).

## 2. Launch

Yacool has four runnable verification surfaces:

1. **Automated Shadow DOM Card & Popup E2E (`npm run ui-test`)** — runs `scripts/run_ui_selftest.ps1`:
   - Rebuilds `design/prototype-data.js`
   - Opens `tests/ui_selftest.html` via `file://` in headless Chrome (`61` Shadow DOM assertions)
   - Starts a disposable `127.0.0.1` Node HTTP server and runs `tests/popup_selftest.html` (`22` Popup E2E assertions covering consent, symptom chips, category filter, telemetry, references/share, and live `ไทย / English` toggle)
2. **Live Popup (`extension/popup.html`)** — served over HTTP on `127.0.0.1` via [verify_popup.ps1](./scripts/verify_popup.ps1) with `-Surface popup` (default).
3. **Mobile/Web PWA (`docs/index.html`)** — served over HTTP on `127.0.0.1` via [verify_popup.ps1](./scripts/verify_popup.ps1) with `-Surface pwa` (supports `-Query "<term>"` for `?q=` deep-link / Share Target verification and mobile viewport `390x844`).
4. **Onboarding Playground (`extension/welcome.html`)** — served over HTTP on `127.0.0.1` via [verify_popup.ps1](./scripts/verify_popup.ps1) with `-Surface welcome`.

Readiness criterion: HTTP `200` from the disposable server AND rendered DOM confirms expected content (`#pp-db-count` displays `575 รายการ` for `popup`/`pwa`, or `#welcome-meta` displays `575 รายการ` for `welcome`).

**Isolation:** Never drive the user's interactive Chrome profile. Always use a unique `--user-data-dir` (`$env:TEMP\yacool-verify-<runId>`) and a disposable `127.0.0.1` port per run.

## 3. Drive

- **Full static + sync + unit suite:** `npm run check`
- **Shadow DOM card (61 assertions) + Popup E2E (22 assertions):** `npm run ui-test`
- **Release archive build check:** `npm run pack` (writes `dist/yacool-v1.0.0-chrome-edge.zip` + SHA-256)
- **Live HTTP surface capture (DOM + screenshot):**
  ```powershell
  # Extension Popup (default)
  powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId smoke-popup

  # Mobile PWA (mobile viewport + optional ?q= deep-link)
  powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId smoke-pwa -Surface pwa -Query "พาราเซตามอล"

  # First-install Welcome page
  powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId smoke-welcome -Surface welcome
  ```
- **Manual Chrome extension-only paths (context menu, `Alt+Shift+Y`, `chrome://` fallback, `chrome.storage.onChanged` multi-surface sync):**
  Headless `--dump-dom` / `--screenshot` cannot open OS-level right-click context menus or load unpacked extensions with active-tab permissions. Use `tests/background.test.mjs` + `npm run ui-test` for automated coverage, or load `extension/` unpacked in `chrome://extensions` for interactive manual checks.

Key stable handles in `extension/popup.html` / `docs/index.html`:
- Language & UI style: `#set-lang-th`, `#set-lang-en`, `#pp-ui-theme-toggle`, `[data-ui-theme]`
- Tabs: `#tab-bookmarks`, `#tab-search`, `#tab-settings`
- Search & voice/paste: `#search-input`, `#search-clear`, `#search-voice`, `#search-paste`, `#symptom-bar`, `#cat-select`, `#search-list`, `#search-meta`
- Detail view: `#view-detail`, `#detail-back`, `#detail-speak`, `#detail-copy`, `#detail-share`, `#detail-star`, `#detail-content`, `.pp-detail-refs`
- Settings & telemetry: `#theme-grid`, `#font-grid`, `#set-font-dec`, `#set-font-inc`, `#set-outside-close`, `#set-size-reset`, `#consent-banner`, `#set-telemetry-optin`, `#btn-telemetry-view`, `#btn-telemetry-export`, `#btn-telemetry-clear`, `#settings-app-meta`

Key stable handles in `extension/content.js` Shadow DOM (`#yacool-card-host`):
- Card dialog: `.yc-card[role="dialog"]`, `#yc-title`, `.yc-tab`, `.yc-sec-tab`, `.yc-meta-sources`, `.yc-meta-updated`
- Actions: `[data-action="close"]`, `[data-action="bookmark"]`, `[data-action="speak"]`, `[data-action="copy"]`, `[data-action="tools-toggle"]`, `[data-action="ui-theme"]`

## 4. Evidence

Proof artifacts are written to `tmp/verify-yacool/<run-id>/` (gitignored):
- `check.log` — output and exit code of `npm run check`
- `ui-selftest.log` — `61` Shadow DOM assertions + `22` Popup E2E assertions from `npm run ui-test`
- `<surface>.png` — headless Chrome screenshot (`popup.png`, `pwa.png`, or `welcome.png`)
- `<surface>-dom.html` — rendered DOM snapshot proving real data/state rendering

Proof standards:
- Exercise real UI/CLI entry points rather than internal-only setters when a real surface exists.
- Capture both the action output and the resulting DOM/screenshot state.
- Confirm proof artifacts still exist **after** cleanup completes.
- If a path is verified in a stand-in (e.g., `localStorage` fallback over `http://127.0.0.1` instead of installed `chrome.storage` sync), state that limitation explicitly.

## 5. Cleanup

Cleanup removes only the processes and temporary profile created by the run, **never** `tmp/verify-yacool/<run-id>/`:

1. Stop the started Node HTTP server by its exact PID (`Stop-Process -Id $server.Id -Force`). Never kill by process name (`node` or `chrome`).
2. Remove the temporary server script and `--user-data-dir` (`$env:TEMP\yacool-verify-<runId>`).
3. Verify `tmp/verify-yacool/<run-id>/` still contains the proof files.

[verify_popup.ps1](./scripts/verify_popup.ps1) performs launch, readiness check, capture, and cleanup automatically in a `try/finally` block.

## 6. Feature Map

See [features/README.md](./features/README.md) for the maintained user-facing feature map and per-feature verification recipes.
