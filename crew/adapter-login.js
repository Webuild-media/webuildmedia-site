// REAL backend adapter (Supabase). NOT loaded by the local mock; index.html loads adapter-local.js.
// Exposes the same CrewAdapter interface as the mock:
//   getSession, requestMagicLink, signOut, listCrew({includeInactive}), getAvailability, saveDay, addCrew, removeCrew
// Config comes from build-time env vars, never from a committed file:
//   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (publishable key; safe in the browser because RLS protects data)
// Needs the supabase-js library on the page (window.supabase) or an import in the Next.js port.
(function (g) {
  var cfg = g.CREW_CONFIG || {};
  if (!cfg.url || !cfg.anonKey || !g.supabase) return; // mock mode
  var sb = g.supabase.createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,      // keep the session in this browser's localStorage across visits
      autoRefreshToken: true,    // silently renew the short-lived access token with the refresh token
      detectSessionInUrl: true,  // finish sign-in when the user arrives from the email link
      storageKey: "wbm-crew-auth"
    }
  });
  var PALETTE = ["#f26b1d", "#2f6fe4", "#2e9e5b", "#8b5cf6", "#d6336c", "#0d9488"];
  var SOFT = { "#f26b1d": ["#fde7d8", "#c8500c"], "#2f6fe4": ["#dfe9fb", "#1f4fb0"], "#2e9e5b": ["#dcf3e4", "#1c6b3d"], "#8b5cf6": ["#ece5fd", "#5b35b0"], "#d6336c": ["#fbdde8", "#9b1c4b"], "#0d9488": ["#d5f2ee", "#0a665e"] };
  function toPerson(p) {
    var c = p.colour || PALETTE[0], s = SOFT[c] || ["#eee", c];
    return { id: p.id, name: p.name, email: p.email, role: p.role, active: p.active, colour: c, soft: s[0], deep: s[1], lastUpdated: p.last_updated_at, company: p.company || "" };
  }
  function fromRow(r) { return { userId: r.user_id, date: r.date, kind: r.kind, slots: r.slots || [], updatedAt: r.updated_at }; }
  // Calls an Edge Function and surfaces the function's own error message (supabase-js hides it inside error.context).
  function call(fn, body) {
    return sb.functions.invoke(fn, { body: body }).then(function (r) {
      if (r.error) {
        if (r.error.context && r.error.context.json) return r.error.context.json().then(function (j) { throw new Error((j && j.error) || "Something went wrong."); }, function () { throw new Error("Something went wrong."); });
        throw new Error(r.error.message || "Something went wrong.");
      }
      if (r.data && r.data.error) throw new Error(r.data.error);
      return r.data;
    });
  }
  function callAdmin(body) { return call("crew-admin", body); }
  function callClient(body) { return call("crew-client", body); }

  // Read-only health check: do the tables exist, and is the public schema reachable?
  function checkBackend() {
    return sb.from("profiles").select("id").limit(1).then(function (r) {
      if (!r.error) return { ok: true, tables: true };
      var code = r.error.code || "";
      if (code === "PGRST205" || /schema cache/.test(r.error.message || "")) return { ok: true, tables: false };
      return { ok: false, tables: null, error: r.error.message };
    }, function (e) { return { ok: false, tables: null, error: String(e && e.message || e) }; });
  }

  g.CrewAdapter = {
    isMock: false,
    checkBackend: checkBackend,
    // Long-lived session: supabase-js restores it from localStorage and refreshes it.
    // If the profile is inactive (removed), sign out and report blocked.
    getSession: function () {
      return sb.auth.getSession().then(function (r) {
        var s = r.data.session; if (!s) return null;
        return sb.from("profiles").select("*").eq("id", s.user.id).maybeSingle().then(function (p) {
          if (!p.data || !p.data.active) return sb.auth.signOut().then(function () { return { blocked: true }; });
          return toPerson(p.data);
        });
      });
    },
    requestMagicLink: function (email) {
      return sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: false, emailRedirectTo: "https://webuildmedia.com.au/crew/" } })
        .then(function (r) { if (r.error) throw r.error; });
    },
    signOut: function () { return sb.auth.signOut(); },
    listCrew: function (opts) {
      var q = sb.from("profiles").select("*");
      if (!(opts && opts.manage)) q = q.eq("role", "crew");
      q = q.order("name");
      if (!(opts && opts.includeInactive)) q = q.eq("active", true);
      return q.then(function (r) { if (r.error) throw r.error; return r.data.map(toPerson); });
    },
    getAvailability: function (ids, from, to) {
      return sb.from("availability").select("*").in("user_id", ids).gte("date", from).lte("date", to)
        .then(function (r) { if (r.error) throw r.error; return r.data.map(fromRow); });
    },
    saveDay: function (userId, date, rec) {
      if (!rec) return sb.from("availability").delete().eq("user_id", userId).eq("date", date).then(function (r) { if (r.error) throw r.error; });
      return sb.from("availability").upsert({ user_id: userId, date: date, kind: rec.kind, slots: rec.slots, updated_at: new Date().toISOString() })
        .then(function (r) { if (r.error) throw r.error; });
    },
    addCrew: function (name, email, role, company) { return callAdmin({ action: "invite", name: name, email: email, role: role === "manager" || role === "client" ? role : "crew", company: company || "" }); },
    removeCrew: function (id) { return callAdmin({ action: "remove", userId: id }); },

    // ---- bookings + settings (v1.2) ----
    // Admin / manager: all requests (RLS lets only them read), confirm (assign crew) or decline. Admin: travel settings.
    listBookings: function () {
      return sb.from("bookings").select("*").order("date").order("start_min").then(function (r) { if (r.error) throw r.error; return r.data; });
    },
    confirmBooking: function (id, crewId) { return callAdmin({ action: "confirm_booking", bookingId: id, crewId: crewId }); },
    declineBooking: function (id, reason) { return callAdmin({ action: "decline_booking", bookingId: id, reason: reason || "" }); },
    getSettings: function () {
      return sb.from("settings").select("value").eq("key", "travel").maybeSingle().then(function (r) { if (r.error) throw r.error; return r.data ? r.data.value : null; });
    },
    saveSettings: function (travel) { return callAdmin({ action: "save_settings", travel: travel }).then(function (r) { return r.travel; }); },
    // Client: merged free windows (no names), start-time options for an address + length, request, own requests.
    clientOverview: function (from, to) { return callClient({ action: "overview", from: from, to: to }).then(function (r) { return r.days; }); },
    clientSlots: function (q) { return callClient({ action: "slots", date: q.date, length_min: q.length_min, address: q.address }); },
    clientRequest: function (f) { return callClient(Object.assign({ action: "request" }, f)); },
    clientMine: function () { return callClient({ action: "mine" }).then(function (r) { return r.bookings; }); }
  };
})(window);
