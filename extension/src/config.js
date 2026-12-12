/**
 * Yacool — central configuration.
 *
 * Everything that is likely to change later (database location, search
 * thresholds, which sections the card shows, accessibility presets) lives
 * here so future updates touch one file instead of hunting through the code.
 */
export const CONFIG = Object.freeze({
  MENU_ID: 'yacool-lookup',

  DATABASE: Object.freeze({
    /** Bundled database, relative to the extension root. */
    PATH: 'data/drugs_database.json',
    /** Major schema versions this build can read. Bump when the schema breaks. */
    SUPPORTED_SCHEMA_MAJOR: [1],
  }),

  SEARCH: Object.freeze({
    /** Ignore anything past this many characters of the selection. */
    MAX_QUERY_LENGTH: 200,
    /** A keyword must be at least this long to match *inside* a longer selection. */
    MIN_CONTAIN_LENGTH: 3,
    /** A selection must be at least this long to match as the start/part of a keyword. */
    MIN_PARTIAL_LENGTH: 4,
    MAX_RESULTS: 5,
  }),

  /**
   * Sections rendered on the card, in order. To add a new section (e.g.
   * "side_effects"), add the field to the database, add one entry here and
   * add the label to _locales/<lang>/messages.json — no UI code changes.
   *   key          field name in the database entry
   *   labelKey     i18n message for the heading
   *   labelByRoute optional per-route heading (route = entry.route)
   *   icon         icon name known to content.js (pill | clock | warning | book | info)
   *   tone         colour token in styles.css (green | blue | red | neutral)
   */
  SECTIONS: Object.freeze([
    { key: 'definition', labelKey: 'sectionDefinition', icon: 'book', tone: 'neutral' },
    { key: 'indications', labelKey: 'sectionIndications', icon: 'pill', tone: 'green' },
    {
      key: 'dosage',
      labelKey: 'sectionDosage',
      labelByRoute: { oral: 'sectionDosageOral' },
      icon: 'clock',
      tone: 'blue',
    },
    {
      key: 'precautions',
      labelKey: 'sectionPrecautions',
      icon: 'warning',
      tone: 'red',
      subSections: [{ key: 'missed_dose', labelKey: 'sectionMissedDose', icon: 'missed' }],
    },
  ]),

  UI: Object.freeze({
    /** Font-size multipliers for A- / A+. Index DEFAULT_FONT_STEP is the default. */
    FONT_SCALES: [0.9, 1, 1.15, 1.3, 1.5, 1.75, 2],
    DEFAULT_FONT_STEP: 1,
    FONTS: Object.freeze([
      { id: 'plex', labelKey: 'fontPlex', sample: 'IBM Plex Sans Thai', stack: "'IBM Plex Sans Thai', 'Noto Sans Thai', system-ui, sans-serif" },
      { id: 'sarabun', labelKey: 'fontSarabun', sample: 'สารบัญ · Sarabun', stack: "'Sarabun', 'Noto Sans Thai', system-ui, sans-serif" },
      { id: 'noto', labelKey: 'fontNoto', sample: 'Noto Sans Thai', stack: "'Noto Sans Thai', 'IBM Plex Sans Thai', system-ui, sans-serif" },
      { id: 'prompt', labelKey: 'fontPrompt', sample: 'Prompt · โค้งมน', stack: "'Prompt', 'IBM Plex Sans Thai', system-ui, sans-serif" },
    ]),
    DEFAULT_FONT: 'plex',
    THEMES: Object.freeze(['default', 'sepia', 'mint', 'dark', 'contrast']),
    DEFAULT_THEME: 'default',
    TAG_KEYS: Object.freeze({
      household: 'tagHousehold',
      dangerous: 'tagDangerous',
      controlled: 'tagControlled',
      external: 'tagExternal',
    }),
    MIN_CARD_WIDTH: 320,
    MAX_CARD_WIDTH: 760,
    MIN_CARD_HEIGHT: 340,
    TTS_LANG: 'th-TH',
    TTS_RATE: 0.9,
    MAX_HISTORY: 15,
    /** Storage keys in chrome.storage.sync. */
    PREF_KEY: 'yacoolPrefs',
    BOOKMARKS_KEY: 'yacoolBookmarks',
    HISTORY_KEY: 'yacoolHistory',
  }),

  /** i18n keys forwarded to the content script (see _locales). */
  UI_STRING_KEYS: Object.freeze([
    'brandName',
    'toolbarLabel',
    'btnTools',
    'btnFontDecrease',
    'btnFontIncrease',
    'btnContrast',
    'btnSpeak',
    'btnStopSpeak',
    'btnClose',
    'lblFontDecrease',
    'lblFontIncrease',
    'lblContrast',
    'lblSpeak',
    'lblStopSpeak',
    'lblClose',
    'resizeHint',
    'highlightedLabel',
    'tagHousehold',
    'tagDangerous',
    'tagControlled',
    'tagExternal',
    'btnBookmark',
    'btnBookmarked',
    'bookmarkAdded',
    'bookmarkRemoved',
    'btnCopy',
    'copiedNotice',
    'lblTheme',
    'themeDefault',
    'themeSepia',
    'themeMint',
    'themeDark',
    'themeContrast',
    'dragHint',
    'resultsTabsLabel',
    'partialMatchNotice',
    'notFoundTitle',
    'notFoundHint',
    'disclaimer',
    'ttsNoThaiVoice',
    'ttsUnsupported',
    'fontSizeStatus',
    'contrastOn',
    'contrastOff',
    'errorTitle',
  ]),
});
