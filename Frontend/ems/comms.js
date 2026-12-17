// HIICROW EMS Command, Phase 5: announcements, the emergency banner, the notification bell (live through Socket.IO
// long-polling at /ems/api/v1/live, with the API as the source of truth), and the Discord settings page.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var PRI = { normal: ["Notice", "plain"], important: ["Important", "warn"], emergency: ["Emergency", "bad"] };
  var STATE = { live: ["Live", "good"], scheduled: ["Scheduled", "info"], expired: ["Expired", "plain"], archived: ["Archived", "plain"] };
  var text = function (s) { return esc(s).replace(/\n/g, "<br>"); };

  E.navItem({ group: "Communication", href: "/ems/announcements", label: "Announcements", icon: "megaphone" });
  E.navItem({ group: "Communication", href: "/ems/notifications", label: "Notifications", icon: "bell" });
  E.navItem({ group: "Administration", href: "/ems/admin/discord", label: "Discord", icon: "link", show: function () { return E.can("int.discord"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/google", label: "Google Sheets & Drive", icon: "link", show: function () { return E.can("int.google") || E.can("int.drive"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/backup", label: "Backup", icon: "file", show: function () { return E.me && E.me.isDirector; } });

  /* ---------- the bell ---------- */
  E._unread = 0;
  var bellHtml = function () { return '<span class="dot" data-bellcount' + (E._unread ? "" : " hidden") + ">" + (E._unread > 99 ? "99+" : E._unread) + "</span>"; };
  E.topItems.push(function () { return '<button class="icon-btn bell" data-bell aria-label="Notifications" aria-haspopup="true">' + E.icon("bell") + bellHtml() + "</button>"; });
  function setCount(n) { E._unread = Math.max(0, n); var b = $("[data-bellcount]"); if (b) { b.hidden = !E._unread; b.textContent = E._unread > 99 ? "99+" : E._unread; } }
  var notifLine = function (n) { return '<a class="nt' + (n.read ? "" : " unread") + (n.urgent ? " urgent" : "") + '" href="' + esc(n.link || "/ems/notifications") + '" data-nid="' + n.id + '"><b>' + esc(n.title) + "</b>" + (n.body ? "<span>" + esc(n.body) + "</span>" : "") + "<small>" + F.ago(n.at) + "</small></a>"; };
  var panel = null;
  function closePanel() { if (panel) { panel.remove(); panel = null; } }
  function wireBell() {
    var b = $("[data-bell]"); if (!b || b.dataset.wired) return; b.dataset.wired = 1;
    b.onclick = function (e) {
      e.stopPropagation(); if (panel) return closePanel();
      panel = document.createElement("div"); panel.className = "menu notif-panel"; panel.innerHTML = E.loading();
      document.body.appendChild(panel);
      E.api("GET", "/notifications?limit=12").then(function (d) {
        if (!panel) return; setCount(d.unread || 0);
        panel.innerHTML = '<div class="spread" style="padding:8px 10px"><b>Notifications</b>' + (d.unread ? '<button class="btn sm ghost" data-allread>Mark all read</button>' : "") + "</div>" + ((d.items || []).length ? d.items.map(notifLine).join("") : '<p class="muted small" style="padding:4px 10px 10px">Nothing yet.</p>') + '<a class="all" href="/ems/notifications">See all</a>';
        var a = $("[data-allread]", panel); if (a) a.onclick = function (ev) { ev.stopPropagation(); E.api("POST", "/notifications/read", {}).then(function () { setCount(0); closePanel(); }); };
        $$("[data-nid]", panel).forEach(function (x) { x.addEventListener("click", function () { E.api("POST", "/notifications/read", { ids: [x.dataset.nid] }); closePanel(); }); });
      });
      setTimeout(function () { document.addEventListener("click", function off(ev) { if (panel && !panel.contains(ev.target)) { closePanel(); document.removeEventListener("click", off); } }); }, 0);
    };
  }

  /* ---------- live updates ---------- */
  var lastEmergency = 0;
  function connect() {
    if (E.sock || !window.io || !E.me) return;
    E.sock = window.io(location.origin, { path: "/ems/api/v1/live", transports: ["polling"], withCredentials: true, reconnectionDelay: 2000, reconnectionDelayMax: 30000 });
    E.sock.on("notify", function (n) {
      setCount(E._unread + 1);
      E.toast(n.title);
      if (n.urgent) { lastEmergency = 0; emergency(); }
      if (n.kind === "announcement" && location.pathname === "/ems/announcements") E.route();
    });
    E.sock.on("connect_error", function () { /* sleeping backend or signed out: Socket.IO retries; the API stays the source of truth */ });
  }
  function emergency(force) {
    if (!E.me || (!force && Date.now() - lastEmergency < 60e3)) return paintEmergency(E._emergency);
    lastEmergency = Date.now();
    E.api("GET", "/announcements/emergency", undefined, { quiet: true }).then(function (d) { E._emergency = d && d.item; paintEmergency(E._emergency); });
  }
  function paintEmergency(a) {
    var old = $("#emergency"); if (old) old.remove();
    var main = $("#main"); if (!a || !main) return;
    var el = document.createElement("div"); el.id = "emergency"; el.className = "emergency"; el.setAttribute("role", "alert");
    el.innerHTML = "<div><b>🚨 " + esc(a.title) + "</b><p>" + text(a.body) + '</p><small>' + esc(a.createdBy) + " · " + F.dt(a.publishAt) + '</small></div><button class="btn" data-emread>I\'ve read it</button>';
    main.insertBefore(el, main.firstChild);
    $("[data-emread]", el).onclick = function () { E.api("POST", "/announcements/" + a.id + "/read", {}).then(function () { E._emergency = null; el.remove(); }); };
  }
  var started = false;
  E.ready.push(function () {
    if (!E.me) return;
    wireBell(); connect(); emergency();
    if (!started) { started = true; E.api("GET", "/notifications?limit=1", undefined, { quiet: true }).then(function (d) { if (d && d.success) setCount(d.unread); }); }
  });

  /* ---------- dashboard ---------- */
  E.dashboardCards.unshift(function () {
    return E.api("GET", "/announcements").then(function (d) {
      var items = (d.items || []).filter(function (a) { return a.state === "live"; }).slice(0, 3);
      if (!items.length) return "";
      return '<div class="card"><div class="spread"><h2 style="margin:0">Announcements</h2><a class="small" href="/ems/announcements">All</a></div>' + items.map(function (a) { return '<a class="hit" href="/ems/announcements#a-' + a.id + '"><b>' + (a.pinned ? "📌 " : "") + esc(a.title) + "</b> " + (a.priority !== "normal" ? E.badge(PRI[a.priority][0], PRI[a.priority][1]) + " " : "") + (a.read ? "" : E.badge("New", "info")) + '<span class="muted small">' + esc(a.body.slice(0, 140)) + (a.body.length > 140 ? "…" : "") + "</span></a>"; }).join("") + "</div>";
    });
  });

  /* ---------- announcements ---------- */
  E.page(/^\/ems\/announcements$/, function () {
    var show = E.params().get("show") || "";
    return E.api("GET", "/announcements" + (show ? "?show=" + show : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._ann = d;
      return '<div class="page-head"><div><h1>Announcements</h1><p class="sub">' + (d.manager ? "You see scheduled and expired ones too. Members only see what's live and meant for them." : "From command.") + "</p></div>" + (d.can.create ? '<button class="btn pri" data-newann>New announcement</button>' : "") + "</div>" +
        (d.manager ? '<div class="tabs"><a href="/ems/announcements" class="' + (show ? "" : "on") + '">Current</a><a href="/ems/announcements?show=archived" class="' + (show === "archived" ? "on" : "") + '">Archived</a></div>' : "") +
        (d.items.length ? d.items.map(function (a) {
          return '<article class="card ann ' + a.priority + (a.read ? "" : " unread") + '" id="a-' + a.id + '"><div class="spread" style="gap:8px;flex-wrap:wrap"><h2 style="margin:0">' + (a.pinned ? "📌 " : "") + esc(a.title) + "</h2><span>" + (a.priority !== "normal" ? E.badge(PRI[a.priority][0], PRI[a.priority][1]) + " " : "") + (d.manager ? E.badge(STATE[a.state][0], STATE[a.state][1]) : "") + (a.read ? "" : " " + E.badge("New", "info")) + "</span></div>" +
            '<p class="muted small" style="margin:4px 0 10px">' + esc(a.createdBy) + " · " + (a.state === "scheduled" ? "goes out " : "") + F.dt(a.publishAt) + (a.expiresAt ? " · until " + F.dt(a.expiresAt) : "") + (a.editedAt ? " · edited" : "") + (a.ranks.length || a.department ? " · for some members" : "") + (a.discord ? " · Discord: " + (a.discord.posted ? "posted" : "not posted (" + esc(a.discord.error) + ")") : "") + "</p><div>" + text(a.body) + "</div>" +
            (d.manager ? '<div class="row" style="margin-top:10px">' + (d.can.edit ? '<button class="btn sm" data-editann="' + a.id + '">Edit</button>' : "") + (d.can.delete ? '<button class="btn sm ghost" data-archann="' + a.id + '" data-on="' + (a.archived ? 0 : 1) + '">' + (a.archived ? "Restore" : "Archive") + "</button>" : "") + '<button class="btn sm ghost" data-reads="' + a.id + '">Who has read it</button></div>' : "") + "</article>";
        }).join("") : '<div class="card">' + E.empty("No announcements", d.can.create ? "Post the first one." : "Nothing from command yet.") + "</div>");
    });
  }, { title: "Announcements", after: function () {
    var d = E._ann; if (!d) return;
    var unread = d.items.filter(function (a) { return !a.read && a.state === "live"; });
    if (unread.length) setTimeout(function () { unread.forEach(function (a) { E.api("POST", "/announcements/" + a.id + "/read", {}, { quiet: true }); }); }, 1500);
    var b = $("[data-newann]"); if (b) b.onclick = function () { annDialog(); };
    $$("[data-editann]").forEach(function (x) { x.onclick = function () { annDialog(d.items.filter(function (a) { return a.id === x.dataset.editann; })[0]); }; });
    $$("[data-archann]").forEach(function (x) { x.onclick = function () { E.api("POST", "/announcements/" + x.dataset.archann + "/archive", { archived: x.dataset.on === "1" }).then(function (r) { E.toast(r.success ? (x.dataset.on === "1" ? "Archived." : "Restored.") : r.message, !r.success); E.route(); }); }; });
    $$("[data-reads]").forEach(function (x) { x.onclick = function () { E.api("GET", "/announcements/" + x.dataset.reads + "/reads").then(function (r) { E.toast(r.success ? r.read + " of " + r.audience + " members have read it." : r.message, !r.success); }); }; });
  } });
  function annDialog(a) {
    var c = E._ann.can;
    Promise.all([E.ranks(), E.departments()]).then(function (r) {
      var x = a || { priority: "normal", ranks: [], pinned: false };
      E.dialog({ title: a ? "Edit announcement" : "New announcement", wide: true, body: '<div class="form"><label class="f"><span>Title</span><input class="in" name="title" maxlength="140" value="' + esc(x.title || "") + '"></label><label class="f"><span>Message</span><textarea class="in" name="body" rows="7" maxlength="8000">' + esc(x.body || "") + "</textarea></label>" +
        '<div class="two"><label class="f"><span>Priority</span><select class="in" name="priority">' + E.opts([["normal", "Notice"], ["important", "Important"]].concat(c.emergency ? [["emergency", "Emergency (banner for everyone it's for)"]] : []), x.priority) + '</select></label><label class="check" style="align-self:end"><input type="checkbox" name="pinned"' + (x.pinned ? " checked" : "") + "> <span>Pin to the top</span></label></div>" +
        '<div class="two">' + (c.schedule && (!a || a.state === "scheduled") ? '<label class="f"><span>Goes out (empty = now)</span><input class="in" type="datetime-local" name="publishAt" value="' + (a && a.state === "scheduled" ? E.toInput(a.publishAt) : "") + '"></label>' : "<div></div>") + '<label class="f"><span>Expires (optional)</span><input class="in" type="datetime-local" name="expiresAt" value="' + (x.expiresAt ? E.toInput(x.expiresAt) : "") + '"></label></div>' +
        '<div class="two"><div class="f"><span>For ranks (none ticked = everyone)</span><div class="checks" style="max-height:140px;overflow:auto">' + r[0].map(function (k) { return '<label class="check"><input type="checkbox" name="rk" value="' + k.id + '"' + (x.ranks.indexOf(k.id) >= 0 ? " checked" : "") + "> <span>" + esc(k.name) + "</span></label>"; }).join("") + '</div></div><label class="f"><span>Department only (optional)</span><select class="in" name="department"><option value="">Everyone</option>' + E.opts(r[1].map(function (k) { return [k.id, k.name]; }), x.department || "") + "</select></label></div>" +
        '<p class="muted small" style="margin:0">Plain text. Members it\'s for get a notification when it goes out' + (E.can("int.discord") ? ", and it's posted on Discord if Discord is connected" : "") + ".</p></div>",
        ok: a ? "Save" : "Publish",
        submit: function (f) {
          var body = { title: f.title.value, body: f.body.value, priority: f.priority.value, pinned: f.pinned.checked, expiresAt: f.expiresAt.value ? E.fromInput(f.expiresAt.value) : null, department: f.department.value || null, ranks: $$("[name=rk]:checked", f).map(function (k) { return k.value; }) };
          if (f.publishAt) body.publishAt = f.publishAt.value ? E.fromInput(f.publishAt.value) : null;
          return E.send(a ? "PUT" : "POST", a ? "/announcements/" + a.id : "/announcements", body);
        } }).then(function (res) { if (res) { E.toast(res.message || "Saved."); E.route(); } });
    });
  }

  /* ---------- notifications page ---------- */
  E.page(/^\/ems\/notifications$/, function () {
    return E.api("GET", "/notifications?limit=50").then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._nlast = d.items.length ? d.items[d.items.length - 1].at : null;
      return '<div class="page-head"><div><h1>Notifications</h1><p class="sub">' + d.unread + " unread · kept for 90 days</p></div>" + (d.unread ? '<button class="btn" data-allread2>Mark all read</button>' : "") + '</div><div class="card notif-list" id="nlist">' + (d.items.length ? d.items.map(notifLine).join("") : E.empty("Nothing yet", "Leave decisions, training, new SOP versions, events and announcements show up here.")) + "</div>" + (d.items.length === 50 ? '<div style="text-align:center;margin-top:12px"><button class="btn" data-older>Older</button></div>' : "");
    });
  }, { title: "Notifications", after: function () {
    var b = $("[data-allread2]"); if (b) b.onclick = function () { E.api("POST", "/notifications/read", {}).then(function () { setCount(0); E.route(); }); };
    $$("#nlist [data-nid]").forEach(function (x) { x.addEventListener("click", function () { E.api("POST", "/notifications/read", { ids: [x.dataset.nid] }); }); });
    var o = $("[data-older]"); if (o) o.onclick = function () { E.api("GET", "/notifications?limit=50&before=" + encodeURIComponent(E._nlast)).then(function (d) { $("#nlist").insertAdjacentHTML("beforeend", d.items.map(notifLine).join("")); if (d.items.length) E._nlast = d.items[d.items.length - 1].at; if (d.items.length < 50) o.remove(); }); };
  } });

  /* ---------- Discord settings ---------- */
  var STATES = {
    pending: ["Pending: credentials needed", "warn", "Discord is not connected. Nothing is sent to Discord until the server has a bot token and a check succeeds."],
    unchecked: ["Token found, not checked yet", "info", "The server has a bot token. Save the IDs below, then run a check. Nothing is sent until the check passes and you turn Discord on."],
    connected: ["Connected", "good", "Discord answered the last check."],
    error: ["Check failed", "bad", "The last check failed, so nothing is being sent. Fix the problem below and check again."],
  };
  var BOT = { off: ["Off", "plain"], connecting: ["Connecting…", "info"], ready: ["Online", "good"], error: ["Problem", "bad"] };
  function botCard(s) {
    var b = s.bot || { status: "off" }, st = BOT[b.status] || BOT.off;
    return '<div class="card" style="margin-top:14px"><div class="spread" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Bot connection</h2>' + (s.gateway ? E.badge(st[0], st[1]) : E.badge("Off", "plain")) + "</div>" +
      '<p class="muted small">Keeps the bot online inside the backend (no extra hosting). It answers <b>/clockin /clockout /duty /myhours /roster /staff /announcements /sop /training /leave /emsstatus /dutyreport</b>, always privately, and notices rank roles changed by hand in Discord. On Render\'s free plan the backend sleeps when nothing uses it; the FiveM server\'s heartbeat keeps it awake.</p>' +
      (s.gateway && b.name ? '<p class="small">Signed in as <b>' + esc(b.name) + "</b>" + (b.lastEvent ? " · last event " + F.ago(b.lastEvent) : "") + "</p>" : "") +
      (s.gateway && b.error ? '<div class="msg ' + (b.status === "error" ? "bad" : "warn") + '">' + esc(b.error) + "</div>" : "") +
      '<form class="form" id="dbF" style="margin-top:8px">' +
      '<label class="check"><input type="checkbox" name="gateway"' + (s.gateway ? " checked" : "") + (s.enabled ? "" : " disabled") + '> <span><b>Bot connection on</b>' + (s.enabled ? "" : ' <span class="muted small">(turn Discord on first)</span>') + "</span></label>" +
      '<label class="check"><input type="checkbox" name="commands"' + (s.commands ? " checked" : "") + '> <span>Slash commands' + (s.commandsAt ? ' <span class="muted small">registered ' + F.ago(s.commandsAt) + "</span>" : "") + "</span></label>" +
      '<label class="check"><input type="checkbox" name="rankFromDiscord"' + (s.rankFromDiscord ? " checked" : "") + '> <span><b>Accept rank changes made in Discord</b> <span class="muted small">Applied only when the person who changed the role is a linked PHMC member allowed to make that change; anyone else\'s change is held for approval or put back.</span></span></label>' +
      '<label class="f"><span>Discord admin roles allowed to change ranks (optional, role IDs separated by commas)</span><input class="in mono" name="adminRoles" value="' + esc((s.adminRoles || []).join(", ")) + '" placeholder="Leave empty: website permissions decide"></label>' +
      '<div><button class="btn">Save bot settings</button></div></form>' +
      '<details style="margin-top:10px"><summary>What the bot needs in Discord</summary><ol class="steps"><li>Developer Portal → your app → <b>Bot</b> → turn on <b>Server Members Intent</b> (needed to see rank role changes). Message Content Intent is not needed.</li>' +
      '<li>Invite it with scopes <b>bot</b> and <b>applications.commands</b>, and the permissions <b>View Channels, Send Messages, Embed Links, Manage Roles, View Audit Log</b>.</li>' +
      "<li>Server Settings → <b>Roles</b>: drag the bot's own role <b>above</b> every rank role, or Discord won't let it change them.</li></ol></details></div>";
  }
  E.page(/^\/ems\/admin\/discord$/, function () {
    return Promise.all([E.api("GET", "/integrations/discord"), E.api("GET", "/integrations/logs?service=discord")]).then(function (r) {
      var d = r[0], logs = r[1]; if (!d.success) return E.errorBox(d);
      var s = d.discord, st = STATES[s.state]; E._dc = d;
      var steps = '<ol class="steps"><li>On <b>discord.com/developers/applications</b>: New Application → <b>Bot</b> → <b>Reset Token</b>, and copy the token. Keep it secret: never paste it in chat, on this site or in the code.</li>' +
        "<li>On <b>Render</b> → the backend service → <b>Environment</b>: add <code>DISCORD_BOT_TOKEN</code> with that token, then save (Render restarts the backend).</li>" +
        "<li>Invite the bot: Developer Portal → <b>OAuth2 → URL Generator</b>, scope <b>bot</b>, permissions <b>View Channels, Send Messages, Embed Links</b> (+ <b>Mention Everyone</b> only if emergencies should ping, + <b>Manage Roles</b> for rank roles; the bot's own role must sit above the rank roles).</li>" +
        "<li>In Discord: User Settings → Advanced → <b>Developer Mode</b>. Right-click the server, channels and roles → <b>Copy ID</b>, and paste them below.</li><li>Press <b>Check connection</b>. When it passes, turn Discord on.</li></ol>";
      return '<div class="page-head"><div><h1>Discord</h1><p class="sub">Posts announcements to your Discord channels, keeps rank roles in step, and (with the bot connection on) answers slash commands like /clockin and sees rank roles changed in Discord.</p></div></div>' +
        '<div class="card"><div class="spread" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Status</h2>' + E.badge(st[0], st[1]) + '</div><p>' + st[2] + "</p>" +
        '<dl class="facts"><dt>Bot token on the server</dt><dd>' + (s.tokenSet ? E.badge("Set (hidden)", "good") : E.badge("Missing: DISCORD_BOT_TOKEN", "warn")) + "</dd><dt>Sending</dt><dd>" + (s.enabled ? E.badge("On", "good") : E.badge("Off", "plain")) + "</dd>" + (s.lastCheck ? "<dt>Last check</dt><dd>" + F.dt(s.lastCheck.at) + " · " + (s.lastCheck.ok ? "bot " + esc(s.lastCheck.bot) + (s.lastCheck.guild ? " in " + esc(s.lastCheck.guild) : "") : '<span style="color:var(--bad)">' + esc(s.lastCheck.error) + "</span>") + "</dd>" : "") + "</dl>" +
        '<div class="row" style="margin-top:10px"><button class="btn" data-dcheck' + (s.tokenSet ? "" : " disabled") + '>Check connection</button>' + (s.state === "connected" ? '<button class="btn ' + (s.enabled ? "" : "pri") + '" data-dtoggle>' + (s.enabled ? "Turn off" : "Turn on") + "</button>" : "") + "</div>" + (s.tokenSet ? "" : "<h3>What's needed</h3>" + steps) + "</div>" +
        botCard(s) +
        '<div class="card" style="margin-top:14px"><h2>Server, channels and roles</h2><form class="form" id="dcF"><div class="two"><label class="f"><span>Server (guild) ID</span><input class="in mono" name="guildId" inputmode="numeric" value="' + esc(s.guildId) + '"></label><label class="f"><span>Announcements channel ID</span><input class="in mono" name="announceChannel" inputmode="numeric" value="' + esc(s.channels.announce) + '"></label></div>' +
        '<div class="two"><label class="f"><span>Emergency channel ID (optional)</span><input class="in mono" name="emergencyChannel" inputmode="numeric" value="' + esc(s.channels.emergency) + '"></label><label class="f"><span>Log channel ID (optional)</span><input class="in mono" name="logChannel" inputmode="numeric" value="' + esc(s.channels.log) + '"></label></div>' +
        '<label class="check"><input type="checkbox" name="mentionOnEmergency"' + (s.mentionOnEmergency ? " checked" : "") + '> <span>Ping @everyone for emergency notices</span></label>' +
        '<details><summary>Rank → Discord role (optional)</summary><p class="muted small">When a member\'s rank changes here, the bot gives them the new rank\'s role and removes the old one. Members need their Discord ID on their profile.</p><div class="grid g2">' + d.ranks.map(function (k) { return '<label class="f"><span>' + esc(k.name) + '</span><input class="in mono" data-role="' + k.id + '" inputmode="numeric" value="' + esc(s.rankRoles[k.id] || "") + '"></label>'; }).join("") + "</div>" + (s.guildId && s.tokenSet ? '<div class="row" style="margin:8px 0;flex-wrap:wrap"><button type="button" class="btn sm" data-dloadroles>Pick from Discord\'s roles</button>' + (s.enabled ? '<button type="button" class="btn sm" data-dmakeroles>Create missing rank roles</button><button type="button" class="btn sm" data-dsyncall>Give every member their rank role</button>' : "") + "</div>" : "") + "</details>" +
        '<div><button class="btn pri">Save</button></div></form></div>' +
        '<div class="card" style="margin-top:14px"><h2>Sync log</h2>' + ((logs.items || []).length ? E.table(["When", "What", "Result"], logs.items.map(function (l) { return [F.dt(l.at), esc(l.action) + ' <span class="muted small">' + esc(l.byName) + "</span>", (l.ok ? E.badge("OK", "good") : E.badge("Failed", "bad")) + " " + esc(l.detail)]; })) : '<p class="muted">Nothing has been sent to Discord.</p>') + "</div>";
    });
  }, { title: "Discord", perm: "int.discord", crumbs: [["/ems/admin/settings", "Administration"]], after: function () {
    var f = $("#dcF"); if (!f) return;
    f.onsubmit = function (e) { e.preventDefault(); var d = E.formData(f), roles = {}; $$("[data-role]", f).forEach(function (i) { if (i.value.trim()) roles[i.dataset.role] = i.value.trim(); }); delete d.mentionOnEmergency; d.mentionOnEmergency = f.mentionOnEmergency.checked; d.rankRoles = roles; Object.keys(d).forEach(function (k) { if (/^undefined$/.test(k)) delete d[k]; }); E.api("PUT", "/integrations/discord", d).then(function (r) { E.toast(r.success ? "Saved." + (E._dc.discord.tokenSet ? " Run a check to confirm the IDs." : "") : r.message, !r.success); if (r.success) E.route(); }); };
    var b = $("[data-dcheck]"); if (b) b.onclick = function () { E.busy(b, true); E.api("POST", "/integrations/discord/check", {}).then(function (r) { E.busy(b, false); E.toast(r.success ? (r.check.ok ? "Discord answered: connected." : "Check failed: " + r.check.error) : r.message, !(r.success && r.check.ok)); E.route(); }); };
    var t = $("[data-dtoggle]"); if (t) t.onclick = function () { E.api("PUT", "/integrations/discord", { enabled: !E._dc.discord.enabled }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); E.route(); }); };
    var bf = $("#dbF"); if (bf) bf.onsubmit = function (e) {
      e.preventDefault(); var s = E._dc.discord, body = { commands: bf.commands.checked, rankFromDiscord: bf.rankFromDiscord.checked, adminRoles: bf.adminRoles.value.split(/[\s,]+/).filter(Boolean) };
      if (bf.gateway.checked !== !!s.gateway) body.gateway = bf.gateway.checked;
      E.api("PUT", "/integrations/discord", body).then(function (r) { E.toast(r.success ? "Saved." + (body.gateway ? " The bot connects within a few seconds." : "") : r.message, !r.success); if (r.success) setTimeout(E.route, body.gateway ? 3000 : 0); });
    };
    var lr = $("[data-dloadroles]"); if (lr) lr.onclick = function () {
      E.busy(lr, true);
      E.api("GET", "/integrations/discord/roles").then(function (r) {
        E.busy(lr, false); if (!r.success) return E.toast(r.message, true);
        $$("input[data-role]").forEach(function (i) {
          var sel = document.createElement("select"); sel.className = "in"; sel.dataset.role = i.dataset.role;
          sel.innerHTML = '<option value="">(no role)</option>' + E.opts(r.roles.filter(function (x) { return !x.managed; }).map(function (x) { return [x.id, x.name]; }), i.value);
          if (i.value && !r.roles.some(function (x) { return x.id === i.value; })) sel.insertAdjacentHTML("beforeend", '<option value="' + esc(i.value) + '" selected>' + esc(i.value) + " (not found in Discord)</option>");
          i.replaceWith(sel);
        });
        E.toast("Pick a role for each rank, then Save.");
      });
    };
    var mr = $("[data-dmakeroles]"); if (mr) mr.onclick = function () { E.confirm("Create the missing rank roles in Discord?", "The bot makes one role per rank that has none (reusing a role with the same name), in rank order, and saves them here. It needs Manage Roles, and its own role must be above them.", "Create roles").then(function (ok) { if (!ok) return; E.busy(mr, true); E.api("POST", "/integrations/discord/rank-roles/create", {}).then(function (r) { E.busy(mr, false); E.toast(r.success ? (r.made ? r.made + " role(s) created." : "Every rank already has a role.") : r.message, !r.success); if (r.success) E.route(); }); }); };
    var sa = $("[data-dsyncall]"); if (sa) sa.onclick = function () { E.confirm("Give every member their rank role?", "For each member with a Discord ID, the bot gives the role of their rank on this site and removes other rank roles. The website's rank wins.", "Update roles").then(function (ok) { if (!ok) return; E.busy(sa, true); E.api("POST", "/integrations/discord/rank-roles/sync-all", {}).then(function (r) { E.busy(sa, false); E.toast(r.success ? r.ok + " updated, " + r.skipped + " skipped, " + r.failed + " failed." : r.message, !(r.success && !r.failed)); E.route(); }); }); };
  } });

  /* ---------- Google Sheets & Drive ---------- */
  var GSTATE = { pending: ["Pending: credentials needed", "warn"], unchecked: ["Not checked yet", "info"], connected: ["Connected", "good"], error: ["Check failed", "bad"] };
  E.page(/^\/ems\/admin\/google$/, function () {
    return Promise.all([E.api("GET", "/integrations/google"), E.api("GET", "/integrations/logs")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      var g = d.google; E._g = d;
      var logs = (r[1].items || []).filter(function (l) { return l.service !== "discord"; });
      var last = function (x) { return x ? F.dt(x.at) + " · " + (x.ok ? esc(x.detail) : '<span style="color:var(--bad)">' + esc(x.detail) + "</span>") : "never"; };
      var chk = function (x) { return x ? F.dt(x.at) + " · " + (x.ok ? "found “" + esc(x.name) + "”" : '<span style="color:var(--bad)">' + esc(x.error) + "</span>") : "not yet"; };
      var steps = '<ol class="steps"><li>In <b>console.cloud.google.com</b>: create a project (free), then under <b>APIs &amp; Services → Library</b> turn on the <b>Google Sheets API</b> and the <b>Google Drive API</b>.</li>' +
        "<li><b>IAM &amp; Admin → Service Accounts → Create service account</b> (no roles needed). Open it → <b>Keys → Add key → JSON</b>. A .json file downloads. Keep it secret: never paste it in chat, on this site or in the code.</li>" +
        "<li>On <b>Render</b> → the backend service → <b>Environment</b>: add <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> and paste the whole contents of that file as the value, then save (Render restarts the backend).</li>" +
        "<li>Come back here: the page shows the service account's email. Share your spreadsheet and your Drive folder with that email as an <b>Editor</b>.</li><li>Paste the spreadsheet link and folder link below, press <b>Check</b>, then turn each on.</li></ol>";
      var card = function (title, sub, x, field, label, val, checkAttr, toggleAttr, runAttr, runLabel, autoName, autoLabel, autoOn, can) {
        var st = GSTATE[x.state];
        return '<div class="card" style="margin-top:14px"><div class="spread" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">' + title + "</h2>" + E.badge(st[0], st[1]) + '</div><p class="muted">' + sub + "</p>" +
          (can ? '<form class="form" data-gform><label class="f"><span>' + label + '</span><input class="in mono" name="' + field + '" value="' + esc(val) + '" placeholder="Paste the link or the ID"></label><label class="check"><input type="checkbox" name="' + autoName + '"' + (autoOn ? " checked" : "") + "> <span>" + autoLabel + '</span></label><div><button class="btn">Save</button></div></form>' : "") +
          '<dl class="facts"><dt>Check</dt><dd>' + chk(x.lastCheck) + "</dd><dt>Sending</dt><dd>" + (x.enabled ? E.badge("On", "good") : E.badge("Off", "plain")) + "</dd><dt>Last run</dt><dd>" + last(x.lastSync) + "</dd></dl>" +
          (can ? '<div class="row" style="margin-top:10px"><button class="btn" ' + checkAttr + (g.keyValid && val ? "" : " disabled") + ">Check</button>" + (x.state === "connected" ? '<button class="btn ' + (x.enabled ? "" : "pri") + '" ' + toggleAttr + ">" + (x.enabled ? "Turn off" : "Turn on") + "</button>" : "") + (x.enabled ? '<button class="btn pri" ' + runAttr + ">" + runLabel + "</button>" : "") + "</div>" : '<p class="muted small">You can see this, but managing it needs another permission.</p>') + "</div>";
      };
      return '<div class="page-head"><div><h1>Google Sheets &amp; Drive</h1><p class="sub">One-way exports from EMS Command to your Google account. Nothing is read back, and the college portal is never involved.</p></div></div>' +
        '<div class="card"><div class="spread" style="flex-wrap:wrap;gap:8px"><h2 style="margin:0">Service account</h2>' + (g.brokenKey ? E.badge("Key not valid", "bad") : g.keySet ? E.badge("Key set (hidden)", "good") : E.badge("Pending: credentials needed", "warn")) + "</div>" +
        (g.keyValid ? "<p>Share the spreadsheet and the folder with this email as an <b>Editor</b>:</p><div class=\"link-box\"><input class=\"in mono\" readonly value=\"" + esc(g.serviceEmail) + '"><button class="btn" data-copyemail>Copy</button></div>' : g.brokenKey ? "<p>The server has <code>GOOGLE_SERVICE_ACCOUNT_JSON</code>, but it isn't a valid service account key file. Paste the whole .json file's contents again on Render.</p>" : "<p>Google is not connected. Nothing is sent to Google until the server has a service account key and a check succeeds.</p><h3>What's needed</h3>" + steps) + "</div>" +
        card("Google Sheets", "Writes four tabs (Roster, Duty hours, Leave, Events) into one spreadsheet, replacing what was there. Discipline records are never exported.", g.sheets, "spreadsheetId", "Spreadsheet link or ID", g.sheets.spreadsheetId, "data-gcheck=\"sheets\"", "data-gtoggle=\"sheets\"", "data-grun=\"sheets\"", "Export now", "sheetsDaily", "Also export automatically once a day", g.sheets.daily, d.can.sheets) +
        card("Google Drive backups", "Uploads a full EMS backup (.json, no passwords, sessions or reset links) into one folder. Restoring one is described on the Backup page.", g.drive, "folderId", "Folder link or ID", g.drive.folderId, "data-gcheck=\"drive\"", "data-gtoggle=\"drive\"", "data-grun=\"drive\"", "Back up now", "driveWeekly", "Also back up automatically once a week", g.drive.weekly, d.can.drive) +
        '<div class="card" style="margin-top:14px"><h2>Sync log</h2>' + (logs.length ? E.table(["When", "What", "Result"], logs.map(function (l) { return [F.dt(l.at), esc(l.service.replace("google-", "Google ")) + " " + esc(l.action) + ' <span class="muted small">' + esc(l.byName) + "</span>", (l.ok ? E.badge("OK", "good") : E.badge("Failed", "bad")) + " " + esc(l.detail)]; })) : '<p class="muted">Nothing has been sent to Google.</p>') + "</div>" +
        '<p class="muted small">Automatic runs happen while the backend is awake. On Render\'s free plan it sleeps after about 15 quiet minutes; a run that falls due then happens on the next visit.</p>';
    });
  }, { title: "Google Sheets & Drive", crumbs: [["/ems/admin/settings", "Administration"]], after: function () {
    var c = $("[data-copyemail]"); if (c) c.onclick = function () { var i = c.previousElementSibling; i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.resolve(document.execCommand("copy"))).then(function () { E.toast("Copied."); }); };
    $$("[data-gform]").forEach(function (f) { f.onsubmit = function (e) { e.preventDefault(); var body = {}; $$("input", f).forEach(function (i) { body[i.name] = i.type === "checkbox" ? i.checked : i.value.trim(); }); E.api("PUT", "/integrations/google", body).then(function (r) { E.toast(r.success ? "Saved." + (E._g.google.keyValid ? " Run a check to confirm it." : "") : r.message, !r.success); if (r.success) E.route(); }); }; });
    $$("[data-gcheck]").forEach(function (b) { b.onclick = function () { E.busy(b, true); E.api("POST", "/integrations/google/" + b.dataset.gcheck + "/check", {}).then(function (r) { E.busy(b, false); E.toast(r.success ? (r.check.ok ? "Google answered: found “" + r.check.name + "”." : "Check failed: " + r.check.error) : r.message, !(r.success && r.check.ok)); E.route(); }); }; });
    $$("[data-gtoggle]").forEach(function (b) { b.onclick = function () { var w = b.dataset.gtoggle, body = {}; body[w + "Enabled"] = !E._g.google[w].enabled; E.api("PUT", "/integrations/google", body).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); E.route(); }); }; });
    $$("[data-grun]").forEach(function (b) { b.onclick = function () { E.busy(b, true); E.api("POST", "/integrations/google/" + (b.dataset.grun === "sheets" ? "sheets/export" : "drive/backup"), {}).then(function (r) { E.busy(b, false); E.toast(r.success ? (r.result.ok ? "Done: " + r.result.detail : "Failed: " + r.result.error) : r.message, !(r.success && r.result.ok)); E.route(); }); }; });
  } });

  /* ---------- backup (Director) ---------- */
  E.page(/^\/ems\/admin\/backup$/, function () {
    if (!E.me.isDirector) return Promise.resolve(E.errorBox({ message: "Only the Director can download backups." }));
    return Promise.resolve('<div class="page-head"><div><h1>Backup</h1><p class="sub">Everything in EMS Command in one file you keep somewhere safe.</p></div></div>' +
      '<div class="card"><h2>Download a backup</h2><p>The file has the roster, ranks, roles, duty records, shifts, SOP versions, training files, HR records, events, announcements, settings and the most recent 20,000 audit entries. It has <b>no passwords, sessions or password links</b>, so it is safe from sign-in theft, but it is still personal data: keep it private.</p><a class="btn pri" href="/ems/api/v1/backup.json" download data-dl>Download backup (.json)</a></div>' +
      '<div class="card" style="margin-top:14px"><h2>Restoring</h2><ol class="steps"><li>On the computer with the project, put the backup file somewhere, for example <code>Backend/ems-backup.json</code>.</li><li>Make sure <code>MONGODB_URI</code> (in <code>Backend/.env.local</code> or <code>.env</code>) is the database you want to restore <i>into</i>.</li><li>Run <code>node scripts/ems-restore.js ems-backup.json</code> in the <code>Backend</code> folder. It refuses if that database already has EMS members; add <code>--replace</code> to delete the EMS data there first. The college portal\'s data is never touched.</li><li>Start the server, then send each member a new password link (Roster → member → Account), since backups hold no passwords.</li></ol>' +
      (E.can("int.drive") ? '<p class="muted small">Automatic weekly backups to Google Drive are on the <a href="/ems/admin/google">Google page</a>.</p>' : "") + "</div>");
  }, { title: "Backup", crumbs: [["/ems/admin/settings", "Administration"]] });
})();
