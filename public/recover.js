// Gets the page back when a file from another version is missing. For a minute or two during a
// deploy Embarko serves the old and the new version together, so the page can come from one and
// ask the other for its files: a 404, and a blank page (seen live on 22 Dec 2026). The same happens
// in a tab that was open since before the deploy. Loading the page again fixes both.
//
// A plain file before everything else, because it has to work when the app itself didn't arrive.
// Not inline: our policy allows no inline scripts. The app calls dqRecover too (src/App.tsx).
(function () {
  var KEY = "dq-recover";
  var WAITS = [500, 1000, 2000, 4000, 8000, 15000];
  var FORGET_MS = 180000;
  var scheduled = false;

  /** Is there nothing to read yet? Then a reload takes nothing away. */
  function blank() {
    var root = document.getElementById("root");
    return !root || !(root.textContent || "").trim();
  }

  /**
   * Night paper behind us? The stylesheet may be what is missing, and then the browser's own white
   * page is behind the message, whatever theme.js chose. So this looks at what is there.
   */
  function onDark() {
    var c = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    if (c.length < 3 || c[3] === 0) return false;
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 128;
  }

  function say(text, button) {
    var dark = onDark();
    var ink = dark ? "#EDE8DC" : "#121212";
    var paper = dark ? "#1C1A17" : "#ECE9E1";
    var box = document.getElementById("recover") || document.createElement("div");
    box.id = "recover";
    box.setAttribute("role", "status");
    box.textContent = "";
    // Set one by one: a style attribute would be refused, and our CSS may be what is missing.
    box.style.position = "fixed";
    box.style.top = "0";
    box.style.left = "0";
    box.style.padding = "32px 18px";
    box.style.color = ink;
    box.style.font = "800 24px/1.3 system-ui, sans-serif";
    var line = document.createElement("p");
    line.textContent = text;
    line.style.margin = "0 0 20px";
    box.appendChild(line);
    if (button) {
      var again = document.createElement("button");
      again.type = "button";
      again.textContent = "try again";
      again.style.minHeight = "52px";
      again.style.padding = "0 26px";
      again.style.border = "0";
      again.style.borderRadius = "999px";
      again.style.background = ink;
      again.style.color = paper;
      again.style.font = "inherit";
      again.style.fontSize = "18px";
      again.style.cursor = "pointer";
      again.onclick = function () {
        location.reload();
      };
      box.appendChild(again);
    }
    document.body.appendChild(box);
  }

  /**
   * Loads the page (or `to`) again after a short wait. False when it won't: the phone is offline, or
   * this tab already tried six times in three minutes. The count is what stops an endless loop, so
   * without a place to keep it there is no reload at all.
   */
  function recover(to) {
    if (scheduled) return true;
    if (navigator.onLine === false) return false;
    var tries;
    try {
      tries = JSON.parse(sessionStorage.getItem(KEY) || "[]").filter(function (t) {
        return Date.now() - t < FORGET_MS;
      });
      if (tries.length >= WAITS.length) return false;
      sessionStorage.setItem(KEY, JSON.stringify(tries.concat(Date.now())));
    } catch (e) {
      return false;
    }
    scheduled = true;
    try {
      sessionStorage.setItem("dq-reloading", "1"); // the app counts "recovered" when it then starts
    } catch (e) {}
    if (tries.length > 0 && document.body && blank()) say("one sec, getting the newest version.");
    setTimeout(function () {
      if (to) location.assign(to);
      else location.reload();
    }, WAITS[tries.length]);
    return true;
  }
  window.dqRecover = recover;

  /**
   * Adds one "gave up" to the owner's totals (src/lib/count.ts does the rest, but it may be what is
   * missing). Only the word: no cookie, nothing about the page. Not for browsers that ask not to be tracked.
   */
  function tellGaveUp() {
    try {
      if (navigator.webdriver || navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true) return;
      if (localStorage.getItem("owner-not-counted") === "1") return;
      fetch("/api/count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        keepalive: true,
        body: JSON.stringify({
          screen: matchMedia("(min-width: 1024px)").matches ? "pc" : "phone",
          counts: [{ what: "error:gave-up", times: 1, first: false }],
        }),
      }).catch(function () {});
    } catch (e) {}
  }

  // A file of the page itself didn't arrive. Only while the page is still empty: later on it can be a
  // page fetched ahead of time, and nobody should lose what they are reading or typing for that.
  window.addEventListener(
    "error",
    function (event) {
      var el = event.target;
      if (!el || (el.tagName !== "SCRIPT" && !(el.tagName === "LINK" && el.rel === "stylesheet"))) return;
      if (String(el.src || el.href).indexOf(location.origin + "/assets/") !== 0 || !blank()) return;
      if (recover() || !document.body) return;
      say("this page didn't load. check your connection.", true);
      if (navigator.onLine !== false) tellGaveUp();
    },
    true,
  );
})();
