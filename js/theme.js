/* Applies saved theme + accent before first paint (kept tiny and dependency-free). */
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('vaultly.prefs.v1') || '{}');
    var r = document.documentElement;
    if (p.theme) r.setAttribute('data-theme', p.theme);
    if (p.accent) r.setAttribute('data-accent', p.accent);
  } catch (e) { /* defaults apply */ }
})();
