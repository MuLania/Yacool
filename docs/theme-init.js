// Yacool — Synchronous pre-paint UI theme initializer (MV3 CSP-safe).
// Loaded in <head> before first paint to prevent theme flash (FOUC),
// then reconciled asynchronously with chrome.storage.local by popup.js / content.js.
(() => {
  try {
    const cached = window.localStorage.getItem('yacoolUiTheme');
    const theme = cached === 'classic' ? 'classic' : 'liquid-glass';
    document.documentElement.dataset.theme = theme;
  } catch {
    document.documentElement.dataset.theme = 'liquid-glass';
  }
})();
