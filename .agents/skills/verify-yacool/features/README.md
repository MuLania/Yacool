# Yacool verification map

This directory is the maintained source for verifying the user-facing behavior of **Yacool v1.0.0**. Read this index before driving the extension or Mobile PWA, then use the matching feature file as the recipe.

## Baseline preconditions

- Run Doctor (`node -v`, Chrome binary check, `extension/manifest.json` check, `docs/index.html` check, `npm run check`) and require `0` failures.
- Use an isolated `--user-data-dir` (`$env:TEMP\yacool-verify-<runId>`) and a disposable `127.0.0.1` port for browser runs; never drive the user's interactive Chrome profile.
- Store all proof artifacts under `tmp/verify-yacool/<run-id>/` (gitignored) and never delete them during cleanup.

## Driving conventions

- Prefer stable IDs, `role` / `aria-*` attributes, and `[data-action]` handles over fragile CSS layout selectors.
- Run `npm run check` for database (`575` entries), live CSS contrast (`203` Classic + Liquid Glass pairs), prototype sync, PWA `docs/` sync (`52` files), and Node unit verification (`62` tests).
- Run `npm run ui-test` for automated Shadow DOM card (`61` assertions) and Popup E2E (`22` assertions) verification in headless Chrome.
- Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id> -Surface <popup|pwa|welcome>` for live HTTP serving, DOM snapshot, and screenshot proof.

## Proof and skip reporting

- Capture both the command/action output and the resulting DOM/screenshot state.
- Record the feature ID and entry point used with every artifact.
- Headless Chrome `--dump-dom` / `--screenshot` cannot trigger OS-level right-click context menus (`chrome.contextMenus`) or hardware microphone capture (`SpeechRecognition`); report those entry points as verified via `tests/background.test.mjs` / `tests/voice_search.test.mjs` or manual unpacked-extension testing, never as a headless browser click.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, followed by four H2 sections in order:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with <harness>`
4. `Gotchas`

## Features

- [On-page drug card lookup](./on-page-lookup.md) covers Shadow DOM card rendering, hostile-CSS isolation, multiple-match tabs, fallback viewer, drug suggestion/references footer, and keyboard focus trapping.
- [Popup search, i18n, and bookmarks](./popup-search-bookmarks.md) covers the extension popup's 575-entry database load, quick symptom chips, category filter, Thai-default + live Thai/English switcher, opt-in telemetry, references/share detail view, and bookmark persistence.
- [Accessibility and voice controls](./accessibility-controls.md) covers A+/A− font scaling, 5 color themes + Liquid Glass/Classic toggle, resize persistence, Thai/bilingual read-aloud, and Thai/English voice search.
- [Mobile PWA and onboarding](./mobile-pwa.md) covers the offline `docs/` PWA, mobile responsive layout, clipboard Paste, `?q=` deep-link / Android Share Target, and first-install `welcome.html` playground.
- [Database, contrast, and release integrity](./database-and-contrast.md) covers schema validation (575 entries), Thai/English search normalization, WCAG AAA/AA contrast verification across Classic + Liquid Glass (203 pairs), build sync checks, and `.zip` release packaging.
