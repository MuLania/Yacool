// Yacool — fallback window: shows the last lookup saved by background.js.
(async () => {
  const { yacoolLastPayload: payload } = await chrome.storage.session.get('yacoolLastPayload');
  if (payload?.results?.[0]?.title) document.title = `Yacool — ${payload.results[0].title}`;
  window.__yacoolCard.show(payload ?? { results: [], strings: {} }, {
    mode: 'page',
    onClose: () => window.close(),
  });
})();
