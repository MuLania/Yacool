# Accessibility and voice controls

Accessibility and voice controls let elderly or low-vision users resize card text (A+ / A−), switch among 5 color themes including high contrast and Liquid Glass/Classic UI styles, pick among 4 bundled Thai fonts, resize and reset the card frame, listen to Thai/bilingual read-aloud (`ReadAloud`), and search by Thai/English voice (`VoiceSearch`).

## Sub-features

- `a11y-font-scale` enlarges or shrinks body text via A+ / A− without changing card frame width or voice dock size, and announces changes to screen readers.
- `a11y-themes-and-glass` applies and persists `default`, `sepia`, `mint`, `dark`, and `contrast` palettes plus `liquid-glass` vs `classic` surface theme (`#pp-ui-theme-toggle` / `[data-action="ui-theme"]`).
- `a11y-resize` drags the card resize handle and resets dimensions on double-click.
- `a11y-tts` toggles Thai/bilingual speech synthesis (`[data-action="speak"]` / `#detail-speak`) with local-voice preference and `runId` race guards.
- `a11y-voice-search` toggles `#search-voice` (`SpeechRecognition`) in `th-TH` or `en-US`, populating `#search-input` and hiding cleanly when unsupported.

## How to get to it (user POV)

- Open the tools popover (`[data-action="tools-toggle"]`) in the bottom-left of the on-page card to adjust A+ / A−, theme swatches, high contrast, and Liquid Glass / Classic style.
- Open the **ตั้งค่า** (`#tab-settings`) tab in the popup/PWA to configure language, UI style, color theme, font family, font scale, speech rate, outside-click close, and window size.
- Tap the microphone button (`#search-voice`) next to `#search-input` on supported browsers (e.g. Mobile PWA or Desktop Chrome).

## Driving it with npm run ui-test and Node unit tests

Preconditions:

- `npm run check` passes (including `scripts/check_contrast.mjs`, `tests/read_aloud.test.mjs`, and `tests/voice_search.test.mjs`).
- `C:\Program Files\Google\Chrome\Application\chrome.exe` is available.

- **Run automated accessibility checks.** Execute `npm run ui-test`.
- **Verify font scaling & popover.** Confirm `[PASS] A+ enlarges body text`, `[PASS] A+ keeps the frame width`, `[PASS] font size announced to screen readers`, and `[PASS] A- stops at the smallest size`.
- **Verify themes & high contrast.** Confirm `[PASS] 5 theme swatches present`, `[PASS] sepia theme applied and persisted`, `[PASS] dark theme applied`, `[PASS] high contrast on`, and `[PASS] high contrast off`.
- **Verify resize & TTS.** Confirm `[PASS] dragging resize handle freely resizes card`, `[PASS] double-clicking resize handle resets size`, `[PASS] speak toggles then stops`, and `[PASS] bilingual TTS chunks (Thai + English)`.
- **Verify ReadAloud & VoiceSearch engines.** Execute `node --test "tests/read_aloud.test.mjs" "tests/voice_search.test.mjs"`. Expect `7` passing tests (`5` ReadAloud/copyText + `2` VoiceSearch).
- **Proof.** Save `npm run ui-test` output to `tmp/verify-yacool/<run-id>/ui-selftest.log`.

## Gotchas

- Actual TTS audio output on Windows requires a Thai TTS voice (e.g., *Microsoft Pattara*) installed in Windows Settings; headless Chrome verifies chunking and toggle state without audio hardware.
- `VoiceSearch` (`SpeechRecognition`) cannot capture real microphone audio in headless Chrome; verify logic via `tests/voice_search.test.mjs` and test real mic permission interactively on PWA (`docs/index.html`) or Chrome.
- Changing any theme or gradient token in `extension/styles.css` or `extension/popup.css` must preserve WCAG AAA/AA ratios verified across both Classic and Liquid Glass by `npm run contrast`.
