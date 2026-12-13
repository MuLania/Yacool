# Popup search, i18n, and bookmarks

Popup search, i18n, and bookmarks lets a user open the Yacool toolbar popup (defaulting to Thai regardless of Chrome's UI language), browse or search all 575 entries by drug name, symptom chips, or category, inspect source references and share/bookmark from the detail view, switch UI language live (`ไทย / English`), and manage opt-in search telemetry.

## Sub-features

- `popup-db-load` loads `extension/data/drugs_database.json` and displays `575 รายการ` in `#pp-db-count`.
- `popup-tabs` switches between `#tab-bookmarks`, `#tab-search`, and `#tab-settings`.
- `popup-search-symptoms` searches via `#search-input`, 9 quick symptom chips (`#symptom-bar`), and category dropdown (`#cat-select`), showing `#symptom-notice` when matching by symptom and `#popup-suggest-input` when missing.
- `popup-detail-share-refs` opens `#view-detail` with `#detail-speak`, `#detail-copy`, `#detail-share`, `#detail-star`, `#detail-back`, and cited sources (`.pp-detail-refs`).
- `popup-i18n-default-th` defaults UI to Thai even on English browsers and switches live between `#set-lang-th` and `#set-lang-en`.
- `popup-telemetry-optin` shows one-time `#consent-banner`, toggles `#set-telemetry-optin`, exports JSON, and clears local stats via `#btn-telemetry-clear`.

## How to get to it (user POV)

- Click the **Yacool** extension icon in Chrome/Edge's toolbar to open `extension/popup.html`.
- Open `extension/popup.html` over local HTTP during verification (falls back to `localStorage` when `chrome.runtime?.id` is absent).

## Driving it with npm run ui-test and verify_popup.ps1

Preconditions:

- Node `>= 18` and Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) are available.
- `npm run check` passes.

- **Run full Popup E2E journey.** Execute `npm run ui-test`. Expect `Popup self-test (popup.html): PASS (22 passed, 0 failed)` covering DB load (`>= 500` entries), consent banner, quick symptom chips, detail references + share button, category filter + missing-drug suggestion, telemetry summary/preview/clear, and live `ไทย ↔ English` switching.
- **Capture live popup snapshot.** Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id> -Surface popup`.
- **Observe rendered count.** Confirm stdout prints `[PASS] Surface 'popup' rendered 575 entries` and `tmp/verify-yacool/<run-id>/popup-dom.html` contains `575 รายการ` inside `#pp-db-count`.
- **Proof.** Inspect `tmp/verify-yacool/<run-id>/popup.png`, `tmp/verify-yacool/<run-id>/popup-dom.html`, and `tmp/verify-yacool/<run-id>/ui-selftest.log` to verify the header, `575 รายการ`, Thai default labels, and E2E pass count.

## Gotchas

- Opening `extension/popup.html` directly via `file://` fails ES module imports (`popup.js`) due to CORS; always serve over `127.0.0.1` HTTP as `verify_popup.ps1` and `run_ui_selftest.ps1` do.
- Outside an installed Chrome extension context (`chrome.runtime?.id` undefined), `popup.js` uses `createRemoteUserState` / `createTelemetryClient` fallback to `localStorage` instead of routing writes through the Service Worker.
- `PopupController` unit coverage lives in `tests/popup_controller.test.mjs` (`4` tests including single-emission dedup against storage echoes).
