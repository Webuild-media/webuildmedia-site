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
  function call(body) {
    return fetch(FN, { method: "POST", headers: { "Content-Type": "application/json", "apikey": cfg.anonKey || "" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.error) throw new Error(j.error || "Something went wrong. Please try again."); return j; }); },
        function () { throw new Error("Couldn’t reach the server. Check your connection and try again."); });
  }
  function as(extra) { return Object.assign({ as: ls(WHO), token: ls(TOK) }, extra); }
  function teamRole(p) { return !!p && (p.role === "admin" || p.role === "manager"); }
  function det() { try { return JSON.parse(ls(DET) || "null") || {}; } catch (e) { return {}; } }
  function cl(extra) { var d = det(); return Object.assign({ client_email: d.email || "", client_phone: d.phone || "", client_name: d.name || "", client_company: d.company || "" }, extra); }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  g.CrewAdapter = {
    isMock: false,
    // PIN (Ken + PA): the typed PIN is sent once to unlock; the function returns a device token that is remembered here.
    pinNeeded: function (p) { return teamRole(p) && !ls(TOK + ":" + p.id); },
    unlock: function (id, pin) { return call({ action: "unlock", as: id, pin: pin }).then(function (r) { ls(TOK, r.token); ls(TOK + ":" + id, r.token); }); },
    lock: function () { var t = ls(TOK); ls(TOK, null); try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(TOK + ":") === 0) localStorage.removeItem(k); }); } catch (e) {} return call({ action: "lock", token: t }).catch(function () {}); },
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
    pick: function (id) { ls(WHO, id); return Promise.resolve(); },
    signOut: function () { ls(WHO, null); return Promise.resolve(); },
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
    clientSlots: function (q) { return call(cl({ action: "slots", date: q.date, length_min: q.length_min, address: q.address })); },
    clientRequest: function (f) { return call(cl(Object.assign({ action: "request" }, f))); },
    clientMine: function () { return call(cl({ action: "mine" })).then(function (r) { return r.bookings; }); }
  };
})(window);
