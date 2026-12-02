/* Synchronous theme init for FOUC prevention under strict CSP (script-src 'self') */
(function () {
  try {
    var saved = localStorage.getItem('color-scheme');
    if (saved === 'light' || saved === 'dark') {
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.content = saved;
    }
  } catch (e) {
    /* Storage unavailable — keep default 'light dark' */
  }
})();
