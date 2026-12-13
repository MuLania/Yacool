# Yacool Domain Glossary

Shared vocabulary for the Yacool Chrome extension (Manifest V3) and its tests/scripts.

## Core Domain Concepts

- **DrugEntry**: A single record in `extension/data/drugs_database.json` representing either a medication (`type: "drug"`) or a medical term (`type: "term"`), with `id`, `thai_name`, `generic_name`, `route`, `safety_tag`, search keywords/symptoms, and section items.
- **DrugCatalog**: The single module (`extension/src/catalog.js`) owning database normalization, single-cache loading, `byId` lookup, indexed search with `CONFIG.SEARCH` defaults, section formatting, and card/fallback payload assembly.
- **BackgroundController**: The adapter-injected module (`extension/src/background_controller.js`) owning lookup orchestration, tab-to-window fallback delivery, history/telemetry recording rules, and runtime message routing; `extension/background.js` wires Chrome events into it.
- **Lookup**: Searching the normalized drug index from selected web text (`background.js`) or typed/symptom input (`popup.js`), producing ordered matches and `matchMode` (`"drug" | "symptom" | "none"`).
- **Card**: The Shadow DOM (or standalone fallback `viewer.html`) drug-information overlay rendered by `extension/content.js`.
- **Popup**: The browser-action companion UI (`extension/popup.html` / `extension/popup.js`) for managing bookmarks, recent lookup history, category/symptom search, preferences, and opt-in telemetry.
- **PopupController**: The DOM-free module (`extension/src/popup_controller.js`) owning popup search/category filtering, debounced missed-query policy, bookmark/history/preference actions, and telemetry summary/export formatting.
- **ReadAloud**: The adapter-backed speech & clipboard module (`extension/src/read_aloud.js`) providing bilingual Thai/English voice selection, `runId` race guards, Chrome GC queue retention, and clipboard fallback.
- **UserState**: The single module (`extension/src/user_state.js`) owning user-facing extension state — accessibility/display preferences (`prefs`), bookmarked drug IDs (`bookmarks`), recent lookup history (`history`), and UI surface theme (`uiTheme`: `"liquid-glass" | "classic"`), including normalization, legacy migration, serialized writes, and cross-surface change subscriptions.
- **StorageAdapter**: The seam behind `UserState` and telemetry (`createBrowserStorage` for `chrome.storage` / `localStorage`, and `createMemoryStorage` for deterministic in-process tests).
- **Telemetry**: Privacy-first, PII-filtered local/opt-in counters for missed queries, found drug counts, and manual missing-drug suggestions (`extension/src/telemetry.js`).
