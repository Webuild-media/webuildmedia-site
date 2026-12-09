(function () {
  var A = window.CrewAdapter, app = document.getElementById("app"), mockbar = document.getElementById("mockbar");
  var TZ = "Australia/Melbourne", MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var DOWL = ["MON","TUE","WED","THU","FRI","SAT","SUN"], DAYN = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var st = { user: null, team: [], crew: [], ym: null, rows: [], sel: null, filter: "all", draft: null, bookings: [], tab: "cal", review: null, setForm: null };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ds(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }
  function todayStr() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date()); }
  function ymOf(s) { return { y: +s.slice(0, 4), m: +s.slice(5, 7) - 1 }; }
  function daysIn(y, m) { return new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); }
  function lead(y, m) { return (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; } // Monday first
  function dow(s) { return new Date(s + "T00:00:00Z").getUTCDay(); }
  function longDate(s) { var d = +s.slice(8); return DAYN[dow(s)] + " " + d + " " + MONTHS[+s.slice(5, 7) - 1] + " " + s.slice(0, 4); }
  function shortDate(s) { return DAYN[dow(s)].slice(0, 3) + " " + (+s.slice(8)) + " " + MONTHS[+s.slice(5, 7) - 1].slice(0, 3); }
  function tm(min, long) {
    var h = Math.floor(min / 60), mm = min % 60, ap = h >= 12 && h < 24 ? "pm" : "am", h12 = h % 12 || 12;
    return h12 + (mm || long ? ":" + pad(mm) : "") + ap;
  }
  function hrs(min) { var h = min / 60; return (Math.round(h * 10) / 10) + (h === 1 ? " hr" : " hrs"); }
  function slotLabel(s) { return tm(s.start) + "–" + tm(s.end); }
  function el(h) { var d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstChild; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function monthRange() { var n = daysIn(st.ym.y, st.ym.m); return [ds(st.ym.y, st.ym.m, 1), ds(st.ym.y, st.ym.m, n)]; }
  function shiftMonth(k) { var m = st.ym.m + k, y = st.ym.y; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } st.ym = { y: y, m: m }; st.sel = null; }
  function lockBody(on) { document.body.classList.toggle("lock", on); }
  function byDay() { var o = {}; st.rows.forEach(function (r) { (o[r.date + "|" + r.userId] = r); }); return o; }
  function rel(iso) {
    if (!iso) return { text: "never updated", stale: true };
    var d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    var txt = d <= 0 ? "today" : d === 1 ? "yesterday" : d + " days ago";
    return { text: "updated " + txt, stale: d > 14 };
  }
  function person(id) { return st.crew.filter(function (c) { return c.id === id; })[0]; }

  /* ---------- shell ---------- */
  function renderMockbar() {
    if (!A.isMock) { mockbar.hidden = true; mockbar.innerHTML = ""; return; }
    mockbar.hidden = false;
    mockbar.innerHTML = 'MOCK ONLY – example data, nothing is saved to a real server. <button data-reset>Reset sample data</button>';
  }
  mockbar.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-reset")) { A.resetMock().then(boot); }
  });

  function sheetOpen() { return sheet.classList.contains("open") || addSheet.classList.contains("open"); }
  function snapSave() { if (A.snapWrite && st.user) A.snapWrite({ user: st.user, team: st.team, crew: st.crew, rows: st.rows, bookings: st.bookings, ym: st.ym }); }
  // Fast start (real backend): paint the last-seen calendar at once, then fetch everything in ONE call and refresh quietly.
  function fastBoot() {
    var sn = A.snapRead(), cur = ymOf(todayStr()), painted = false;
    if (!st.pinFor && sn && sn.user && sn.ym && sn.ym.y === cur.y && sn.ym.m === cur.m && !A.pinNeeded(sn.user)) {
      closeSheets();
      st.user = sn.user; st.team = sn.team; st.crew = sn.crew; st.rows = sn.rows || []; st.bookings = sn.bookings || []; st.ym = cur; st.sel = null; st.filter = "all"; st.form = null; st.review = null;
      st.tab = st.user.role === "crew" ? "mine" : "cal";
      renderMockbar(); render(); painted = true;
    } else closeSheets();
    st.ym = st.ym || cur;
    var r = monthRange();
    return A.bootAll(r[0], r[1]).then(function (o) {
      st.team = o.team; st.crew = o.crew;
      if (st.pinFor) return;
      if (!o.user) { A.snapClear(); st.user = null; return renderPicker(); }
      if (o.rows == null) { A.dropToken(o.user.id); st.user = null; st.pinFor = o.user; st.pinVal = ""; st.pinErr = "Please enter your PIN again."; return renderPin(); }
      var changed = !painted || JSON.stringify([st.rows, st.bookings, st.crew, st.user]) !== JSON.stringify([o.rows, o.bookings || st.bookings, o.crew, o.user]);
      st.user = o.user; st.rows = o.rows; if (o.bookings) st.bookings = o.bookings;
      if (!painted) { st.sel = null; st.filter = "all"; st.form = null; st.review = null; st.tab = st.user.role === "crew" ? "mine" : "cal"; renderMockbar(); }
      snapSave();
      if (changed && !(painted && sheetOpen())) render();
    }, function (e) {
      if (painted) return; // keep showing the saved view if the network is down
      app.innerHTML = '<div class="login"><div class="card"><h1>Can’t load right now</h1><p>' + esc(e.message || "Please check your connection and refresh.") + "</p></div></div>";
    });
  }
  function boot() {
    if (A.bootAll) return fastBoot();
    closeSheets();
    Promise.all([A.getSession(), A.listCrew(), A.listTeam()]).then(function (r) {
      st.user = r[0]; st.crew = r[1]; st.team = r[2]; st.sel = null; st.filter = "all"; st.form = null; st.review = null;
      st.tab = st.user && st.user.role === "crew" ? "mine" : "cal";
      var t = ymOf(todayStr()); st.ym = st.ym || t;
      renderMockbar();
      if (st.pinFor) return;
      if (!st.user) return renderPicker();
      load().then(render);
    }, function (e) { app.innerHTML = '<div class="login"><div class="card"><h1>Can’t load right now</h1><p>' + esc(e.message || "Please check your connection and refresh.") + "</p></div></div>"; });
  }
  // Month change / after a save: only the availability needs fetching (the crew list and bookings are already on screen).
  function load() {
    var r = monthRange(), ids = st.crew.map(function (c) { return c.id; });
    if (A.bootAll) return A.getAvailability(ids, r[0], r[1]).then(function (rows) { st.rows = rows; snapSave(); });
    return A.getAvailability(ids, r[0], r[1]).then(function (rows) { st.rows = rows; return A.listCrew(); }).then(function (c) { st.crew = c; return A.listBookings(); }).then(function (b) { st.bookings = b; });
  }
  function isViewer() { return !!st.user; }
  function isManager() { return !!st.user && (st.user.role === "admin" || st.user.role === "manager"); }
  function isAdmin() { return !!st.user && st.user.role === "admin"; }
  function initials(n) { return String(n || "?").trim().split(/\s+/).map(function (w) { return w[0]; }).join("").slice(0, 2).toUpperCase(); }
  function canManage(c) { // who may the signed-in user remove / add back?
    if (!c.active && c.role === "admin") return false;
    if (st.user && c.id === st.user.id) return false;
    if (c.role === "admin") return false;
    if (c.role === "manager") return isAdmin();
    return isManager();
  }
  function render() {
    if (st.tab === "mine" && st.user.role === "crew") return renderCrew();
    if (st.tab === "crew" && isManager()) return renderCrewList();
    if (st.tab === "req") return renderRequests();
    if (st.tab === "set" && isAdmin()) return renderSettings();
    st.tab = "cal"; renderAdmin();
  }
  function needsPin(p) { return !!p && (p.role === "admin" || p.role === "manager"); }
  function pinDots(v) { var h = ""; for (var i = 0; i < 4; i++) h += '<i class="' + (i < v.length ? "on" : "") + '"></i>'; return h; }
  function pinPad() {
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
    return '<div class="pinpad">' + keys.map(function (k) { return k === "" ? "<span></span>" : k === "del" ? '<button type="button" data-pinkey="del" aria-label="Delete">⌫</button>' : '<button type="button" data-pinkey="' + k + '">' + k + "</button>"; }).join("") + "</div>";
  }
  function renderPin() {
    var p = st.pinFor;
    app.innerHTML = '<div class="login"><div class="card pin-card"><img class="brandlogo login-logo" src="logo.png" alt="WeBuild Media">' +
      '<h1>Enter PIN</h1><p>Hi ' + esc(p.name) + '. Enter your 4-digit PIN. This device remembers it, so you only do this once.</p>' +
      '<div class="pindots" aria-label="PIN">' + pinDots(st.pinVal) + '</div>' + pinPad() +
      (st.pinErr ? '<div class="err" role="alert">' + esc(st.pinErr) + "</div>" : "") +
      '<button type="button" class="clear" data-pinback>Back</button></div></div>';
  }
  function pinKey(k) {
    if (st.pinBusy) return;
    if (k === "del") st.pinVal = st.pinVal.slice(0, -1); else if (st.pinVal.length < 4) st.pinVal += k;
    st.pinErr = ""; renderPin();
    if (st.pinVal.length === 4) {
      st.pinBusy = true;
      A.unlock(st.pinFor.id, st.pinVal).then(function () { var id = st.pinFor.id; st.pinFor = null; st.pinVal = ""; st.pinBusy = false; return A.pick(id).then(boot); },
        function (e) { st.pinBusy = false; st.pinVal = ""; st.pinErr = e.message; renderPin(); });
    }
  }
  function startPick(id) {
    var p = st.team.filter(function (x) { return x.id === id; })[0];
    if (p && needsPin(p) && A.pinNeeded(p)) { st.pinFor = p; st.pinVal = ""; st.pinErr = ""; renderPin(); return; }
    A.pick(id).then(boot);
  }
  function renderSignup() {
    var f = st.signup;
    if (f.done) {
      app.innerHTML = '<div class="login"><div class="card"><img class="brandlogo login-logo" src="logo.png" alt="WeBuild Media">' +
        '<div class="tickbig">✓</div><h1>Thanks, ' + esc(f.name) + '!</h1><p>Your request was sent. Ken or the PA will approve you, and then your name will show in the list.</p>' +
        '<button type="button" class="btn" data-signup-back>Back to the list</button></div></div>';
      return;
    }
    app.innerHTML = '<div class="login"><div class="card"><img class="brandlogo login-logo" src="logo.png" alt="WeBuild Media">' +
      '<h1>I’m new, add me</h1><p>Enter your name and email. You’ll be added as crew once Ken or the PA approves you.</p>' +
      '<form id="signupform" novalidate><div class="field"><label for="sn">Your name</label><input id="sn" name="name" autocomplete="off" placeholder="e.g. Sam" value="' + esc(f.name) + '"></div>' +
      '<div class="field"><label for="se">Email</label><input id="se" name="email" type="email" inputmode="email" autocomplete="off" placeholder="e.g. sam@example.com" value="' + esc(f.email || "") + '"></div>' +
      '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      (f.err ? '<div class="err" role="alert">' + esc(f.err) + "</div>" : "") +
      '<button type="submit" class="btn">Send request</button><button type="button" class="clear" data-signup-back>Back</button></form></div></div>';
  }
  function whoHtml() {
    return (st.user && needsPin(st.user) ? '<button type="button" class="lockbtn" data-lock title="Lock">🔒 Lock</button>' : "") +
      '<label class="whosel"><span>You are</span><select data-who aria-label="Who are you?">' + st.team.map(function (p) {
      return '<option value="' + p.id + '"' + (st.user && p.id === st.user.id ? " selected" : "") + ">" + esc(p.name) +  "" + "</option>";
    }).join("") + "</select></label>";
  }

  function renderPicker() {
    app.innerHTML = '<div class="login"><div class="card"><img class="brandlogo login-logo" src="logo.png" alt="WeBuild Media">' +
      '<h1>Who are you?</h1><p>Tap your name to open the crew calendar. Your name is remembered on this phone, and you can change it any time.</p>' +
      '<div class="picklist">' + st.team.map(function (p) {
        return '<button class="pickp" data-pick="' + p.id + '"><span class="pav" style="background:' + (p.colour || "#1c1e22") + '">' + esc(p.name[0]) + "</span><span>" + esc(p.name) + '</span><small>' + (p.role === "manager" ? "PA" : p.role === "admin" ? "Owner" : "Crew") + "</small></button>";
      }).join("") + "</div>" + (st.team.length ? "" : '<p class="blocked">No team members yet.</p>') +
      '<button type="button" class="newbtn" data-signup>I’m new, add me</button>' +
      '<p class="pickfoot">Booking a shoot as a client? <a href="/book/">Go to the client booking page</a></p></div></div>';
  }

  /* ---------- sheets ---------- */
  var scrim = el('<div class="scrim"></div>'); document.body.appendChild(scrim);
  var sheet = el('<div class="sheet" role="dialog" aria-modal="true"></div>'); document.body.appendChild(sheet);
  function closeSheets() {
    scrim.classList.remove("open"); sheet.classList.remove("open");
    var p = document.getElementById("panel"); if (p) p.classList.remove("open");
    lockBody(false);
  }
  scrim.addEventListener("click", function () { st.sel = null; closeSheets(); markSel(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { st.sel = null; closeSheets(); markSel(); } });
  function markSel() { [].forEach.call(document.querySelectorAll("[data-d]"), function (b) { b.classList.toggle("sel", b.getAttribute("data-d") === st.sel); }); }

  /* ---------- crew ---------- */
  function chipHtml(rec) {
    if (!rec) return "";
    if (rec.kind === "allday") return '<div class="chip allday">All day</div>';
    if (rec.kind === "na") return '<div class="chip na">Not avail.</div>';
    return rec.slots.map(function (s) { return '<div class="chip time">' + slotLabel(s) + "</div>"; }).join("");
  }
  // Confirmed shoots assigned to me block my time and show on my calendar.
  function myShoots(date) { return (st.bookings || []).filter(function (b) { return b.status === "confirmed" && b.crew_id === st.user.id && b.date === date; }); }
  function shootChips(date) { return myShoots(date).map(function (b) { return '<div class="chip shoot" title="' + esc(tm(b.start_min) + " " + b.shoot_type) + '">Shoot: ' + esc(b.client_company || b.client_name) + (b.suburb ? ", " + esc(b.suburb) : "") + "</div>"; }).join(""); }
  function renderCrew() {
    var y = st.ym.y, m = st.ym.m, n = daysIn(y, m), L = lead(y, m), map = byDay(), t = todayStr(), cells = "", i, d;
    for (i = 0; i < L; i++) cells += '<div class="day off"></div>';
    for (d = 1; d <= n; d++) {
      var s = ds(y, m, d), col = (L + d - 1) % 7;
      cells += '<button class="day' + (col >= 5 ? " we" : "") + (s < t ? " past" : "") + (s === t ? " today" : "") + '" data-d="' + s + '" aria-label="' + longDate(s) + '"><span class="n">' + d + "</span>" + chipHtml(map[s + "|" + st.user.id]) + shootChips(s) + "</button>";
    }
    app.innerHTML = '<div class="crew"><div class="topbar"><div class="row"><img class="brandlogo" src="logo.png" alt="WeBuild Media"><div>' + (A.isMock ? '<span class="tag">Example data</span>' : "") + whoHtml() + '</div></div>' +
      '<div class="hello">Hi ' + esc(st.user.name) + '</div><div class="ptitle">My availability</div>' + tabsHtml("mine") + '</div>' +
      '<div class="calcard" id="swipe"><div class="monthrow"><button class="navbtn" data-nav="-1" aria-label="Previous month">‹</button><div class="m">' + MONTHS[m] + " " + y + '</div><button class="navbtn" data-nav="1" aria-label="Next month">›</button></div>' +
      '<div class="dow">' + DOWL.map(function (x) { return "<div>" + x + "</div>"; }).join("") + '</div><div class="grid">' + cells + "</div></div>" +
      '<div class="legend"><span><i class="sw time"></i>Available hours</span><span><i class="sw allday"></i>All day</span><span><i class="sw na"></i>Not available</span><span><i class="sw shoot"></i>Shoot</span></div>' +
      '<div class="toolrow"><button type="button" class="toolbtn" data-repeat>↻ Repeat weekly</button><button type="button" class="toolbtn" data-calsync>📅 Calendar sync</button></div>' +
      '<div class="hint">Tap a day to add or change. Blank days count as not free. Times are Melbourne time.</div></div>';
    var sw = document.getElementById("swipe"), x0 = null;
    sw.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    sw.addEventListener("touchend", function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); });
  }
  function go(k) { shiftMonth(k); load().then(render); }

  // Quick picks (stored as kind 'hours' with one slot, so the bot feed and client view stay simple)
  var PRESETS = [
    { id: "am", label: "Half day AM", desc: "7am – 12pm", start: 420, end: 720 },
    { id: "pm", label: "Half day PM", desc: "12pm – 5pm", start: 720, end: 1020 },
    { id: "full", label: "Full day", desc: "7am – 5pm", start: 420, end: 1020 }
  ];
  function presetOf(dr) {
    if (dr.kind !== "hours" || dr.custom || dr.slots.length !== 1) return null;
    var p = PRESETS.filter(function (x) { return x.start === dr.slots[0].start && x.end === dr.slots[0].end; })[0];
    return p ? p.id : null;
  }
  function isCustom(dr) { return dr.kind === "hours" && !presetOf(dr); }

  function openPick(date) {
    var rec = byDay()[date + "|" + st.user.id];
    st.sel = date; markSel();
    st.draft = rec ? { kind: rec.kind, slots: rec.slots.map(function (s) { return { start: s.start, end: s.end }; }), had: true, custom: !!rec.custom } : { kind: "hours", slots: [{ start: 420, end: 1020 }], had: false };
    if (!st.draft.slots.length) st.draft.slots = [{ start: 420, end: 780 }];
    drawPick(); scrim.classList.add("open"); sheet.classList.add("open"); lockBody(true);
  }
  function opts(sel, min, max) {
    var h = "";
    for (var v = min; v <= max; v += 30) h += '<option value="' + v + '"' + (v === sel ? " selected" : "") + ">" + tm(v, true) + "</option>";
    return h;
  }
  function validate(slots) {
    var s = slots.slice().sort(function (a, b) { return a.start - b.start; });
    for (var i = 0; i < s.length; i++) {
      if (s[i].end <= s[i].start) return "“To” must be later than “From”.";
      if (i && s[i].start < s[i - 1].end) return "Your times overlap. Adjust them so they don’t.";
    }
    return "";
  }
  function drawPick() {
    var dr = st.draft, date = st.sel, hoursMode = dr.kind === "hours", err = hoursMode ? validate(dr.slots) : "", total = dr.slots.reduce(function (a, s) { return a + Math.max(0, s.end - s.start); }, 0);
    var h = '<div class="grab"></div><div class="sheethead"><div><h2>' + shortDate(date) + '</h2><div class="sub">When are you free to shoot?</div></div><button class="close" data-close aria-label="Close">✕</button></div>' +
      '<div class="presets" role="group" aria-label="Quick pick">' + PRESETS.map(function (p) {
        return '<button type="button" class="preset' + (presetOf(dr) === p.id ? " on" : "") + '" data-preset="' + p.id + '"><span class="t">' + p.label + '</span><span class="d">' + p.desc + "</span></button>";
      }).join("") + "</div>" +
      (dr.kind === "allday" ? '<div class="legacy">Saved earlier as “All day”. Pick an option to change it.</div>' : "") +
      '<button type="button" class="customrow" data-custom aria-expanded="' + (isCustom(dr) ? "true" : "false") + '"><span>Custom hours</span><span class="chev">' + (isCustom(dr) ? "▲" : "▼") + "</span></button>";
    if (hoursMode && isCustom(dr)) {
      dr.slots.forEach(function (s, i) {
        h += (i ? '<div class="splitblk"></div>' : "") + '<div class="trow"><div class="tfield"><label>From</label><select data-i="' + i + '" data-f="start">' + opts(s.start, 360, 1260) + '</select></div><div class="dash">–</div>' +
          '<div class="tfield"><label>To</label><select data-i="' + i + '" data-f="end">' + opts(s.end, 390, 1320) + "</select></div>" + (dr.slots.length > 1 ? '<button class="rm" data-rm="' + i + '" aria-label="Remove time">✕</button>' : "") + "</div>";
      });
      h += (err ? '<div class="err">' + err + "</div>" : '<div class="total">⏱ Total: ' + hrs(total) + "</div>") + '<button class="addtime" data-add>+ Add another time</button>';
    }
    h += myShoots(date).map(function (b) { return '<div class="notice shootnote">🎬 Shoot: ' + esc(b.client_company || b.client_name) + (b.suburb ? ", " + esc(b.suburb) : "") + " · " + esc(slotLabel({ start: b.start_min, end: b.start_min + b.length_min })) + " (travel about " + b.travel_min + " min each way). This time is blocked for you.</div>"; }).join("");
    h += '<div class="divider"></div><button class="na-btn' + (dr.kind === "na" ? " on" : "") + '" data-na>🚫 Not available</button>' +
      '<button class="btn" data-save' + (err ? " disabled" : "") + ">Save</button>" + (dr.had ? '<button class="clear" data-clear>Clear this day</button>' : "");
    sheet.innerHTML = h;
  }
  sheet.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return; var dr = st.draft;
    if (b.hasAttribute("data-close")) { st.sel = null; closeSheets(); markSel(); return; }
    if (b.hasAttribute("data-preset")) { var pr = PRESETS.filter(function (p) { return p.id === b.getAttribute("data-preset"); })[0]; dr.kind = "hours"; dr.custom = false; dr.slots = [{ start: pr.start, end: pr.end }]; }
    else if (b.hasAttribute("data-custom")) { dr.kind = "hours"; dr.custom = true; }
    else if (b.hasAttribute("data-na")) dr.kind = dr.kind === "na" ? "hours" : "na";
    else if (b.hasAttribute("data-add")) { var last = dr.slots[dr.slots.length - 1], s0 = Math.min(last.end, 1230); dr.slots.push({ start: s0, end: Math.min(s0 + 180, 1320) }); }
    else if (b.hasAttribute("data-rm")) dr.slots.splice(+b.getAttribute("data-rm"), 1);
    else if (b.hasAttribute("data-clear")) { A.saveDay(st.user.id, st.sel, null).then(afterSave); return; }
    else if (b.hasAttribute("data-save")) {
      if (b.disabled) return;
      var rec = dr.kind === "hours" ? { kind: "hours", slots: dr.slots.slice().sort(function (a, b) { return a.start - b.start; }) } : { kind: dr.kind, slots: [] };
      A.saveDay(st.user.id, st.sel, rec).then(afterSave); return;
    }
    drawPick();
  });
  sheet.addEventListener("change", function (e) {
    var s = e.target; if (!s.hasAttribute("data-i")) return;
    var sl = st.draft.slots[+s.getAttribute("data-i")], f = s.getAttribute("data-f"); sl[f] = +s.value;
    if (f === "start" && sl.end <= sl.start) sl.end = Math.min(sl.start + 60, 1320);
    drawPick();
  });
  function afterSave() { st.sel = null; closeSheets(); load().then(render); }

  /* ---------- admin ---------- */
  function soft(c) { return c.soft || "#eee"; }
  function bkOn(d) { return st.bookings.filter(function (b) { return b.date === d && (b.status === "pending" || b.status === "confirmed"); }); }
  function renderAdmin() {
    var y = st.ym.y, m = st.ym.m, n = daysIn(y, m), L = lead(y, m), map = byDay(), t = todayStr(), cells = "", i, d;
    var shown = st.crew.filter(function (c) { return st.filter === "all" || c.id === st.filter; });
    for (i = 0; i < L; i++) cells += '<div class="kday off"></div>';
    for (d = 1; d <= n; d++) {
      var s = ds(y, m, d), col = (L + d - 1) % 7, chips = "";
      shown.forEach(function (c) {
        var r = map[s + "|" + c.id]; if (!r) return;
        var txt = r.kind === "allday" ? "All day" : r.kind === "na" ? "Not avail." : r.slots.map(slotLabel).join(", ");
        var ini = c.name[0];
        chips += r.kind === "na" ? '<div class="kchip na"><span class="full">' + c.name + " · " + txt + '</span><span class="short">' + ini + "</span></div>"
          : '<div class="kchip" style="background:' + soft(c) + ";color:" + c.deep + ";border-color:" + c.colour + '"><span class="full">' + c.name + " · " + txt + '</span><span class="short">' + ini + "</span></div>";
      });
      bkOn(s).forEach(function (bk) {
        var pend = bk.status === "pending", nm = bk.client_company || bk.client_name;
        chips += '<div class="kchip bk ' + (pend ? "pend" : "conf") + '"><span class="full">' + (pend ? "⏳ Pending · " : "✔ Booked · ") + esc(nm) + '</span><span class="short">' + (pend ? "⏳" : "✔") + "</span></div>";
      });
      cells += '<button class="kday' + (col >= 5 ? " we" : "") + (s === t ? " today" : "") + (s === st.sel ? " sel" : "") + '" data-d="' + s + '"><span class="n">' + d + "</span>" + chips + "</button>";
    }
    var filt = '<button data-f="all" class="' + (st.filter === "all" ? "on" : "") + '">All crew</button>' + st.crew.map(function (c) {
      return '<button data-f="' + c.id + '" class="' + (st.filter === c.id ? "on" : "") + '"><i class="dot" style="background:' + c.colour + '"></i>' + c.name + "</button>";
    }).join("");
    var upd = st.crew.map(function (c) { var r = rel(c.lastUpdated); return '<span class="' + (r.stale ? "stale" : "") + '"><i class="dot" style="background:' + c.colour + '"></i>' + c.name + " · " + r.text + (r.stale ? " ⚠" : "") + "</span>"; }).join("");
    app.innerHTML = '<div class="admin"><div class="ahead"><div><img class="brandlogo" src="logo.png" alt="WeBuild Media"><h1>Crew availability, ' + MONTHS[m] + " " + y + '</h1></div>' +
      '<div class="right">' + (A.isMock ? '<span class="tag">Example data</span>' : "") + whoHtml() + '</div></div>' +
      tabsHtml("cal") +
      '<div class="toolrow"><div class="filters">' + filt + '</div><div class="mnav"><button data-nav="-1" aria-label="Previous month">‹</button><button data-today>Today</button><button data-nav="1" aria-label="Next month">›</button></div></div>' +
      '<div class="upd">' + upd + '</div><div class="alayout"><div class="acal"><div class="dow">' + DOWL.map(function (x) { return "<div>" + x + "</div>"; }).join("") + '</div><div class="grid">' + cells + '</div></div>' +
      '<aside class="panel" id="panel"></aside></div></div>';
    drawPanel();
  }
  function intersect(lists) {
    return lists.reduce(function (acc, l) {
      var out = []; acc.forEach(function (a) { l.forEach(function (b) { var s = Math.max(a.start, b.start), e = Math.min(a.end, b.end); if (e > s) out.push({ start: s, end: e }); }); }); return out;
    }, [{ start: 0, end: 1440 }]);
  }
  function drawPanel() {
    var p = document.getElementById("panel"); if (!p) return;
    if (!st.sel) { p.innerHTML = '<h2>Who’s free?</h2><div class="date">Pick a day</div><div class="empty">Click any day on the calendar to see who is free and when they overlap.</div>'; return; }
    var map = byDay(), people = st.crew.filter(function (c) { return st.filter === "all" || c.id === st.filter; }), free = [], lo = 420, hi = 1080;
    var rows = people.map(function (c) {
      var r = map[st.sel + "|" + c.id], iv = !r || r.kind === "na" ? [] : r.kind === "allday" ? [{ start: 0, end: 1440 }] : r.slots;
      iv.forEach(function (s) { if (r.kind !== "allday") { lo = Math.min(lo, Math.floor(s.start / 60) * 60); hi = Math.max(hi, Math.ceil(s.end / 60) * 60); } });
      if (iv.length) free.push({ c: c, iv: iv });
      return { c: c, r: r, iv: iv };
    });
    var h = '<button class="close pclose" data-pclose aria-label="Close">✕</button><h2>Who’s free?</h2><div class="date">' + longDate(st.sel) + "</div>";
    rows.forEach(function (x) {
      var txt = !x.r ? "Not set" : x.r.kind === "allday" ? "All day" : x.r.kind === "na" ? "Not available" : x.r.slots.map(slotLabel).join(", ");
      var tot = x.r && x.r.kind === "hours" ? x.r.slots.reduce(function (a, s) { return a + s.end - s.start; }, 0) : 0, u = rel(x.c.lastUpdated);
      var badge = x.r && x.r.kind === "allday" ? "All day" : x.r && x.r.kind === "hours" ? hrs(tot) : "";
      h += '<div class="person"><div class="pav" style="background:' + x.c.colour + '">' + x.c.name[0] + '</div><div><div class="nm">' + x.c.name + '</div><div class="tm">' + txt + '</div><div class="tm' + (u.stale ? " stale" : "") + '" style="font-size:11px">' + u.text + (u.stale ? " ⚠" : "") + "</div></div>" +
        (badge ? '<div class="hrs" style="background:' + soft(x.c) + ";color:" + x.c.deep + '">' + badge + "</div>" : "") + "</div>";
    });
    h += '<div class="psec">Day timeline</div>';
    var span = hi - lo;
    rows.forEach(function (x) {
      h += '<div class="barlbl"><i class="dot" style="background:' + x.c.colour + '"></i>' + x.c.name + '</div><div class="bar">' + x.iv.map(function (s) {
        var a = Math.max(s.start, lo), b = Math.min(s.end, hi); return '<div class="fill" style="background:' + x.c.colour + ";opacity:.9;left:" + ((a - lo) / span * 100) + "%;width:" + ((b - a) / span * 100) + '%"></div>';
      }).join("") + "</div>";
    });
    var ticks = []; for (var v = lo; v < hi; v += 120) ticks.push(v); ticks.push(hi);
    h += '<div class="ticks">' + ticks.map(function (v) { return "<span>" + tm(v) + "</span>"; }).join("") + "</div>";
    var ov = intersect(free.map(function (f) { return f.iv; })), label, val, note = "";
    var out = rows.filter(function (x) { return !x.iv.length; });
    if (!free.length) { label = "Nobody free"; val = "No hours set for this day"; }
    else if (free.length === 1) { label = "Only " + free[0].c.name + " is free"; val = free[0].iv.map(function (s) { return s.end - s.start >= 1440 ? "<b>All day</b>" : "<b>" + slotLabel(s) + "</b>"; }).join(", "); }
    else if (!ov.length) { label = "No shared time"; val = "Hours don’t overlap"; }
    else {
      label = free.length === people.length ? (people.length === 2 ? "Both free" : "Everyone free") : "Free together";
      var tt = ov.reduce(function (a, s) { return a + Math.min(s.end, 1080 + 0) - Math.max(s.start, 0); }, 0);
      val = ov.map(function (s) { return s.end - s.start >= 1440 ? "<b>All day</b>" : "<b>" + slotLabel(s) + "</b> (" + hrs(s.end - s.start) + ")"; }).join(", ");
    }
    if (out.length && free.length) note = out.map(function (x) { return x.c.name; }).join(", ") + (out.length > 1 ? " are" : " is") + " not free.";
    h += '<div class="overlap"><div class="l">' + label + '</div><div class="v">' + val + "</div>" + (note ? '<div class="note">' + note + "</div>" : "") + "</div>";
    var day = bkOn(st.sel);
    if (day.length) h += '<div class="psec">Shoot requests</div>' + day.map(function (b) { return bkCard(b, true); }).join("");
    p.innerHTML = h;
  }
  function crewName(id) { var c = person(id); return c ? c.name : ""; }
  function bkCard(b, compact) {
    var pend = b.status === "pending";
    return '<div class="bkcard ' + b.status + '"><div class="bktop"><div><div class="bkco">' + esc(b.client_company || b.client_name) + '</div><div class="bkwhen">' + (compact ? "" : esc(shortDate(b.date)) + " · ") + esc(slotLabel({ start: b.start_min, end: b.start_min + b.length_min })) + " · " + esc(b.shoot_type) + '</div></div>' +
      '<span class="sbadge ' + (pend ? "pend" : b.status === "confirmed" ? "conf" : "decl") + '">' + (pend ? "Pending" : b.status === "confirmed" ? "Confirmed" : "Declined") + "</span></div>" +
      '<div class="bkmeta">' + esc(b.suburb || b.site_address) + (b.crew_id ? " · " + esc(crewName(b.crew_id)) : "") + '</div><button class="mini ' + (pend ? "primary" : "") + '" data-review="' + b.id + '">' + (pend && isManager() ? "Review request" : "Details") + "</button></div>";
  }
  function renderRequests() {
    var pend = st.bookings.filter(function (b) { return b.status === "pending"; }), t = todayStr();
    var conf = st.bookings.filter(function (b) { return b.status === "confirmed" && b.date >= t; }), past = st.bookings.filter(function (b) { return b.status === "declined" || (b.status === "confirmed" && b.date < t); }).reverse();
    function list(l, empty) { return l.length ? '<div class="bklist">' + l.map(function (b) { return bkCard(b, false); }).join("") + "</div>" : '<div class="empty">' + empty + "</div>"; }
    app.innerHTML = '<div class="admin">' + headHtml("Shoot requests") + tabsHtml("req") +
      '<div class="clist-head"><div><h2>Waiting for a decision (' + pend.length + ')</h2><p>Requests don’t hold the time. Confirming assigns a free crew member and blocks their time.</p></div></div>' + list(pend, "No requests waiting.") +
      '<div class="clist-head sub"><h2>Confirmed (' + conf.length + ')</h2></div>' + list(conf, "Nothing confirmed yet.") +
      (past.length ? '<div class="clist-head sub"><h2>Past and declined (' + past.length + ')</h2></div>' + list(past, "") : "") + "</div>";
  }

  /* ---------- events ---------- */
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-pick")) { startPick(b.getAttribute("data-pick")); return; }
    if (b.hasAttribute("data-pinkey")) { pinKey(b.getAttribute("data-pinkey")); return; }
    if (b.hasAttribute("data-pinback")) { st.pinFor = null; st.pinVal = ""; if (st.user) render(); else renderPicker(); return; }
    if (b.hasAttribute("data-lock")) { A.lock().then(function () { return A.signOut(); }).then(boot); return; }
    if (b.hasAttribute("data-signup")) { st.signup = { name: "", email: "", err: "", done: false }; renderSignup(); return; }
    if (b.hasAttribute("data-signup-back")) { st.signup = null; renderPicker(); return; }
    if (b.hasAttribute("data-approve") || b.hasAttribute("data-reject")) {
      var ok = b.hasAttribute("data-approve"), pid = b.getAttribute(ok ? "data-approve" : "data-reject");
      (ok ? A.approvePerson(pid) : A.rejectPerson(pid)).then(function () { return A.listTeam(); }).then(function (t) { st.team = t; return refreshAll(); }, function (er) { alert(er.message); });
      return;
    }
    if (b.hasAttribute("data-setpin")) { openPinSheet(b.getAttribute("data-setpin")); return; }
    if (b.hasAttribute("data-tab")) {
      st.tab = b.getAttribute("data-tab"); st.form = null; st.review = null; closeSheets();
      if (st.tab === "crew") A.listCrew({ includeInactive: true, manage: true }).then(function (c) { st.allCrew = c; render(); });
      else if (st.tab === "set") { st.setForm = null; st.setMsg = ""; render(); A.getSettings().then(function (c) { st.setForm = JSON.parse(JSON.stringify(c)); render(); }, function (e) { st.setMsg = "warn:" + e.message; render(); }); }
      else if (st.tab === "req") A.listBookings().then(function (bk) { st.bookings = bk; render(); });
      else render();
      return;
    }
    if (b.hasAttribute("data-review")) { openReview(b.getAttribute("data-review")); return; }
    if (b.hasAttribute("data-addbase")) { st.setForm.bases.push({ name: "" }); st.setMsg = ""; render(); var ins = document.querySelectorAll("[data-base]"); if (ins.length) ins[ins.length - 1].focus(); return; }
    if (b.hasAttribute("data-rmbase")) { st.setForm.bases.splice(+b.getAttribute("data-rmbase"), 1); st.setMsg = ""; render(); return; }
    if (b.hasAttribute("data-saveset")) { saveSettings(b); return; }
    if (b.hasAttribute("data-addcrew")) { st.form = { name: "", email: "", role: "crew", company: "" }; drawAddForm(); return; }
    if (b.hasAttribute("data-cancel")) { st.form = null; closeSheets(); return; }
    if (b.hasAttribute("data-remove")) { openRemove(b.getAttribute("data-remove")); return; }
    if (b.hasAttribute("data-confirm-remove")) { A.removeCrew(b.getAttribute("data-confirm-remove")).then(function () { closeSheets(); return refreshAll(); }); return; }
    if (b.hasAttribute("data-nav")) { go(+b.getAttribute("data-nav")); return; }
    if (b.hasAttribute("data-today")) { st.ym = ymOf(todayStr()); load().then(function () { st.sel = todayStr(); render(); openAdminDay(); }); return; }
    if (b.hasAttribute("data-f")) { st.filter = b.getAttribute("data-f"); render(); return; }
    if (b.hasAttribute("data-pclose")) { st.sel = null; closeSheets(); markSel(); drawPanel(); return; }
    if (b.hasAttribute("data-d")) {
      var d = b.getAttribute("data-d");
      if (b.classList.contains("kday")) { st.sel = d; markSel(); drawPanel(); openAdminDay(); } else openPick(d);
    }
  });
  function openAdminDay() {
    if (window.matchMedia("(max-width:900px)").matches) { document.getElementById("panel").classList.add("open"); scrim.classList.add("open"); lockBody(true); }
  }
  app.addEventListener("change", function (e) {
    if (!e.target.hasAttribute("data-who")) return;
    startPick(e.target.value);
  });
  app.addEventListener("submit", function (e) {
    if (e.target.id !== "signupform") return;
    e.preventDefault();
    var fd = new FormData(e.target);
    st.signup.name = fd.get("name") || ""; st.signup.email = fd.get("email") || "";
    A.signup(st.signup.name, "", fd.get("website") || "", st.signup.email).then(function () { st.signup.done = true; renderSignup(); }, function (er) { st.signup.err = er.message; renderSignup(); });
  });
  document.addEventListener("keydown", function (e) {
    if (!st.pinFor || !document.querySelector(".pin-card")) return;
    if (/^\d$/.test(e.key)) pinKey(e.key); else if (e.key === "Backspace") pinKey("del");
  });
  boot();
  /* ---------- admin: manage crew (v1) ---------- */
  function pendingCount() { return st.bookings.filter(function (b) { return b.status === "pending"; }).length; }
  function tabsHtml(cur) {
    var pc = pendingCount(), t = [];
    if (st.user.role === "crew") t.push(["mine", "My availability"]);
    t.push(["cal", "Calendar"]); t.push(["req", "Requests" + (pc ? ' <span class="cnt">' + pc + "</span>" : "")]);
    if (isManager()) t.push(["crew", "Team"]);
    if (isAdmin()) t.push(["set", "Settings"]);
    return '<div class="tabs" role="tablist">' + t.map(function (x) { return '<button data-tab="' + x[0] + '" class="' + (cur === x[0] ? "on" : "") + '">' + x[1] + "</button>"; }).join("") + "</div>";
  }
  function headHtml(title) {
    return '<div class="ahead"><div><img class="brandlogo" src="logo.png" alt="WeBuild Media"><h1>' + title + '</h1></div><div class="right">' + (A.isMock ? '<span class="tag">Example data</span>' : "") +
      (isManager() ? '<button type="button" class="toolbtn sm" data-calsync>📅 Sync</button>' : "") + whoHtml() + '</div></div>';
  }
  function refreshAll() {
    return Promise.all([A.listCrew(), A.listCrew({ includeInactive: true, manage: true })]).then(function (r) { st.crew = r[0]; st.allCrew = r[1]; return load(); }).then(render);
  }
  function renderCrewList() {
    var order = { admin: 0, manager: 1, crew: 2, client: 3 };
    var sorted = st.allCrew.slice().sort(function (a, b) { return (order[a.role] || 0) - (order[b.role] || 0); });
    var team = sorted.filter(function (c) { return c.active && c.role !== "client"; }), clients = sorted.filter(function (c) { return c.active && c.role === "client"; }), gone = sorted.filter(function (c) { return !c.active && !c.pending; }), waiting = sorted.filter(function (c) { return c.pending && !c.active; });
    function card(c) {
      var u = rel(c.lastUpdated), isCli = c.role === "client";
      var badge = c.role === "manager" ? ' <span class="rolebadge mgr">Manager</span>' : c.role === "admin" ? ' <span class="rolebadge adm">Admin</span>' : isCli ? ' <span class="rolebadge cli">Client</span>' : "";
      var sub = !c.active ? "Removed · past data kept" : isCli ? "Appears in the client booking list" : u.text + (u.stale ? " ⚠" : "");
      return '<div class="crewcard' + (c.active ? "" : " gone") + '"><div class="pav" style="background:' + c.colour + '">' + esc((isCli && c.company ? c.company : c.name)[0].toUpperCase()) + '</div>' +
        '<div class="cinfo"><div class="nm">' + esc(isCli && c.company ? c.company : c.name) + badge + '</div><div class="em">' + (isCli ? esc(c.name) + " · " : "") + esc(c.email || "") + '</div><div class="lu' + (!isCli && u.stale && c.active ? " stale" : "") + '">' + sub + "</div></div>" +
        '<div class="pacts">' + (isAdmin() && c.active && (c.role === "admin" || c.role === "manager") ? '<button class="pinbtn" data-setpin="' + c.id + '">' + (c.has_pin ? "Change PIN" : "Set PIN") + "</button>" : "") +
        (!canManage(c) ? '<span class="locked">' + (c.role === "admin" ? "Owner" : st.user && c.id === st.user.id ? "You" : "Ken only") + "</span>"
          : c.active ? '<button class="rmbtn" data-remove="' + c.id + '">Remove</button>' : '<button class="rebtn" data-readd="' + c.id + '">Add back</button>') + "</div></div>";
    }
    function pendCard(c) {
      return '<div class="crewcard pending"><div class="pav" style="background:' + c.colour + '">' + esc(c.name[0].toUpperCase()) + '</div>' +
        '<div class="cinfo"><div class="nm">' + esc(c.name) + ' <span class="rolebadge pend">Pending</span></div><div class="em">' + esc(c.email || "") + '</div><div class="lu">Wants to join as crew</div></div>' +
        '<div class="pacts"><button class="okbtn" data-approve="' + c.id + '">Approve</button><button class="rmbtn" data-reject="' + c.id + '">Reject</button></div></div>';
    }
    app.innerHTML = '<div class="admin">' + headHtml("Manage team") + tabsHtml("crew") +
      '<div class="clist-head"><div><h2>Team (' + team.length + ')</h2><p>Everyone picks their name and sets their own availability. Add or remove crew, the PA and clients here. No emails are sent.</p></div><button class="addcrew" data-addcrew>+ Add person</button></div>' +
      (waiting.length ? '<div class="clist-head sub"><div><h2>Waiting for approval (' + waiting.length + ')</h2><p>New people who tapped “I’m new, add me”. Approve to add them as crew. They never become a manager this way.</p></div></div><div class="clist">' + waiting.map(pendCard).join("") + "</div>" : "") +
      '<div class="clist">' + (team.map(card).join("") || '<div class="empty">No crew yet.</div>') + "</div>" +
      '<div class="clist-head sub"><div><h2>Clients (' + clients.length + ')</h2><p>Clients type their own name, company, phone and email on the booking page, so you don’t need to add them here.</p></div></div>' +
      '<div class="clist">' + (clients.map(card).join("") || '<div class="empty">No clients yet. Tap “+ Add person” and choose Client.</div>') + "</div>" +
      (gone.length ? '<div class="clist-head sub"><h2>Removed (' + gone.length + ')</h2></div><div class="clist">' + gone.map(card).join("") + "</div>" : "") + "</div>";
  }
  var addSheet = el('<div class="sheet" role="dialog" aria-modal="true"></div>'); document.body.appendChild(addSheet);
  function openPinSheet(id) {
    var c = st.allCrew.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    st.pinSheet = { id: id, err: "" };
    addSheet.innerHTML = '<div class="grab"></div><div class="sheethead"><div><h2>' + (c.has_pin ? "Change" : "Set") + ' PIN for ' + esc(c.name) + '</h2><div class="sub">A 4-digit PIN. ' + esc(c.name) + ' will need to enter it again on each device.</div></div><button class="close" data-cancel aria-label="Close">✕</button></div>' +
      '<form id="pinform" novalidate><div class="field"><label for="np">New 4-digit PIN</label><input id="np" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="••••"></div>' +
      '<div id="pinerr"></div><button type="submit" class="btn">Save PIN</button><button type="button" class="clear" data-cancel>Cancel</button></form>';
    scrim.classList.add("open"); addSheet.classList.add("open"); lockBody(true);
  }
  function drawAddForm() {
    var f = st.form, role = f.role || "crew";
    var opts = [["crew", "Crew", "Sets their own availability"]];
    if (isAdmin()) opts.push(["manager", "Manager", "PA: manages team and requests"]);
    opts.push(["client", "Client", "Requests shoots"]);
    addSheet.innerHTML = '<div class="grab"></div><div class="sheethead"><div><h2>Add person</h2><div class="sub">No email is sent. They show up in the list straight away.</div></div><button class="close" data-cancel aria-label="Close">✕</button></div>' +
      '<form novalidate><div class="field"><label>Role</label><div class="roleseg n' + opts.length + '" role="radiogroup" aria-label="Role">' + opts.map(function (o) {
        return '<label class="roleopt' + (role === o[0] ? " on" : "") + '"><input type="radio" name="role" value="' + o[0] + '"' + (role === o[0] ? " checked" : "") + '><span class="t">' + o[1] + '</span><span class="d">' + o[2] + "</span></label>";
      }).join("") + "</div></div>" +
      '<div class="field"><label for="an">' + (role === "client" ? "Contact name" : "Name") + '</label><input id="an" name="name" autocomplete="off" placeholder="' + (role === "client" ? "e.g. Jo Hartley" : "e.g. Sam") + '" value="' + esc(f.name) + '"></div>' +
      (role === "client" ? '<div class="field"><label for="ac">Company</label><input id="ac" name="company" autocomplete="off" placeholder="e.g. Hartley Homes" value="' + esc(f.company || "") + '"></div>' : "") +
      '<div class="field"><label for="ae">Email</label><input id="ae" name="email" type="email" inputmode="email" autocomplete="off" placeholder="e.g. sam@example.com" value="' + esc(f.email || "") + '"></div>' +
      (role === "manager" ? '<div class="field"><label for="ap">4-digit PIN for this manager</label><input id="ap" name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="••••" value="' + esc(f.pin || "") + '"></div>' : "") +
      (f.err ? '<div class="err">' + esc(f.err) + "</div>" : "") +
      '<button type="submit" class="btn">Add person</button><button type="button" class="clear" data-cancel>Cancel</button></form>';
    scrim.classList.add("open"); addSheet.classList.add("open"); lockBody(true);
    setTimeout(function () { var i = addSheet.querySelector("#an"); if (i) i.focus(); }, 300);
  }
  addSheet.addEventListener("change", function (e) {
    if (e.target.name !== "role" || !st.form) return;
    var q = function (id) { var i = addSheet.querySelector(id); return i ? i.value : ""; };
    st.form.pin = q("#ap") || st.form.pin || ""; st.form.name = q("#an"); st.form.email = q("#ae"); st.form.company = q("#ac") || st.form.company || ""; st.form.role = e.target.value; st.form.err = "";
    drawAddForm();
  });
  addSheet.addEventListener("submit", function (e) {
    if (e.target.id === "pinform") {
      e.preventDefault();
      var pin = (new FormData(e.target).get("pin") || "").trim();
      A.setPin(st.pinSheet.id, pin).then(function () { st.pinSheet = null; closeSheets(); return refreshAll(); }, function (er) { addSheet.querySelector("#pinerr").innerHTML = '<div class="err">' + esc(er.message) + "</div>"; });
      return;
    }
    e.preventDefault();
    var fd = new FormData(e.target); var rl = fd.get("role"); if (rl === "manager" && !isAdmin()) rl = "crew";
    st.form = { name: fd.get("name"), email: fd.get("email"), role: rl === "manager" || rl === "client" ? rl : "crew", company: fd.get("company") || "", pin: fd.get("pin") || "" };
    A.addCrew(st.form.name, st.form.email, st.form.role, st.form.company, st.form.pin).then(function () { st.form = null; closeSheets(); return refreshAll(); },
      function (err) { st.form.err = err.message; drawAddForm(); });
  });
  addSheet.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-cancel")) { st.form = null; closeSheets(); }
    if (b.hasAttribute("data-confirm-remove")) A.removeCrew(b.getAttribute("data-confirm-remove")).then(function () { closeSheets(); return refreshAll(); });
  });
  function openRemove(id) {
    var c = st.allCrew.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    addSheet.innerHTML = '<div class="grab"></div><div class="sheethead"><div><h2>Remove ' + esc(c.name) + '?</h2><div class="sub">' + esc(c.email || "") + '</div></div><button class="close" data-cancel aria-label="Close">✕</button></div>' +
      '<ul class="rmlist"><li>They disappear from the Who are you? list straight away.</li>' + (c.role === "client" ? "<li>They no longer appear in the client booking list.</li><li>Their past requests are kept. You can add them back later.</li>" : "<li>They disappear from your calendar and “Who’s free?”.</li><li>Their past availability is kept, hidden, not deleted. You can add them back later.</li>") + '</ul>' +
      '<button class="btn danger" data-confirm-remove="' + c.id + '">Yes, remove ' + esc(c.name) + '</button><button class="clear" data-cancel>Cancel</button>';
    scrim.classList.add("open"); addSheet.classList.add("open"); lockBody(true);
  }
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !b.hasAttribute("data-readd")) return;
    var c = st.allCrew.filter(function (x) { return x.id === b.getAttribute("data-readd"); })[0];
    if (!c || !canManage(c)) return;
    A.addCrew(c.name, c.email, c.role === "manager" || c.role === "client" ? c.role : "crew", c.company || "").then(refreshAll);
  });
  /* ---------- shoot requests: review sheet (confirm with crew / decline) ---------- */
  function drow(l, v) { return v ? '<div class="drow"><div class="dl">' + l + '</div><div class="dv">' + v + "</div></div>" : ""; }
  function openReview(id) {
    var b = st.bookings.filter(function (x) { return x.id === id; })[0]; if (!b) return;
    closeSheets();
    st.review = { id: id, opts: null, crewId: null, declining: false, reason: "", err: "", busy: false };
    drawReview(); scrim.classList.add("open"); addSheet.classList.add("open"); lockBody(true);
    if (b.status === "pending" && isManager()) {
      A.getAvailability(st.crew.map(function (c) { return c.id; }), b.date, b.date).then(function (rows) {
        var crew = st.crew.map(function (c) {
          var ivs = []; rows.filter(function (r) { return r.userId === c.id && r.date === b.date; }).forEach(function (r) {
            if (r.kind === "allday") ivs.push([360, 1260]); else if (r.kind === "hours") r.slots.forEach(function (x) { ivs.push([x.start, x.end]); });
          });
          return { id: c.id, ivs: ivs };
        });
        var ok = CrewBook.assignable(CrewBook.applyBookings(crew, st.bookings.filter(function (x) { return x.date === b.date; }), b.id), b);
        var freeNoShoots = CrewBook.assignable(CrewBook.applyBookings(crew, [], b.id), b);
        if (!st.review || st.review.id !== id) return;
        st.review.all = st.crew.map(function (c) {
          var on = st.bookings.filter(function (x) { return x.id !== b.id && x.status === "confirmed" && x.crew_id === c.id && x.date === b.date; })[0];
          return { c: c, ok: ok.indexOf(c.id) >= 0, why: ok.indexOf(c.id) >= 0 ? "Free" : freeNoShoots.indexOf(c.id) >= 0 && on ? "On another shoot " + tm(on.start_min) + "–" + tm(on.start_min + on.length_min) + " · " + (on.suburb || on.client_company || "") : "Not available then" };
        });
        st.review.opts = st.crew.filter(function (c) { return ok.indexOf(c.id) >= 0; });
        st.review.crewId = st.review.opts.length === 1 ? st.review.opts[0].id : null;
        drawReview();
      });
    }
  }
  function drawReview() {
    var r = st.review, b = st.bookings.filter(function (x) { return x.id === r.id; })[0]; if (!b) return;
    var pend = b.status === "pending" && isManager(), phone = String(b.contact_phone || "").replace(/[^\d+]/g, "");
    var h = '<div class="grab"></div><div class="sheethead"><div><h2>' + (pend ? "Review request" : "Shoot details") + '</h2><div class="sub">' + esc(b.client_company || b.client_name) + " · requested by " + esc(b.client_name) + '</div></div><button class="close" data-cancel aria-label="Close">✕</button></div>' +
      '<div class="rvbody">' + drow("When", esc(longDate(b.date)) + "<br>" + esc(slotLabel({ start: b.start_min, end: b.start_min + b.length_min }))) + drow("Shoot", esc(b.shoot_type) + " · " + hrs(b.length_min)) +
      drow("Site", esc(b.site_address)) + drow("Travel", "about " + b.travel_min + " min each way (crew time held " + esc(tm(b.start_min - b.travel_min)) + "–" + esc(tm(b.start_min + b.length_min + b.travel_min)) + ")") +
      drow("Client", esc(b.client_name) + (b.client_company ? " · " + esc(b.client_company) : "") + (b.client_phone ? '<br><a href="tel:' + esc(String(b.client_phone).replace(/[^\d+]/g, "")) + '">' + esc(b.client_phone) + "</a>" : "") + (b.contact_email ? '<br><a href="mailto:' + esc(b.contact_email) + '">' + esc(b.contact_email) + "</a>" : "")) +
      drow("On site", esc(b.contact_name) + (phone ? ' · <a href="tel:' + esc(phone) + '">' + esc(b.contact_phone) + "</a>" : "")) +
      drow("Induction / PPE", esc(b.induction_notes)) + drow("Parking / access", esc(b.access_notes)) + drow("Notes", esc(b.notes)) +
      (b.status === "confirmed" ? drow("Crew", esc(crewName(b.crew_id))) : "") + (b.status === "declined" ? drow("Declined", esc(b.decline_reason || "No reason given")) : "") + "</div>";
    if (pend && !r.declining) {
      h += '<div class="psec">Assign crew <span class="req">required</span></div><div class="hint tight">Only crew free for the whole time, including travel, can be picked. Two shoots can run at once with different crew.</div>';
      if (!r.opts) h += '<div class="hint">Checking who’s free…</div>';
      else {
        if (!r.opts.length) h += '<div class="notice warn">No crew member is free for the whole time, including travel. You can decline, or ask the crew to update their availability.</div>';
        h += '<div class="crewpick">' + r.all.map(function (x) {
          return '<button type="button" class="cpk' + (r.crewId === x.c.id ? " on" : "") + (x.ok ? "" : " off") + '"' + (x.ok ? ' data-rv-crew="' + x.c.id + '"' : " disabled aria-disabled=\"true\"") + '><i class="dot" style="background:' + x.c.colour + '"></i><span class="cn">' + esc(x.c.name) + '</span><span class="cw">' + esc(x.why) + "</span>" + (r.crewId === x.c.id ? '<span class="tick">✓</span>' : "") + "</button>";
        }).join("") + "</div>";
      }
      h += (r.err ? '<div class="err">' + esc(r.err) + "</div>" : "") + '<button class="btn" data-rv-confirm' + (r.crewId && !r.busy ? "" : " disabled") + ">" + (r.busy ? "Confirming…" : "Confirm booking") + '</button><button class="clear dec" data-rv-decline>Decline…</button>';
    } else if (pend) {
      h += '<div class="psec">Decline this request</div><div class="field"><label for="rvr">Reason for the client (optional)</label><textarea id="rvr" rows="3" placeholder="e.g. Crew are booked that day. Try the following week.">' + esc(r.reason) + "</textarea></div>" +
        (r.err ? '<div class="err">' + esc(r.err) + "</div>" : "") + '<button class="btn danger" data-rv-send-decline' + (r.busy ? " disabled" : "") + '>Decline request</button><button class="clear" data-rv-back>Back</button>';
    } else h += '<button class="clear" data-cancel>Close</button>';
    addSheet.innerHTML = h;
  }
  addSheet.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b || !st.review) return; var r = st.review;
    if (b.hasAttribute("data-rv-crew")) { r.crewId = b.getAttribute("data-rv-crew"); drawReview(); }
    else if (b.hasAttribute("data-rv-decline")) { r.declining = true; r.err = ""; drawReview(); }
    else if (b.hasAttribute("data-rv-back")) { r.declining = false; r.err = ""; drawReview(); }
    else if (b.hasAttribute("data-rv-confirm") && !b.disabled) {
      r.busy = true; r.err = ""; drawReview();
      A.confirmBooking(r.id, r.crewId).then(function () { st.review = null; closeSheets(); return A.listBookings().then(function (bk) { st.bookings = bk; render(); }); }, function (er) { r.busy = false; r.err = er.message; drawReview(); });
    } else if (b.hasAttribute("data-rv-send-decline") && !b.disabled) {
      r.busy = true; r.err = ""; drawReview();
      A.declineBooking(r.id, r.reason).then(function () { st.review = null; closeSheets(); return A.listBookings().then(function (bk) { st.bookings = bk; render(); }); }, function (er) { r.busy = false; r.err = er.message; drawReview(); });
    }
  });
  addSheet.addEventListener("input", function (e) { if (st.review && e.target.id === "rvr") st.review.reason = e.target.value; });

  /* ---------- settings (admin only): travel bases ---------- */
  function renderSettings() {
    var f = st.setForm, msg = "";
    if (st.setMsg) { var p = st.setMsg.split(":"), k = p.shift(); msg = '<div class="cflash ' + esc(k) + '" role="status">' + esc(p.join(":")) + "</div>"; }
    var body;
    if (!f) body = '<div class="empty">' + (st.setMsg ? "" : "Loading…") + "</div>";
    else body = '<div class="setcard"><h2>Booking rules</h2><div class="field"><label for="snot">Minimum notice for client requests (hours)</label><input id="snot" class="setnum" data-num="min_notice_hours" type="number" inputmode="numeric" min="0" max="336" step="1" value="' + esc(f.min_notice_hours == null ? 48 : f.min_notice_hours) + '"></div><p class="hint">Clients can’t request a start time sooner than this (Melbourne time). 48 = two days.</p></div>' +
      '<div class="setcard"><h2>Travel bases</h2><p class="hint">Start times offered to clients leave room for travel there and back, measured from the <b>nearer</b> of these bases to the site address.</p>' +
      f.bases.map(function (b, i) { return '<div class="baserow"><input data-base="' + i + '" placeholder="Suburb, state, postcode" value="' + esc(b.name) + '" aria-label="Base address ' + (i + 1) + '"><button class="rmbtn" data-rmbase="' + i + '" aria-label="Remove base">Remove</button></div>'; }).join("") +
      '<button class="addtime" data-addbase>+ Add base</button>' +
      '<div class="field"><label for="sflat">If an address can’t be found, allow (minutes each way)</label><input id="sflat" class="setnum" data-num="flat_minutes" type="number" inputmode="numeric" min="15" max="180" step="5" value="' + esc(f.flat_minutes) + '"></div>' +
      '<details class="adv"><summary>Advanced</summary><div class="field"><label for="sspd">Average driving speed (km/h)</label><input id="sspd" class="setnum" data-num="speed_kmh" type="number" inputmode="numeric" value="' + esc(f.speed_kmh) + '"></div>' +
      '<div class="field"><label for="sfac">Road factor (× straight-line distance)</label><input id="sfac" class="setnum" data-num="factor" type="number" inputmode="decimal" step="0.1" value="' + esc(f.factor) + '"></div>' +
      '<div class="field"><label for="sbuf">Parking / loading each way (minutes)</label><input id="sbuf" class="setnum" data-num="buffer_min" type="number" inputmode="numeric" value="' + esc(f.buffer_min) + '"></div></details>' +
      '<button class="btn" data-saveset>Save settings</button></div>' +
      '<div class="setcard info"><h2>How travel time is worked out</h2><p>Straight-line distance from the nearest base to the site × ' + esc(f.factor) + ' (roads), at ' + esc(f.speed_kmh) + ' km/h, plus ' + esc(f.buffer_min) + ' min for parking, rounded up to 5 minutes. No paid map service is used. If an address can’t be found, the flat buffer above is used each way. Clients never see the bases.</p></div>';
    app.innerHTML = '<div class="admin">' + headHtml("Settings") + tabsHtml("set") + msg + body + "</div>";
  }
  function saveSettings(btn) {
    var f = st.setForm; btn.disabled = true; st.setMsg = "";
    A.saveSettings({ bases: f.bases.filter(function (b) { return String(b.name || "").trim(); }), flat_minutes: f.flat_minutes, factor: f.factor, speed_kmh: f.speed_kmh, buffer_min: f.buffer_min, geocode: f.geocode, min_notice_hours: f.min_notice_hours }).then(function (c) {
      st.setForm = JSON.parse(JSON.stringify(c)); st.setMsg = "ok:Saved. New start times use these bases straight away."; render();
    }, function (e) { st.setMsg = "warn:" + e.message; render(); });
  }
  app.addEventListener("input", function (e) {
    var t = e.target, f = st.setForm; if (!f || st.tab !== "set") return;
    if (t.hasAttribute("data-base")) f.bases[+t.getAttribute("data-base")].name = t.value;
    else if (t.hasAttribute("data-num")) f[t.getAttribute("data-num")] = t.value;
  });

  /* ---------- v2.4: calendar sync + repeat weekly (sheets) ---------- */
  var CALK = "wbm-crew-cal:";
  function openSheet2(draw) { closeSheets(); st.sheet2 = draw; draw(); scrim.classList.add("open"); addSheet.classList.add("open"); lockBody(true); }
  function calSaved(scope) { try { return localStorage.getItem(CALK + st.user.id + ":" + scope) || ""; } catch (e) { return ""; } }
  function openCal() { st.cal = { scope: "mine", url: "", exists: false, msg: "", busy: false }; openSheet2(drawCal); fetchCal(false); }
  function fetchCal(reset) {
    var c = st.cal; c.busy = true; c.msg = ""; drawCal();
    var saved = calSaved(c.scope);
    if (saved && !reset) { c.url = saved; c.exists = true; c.busy = false; drawCal(); return; }
    A.calLink(c.scope, reset).then(function (r) {
      c.busy = false;
      if (r.url) { c.url = r.url; c.exists = true; try { localStorage.setItem(CALK + st.user.id + ":" + c.scope, r.url); } catch (e) {} if (reset) c.msg = "New link made. The old link has stopped working."; }
      else { c.url = ""; c.exists = true; }
      drawCal();
    }, function (e) { c.busy = false; c.msg = e.message; drawCal(); });
  }
  function drawCal() {
    var c = st.cal, web = c.url.replace(/^https:/, "webcal:");
    var h = '<div class="grab"></div><div class="sheethead"><div><h2>Calendar sync</h2><div class="sub">See your shoots in Google or Apple Calendar. Updates by itself.</div></div><button class="close" data-cancel aria-label="Close">✕</button></div>';
    if (isManager()) h += '<div class="seg" role="group"><button type="button" class="' + (c.scope === "mine" ? "on" : "") + '" data-calscope="mine">My shoots</button><button type="button" class="' + (c.scope === "all" ? "on" : "") + '" data-calscope="all">All shoots</button></div>';
    h += '<div class="calbox">' + (c.busy ? '<div class="hint">Making your link…</div>' : c.url ? '<div class="calurl" id="calurl">' + esc(c.url) + "</div>" :
      '<div class="notice">You already have a link on another phone. Make a new one here (the old one stops working).</div>') + "</div>";
    if (c.url && !c.busy) h += '<button class="btn" data-calcopy>Copy link</button><a class="btn ghost" target="_blank" rel="noopener" href="https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(web) + '">Add to Google Calendar</a><a class="btn ghost" href="' + esc(web) + '">Add to Apple Calendar</a>';
    h += (c.msg ? '<div class="cflash ok" role="status">' + esc(c.msg) + "</div>" : "") + '<p class="hint">' + (c.scope === "all" ? "Every confirmed shoot, with who’s on it." : "Your confirmed shoots, plus the days you’ve marked free.") + ' Keep this link private: anyone with it can see these shoots.</p>' +
      '<button class="clear" data-calreset>' + (c.url ? "Reset link" : "Make a new link") + "</button>";
    addSheet.innerHTML = h;
  }
  var DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
  var RP = [["", "—"], ["am", "AM"], ["pm", "PM"], ["full", "Full"], ["na", "Off"]];
  function openRepeat() { st.rep = { pat: { 1: "full", 2: "full", 3: "full", 4: "am" }, weeks: 8, overwrite: false, msg: "", err: "", busy: false }; openSheet2(drawRepeat); }
  function drawRepeat() {
    var r = st.rep, n = Object.keys(r.pat).filter(function (k) { return r.pat[k]; }).length;
    var h = '<div class="grab"></div><div class="sheethead"><div><h2>Repeat weekly</h2><div class="sub">Set a usual week and fill the next few weeks in one go.</div></div><button class="close" data-cancel aria-label="Close">✕</button></div><div class="reptable">' +
      DAYS.map(function (d) { return '<div class="reprow"><span class="rd">' + d[1] + '</span><div class="repseg">' + RP.map(function (o) { return '<button type="button" class="' + ((r.pat[d[0]] || "") === o[0] ? "on" : "") + '" data-rp="' + d[0] + ":" + o[0] + '">' + o[1] + "</button>"; }).join("") + "</div></div>"; }).join("") +
      '</div><div class="hint tight">AM 7am–12pm · PM 12pm–5pm · Full 7am–5pm · — leaves the day as it is.</div>' +
      '<div class="field inline"><label for="rpw">For the next</label><select id="rpw" data-rpw>' + [2, 4, 6, 8, 10, 12, 16, 26].map(function (w) { return '<option value="' + w + '"' + (w === r.weeks ? " selected" : "") + ">" + w + " weeks</option>"; }).join("") + "</select></div>" +
      '<label class="chk"><input type="checkbox" data-rpo' + (r.overwrite ? " checked" : "") + '> Also replace days I’ve already set</label><p class="hint tight">Left unticked, days you’ve set one by one stay as they are. You can still change any single day afterwards.</p>' +
      (r.err ? '<div class="err">' + esc(r.err) + "</div>" : "") + (r.msg ? '<div class="cflash ok">' + esc(r.msg) + "</div>" : "") +
      '<button class="btn" data-rpsave' + (n && !r.busy ? "" : " disabled") + ">" + (r.busy ? "Saving…" : "Apply to " + r.weeks + " weeks") + "</button>";
    addSheet.innerHTML = h;
  }
  function presetRec(k) { if (k === "na") return { kind: "na", slots: [] }; var p = PRESETS.filter(function (x) { return x.id === k; })[0]; return { kind: "hours", slots: [{ start: p.start, end: p.end }] }; }
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-calsync")) openCal(); else if (b.hasAttribute("data-repeat")) openRepeat();
  });
  addSheet.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (st.sheet2 === drawCal && st.cal) {
      var c = st.cal;
      if (b.hasAttribute("data-calscope")) { c.scope = b.getAttribute("data-calscope"); c.url = ""; fetchCal(false); }
      else if (b.hasAttribute("data-calreset")) { if (!c.url || confirm("Make a new link? The old link will stop working in any calendar using it.")) fetchCal(true); }
      else if (b.hasAttribute("data-calcopy")) { (navigator.clipboard ? navigator.clipboard.writeText(c.url) : Promise.reject()).then(function () { c.msg = "Link copied."; drawCal(); }, function () { c.msg = "Press and hold the link to copy it."; drawCal(); }); }
    } else if (st.sheet2 === drawRepeat && st.rep) {
      var r = st.rep;
      if (b.hasAttribute("data-rp")) { var kv = b.getAttribute("data-rp").split(":"); r.pat[kv[0]] = kv[1]; r.msg = ""; drawRepeat(); }
      else if (b.hasAttribute("data-rpsave") && !b.disabled) {
        var pat = {}; Object.keys(r.pat).forEach(function (k) { if (r.pat[k]) pat[k] = presetRec(r.pat[k]); });
        r.busy = true; r.err = ""; drawRepeat();
        A.saveWeekly(pat, r.weeks, r.overwrite).then(function (x) { r.busy = false; r.msg = "Saved " + x.days + " days." + (x.skipped ? " Kept " + x.skipped + " days you’d already set." : ""); return load().then(function () { render(); drawRepeat(); }); }, function (er) { r.busy = false; r.err = er.message; drawRepeat(); });
      }
    }
  });
  addSheet.addEventListener("change", function (e) {
    if (!st.rep || st.sheet2 !== drawRepeat) return;
    if (e.target.hasAttribute("data-rpw")) { st.rep.weeks = +e.target.value; drawRepeat(); }
    else if (e.target.hasAttribute("data-rpo")) { st.rep.overwrite = e.target.checked; }
  });

  var oldClose = closeSheets;
  closeSheets = function () { oldClose(); addSheet.classList.remove("open"); st.sheet2 = null; };
})();
