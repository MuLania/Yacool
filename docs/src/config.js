/**
 * Yacool — central configuration.
 *
 * Everything that is likely to change later (database location, search
 * thresholds, which sections the card shows, accessibility presets) lives
 * here so future updates touch one file instead of hunting through the code.
 */
export const CONFIG = Object.freeze({
  VERSION: '1.0.0',
  MENU_ID: 'yacool-lookup',

  MESSAGES: Object.freeze({
    SHOW: 'YACOOL_SHOW',
    SUGGEST_DRUG: 'YACOOL_SUGGEST_DRUG',
    STATE_GET: 'YACOOL_STATE_GET',
    PREFS_UPDATE: 'YACOOL_PREFS_UPDATE',
    BOOKMARK_TOGGLE: 'YACOOL_BOOKMARK_TOGGLE',
    HISTORY_RECORD: 'YACOOL_HISTORY_RECORD',
    HISTORY_CLEAR: 'YACOOL_HISTORY_CLEAR',
    UI_THEME_SET: 'YACOOL_UI_THEME_SET',
    TELEMETRY_CONSENT_SET: 'YACOOL_TELEMETRY_CONSENT_SET',
    TELEMETRY_RECORD_FOUND: 'YACOOL_TELEMETRY_RECORD_FOUND',
    TELEMETRY_RECORD_MISSED: 'YACOOL_TELEMETRY_RECORD_MISSED',
    TELEMETRY_CLEAR: 'YACOOL_TELEMETRY_CLEAR',
    SESSION_PAYLOAD_KEY: 'yacoolLastPayload',
  }),

  DATABASE: Object.freeze({
    /** Bundled database, relative to the extension root. */
    PATH: 'data/drugs_database.json',
    /** Major schema versions this build can read. Bump when the schema breaks. */
    SUPPORTED_SCHEMA_MAJOR: [1],
    ENTRY_TYPES: Object.freeze(['drug', 'term']),
    ROUTES: Object.freeze(['oral', 'topical', 'rectal', 'inhaled', 'ophthalmic', 'otic', 'injection', 'other']),
    SAFETY_TAGS: Object.freeze(['household', 'dangerous', 'controlled', 'external']),
    LIST_FIELDS: Object.freeze([
      'keywords',
      'exact_keywords',
      'symptoms',
      'indications',
      'dosage',
      'precautions',
      'missed_dose',
      'definition',
      'references',
    ]),
  }),

  SEARCH: Object.freeze({
    /** Ignore anything past this many characters of the selection. */
    MAX_QUERY_LENGTH: 200,
    /** A keyword must be at least this long to match *inside* a longer selection. */
    MIN_CONTAIN_LENGTH: 3,
    /** A selection must be at least this long to match as the start/part of a keyword. */
    MIN_PARTIAL_LENGTH: 4,
    /** A symptom tag must be at least this long to match *inside* a longer phrase. */
    MIN_SYMPTOM_CONTAIN_LENGTH: 4,
    MAX_RESULTS: 5,
    /** Quick-tap common symptoms shown in the popup for elderly-friendly lookup. */
    QUICK_SYMPTOMS: Object.freeze([
      { label: 'ปวดหัว', query: 'ปวดหัว' },
      { label: 'มีไข้', query: 'มีไข้' },
      { label: 'น้ำมูก/แพ้', query: 'น้ำมูกไหล' },
      { label: 'ไอ/เสมหะ', query: 'ไอ' },
      { label: 'กรดไหลย้อน', query: 'กรดไหลย้อน' },
      { label: 'ท้องเสีย', query: 'ท้องเสีย' },
      { label: 'ท้องผูก', query: 'ท้องผูก' },
      { label: 'ผื่นคัน', query: 'ผื่นคัน' },
      { label: 'ปวดเมื่อย', query: 'ปวดเมื่อย' },
    ]),
  }),

  /**
   * Optional telemetry & user drug-suggestion delivery.
   * Leave ENDPOINT_URL empty to keep all queued suggestions and opt-in stats
   * strictly in local storage (exportable as JSON from Settings). Set it to a
   * Cloudflare Worker / Supabase / Google Apps Script URL when ready to sync.
   */
  TELEMETRY: Object.freeze({
    ENDPOINT_URL: 'https://script.google.com/macros/s/AKfycby6eeKWfd3cuLUtfa8UhJyukV3Myo9rfqZvFIhFTJ432BwvIcH5YMB-4l60pwoyS4uDsw/exec',
    STORAGE_KEY: 'yacoolTelemetry',
    CONSENT_KEY: 'yacoolTelemetryConsent',
    MAX_QUERY_LENGTH: 60,
    MAX_WORDS: 6,
    MAX_MISSED_TERMS: 200,
    MAX_SUGGESTIONS: 100,
    SYNC_BATCH_THRESHOLD: 10,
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
      {
        id: 'plex',
        name: 'IBM Plex Sans Thai',
        slug: 'ibm-plex-sans-thai',
        weights: Object.freeze(['400', '500', '600', '700']),
        labelKey: 'fontPlex',
        sample: 'IBM Plex Sans Thai',
        stack: "'IBM Plex Sans Thai', 'Noto Sans Thai', system-ui, sans-serif",
      },
      {
        id: 'sarabun',
        name: 'Sarabun',
        slug: 'sarabun',
        weights: Object.freeze(['400', '600', '700']),
        labelKey: 'fontSarabun',
        sample: 'สารบัญ · Sarabun',
        stack: "'Sarabun', 'Noto Sans Thai', system-ui, sans-serif",
      },
      {
        id: 'noto',
        name: 'Noto Sans Thai',
        slug: 'noto-sans-thai',
        weights: Object.freeze(['400', '600', '700']),
        labelKey: 'fontNoto',
        sample: 'Noto Sans Thai',
        stack: "'Noto Sans Thai', 'IBM Plex Sans Thai', system-ui, sans-serif",
      },
      {
        id: 'prompt',
        name: 'Prompt',
        slug: 'prompt',
        weights: Object.freeze(['400', '600', '700']),
        labelKey: 'fontPrompt',
        sample: 'Prompt · โค้งมน',
        stack: "'Prompt', 'IBM Plex Sans Thai', system-ui, sans-serif",
      },
    ]),
    DEFAULT_FONT: 'plex',
    THEME_META: Object.freeze([
      { id: 'default', labelKey: 'themeDefault', swatch: 'linear-gradient(135deg, #f8fafc 50%, #0f3d6e 50%)' },
      { id: 'sepia', labelKey: 'themeSepia', swatch: 'linear-gradient(135deg, #fbf7ee 50%, #5c341d 50%)' },
      { id: 'mint', labelKey: 'themeMint', swatch: 'linear-gradient(135deg, #f2fbf7 50%, #064e3b 50%)' },
      { id: 'dark', labelKey: 'themeDark', swatch: 'linear-gradient(135deg, #1e293b 50%, #7dd3fc 50%)' },
      { id: 'contrast', labelKey: 'themeContrast', swatch: 'linear-gradient(135deg, #090b10 50%, #ffd166 50%)' },
    ]),
    THEMES: Object.freeze(['default', 'sepia', 'mint', 'dark', 'contrast']),
    DEFAULT_THEME: 'default',
    UI_THEMES: Object.freeze(['liquid-glass', 'classic']),
    DEFAULT_UI_THEME: 'liquid-glass',
    UI_THEME_KEY: 'yacoolUiTheme',
    LANGUAGES: Object.freeze(['th', 'en']),
    DEFAULT_LANGUAGE: 'th',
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
    DEFAULT_PREFS: Object.freeze({
      language: 'th',
      fontStep: 1,
      fontFamily: 'plex',
      theme: 'default',
      highContrast: false,
      windowSize: null,
      ttsRate: 0.9,
      closeOnOutsideClick: false,
    }),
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
    'symptomMatchNotice',
    'notFoundTitle',
    'notFoundHint',
    'suggestPrompt',
    'suggestPlaceholder',
    'suggestButton',
    'suggestSending',
    'suggestSendingStatus',
    'suggestSentButton',
    'suggestSent',
    'suggestAlreadySent',
    'suggestInvalid',
    'disclaimer',
    'ttsNoThaiVoice',
    'ttsUnsupported',
    'fontSizeStatus',
    'contrastOn',
    'contrastOff',
    'errorTitle',
    'referencesLabel',
    'dbUpdatedLabel',
  ]),
});
