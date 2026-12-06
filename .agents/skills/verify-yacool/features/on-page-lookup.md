# On-page drug card lookup

On-page drug card lookup lets a user highlight a drug name on any web page, trigger Yacool, and read its benefits, dosage/usage, and precautions in an isolated Shadow DOM card without leaving the page.

## Sub-features

- `lookup-card-render` mounts `#yacool-card-host` with a `.yc-card[role="dialog"]` immune to hostile page CSS.
- `lookup-multi-tab` shows `.yc-tab` result tabs when multiple drugs match and switches content with click or `ArrowRight`.
- `lookup-section-tabs` switches between the three segmented sections (`สรรพคุณ`, `วิธีรับประทาน` / `วิธีใช้`, `ข้อควรระวัง` + `เมื่อลืมยา`).
- `lookup-not-found` renders a safe not-found state without parsing selected text as HTML.
- `lookup-focus-trap` traps `Tab` / `Shift+Tab` inside the card and closes popover-first on `Escape`.

## How to get to it (user POV)

- Highlight a drug name on a web page (e.g. `tests/manual_test_page.html`), right-click, and choose **ค้นหาข้อมูลยาด้วย Yacool**.
- Highlight a drug name on a web page and press `Alt+Shift+Y`.
- On restricted pages (e.g. `chrome://`), trigger lookup to open the fallback `extension/viewer.html` window.

## Driving it with headless Chrome (ui-test) and Node

Preconditions:

- `npm run check` passes (`tests/background.test.mjs` covers context menu, `Alt+Shift+Y`, and `viewer.html` fallback).
- `C:\Program Files\Google\Chrome\Application\chrome.exe` is installed.

- **Run Shadow DOM suite.** Execute `npm run ui-test`. Expect `[PASS]` on all 54 checks and `UI self-test: PASS (54 passed, 0 failed)`.
- **Verify background trigger & fallback.** Execute `node --test "tests/background.test.mjs"`. Expect all 7 tests to pass, including context-menu injection, `Alt+Shift+Y`, and `chrome://` fallback.
- **Proof.** Redirect `npm run ui-test` output to `tmp/verify-yacool/<run-id>/ui-selftest.log` and confirm `UI self-test: PASS (54 passed, 0 failed)` is recorded.

## Gotchas

- Testing `tests/manual_test_page.html` via `file://` in an interactive Chrome browser requires enabling **Allow access to file URLs** in `chrome://extensions` Details; otherwise Yacool opens `viewer.html` instead of injecting `content.js`.
- `npm run ui-test` drives `window.__yacoolCard.show(...)` directly in `tests/ui_selftest.html` with `design/prototype-data.js`; always pair it with `tests/background.test.mjs` so message-passing and fallback paths are covered too.
