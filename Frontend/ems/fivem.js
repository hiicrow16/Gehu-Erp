// HIICROW EMS Command: the FiveM ↔ Discord ↔ website link (docs/ems-fivem.md). The FiveM monitor, game servers and
// their keys, duty rules (MODE A / MODE B), game-character links on member profiles, the sync log with approvals, and
// the duty status shown to each member. Every value comes from the server: nothing here is estimated or simulated.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var VIA = { web: "website", discord: "Discord", game: "in game", added: "added by command" };
  var yesNo = function (b, yes, no, kindNo) { return b ? E.badge(yes, "good") : E.badge(no, kindNo || "plain"); };
  var fivemBadge = function (s) { return { connected: E.badge("In game", "good"), stale: E.badge("Server not reporting", "warn"), offline: E.badge("Not in game", "plain") }[s] || E.badge(s, "plain"); };

  E.navItem({ group: "Duty", href: "/ems/admin/fivem", label: "FiveM monitor", icon: "chart", show: function () { return E.can("fivem.monitor"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/fivem/setup", label: "FiveM servers & rules", icon: "gear", show: function () { return E.can("int.fivem"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/sync", label: "Sync log & approvals", icon: "log", show: function () { return E.canAny("int.synclogs", "sync.approve", "fivem.monitor"); } });

  // live: the backend sends "fivem" when anyone's game or counting state changes; also refresh every 30 s
  function liveRefresh(path) {
    var t = 0, again = function () { clearTimeout(t); t = setTimeout(function () { if (location.pathname === path && !$("#modal:not([hidden])")) E.route(); }, 700); };
    var poll = setInterval(again, 30e3), h = function () { again(); };
    if (E.sock) E.sock.on("fivem", h);
    E.onLeave(function () { clearInterval(poll); clearTimeout(t); if (E.sock) E.sock.off("fivem", h); });
  }
  var tick = 0;
  function timers() { clearInterval(tick); tick = setInterval(function () { $$("[data-fsince]").forEach(function (el) { el.textContent = F.hours((Date.now() - new Date(el.dataset.fsince)) / 1000); }); }, 1000); E.onLeave(function () { clearInterval(tick); }); }

  /* ======================= the monitor ======================= */
  E.page(/^\/ems\/admin\/fivem$/, function () {
    var show = E.params().get("show") || "";
    return Promise.all([E.api("GET", "/fivem/monitor"), E.can("fivem.link") ? E.api("GET", "/fivem/unlinked") : null]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      var c = d.counts, rules = d.rules, unl = r[1] && r[1].success ? r[1].items : [];
      var stat = function (k, v, h, key) { return '<a class="stat" href="/ems/admin/fivem' + (key ? "?show=" + key : "") + '" style="text-decoration:none' + (show === key && key ? ";outline:2px solid var(--pri)" : "") + '"><span>' + k + "</span><b>" + v + "</b>" + (h ? "<small>" + h + "</small>" : "") + "</a>"; };
      var rows = d.rows.filter(function (x) {
        return !show || (show === "counting" && x.counting) || (show === "ingame" && x.fivem === "connected") || (show === "notonduty" && x.fivem === "connected" && !x.emsDuty) || (show === "offline" && x.emsDuty && x.fivem !== "connected");
      });
      var noServer = !d.servers.length, anyReporting = d.servers.some(function (s) { return !s.stale && s.lastHeartbeat; });
      var head = '<div class="page-head"><div><h1>FiveM monitor</h1><p class="sub">Who is in the game, on PHMC duty, and earning eligible hours right now. Updates live.</p></div>' + (E.can("int.fivem") ? '<a class="btn" href="/ems/admin/fivem/setup">Servers &amp; rules</a>' : "") + "</div>";
      var pending = noServer ? '<div class="msg warn">Pending: no game server is connected. Install the <b>phmc_ems_bridge</b> resource on the FiveM server and register it on <a href="/ems/admin/fivem/setup">FiveM servers &amp; rules</a>. Until then nothing here comes from the game.</div>'
        : !anyReporting ? '<div class="msg warn">No game server is reporting right now. In-game hours are paused for everyone until a heartbeat arrives.</div>' : "";
      var rulesLine = '<p class="muted small">Hours count from <b>' + (rules.requireFiveM ? "verified in-game time" : "PHMC duty on the website") + "</b>" + (rules.requireFiveM && rules.requiredSince ? " (since " + F.dt(rules.requiredSince) + ")" : "") + " · " + (rules.requireJobDuty ? "MODE A: framework job duty required" : "MODE B: framework job duty not required") + " · EMS jobs: " + esc(rules.emsJobs.join(", ")) + " · a server is marked not reporting after " + rules.staleTimeout + " s without a heartbeat.</p>";
      var servers = d.servers.length ? E.table(["Server", "Framework", "Players", "Staff", "Last heartbeat", "State"], d.servers.map(function (s) {
        return ["<b>" + esc(s.name) + '</b> <span class="muted small mono">' + esc(s.key) + "</span>", esc(s.framework || "–") + (s.resourceVersion ? ' <span class="muted small">v' + esc(s.resourceVersion) + "</span>" : ""), s.stale ? "–" : s.playerCount, s.staff, s.lastHeartbeat ? F.ago(s.lastHeartbeat) : "never",
          !s.active ? E.badge("Switched off", "plain") : !s.lastHeartbeat ? E.badge("Pending: never connected", "warn") : s.stale ? E.badge("Not reporting" + (s.staleSince ? " since " + F.time(s.staleSince) : ""), "bad") : E.badge("Reporting", "good")];
      })) : "";
      var table = E.table(["Member", "Rank", "Character", "Job", "Job duty", "PHMC duty", "FiveM", "Eligible hours"], rows.map(function (x) {
        return ['<a href="/ems/roster/' + x.member.id + '">' + esc(x.member.fullName) + "</a>" + (x.member.callSign ? ' <span class="muted small">' + esc(x.member.callSign) + "</span>" : ""), E.rankChip(x.rank), esc(x.character || "–"),
          x.job ? esc(x.job) + (x.grade ? ' <span class="muted small">' + esc(x.grade) + "</span>" : "") : "–", x.jobDuty == null ? "–" : yesNo(x.jobDuty, "On", "Off"),
          x.emsDuty ? E.badge("On · " + (VIA[x.via] || x.via), "good") : E.badge("Off", "plain"), fivemBadge(x.fivem) + (x.fivem !== "offline" && x.server ? ' <span class="muted small">' + esc(x.server) + "</span>" : ""),
          x.counting ? '<b data-fsince="' + x.countingSince + '">' + F.hours(x.eligibleSeconds) + '</b> <span class="muted small">since ' + F.time(x.countingSince) + "</span>" : '<span class="muted">not counting</span>'];
      }), E.empty(show ? "No one matches" : "No staff in the game or on duty", show ? "Try another filter." : ""));
      var unlinked = E.can("fivem.link") && unl.length ? '<div class="card" style="margin-top:14px"><h2>In the game, not linked (' + unl.length + ')</h2><p class="muted small">Players on an EMS job whose character isn\'t linked to a PHMC member. Their time never counts. Link them from the member\'s profile (Game characters).</p>' +
        E.table(["Character", "Citizen ID", "Job", "Server", "Since"], unl.map(function (u) { return [esc(u.charName || "–"), '<span class="mono">' + esc(u.citizenId) + "</span>" + (u.linkedElsewhere ? " " + E.badge("linked to someone else", "warn") : ""), esc(u.job), esc(u.server), F.ago(u.since)]; })) + "</div>" : "";
      return head + pending +
        '<div class="grid g4">' + stat("Players online", c.players, "", "") + stat("Staff in game", c.staffInGame, "", "ingame") + stat("On PHMC duty", c.onDuty, "", "") + stat("Hours counting", c.counting, "", "counting") + "</div>" +
        '<div class="grid g3" style="margin-top:10px">' + stat("In game, not on duty", c.inGameNotOnDuty, "", "notonduty") + stat("On duty, not in game", c.onDutyOffline, "not earning hours", "offline") + stat("Unlinked characters", c.unlinked, "", "") + "</div>" +
        rulesLine + (servers ? '<div class="card" style="margin-top:6px"><h2>Game servers</h2>' + servers + "</div>" : "") +
        '<div class="card" style="margin-top:14px"><div class="spread"><h2 style="margin:0">Staff' + (show ? " · filtered" : "") + "</h2>" + (show ? '<a href="/ems/admin/fivem" class="small">Show everyone</a>' : "") + "</div>" + table + "</div>" + unlinked +
        '<p class="muted small">Last sync event: ' + (d.lastSync ? F.ago(d.lastSync) : "none yet") + '. Times are in ' + esc(E.tzName()) + "; stored in UTC.</p>";
    });
  }, { title: "FiveM monitor", perm: "fivem.monitor", after: function () { liveRefresh("/ems/admin/fivem"); timers(); } });

  /* ======================= servers, keys and duty rules ======================= */
  function secretDialog(title, key, secret) {
    return E.dialog({ title: title, wide: true, ok: false, cancel: "I've saved it", body: '<div class="form"><div class="msg warn">This key is shown <b>once</b>. EMS Command keeps only a fingerprint of it. If it\'s lost, make a new one.</div>' +
      '<p style="margin:0">On the game server, add this line to <code>server.cfg</code> (use <code>set</code>, never <code>setr</code>, so players can\'t read it):</p><div class="link-box"><input class="in mono" readonly value="' + esc('set phmc_ems_secret "' + secret + '"') + '"><button type="button" class="btn" data-copy>Copy</button></div>' +
      '<p style="margin:0">and in <code>phmc_ems_bridge/config.lua</code> set <code>Config.ServerId = \'' + esc(key) + "'</code>. Then restart the resource.</p></div>",
      onOpen: function (f) { var b = $("[data-copy]", f); b.onclick = function () { var i = b.previousElementSibling; i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.resolve(document.execCommand("copy"))).then(function () { E.toast("Copied."); }); }; } });
  }
  E.page(/^\/ems\/admin\/fivem\/setup$/, function () {
    return Promise.all([E.api("GET", "/fivem/servers"), E.api("GET", "/fivem/settings"), E.api("GET", "/fivem/commands")]).then(function (r) {
      var sv = r[0], st = r[1], cmd = r[2]; if (!sv.success) return E.errorBox(sv); if (!st.success) return E.errorBox(st);
      var s = st.settings; E._fs = s;
      var anyReporting = sv.items.some(function (x) { return x.active && !x.stale && x.lastHeartbeat; });
      var servers = '<div class="card"><div class="spread" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Game servers</h2><div class="row">' + (anyReporting ? E.badge("Connected", "good") : E.badge("Pending: not connected", "warn")) + '<button class="btn pri" data-addsv>Add a game server</button></div></div>' +
        '<p class="muted small">Each FiveM server running <b>phmc_ems_bridge</b> gets its own ID and key. Every request it sends is signed with that key and can\'t be replayed. QBCore and Qbox are supported by one resource; the framework each server reports is shown here.</p>' +
        (sv.items.length ? E.table(["Server", "Framework", "Last heartbeat", "State", ""], sv.items.map(function (x) {
          return ["<b>" + esc(x.name) + '</b> <span class="muted small mono">' + esc(x.key) + "</span>", esc(x.framework || "–") + (x.resourceVersion ? ' <span class="muted small">v' + esc(x.resourceVersion) + "</span>" : ""), x.lastHeartbeat ? F.ago(x.lastHeartbeat) : "never",
            !x.active ? E.badge("Switched off", "plain") : !x.lastHeartbeat ? E.badge("Pending: never connected", "warn") : x.stale ? E.badge("Not reporting", "bad") : E.badge("Reporting", "good"),
            '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-rotate="' + esc(x.key) + '">New key</button><button class="btn sm' + (x.active ? " bad" : "") + '" data-svact="' + esc(x.key) + '" data-on="' + (x.active ? "0" : "1") + '">' + (x.active ? "Switch off" : "Switch on") + "</button></div>"];
        })) : '<p class="muted">No game server yet. Add one, then install the resource (see <code>fivem/phmc_ems_bridge/README.md</code>).</p>') + "</div>";
      var chk = function (n, label, on, help) { return '<label class="check"><input type="checkbox" name="' + n + '"' + (on ? " checked" : "") + "> <span>" + label + (help ? ' <span class="muted small">' + help + "</span>" : "") + "</span></label>"; };
      var rules = '<div class="card" style="margin-top:14px"><h2>Duty rules</h2><form class="form" id="frF">' +
        '<fieldset class="f" style="border:0;padding:0;margin:0"><legend style="font-weight:600;margin-bottom:6px">Where hours come from</legend>' +
        '<label class="check"><input type="checkbox" name="requireFiveM"' + (s.requireFiveM ? " checked" : "") + '> <span><b>Require FiveM connection</b>: only verified in-game time counts' + (s.requiredSince ? ' <span class="muted small">(on since ' + F.dt(s.requiredSince) + ")</span>" : "") + "</span></label>" +
        '<p class="muted small" style="margin:2px 0 0 26px">Off: PHMC duty clocked on the website, Discord or in game counts, as before. On: hours count only while the member is on PHMC duty <i>and</i> connected to a reporting game server on a linked, verified character with an EMS job. Records from before stay and are labelled "website (before FiveM)". Switching it on needs a server that is reporting.</p></fieldset>' +
        '<fieldset class="f" style="border:0;padding:0;margin:8px 0 0"><legend style="font-weight:600;margin-bottom:6px">Framework job duty</legend>' +
        '<label class="check"><input type="radio" name="mode" value="A"' + (s.requireJobDuty ? " checked" : "") + '> <span><b>MODE A</b>: the framework\'s job duty must also be on (recommended)</span></label>' +
        '<label class="check"><input type="radio" name="mode" value="B"' + (s.requireJobDuty ? "" : " checked") + '> <span><b>MODE B</b>: being on an EMS job is enough</span></label></fieldset>' +
        '<div class="two"><label class="f"><span>EMS job names in the game (comma-separated)</span><input class="in mono" name="emsJobs" value="' + esc(s.emsJobs.join(", ")) + '"></label><div></div></div>' +
        '<div class="two"><label class="f"><span>Heartbeat every (seconds)</span><input class="in" type="number" min="10" max="300" name="heartbeatInterval" value="' + s.heartbeatInterval + '"></label><label class="f"><span>Not reporting after (seconds)</span><input class="in" type="number" min="30" max="900" name="staleTimeout" value="' + s.staleTimeout + '"></label></div>' +
        "<div><b>Clocking in and out is allowed</b>" + chk("allowWebClock", "on the website", s.allowWebClock) + chk("allowDiscordClock", "with Discord slash commands", s.allowDiscordClock) + chk("allowGameClock", "in game (/emsclockin)", s.allowGameClock) + "</div>" +
        chk("sync", "<b>Accept reports from game servers</b>", s.sync, "Off: the bridge is refused and in-game hours pause.") +
        "<details" + (s.gradeSync ? " open" : "") + "><summary>Rank → in-game job grade (optional, off by default)</summary>" +
        '<p class="muted small">When a member\'s rank changes here, the game server sets their job grade. It also needs <code>Config.AllowGradeSync = true</code> in the resource\'s config.lua, so both sides must agree. Leave a job empty to skip a rank.</p>' +
        chk("gradeSync", "<b>Set the job grade in the game when a rank changes</b>", s.gradeSync) +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Rank</th><th>Job</th><th>Grade</th></tr></thead><tbody>' + (s.ranks || []).map(function (k) { var g = s.gradeMap[k.id] || {}; return "<tr><td>" + esc(k.name) + '</td><td><input class="in mono" data-gjob="' + k.id + '" value="' + esc(g.job || "") + '" placeholder="ambulance" style="max-width:160px"></td><td><input class="in" type="number" min="0" max="50" data-ggrade="' + k.id + '" value="' + (g.grade == null ? "" : g.grade) + '" style="max-width:90px"></td></tr>'; }).join("") + "</tbody></table></div></details>" +
        '<div><button class="btn pri">Save rules</button></div></form></div>';
      var cmds = cmd && cmd.success && cmd.items.length ? '<div class="card" style="margin-top:14px"><h2>Recent messages to the game</h2><p class="muted small">Notifications and job-grade changes waiting for, or answered by, the game server (sent with its next heartbeat).</p>' +
        E.table(["When", "Character", "What", "State", ""], cmd.items.slice(0, 30).map(function (c) {
          return [F.dt(c.createdAt), '<span class="mono">' + esc(c.citizenId) + "</span>", c.type === "setGrade" ? "Set job grade: " + esc(c.data.job) + " " + esc(c.data.grade) : "Notify: " + esc((c.data && c.data.text) || ""),
            E.badge(c.status, { done: "good", failed: "bad", sent: "info", queued: "plain" }[c.status]) + (c.result ? ' <span class="muted small">' + esc(c.result) + "</span>" : ""), c.status === "failed" ? '<button class="btn sm" data-retry="' + c.id + '">Retry</button>' : ""];
        })) + "</div>" : "";
      return '<div class="page-head"><div><h1>FiveM servers &amp; rules</h1><p class="sub">Connects the FiveM server (QBCore or Qbox) to EMS Command. Game servers talk only to their own signed endpoint; they never see the website\'s sessions or the college portal.</p></div><a class="btn" href="/ems/admin/fivem">Monitor</a></div>' +
        '<div class="msg" style="margin-bottom:14px">Tested so far against simulated QBCore and Qbox servers only. Treat it as <b>pending</b> until you\'ve checked it on your own server: link a character, clock in, and watch the monitor.</div>' +
        servers + rules + cmds;
    });
  }, { title: "FiveM servers & rules", perm: "int.fivem", crumbs: [["/ems/admin/settings", "Administration"]], after: function () {
    var b = $("[data-addsv]"); if (b) b.onclick = function () {
      E.dialog({ title: "Add a game server", body: '<div class="form"><label class="f"><span>Server ID (lowercase letters, numbers and -)</span><input class="in mono" name="key" placeholder="phmc-main" maxlength="31"></label><label class="f"><span>Name shown here</span><input class="in" name="name" placeholder="PHMC RP main server" maxlength="60"></label></div>', ok: "Add and make a key", submit: function (f) { return E.send("POST", "/fivem/servers", E.formData(f)); } })
        .then(function (r) { if (r) secretDialog("Key for " + r.server.name, r.server.key, r.secret).then(function () { E.route(); }); });
    };
    $$("[data-rotate]").forEach(function (x) { x.onclick = function () { E.confirm("Make a new key for " + x.dataset.rotate + "?", "The old key stops working at once: the game server can't report until you put the new key in server.cfg and restart the resource.", "Make a new key", true).then(function (ok) { if (ok) E.api("POST", "/fivem/servers/" + x.dataset.rotate + "/rotate", {}).then(function (r) { if (!r.success) return E.toast(r.message, true); secretDialog("New key for " + x.dataset.rotate, x.dataset.rotate, r.secret).then(function () { E.route(); }); }); }); }; });
    $$("[data-svact]").forEach(function (x) { x.onclick = function () { var on = x.dataset.on === "1"; (on ? Promise.resolve(true) : E.confirm("Switch off " + x.dataset.svact + "?", "Its reports are refused and everyone in game there stops earning hours until it's switched on again.", "Switch off", true)).then(function (ok) { if (ok) E.api("PUT", "/fivem/servers/" + x.dataset.svact, { active: on }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); E.route(); }); }); }; });
    $$("[data-retry]").forEach(function (x) { x.onclick = function () { E.api("POST", "/fivem/commands/" + x.dataset.retry + "/retry", {}).then(function (r) { E.toast(r.success ? "Queued again." : r.message, !r.success); E.route(); }); }; });
    var f = $("#frF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault();
      var map = {}; $$("[data-gjob]", f).forEach(function (i) { var g = $('[data-ggrade="' + i.dataset.gjob + '"]', f).value; if (i.value.trim()) map[i.dataset.gjob] = { job: i.value.trim(), grade: g }; });
      var body = { requireJobDuty: f.querySelector("[name=mode]:checked").value === "A", emsJobs: f.emsJobs.value, heartbeatInterval: f.heartbeatInterval.value, staleTimeout: f.staleTimeout.value,
        allowWebClock: f.allowWebClock.checked, allowDiscordClock: f.allowDiscordClock.checked, allowGameClock: f.allowGameClock.checked, sync: f.sync.checked, gradeMap: map, gradeSync: f.gradeSync.checked };
      var turningOn = f.requireFiveM.checked && !E._fs.requireFiveM, turningOff = !f.requireFiveM.checked && E._fs.requireFiveM;
      if (turningOn || turningOff) body.requireFiveM = f.requireFiveM.checked;
      var go = function () { var btn = $("button.pri", f); E.busy(btn, true); E.api("PUT", "/fivem/settings", body).then(function (r) { E.busy(btn, false); E.toast(r.success ? "Rules saved. Everyone's counting was updated." : r.message, !r.success); if (r.success) E.route(); }); };
      if (turningOn) E.confirm("Require FiveM from now on?", "From now, PHMC duty on the website or Discord alone earns no hours: only verified in-game time does. Hours already recorded stay as they are.", "Require FiveM").then(function (ok) { if (ok) go(); });
      else go();
    };
  } });

  /* ======================= sync log and approvals ======================= */
  var EVST = { applied: "good", approved: "good", pending: "warn", rejected: "bad", failed: "bad", ignored: "plain", echo: "plain" };
  var KIND = { rank: "Rank", duty: "Duty", link: "Character link", grade: "Job grade" };
  E.page(/^\/ems\/admin\/sync$/, function () {
    var p = E.params(), kind = p.get("kind") || "", status = p.get("status") || "";
    return E.api("GET", "/sync/events?limit=150" + (kind ? "&kind=" + kind : "") + (status ? "&status=" + status : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var rk = d.ranks || {}, rn = function (id) { return rk[id] || "–"; };
      var change = function (e) {
        if (e.kind === "rank") return esc(rn(e.before && e.before.rank)) + " → <b>" + esc((e.after && (e.after.rankName || rn(e.after.rank))) || "–") + "</b>";
        if (e.kind === "duty") return e.after ? (e.after.emsDuty ? "PHMC duty on" : "PHMC duty off") + (e.after.via ? " · " + esc(VIA[e.after.via] || e.after.via) : "") : "";
        if (e.kind === "grade") return e.after ? "job grade " + esc(e.after.job || "") + " " + esc(e.after.grade) : "";
        if (e.kind === "link") return e.after && e.after.citizenId ? '<span class="mono">' + esc(e.after.citizenId) + "</span>" + (e.after.charName ? " " + esc(e.after.charName) : "") : e.before && e.before.citizenId ? "unlinked <span class=\"mono\">" + esc(e.before.citizenId) + "</span>" : "";
        return "";
      };
      var pend = d.items.filter(function (e) { return e.status === "pending"; });
      var approvals = E.can("sync.approve") && pend.length ? '<div class="card"><h2>Waiting for approval (' + pend.length + ')</h2><p class="muted small">Rank roles changed in Discord by someone EMS Command can\'t identify as an authorised member. Nothing changes until you decide. Rejecting puts the old role back in Discord.</p>' +
        E.table(["When", "Member", "Change", "In Discord by", ""], pend.map(function (e) { return [F.dt(e.at), esc(e.targetName), change(e), e.actorDiscord ? '<span class="mono small">' + esc(e.actorDiscord) + "</span>" : '<span class="muted">unknown</span>', '<div class="row" style="justify-content:flex-end"><button class="btn sm pri" data-sapp="' + e.id + '">Approve</button><button class="btn sm bad" data-srej="' + e.id + '">Reject</button></div>']; })) + "</div>" : "";
      var filt = function (n, val, list) { return '<select class="in" data-f="' + n + '" style="max-width:190px">' + E.opts([["", n === "kind" ? "Everything" : "Any result"]].concat(list), val) + "</select>"; };
      return '<div class="page-head"><div><h1>Sync log</h1><p class="sub">Every change that moved between the website, Discord and the game: who did it, from where, and what happened.</p></div>' +
        (d.pending ? E.badge(d.pending + " waiting", "warn") : "") + (d.failed ? " " + E.badge(d.failed + " failed this week", "bad") : "") + "</div>" + approvals +
        '<div class="card" style="margin-top:14px"><div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px">' + filt("kind", kind, Object.keys(KIND).map(function (k) { return [k, KIND[k]]; })) + filt("status", status, Object.keys(EVST).map(function (k) { return [k, k]; })) + "</div>" +
        E.table(["When", "What", "Member", "Change", "From", "By", "Result"], d.items.map(function (e) {
          return [F.dt(e.at), KIND[e.kind] || esc(e.kind), esc(e.targetName || "–"), change(e), esc({ web: "website", discord: "Discord", game: "game", system: "system" }[e.source] || e.source), esc(e.actorName || e.decidedByName || (e.actorDiscord ? "Discord " + e.actorDiscord : "–")),
            E.badge(e.status, EVST[e.status]) + (e.detail ? ' <span class="muted small">' + esc(e.detail) + "</span>" : "") + (e.decidedByName ? ' <span class="muted small">· decided by ' + esc(e.decidedByName) + "</span>" : "")];
        }), E.empty("Nothing yet", "Changes appear here as they happen.")) + "</div>";
    });
  }, { title: "Sync log", perms: ["int.synclogs", "sync.approve", "fivem.monitor"], crumbs: [["/ems/admin/settings", "Administration"]], after: function () {
    $$("[data-f]").forEach(function (s) { s.onchange = function () { var q = new URLSearchParams(location.search); if (s.value) q.set(s.dataset.f, s.value); else q.delete(s.dataset.f); E.go("/ems/admin/sync" + (q.toString() ? "?" + q : "")); }; });
    $$("[data-sapp]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Approve the rank change", body: '<label class="f"><span>Note (optional)</span><input class="in" name="note"></label><p class="muted small">The member\'s rank changes on the website now, and is kept in Discord.</p>', ok: "Approve", submit: function (f) { return E.send("POST", "/sync/events/" + b.dataset.sapp + "/approve", { note: f.note.value }); } }).then(function (r) { if (r) { E.toast("Approved."); E.route(); } }); }; });
    $$("[data-srej]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Reject the rank change", danger: true, body: '<label class="f"><span>Reason</span><input class="in" name="note"></label><p class="muted small">The role is taken off in Discord and their previous rank role is put back.</p>', ok: "Reject", submit: function (f) { return E.send("POST", "/sync/events/" + b.dataset.srej + "/reject", { note: f.note.value }); } }).then(function (r) { if (r) { E.toast("Rejected; the role was put back."); E.route(); } }); }; });
  } });

  /* ======================= game characters on a member's profile ======================= */
  E.memberSections.push({
    show: function () { return E.canAny("fivem.link", "fivem.monitor"); },
    html: function (m) {
      return E.api("GET", "/members/" + m.id + "/links").then(function (d) {
        if (!d.success) return "";
        var act = d.items.filter(function (l) { return l.active; }), old = d.items.filter(function (l) { return !l.active; }), mine = m.id === E.me.id, can = d.canManage && !mine;
        return '<div class="card" id="gameChars"><div class="spread"><h2 style="margin:0">Game characters</h2>' + (act.some(function (l) { return l.verified; }) ? E.badge("Verified", "good") : E.badge("Not linked", "plain")) + "</div>" +
          '<p class="muted small">Only linked, verified characters can earn in-game hours. Discord: ' + (d.discordId ? '<span class="mono">' + esc(d.discordId) + "</span>" : "not set (add it with Edit)") + ".</p>" +
          (act.length ? act.map(function (l) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0"><div><b>' + esc(l.charName || "Character") + '</b> <span class="mono small">' + esc(l.citizenId) + '</span><div class="muted small">' + (l.how === "code" ? "linked in game with a code" : "picked by " + esc(l.linkedByName)) + " · " + F.date(l.verifiedAt || l.createdAt) + "</div></div>" + (can ? '<button class="btn sm bad" data-unlink="' + l.id + '">Unlink</button>' : "") + "</div>"; }).join("") : '<p class="muted">No character linked.</p>') +
          (can ? '<div class="row" style="margin-top:8px"><button class="btn" data-lcode>Make a link code</button><button class="btn" data-lpick>Pick from the game</button></div>' : mine && d.canManage ? '<div class="row" style="margin-top:8px"><button class="btn" data-lcode>Make a link code for my character</button></div><p class="muted small">Then type <code>/emslink CODE</code> in the game on that character. The game confirms it is yours.</p>' : mine ? '<p class="muted small">Ask command staff for a link code, then type <code>/emslink CODE</code> in the game.</p>' : "") +
          (old.length ? '<details style="margin-top:8px"><summary class="small">History (' + old.length + ")</summary>" + old.map(function (l) { return '<div class="muted small" style="padding:4px 0">' + esc(l.charName || "") + ' <span class="mono">' + esc(l.citizenId) + "</span> · unlinked " + F.date(l.unlinkedAt) + (l.unlinkedByName ? " by " + esc(l.unlinkedByName) : "") + (l.unlinkReason ? ": " + esc(l.unlinkReason) : "") + "</div>"; }).join("") + "</details>" : "") + "</div>";
      });
    },
    wire: function (m) {
      var b;
      if ((b = $("[data-lcode]"))) b.onclick = function () { E.api("POST", "/members/" + m.id + "/link-code", {}).then(function (r) { if (!r.success) return E.toast(r.message, true); E.dialog({ title: "Link code for " + m.fullName, ok: false, cancel: "Done", body: '<p style="margin:0">Give them this code. On the character to link, in the game, they type:</p><p class="mono" style="font-size:22px;margin:10px 0">/emslink ' + esc(r.code) + '</p><p class="muted small">It works once and expires in ' + r.expiresInMinutes + " minutes.</p>" }); }); };
      if ((b = $("[data-lpick]"))) b.onclick = function () {
        E.api("GET", "/fivem/unlinked").then(function (d) {
          if (!d.success) return E.toast(d.message, true);
          var free = d.items.filter(function (c) { return !c.linkedElsewhere; });
          if (!free.length) return E.dialog({ title: "Pick from the game", ok: false, cancel: "Close", body: '<p style="margin:0">No unlinked character on an EMS job is in the game right now. They need to be online on that character; or use a link code instead.</p>' });
          E.dialog({ title: "Link a character to " + m.fullName, body: '<div class="form"><label class="f"><span>Character in the game now</span><select class="in" name="connection">' + E.opts(free.map(function (c) { return [c.id, (c.charName || "?") + " · " + c.citizenId + " · " + c.job + " · " + c.server]; })) + '</select></label><p class="muted small">Only pick a character you\'re sure belongs to them; a link code proves it.</p></div>', ok: "Link", submit: function (f) { return E.send("POST", "/members/" + m.id + "/links", { connection: f.connection.value }); } }).then(function (r) { if (r) { E.toast("Linked."); E.route(); } });
        });
      };
      $$("[data-unlink]").forEach(function (x) { x.onclick = function () { E.dialog({ title: "Unlink this character", danger: true, body: '<label class="f"><span>Reason (kept in the history)</span><input class="in" name="reason"></label><p class="muted small">If they\'re earning in-game hours on it, that stops now.</p>', ok: "Unlink", submit: function (f) { return E.send("DELETE", "/links/" + x.dataset.unlink, { reason: f.reason.value }); } }).then(function (r) { if (r) { E.toast("Unlinked."); E.route(); } }); }; });
    },
  });

  /* ======================= my duty status (dashboard and My duty) ======================= */
  function chips(d) {
    var s = d.state; if (!s) return "";
    var game = d.counts === "game";
    var row = [
      ["PHMC duty", s.emsDuty ? E.badge("On" + (s.via ? " · " + (VIA[s.via] || s.via) : ""), "good") : E.badge("Off", "plain")],
      ["FiveM", fivemBadge(s.fivem)],
    ];
    if (s.fivem !== "offline") row.push(["Character", s.verified ? E.badge("Verified", "good") : E.badge("Not linked", "warn")], ["Job", s.job ? esc(s.job) + (s.grade ? " " + esc(s.grade) : "") : "–"], ["Job duty", s.jobDuty ? E.badge("On", "good") : E.badge("Off", "plain")]);
    var status = !game ? (s.emsDuty ? E.badge("Counting (PHMC duty)", "good") : E.badge("Not counting", "plain"))
      : s.counting ? E.badge("Counting", "good") + ' <span class="muted small">since ' + F.time(s.countingSince) + "</span>" : E.badge("Not counting", s.emsDuty ? "warn" : "plain");
    return '<div class="fivem-chips" data-fchips style="margin:10px 0 0;padding-top:10px;border-top:1px solid var(--line)"><div class="row" style="flex-wrap:wrap;gap:6px 14px">' + row.map(function (x) { return '<span class="small"><span class="muted">' + x[0] + ":</span> " + x[1] + "</span>"; }).join("") + '</div><div class="small" style="margin-top:6px">Hours: ' + status +
      (game && !s.counting && s.why && s.why.length ? ' <span class="muted">· ' + esc(s.why.join(", ")) + "</span>" : "") + (game ? "" : ' <span class="muted">· hours come from PHMC duty until command requires FiveM</span>') + "</div></div>";
  }
  E.ready.push(function (path) {
    if (path !== "/ems/dashboard" && path !== "/ems/duty") return;
    E.api("GET", "/duty/state", undefined, { quiet: true }).then(function (d) {
      if (!d.success || location.pathname !== path || $("[data-fchips]")) return;
      var host = path === "/ems/dashboard" ? $("#dutyCard .duty-clock") : $("#main .page-head");
      if (host) host.insertAdjacentHTML("afterend", path === "/ems/dashboard" ? chips(d) : '<div class="card" style="margin-bottom:14px">' + chips(d).replace("margin:10px 0 0;padding-top:10px;border-top:1px solid var(--line)", "margin:0") + "</div>");
    });
  });
})();
