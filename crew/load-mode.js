// Mode switch (one setting). config.js sets window.CREW_CONFIG = { url, anonKey, mode: "open" | "login" }.
//   "open"  (default) = no login: who-are-you picker + PIN for Ken/PA, client page /book/ (was /crew/book/, which now forwards to /book/)  -> crew-open function
//   "login"           = the earlier Supabase magic-link login (crew-admin / crew-client functions)
// No config.js (local mock) = mock data with the open-mode screens.
// Script tags are written in order so each file loads before the next one runs.
(function () {
  var base = window.CREW_ASSET_BASE || "", cfg = window.CREW_CONFIG || {};
  var login = !!cfg.url && cfg.mode === "login";
  var page = document.documentElement.getAttribute("data-page") || "team"; // "team" = /crew/, "book" = /book/
  window.CREW_MODE = login ? "login" : "open";
  // Speed: only load what the page needs. The 46 KB mock adapter is for the local demo only (no config.js), and the team page never needs the client screens.
  var real = !!cfg.url, files = ["booklogic.js"];
  if (!real || login) files.push("adapter-local.js");
  if (login) files = files.concat(["vendor/supabase.js", "adapter-login.js", "client-login.js", "portal-login.js"]);
  else {
    files.push("adapter-open.js");
    if (page === "book") files.push("client-open.js", "book/book.js"); else files.push("portal-open.js");
  }
  document.write(files.map(function (f) { return '<script src="' + base + f + '"><\/script>'; }).join("\n"));
})();
