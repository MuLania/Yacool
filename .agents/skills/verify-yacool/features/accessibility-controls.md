# Accessibility controls

Accessibility controls let elderly or low-vision users resize card text (A+ / A−), switch among 5 color themes including high contrast, resize and reset the card frame, and listen to Thai/bilingual read-aloud via Web Speech API.

## Sub-features

- `a11y-font-scale` enlarges or shrinks body text via A+ / A− without changing card frame width or voice dock size, and announces changes to screen readers.
- `a11y-themes` applies and persists `default`, `sepia`, `mint`, `dark`, and `contrast` themes.
- `a11y-resize` drags the card resize handle and resets dimensions on double-click.
- `a11y-tts` toggles Thai/bilingual speech synthesis (`[data-action="speak"]` / `#detail-speak`).

## How to get to it (user POV)

- Open the tools popover (`[data-action="tools-toggle"]`) in the bottom-left of the on-page card to adjust A+ / A−, theme swatches, and high contrast.
- Open the **ตั้งค่า** (`#tab-settings`) tab in the Yacool popup to preview and configure theme, font family, font scale, speech rate, outside-click close, and window size.

## Driving it with npm run ui-test

Preconditions:

- `npm run check` passes (including `scripts/check_contrast.mjs`).
- `C:\Program Files\Google\Chrome\Application\chrome.exe` is available.

- **Run automated accessibility checks.** Execute `npm run ui-test`.
- **Verify font scaling & popover.** Confirm `[PASS] A+ enlarges body text`, `[PASS] A+ keeps the frame width`, `[PASS] font size announced to screen readers`, and `[PASS] A- stops at the smallest size`.
- **Verify themes & high contrast.** Confirm `[PASS] 5 theme swatches present`, `[PASS] sepia theme applied and persisted`, `[PASS] dark theme applied`, `[PASS] high contrast on`, and `[PASS] high contrast off`.
- **Verify resize & TTS.** Confirm `[PASS] dragging resize handle freely resizes card`, `[PASS] double-clicking resize handle resets size`, `[PASS] speak toggles then stops`, and `[PASS] bilingual TTS chunks (Thai + English)`.
- **Proof.** Save `npm run ui-test` output to `tmp/verify-yacool/<run-id>/ui-selftest.log`.

## Gotchas

- Actual audio output on Windows requires a Thai TTS voice (e.g., *Microsoft Pattara*) installed in Windows Settings; headless Chrome verifies chunking and toggle state without playing audio hardware.
- Changing themes or contrast in `content.js` must preserve WCAG AAA contrast ratios verified by `npm run contrast`.
