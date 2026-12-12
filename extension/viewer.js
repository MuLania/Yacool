// Yacool — fallback window: shows the last lookup saved by background.js.
(async () => {
  const { yacoolLastPayload: payload } = await chrome.storage.session.get('yacoolLastPayload');
  if (payload?.results?.[0]?.title) document.title = `Yacool — ${payload.results[0].title}`;
  const fallbackStrings = {};
  for (const key of ['brandName', 'notFoundTitle', 'notFoundHint', 'disclaimer', 'btnClose', 'lblClose',
    'btnTools', 'lblTools', 'btnFontDecrease', 'lblFontDecrease', 'btnFontIncrease', 'lblFontIncrease',
    'btnContrast', 'lblContrast', 'btnSpeak', 'lblSpeak', 'toolbarLabel',
    'symptomMatchNotice', 'suggestPrompt', 'suggestPlaceholder', 'suggestButton', 'suggestSent', 'suggestInvalid']) {
    fallbackStrings[key] = chrome.i18n.getMessage(key) || key;
  }
  window.__yacoolCard.show(payload ?? { query: '', results: [], strings: fallbackStrings }, {
    mode: 'page',
    cssUrl: chrome.runtime.getURL('styles.css'),
    onClose: () => window.close(),
  });
})();
