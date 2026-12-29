/* Data layer: loads holders from Supabase and saves every change back.
   app.js keeps its in-memory model; persist() calls DB.flush(), which diffs and writes. */
(function () {
  "use strict";
  var sb = window.sb, BUCKET = "holder-photos", PAGE = 1000;
  var ASSOC = { byName: {}, byId: {} }, SNAP = new Map(), CH = new Map();
  var PEDI = true;   // false until migration 0011 (sidecar_color, busina, ilaw) has been run

  /* ---------- helpers ---------- */
  async function all(table, cols, order, asc) {
    var out = [], from = 0;
    for (;;) {
      var q = await sb.from(table).select(cols).order(order, { ascending: asc !== false }).range(from, from + PAGE - 1);
      if (q.error) throw q.error;
      out = out.concat(q.data);
      if (q.data.length < PAGE) break;
      from += PAGE;
    }
    return out;
  }
  // tables added in 0009: if that migration has not been run yet, load without them
  async function maybe(table, cols, order, asc) {
    try { return await all(table, cols, order, asc); } catch (e) { if (!e.code) throw e;   // no answer from the server: not the same as a missing table
      console.warn("skipped " + table + ": " + (e.message || e)); return []; }
  }
  function payOf(e) {
    return { _id: e.id, on: e.paid_on, or: e.or_no, purpose: e.purpose || "", amount: Number(e.amount), year: e.for_year || "",
      payer: e.payer_name || "", mtop: e.mtop_no || "",
      note: e.note || "", void: e.voided_on || null, voidWhy: e.void_reason || "", role: e.by_role };
  }
  function vioOf(e) {
    return { _id: e.id, on: e.committed_on, what: e.violation, place: e.place || "", ticket: e.ticket_no || "",
      fine: Number(e.fine || 0), note: e.note || "", settled: e.settled_on || null, payId: e.payment_id || null,
      void: e.voided_on || null, voidWhy: e.void_reason || "", role: e.by_role };
  }
  function assocOf(a) {
    return { id: a.id, name: a.name, cat: a.category, route: a.route || "", president: a.president || "",
      contact: a.contact || "", officers: a.officers || "", note: a.note || "" };
  }
  function group(rows) {
    var m = new Map();
    rows.forEach(function (r) { if (!m.has(r.holder_id)) m.set(r.holder_id, []); m.get(r.holder_id).push(r); });
    return m;
  }
  function friendly(e) {
    var c = e && e.code, m = (e && e.message) || String(e);
    if (c === "23505" && /associations/i.test(m)) return "That association name is already used.";
    if (c === "23505") return "That MTOP No. is already used for this franchise type.";
    if (c === "P0001") return m;
    if (c === "42501" || /row-level security/i.test(m)) return "Your account is not allowed to make that change.";
    // 0013 not run yet: the database does not accept "Pedicab"
    if (c === "23514" && /holders_vehicle_type_check/.test(m))
      return "The database does not accept this vehicle type yet. Ask the administrator to run supabase/migrations/0013_pedicab_vehicle_type.sql.";
    if (/payment cannot be edited/i.test(m))   // 0014 not run yet
      return "Editing a payment needs a database update first. Ask the administrator to run supabase/migrations/0014_edit_payments.sql.";
    if (c === "23514") return "A required field is missing or invalid (" + m + ").";
    // 0011 not run yet: pedicab columns are missing
    if ((c === "PGRST204" || c === "42703") && /sidecar_color|busina|ilaw/i.test(m))
      return "The database needs an update first. Ask the administrator to run supabase/migrations/0011_pedicab_fields.sql.";
    if (c === "PGRST202" && /pre_register\b|create_pre_registration|record_offline_mtop/i.test(m))   // 0017 not run yet
      return "Separate tricycle and pedicab numbers need a database update first. Ask the administrator to run supabase/migrations/0017_separate_mtop_numbering.sql (after 0015 and 0016).";
    if (/record_offline_mtop|list_holder_mtop/i.test(m))   // 0015 not run yet
      return "Recording manual MTOP numbers needs a database update first. Ask the administrator to run supabase/migrations/0015_offline_mtop.sql.";
    // 0010 not run yet: new columns or functions are missing
    if (c === "PGRST204" || c === "PGRST202" || /payer_name|mtop_no.*schema cache|admin_(list|set)_user/i.test(m))
      return "The database needs an update first. Ask the administrator to run supabase/migrations/0010_simple_payments_users.sql.";
    return m;
  }

  /* ---------- DB row <-> app record ---------- */
  function rowOf(r) {
    var drv = r.cls === "Driver", a = ASSOC.byName[r.assoc];
    if (!a) throw new Error("Unknown association: " + r.assoc);
    var row = {
      classification: r.cls, operator_id: drv ? r.asg : null, name: r.name, address: r.addr,
      barangay: r.brgy, phone: r.phone || "", category: r.cat, association_id: a,
      mtop_no: drv ? null : (r.mtop || null), or_no: r.or || null, or_date: r.ordate || null, lto_or_issued: r.ltoor || null, mtop_year: drv ? null : (r.myear || null),
      issued_on: r.issued || null, expires_on: drv ? null : (r.exp || null),
      status: drv ? null : (r.status || null), plate_no: r.plate || null,
      vehicle_type: r.vtype || null, vehicle_model: r.model || null, color: r.color || null, permit_amount: drv ? null : ((r.amount === "" || r.amount == null) ? null : Number(r.amount)), engine_no: r.engine || null,
      is_public: !!r.pub, archived_on: r.arch || null
    };
    // pedicab details: left out while 0011 is missing, so every other save keeps working
    if (PEDI || r.sidecar || r.busina || r.ilaw) {
      row.sidecar_color = r.sidecar || null; row.busina = r.busina || null; row.ilaw = r.ilaw || null;
    }
    return row;
  }
  function fromRow(h) {
    return {
      id: h.id, cls: h.classification, asg: h.operator_id, name: h.name, addr: h.address, brgy: h.barangay,
      phone: h.phone || "", cat: h.category, assoc: ASSOC.byId[h.association_id], mtop: h.mtop_no || "",
      or: h.or_no || "", ordate: h.or_date || "", ltoor: h.lto_or_issued || "", myear: h.mtop_year || null, issued: h.issued_on || "", exp: h.expires_on || "",
      status: h.status || "", plate: h.plate_no || "", vtype: h.vehicle_type || "", model: h.vehicle_model || "",
      color: h.color || "", sidecar: h.sidecar_color || "", busina: h.busina || "", ilaw: h.ilaw || "", amount: h.permit_amount == null ? "" : String(h.permit_amount), chassis: "", engine: h.engine_no || "", pub: !!h.is_public, photo: null, arch: h.archived_on || null,
      hist: [], sh: [], tr: [], _db: true, _pp: h.photo_path || null, _ph: null
    };
  }

  /* ---------- activity log text ---------- */
  var LBL = { expires_on: "expiry", issued_on: "issued", status: "status", name: "name", address: "address",
    barangay: "barangay", phone: "contact", association_id: "association", mtop_no: "MTOP", plate_no: "plate",
    or_no: "OR no.", or_date: "OR date", lto_or_issued: "(LTO) OR issued", vehicle_type: "vehicle type", vehicle_model: "model", color: "color", sidecar_color: "sidecar color", busina: "busina", ilaw: "ilaw", engine_no: "engine no.", permit_amount: "amount",
    is_public: "public", category: "type", operator_id: "operator", classification: "class", photo_path: "photo" };
  function show(k, v) {
    if (v === null || v === undefined || v === "") return "—";
    if (k === "association_id") return ASSOC.byId[v] || v;
    return String(v);
  }
  function fmtLog(l) {
    var d = l.detail || {}, n = d.name || ("#" + l.row_id);
    if (d.redacted) return ({ VIEW: "Viewed", PRINT: "Printed permit or page of", PREREG: "Pre-registration of", CHASSIS: "Changed the chassis number of" }[l.action] || "Changed") + " a holder that was later permanently deleted";
    if (d.text) return d.text;
    if (l.action === "INSERT") return "Added " + n;
    if (l.action === "ARCHIVE") return "Archived " + n;
    if (l.action === "RESTORE") return "Restored " + n;
    if (l.action === "DELETE") return "Permanently deleted holder #" + l.row_id;
    var ch = d.changed || {}, parts = Object.keys(ch).map(function (k) {
      return (LBL[k] || k) + ": " + show(k, ch[k].from) + " → " + show(k, ch[k].to);
    });
    return "Edited " + n + (parts.length ? ": " + parts.join("; ") : "");
  }

  // [time text, role, action text, raw row] — the raw row feeds the Activity Logs filters and change details
  function logRow(l) { return [new Date(l.at).toLocaleString(), l.role, fmtLog(l), l]; }

  /* ---------- load (before app.js starts) ---------- */
  async function load() {
    // all reads go out at the same time (they used to run one after another)
    var R = await Promise.all([
      all("associations", "*", "id"),
      all("holders", "*", "id"),
      all("holder_chassis", "holder_id,chassis_no", "holder_id"),          // admin-only: viewers get []
      all("holder_renewals", "*", "id", false),
      all("holder_status_history", "*", "id", false),
      all("holder_transfers", "*", "id", false),
      sb.from("activity_log").select("*").order("id", { ascending: false }).limit(500),   // super_admin only
      maybe("pre_registrations", "*", "id", false),   // admin: own rows, super_admin: all (empty until 0007 is run)
      maybe("holder_payments", "*", "id", false),                          // admin+ only: viewers get []
      maybe("holder_violations", "*", "id", false),                        // admin+ only: viewers get []
      sb.from("holders").select("sidecar_color,busina,ilaw").limit(1)      // error 42703 = 0011 not run yet
    ]);
    // too late: the saved copy is already on screen, do not mix live records into it
    if (window.OFFLINE && OFFLINE.showingCopy) throw new Error("The server did not answer in time.");
    PEDI = !(R[10].error && R[10].error.code === "42703");
    ASSOC.byName = {}; ASSOC.byId = {};
    R[0].forEach(function (a) { ASSOC.byName[a.name] = a.id; ASSOC.byId[a.id] = a.name; });

    var data = R[1].map(fromRow), byId = new Map(data.map(function (r) { return [r.id, r]; }));
    R[2].forEach(function (c) { var r = byId.get(c.holder_id); if (r) { r.chassis = c.chassis_no; CH.set(r.id, c.chassis_no); } });

    var rn = group(R[3]), sh = group(R[4]), tr = group(R[5]), py = group(R[8]), vi = group(R[9]);
    data.forEach(function (r) {
      r.pay = (py.get(r.id) || []).map(payOf);
      r.vio = (vi.get(r.id) || []).map(vioOf);
      (rn.get(r.id) || []).forEach(function (e) { r.hist.push({ at: e.renewed_on, from: e.old_expiry, to: e.new_expiry, role: e.by_role, _id: e.id }); });
      (sh.get(r.id) || []).forEach(function (e) { r.sh.push({ date: e.changed_on, from: e.from_status || "", to: e.to_status, reason: e.reason || "", by: e.decided_by || "", role: e.by_role, _id: e.id }); });
      (tr.get(r.id) || []).forEach(function (e) { r.tr.push({ date: e.transferred_on, fromName: e.from_name, toName: e.to_name, fromAssoc: ASSOC.byId[e.from_assoc], toAssoc: ASSOC.byId[e.to_assoc], note: e.note || "", by: e.approved_by, role: e.by_role, _id: e.id }); });
    });

    var log = [];
    if (!R[6].error && R[6].data) log = R[6].data.map(logRow);

    // photos: private bucket -> signed URLs (4 hours), batches in parallel
    var withPh = data.filter(function (r) { return r._pp; }), jobs = [];
    for (var i = 0; i < withPh.length; i += 200) (function (chunk) {
      jobs.push(sb.storage.from(BUCKET).createSignedUrls(chunk.map(function (r) { return r._pp; }), 14400).then(function (s) {
        if (!s.error && s.data) s.data.forEach(function (x, k) { if (x.signedUrl) { chunk[k].photo = x.signedUrl; chunk[k]._ph = x.signedUrl; } });
      }));
    })(withPh.slice(i, i + 200));
    await Promise.all(jobs);

    data.forEach(function (r) { SNAP.set(r.id, JSON.stringify(rowOf(r))); });
    window.PRE = R[7] || [];
    window.DB_SEED = { data: data, log: log, assocs: R[0].map(assocOf) };
  }

  /* ---------- offline copy (js/offline.js) ---------- */
  // what is on screen now, without photos; null while something is still unsaved
  function copy() {
    if (busy || document.getElementById("dberr")) return null;
    if (!data.every(function (r) { return r._db && SNAP.get(r.id) === JSON.stringify(rowOf(r)); })) return null;
    return {
      data: data.map(function (r) { return Object.assign({}, r, { photo: null, _ph: null }); }), assocs: Object.values(ASD),
      log: log.filter(function (l) { return l[3]; }).slice(0, 500), pre: window.PRE || [], pedi: PEDI
    };
  }
  function restore(c) {
    PEDI = c.pedi; ASSOC.byName = {}; ASSOC.byId = {};
    c.assocs.forEach(function (a) { ASSOC.byName[a.name] = a.id; ASSOC.byId[a.id] = a.name; });
    SNAP.clear(); CH.clear();
    c.data.forEach(function (r) { SNAP.set(r.id, JSON.stringify(rowOf(r))); if (r.chassis) CH.set(r.id, r.chassis); });
    window.PRE = c.pre; loadedAt = c.at;
    window.DB_SEED = { data: c.data, log: c.log, assocs: c.assocs };
  }

  /* ---------- save (diff and write) ---------- */
  var queue = Promise.resolve(), remapped = false;

  function remap(oldId, newId) {
    remapped = true;
    data.forEach(function (d) { if (d.asg === oldId) d.asg = newId; });
  }

  async function insertNew(list) {
    for (var i = 0; i < list.length; i += 100) {
      var chunk = list.slice(i, i + 100);
      var res = await sb.from("holders").insert(chunk.map(rowOf)).select("id");
      if (res.error) throw res.error;
      var chRows = [];
      res.data.forEach(function (x, k) {
        var r = chunk[k], old = r.id;
        r.id = x.id; r._db = true; remap(old, x.id);
        SNAP.set(r.id, JSON.stringify(rowOf(r)));
        var c = (r.chassis || "").trim();
        if (c) chRows.push({ holder_id: r.id, chassis_no: c });
      });
      if (chRows.length) {
        var cr = await sb.from("holder_chassis").insert(chRows);
        if (cr.error) throw cr.error;
        chRows.forEach(function (c) { CH.set(c.holder_id, c.chassis_no); });
      }
    }
  }

  async function run() {
    remapped = false;
    var unsavedOp = function (r) { return r.cls === "Driver" && r.asg >= 1e9; };

    // 1. new records: operators first so drivers can point at real ids
    await insertNew(data.filter(function (r) { return !r._db && r.cls !== "Driver"; }));
    await insertNew(data.filter(function (r) { return !r._db && r.cls === "Driver" && !unsavedOp(r); }));

    // 2. changed records (operators before drivers)
    var live = data.filter(function (r) { return r._db; })
      .sort(function (a, b) { return (a.cls === "Driver") - (b.cls === "Driver"); });
    for (var r of live) {
      var row = rowOf(r), now = JSON.stringify(row);
      if (now !== SNAP.get(r.id)) {
        var u = await sb.from("holders").update(row).eq("id", r.id);
        if (u.error) throw u.error;
        SNAP.set(r.id, now);
      }
      var c = (r.chassis || "").trim(), oc = CH.get(r.id) || "";
      if (c !== oc) {
        var cq = c ? await sb.from("holder_chassis").upsert({ holder_id: r.id, chassis_no: c })
                   : await sb.from("holder_chassis").delete().eq("holder_id", r.id);
        if (cq.error) throw cq.error;
        if (c) CH.set(r.id, c); else CH.delete(r.id);
      }
    }

    // 3. new history entries
    for (var h of live) {
      for (var e of (h.hist || []).slice().reverse()) if (!e._id) {
        var a = await sb.from("holder_renewals").insert({ holder_id: h.id, renewed_on: e.at, old_expiry: e.from, new_expiry: e.to }).select("id").single();
        if (a.error) throw a.error; e._id = a.data.id;
      }
      for (var s of (h.sh || []).slice().reverse()) if (!s._id) {
        var b = await sb.from("holder_status_history").insert({ holder_id: h.id, changed_on: s.date, from_status: s.from || null, to_status: s.to, reason: s.reason || null, decided_by: s.by || null }).select("id").single();
        if (b.error) throw b.error; s._id = b.data.id;
      }
      for (var t of (h.tr || []).slice().reverse()) if (!t._id) {
        var d = await sb.from("holder_transfers").insert({ holder_id: h.id, transferred_on: t.date, from_name: t.fromName, to_name: t.toName, from_assoc: ASSOC.byName[t.fromAssoc], to_assoc: ASSOC.byName[t.toAssoc], note: t.note || null, approved_by: t.by }).select("id").single();
        if (d.error) throw d.error; t._id = d.data.id;
      }
    }

    // 3b. an MTOP No. typed on the holder form is listed in Pre-Registration too (0015)
    for (var m of live) if (m._pre) {
      var lr = await sb.rpc("list_holder_mtop", { p_holder: m.id });
      if (lr.error && !lr.error.code) throw lr.error;      // connection lost: "Try again" repeats it
      m._pre = false;
      if (lr.error) { if (typeof toast === "function") toast("Holder saved, but not listed in Pre-Registration: " + friendly(lr.error)); }
      else if (lr.data && lr.data.id) {
        var LP = window.PRE || (window.PRE = []), li = LP.findIndex(function (x) { return x.id === lr.data.id; });
        if (li < 0) LP.unshift(lr.data); else Object.assign(LP[li], lr.data);
      }
    }

    // 4. photos
    for (var p of live) {
      var cur = p.photo || null;
      if (cur && cur !== p._ph && cur.indexOf("data:") === 0) {
        var blob = await (await fetch(cur)).blob(), path = p.id + ".jpg";
        var up = await sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
        if (up.error) throw up.error;
        var pu = await sb.from("holders").update({ photo_path: path }).eq("id", p.id);
        if (pu.error) throw pu.error;
        p._ph = cur; p._pp = path;
      } else if (!cur && p._ph) {
        await sb.storage.from(BUCKET).remove([p._pp || (p.id + ".jpg")]);
        var pd = await sb.from("holders").update({ photo_path: null }).eq("id", p.id);
        if (pd.error) throw pd.error;
        p._ph = null; p._pp = null;
      }
    }
    if (remapped && typeof draw === "function") draw();
  }

  /* ---------- permanent delete (super_admin) ---------- */
  async function removeHolder(id) {
    var r = find(id);
    if (!r) throw new Error("That record is not loaded any more. Refresh the page.");
    // 1. photo file first (private bucket; SQL cannot delete storage files). Also try the default name.
    var paths = [r._pp, id + ".jpg"].filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var rm = await sb.storage.from(BUCKET).remove(paths);
    if (rm.error) throw new Error("Could not delete the photo, so nothing else was deleted: " + friendly(rm.error));
    // 2. everything else, in one database transaction
    var q = await sb.rpc("delete_holder", { p_holder: id });
    if (q.error) throw new Error(friendly(q.error));
    // 3. forget it locally
    var i = data.indexOf(r); if (i >= 0) data.splice(i, 1);
    SNAP.delete(id); CH.delete(id);
    if (window.PRE) window.PRE = window.PRE.filter(function (x) { return x.holder_id !== id; });
  }

  function banner(msg) {
    var b = document.getElementById("dberr");
    if (!msg) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement("div"); b.id = "dberr"; b.setAttribute("role", "alert");
      b.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:9999;background:#b00020;color:#fff;padding:10px 16px;font-size:14px";
      document.body.appendChild(b);
    }
    b.innerHTML = "";
    b.appendChild(document.createTextNode("Not saved: " + msg + " "));
    var bt = document.createElement("button"); bt.textContent = "Try again";
    bt.style.cssText = "margin-left:8px;padding:3px 10px"; bt.onclick = function () { DB.flush(); };
    b.appendChild(bt);
  }

  var loadedAt = Date.now();

  /* Re-read everything from the database (other devices may have changed it). */
  async function refresh(quiet) {
    if (window.OFFLINE && OFFLINE.showingCopy) return;   // offline.js reloads the page when the server is back
    var bad = document.getElementById("dberr");
    if (bad) {
      if (quiet) return;
      if (!window.confirm("Some changes were not saved. Refreshing will lose them. Continue?")) return;
    }
    await queue;
    var s0 = new Map(SNAP), c0 = new Map(CH);
    SNAP.clear(); CH.clear();
    try { await load(); }
    catch (e) {
      s0.forEach(function (v, k) { SNAP.set(k, v); }); c0.forEach(function (v, k) { CH.set(k, v); });
      if (!quiet && typeof toast === "function") toast("Could not refresh: " + friendly(e));
      return;
    }
    data = window.DB_SEED.data.map(norm);
    if (typeof applyAssocs === "function") applyAssocs(window.DB_SEED.assocs);
    log.length = 0; window.DB_SEED.log.forEach(function (l) { log.push(l); });
    loadedAt = Date.now();
    draw();
    if (!quiet && typeof toast === "function") toast("Records refreshed");
  }

  // coming back to the tab after 5+ minutes: refresh quietly (only if nothing is open or unsaved)
  document.addEventListener("visibilitychange", function () {
    var m = document.getElementById("modal");
    if (document.visibilityState === "visible" && Date.now() - loadedAt > 300000 && m && !m.innerHTML) refresh(true);
  });

  /* ---------- live updates (Supabase Realtime) ---------- */
  var busy = false, pend = [], drawT = null, downFlag = false, lastNote = 0;
  var FIELDS = ["cls","asg","name","addr","brgy","phone","cat","assoc","mtop","or","ordate","ltoor","myear","issued","exp","status","plate","vtype","model","color","sidecar","busina","ilaw","engine","amount","pub","arch"];

  function find(id) { for (var i = 0; i < data.length; i++) if (data[i].id === id) return data[i]; return null; }
  function signPhoto(r) {
    if (!r._pp) return;
    sb.storage.from(BUCKET).createSignedUrl(r._pp, 14400).then(function (s) {
      if (s.data && s.data.signedUrl) { r.photo = s.data.signedUrl; r._ph = r.photo; schedDraw(); }
    });
  }
  function schedDraw() { clearTimeout(drawT); drawT = setTimeout(tryDraw, 300); }
  function tryDraw() {
    var a = document.activeElement;   // never redraw under someone who is typing in a field
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.closest && a.closest("main")) { drawT = setTimeout(tryDraw, 2000); return; }
    // an open form on the page (profile action panel, user editor) would lose what was typed
    if (document.querySelector("main [data-hold]")) { drawT = setTimeout(tryDraw, 2000); return; }
    draw();
    if (Date.now() - lastNote > 10000 && typeof toast === "function") { lastNote = Date.now(); toast("Records updated from another device"); }
  }

  // new log entries: refresh the Activity Logs page only, and not while someone is reading "What changed"
  var logT = null;
  function quietDraw() {
    clearTimeout(logT);
    logT = setTimeout(function () {
      if (view !== "Activity Logs") return;
      var a = document.activeElement;
      if (document.querySelector("main .lgd[open]") || (a && /^(INPUT|SELECT)$/.test(a.tagName) && a.closest("main"))) return quietDraw();
      draw();
    }, 1000);
  }

  // returns true when the in-memory data changed
  function apply(t, p, fromQueue) {
    var n = p.new, o = p.old, h, v;
    if (t === "pre_registrations") {
      var P = window.PRE || (window.PRE = []), k = P.findIndex(function (x) { return x.id === n.id; });
      if (p.eventType === "DELETE") return false;
      if (k < 0) {
        P.unshift(n);
        if (role === "super_admin" && p.eventType === "INSERT" && n.source !== "manual" && typeof toast === "function") { toast("New pre-registration: " + n.name + " (" + (n.category === "PODA" ? "Pedicab" : "Tricycle") + " MTOP " + n.mtop_no + ")"); lastNote = Date.now(); }
      } else Object.assign(P[k], n);
      var bk = document.getElementById("bk"); if (bk && typeof hdrTools === "function") bk.innerHTML = hdrTools();
      return view === "Pre-Registration";                 // redraw only while that page is open
    }
    if (t === "holders") {
      if (p.eventType === "DELETE") {
        var i = data.findIndex(function (x) { return x.id === o.id; });
        if (i < 0) return false;
        data.splice(i, 1); SNAP.delete(o.id); return true;
      }
      var cur = find(n.id), nr = fromRow(n), sig = JSON.stringify(rowOf(nr));
      if (nr.arch && role !== "super_admin") {                 // archived records are hidden from non-super users
        if (!cur) return false;
        data.splice(data.indexOf(cur), 1); SNAP.delete(cur.id); return true;
      }
      if (!cur) { data.push(nr); SNAP.set(nr.id, sig); signPhoto(nr); return true; }
      var photoChanged = !fromQueue && (n.photo_path || null) !== (cur._pp || null);
      if (SNAP.get(n.id) === sig && !photoChanged) return false;          // our own echo, nothing new
      if (JSON.stringify(rowOf(cur)) !== SNAP.get(cur.id)) return false;  // we have unsaved edits: keep ours
      FIELDS.forEach(function (k) { cur[k] = nr[k]; });
      SNAP.set(cur.id, sig);
      if (photoChanged) { cur._pp = n.photo_path || null; if (cur._pp) signPhoto(cur); else { cur.photo = null; cur._ph = null; } }
      return true;
    }
    if (t === "holder_chassis") {
      var hid = (n || o).holder_id; h = find(hid); if (!h) return false;
      v = p.eventType === "DELETE" ? "" : n.chassis_no;
      if ((CH.get(hid) || "") === v) return false;
      h.chassis = v; if (v) CH.set(hid, v); else CH.delete(hid); return true;
    }
    if (t === "holder_renewals" && p.eventType === "INSERT") {
      h = find(n.holder_id); if (!h || h.hist.some(function (e) { return e._id === n.id; })) return false;
      h.hist.unshift({ at: n.renewed_on, from: n.old_expiry, to: n.new_expiry, role: n.by_role, _id: n.id }); return true;
    }
    if (t === "holder_status_history" && p.eventType === "INSERT") {
      h = find(n.holder_id); if (!h || h.sh.some(function (e) { return e._id === n.id; })) return false;
      h.sh.unshift({ date: n.changed_on, from: n.from_status || "", to: n.to_status, reason: n.reason || "", by: n.decided_by || "", role: n.by_role, _id: n.id }); return true;
    }
    if (t === "holder_transfers" && p.eventType === "INSERT") {
      h = find(n.holder_id); if (!h || h.tr.some(function (e) { return e._id === n.id; })) return false;
      h.tr.unshift({ date: n.transferred_on, fromName: n.from_name, toName: n.to_name, fromAssoc: ASSOC.byId[n.from_assoc], toAssoc: ASSOC.byId[n.to_assoc], note: n.note || "", by: n.approved_by, role: n.by_role, _id: n.id }); return true;
    }
    if (t === "holder_payments" || t === "holder_violations") {
      if (!n || !n.id) return false;
      h = find(n.holder_id); if (!h) return false;
      var key = t === "holder_payments" ? "pay" : "vio", obj = (t === "holder_payments" ? payOf : vioOf)(n);
      h[key] = h[key] || [];
      var at = h[key].findIndex(function (e) { return e._id === n.id; });
      if (at >= 0) { if (JSON.stringify(h[key][at]) === JSON.stringify(obj)) return false; h[key][at] = obj; }
      else h[key].unshift(obj);
      return true;
    }
    if (t === "associations") {
      if (!n || !n.id) return false;
      var old = ASSOC.byId[n.id];
      ASSOC.byName[n.name] = n.id; ASSOC.byId[n.id] = n.name;
      if (old && old !== n.name) { delete ASSOC.byName[old]; data.forEach(function (d) { if (d.assoc === old) d.assoc = n.name; }); }
      if (typeof upsertAssoc === "function") upsertAssoc(assocOf(n));
      return true;
    }
    if (t === "activity_log" && p.eventType === "INSERT") {
      if (window.AUTH && window.AUTH.user && n.user_id === window.AUTH.user.id) return false;   // own actions are already listed
      if (log.some(function (l) { return l[3] && l[3].id === n.id; })) return false;
      log.unshift(logRow(n)); quietDraw(); return false;   // people sign in and print all day: no pop-up message for that
    }
    return false;
  }

  function onChange(t, p) {
    if (busy) { pend.push([t, p]); return; }      // our own save is running: handle its echoes afterwards
    try { if (apply(t, p, false)) schedDraw(); } catch (e) { console.error("live update", e); }
  }
  function drain() {
    var changed = false;
    pend.splice(0).forEach(function (e) { try { if (apply(e[0], e[1], true)) changed = true; } catch (x) { console.error("live update", x); } });
    if (changed) schedDraw();
  }

  function live() {
    if (!sb.channel) return;
    var ch = sb.channel("mtpfms-live");
    ["holders", "holder_chassis", "holder_renewals", "holder_status_history", "holder_transfers", "activity_log", "pre_registrations", "holder_payments", "holder_violations", "associations"].forEach(function (t) {
      ch.on("postgres_changes", { event: "*", schema: "public", table: t }, function (p) { onChange(t, p); });
    });
    ch.subscribe(function (status) {
      if (status === "SUBSCRIBED") { if (downFlag) { downFlag = false; refresh(true); } }   // missed events while offline -> reload once
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") downFlag = true;
      window.DB.liveStatus = status; if (typeof drawSync === "function") drawSync();
    });
  }

  /* ---------- payments, violations, associations: written straight to the database ---------- */
  async function one(q) { var r = await q; if (r.error) throw new Error(friendly(r.error)); return r.data; }
  async function addPayment(h, p) {
    var ins = { holder_id: h.id, paid_on: p.on, or_no: p.or, purpose: p.purpose || null, amount: p.amount,
      for_year: p.year || null, note: p.note || null };
    if (p.payer) ins.payer_name = p.payer;     // payer and MTOP No. need migration 0010
    if (p.mtop) ins.mtop_no = p.mtop;
    var row = await one(sb.from("holder_payments").insert(ins).select("*").single());
    var o = payOf(row); h.pay = h.pay || [];
    if (!h.pay.some(function (e) { return e._id === o._id; })) h.pay.unshift(o);   // the live update may have added it first
    return o;
  }
  async function editPayment(p, v) {
    var row = await one(sb.from("holder_payments").update({ paid_on: v.on, or_no: v.or, amount: v.amount,
      payer_name: v.payer || null, mtop_no: v.mtop || null }).eq("id", p._id).select("*").single());
    Object.assign(p, payOf(row));
  }
  async function voidPayment(h, p, why) {
    var day = new Date().toISOString().slice(0, 10);
    await one(sb.from("holder_payments").update({ voided_on: day, void_reason: why }).eq("id", p._id));
    p.void = day; p.voidWhy = why;
  }
  async function addViolation(h, v) {
    var row = await one(sb.from("holder_violations").insert({ holder_id: h.id, committed_on: v.on, violation: v.what,
      place: v.place || null, ticket_no: v.ticket || null, fine: v.fine || 0, note: v.note || null }).select("*").single());
    var o = vioOf(row); h.vio = h.vio || []; h.vio.unshift(o); return o;
  }
  async function settleViolation(h, v, on, pay) {
    var pid = null;
    if (pay) pid = (await addPayment(h, pay))._id;
    await one(sb.from("holder_violations").update({ settled_on: on, payment_id: pid }).eq("id", v._id));
    v.settled = on; v.payId = pid;
  }
  async function voidViolation(h, v, why) {
    var day = new Date().toISOString().slice(0, 10);
    await one(sb.from("holder_violations").update({ voided_on: day, void_reason: why }).eq("id", v._id));
    v.void = day; v.voidWhy = why;
  }
  async function saveAssoc(a) {
    var cols = { route: a.route || null, president: a.president || null, contact: a.contact || null, officers: a.officers || null, note: a.note || null };
    var row;
    if (a.id) {
      if (a.name) cols.name = a.name;
      row = await one(sb.from("associations").update(cols).eq("id", a.id).select("*").single());
    } else {
      cols.name = a.name; cols.category = a.cat;
      row = await one(sb.from("associations").insert(cols).select("*").single());
    }
    var old = ASSOC.byId[row.id];
    ASSOC.byName[row.name] = row.id; ASSOC.byId[row.id] = row.name;
    if (old && old !== row.name) delete ASSOC.byName[old];
    return { old: old || null, rec: assocOf(row) };
  }

  /* ---------- users (Super Administrator, migration 0010) ---------- */
  async function users() {
    var r = await sb.rpc("admin_list_users");
    if (r.error) throw new Error(friendly(r.error));
    return r.data || [];
  }
  async function setUser(id, role, name, active) {
    var r = await sb.rpc("admin_set_user", { p_user: id, p_role: role, p_name: name || null, p_active: !!active });
    if (r.error) throw new Error(friendly(r.error));
  }
  /* Activities that change no record (view, print, export...), migration 0012. Never blocks or interrupts the user. */
  function event(action, holder, text) {
    return sb.rpc("log_event", { p_action: action, p_holder: holder || null, p_text: text || null })
      .then(function (r) { if (r.error) console.warn("activity not logged: " + r.error.message); }, function (e) { console.warn("activity not logged", e); });
  }
  // older Activity Log entries, 500 at a time
  async function moreLog() {
    var have = log.filter(function (l) { return l[3]; }).length;
    var q = await sb.from("activity_log").select("*").order("id", { ascending: false }).range(have, have + 499);
    if (q.error) throw new Error(friendly(q.error));
    var ids = new Set(log.map(function (l) { return l[3] && l[3].id; }));
    q.data.forEach(function (l) { if (!ids.has(l.id)) log.push(logRow(l)); });
    return q.data.length;
  }
  var HIDE = { photo_path: 1, id: 1, created_at: 1, updated_at: 1 };

  window.DB = {
    users: users, setUser: setUser, moreLog: moreLog, event: event,
    logLabel: function (k) { return LBL[k] || { mtop_year: "MTOP year", full_name: "name", role: "role", access: "access" }[k] || k; },
    logValue: function (k, v) { return HIDE[k] ? "(changed)" : show(k, v); },
    addPayment: addPayment, editPayment: editPayment, voidPayment: voidPayment, addViolation: addViolation,
    settleViolation: settleViolation, voidViolation: voidViolation, saveAssoc: saveAssoc,
    get loadedAt() { return loadedAt; },
    get pedicab() { return PEDI; },   // false: 0011 not run yet
    load: load, copy: copy, restore: restore,
    refresh: refresh,
    friendly: friendly,
    // sends one entry; the same key never registers twice. No answer within 10 seconds counts as "no internet".
    preSend: async function (name, key, cat) {
      var r = await Promise.race([sb.rpc("pre_register", { p_name: name, p_key: key, p_type: cat }),
        new Promise(function (ok) { setTimeout(function () { ok({ error: { message: "The server did not answer." } }); }, 10000); })]);
      if (!r.error) { var P = window.PRE || (window.PRE = []); if (!P.some(function (x) { return x.id === r.data.id; })) P.unshift(r.data); }
      return r;
    },
    // returns the new row, or {waiting: true} when it is kept on this computer until the internet is back
    preAdd: async function (name, cat) {
      var key = window.crypto && crypto.randomUUID ? crypto.randomUUID() : null, r;
      if (key && OFFLINE.off()) return OFFLINE.queue(name, key, cat);
      if (key) {
        r = await this.preSend(name, key, cat);
        if (!r.error) return r.data;
        if (!r.error.code) return OFFLINE.queue(name, key, cat);
      } else r = await sb.rpc("create_pre_registration", { p_name: name, p_type: cat });
      if (r.error) throw new Error(friendly(r.error));
      var P = window.PRE || (window.PRE = []);
      if (!P.some(function (x) { return x.id === r.data.id; })) P.unshift(r.data);
      return r.data;
    },
    preOffline: async function (name, mtop, date, cat) {
      var r = await sb.rpc("record_offline_mtop", { p_name: name, p_mtop: mtop, p_date: date, p_type: cat });
      if (r.error) throw new Error(friendly(r.error));
      var P = window.PRE || (window.PRE = []);
      if (!P.some(function (x) { return x.id === r.data.id; })) P.unshift(r.data);
      return r.data;
    },
    preSeen: async function (ids) {
      var r = await sb.from("pre_registrations").update({ status: "seen", seen_at: new Date().toISOString() }).in("id", ids).eq("status", "new");
      if (r.error) { console.error("pre seen", r.error); return; }
      (window.PRE || []).forEach(function (x) { if (ids.indexOf(x.id) >= 0 && x.status === "new") x.status = "seen"; });
      var bk = document.getElementById("bk"); if (bk && typeof hdrTools === "function") bk.innerHTML = hdrTools();
    },
    preDiscard: async function (id) {
      var r = await sb.from("pre_registrations").update({ status: "cancelled" }).eq("id", id);
      if (r.error) throw new Error(friendly(r.error));
      (window.PRE || []).forEach(function (x) { if (x.id === id) x.status = "cancelled"; });
    },
    remove: function (id) {
      var job = queue.then(function () { busy = true; return removeHolder(id); });
      queue = job.catch(function () {}).then(function () { busy = false; drain(); });
      return job;
    },
    live: live,
    _apply: apply,
    flush: function () {
      if (window.OFFLINE && OFFLINE.showingCopy) return queue;   // view only: never write the saved copy back
      queue = queue.then(function () { busy = true; return run(); }).then(function () { banner(null); }, function (e) {
        console.error("DB save failed", e);
        banner(friendly(e));
        if (typeof toast === "function") toast("Not saved: " + friendly(e));
      }).then(function () { busy = false; drain(); });
      return queue;
    }
  };
})();
