// MOCK-ONLY data adapter (localStorage). The real build swaps this file for a Supabase adapter
// exposing the same functions. Dates are 'YYYY-MM-DD' (Melbourne calendar days); times are minutes from midnight.
// Day record: { userId, date, kind: 'hours'|'allday'|'na', slots: [{start,end}], updatedAt }  (no record = blank = not free)
(function (g) {
  var KEY = "wbm-crew-mock-v1";
  var CREW = [
    { id: "ken", name: "Ken", role: "admin", colour: "#1c1e22" },
    { id: "rico", name: "Rico", role: "crew", colour: "#f26b1d", soft: "#fde7d8", deep: "#c8500c" },
    { id: "marko", name: "Marko", role: "crew", colour: "#2f6fe4", soft: "#dfe9fb", deep: "#1f4fb0" }
  ];
  function t(a, b) { return { start: a * 60, end: b * 60 }; }
  var RICO = { 4:[[8,16]],5:"a",6:[[7,13]],8:[[9,15]],11:[[7,13]],12:"n",13:[[10,14]],14:[[7,13]],15:"a",18:[[7,10],[14,17]],19:"a",20:[[8,12]],22:"n",25:[[12,17]],27:"a",28:[[7,13]],29:[[9,13]] };
  var MARKO = { 4:[[7,11]],5:[[9,15]],7:"a",8:"n",11:"a",12:[[13,17]],13:[[7,13]],14:"a",15:[[8,12]],18:"n",19:[[7,15]],21:"a",22:[[10,16]],25:"a",26:[[7,11]],27:[[13,17]],28:[[8,16]] };
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function seed() {
    var rows = [], now = Date.now();
    [[2026, 12], [2027, 1], [2027, 2]].forEach(function (ym) {
      [["rico", RICO, 1], ["marko", MARKO, 20]].forEach(function (p) {
        var upd = new Date(now - p[2] * 86400000).toISOString();
        Object.keys(p[1]).forEach(function (d) {
          var v = p[1][d];
          rows.push({
            userId: p[0], date: ym[0] + "-" + pad(ym[1]) + "-" + pad(+d), updatedAt: upd,
            kind: v === "a" ? "allday" : v === "n" ? "na" : "hours",
            slots: Array.isArray(v) ? v.map(function (s) { return t(s[0], s[1]); }) : []
          });
        });
      });
    });
    return { session: null, rows: rows };
  }
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s) return s; } catch (e) {} var s2 = seed(); save(s2); return s2; }
  function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  var wait = function (v) { return Promise.resolve(v); };

  g.CrewAdapter = {
    isMock: true,
    getSession: function () { var s = load().session; return wait(s ? CREW.filter(function (c) { return c.id === s; })[0] : null); },
    signInMock: function (id) { var s = load(); s.session = id; save(s); return wait(); },
    signOut: function () { var s = load(); s.session = null; save(s); return wait(); },
    resetMock: function () { save(seed()); return wait(); },
    listCrew: function () {
      var s = load();
      return wait(CREW.filter(function (c) { return c.role === "crew"; }).map(function (c) {
        var u = s.rows.filter(function (r) { return r.userId === c.id; }).map(function (r) { return r.updatedAt; }).sort().pop();
        return Object.assign({}, c, { lastUpdated: u || null });
      }));
    },
    // Crew call this with their own id only; the real backend enforces that with row-level security.
    getAvailability: function (userIds, from, to) {
      return wait(load().rows.filter(function (r) { return userIds.indexOf(r.userId) > -1 && r.date >= from && r.date <= to; }));
    },
    saveDay: function (userId, date, rec) {
      var s = load();
      s.rows = s.rows.filter(function (r) { return !(r.userId === userId && r.date === date); });
      if (rec) s.rows.push({ userId: userId, date: date, kind: rec.kind, slots: rec.slots, updatedAt: new Date().toISOString() });
      save(s); return wait();
    }
  };
})(window);

