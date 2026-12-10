// REAL backend adapter, OPEN MODE (no login). Replaces the earlier magic-link version.
// Everything goes through ONE Edge Function, "crew-open" (deployed with --no-verify-jwt, service role server-side).
// "Who are you?" (team page) and "which company?" (client page) are remembered in localStorage and sent with each call.
// Config (public, safe to ship): window.CREW_CONFIG = { url, anonKey } from config.js. No supabase-js is needed any more.
(function (g) {
  var cfg = g.CREW_CONFIG || {};
  if (!cfg.url) return; // mock mode
  var FN = cfg.url.replace(/\/$/, "") + "/functions/v1/crew-open", WHO = "wbm-crew-who", CLI = "wbm-crew-client", DET = "wbm-crew-details", TOK = "wbm-crew-pin-token";
  var SOFT = { "#f26b1d": ["#fde7d8", "#c8500c"], "#2f6fe4": ["#dfe9fb", "#1f4fb0"], "#2e9e5b": ["#dcf3e4", "#1c6b3d"], "#8b5cf6": ["#ece5fd", "#5b35b0"], "#d6336c": ["#fbdde8", "#9b1c4b"], "#0d9488": ["#d5f2ee", "#0a665e"] };
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function toPerson(p) {
    var c = p.colour || "#1c1e22", s = SOFT[c] || ["#eee", c];
    return { id: p.id, name: p.name, role: p.role, active: p.active, company: p.company || "", colour: c, soft: s[0], deep: s[1], lastUpdated: p.last_updated_at, pending: !!p.pending, mobile: p.mobile || "", has_pin: p.has_pin, email: p.email || "" };
  }
  // Speed: a "simple" request (text/plain, no custom headers) skips the browser's extra OPTIONS round trip before every call.
  // The function ignores the content type and reads the JSON body. (No apikey is needed: the function is deployed without JWT checks.)
  function rawCall(body) {
    return fetch(FN, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.error) throw new Error(j.error || "Something went wrong. Please try again."); return j; }); },
        function () { throw new Error("Couldn’t reach the server. Check your connection and try again."); });
  }
  // The start-up screens all ask for the team list; share one answer for 3 seconds. Anything that changes people clears it.
  var teamP = null, teamAt = 0, CHANGES = { signup: 1, approve: 1, reject: 1, setPin: 1, addPerson: 1, removePerson: 1, unlock: 1, lock: 1 };
  function call(body) {
    if (body.action === "team") {
      if (teamP && Date.now() - teamAt < 3000) return teamP;
      teamAt = Date.now(); teamP = rawCall(body); teamP.catch(function () { teamP = null; }); return teamP;
    }
    if (CHANGES[body.action]) teamP = null;
    return rawCall(body);
  }
  // Last-seen data kept on this phone so the page can show something straight away, then refresh quietly.
  var SNAP = "wbm-crew-snap-v1", CSNAP = "wbm-crew-csnap-v1", SNAP_DAYS = 7;
  function snapGet(k) { try { var o = JSON.parse(ls(k) || "null"); return o && Date.now() - o.at < SNAP_DAYS * 86400000 ? o : null; } catch (e) { return null; } }
  function snapPut(k, o) { o.at = Date.now(); try { ls(k, JSON.stringify(o)); } catch (e) {} }
  function as(extra) { var id = (extra && extra.as) || ls(WHO); return Object.assign({ as: id, token: (id && ls(TOK + ":" + id)) || ls(TOK) }, extra); }
  function teamRole(p) { return !!p && (p.role === "admin" || p.role === "manager"); }
  function det() { try { return JSON.parse(ls(DET) || "null") || {}; } catch (e) { return {}; } }
  function cl(extra) { var d = det(); return Object.assign({ client_email: d.email || "", client_phone: d.phone || "", client_name: d.name || "", client_company: d.company || "" }, extra); }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  g.CrewAdapter = {
    isMock: false,
    // PIN (Ken + PA): the typed PIN is sent once to unlock; the function returns a device token that is remembered here.
    pinNeeded: function (p) { return teamRole(p) && !ls(TOK + ":" + p.id); },
    unlock: function (id, pin) { return call({ action: "unlock", as: id, pin: pin }).then(function (r) { ls(TOK, r.token); ls(TOK + ":" + id, r.token); }); },
    lock: function () { var t = ls(TOK); ls(TOK, null); ls(SNAP, null); try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(TOK + ":") === 0) localStorage.removeItem(k); }); } catch (e) {} return call({ action: "lock", token: t }).catch(function () {}); },
    setPin: function (id, pin) { return call(as({ action: "setPin", id: id, pin: pin })); },
    getDetails: function () { var d = det(); return Promise.resolve(d.email ? d : null); },
    saveDetails: function (d) {
      d = { name: String(d.name || "").trim().replace(/\s+/g, " "), company: String(d.company || "").trim().replace(/\s+/g, " "), phone: String(d.phone || "").trim(), email: String(d.email || "").trim().toLowerCase() };
      if (d.name.length < 2) return Promise.reject(new Error("Please enter your name."));
      if (!d.company) return Promise.reject(new Error("Please enter your company name."));
      if (d.phone.replace(/\D/g, "").length < 8) return Promise.reject(new Error("Please enter a valid phone number."));
      if (!EMAIL_RE.test(d.email)) return Promise.reject(new Error("Please enter a valid email address."));
      ls(DET, JSON.stringify(d)); return Promise.resolve(d);
    },
    clearDetails: function () { ls(DET, null); return Promise.resolve(); },
    signup: function (name, mobile, website, email) { return call({ action: "signup", name: name, mobile: mobile, email: email || "", website: website || "" }); },
    approvePerson: function (id) { return call(as({ action: "approve", id: id })); },
    rejectPerson: function (id) { return call(as({ action: "reject", id: id })); },
    // ---- start-up in one go (team page) ----
    // bootAll: one call returns the team, who you are, this month's availability and the bookings. Older server: falls back to 2 steps.
    bootAll: function (from, to) {
      function finish(team, rows, bookings) {
        var id = ls(WHO), t = team.map(toPerson), p = id ? t.filter(function (x) { return x.id === id; })[0] : null;
        if (id && !p) ls(WHO, null);
        // Admin/PA: use THIS person's own remembered device token (each person has one). The shared "current token" may belong to the other PIN user (e.g. Ed),
        // which used to make Ken's name do nothing. No remembered token for this person = show the picker; tapping the name then asks for the PIN.
        if (p && teamRole(p)) { var mine = ls(TOK + ":" + id); if (!mine) p = null; else if (ls(TOK) !== mine) ls(TOK, mine); }
        return { team: t, crew: t.filter(function (x) { return x.role === "crew"; }), user: p || null, rows: rows, bookings: bookings };
      }
      var mapRows = function (rs) { return rs.map(function (x) { return { userId: x.user_id, date: x.date, kind: x.kind, slots: x.slots || [], updatedAt: x.updated_at }; }); };
      return call(as({ action: "boot", from: from, to: to })).then(function (r) {
        return finish(r.team, r.rows ? mapRows(r.rows) : null, r.bookings || null);
      }, function (e) {
        if (!/Unknown action/.test(e.message)) throw e;
        return call({ action: "team" }).then(function (r) {
          var o = finish(r.team, null, null);
          if (!o.user) return o;
          var ids = o.crew.map(function (c) { return c.id; });
          return Promise.all([call(as({ action: "availability", ids: ids, from: from, to: to })), call(as({ action: "bookings" }))]).then(function (x) { o.rows = mapRows(x[0].rows); o.bookings = x[1].bookings; return o; });
        });
      });
    },
    snapClear: function () { ls(SNAP, null); },
    dropToken: function (id) { ls(TOK, null); ls(TOK + ":" + id, null); ls(SNAP, null); },
    snapRead: function () { var o = snapGet(SNAP); return o && o.who === ls(WHO) ? o : null; },
    snapWrite: function (o) { o.who = ls(WHO); if (o.who) snapPut(SNAP, o); },
    // ---- team page ----
    listTeam: function () { return call({ action: "team" }).then(function (r) { return r.team.map(toPerson); }); },
    getSession: function () {
      var id = ls(WHO); if (!id) return Promise.resolve(null);
      return this.listTeam().then(function (t) {
        var p = t.filter(function (x) { return x.id === id; })[0];
        if (!p) ls(WHO, null);
        if (p && teamRole(p) && ls(TOK) !== ls(TOK + ":" + id)) return null;
        return p || null;
      });
    },
    pick: function (id) { ls(WHO, id); ls(SNAP, null); return Promise.resolve(); },
    signOut: function () { ls(WHO, null); ls(SNAP, null); return Promise.resolve(); },
    listCrew: function (opts) {
      if (opts && opts.manage) return call(as({ action: "people" })).then(function (r) { return r.people.map(toPerson); });
      return call({ action: "team" }).then(function (r) { return r.team.filter(function (p) { return p.role === "crew"; }).map(toPerson); });
    },
    getAvailability: function (ids, from, to) {
      return call(as({ action: "availability", ids: ids, from: from, to: to })).then(function (r) {
        return r.rows.map(function (x) { return { userId: x.user_id, date: x.date, kind: x.kind, slots: x.slots || [], updatedAt: x.updated_at }; });
      });
    },
    saveDay: function (userId, date, rec) { return call(as({ action: "saveDay", userId: userId, date: date, rec: rec })); },
    addCrew: function (name, email, role, company, pin) { return call(as({ action: "addPerson", name: name, email: email || "", role: role, company: company || "", pin: pin || undefined })); },
    removeCrew: function (id) { return call(as({ action: "removePerson", id: id })); },
    listBookings: function () { return call(as({ action: "bookings" })).then(function (r) { return r.bookings; }); },
    saveWeekly: function (pattern, weeks, overwrite) { return call(as({ action: "saveWeekly", pattern: pattern, weeks: weeks, overwrite: !!overwrite })); },
    calLink: function (scope, reset) { return call(as({ action: "calLink", scope: scope, reset: !!reset })); },
    confirmBooking: function (id, crewId) { return call(as({ action: "confirm", bookingId: id, crewId: crewId })); },
    declineBooking: function (id, reason) { return call(as({ action: "decline", bookingId: id, reason: reason || "" })); },
    getSettings: function () { return call(as({ action: "getSettings" })).then(function (r) { return r.travel; }); },
    saveSettings: function (travel) { return call(as({ action: "saveSettings", travel: travel })).then(function (r) { return r.travel; }); },
    // ---- client page (/crew/book/) ----
    clientCompanies: function () { return call({ action: "companies" }).then(function (r) { return r.clients.map(function (c) { return { id: c.id, name: c.name, company: c.company || c.name }; }); }); },
    getClient: function () {
      var id = ls(CLI); if (!id) return Promise.resolve(null);
      return this.clientCompanies().then(function (l) { var c = l.filter(function (x) { return x.id === id; })[0]; if (!c) ls(CLI, null); return c || null; });
    },
    setClient: function (id) { ls(CLI, id); return Promise.resolve(); },
    clearClient: function () { ls(CLI, null); return Promise.resolve(); },
    clientOverview: function (from, to) { return call(cl({ action: "overview", from: from, to: to })).then(function (r) { if (r.min_notice_hours != null) g.CrewAdapter.minNoticeHours = r.min_notice_hours; return r.days; }); },
    // One call for the client page start-up: free days (next 90 days), notice rule and this person's own requests.
    clientBoot: function () {
      var email = (det().email || "").toLowerCase();
      function save(o) { if (email) snapPut(CSNAP, { email: email, days: o.days, mine: o.mine, notice: o.notice }); return o; }
      return call(cl({ action: "cboot" })).then(function (r) {
        if (r.min_notice_hours != null) g.CrewAdapter.minNoticeHours = r.min_notice_hours;
        return save({ days: r.days, mine: r.bookings || [], notice: r.min_notice_hours });
      }, function (e) {
        if (!/Unknown action/.test(e.message)) throw e;
        var f = new Date().toISOString().slice(0, 10), self = g.CrewAdapter;
        function plus(d, n) { var x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
        return Promise.all([self.clientOverview(plus(f, 1), plus(f, 91)), self.clientMine()]).then(function (x) { return save({ days: x[0], mine: x[1], notice: self.minNoticeHours }); });
      });
    },
    csnapRead: function (email) { var o = snapGet(CSNAP); return o && o.email === String(email || "").toLowerCase() ? o : null; },
    clientSlots: function (q) { return call(cl({ action: "slots", date: q.date, length_min: q.length_min, address: q.address })); },
    clientRequest: function (f) { return call(cl(Object.assign({ action: "request" }, f))); },
    clientMine: function () { return call(cl({ action: "mine" })).then(function (r) { return r.bookings; }); }
  };
})(window);
