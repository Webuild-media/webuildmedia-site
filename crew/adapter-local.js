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
    { id: "marko", name: "Marko", email: "marko@example.com", role: "crew", colour: "#2f6fe4", soft: "#dfe9fb", deep: "#1f4fb0", active: true }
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
  A.addCrew = function (name, email) {
    var s = people(); name = String(name || "").trim(); email = String(email || "").trim().toLowerCase();
    if (!name) return Promise.reject(new Error("Please enter a name."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Promise.reject(new Error("Please enter a valid email address."));
    var same = s.people.filter(function (p) { return p.email === email; })[0];
    if (same && same.active) return Promise.reject(new Error("Someone with that email is already in the crew."));
    if (same) { same.active = true; same.name = name; save(s); return Promise.resolve(Object.assign({}, same, { restored: true })); }
    var c = PALETTE[s.people.filter(function (p) { return p.role === "crew"; }).length % PALETTE.length];
    var p = { id: "u" + Date.now().toString(36), name: name, email: email, role: "crew", colour: c.colour, soft: c.soft, deep: c.deep, active: true, invitedAt: new Date().toISOString() };
    s.people.push(p); save(s);
    return Promise.resolve(Object.assign({}, p));
  };
  // Soft remove: active=false, past availability kept but hidden. Real build: Edge Function also bans the auth user.
  A.removeCrew = function (id) {
    var s = people(), p = find(s, id);
    if (!p || p.role !== "crew") return Promise.reject(new Error("Crew member not found."));
    p.active = false; if (s.session === id) s.session = null; save(s);
    return Promise.resolve();
  };
})(window);
