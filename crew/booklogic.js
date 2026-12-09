// Booking + travel-time logic shared by: the Edge Functions (crew-client, crew-admin, crew-feed) AND the local mock adapter.
// Single source of truth (site/crew/booklogic.js is a copy made by tools-sync-logic.sh). Plain ES5-style, no dependencies.
// All times are minutes from midnight (Melbourne). Intervals are [start,end] pairs.
(function (g) {
  var OPEN = 360, CLOSE = 1260, STEP = 30; // 6am–9pm, 30-minute start times

  function merge(list) {
    var s = list.map(function (x) { return [x[0], x[1]]; }).sort(function (a, b) { return a[0] - b[0]; }), out = [];
    s.forEach(function (iv) { var l = out[out.length - 1]; if (l && iv[0] <= l[1]) l[1] = Math.max(l[1], iv[1]); else out.push(iv); });
    return out;
  }
  // Remove the block [a,b] from a list of intervals.
  function subtract(ivs, a, b) {
    var out = [];
    ivs.forEach(function (iv) {
      if (b <= iv[0] || a >= iv[1]) { out.push(iv); return; }
      if (a > iv[0]) out.push([iv[0], a]);
      if (b < iv[1]) out.push([b, iv[1]]);
    });
    return out;
  }
  function contains(ivs, a, b) { return ivs.some(function (iv) { return iv[0] <= a && iv[1] >= b; }); }
  function block(bk) { var t = bk.travel_min || 0; return [bk.start_min - t, bk.start_min + bk.length_min + t]; }

  // ---- travel time (zero-cost: straight-line distance from the nearest base × road factor ÷ speed + buffer) ----
  function haversineKm(a, b) {
    var R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  var DEFAULTS = { bases: [], flat_minutes: 60, factor: 1.4, speed_kmh: 45, buffer_min: 10, geocode: true, min_notice_hours: 48 };
  function cfgOf(c) { var o = {}, k; for (k in DEFAULTS) o[k] = c && c[k] != null ? c[k] : DEFAULTS[k]; return o; }
  // site = {lat,lng} or null (address couldn't be located -> flat buffer each way)
  function travelFor(site, cfg) {
    cfg = cfgOf(cfg);
    var flat = Math.max(15, Math.round(+cfg.flat_minutes || 60));
    var bases = (cfg.bases || []).filter(function (b) { return isFinite(b.lat) && isFinite(b.lng); });
    if (!site || !isFinite(site.lat) || !isFinite(site.lng) || !bases.length) return { minutes: flat, mode: "flat", base: null, km: null };
    var best = null;
    bases.forEach(function (b) { var km = haversineKm(b, site); if (!best || km < best.km) best = { base: b.name, km: km }; });
    var raw = best.km * cfg.factor / cfg.speed_kmh * 60 + cfg.buffer_min;
    var minutes = Math.min(180, Math.max(15, Math.ceil(raw / 5) * 5));
    return { minutes: minutes, mode: "distance", base: best.base, km: Math.round(best.km * 10) / 10 };
  }

  // ---- availability maths. crew = [{id, ivs:[[a,b]...]}] (a person's free intervals for ONE date) ----
  // Only CONFIRMED shoots with an assigned crew member block time, and only for that person (travel included).
  // Pending requests do NOT block: two shoots at the same time are fine as long as each has its own free crew member.
  function applyBookings(crew, bookings, skipId) {
    var c = crew.map(function (p) { return { id: p.id, ivs: merge(p.ivs) }; });
    bookings.filter(function (b) { return b.id !== skipId && b.status === "confirmed" && b.crew_id; }).forEach(function (b) {
      var p = c.filter(function (x) { return x.id === b.crew_id; })[0], bl = block(b);
      if (p) p.ivs = subtract(p.ivs, bl[0], bl[1]);
    });
    return c;
  }
  // Minimum notice: the shoot start must be at least `hours` after now (now given as Melbourne date + minutes).
  function noticeOk(date, startMin, hours, nowDate, nowMin) {
    var days = Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(nowDate + "T00:00:00Z")) / 86400000);
    return days * 1440 + startMin - nowMin >= (+hours || 0) * 60;
  }
  function melNow(d) {
    var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d || new Date());
    var o = {}; parts.forEach(function (x) { o[x.type] = x.value; });
    return { date: o.year + "-" + o.month + "-" + o.day, min: (+o.hour % 24) * 60 + (+o.minute) };
  }
  // Start times (30-min steps) where travel there + shoot + travel back fits inside ONE person's free window.
  function startOptions(crew, lengthMin, travelMin) {
    var out = [];
    for (var s = OPEN; s + lengthMin <= CLOSE; s += STEP) {
      var a = s - travelMin, b = s + lengthMin + travelMin;
      if (crew.some(function (p) { return contains(p.ivs, a, b); })) out.push(s);
    }
    return out;
  }
  function assignable(crew, bk) { var bl = block(bk); return crew.filter(function (p) { return contains(p.ivs, bl[0], bl[1]); }).map(function (p) { return p.id; }); }
  function windows(crew) { return merge([].concat.apply([], crew.map(function (p) { return p.ivs; }))); }

  function suburbOf(address) {
    var parts = String(address || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean), i, p;
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i];
      if (/\b(VIC|Victoria)\b/i.test(p) || /\b3\d{3}\b/.test(p)) {
        p = p.replace(/\b(VIC|Victoria)\b/ig, "").replace(/\b\d{4}\b/g, "").replace(/\s+/g, " ").trim();
        if (p) return p; // "Brunswick VIC 3056"
        if (i > 0) return parts[i - 1]; // "Brunswick, VIC 3056"
      }
    }
    return parts.length > 1 ? parts[parts.length - 1].replace(/\b\d{4}\b/g, "").trim() : "";
  }

  g.CrewBook = { OPEN: OPEN, CLOSE: CLOSE, STEP: STEP, DEFAULTS: DEFAULTS, merge: merge, subtract: subtract, contains: contains, block: block,
    haversineKm: haversineKm, travelFor: travelFor, applyBookings: applyBookings, noticeOk: noticeOk, melNow: melNow, startOptions: startOptions, assignable: assignable, windows: windows, suburbOf: suburbOf };
})(typeof globalThis !== "undefined" ? globalThis : window);
