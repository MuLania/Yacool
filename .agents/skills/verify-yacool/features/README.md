# Yacool verification map

This directory is the maintained source for verifying the user-facing behavior of Yacool. Read this index before driving the extension, then use the matching feature file as the recipe.

## Baseline preconditions

- Run Doctor (`node -v`, Chrome binary check, `extension/manifest.json` check, `npm run check`) and require `0` failures.
- Use an isolated `--user-data-dir` (`$env:TEMP\yacool-verify-<runId>`) and a disposable `127.0.0.1` port for browser runs; never drive the user's interactive Chrome profile.
- Store all proof artifacts under `tmp/verify-yacool/<run-id>/` (gitignored) and never delete them during cleanup.

## Driving conventions

- Prefer stable IDs, `role` / `aria-*` attributes, and `[data-action]` handles over fragile CSS layout selectors.
- Run `npm run check` for database, contrast, prototype-sync, and unit-test verification.
- Run `npm run ui-test` for automated Shadow DOM card verification in headless Chrome.
- Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id>` for live `extension/popup.html` HTTP serving, DOM snapshot, and screenshot proof.

## Proof and skip reporting

- Capture both the command/action output and the resulting DOM/screenshot state.
- Record the feature ID and entry point used with every artifact.
- Headless Chrome `--dump-dom` / `--screenshot` cannot trigger OS-level right-click context menus (`chrome.contextMenus`); report that entry point as verified via `tests/background.test.mjs` + `npm run ui-test` or manual unpacked-extension testing, never as a headless browser click.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, followed by four H2 sections in order:

1. `Sub-features`
2. `How to get to it (user POV)`
3. `Driving it with <harness>`
4. `Gotchas`

## Features

- [On-page drug card lookup](./on-page-lookup.md) covers Shadow DOM card rendering, hostile-CSS isolation, multiple-match tabs, fallback viewer, and keyboard focus trapping.
- [Popup search and bookmarks](./popup-search-bookmarks.md) covers the extension popup's 125-entry database load, search/category filtering, drug detail view, and bookmark persistence.
- [Accessibility controls](./accessibility-controls.md) covers A+/A− font scaling, 5 themes + high contrast, resize persistence, and Thai/bilingual read-aloud.
- [Database and contrast integrity](./database-and-contrast.md) covers schema validation, Thai/English search normalization, and WCAG AAA contrast verification.