// ---- v1 additions: crew list kept in storage (add/remove), so the admin screen works in the mock ----
(function (g) {
  var A = g.CrewAdapter, KEY = "wbm-crew-mock-v1";
  var SEED_PEOPLE = [
    { id: "ken", name: "Ken", email: "ken@webuildmedia.com.au", role: "admin", colour: "#1c1e22", active: true },
    { id: "rico", name: "Rico", email: "rico@example.com", role: "crew", colour: "#f26b1d", soft: "#fde7d8", deep: "#c8500c", active: true },
    { id: "marko", name: "Marko", email: "marko@example.com", role: "crew", colour: "#2f6fe4", soft: "#dfe9fb", deep: "#1f4fb0", active: true },
    { id: "pa", name: "PA", email: "pa@example.com", role: "manager", colour: "#6b6f76", soft: "#ececee", deep: "#3d4046", active: true },
    { id: "hartley", name: "Jo Hartley", email: "jo@hartleyhomes.example", role: "client", company: "Hartley Homes", colour: "#8b5cf6", active: true },
    { id: "apex", name: "Sam Nguyen", email: "sam@apexconstructions.example", role: "client", company: "Apex Constructions", colour: "#0d9488", active: true }
  ];
  var PALETTE = [
    { colour: "#2e9e5b", soft: "#dcf3e4", deep: "#1c6b3d" },
    { colour: "#8b5cf6", soft: "#ece5fd", deep: "#5b35b0" },
    { colour: "#d6336c", soft: "#fbdde8", deep: "#9b1c4b" },
    { colour: "#0d9488", soft: "#d5f2ee", deep: "#0a665e" }
  ];
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s) { if (!s.people) s.people = JSON.parse(JSON.stringify(SEED_PEOPLE)); return s; } } catch (e) {} return null; }
  function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function people() { var s = load(); if (!s) { A.resetMock(); s = load(); } return s; }
  function find(s, id) { return s.people.filter(function (p) { return p.id === id; })[0]; }

  var oldReset = A.resetMock;
  A.resetMock = function () { var r = oldReset(); var s = load() || { session: null, rows: [] }; s.people = JSON.parse(JSON.stringify(SEED_PEOPLE)); save(s); return Promise.resolve(r); };

  // Long-lived session: the real adapter keeps the Supabase session in localStorage and refreshes it automatically.
  // A removed (inactive) user gets no session, which mirrors RLS denying inactive users.
  A.getSession = function () {
    var s = people(), p = s.session ? find(s, s.session) : null;
    if (p && !p.active) { s.session = null; save(s); return Promise.resolve({ blocked: true }); }
    return Promise.resolve(p || null);
  };

  function withUpdated(s, list) {
    return list.map(function (c) {
      var u = s.rows.filter(function (r) { return r.userId === c.id; }).map(function (r) { return r.updatedAt; }).sort().pop();
      return Object.assign({}, c, { lastUpdated: u || null });
    });
  }
  A.listCrew = function (opts) {
    var s = people(), all = s.people.filter(function (p) { return p.role === "crew"; });
    if (!(opts && opts.includeInactive)) all = all.filter(function (p) { return p.active; });
    return Promise.resolve(withUpdated(s, all));
  };
  // Real build: calls the crew-admin Edge Function (action 'invite'), which invites the email and creates the profile.
  function me() { var s = people(); return s.session ? find(s, s.session) : null; }
  // Managers may only add / restore CREW. Only the admin can add or restore a manager (mirrors crew-admin v3).
  A.addCrew = function (name, email, role, company) {
    var caller = me(), want = role === "manager" || role === "client" ? role : "crew";
    company = String(company || "").trim();
    if (want === "manager" && (!caller || caller.role !== "admin")) return Promise.reject(new Error("Only Ken can make someone a manager."));
    var s = people(); name = String(name || "").trim(); email = String(email || "").trim().toLowerCase();
    if (!name) return Promise.reject(new Error("Please enter a name."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error("Please enter a valid email address."));
    if (want === "client" && !company) return Promise.reject(new Error("Please enter the client’s company."));
    var same = s.people.filter(function (p) { return p.email === email; })[0];
    if (same && same.role === "admin") return Promise.reject(new Error("That is Ken’s admin account."));
    if (same && same.active) return Promise.reject(new Error("Someone with that email is already on the list."));
    if (same) {
      if (same.role === "manager" && (!caller || caller.role !== "admin")) return Promise.reject(new Error("Only Ken can add a manager back."));
      same.active = true; same.name = name; same.role = want; same.company = want === "client" ? company : undefined; save(s); return Promise.resolve(Object.assign({}, same, { restored: true }));
    }
    var c = PALETTE[s.people.filter(function (p) { return p.role === "crew"; }).length % PALETTE.length];
    var p = { id: "u" + Date.now().toString(36), name: name, email: email, role: want, company: want === "client" ? company : undefined, colour: c.colour, soft: c.soft, deep: c.deep, active: true, invitedAt: new Date().toISOString() };
    s.people.push(p); save(s);
    return Promise.resolve(Object.assign({}, p));
  };
  // Soft remove: active=false, past availability kept but hidden. Real build: Edge Function also bans the auth user.
  A.removeCrew = function (id) {
    var s = people(), p = find(s, id);
    var caller = me();
    if (!p || !p.active) return Promise.reject(new Error("Person not found."));
    if (p.role === "admin") return Promise.reject(new Error("Ken’s admin account can’t be removed."));
    if (caller && p.id === caller.id) return Promise.reject(new Error("You can’t remove yourself."));
    if (p.role === "manager" && (!caller || caller.role !== "admin")) return Promise.reject(new Error("Only Ken can remove a manager."));
    p.active = false; if (s.session === id) s.session = null; save(s);
    return Promise.resolve();
  };
})(window);

// ---- v1.1: Manage crew lists crew + managers + the admin (calendar still uses crew only) ----
(function (g) {
  var A = g.CrewAdapter;
  var base = A.listCrew;
  A.listCrew = function (opts) {
    if (!(opts && opts.manage)) return base(opts);
    var s = JSON.parse(localStorage.getItem("wbm-crew-mock-v1") || "null");
    if (!s) { A.resetMock(); s = JSON.parse(localStorage.getItem("wbm-crew-mock-v1")); }
    var order = { admin: 0, manager: 1, crew: 2, client: 3 };
    var all = s.people.slice().sort(function (a, b) { return order[a.role] - order[b.role]; });
    if (!opts.includeInactive) all = all.filter(function (p) { return p.active; });
    return Promise.resolve(all.map(function (c) {
      var u = s.rows.filter(function (r) { return r.userId === c.id; }).map(function (r) { return r.updatedAt; }).sort().pop();
      return Object.assign({}, c, { lastUpdated: u || null });
    }));
  };
})(window);

