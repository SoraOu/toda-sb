/* Offline use: keeps the last loaded records on this computer and shows them when there is no internet.
   While offline only a pre-registration can be entered: it waits here and is sent when the internet is back (needs 0016 and 0017).
   Nothing else can be saved while offline. Loaded by js/auth.js before the other files; sw.js keeps the website itself.
   The records are removed on logout. Photos are not kept. */
(function () {
  "use strict";
  var MSG = "You are offline. Saving is off until the internet is back.";
  var AUTHKEY = "sb-" + new URL(window.SUPABASE_URL).hostname.split(".")[0] + "-auth-token";   // where supabase-js keeps the login
  var savedAt = null;     // set while the page shows the saved copy instead of live records

  /* ---------- IndexedDB: "copy" = the saved records (one entry), "queue" = pre-registrations waiting to be sent ---------- */
  function store(mode, work, name) {
    name = name || "copy";
    return new Promise(function (ok, no) {
      if (!window.indexedDB) return no(new Error("This browser cannot keep an offline copy."));
      var o = indexedDB.open("mtpfms-offline", 2);
      o.onupgradeneeded = function () {
        var d = o.result;
        if (!d.objectStoreNames.contains("copy")) d.createObjectStore("copy");
        if (!d.objectStoreNames.contains("queue")) d.createObjectStore("queue", { keyPath: "key" });
      };
      o.onerror = function () { no(o.error); };
      o.onsuccess = function () {
        var db = o.result, t, q;
        try { t = db.transaction(name, mode); q = work(t.objectStore(name)); } catch (e) { db.close(); return no(e); }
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

  /* ---------- pre-registrations waiting for the internet ---------- */
  // They stay on this computer after logout and are sent the next time the same person signs in here.
  var wait = [], sending = false;      // wait: this person's entries, oldest first: {key, uid, name, cat, at, err}; no cat = typed before 0017, sent as TODA
  function loadQueue() {
    var me = localUser();
    return store("readonly", function (s) { return s.getAll(); }, "queue").then(function (l) {
      wait = l.filter(function (x) { return x.uid === me; }).sort(function (a, b) { return a.at - b.at; });
    }, function (e) { console.warn("waiting entries not read", e); });
  }
  function put(x) { return store("readwrite", function (s) { return s.put(x); }, "queue"); }
  function drop(key) {
    return store("readwrite", function (s) { return s.delete(key); }, "queue").then(function () { wait = wait.filter(function (x) { return x.key !== key; }); bar(); });
  }
  function queue(name, key, cat) {
    var x = { key: key, uid: window.AUTH.user.id, name: name, cat: cat, at: Date.now(), err: "" };
    return put(x).then(function () { wait.push(x); bar(); return { waiting: true, name: name }; });
  }
  function show() { bar(); if (view === "Pre-Registration" && !typing()) draw(); }
  function send() {
    if (sending || off() || !wait.length) return Promise.resolve();
    sending = true;
    var work = async function () {
      await loadQueue();               // another tab may have sent some already
      var done = [];
      for (var x of wait.slice()) {
        var r = await window.DB.preSend(x.name, x.key, x.cat || "TODA");
        if (r.error && !r.error.code) break;                    // no answer: try again later, the key prevents doubles
        if (r.error) { x.err = window.DB.friendly(r.error); await put(x); continue; }
        await drop(x.key); done.push(r.data.name + " " + (r.data.category === "PODA" ? "Pedicab" : "Tricycle") + " " + r.data.mtop_no);
      }
      if (done.length) window.toast("Uploaded. MTOP No. assigned: " + done.join(", "));
    };
    // one tab at a time
    return (navigator.locks ? navigator.locks.request("mtpfms-send", work) : work())
      .catch(function (e) { console.warn("waiting entries not sent", e); }).then(function () { sending = false; show(); });
  }

  /* ---------- online or not ---------- */
  function off() { return !!savedAt || navigator.onLine === false; }
  function when(t) { return new Date(t).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }
  function bar() {
    var b = document.getElementById("offbar");
    document.body.classList.toggle("is-off", off());
    var n = wait.length, many = n + " pre-registration" + (n === 1 ? "" : "s"), bad = wait.some(function (x) { return x.err; });
    if (!off() && !bad) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement("div"); b.id = "offbar"; b.className = "noprint"; b.setAttribute("role", "status");
      document.body.appendChild(b);
    }
    if (!off()) { b.textContent = many + " could not be uploaded. Open Pre-Registration to see why."; return; }
    b.textContent = (n ? many + " waiting for the internet. " : "") + (savedAt ? "Offline. Showing records saved on this computer on " + when(savedAt) + ". You can view, but not save changes." : "Offline. You can keep viewing, but saving is off until the internet is back.");
  }
  function typing() {
    var m = document.getElementById("modal"), a = document.activeElement;
    return (m && m.innerHTML) || document.querySelector("main [data-hold]") || (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value);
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
  var ACTIONS = ["openForm", "save", "openImport", "doImp", "preOffline", "preComplete", "preDiscard", "doRenew", "doArchive", "doDelete", "doRestore",
    "photo", "doTransfer", "rcOne", "rcAll", "doEditPay", "doPay", "doVio", "doSettle", "doVoid", "assocForm", "saveAssocForm", "userSave"];
  var WRITES = ["addPayment", "editPayment", "voidPayment", "addViolation", "settleViolation", "voidViolation", "saveAssoc", "setUser", "users", "moreLog",
    "preOffline", "preDiscard", "remove"];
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
    window.addEventListener("online", function () { bar(); back(); send(); });
    if (savedAt) { setInterval(back, 30000); return; }
    keep(); send();
    setInterval(send, 30000);
    setInterval(function () { if (document.visibilityState === "visible") keep(); }, 60000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") keep(); });
  }

  window.OFFLINE = {
    off: off, read: read, clear: clear, keep: keep, start: start,
    loadQueue: loadQueue, queue: queue, drop: drop, send: send,
    get waiting() { return wait; },
    use: function (c) { savedAt = c.at; },
    get showingCopy() { return !!savedAt; },
    // used on logout: works even when the server cannot be reached
    forget: function () { try { localStorage.removeItem(AUTHKEY); } catch (e) {} return clear(); }
  };
})();
