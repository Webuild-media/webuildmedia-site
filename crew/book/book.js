// Client booking page (/crew/book/). No login: the client types their name, company name, phone number and email.
// The details are remembered on that device ("Edit details" changes them). "My requests" shows requests matching that email or phone.
(function () {
  var A = window.CrewAdapter, app = document.getElementById("app"), mockbar = document.getElementById("mockbar");
  var form = { name: "", company: "", phone: "", email: "", err: "" };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function boot() {
    if (A.isMock) { mockbar.hidden = false; mockbar.innerHTML = 'MOCK ONLY – example data, nothing is saved to a real server. <button data-reset>Reset sample data</button>'; }
    A.getDetails().then(function (d) {
      if (d) return window.CrewClientUI.show({ id: "typed", name: d.name, company: d.company, email: d.email, phone: d.phone });
      details();
    }, function (e) { app.innerHTML = '<div class="login"><div class="card"><h1>Can’t load right now</h1><p>' + esc(e.message || "Please check your connection and refresh.") + "</p></div></div>"; });
  }
  function details() {
    var f = form;
    app.innerHTML = '<div class="login"><div class="card"><img class="brandlogo login-logo" src="' + (window.CREW_ASSET_BASE || "../") + 'logo.png" alt="WeBuild Media">' +
      '<h1>Book a shoot</h1><p>Tell us who you are, then see free times and send a request. Your details are remembered on this device.</p>' +
      '<form id="detailsform" novalidate>' +
      '<div class="field"><label for="dn">Your name</label><input id="dn" name="name" autocomplete="name" value="' + esc(f.name) + '"></div>' +
      '<div class="field"><label for="dc">Company name</label><input id="dc" name="company" autocomplete="organization" value="' + esc(f.company) + '"></div>' +
      '<div class="field"><label for="dp">Phone number</label><input id="dp" name="phone" type="tel" inputmode="tel" autocomplete="tel" value="' + esc(f.phone) + '"></div>' +
      '<div class="field"><label for="de">Email</label><input id="de" name="email" type="email" inputmode="email" autocomplete="email" value="' + esc(f.email) + '"></div>' +
      '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      (f.err ? '<div class="err" role="alert">' + esc(f.err) + "</div>" : "") +
      '<button type="submit" class="btn">Continue</button></form></div></div>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-reset")) A.resetMock().then(boot);
    else if (b.hasAttribute("data-cswitch")) A.getDetails().then(function (d) { if (d) form = { name: d.name, company: d.company, phone: d.phone, email: d.email, err: "" }; A.clearDetails().then(boot); });
  });
  document.addEventListener("submit", function (e) {
    if (e.target.id !== "detailsform") return;
    e.preventDefault();
    var fd = new FormData(e.target);
    form.name = fd.get("name") || ""; form.company = fd.get("company") || ""; form.phone = fd.get("phone") || ""; form.email = fd.get("email") || "";
    if (fd.get("website")) return;
    A.saveDetails(form).then(boot, function (er) { form.err = er.message; details(); });
  });
  boot();
})();
