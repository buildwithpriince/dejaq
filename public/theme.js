// Picks day or night paper before the first paint, so a night visit never flashes white.
// A plain file in <head>, not inline: our policy allows no inline scripts.
//
// The choice: "light", "dark", or nothing stored = follow the phone or PC (system).
// The switch on /passport calls dqTheme.set(). Only the choice is stored: no id, nothing else.
(function () {
  var KEY = "dq-theme";
  var PAPER = { light: "#ECE9E1", dark: "#1C1A17" };
  var root = document.documentElement;
  var dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return v === "light" || v === "dark" ? v : "system";
    } catch (e) {
      return "system";
    }
  }

  function apply(choice) {
    var mode = choice === "system" ? (dark && dark.matches ? "dark" : "light") : choice;
    root.setAttribute("data-theme", mode);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", PAPER[mode]);
    return mode;
  }

  var choice = stored();
  apply(choice);

  // System mode follows the phone when it switches at sunset.
  if (dark) {
    var follow = function () {
      if (choice === "system") apply("system");
    };
    if (dark.addEventListener) dark.addEventListener("change", follow);
    else if (dark.addListener) dark.addListener(follow);
  }

  window.dqTheme = {
    get: function () {
      return choice;
    },
    set: function (next) {
      choice = next === "light" || next === "dark" ? next : "system";
      try {
        if (choice === "system") localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, choice);
      } catch (e) {
        // private mode: the choice lasts this visit
      }
      return apply(choice);
    },
  };
})();