// ---- v1.2: client role, booking requests, travel settings (mock). Same behaviour as the crew-client / crew-admin Edge Functions. ----
// Uses booklogic.js (CrewBook), the same file the real functions use.
(function (g) {
  var A = g.CrewAdapter, KEY = "wbm-crew-mock-v1", B = g.CrewBook;
  function rd() { return JSON.parse(localStorage.getItem(KEY) || "null"); }
  function wr(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function iso(daysAgo) { return new Date(Date.now() - daysAgo * 86400000).toISOString(); }
  var TRAVEL = { bases: [{ name: "Craigieburn VIC 3064", lat: -37.5995, lng: 144.9442 }, { name: "Melbourne CBD VIC 3000", lat: -37.8136, lng: 144.9631 }], flat_minutes: 60, factor: 1.4, speed_kmh: 45, buffer_min: 10, geocode: true };
  // Mock stand-in for the free OpenStreetMap lookup the real function uses: a few Melbourne suburbs.
  var SUBURBS = { "craigieburn": [-37.5995, 144.9442], "melbourne": [-37.8136, 144.9631], "brunswick": [-37.7667, 144.9603], "richmond": [-37.823, 144.998], "footscray": [-37.8, 144.9],
    "preston": [-37.739, 145.001], "hawthorn": [-37.822, 145.036], "werribee": [-37.9, 144.66], "epping": [-37.65, 145.02], "sunbury": [-37.579, 144.726], "doncaster": [-37.785, 145.125],
    "box hill": [-37.819, 145.121], "frankston": [-38.144, 145.123], "pakenham": [-38.07, 145.485], "point cook": [-37.914, 144.752], "williamstown": [-37.857, 144.897],
    "st kilda": [-37.867, 144.981], "essendon": [-37.751, 144.915], "mickleham": [-37.533, 144.886], "wollert": [-37.613, 145.023] };
  function geo(addr) {
    var a = String(addr || "").toLowerCase(), best = null;
    Object.keys(SUBURBS).forEach(function (k) { if (a.indexOf(k) >= 0 && (!best || k.length > best.length)) best = k; });
    return best ? { lat: SUBURBS[best][0], lng: SUBURBS[best][1], suburb: best.replace(/\b\w/g, function (c) { return c.toUpperCase(); }) } : null;
  }
  function seedBookings() {
    function bk(o) { return Object.assign({ travel_min: 30, induction_notes: "", access_notes: "", notes: "", crew_id: null, decline_reason: null, decided_at: null }, o); }
    return [
      bk({ id: "b1", status: "confirmed", date: "2026-12-15", start_min: 540, length_min: 120, travel_min: 30, shoot_type: "Progress update", site_address: "14 Glenlyon Rd, Brunswick VIC 3056", suburb: "Brunswick", client_id: "hartley", client_name: "Jo Hartley", client_company: "Hartley Homes", contact_name: "Dean (site manager)", contact_phone: "0412 555 019", induction_notes: "White card + hi-vis", access_notes: "Park on Glenlyon Rd", crew_id: "rico", created_at: iso(6), decided_at: iso(5) }),
      bk({ id: "b2", status: "pending", date: "2026-12-18", start_min: 870, length_min: 90, travel_min: 20, shoot_type: "Client testimonial", site_address: "52 Church St, Richmond VIC 3121", suburb: "Richmond", client_id: "hartley", client_name: "Jo Hartley", client_company: "Hartley Homes", contact_name: "Jo Hartley", contact_phone: "0411 555 201", notes: "Owner interview on the finished kitchen", created_at: iso(1) }),
      bk({ id: "b3", status: "declined", date: "2026-12-12", start_min: 600, length_min: 60, travel_min: 30, shoot_type: "Social reels", site_address: "3 Park Ln, Preston VIC 3072", suburb: "Preston", client_id: "hartley", client_name: "Jo Hartley", client_company: "Hartley Homes", contact_name: "Jo Hartley", contact_phone: "0411 555 201", decline_reason: "Crew are booked on another job that day. Try the following week.", created_at: iso(4), decided_at: iso(3) }),
      bk({ id: "b4", status: "pending", date: "2027-01-14", start_min: 540, length_min: 180, travel_min: 30, shoot_type: "Completion / handover", site_address: "8 Cooper St, Epping VIC 3076", suburb: "Epping", client_id: "apex", client_name: "Sam Nguyen", client_company: "Apex Constructions", contact_name: "Sam Nguyen", contact_phone: "0422 555 330", induction_notes: "Site induction on arrival, steel caps", access_notes: "Gate code 4471, park inside the fence", notes: "Handover is the next day. Need drone shots of the street frontage.", created_at: iso(0.2) }),
      bk({ id: "b5", status: "confirmed", date: "2027-01-13", start_min: 480, length_min: 180, travel_min: 30, shoot_type: "Drone", site_address: "27 Ferry Rd, Williamstown VIC 3016", suburb: "Williamstown", client_id: "hartley", client_name: "Jo Hartley", client_company: "Hartley Homes", contact_name: "Dean (site manager)", contact_phone: "0412 555 019", crew_id: "marko", created_at: iso(8), decided_at: iso(7) })
    ];
  }
  function ens() {
    var s = rd(); if (!s) { A.resetMock(); s = rd(); }
    if (!s.bookings) s.bookings = seedBookings();
    if (!s.settings) s.settings = { travel: JSON.parse(JSON.stringify(TRAVEL)) };
    wr(s); return s;
  }
  var oldReset = A.resetMock;
  A.resetMock = function () { var r = oldReset(); var s = rd(); if (s) { delete s.bookings; delete s.settings; wr(s); } ens(); return Promise.resolve(r); };

  function who(s) { return s.session ? s.people.filter(function (p) { return p.id === s.session; })[0] : null; }
  function ivsOf(r) { return !r || r.kind === "na" ? [] : r.kind === "allday" ? [[360, 1260]] : r.slots.map(function (x) { return [x.start, x.end]; }); }
  function crewDay(s, date) {
    return s.people.filter(function (p) { return p.role === "crew" && p.active; }).map(function (c) {
      var ivs = []; s.rows.filter(function (r) { return r.userId === c.id && r.date === date; }).forEach(function (r) { ivs = ivs.concat(ivsOf(r)); });
      return { id: c.id, ivs: ivs };
    });
  }
  function free(s, date) { return B.applyBookings(crewDay(s, date), s.bookings.filter(function (b) { return b.date === date; })); }
  function tomorrow() {
    var t = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(new Date()), d = new Date(t + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10);
  }
  function needClient(s) { var p = s.client ? s.people.filter(function (x) { return x.id === s.client; })[0] : null; if (!p || p.role !== "client" || !p.active) throw new Error("This area is for clients."); return p; }
  function needViewer(s) { var p = who(s); if (!p || !p.active || (p.role !== "admin" && p.role !== "manager")) throw new Error("Only Ken or a manager can do that."); return p; }
  function rej(f) { try { return Promise.resolve(f()); } catch (e) { return Promise.reject(e); } }
  function sorted(l) { return l.slice().sort(function (a, b) { return a.date.localeCompare(b.date) || a.start_min - b.start_min; }); }

  A.listBookings = function () { return rej(function () { var s = ens(); var tm = who(s); if (!tm || !tm.active || tm.role === "client") throw new Error("Please pick your name first."); return JSON.parse(JSON.stringify(sorted(s.bookings))); }); };
  A.confirmBooking = function (id, crewId) {
    return rej(function () {
      var s = ens(), me = needViewer(s), bk = s.bookings.filter(function (b) { return b.id === id; })[0];
      if (!bk || bk.status !== "pending") throw new Error("That request is no longer pending.");
      var fr = B.applyBookings(crewDay(s, bk.date), s.bookings.filter(function (b) { return b.date === bk.date; }), bk.id);
      if (B.assignable(fr, bk).indexOf(crewId) < 0) throw new Error("That crew member isn’t free for the whole time (including travel). Pick someone else.");
      bk.status = "confirmed"; bk.crew_id = crewId; bk.decided_at = new Date().toISOString(); wr(s);
    });
  };
  A.declineBooking = function (id, reason) {
    return rej(function () {
      var s = ens(); needViewer(s); var bk = s.bookings.filter(function (b) { return b.id === id; })[0];
      if (!bk || bk.status !== "pending") throw new Error("That request is no longer pending.");
      bk.status = "declined"; bk.decline_reason = String(reason || "").trim() || null; bk.decided_at = new Date().toISOString(); wr(s);
    });
  };
  A.getSettings = function () { return rej(function () { var s = ens(); needViewer(s); return JSON.parse(JSON.stringify(s.settings.travel)); }); };
  A.saveSettings = function (t) {
    return rej(function () {
      var s = ens(), me = needViewer(s); if (me.role !== "admin") throw new Error("Only Ken can change settings.");
      var prev = s.settings.travel, bases = [];
      (t.bases || []).forEach(function (b) {
        var nm = String(b.name || "").trim(); if (!nm) return;
        var known = prev.bases.filter(function (x) { return x.name === nm; })[0];
        if (known) { bases.push(known); return; }
        var g2 = geo(nm); if (!g2) throw new Error("Couldn’t find “" + nm + "”. Try suburb, state and postcode, e.g. “Craigieburn VIC 3064”.");
        bases.push({ name: nm, lat: g2.lat, lng: g2.lng });
      });
      function num(v, d, lo, hi) { var x = +v; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; }
      s.settings.travel = { bases: bases, flat_minutes: num(t.flat_minutes, 60, 15, 180), factor: num(t.factor, 1.4, 1, 2.5), speed_kmh: num(t.speed_kmh, 45, 20, 90), buffer_min: num(t.buffer_min, 10, 0, 60), geocode: t.geocode !== false };
      wr(s); return s.settings.travel;
    });
  };
  A.clientOverview = function (from, to) {
    return rej(function () {
      var s = ens(); var t = tomorrow(), out = [], dates = {};
      s.rows.forEach(function (r) { if (r.date >= (from > t ? from : t) && r.date <= to) dates[r.date] = 1; });
      Object.keys(dates).sort().forEach(function (d) {
        var w = B.windows(free(s, d)).filter(function (x) { return x[1] - x[0] >= 60; }).map(function (x) { return { start: x[0], end: x[1] }; });
        if (w.length) out.push({ date: d, windows: w });
      });
      return out;
    });
  };
  function travel(s, address) { var c = s.settings.travel, g2 = c.geocode === false ? null : geo(address); return { t: B.travelFor(g2, c), suburb: g2 ? g2.suburb : B.suburbOf(address) }; }
  A.clientSlots = function (q) {
    return rej(function () {
      var s = ens();
      if (!q.date || q.date < tomorrow()) throw new Error("Pick a date from tomorrow onwards.");
      if (!(q.length_min >= 30)) throw new Error("Pick a shoot length.");
      if (String(q.address || "").trim().length < 8) throw new Error("Enter the full site address (street, suburb, postcode).");
      var tr = travel(s, q.address).t;
      return { travel_min: tr.minutes, mode: tr.mode, starts: B.startOptions(free(s, q.date), q.length_min, tr.minutes) };
    });
  };
  var TYPES = ["Progress update", "Completion / handover", "Client testimonial", "Drone", "Social reels", "Other"];
  A.clientRequest = function (f) {
    return rej(function () {
      var s = ens(), me = needClient(s);
      if (f.terms_accepted !== true || f.terms_version !== "2026-12-10") throw new Error("Please read and agree to the booking terms before sending your request.");
      if (TYPES.indexOf(f.shoot_type) < 0) throw new Error("Pick a shoot type.");
      if (!String(f.contact_name || "").trim() || String(f.contact_phone || "").replace(/\D/g, "").length < 8) throw new Error("Enter the on-site contact’s name and phone.");
      if (String(f.site_address || "").trim().length < 8) throw new Error("Enter the full site address.");
      if (s.bookings.filter(function (b) { return b.client_id === me.id && b.status === "pending"; }).length >= 5) throw new Error("You already have several requests waiting. We’ll confirm those first.");
      var tr = travel(s, f.site_address);
      if (B.startOptions(free(s, f.date), +f.length_min, tr.t.minutes).indexOf(+f.start_min) < 0) throw new Error("That time was just taken. Please pick another start time.");
      var bk = { id: "b" + Date.now().toString(36), status: "pending", date: f.date, start_min: +f.start_min, length_min: +f.length_min, travel_min: tr.t.minutes, shoot_type: f.shoot_type, site_address: String(f.site_address).trim(), suburb: tr.suburb,
        client_id: me.id, client_name: me.name, client_company: me.company || "", contact_name: String(f.contact_name).trim(), contact_phone: String(f.contact_phone).trim(),
        induction_notes: f.induction_notes || "", access_notes: f.access_notes || "", notes: f.notes || "", crew_id: null, decline_reason: null, created_at: new Date().toISOString(), decided_at: null, terms_version: "2026-12-10", terms_accepted_at: new Date().toISOString() };
      s.bookings.push(bk); wr(s); return { ok: true, id: bk.id };
    });
  };
  A.clientMine = function () {
    return rej(function () {
      var s = ens(), me = needClient(s);
      return sorted(s.bookings.filter(function (b) { return b.client_id === me.id; })).reverse().map(function (b) { var o = Object.assign({}, b); delete o.crew_id; return o; });
    });
  };
})(window);

// ---- v2.0 OPEN MODE (no login): picker for the team page, company picker for /crew/book/. Mirrors the crew-open Edge Function. ----
(function (g) {
  var A = g.CrewAdapter, KEY = "wbm-crew-mock-v1";
  function rd() { return JSON.parse(localStorage.getItem(KEY) || "null"); }
  function wr(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function st() { var s = rd(); if (!s) { A.resetMock(); s = rd(); } return s; }
  function mapP(s, c) { var u = s.rows.filter(function (r) { return r.userId === c.id; }).map(function (r) { return r.updatedAt; }).sort().pop(); return Object.assign({}, c, { lastUpdated: u || null }); }
  var order = { admin: 0, manager: 1, crew: 2 };
  A.listTeam = function () {
    var s = st();
    return Promise.resolve(s.people.filter(function (p) { return p.active && order[p.role] !== undefined; }).sort(function (a, b) { return order[a.role] - order[b.role] || a.name.localeCompare(b.name); }).map(function (c) { return mapP(s, c); }));
  };
  A.getSession = function () {
    var s = st(), p = s.session ? s.people.filter(function (x) { return x.id === s.session; })[0] : null;
    if (p && (!p.active || order[p.role] === undefined)) { s.session = null; wr(s); p = null; }
    return Promise.resolve(p ? mapP(s, p) : null);
  };
  A.pick = function (id) { var s = st(); s.session = id; wr(s); return Promise.resolve(); };
  A.clientCompanies = function () {
    var s = st();
    return Promise.resolve(s.people.filter(function (p) { return p.role === "client" && p.active; }).map(function (p) { return { id: p.id, name: p.name, company: p.company || p.name }; }).sort(function (a, b) { return a.company.localeCompare(b.company); }));
  };
  A.getClient = function () { var s = st(), p = s.client ? s.people.filter(function (x) { return x.id === s.client && x.active && x.role === "client"; })[0] : null; return Promise.resolve(p ? { id: p.id, name: p.name, company: p.company || p.name } : null); };
  A.setClient = function (id) { var s = st(); s.client = id; wr(s); return Promise.resolve(); };
  A.clearClient = function () { var s = st(); s.client = null; wr(s); return Promise.resolve(); };
  var oldAdd = A.addCrew;
  A.addCrew = function (name, email, role, company) {
    var s = st(); name = String(name || "").trim();
    if (!name) return Promise.reject(new Error("Please enter a name."));
    var same = s.people.filter(function (p) { return p.name.toLowerCase() === name.toLowerCase() && (role !== "client" || (p.company || "").toLowerCase() === String(company || "").trim().toLowerCase()); })[0];
    if (same && same.active && same.role !== "admin") return Promise.reject(new Error("Someone with that name is already on the list."));
    email = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return Promise.reject(new Error("Please enter a valid email address."));
    var dup = s.people.filter(function (p) { return (p.email || "").toLowerCase() === email && p !== same; })[0];
    if (dup) return Promise.reject(new Error("That email address is already on the list or waiting for approval."));
    return oldAdd(name, email, role, company);
  };
})(window);

// ---- v2.1 OPEN MODE: PIN for Ken + PA, "I'm new, add me" pending crew. Mirrors the crew-open Edge Function (mock only: PINs are kept in plain text in localStorage here, hashed in the real backend). ----
(function (g) {
  var A = g.CrewAdapter, KEY = "wbm-crew-mock-v1", TOK = "wbm-crew-pin-token", MAX_WRONG = 5, LOCK_MS = 15 * 60000;
  function rd() { return JSON.parse(localStorage.getItem(KEY) || "null"); }
  function wr(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function st() { var s = rd(); if (!s) { A.resetMock(); s = rd(); } if (!s.pins) s.pins = { ken: "1234", pa: "5678" }; if (!s.pinFails) s.pinFails = {}; if (!s.tokens) s.tokens = []; return s; }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  var isPin = function (p) { return /^\d{4}$/.test(String(p || "")); };
  var teamRole = { admin: 1, manager: 1 };
  function find(s, id) { return s.people.filter(function (p) { return p.id === id; })[0]; }
  function rej(m) { return Promise.reject(new Error(m)); }
  function checkPin(s, p, pin) {
    var f = s.pinFails[p.id] || { n: 0, until: 0 };
    if (f.until > Date.now()) return "Too many wrong tries. Try again in " + Math.ceil((f.until - Date.now()) / 60000) + " min.";
    if (!s.pins[p.id]) return p.role === "admin" ? "Ken’s PIN isn’t set up yet." : "No PIN set yet. Ask Ken to set one in the Team tab.";
    if (!isPin(pin) || String(pin) !== s.pins[p.id]) {
      f.n++;
      if (f.n >= MAX_WRONG) { f.n = 0; f.until = Date.now() + LOCK_MS; s.pinFails[p.id] = f; wr(s); return "Too many wrong tries. Try again in 15 min."; }
      s.pinFails[p.id] = f; wr(s);
      return "Wrong PIN. " + (MAX_WRONG - f.n) + (MAX_WRONG - f.n === 1 ? " try" : " tries") + " left.";
    }
    s.pinFails[p.id] = { n: 0, until: 0 }; wr(s); return null;
  }
  function unlocked(s, p) { var t = ls(TOK); return !!t && s.tokens.some(function (x) { return x.t === t && x.u === p.id; }); }
  function gate(p) { // returns error message if this person needs a PIN and hasn't unlocked on this device
    if (!p || !teamRole[p.role]) return null;
    return unlocked(st(), p) ? null : "Please enter your PIN.";
  }
  function withPin(list) { var s = st(); return list.map(function (p) { return teamRole[p.role] ? Object.assign({}, p, { has_pin: !!s.pins[p.id] }) : p; }); }

  A.pinNeeded = function (p) { return !!p && !!teamRole[p.role] && !unlocked(st(), p); };
  A.unlock = function (id, pin) {
    var s = st(), p = find(s, id);
    if (!p || !p.active || !teamRole[p.role]) return rej("This person doesn’t use a PIN.");
    var e = checkPin(s, p, pin); if (e) return rej(e);
    var t = "t" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    s.tokens.push({ t: t, u: id }); wr(s); ls(TOK, t); return Promise.resolve();
  };
  A.lock = function () { var s = st(), t = ls(TOK); s.tokens = s.tokens.filter(function (x) { return x.t !== t; }); wr(s); ls(TOK, null); return Promise.resolve(); };
  A.setPin = function (id, pin) {
    var s = st(), me = s.session ? find(s, s.session) : null, p = find(s, id), e = gate(me);
    if (!me || me.role !== "admin") return rej("Only Ken can set PINs.");
    if (e) return rej(e);
    if (!p || !p.active || !teamRole[p.role]) return rej("PINs are only for Ken and the PA.");
    if (!isPin(pin)) return rej("The PIN must be exactly 4 digits.");
    s.pins[id] = String(pin); s.tokens = s.tokens.filter(function (x) { return x.u !== id; }); wr(s); return Promise.resolve();
  };
  A.signup = function (name, mobile, website) {
    var s = st(); name = String(name || "").trim().replace(/\s+/g, " "); mobile = String(mobile || "").trim();
    var digits = mobile.replace(/\D/g, "");
    if (website) return Promise.resolve({ ok: true });
    if (name.length < 2 || !/^[\p{L}][\p{L} '\-.]*$/u.test(name)) return rej("Please enter your name.");
    if (s.people.filter(function (p) { return p.pending && !p.active; }).length >= 10) return rej("Too many requests are waiting for approval. Please contact Ken directly.");
    var same = s.people.filter(function (p) { return p.role !== "client" && p.name.toLowerCase() === name.toLowerCase(); })[0];
    if (same && (same.active || same.pending)) return rej(same.pending ? "You’ve already asked to join. Ken or the PA will approve you soon." : "That name is already on the list. Go back and tap it.");
    s.people.push({ id: "n" + Date.now().toString(36), name: name, mobile: mobile, role: "crew", colour: "#2e9e5b", soft: "#dcf3e4", deep: "#1c6b3d", active: false, pending: true });
    wr(s); return Promise.resolve({ ok: true });
  };
  function decide(id, approve) {
    var s = st(), me = s.session ? find(s, s.session) : null, p = find(s, id), e = gate(me);
    if (!me || !teamRole[me.role]) return rej("Only Ken or a manager can do that.");
    if (e) return rej(e);
    if (!p || !p.pending || p.active || p.role !== "crew") return rej("That request is no longer waiting.");
    if (approve) { p.active = true; p.pending = false; } else s.people = s.people.filter(function (x) { return x.id !== id; });
    wr(s); return Promise.resolve();
  }
  A.approvePerson = function (id) { return decide(id, true); };
  A.rejectPerson = function (id) { return decide(id, false); };

  // PIN gate on every admin/manager call
  ["listBookings", "confirmBooking", "declineBooking", "getSettings", "saveSettings", "removeCrew"].forEach(function (k) {
    var orig = A[k];
    A[k] = function () { var s = st(), me = s.session ? find(s, s.session) : null, e = gate(me); if (e) return rej(e); return orig.apply(A, arguments); };
  });
  var origList = A.listCrew;
  A.listCrew = function (opts) {
    if (opts && opts.manage) { var s = st(), me = s.session ? find(s, s.session) : null, e = gate(me); if (e) return rej(e); }
    return origList.apply(A, arguments).then(withPin);
  };
  var origTeam = A.listTeam;
  A.listTeam = function () { return origTeam.apply(A, arguments).then(withPin); };
  var origAdd = A.addCrew;
  A.addCrew = function (name, email, role, company, pin) {
    var s = st(), me = s.session ? find(s, s.session) : null, e = gate(me);
    if (e) return rej(e);
    if (role === "manager") {
      if (!me || me.role !== "admin") return rej("Only Ken can make someone a manager.");
      var existing = s.people.filter(function (p) { return p.role === "manager" && p.name.toLowerCase() === String(name || "").trim().toLowerCase(); })[0];
      if (!pin && !(existing && s.pins[existing.id])) return rej("Set a 4-digit PIN for the manager.");
      if (pin && !isPin(pin)) return rej("The PIN must be exactly 4 digits.");
    }
    return origAdd.call(A, name, email, role, company).then(function (r) {
      if (role === "manager" && pin) { var s2 = st(), p = s2.people.filter(function (x) { return x.role === "manager" && x.name.toLowerCase() === String(name).trim().toLowerCase(); })[0]; if (p) { s2.pins[p.id] = String(pin); s2.tokens = s2.tokens.filter(function (x) { return x.u !== p.id; }); wr(s2); } }
      return r;
    });
  };
  // A remembered pick of Ken/PA is only honoured if this device has unlocked them
  var origSession = A.getSession;
  A.getSession = function () { return origSession.apply(A, arguments).then(function (p) { if (p && teamRole[p.role] && !unlocked(st(), p)) return null; return p; }); };
})(window);

// ---- v2.2: signup needs an email; client booking page uses typed contact details (no client list). Mirrors crew-open. ----
(function (g) {
  var A = g.CrewAdapter, KEY = "wbm-crew-mock-v1", DET = "wbm-crew-details";
  function rd() { return JSON.parse(localStorage.getItem(KEY) || "null"); }
  function wr(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function em(v) { return String(v || "").trim().toLowerCase().slice(0, 160); }
  function dg(v) { return String(v || "").replace(/\D/g, ""); }
  function det() { try { return JSON.parse(localStorage.getItem(DET) || "null"); } catch (e) { return null; } }
  A.getDetails = function () { return Promise.resolve(det()); };
  A.saveDetails = function (d) {
    d = { name: String(d.name || "").trim().replace(/\s+/g, " "), company: String(d.company || "").trim().replace(/\s+/g, " "), phone: String(d.phone || "").trim(), email: em(d.email) };
    if (d.name.length < 2) return Promise.reject(new Error("Please enter your name."));
    if (!d.company) return Promise.reject(new Error("Please enter your company name."));
    if (dg(d.phone).length < 8) return Promise.reject(new Error("Please enter a valid phone number."));
    if (!EMAIL_RE.test(d.email)) return Promise.reject(new Error("Please enter a valid email address."));
    localStorage.setItem(DET, JSON.stringify(d)); return Promise.resolve(d);
  };
  A.clearDetails = function () { localStorage.removeItem(DET); return Promise.resolve(); };
  var oldSignup = A.signup;
  A.signup = function (name, mobile, website, email) {
    var s = rd() || {}, e = em(email);
    if (!website && !EMAIL_RE.test(e)) return Promise.reject(new Error("Please enter a valid email address."));
    if (!website && (s.people || []).some(function (p) { return (p.email || "").toLowerCase() === e; })) return Promise.reject(new Error("That email address is already on the list or has already asked to join."));
    return oldSignup(name, mobile, website).then(function (r) {
      var s2 = rd(); var p = s2.people.filter(function (x) { return x.pending && x.name === String(name || "").trim().replace(/\s+/g, " "); }).pop();
      if (p) { p.email = e; wr(s2); }
      return r;
    });
  };
  // client calls without a client id
  var oldOv = A.clientOverview, oldSlots = A.clientSlots, oldReq = A.clientRequest, oldMine = A.clientMine;
  function noClient() { var s = rd(); if (s && s.client) { s.client = null; wr(s); } }
  A.clientOverview = function (a, b) { return oldOv(a, b); };
  A.clientSlots = function (q) { return oldSlots(q); };
  A.clientRequest = function (f) {
    var s = rd(); if (!s) { A.resetMock(); s = rd(); }
    if (!s.bookings) { try { oldMine(); } catch (e) {} s = rd(); }
    var d = det();
    if (f.website) return Promise.resolve({ ok: true });
    if (!d) return Promise.reject(new Error("Please enter your details first."));
    if (f.terms_accepted !== true || f.terms_version !== "2026-12-10") return Promise.reject(new Error("Please read and agree to the booking terms before sending your request."));
    var TYPES = ["Progress update", "Completion / handover", "Client testimonial", "Drone", "Social reels", "Other"];
    if (TYPES.indexOf(f.shoot_type) < 0) return Promise.reject(new Error("Pick a shoot type."));
    if (!String(f.contact_name || "").trim() || dg(f.contact_phone).length < 8) return Promise.reject(new Error("Enter the on-site contact’s name and phone."));
    if (String(f.site_address || "").trim().length < 8) return Promise.reject(new Error("Enter the full site address."));
    var since = Date.now() - 86400000, pd = dg(d.phone);
    var same = s.bookings.filter(function (b) { return b.status === "pending" && new Date(b.created_at || 0).getTime() >= since && ((b.contact_email || "") === d.email || (pd && dg(b.client_phone) === pd)); }).length;
    if (same >= 3) return Promise.reject(new Error("You already have several requests waiting. We’ll confirm those first."));
    // reuse the existing mock logic by pretending the typed person is a client profile for this call
    var fake = { id: "typed", name: d.name, company: d.company, role: "client", active: true };
    var idx = s.people.findIndex(function (p) { return p.id === "typed"; }); if (idx < 0) s.people.push(fake); else s.people[idx] = fake;
    s.client = "typed"; wr(s);
    var savedClient = null;
    return oldReq(f).then(function (r) {
      var s2 = rd(), bk = s2.bookings.filter(function (b) { return b.id === r.id; })[0];
      if (bk) { bk.client_id = null; bk.client_name = d.name; bk.client_company = d.company; bk.client_phone = d.phone; bk.contact_email = d.email; }
      s2.people = s2.people.filter(function (p) { return p.id !== "typed"; }); s2.client = null; wr(s2);
      return r;
    });
  };
  A.clientMine = function () {
    var s = rd(); if (!s) { A.resetMock(); s = rd(); }
    var d = det(); if (!d) return Promise.resolve([]);
    if (!s.bookings) { return Promise.resolve([]); }
    var pd = dg(d.phone);
    return Promise.resolve(s.bookings.filter(function (b) { return (b.contact_email && b.contact_email === d.email) || (b.client_phone && pd && dg(b.client_phone) === pd); })
      .sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (b) { var o = Object.assign({}, b); delete o.crew_id; return o; }));
  };
})(window);

// ---- v2.4 (v10): 48h minimum notice, pending requests don't block, weekly repeat, calendar links. Mirrors crew-open / crew-cal. ----
(function (g) {
  var A = g.CrewAdapter, B = g.CrewBook, KEY = "wbm-crew-mock-v1", firstGet = A.getSettings;
  function rd() { return JSON.parse(localStorage.getItem(KEY) || "null"); }
  function wr(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  function st() { var s = rd(); if (!s) { A.resetMock(); s = rd(); } if (!s.bookings) { try { firstGet().catch(function () {}); } catch (e) {} s = rd(); } return s; }
  function addD(d, n) { var x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  // Demo data: a third crew member and a Saturday where two crew are free and one is already on a shoot.
  function seed10(s) {
    if (s.v10) return;
    s.v10 = true;
    if (!s.people.some(function (p) { return p.id === "tom"; })) s.people.push({ id: "tom", name: "Tom", email: "tom@example.com", role: "crew", colour: "#2e9e5b", soft: "#dcf3e4", deep: "#1c6b3d", active: true });
    var now = new Date().toISOString();
    ["2026-12-19", "2026-12-16", "2026-12-17"].forEach(function (d) {
      s.rows = s.rows.filter(function (r) { return !(r.userId === "tom" && r.date === d); });
      s.rows.push({ userId: "tom", date: d, kind: "allday", slots: [], updatedAt: now });
    });
    s.rows = s.rows.filter(function (r) { return !(r.userId === "marko" && r.date === "2026-12-19"); });
    s.rows.push({ userId: "marko", date: "2026-12-19", kind: "hours", slots: [{ start: 420, end: 900 }], updatedAt: now });
    var base = { induction_notes: "", access_notes: "", notes: "", decline_reason: null, client_id: null };
    s.bookings = (s.bookings || []).filter(function (b) { return b.id !== "b6" && b.id !== "b7"; });
    s.bookings.push(Object.assign({}, base, { id: "b6", status: "confirmed", date: "2026-12-19", start_min: 540, length_min: 120, travel_min: 30, shoot_type: "Progress update", site_address: "11 Hope St, Brunswick VIC 3056", suburb: "Brunswick", client_name: "Jo Hartley", client_company: "Hartley Homes", contact_name: "Jo Hartley", contact_phone: "0400 111 222", crew_id: "marko", created_at: now, decided_at: now }));
    s.bookings.push(Object.assign({}, base, { id: "b7", status: "pending", date: "2026-12-19", start_min: 570, length_min: 120, travel_min: 35, shoot_type: "Drone", site_address: "40 Hall Rd, Point Cook VIC 3030", suburb: "Point Cook", client_name: "Lena Ortiz", client_company: "Ortiz Builders", client_phone: "0412 555 019", contact_email: "lena@ortizbuilders.example", contact_name: "Dave (site super)", contact_phone: "0413 222 909", crew_id: null, created_at: now, decided_at: null }));
    var b1 = s.bookings.filter(function (b) { return b.id === "b1"; })[0]; if (b1 && !b1.crew_id) b1.crew_id = "rico";
    if (s.settings && s.settings.travel && s.settings.travel.min_notice_hours == null) s.settings.travel.min_notice_hours = 48;
    wr(s);
  }
  function S() { var s = st(); if (s.bookings) seed10(s); return rd(); }
  function hours(s) { var h = s.settings && s.settings.travel ? s.settings.travel.min_notice_hours : null; return h == null ? 48 : +h; }
  function me() { var s = S(); return s.session ? s.people.filter(function (p) { return p.id === s.session && p.active; })[0] : null; }

  var oldGet = A.getSettings, oldSave = A.saveSettings, oldSlots = A.clientSlots, oldReq = A.clientRequest, oldList = A.listBookings, oldOv = A.clientOverview;
  A.listBookings = function () { S(); return oldList.apply(A, arguments); };
  A.clientOverview = function (a, b) {
    var s = S(), h = hours(s), n = B.melNow(); A.minNoticeHours = h;
    return oldOv(a, b).then(function (days) {
      return days.map(function (d) {
        var e = n.min + h * 60 - Math.round((Date.parse(d.date + "T00:00:00Z") - Date.parse(n.date + "T00:00:00Z")) / 86400000) * 1440, e30 = Math.ceil(e / 30) * 30;
        return { date: d.date, windows: d.windows.map(function (w) { return { start: Math.max(w.start, e30), end: w.end }; }).filter(function (w) { return w.end - w.start >= 60; }) };
      }).filter(function (d) { return d.windows.length; });
    });
  };
  A.getSettings = function () { S(); return oldGet().then(function (t) { if (t.min_notice_hours == null) t.min_notice_hours = 48; return t; }); };
  A.saveSettings = function (t) {
    return oldSave(t).then(function (v) {
      var s = rd(), n = +t.min_notice_hours; s.settings.travel.min_notice_hours = isFinite(n) ? Math.min(336, Math.max(0, n)) : 48; wr(s); return s.settings.travel;
    });
  };
  A.clientSlots = function (q) {
    var s = S(), h = hours(s), n = B.melNow();
    return oldSlots(q).then(function (r) { r.min_notice_hours = h; r.starts = r.starts.filter(function (m) { return B.noticeOk(q.date, m, h, n.date, n.min); }); return r; });
  };
  A.clientRequest = function (f) {
    var s = S(), h = hours(s), n = B.melNow();
    if (!f.website && !B.noticeOk(f.date, +f.start_min, h, n.date, n.min)) return Promise.reject(new Error("Shoots need at least " + h + " hours’ notice. Please pick a later time."));
    return oldReq(f);
  };
  // Weekly repeat: days already set are kept (single-day edits win) unless overwrite is true.
  A.saveWeekly = function (pattern, weeks, overwrite) {
    var p = me(); if (!p || p.role !== "crew") return Promise.reject(new Error("Only crew set availability."));
    weeks = Math.min(26, Math.max(1, Math.round(+weeks || 8)));
    var s = rd(), start = addD(B.melNow().date, 1), n = 0, skipped = 0;
    for (var i = 0; i < weeks * 7; i++) {
      var d = addD(start, i), r = pattern[String(new Date(d + "T00:00:00Z").getUTCDay())]; if (!r) continue;
      var has = s.rows.some(function (x) { return x.userId === p.id && x.date === d; });
      if (has && !overwrite) { skipped++; continue; }
      s.rows = s.rows.filter(function (x) { return !(x.userId === p.id && x.date === d); });
      s.rows.push({ userId: p.id, date: d, kind: r.kind, slots: r.slots || [], updatedAt: new Date().toISOString() }); n++;
    }
    wr(s); return Promise.resolve({ ok: true, days: n, skipped: skipped });
  };
  A.calLink = function (scope, reset) {
    var p = me(); if (!p) return Promise.reject(new Error("Please pick your name first."));
    scope = scope === "all" ? "all" : "mine";
    if (scope === "all" && p.role !== "admin" && p.role !== "manager") return Promise.reject(new Error("Only Ken or the PA can have the all-shoots calendar."));
    var s = rd(); s.cal = s.cal || {}; var k = p.id + ":" + scope;
    if (s.cal[k] && !reset) return Promise.resolve({ exists: true, scope: scope });
    var a = new Uint8Array(24); crypto.getRandomValues(a);
    var tok = Array.from(a).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
    s.cal[k] = true; wr(s);
    return Promise.resolve({ token: tok, scope: scope, url: "https://ombjgbtwidjlfvgtdvor.supabase.co/functions/v1/crew-cal?t=" + tok });
  };
})(window);
