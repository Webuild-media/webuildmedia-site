// Client booking page (/crew/book/). No login: the client picks their company from the list of signed-on clients.
// The choice is remembered on that device; "Change company" switches it.
(function () {
  var A = window.CrewAdapter, app = document.getElementById("app"), mockbar = document.getElementById("mockbar");
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function boot() {
    if (A.isMock) { mockbar.hidden = false; mockbar.innerHTML = 'MOCK ONLY – example data, nothing is saved to a real server. <button data-reset>Reset sample data</button>'; }
    Promise.all([A.getClient(), A.clientCompanies()]).then(function (r) {
      if (r[0]) return window.CrewClientUI.show(r[0]);
      picker(r[1]);
    }, function (e) { app.innerHTML = '<div class="login"><div class="card"><h1>Can’t load right now</h1><p>' + esc(e.message || "Please check your connection and refresh.") + "</p></div></div>"; });
  }
  function picker(list) {
    app.innerHTML = '<div class="login"><div class="card"><img class="brandlogo login-logo" src="../logo.png" alt="WeBuild Media">' +
      '<h1>Book a shoot</h1><p>Which company are you booking for? Tap your company to see free times and send a request. It is remembered on this device.</p>' +
      '<div class="picklist">' + list.map(function (c) {
        return '<button class="pickp" data-cpick="' + c.id + '"><span class="pav" style="background:#8b5cf6">' + esc(c.company[0]) + "</span><span>" + esc(c.company) + "</span><small>" + esc(c.name) + "</small></button>";
      }).join("") + "</div>" +
      (list.length ? "" : '<p class="blocked">No clients are set up yet. Please contact WeBuild Media.</p>') +
      '<p class="pickfoot">Not on the list? Contact WeBuild Media and we’ll add you.</p></div></div>';
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-reset")) A.resetMock().then(boot);
    else if (b.hasAttribute("data-cpick")) A.setClient(b.getAttribute("data-cpick")).then(boot);
    else if (b.hasAttribute("data-cswitch")) A.clearClient().then(boot);
  });
  boot();
})();
