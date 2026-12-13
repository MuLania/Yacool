# Mobile PWA and onboarding

Mobile PWA and onboarding brings Yacool v1.0.0 to Android and iOS users via an offline-capable responsive web app (`docs/`) synced from `extension/`, and guides first-time desktop extension users through `extension/welcome.html`.

## Sub-features

- `pwa-build-sync` generates `docs/` (`52` files including `.nojekyll`, `index.html`, `pwa.css`, `pwa.js`, `manifest.webmanifest`, `sw.js`, database, fonts, and locales) from `extension/` via `scripts/build_pwa.mjs`.
- `pwa-mobile-shell` applies `body.pwa-mode` (`100dvh`, `env(safe-area-inset-*)`, `>= 44px` tap targets), shows `#search-paste`, and includes Android Share Target / iOS Shortcut instructions.
- `pwa-deep-link` handles `?q=`, `?text=`, or `?title=` URL parameters (e.g. from Android Share Target or iOS Shortcut) to open Search and auto-open exact single matches.
- `pwa-offline-sw` registers `docs/sw.js` (`yacool-pwa-v1.0.0`) to precache UI, database, fonts, and locales for offline lookup.
- `welcome-onboarding` opens `extension/welcome.html` on first install (`details.reason === 'install'`) with 3-step instructions and clickable demo buttons (`[data-demo-query]`) that render the Shadow DOM card.

## How to get to it (user POV)

- Open the hosted GitHub Pages URL (`docs/`) on Android Chrome or iOS Safari, tap **Add to Home Screen** / **ติดตั้ง**, or share highlighted drug text from another Android app to **Yacool**.
- On Desktop Chrome/Edge, install the extension (`extension/`) to open `extension/welcome.html` automatically, or visit `chrome-extension://<id>/welcome.html`.

## Driving it with build_pwa.mjs and verify_popup.ps1

Preconditions:

- Node `>= 18` and Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) are available.
- `node scripts/build_pwa.mjs --check` exits `0`.

- **Verify PWA sync parity.** Run `node scripts/build_pwa.mjs --check`. Expect `✔ docs/ PWA is up to date (52 files, v1.0.0)`.
- **Drive Mobile PWA with `?q=` deep-link.** Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id> -Surface pwa -Query "พาราเซตามอล"`. Expect `[PASS] Surface 'pwa' rendered 575 entries` and `tmp/verify-yacool/<run-id>/pwa-dom.html` containing `พาราเซตามอล` and `body class="pwa-mode"`.
- **Drive Welcome onboarding page.** Run `powershell -ExecutionPolicy Bypass -File .agents\skills\verify-yacool\scripts\verify_popup.ps1 -RunId <run-id> -Surface welcome`. Expect `[PASS] Surface 'welcome' rendered 575 entries` and `tmp/verify-yacool/<run-id>/welcome-dom.html` showing `575 รายการ` inside `#welcome-meta`.
- **Proof.** Inspect `tmp/verify-yacool/<run-id>/pwa.png`, `tmp/verify-yacool/<run-id>/pwa-dom.html`, `tmp/verify-yacool/<run-id>/welcome.png`, and `tmp/verify-yacool/<run-id>/welcome-dom.html`.

## Gotchas

- Never edit files inside `docs/` by hand; always edit `extension/` and run `npm run pwa` (`node scripts/build_pwa.mjs`) so `npm run check` stays green.
- Service Worker registration (`docs/sw.js`) only runs on `https:`, `http://localhost`, or `http://127.0.0.1` — not `file://`.
- `docs/.nojekyll` must remain present so GitHub Pages serves `docs/_locales/` without ignoring underscore-prefixed folders.
