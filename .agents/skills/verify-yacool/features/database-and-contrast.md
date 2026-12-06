# Database and contrast integrity

Database and contrast integrity ensures all 125 drug entries conform to the JSON schema, resolve accurately under Thai/English search normalization, keep `design/prototype-data.js` in sync, and meet WCAG AAA contrast across all 5 themes.

## Sub-features

- `db-schema-validate` validates `extension/data/drugs_database.json` against `extension/data/drugs_database.schema.json`, checks unique IDs, and verifies self-searchability.
- `db-search-normalize` verifies Thai digit normalization, zero-width character stripping, decomposed SARA AM handling, exact-keyword disambiguation, and sentence extraction.
- `ui-wcag-contrast` verifies foreground/background contrast ratios meet WCAG AAA across `default`, `sepia`, `mint`, `dark`, and `contrast` themes.
- `prototype-sync` verifies `design/prototype-data.js` matches the current database, CSS, and locale strings.

## How to get to it (user POV)

- Run `npm run check` in a terminal from the repository root after editing `extension/data/drugs_database.json`, `extension/styles.css`, `extension/_locales/`, or `extension/src/`.

## Driving it with npm run check

Preconditions:

- Node.js `>= 18` is installed on `PATH`.

- **Run full verification pipeline.** Execute `npm run check`.
- **Observe DB validation.** Confirm stdout includes `drugs_database.json is valid — 125 entries, schema 1.1.0`.
- **Observe WCAG contrast table.** Confirm every row in the printed table reports `AAA`.
- **Observe prototype & unit tests.** Confirm `design/prototype-data.js is up to date` and `20` passing tests (`0` failed, `0` skipped).
- **Proof.** Redirect `npm run check` output to `tmp/verify-yacool/<run-id>/check.log` and record exit code `0`.

## Gotchas

- Editing `extension/data/drugs_database.json`, `extension/styles.css`, or `extension/_locales/` without running `npm run prototype` causes `build_prototype_data.mjs --check` to fail; run `npm run prototype` and re-run `npm run check`.
- Short ambiguous keywords (like `พารา`) belong in `exact_keywords`, not `keywords`, so substrings such as `ยางพารา` do not false-match.
