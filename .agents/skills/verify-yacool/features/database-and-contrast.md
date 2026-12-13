# Database, contrast, and release integrity

Database, contrast, and release integrity ensures all 575 drug/term entries conform to the JSON schema, resolve accurately under Thai/English search normalization, keep `design/prototype-data.js` and `docs/` PWA in sync, meet WCAG AAA/AA contrast across all 5 themes in both Classic and Liquid Glass, maintain version/i18n parity, and package cleanly into a release archive.

## Sub-features

- `db-schema-validate` validates `extension/data/drugs_database.json` (`575` entries: `485` drugs + `90` medical terms) against `extension/data/drugs_database.schema.json`, checks unique IDs, and verifies self-searchability.
- `db-search-normalize` verifies Thai digit normalization, zero-width character stripping, decomposed SARA AM handling, exact-keyword disambiguation, and household-first symptom ranking.
- `ui-wcag-contrast` parses live CSS tokens from `extension/styles.css` and `extension/popup.css`, composites `rgba()` values over real backdrops, and verifies `203` foreground/background pairs across Classic + Liquid Glass.
- `sync-and-manifest-parity` verifies `design/prototype-data.js`, `docs/` PWA (`52` files), all font weights, `th`/`en` locale key parity, and `1.0.0` version parity across `package.json`, `manifest.json`, `CONFIG.VERSION`, and telemetry export.
- `release-archive` builds a clean `dist/yacool-v1.0.0-chrome-edge.zip` archive with SHA-256 checksum via `npm run pack`.

## How to get to it (user POV)

- Run `npm run check` in a terminal from the repository root after editing `extension/`, `scripts/`, or `tests/`.
- Run `npm run pack` when preparing a release `.zip` for GitHub Releases or Microsoft Edge Add-ons.

## Driving it with npm run check and npm run pack

Preconditions:

- Node.js `>= 18` is installed on `PATH`.

- **Run full verification pipeline.** Execute `npm run check`.
- **Observe DB validation.** Confirm stdout includes `drugs_database.json is valid — 575 entries, schema 1.1.0`.
- **Observe WCAG contrast table.** Confirm `Checked 203 live CSS token pairs across 5 themes (Classic + Liquid Glass)` with zero `FAIL` rows.
- **Observe sync & unit tests.** Confirm `design/prototype-data.js is up to date`, `docs/ PWA is up to date (52 files, v1.0.0)`, and `62` passing tests (`0` failed, `0` skipped).
- **Verify release packaging.** Execute `npm run pack`. Confirm `dist/yacool-v1.0.0-chrome-edge.zip` is created with its SHA-256 hash.
- **Proof.** Redirect `npm run check` output to `tmp/verify-yacool/<run-id>/check.log` and record exit code `0`.

## Gotchas

- Editing `extension/data/drugs_database.json`, `extension/styles.css`, `extension/popup.*`, `extension/src/*`, or `extension/_locales/` without rebuilding causes `--check` to fail; run `npm run prototype` and `npm run pwa`, then re-run `npm run check`.
- Short ambiguous keywords (like `พารา`) belong in `exact_keywords`, not `keywords`, so substrings such as `ยางพารา` do not false-match.
- Adding any `rgba()` token in `styles.css` or `popup.css` is alpha-composited by `scripts/check_contrast.mjs` against the theme's canvas/backdrop color; overly transparent glass backgrounds will fail WCAG checks.
