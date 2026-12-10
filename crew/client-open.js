// Client area (role 'client'): merged free times only (no crew names), "Request a shoot" flow, and "My requests".
// Loaded before portal.js; portal.js calls CrewClientUI.show(user) when a signed-in client opens the portal.
(function (g) {
  var A = g.CrewAdapter, app = document.getElementById("app");
  var TZ = "Australia/Melbourne", MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var DAYN = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  var TYPES = ["Progress update", "Completion / handover", "Client testimonial", "Drone", "Social reels", "Ad creatives", "Other"];
  var OTHER_MAX = 100; // "Other: " + text is stored in shoot_type (server allows up to 120 chars)
  var LENGTHS = [[60, "1 hr"], [120, "2 hrs"], [180, "3 hrs"], [240, "Half day (4 hrs)"], [360, "6 hrs"], [480, "Full day (8 hrs)"]];
  var st = null;
  // Shoot type as saved with the request: "Other: <what they typed>" when Other is picked.
  function typeLabel(f) { var o = String(f.other || "").trim().replace(/\s+/g, " "); return f.type === "Other" && o ? "Other: " + o : f.type; }
  function otherMissing(f) { return f.type === "Other" && !String(f.other || "").trim(); }
  // Booking terms (keep TERMS_VERSION in sync with crew-open/index.ts and adapter-local.js). Plain wording approved by Ken 9 Dec 2026.
  // EDITABLE: change the wording below freely. If the meaning changes, bump TERMS_VERSION here, in crew-open TERMS_VERSION and in adapter-local.js.
  var TERMS_VERSION = "2026-12-10";
  function termsHtml() {
    return '<div class="tprompt"><b>If your shoot runs over the booked time, you will be charged for the extra time</b> at our current rates.</div>' +
      '<ul class="tlist">' +
      "<li>Travel times are estimates. Traffic, weather and site access can change them, and travel beyond your agreement may be charged.</li>" +
      "<li>Time spent waiting on site (access, inductions, delays not caused by us) counts toward your booked time.</li>" +
      "<li>Parking, tolls and site fees may be passed on if not covered in your agreement.</li>" +
      "<li>A request isn’t confirmed until we confirm it in the portal.</li>" +
      /* EDITABLE: cancellation / reschedule fee (added 10 Dec 2026) */
      "<li><b>A cancellation or reschedule within 48 hours of the shoot is charged 50% of the booked fee.</b></li>" +
      "<li>We may reschedule or stop filming for unsafe conditions or bad weather, and will work with you on a new time.</li>" +
      "<li>You’re responsible for having the site ready, access arranged and any required inductions/PPE details provided.</li>" +
      "</ul>";
  }
  var termsEl = document.createElement("div"); termsEl.className = "sheet terms"; termsEl.setAttribute("role", "dialog"); termsEl.setAttribute("aria-modal", "true"); termsEl.setAttribute("aria-labelledby", "tmh"); document.body.appendChild(termsEl);
  var tscrim = document.createElement("div"); tscrim.className = "scrim tscrim"; document.body.appendChild(tscrim);
  function openTerms(mode) { // mode: 'agree' (before sending) or 'read' (link)
    st.terms = { mode: mode, ticked: false }; drawTerms();
    tscrim.classList.add("open"); termsEl.classList.add("open"); document.body.classList.add("lock");
  }
  function closeTerms() { tscrim.classList.remove("open"); termsEl.classList.remove("open"); document.body.classList.remove("lock"); st.terms = null; }
  function drawTerms() {
    var t = st.terms, agree = t.mode === "agree";
    termsEl.innerHTML = '<div class="grab"></div><div class="sheethead"><div><h2 id="tmh">Before you send your request</h2><div class="sub">Please read our booking terms.</div></div><button class="close" data-tclose aria-label="Close">✕</button></div>' +
      '<div class="tbody">' + termsHtml() + "</div>" +
      (agree ? '<label class="tcheck' + (t.ticked ? " on" : "") + '"><input type="checkbox" id="tagree"' + (t.ticked ? " checked" : "") + '><span>I’ve read and agree to these booking terms</span></label>' +
        (st.form.err ? '<div class="err">' + esc(st.form.err) + "</div>" : "") +
        '<button type="button" class="btn" data-tsend' + (t.ticked && !st.form.busy ? "" : " disabled") + ">" + (st.form.busy ? "Sending…" : "Send request") + '</button><button type="button" class="clear" data-tclose>Back</button>'
        : '<button type="button" class="btn" data-tclose>Close</button>') +
      '<div class="tver">Booking terms · version ' + TERMS_VERSION + "</div>";
  }
  tscrim.addEventListener("click", closeTerms);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && st && st.terms) closeTerms(); });
  termsEl.addEventListener("change", function (e) { if (e.target.id === "tagree") { st.terms.ticked = e.target.checked; drawTerms(); var c = termsEl.querySelector("#tagree"); if (c) c.focus(); } });
  termsEl.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-tclose")) { closeTerms(); return; }
    if (b.hasAttribute("data-tsend") && !b.disabled && st.terms && st.terms.ticked) sendRequest();
  });
  function sendRequest() {
    var f = st.form; f.busy = true; f.err = ""; drawTerms();
    A.clientRequest({ date: f.date, start_min: f.start, length_min: f.len, shoot_type: typeLabel(f), site_address: f.address.trim(), contact_name: f.cname.trim(), contact_phone: f.cphone.trim(), induction_notes: f.induction.trim(), access_notes: f.access.trim(), notes: f.notes.trim(), terms_accepted: true, terms_version: TERMS_VERSION })
      .then(function () { closeTerms(); st.form = blankForm(); st.tab = "mine"; st.flash = "ok:Request sent. We’ve held that time and will confirm it shortly."; return Promise.all([loadMine(), loadMonth(), loadUpcoming()]); })
      .then(draw, function (er) { closeTerms(); f.busy = false; f.err = er.message; if (/just taken/.test(er.message)) resetStarts(f); draw(); });
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function today() { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date()); }
  function addDays(d, n) { var t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  function dow(s) { return new Date(s + "T00:00:00Z").getUTCDay(); }
  function shortDate(s) { return DAYN[dow(s)].slice(0, 3) + " " + (+s.slice(8)) + " " + MONTHS[+s.slice(5, 7) - 1].slice(0, 3); }
  function longDate(s) { return DAYN[dow(s)] + " " + (+s.slice(8)) + " " + MONTHS[+s.slice(5, 7) - 1]; }
  function tm(min) { var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 && h < 24 ? "pm" : "am"; return (h % 12 || 12) + (m ? ":" + pad(m) : "") + ap; }
  function span(a, b) { return tm(a) + "–" + tm(b); }
  function lenLabel(min) { var l = LENGTHS.filter(function (x) { return x[0] === min; })[0]; return l ? l[1] : (min / 60) + " hrs"; }
  function wins(d) { return d.windows.map(function (w) { return span(w.start, w.end); }).join(", "); }

  function blankForm(date) { return { type: "", len: 0, address: "", date: date || "", start: null, travel: null, starts: null, cname: "", cphone: "", induction: "", access: "", notes: "", err: "", busy: false }; }

  function show(user) {
    var t = today(), first = addDays(t, 1);
    if (!st || st.user.id !== user.id) st = { user: user, tab: "avail", ym: { y: +t.slice(0, 4), m: +t.slice(5, 7) - 1 }, days: {}, upcoming: [], mine: [], form: blankForm(), flash: "", loaded: false };
    st.user = user;
    var snap = A.csnapRead && !st.loaded ? A.csnapRead(user.email) : null, painted = false;
    if (snap) { st.upTo = snap.upTo || addDays(today(), 91); applyUp(snap.days); st.mine = snap.mine || []; if (snap.notice != null) A.minNoticeHours = snap.notice; st.loaded = true; painted = true; }
    // Real backend: ONE call (free days + my requests). Mock / older server: the three separate calls.
    var go = A.clientBoot ? A.clientBoot().then(function (r) { applyUp(r.days); st.mine = r.mine; }) : Promise.all([loadMonth(), loadUpcoming(), loadMine()]);
    go.then(function () { st.loaded = true; if (!(painted && st.tab === "request")) draw(); }, function (e) {
      if (painted) return;
      st.loaded = true; st.flash = "warn:" + (e && e.message || "Couldn’t load. Please refresh."); draw();
    });
    draw();
  }
  function monthBounds() { var y = st.ym.y, m = st.ym.m, n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return [y + "-" + pad(m + 1) + "-01", y + "-" + pad(m + 1) + "-" + pad(n)]; }
  // The 90-day list also covers the month on screen, so only far-away months need their own call.
  // Remember which dates the startup list covers (tomorrow .. +91 days). Months inside it are drawn from the list, even when it is empty.
  function applyUp(d) { st.upcoming = d; if (!st.upTo) st.upTo = addDays(today(), 91); st.days = {}; var b = monthBounds(); d.forEach(function (x) { if (x.date >= b[0] && x.date <= b[1]) st.days[x.date] = x; }); }
  function loadMonth() { var b = monthBounds(); if (st.upcoming && st.upTo && st.loaded && b[1] <= st.upTo && b[1] >= today()) { applyUp(st.upcoming); return Promise.resolve(); } return A.clientOverview(b[0], b[1]).then(function (d) { st.days = {}; d.forEach(function (x) { st.days[x.date] = x; }); }); }
  function loadUpcoming() { var f = addDays(today(), 1); return A.clientOverview(f, addDays(f, 90)).then(function (d) { applyUp(d); }); }
  function loadMine() { return A.clientMine().then(function (b) { st.mine = b; }); }

  function tabs() {
    var pend = st.mine.filter(function (b) { return b.status === "pending"; }).length;
    return '<div class="tabs" role="tablist">' + [["avail", "Availability"], ["request", "Request a shoot"], ["mine", "My requests" + (pend ? ' <span class="cnt">' + pend + "</span>" : "")]].map(function (t) {
      return '<button data-ctab="' + t[0] + '" class="' + (st.tab === t[0] ? "on" : "") + '">' + t[1] + "</button>";
    }).join("") + "</div>";
  }
  function flash() {
    if (!st.flash) return "";
    var p = st.flash.split(":"), kind = p.shift(), msg = p.join(":");
    return '<div class="cflash ' + esc(kind) + '" role="status">' + esc(msg) + "</div>";
  }
  function draw() {
    var h = '<div class="admin client"><div class="ahead"><div><img class="brandlogo" src="' + (g.CREW_ASSET_BASE || "") + 'logo.png" alt="WeBuild Media"><h1>Book a shoot</h1><p class="who">' + esc(st.user.company || st.user.name) + "</p></div>" +
      '<div class="right">' + (A.isMock ? '<span class="tag">Example data</span>' : "") + '<button class="signout" data-cswitch>Edit details</button></div></div>' + tabs() + flash();
    h += !st.loaded ? '<div class="empty">Loading…</div>' : st.tab === "avail" ? availHtml() : st.tab === "request" ? requestHtml() : mineHtml();
    app.innerHTML = h + "</div>";
  }

  /* ---- Availability ---- */
  function availHtml() {
    var y = st.ym.y, m = st.ym.m, n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7, t = today(), cells = "", i, d;
    for (i = 0; i < lead; i++) cells += '<div class="cc blank"></div>';
    for (d = 1; d <= n; d++) {
      var k = y + "-" + pad(m + 1) + "-" + pad(d), x = st.days[k];
      cells += x ? '<button class="cc av' + (k === t ? " today" : "") + '" data-creq="' + k + '" aria-label="' + esc(longDate(k)) + ", available " + esc(wins(x)) + '"><span class="n">' + d + '</span><span class="w">' + esc(wins(x)) + "</span></button>"
        : '<div class="cc' + (k <= t ? " past" : "") + (k === t ? " today" : "") + '"><span class="n">' + d + "</span></div>";
    }
    var keys = Object.keys(st.days).sort();
    return '<p class="cintro">These are the times our crew are free. Tap a day to request a shoot. We’ll confirm your request, and all times are Melbourne time.</p>' +
      '<div class="clayout"><div class="ccal"><div class="mnav2"><button data-cnav="-1" aria-label="Previous month"' + (monthBounds()[0] <= today() ? ' disabled aria-disabled="true"' : '') + '>‹</button><h2>' + MONTHS[m] + " " + y + '</h2><button data-cnav="1" aria-label="Next month">›</button></div>' +
      '<div class="cdow"><div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div><div>Sun</div></div><div class="cgrid">' + cells + "</div>" +
      '<div class="clegend"><span><i class="sw av"></i>Crew available</span><span><i class="sw"></i>Nothing listed</span></div></div>' +
      '<div class="clist2"><h2>Available in ' + MONTHS[m] + "</h2>" + (keys.length ? keys.map(function (k) {
        return '<div class="cday"><div class="dd">' + esc(shortDate(k)) + '</div><div class="dw">' + esc(wins(st.days[k])) + '</div><button class="mini" data-creq="' + k + '">Request</button></div>';
      }).join("") : '<div class="empty">Nothing listed for this month yet. Check the next month, or get in touch and we’ll see what we can do.</div>') + "</div></div>";
  }

  /* ---- Request form ---- */
  function chips(attr, items, cur) {
    return '<div class="chips">' + items.map(function (it) { return '<button type="button" class="chipb' + (String(cur) === String(it[0]) ? " on" : "") + '" data-' + attr + '="' + esc(it[0]) + '">' + esc(it[1]) + "</button>"; }).join("") + "</div>";
  }
  function dateOptions(f) {
    var opts = st.upcoming.filter(function (d) { return !f.len || d.windows.some(function (w) { return w.end - w.start >= f.len; }); });
    if (f.date && !opts.some(function (d) { return d.date === f.date; })) { var x = st.upcoming.filter(function (d) { return d.date === f.date; })[0]; if (x) opts.push(x); }
    opts.sort(function (a, b) { return a.date.localeCompare(b.date); });
    return '<option value="">Choose a date…</option>' + opts.map(function (d) { return '<option value="' + d.date + '"' + (d.date === f.date ? " selected" : "") + ">" + esc(shortDate(d.date)) + " · " + esc(wins(d)) + "</option>"; }).join("");
  }
  // Minimum notice (Settings › Booking rules, default 48 h). The server enforces it too.
  function noticeHtml() {
    var h = A.minNoticeHours == null ? 48 : +A.minNoticeHours; if (!h || !g.CrewBook) return "";
    var n = CrewBook.melNow(), m = Math.ceil((n.min + h * 60) / 30) * 30, d = addDays(n.date, Math.floor(m / 1440)); m = m % 1440;
    return '<div class="notice minnotice">⏱ We need at least <b>' + h + ' hours’ notice</b>. The earliest start you can request is <b>' + esc(shortDate(d)) + ", " + esc(tm(m)) + "</b>.</div>";
  }
  function requestHtml() {
    var f = st.form, ready = f.type && f.len && f.address.trim().length >= 8 && f.date;
    var h = noticeHtml() + '<form id="reqform" novalidate class="reqform">' +
      '<div class="step"><div class="stl"><b>1</b> What are we filming?</div>' + chips("ctype", TYPES.map(function (x) { return [x, x]; }), f.type) +
        (f.type === "Other" ? '<div class="field otherfld"><label for="rother">What would you like filmed?</label><input id="rother" name="other" maxlength="' + OTHER_MAX + '" autocomplete="off" placeholder="Tell us what you\u2019d like filmed" value="' + esc(f.other || "") + '" aria-describedby="rothererr">' +
          '<div class="err" id="rothererr"' + (f.otherErr ? "" : ' hidden') + '>Please tell us what you\u2019d like filmed.</div></div>' : "") + "</div>" +
      '<div class="step"><div class="stl"><b>2</b> How long do you think it will take?</div>' + chips("clen", LENGTHS, f.len) + '<div class="hint">An estimate is fine. We’ll confirm before the day.</div></div>' +
      '<div class="step"><div class="stl"><b>3</b> Where is the site?</div><div class="field"><label for="raddr">Site address</label><input id="raddr" name="address" autocomplete="street-address" placeholder="e.g. 14 Glenlyon Rd, Brunswick VIC 3056" value="' + esc(f.address) + '"></div>' +
      '<div class="hint">We include travel time from our base to your site when we work out which start times we can offer.</div></div>' +
      '<div class="step"><div class="stl"><b>4</b> Which day?</div><div class="field"><label for="rdate">Date</label><select id="rdate" name="date">' + dateOptions(f) + "</select></div>" +
      '<button type="button" class="btn ghost" data-cfind' + (ready && !f.busy ? "" : " disabled") + ">" + (f.busy ? "Checking…" : "Show start times") + "</button></div>";
    if (f.starts) {
      h += '<div class="step"><div class="stl"><b>5</b> Pick a start time</div>';
      if (!f.starts.length) h += '<div class="notice warn">Sorry, we can’t fit that shoot on ' + esc(longDate(f.date)) + (f.len > 240 ? ". Try a shorter estimate or another day." : ". Please try another day.") + "</div>";
      else {
        h += '<div class="hint">Each time already allows about ' + f.travel + ' min travel each way, so the crew arrive ready to film at your start time.</div>' +
          '<div class="chips">' + f.starts.map(function (s) { return '<button type="button" class="chipb time' + (f.start === s ? " on" : "") + '" data-cstart="' + s + '">' + esc(tm(s)) + '<small>to ' + esc(tm(s + f.len)) + "</small></button>"; }).join("") + "</div>";
      }
      h += "</div>";
    }
    if (f.start != null) {
      h += '<div class="step"><div class="stl"><b>6</b> Site details</div>' +
        '<div class="field"><label for="rcn">On-site contact name</label><input id="rcn" name="cname" autocomplete="off" value="' + esc(f.cname) + '"></div>' +
        '<div class="field"><label for="rcp">On-site contact phone</label><input id="rcp" name="cphone" type="tel" autocomplete="off" placeholder="04xx xxx xxx" value="' + esc(f.cphone) + '"></div>' +
        '<div class="field"><label for="rin">Induction / PPE requirements</label><textarea id="rin" name="induction" rows="2" placeholder="e.g. White card, hi-vis, steel caps, site induction on arrival">' + esc(f.induction) + "</textarea></div>" +
        '<div class="field"><label for="rac">Parking and access</label><textarea id="rac" name="access" rows="2" placeholder="e.g. Gate code, where to park, access times">' + esc(f.access) + "</textarea></div>" +
        '<div class="field"><label for="rno">Anything else we should know?</label><textarea id="rno" name="notes" rows="3" placeholder="Shots you want, who to interview, deadlines…">' + esc(f.notes) + "</textarea></div>" +
        '<div class="summary"><div><b>' + esc(typeLabel(f)) + "</b> · " + esc(lenLabel(f.len)) + "</div><div>" + esc(longDate(f.date)) + ", starting " + esc(tm(f.start)) + "</div><div>" + esc(f.address) + "</div>" +
        '<div class="by">Requesting as ' + esc(st.user.name) + (st.user.company ? ", " + esc(st.user.company) : "") + (st.user.email ? " · " + esc(st.user.email) : "") + "</div></div>" +
        (f.err ? '<div class="err">' + esc(f.err) + "</div>" : "") +
        '<div class="tline"><button type="button" class="tlink" data-terms>Booking terms</button><span>Apply to every request.</span></div>' +
        '<button type="submit" class="btn"' + (f.busy ? " disabled" : "") + ">" + (f.busy ? "Sending…" : "Send request") + '</button><p class="hint center">This is a request, not a booking yet. We’ll confirm it with you.</p></div>';
    } else if (f.err) h += '<div class="err">' + esc(f.err) + "</div>";
    return h + "</form>";
  }

  /* ---- My requests ---- */
  function statusBadge(b) { var m = { pending: ["Pending", "pend"], confirmed: ["Confirmed", "conf"], declined: ["Declined", "decl"], cancelled: ["Cancelled", "decl"] }[b.status] || [b.status, "pend"]; return '<span class="sbadge ' + m[1] + '">' + m[0] + "</span>"; }
  function mineHtml() {
    if (!st.mine.length) return '<div class="empty big">You haven’t requested a shoot yet.<br><button class="btn" data-ctab="request">Request a shoot</button></div>';
    return '<div class="mylist">' + st.mine.map(function (b) {
      return '<div class="mycard ' + b.status + '"><div class="mtop"><div><div class="md">' + esc(longDate(b.date)) + '</div><div class="mt">' + esc(span(b.start_min, b.start_min + b.length_min)) + " · " + esc(b.shoot_type) + "</div></div>" + statusBadge(b) + "</div>" +
        '<div class="mrow">' + esc(b.site_address) + '</div><div class="mrow sub">On site: ' + esc(b.contact_name) + " · " + esc(b.contact_phone) + "</div>" +
        (b.induction_notes ? '<div class="mrow sub">Induction / PPE: ' + esc(b.induction_notes) + "</div>" : "") + (b.access_notes ? '<div class="mrow sub">Access: ' + esc(b.access_notes) + "</div>" : "") + (b.notes ? '<div class="mrow sub">Notes: ' + esc(b.notes) + "</div>" : "") +
        (b.status === "pending" ? '<div class="mnote">We’re holding this time for you and will confirm shortly.</div>' : b.status === "confirmed" ? '<div class="mnote ok">Confirmed. We’ll see you on site.</div>' : b.decline_reason ? '<div class="mnote bad">' + esc(b.decline_reason) + "</div>" : '<div class="mnote bad">We couldn’t take this one. Please request another time.</div>') + "</div>";
    }).join("") + "</div>";
  }

  /* ---- events ---- */
  function resetStarts(f) { f.starts = null; f.start = null; f.travel = null; f.err = ""; }
  app.addEventListener("click", function (e) {
    if (!st || !st.user || !app.querySelector(".admin.client")) return;
    var b = e.target.closest("button"); if (!b) return;
    var f = st.form;
    if (b.hasAttribute("data-ctab")) { st.tab = b.getAttribute("data-ctab"); st.flash = ""; if (st.tab === "mine") loadMine().then(draw); draw(); return; }
    if (b.hasAttribute("data-cnav")) { if (b.disabled) return; var m = st.ym.m + (+b.getAttribute("data-cnav")), y = st.ym.y; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } st.ym = { y: y, m: m }; loadMonth().then(draw); return; }
    if (b.hasAttribute("data-creq")) { f.date = b.getAttribute("data-creq"); resetStarts(f); st.tab = "request"; st.flash = ""; draw(); window.scrollTo(0, 0); return; }
    if (b.hasAttribute("data-ctype")) {
        f.type = b.getAttribute("data-ctype"); f.otherErr = false; draw();
        if (f.type === "Other") { var oi = document.getElementById("rother"); if (oi) oi.focus({ preventScroll: true }); }
        return;
      }
    if (b.hasAttribute("data-clen")) { f.len = +b.getAttribute("data-clen"); resetStarts(f); draw(); return; }
    if (b.hasAttribute("data-cstart")) { f.start = +b.getAttribute("data-cstart"); f.err = ""; draw(); return; }
    if (b.hasAttribute("data-cfind")) {
      if (b.disabled) return; f.busy = true; f.err = ""; draw();
      A.clientSlots({ date: f.date, length_min: f.len, address: f.address.trim() }).then(function (r) { f.starts = r.starts; f.travel = r.travel_min; f.start = null; f.busy = false; draw(); },
        function (er) { f.busy = false; f.err = er.message; draw(); });
    }
  });
  app.addEventListener("input", function (e) {
    if (!st || !e.target.name || !app.querySelector(".reqform")) return;
    var f = st.form, n = e.target.name, v = e.target.value;
    if (n === "address") { f.address = v; if (f.starts) { resetStarts(f); draw(); var i = document.getElementById("raddr"); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } } else { var bt = app.querySelector("[data-cfind]"); if (bt) bt.disabled = !(f.type && f.len && v.trim().length >= 8 && f.date); } }
    else if (n === "cname") f.cname = v; else if (n === "cphone") f.cphone = v; else if (n === "induction") f.induction = v; else if (n === "access") f.access = v; else if (n === "notes") f.notes = v;
    else if (n === "other") { f.other = v; if (f.otherErr && v.trim()) { f.otherErr = false; var oe = document.getElementById("rothererr"); if (oe) oe.hidden = true; } var sb = app.querySelector(".summary b"); if (sb) sb.textContent = typeLabel(f); }
  });
  app.addEventListener("change", function (e) {
    if (!st || e.target.id !== "rdate") return;
    st.form.date = e.target.value; resetStarts(st.form); draw();
  });
  app.addEventListener("submit", function (e) {
    if (e.target.id !== "reqform") return; e.preventDefault();
    var f = st.form; if (f.busy) return;
    if (otherMissing(f)) { f.otherErr = true; draw(); var ob = document.getElementById("rother"); if (ob) { ob.scrollIntoView({ block: "center" }); ob.focus({ preventScroll: true }); } return; }
    if (!f.cname.trim() || f.cphone.replace(/\D/g, "").length < 8) { f.err = "Please enter the on-site contact’s name and phone number."; draw(); return; }
    f.err = ""; openTerms("agree"); // pop-up: must tick the booking terms before the request is sent
  });
  app.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (b && b.hasAttribute("data-terms") && st) openTerms("read");
  });

  g.CrewClientUI = { show: show };
})(window);
