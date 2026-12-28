/* Offline viewing (stage 1): keeps the last loaded records on this computer and shows them when there is no internet.
   Nothing can be saved while offline. Loaded by js/auth.js before the other files; sw.js keeps the website itself.
   The records are removed on logout. Photos are not kept. */
(function () {
  "use strict";
  var MSG = "You are offline. Saving is off until the internet is back.";
  var AUTHKEY = "sb-" + new URL(window.SUPABASE_URL).hostname.split(".")[0] + "-auth-token";   // where supabase-js keeps the login
  var savedAt = null;     // set while the page shows the saved copy instead of live records

  /* ---------- the saved copy (IndexedDB, one entry) ---------- */
  function store(mode, work) {
    return new Promise(function (ok, no) {
      if (!window.indexedDB) return no(new Error("This browser cannot keep an offline copy."));
      var o = indexedDB.open("mtpfms-offline", 1);
      o.onupgradeneeded = function () { o.result.createObjectStore("copy"); };
      o.onerror = function () { no(o.error); };
      o.onsuccess = function () {
        var db = o.result, t, q;
        try { t = db.transaction("copy", mode); q = work(t.objectStore("copy")); } catch (e) { db.close(); return no(e); }
        t.oncomplete = function () { db.close(); ok(q && q.result); };
        t.onerror = t.onabort = function () { db.close(); no(t.error); };
      };
    });
  }
  // who is signed in on this browser, without asking the server
  function localUser() {
    try { var s = JSON.parse(localStorage.getItem(AUTHKEY) || "null"); return (s && s.user && s.user.id) || null; } catch (e) { return null; }
  }
  function clear() { return store("readwrite", function (s) { return s.clear(); }).catch(function (e) { console.warn("offline copy not removed", e); }); }
  // only the copy that belongs to the person signed in on this browser
  function read() {
    var me = localUser();
    if (!me) return Promise.resolve(null);
    return store("readonly", function (s) { return s.get("last"); })
      .then(function (c) { return c && c.auth && c.auth.user.id === me ? c : null; }, function () { return null; });
  }
  function keep() {
    if (off() || !window.AUTH || !window.DB) return Promise.resolve();
    var c = window.DB.copy();                                   // null while something is unsaved
    if (!c || localUser() !== window.AUTH.user.id) return Promise.resolve();   // signed out in another tab
    c.at = Date.now();
    c.auth = { user: { id: AUTH.user.id, email: AUTH.user.email }, role: AUTH.role, name: AUTH.name };
    return store("readwrite", function (s) { return s.put(c, "last"); }).then(function () {
      if (localUser() !== c.auth.user.id) return clear();       // logged out while this was being written
    }).catch(function (e) { console.warn("offline copy not saved", e); });
  }

  /* ---------- online or not ---------- */
  function off() { return !!savedAt || navigator.onLine === false; }
  function when(t) { return new Date(t).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }
  function bar() {
    var b = document.getElementById("offbar");
    document.body.classList.toggle("is-off", off());
    if (!off()) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement("div"); b.id = "offbar"; b.className = "noprint"; b.setAttribute("role", "status");
      document.body.appendChild(b);
    }
    b.textContent = savedAt ? "Offline. Showing records saved on this computer on " + when(savedAt) + ". You can view, but not save." : "Offline. You can keep viewing, but saving is off until the internet is back.";
  }
  function typing() {
    var m = document.getElementById("modal"), a = document.activeElement;
    return (m && m.innerHTML) || document.querySelector("main [data-hold]") || (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName));
  }
  // showing the saved copy: when the server answers again, reload to get live records
  var asking = false;
  function back() {
    if (!savedAt || asking || navigator.onLine === false || typing()) return;
    asking = true;
    fetch(window.SUPABASE_URL + "/rest/v1/associations?select=id&limit=1", { headers: { apikey: window.SUPABASE_KEY }, cache: "no-store" })
      .then(function (r) { if (r.status < 500 && !typing()) location.reload(); }, function () {})
      .then(function () { asking = false; });
  }

  /* ---------- no saving while offline ---------- */
  // Every action that changes a record. Add new ones here.
  var ACTIONS = ["openForm", "save", "openImport", "doImp", "preAdd", "preOffline", "preComplete", "preDiscard", "doRenew", "doArchive", "doDelete", "doRestore",
    "photo", "doTransfer", "rcOne", "rcAll", "doEditPay", "doPay", "doVio", "doSettle", "doVoid", "assocForm", "saveAssocForm", "userSave"];
  var WRITES = ["addPayment", "editPayment", "voidPayment", "addViolation", "settleViolation", "voidViolation", "saveAssoc", "setUser", "users", "moreLog",
    "preAdd", "preOffline", "preDiscard", "remove"];
  function guard() {
    ACTIONS.forEach(function (n) {
      var f = window[n];
      if (typeof f !== "function") return console.error("offline guard: no function " + n);
      window[n] = function (e) {
        if (!off()) return f.apply(this, arguments);
        if (e && e.preventDefault) e.preventDefault();          // a form: stay on the page, keep what was typed
        window.toast(MSG);
      };
    });
    var pa = window.pa;                                         // the action panels on a holder's page (closing one is fine)
    window.pa = function (id, t) { if (t && off()) return window.toast(MSG); return pa.apply(this, arguments); };
    // second line of defence, right at the database calls
    WRITES.forEach(function (n) {
      var f = window.DB[n];
      window.DB[n] = function () { return off() ? Promise.reject(new Error(MSG)) : f.apply(this, arguments); };
    });
    var seen = window.DB.preSeen; window.DB.preSeen = function (ids) { return off() ? Promise.resolve() : seen(ids); };
    var ev = window.DB.event; window.DB.event = function () { return off() ? Promise.resolve() : ev.apply(this, arguments); };
  }

  // after app.js has drawn the page
  function start() {
    guard(); bar();
    window.addEventListener("offline", bar);
    window.addEventListener("online", function () { bar(); back(); });
    if (savedAt) { setInterval(back, 30000); return; }
    keep();
    setInterval(function () { if (document.visibilityState === "visible") keep(); }, 60000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") keep(); });
  }

  window.OFFLINE = {
    off: off, read: read, clear: clear, keep: keep, start: start,
    use: function (c) { savedAt = c.at; },
    get showingCopy() { return !!savedAt; },
    // used on logout: works even when the server cannot be reached
    forget: function () { try { localStorage.removeItem(AUTHKEY); } catch (e) {} return clear(); }
  };
})();
