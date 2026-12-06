---
name: verify-yacool
description: >-
  Verify Yacool (Chrome Manifest V3 household-drug lookup extension) end to end:
  run database/contrast/unit checks, drive the Shadow DOM drug card self-test
  in headless Chrome, and launch/screenshot the extension popup and manual test
  page. Use when verifying Yacool UI, search, accessibility, or extension changes.
---

# Verify Yacool

Verification skill for **Yacool**, a Manifest V3 Chrome extension (`extension/`)
with a floating Shadow DOM drug card (`extension/content.js`), an interactive
popup (`extension/popup.html`), a fallback viewer (`extension/viewer.html`), and
Node-based data/contrast/unit checks (`scripts/`, `tests/`).

## 1. Doctor

Run this read-only check first whenever anything looks off:

```powershell
node -v; Test-Path "C:\Program Files\Google\Chrome\Application\chrome.exe"; Test-Path "extension\manifest.json"; npm run check
```

Expected:
- Node `>= 18`
- Both `Test-Path` calls return `True`
- `npm run check` exits `0` (`125 entries` valid, WCAG AAA contrast table, `prototype-data.js` up to date, `20` passing unit tests).

## 2. Launch

Yacool has two runnable surfaces:

1. **Automated Shadow DOM UI Self-Test (`tests/ui_selftest.html`)** — self-contained; launched directly via `npm run ui-test` (`scripts/run_ui_selftest.ps1`), which rebuilds `design/prototype-data.js` and opens `tests/ui_selftest.html` in headless Chrome with an isolated `--user-data-dir` in `$env:TEMP\yacool-selftest-profile`.
2. **Extension Popup (`extension/popup.html`)** — uses ES modules (`type="module"`) and falls back to `localStorage` when `chrome.runtime?.id` is absent, so it must be served over HTTP on a disposable loopback port (`127.0.0.1`). Use the bundled helper [verify_popup.ps1](./scripts/verify_popup.ps1):
   - Starts `python -m http.server <port> --bind 127.0.0.1` from the repo root.
   - Polls `http://127.0.0.1:<port>/extension/popup.html` until HTTP `200` and `#pp-db-count` renders `125 รายการ`.
   - Launches headless Chrome with a unique `--user-data-dir=$env:TEMP\yacool-verify-<runId>`.

**Isolation:** Never drive the user's interactive Chrome profile. Always use a
unique `--user-data-dir` and a disposable loopback port per run.

## 3. Drive

- **Full static + unit suite:** `npm run check`
- **Shadow DOM card suite (54 assertions):** `npm run ui-test`
- **Live popup smoke + screenshot + DOM dump:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId smoke-check
  ```
- **Manual/full Chrome extension features (context menu & `Alt+Shift+Y`):**
  Load `extension/` unpacked in `chrome://extensions` (enable Developer mode,
  and enable "Allow access to file URLs" if testing `tests/manual_test_page.html`).
  Note: headless `--dump-dom` / `--screenshot` cannot trigger Chrome's native
  OS context menu; use `tests/background.test.mjs` + `npm run ui-test` for
  automated coverage of that path, or Chrome DevTools / interactive Chrome for
  manual extension-context checks.

Key stable handles in `extension/popup.html`:
- Tabs: `#tab-bookmarks`, `#tab-search`, `#tab-settings`
- Search: `#search-input`, `#cat-bar`, `#search-list`, `#search-meta`
- Detail view: `#view-detail`, `#detail-back`, `#detail-speak`, `#detail-copy`, `#detail-star`, `#detail-content`
- Settings: `#theme-grid`, `#font-grid`, `#set-font-dec`, `#set-font-inc`, `#set-outside-close`, `#set-size-reset`

Key stable handles in `extension/content.js` Shadow DOM (`#yacool-card-host`):
- Card dialog: `.yc-card[role="dialog"]`, `#yc-title`, `.yc-tab`, `.yc-sec-tab`
- Actions: `[data-action="close"]`, `[data-action="bookmark"]`, `[data-action="speak"]`, `[data-action="copy"]`, `[data-action="tools-toggle"]`

## 4. Evidence

Proof artifacts are written to `tmp/verify-yacool/<run-id>/` (gitignored):
- `check.log` — output and exit code of `npm run check`
- `ui-selftest.log` — 54-check Shadow DOM output from `npm run ui-test`
- `popup.png` — headless Chrome screenshot of `extension/popup.html`
- `popup-dom.html` — rendered DOM snapshot proving `#pp-db-count` (`125 รายการ`) and `#bookmarks-list` / `#tab-search` / `#tab-settings` rendered

Proof standards:
- Exercise real UI/CLI entry points rather than internal-only mocks when a real surface is available.
- Capture both the action output and the resulting DOM/screenshot state.
- Confirm proof artifacts exist **after** cleanup completes.

## 5. Cleanup

Cleanup removes only the processes and temporary profile created by the run,
**never** `tmp/verify-yacool/<run-id>/`:

1. Stop the started `python` HTTP server by its exact PID (`Stop-Process -Id $server.Id -Force`). Never kill by process name (`python` or `chrome`).
2. Remove the temporary `--user-data-dir` (`$env:TEMP\yacool-verify-<runId>`).
3. Verify `tmp/verify-yacool/<run-id>/` still contains the proof files.

[verify_popup.ps1](./scripts/verify_popup.ps1) performs launch, capture, and
cleanup automatically (including in a `finally` block on failure).

## 6. Feature Map

See [features/README.md](./features/README.md) for the maintained user-facing
feature map and per-feature verification recipes.
