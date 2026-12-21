/* global window, document */
// Applies the theme this browser last showed before the stylesheet can paint, so a saved Sunlight
// choice does not flash dark on a slow load. It is a classic, parser-blocking script in the head,
// served from this origin (the CSP allows only 'self'). It mirrors resolveTheme and the key in
// src/platform/theme.ts; src/platform/theme.test.ts checks the two agree.
(function () {
  try {
    var choice = window.localStorage.getItem("barefoot-choptima.theme");
    var light = choice === "light-hc" || (choice === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches);
    if (!light) return;
    document.documentElement.setAttribute("data-theme", "light-hc");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#f7f3ea");
  } catch {
    // A browser that refuses localStorage: the first paint is dark until settings load.
  }
})();
