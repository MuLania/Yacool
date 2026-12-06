# Popup search and bookmarks

Popup search and bookmarks lets a user open the Yacool toolbar popup, browse or search all 125 drugs by name or category, open a 3-tab drug detail view, and star drugs into persistent bookmarks.

## Sub-features

- `popup-db-load` loads `extension/data/drugs_database.json` and displays `125 รายการ` in `#pp-db-count`.
- `popup-tabs` switches between `#tab-bookmarks`, `#tab-search`, and `#tab-settings`.
- `popup-search` filters entries via `#search-input` and category chips in `#cat-bar`.
- `popup-detail` opens `#view-detail` with `#detail-speak`, `#detail-copy`, `#detail-star`, and `#detail-back`.

## How to get to it (user POV)

- Click the **Yacool** extension icon in Chrome's toolbar to open `extension/popup.html`.
- Open `extension/popup.html` over local HTTP during verification (falls back to `localStorage` when `chrome.runtime?.id` is absent).

## Driving it with verify_popup.ps1

Preconditions:

- Python 3 (`python`) and Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) are available.
- `npm run check` passes.

- **Launch and capture popup.** Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id>`.
- **Observe rendered count.** Confirm stdout prints `[PASS] Popup rendered 125 entries` and `tmp/verify-yacool/<run-id>/popup-dom.html` contains `125 รายการ` inside `#pp-db-count`.
- **Proof.** Inspect `tmp/verify-yacool/<run-id>/popup.png` and `tmp/verify-yacool/<run-id>/popup-dom.html` to verify the brand header, `125 รายการ`, bookmark counter `#pp-bookmark-count`, and 3-tab navigation (`#tab-bookmarks`, `#tab-search`, `#tab-settings`) rendered cleanly.

## Gotchas

- Opening `extension/popup.html` directly via `file://` fails ES module imports (`popup.js`) due to CORS; always serve over `127.0.0.1` HTTP as `verify_popup.ps1` does.
- Outside an installed Chrome extension context (`chrome.runtime?.id` undefined), `popup.js` uses `THAI_FALLBACK` strings and `localStorage` instead of `chrome.i18n` and `chrome.storage.sync`.
