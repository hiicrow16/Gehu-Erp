// HIICROW EMS Command: system administration (ranks, roles and permissions, audit log, security, settings).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var catalogue = null;
  E.catalogue = function () { return catalogue ? Promise.resolve(catalogue) : E.api("GET", "/permissions/catalogue").then(function (d) { catalogue = d.groups || []; return catalogue; }); };

  E.navItem({ group: "Administration", href: "/ems/admin/ranks", label: "Ranks", icon: "rank", show: function () { return E.can("sys.ranks"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/roles", label: "Roles and permissions", icon: "key", show: function () { return E.canAny("sys.roles", "sys.admins"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/audit", label: "Audit log", icon: "log", show: function () { return E.can("sys.audit"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/security", label: "Security", icon: "lock", show: function () { return E.can("sys.security"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/settings", label: "Settings", icon: "gear", show: function () { return E.canAny("sys.settings", "sys.branding", "duty.config") || (E.me && E.me.isDirector); } });

  // a block of permission checkboxes; `fixed` are shown ticked and locked (they come from the rank or roles)
  E.permBoxes = function (groups, checked, opts) {
    opts = opts || {};
    return '<div class="perm-grid">' + groups.map(function (g) {
      return "<fieldset><legend>" + esc(g.name) + "</legend>" + g.items.map(function (p) {
        var mine = E.can(p.key), on = checked.indexOf(p.key) >= 0, fixed = opts.fixed && opts.fixed.indexOf(p.key) >= 0;
        return '<label class="check' + (fixed ? " from" : "") + '" title="' + esc(p.key) + (mine ? "" : " (you don't hold this, so you can't change it)") + '"><input type="checkbox" name="' + (opts.name || "perm") + '" value="' + p.key + '"' + (on || fixed ? " checked" : "") + (!mine || fixed ? " disabled" : "") + "> <span>" + esc(p.label) + (fixed ? ' <span class="muted">(' + esc(opts.fixedLabel || "default") + ")</span>" : "") + "</span></label>";
      }).join("") + "</fieldset>";
    }).join("") + "</div>";
  };
  // ticked values, keeping the ones the editor couldn't touch (disabled boxes don't submit)
  E.permsFrom = function (form, name, original) {
    var out = [];
    $$('input[name="' + name + '"]', form).forEach(function (i) { if (i.disabled ? (original || []).indexOf(i.value) >= 0 : i.checked) out.push(i.value); });
    return out;
  };

  /* ---------- ranks ---------- */
  E.page(/^\/ems\/admin\/ranks$/, function () {
    return Promise.all([E.api("GET", "/ranks"), E.catalogue()]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      E._ranks = d.items;
      return '<div class="page-head"><div><h1>Ranks</h1><p class="sub">The hierarchy, top first. A rank brings its default permissions; extra access is given per member or through roles.</p></div><button class="btn pri" data-addrank>Add a rank</button></div>' +
        E.table(["#", "Rank", "Division", "Call sign", "Min. hours / week", "Default permissions", "Members", ""], d.items.map(function (x, i) {
          return [x.order, E.rankChip(x) + (x.short ? ' <span class="muted small">' + esc(x.short) + "</span>" : ""), esc(x.division || "–"), esc(x.callsignPrefix || "–"), x.minWeeklyHours || "–", x.perms.length, x.members,
            '<div class="row" style="justify-content:flex-end">' + (E.me.isDirector ? '<button class="btn sm ghost" data-up="' + i + '" aria-label="Move up"' + (i ? "" : " disabled") + '>↑</button><button class="btn sm ghost" data-down="' + i + '" aria-label="Move down"' + (i < d.items.length - 1 ? "" : " disabled") + ">↓</button>" : "") +
            '<button class="btn sm" data-editrank="' + x.id + '">Edit</button>' + (x.members ? "" : '<button class="btn sm bad" data-delrank="' + x.id + '">Remove</button>') + "</div>"];
        })) + '<p class="muted small">Starting ranks and divisions come from the SOP (§4 Ranks and chain of command); default permissions follow its scope table (§5) and Rank Authority Matrix (section 33). Only the Director can reorder ranks or edit ranks at or above their own.</p>';
    });
  }, { title: "Ranks", perm: "sys.ranks", crumbs: [["/ems/dashboard", "Admin"]], after: function () {
    var ranks = E._ranks || [];
    var form = function (x) {
      x = x || { perms: [], color: "#3b82f6", minWeeklyHours: 0 };
      var divs = []; ranks.forEach(function (r) { if (r.division && divs.indexOf(r.division) < 0) divs.push(r.division); });
      return '<div class="form"><div class="two"><label class="f"><span>Name</span><input class="in" name="name" value="' + esc(x.name || "") + '" required></label><label class="f"><span>Short name</span><input class="in" name="short" value="' + esc(x.short || "") + '" maxlength="10"></label></div>' +
        '<div class="two"><label class="f"><span>Division</span><input class="in" name="division" list="divList" value="' + esc(x.division || "") + '"><datalist id="divList">' + divs.map(function (v) { return '<option value="' + esc(v) + '">'; }).join("") + '</datalist></label><label class="f"><span>Call-sign prefix</span><input class="in" name="callsignPrefix" value="' + esc(x.callsignPrefix || "") + '" maxlength="10"></label></div>' +
        '<div class="two"><label class="f"><span>Colour</span><input class="in" type="color" name="color" value="' + esc(x.color) + '"></label><label class="f"><span>Minimum duty hours a week</span><input class="in" type="number" step="0.5" min="0" max="168" name="minWeeklyHours" value="' + (x.minWeeklyHours || 0) + '"></label></div>' +
        '<label class="check"><input type="checkbox" name="ftoEligible"' + (x.ftoEligible ? " checked" : "") + '> <span>Members of this rank can be FTOs (SOP §19: Paramedic / Senior Doctor and above)</span></label>' +
        '<label class="f"><span>Promotion requirements</span><textarea class="in" name="promotionRequirements">' + esc(x.promotionRequirements || "") + '</textarea></label><label class="f"><span>Training requirements</span><textarea class="in" name="trainingRequirements">' + esc(x.trainingRequirements || "") + "</textarea></label>" +
        "<h3>Promotion suggestions</h3><p class=\"muted small\">Members of this rank who meet all of these are listed as ready for the next rank on the Promotions page. Nobody is promoted by itself. Leave all at 0 / empty for no suggestions.</p>" +
        '<div class="two"><label class="f"><span>Days in this rank</span><input class="in" type="number" min="0" max="3650" name="promoteDays" value="' + (x.promoteDays || 0) + '"></label><label class="f"><span>Duty hours in the last 28 days</span><input class="in" type="number" step="0.5" min="0" max="700" name="promoteHours28" value="' + (x.promoteHours28 || 0) + '"></label></div>' +
        '<label class="f"><span>Certificates they must hold (one per line, the certificate title)</span><textarea class="in" name="promoteCerts" rows="2">' + esc((x.promoteCerts || []).join("\n")) + "</textarea></label>" +
        '<h3>Pay</h3><label class="f"><span>In-game pay per verified duty hour (0 = unpaid)</span><input class="in" type="number" step="0.01" min="0" name="payRate" value="' + (x.payRate || 0) + '"></label>' +
        "<h3>Default permissions</h3>" + E.permBoxes(catalogue, x.perms) + "</div>";
    };
    var body = function (f, x) { var d = E.formData(f); d.perms = E.permsFrom(f, "perm", x ? x.perms : []); d.minWeeklyHours = Number(d.minWeeklyHours || 0); d.promoteDays = Number(d.promoteDays || 0); d.promoteHours28 = Number(d.promoteHours28 || 0); d.payRate = Number(d.payRate || 0); d.promoteCerts = String(d.promoteCerts || "").split("\n").map(function (t) { return t.trim(); }).filter(Boolean); d.ftoEligible = !!f.ftoEligible.checked; return d; };
    var add = $("[data-addrank]"); if (add) add.onclick = function () { E.dialog({ title: "Add a rank", wide: true, body: form(), ok: "Add rank", submit: function (f) { return E.send("POST", "/ranks", body(f)); } }).then(function (r) { if (r) { E.toast("Rank added at the bottom of the hierarchy."); E.route(); } }); };
    $$("[data-editrank]").forEach(function (b) { b.onclick = function () { var x = ranks.filter(function (r) { return r.id === b.dataset.editrank; })[0]; E.dialog({ title: "Edit " + x.name, wide: true, body: form(x), submit: function (f) { return E.send("PUT", "/ranks/" + x.id, body(f, x)); } }).then(function (r) { if (r) { E.toast("Rank saved."); E.route(); } }); }; });
    $$("[data-delrank]").forEach(function (b) { b.onclick = function () { E.confirm("Remove this rank?", "It has no members. This can't be undone, but you can add it again.", "Remove", true).then(function (ok) { if (ok) E.api("DELETE", "/ranks/" + b.dataset.delrank).then(function (r) { E.toast(r.success ? "Rank removed." : r.message, !r.success); E.route(); }); }); }; });
    var move = function (i, j) { var ids = ranks.map(function (r) { return r.id; }); var t = ids[i]; ids[i] = ids[j]; ids[j] = t; E.api("PUT", "/ranks/order", { ids: ids }).then(function (r) { if (!r.success) E.toast(r.message, true); E.route(); }); };
    $$("[data-up]").forEach(function (b) { b.onclick = function () { move(+b.dataset.up, +b.dataset.up - 1); }; });
    $$("[data-down]").forEach(function (b) { b.onclick = function () { move(+b.dataset.down, +b.dataset.down + 1); }; });
  } });

  /* ---------- roles ---------- */
  E.page(/^\/ems\/admin\/roles$/, function () {
    return Promise.all([E.api("GET", "/roles"), E.catalogue()]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      E._roles = d.items;
      var names = {}; d.items.forEach(function (x) { names[x.id] = x.name; });
      return '<div class="page-head"><div><h1>Roles and permissions</h1><p class="sub">A role is a named set of permissions (for example "Recruitment team"). Give roles, or single permissions, to members from their profile.</p></div>' + (E.can("sys.roles") ? '<button class="btn pri" data-addrole>New role</button>' : "") + "</div>" +
        E.table(["Role", "Permissions", "Inherits", "Members", ""], d.items.map(function (x) {
          return ["<b>" + esc(x.name) + "</b>" + (x.template ? " " + E.badge("Template", "plain") : "") + '<div class="muted small">' + esc(x.description) + "</div>", x.perms.length, esc(names[x.inherits] || "–"), x.members, E.can("sys.roles") ? '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-editrole="' + x.id + '">Edit</button><button class="btn sm bad" data-delrole="' + x.id + '">Delete</button></div>' : ""];
        }), E.empty("No roles yet", "Ranks bring default permissions. Make a role for a team or job that cuts across ranks.", E.can("sys.roles") ? '<button class="btn pri" data-addrole>New role</button>' : "")) +
        '<div class="card" style="margin-top:14px"><h2>How access is worked out</h2><p class="muted" style="margin:0">Rank defaults + roles (and the roles they inherit) + permissions granted to the member − permissions denied to them. The Director always has everything. Nobody can grant a permission they don\'t hold, change their own access, or manage someone at or above their rank.</p></div>';
    });
  }, { title: "Roles and permissions", perms: ["sys.roles", "sys.admins"], crumbs: [["/ems/dashboard", "Admin"]], after: function () {
    var roles = E._roles || [];
    var form = function (x) {
      x = x || { perms: [] };
      return '<div class="form"><label class="f"><span>Name</span><input class="in" name="name" value="' + esc(x.name || "") + '"></label><label class="f"><span>What it\'s for</span><input class="in" name="description" value="' + esc(x.description || "") + '"></label>' +
        '<div class="two"><label class="f"><span>Also gets everything from</span><select class="in" name="inherits"><option value="">(nothing)</option>' + E.opts(roles.filter(function (r) { return !x.id || r.id !== x.id; }).map(function (r) { return [r.id, r.name]; }), x.inherits) + '</select></label><label class="check" style="align-self:end"><input type="checkbox" name="template"' + (x.template ? " checked" : "") + "> <span>Template (a starting point to copy)</span></label></div><h3>Permissions</h3>" + E.permBoxes(catalogue, x.perms) + "</div>";
    };
    var body = function (f, x) { var d = E.formData(f); return { name: d.name, description: d.description, inherits: d.inherits || null, template: !!f.template.checked, perms: E.permsFrom(f, "perm", x ? x.perms : []) }; };
    $$("[data-addrole]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "New role", wide: true, body: form(), ok: "Create role", submit: function (f) { return E.send("POST", "/roles", body(f)); } }).then(function (r) { if (r) { E.toast("Role created."); E.route(); } }); }; });
    $$("[data-editrole]").forEach(function (b) { b.onclick = function () { var x = roles.filter(function (r) { return r.id === b.dataset.editrole; })[0]; E.dialog({ title: "Edit " + x.name, wide: true, body: form(x), submit: function (f) { return E.send("PUT", "/roles/" + x.id, body(f, x)); } }).then(function (r) { if (r) { E.toast("Role saved."); E.route(); } }); }; });
    $$("[data-delrole]").forEach(function (b) { b.onclick = function () { E.confirm("Delete this role?", "Members who have it lose its permissions (unless they get them another way).", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/roles/" + b.dataset.delrole).then(function (r) { E.toast(r.success ? "Role deleted." : r.message, !r.success); E.route(); }); }); }; });
  } });

  /* ---------- audit log ---------- */
  var ACTIONS = [["", "Everything"], ["auth.", "Sign-ins and passwords"], ["member.", "Members"], ["rank.", "Ranks"], ["role.", "Roles"], ["director.", "Director access"], ["settings.", "Settings"], ["setup.", "Setup"]];
  E.auditActions = ACTIONS;
  E.page(/^\/ems\/admin\/audit$/, function () {
    var p = E.params(), a = p.get("action") || "";
    return E.api("GET", "/audit?limit=100" + (a ? "&action=" + encodeURIComponent(a) : "") + (p.get("before") ? "&before=" + encodeURIComponent(p.get("before")) : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var last = d.items[d.items.length - 1];
      return '<div class="page-head"><div><h1>Audit log</h1><p class="sub">Every important action, newest first. Nobody can edit or delete these records.</p></div></div>' +
        '<div class="filters"><select class="in" data-act aria-label="Show">' + E.opts(ACTIONS, a) + "</select></div>" +
        E.table(["When", "Who", "What", "About", "Change"], d.items.map(function (x) {
          return [E.fmt.dt(x.at), esc(x.actorName || "System") + (x.actorRank ? '<div class="muted small">' + esc(x.actorRank) + "</div>" : ""), '<span class="mono">' + esc(x.action) + "</span>" + (x.note ? '<div class="muted small">' + esc(x.note) + "</div>" : ""), esc(x.targetLabel || x.targetType), diff(x.before, x.after)];
        }), E.empty("Nothing logged yet")) + (d.items.length === 100 && last ? '<p style="text-align:center"><a class="btn" href="/ems/admin/audit?action=' + encodeURIComponent(a) + "&before=" + encodeURIComponent(last.at) + '">Older</a></p>' : "");
    });
  }, { title: "Audit log", perm: "sys.audit", crumbs: [["/ems/dashboard", "Admin"]], after: function () { var s = $("[data-act]"); if (s) s.onchange = function () { E.go("/ems/admin/audit" + (s.value ? "?action=" + encodeURIComponent(s.value) : "")); }; } });
  function diff(b, a) {
    if (b === undefined && a === undefined) return "";
    var keys = {}; [b, a].forEach(function (o) { if (o && typeof o === "object" && !Array.isArray(o)) Object.keys(o).forEach(function (k) { keys[k] = 1; }); });
    var show = function (v) { return v === undefined || v === null ? "–" : typeof v === "object" ? JSON.stringify(v).slice(0, 120) : String(v).slice(0, 120); };
    var ks = Object.keys(keys).filter(function (k) { return JSON.stringify((b || {})[k]) !== JSON.stringify((a || {})[k]); });
    if (!ks.length && (Array.isArray(b) || Array.isArray(a))) return '<span class="small">' + esc(show(b)) + " → " + esc(show(a)) + "</span>";
    return ks.slice(0, 6).map(function (k) { return '<div class="small"><span class="muted">' + esc(k) + ":</span> " + esc(show((b || {})[k])) + " → " + esc(show((a || {})[k])) + "</div>"; }).join("");
  }

  /* ---------- security ---------- */
  E.page(/^\/ems\/admin\/security$/, function () {
    return Promise.all([E.api("GET", "/security/logins?failed=" + (E.params().get("all") ? "0" : "1")), E.api("GET", "/settings")]).then(function (r) {
      var d = r[0], s = r[1]; if (!d.success) return E.errorBox(d);
      var sec = s.security || {};
      return '<div class="page-head"><div><h1>Security</h1><p class="sub">Sign-in attempts, locked accounts and session limits.</p></div></div>' +
        (d.locked.length ? '<div class="card"><h2>Locked right now</h2>' + d.locked.map(function (u) { return '<div class="spread" style="padding:6px 0"><span>' + esc(u.fullName) + ' <span class="muted small">' + esc(u.emsId) + " · until " + E.fmt.time(u.until) + '</span></span><button class="btn sm" data-unlock="' + u.id + '">Unlock</button></div>'; }).join("") + "</div>" : "") +
        '<div class="card"><h2>Session and lockout rules</h2><form class="form" id="secF"><div class="two"><label class="f"><span>Signed out after this many idle hours</span><input class="in" type="number" name="sessionHours" min="1" max="72" value="' + sec.sessionHours + '"></label><label class="f"><span>Signed out after this many days at most</span><input class="in" type="number" name="maxSessionDays" min="1" max="30" value="' + sec.maxSessionDays + '"></label></div>' +
        '<div class="two"><label class="f"><span>Lock an account after this many wrong passwords</span><input class="in" type="number" name="lockAfter" min="3" max="20" value="' + sec.lockAfter + '"></label><label class="f"><span>for this many minutes</span><input class="in" type="number" name="lockMinutes" min="1" max="1440" value="' + sec.lockMinutes + '"></label></div><label class="f"><span>Two-factor sign-in</span><select class="in" name="twoFactor">' + E.opts([["optional", "Optional: members choose"], ["admins", "Required for the Director and anyone with system permissions"], ["all", "Required for everyone"]], sec.twoFactor || "optional") + '</select><div class="hint">Turn it on for yourself first (My profile → Password and sessions). Members who need it and haven\'t set it up can only open the setup page.</div></label><div><button class="btn pri">Save</button></div></form></div>' +
        '<div class="spread" style="margin:20px 0 10px"><h2 style="margin:0">' + (E.params().get("all") ? "All recent sign-ins" : "Failed sign-ins") + '</h2><a class="btn sm" href="/ems/admin/security' + (E.params().get("all") ? "" : "?all=1") + '">' + (E.params().get("all") ? "Only failed" : "Show all") + "</a></div>" +
        E.table(["When", "Username", "Result", "IP", "Device"], d.items.map(function (x) { return [E.fmt.dt(x.at), esc(x.username), x.ok ? E.badge("Signed in", "good") : E.badge(E.reasonText(x.reason), "bad"), '<span class="mono">' + esc(x.ip || "") + "</span>", esc(E.ua(x.ua))]; }), E.empty("No failed sign-ins"));
    });
  }, { title: "Security", perm: "sys.security", crumbs: [["/ems/dashboard", "Admin"]], after: function () {
    $$("[data-unlock]").forEach(function (b) { b.onclick = function () { E.api("POST", "/security/unlock/" + b.dataset.unlock).then(function (r) { E.toast(r.success ? "Unlocked." : r.message, !r.success); E.route(); }); }; });
    var f = $("#secF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var d = E.formData(f); Object.keys(d).forEach(function (k) { if (k !== "twoFactor") d[k] = Number(d[k]); }); E.api("PUT", "/settings", { security: d }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); };
  } });

  /* ---------- settings: identity, colours, timezone, Director access ---------- */
  E.settingsSections = []; // later phases add sections: { title, html: function(s) → html, wire: function() }
  E.page(/^\/ems\/admin\/settings$/, function () {
    return Promise.all([E.api("GET", "/settings"), E.me.isDirector ? E.api("GET", "/members") : null]).then(function (r) {
      var s = r[0]; if (!s.success) return E.errorBox(s);
      var h = s.hospital, members = (r[1] && r[1].items) || [];
      var ident = E.can("sys.branding") ? '<div class="card"><h2>Hospital and department</h2><form class="form" id="idF"><div class="two"><label class="f"><span>Hospital name</span><input class="in" name="name" value="' + esc(h.name) + '"></label><label class="f"><span>Abbreviation</span><input class="in" name="short" value="' + esc(h.short) + '" maxlength="10"></label></div>' +
        '<div class="two"><label class="f"><span>Department name</span><input class="in" name="department" value="' + esc(h.department) + '"></label><label class="f"><span>Location</span><input class="in" name="location" value="' + esc(h.location) + '"></label></div>' +
        '<label class="f"><span>Description</span><textarea class="in" name="description">' + esc(h.description) + '</textarea></label><label class="f"><span>Contact information</span><input class="in" name="contact" value="' + esc(h.contact) + '"></label>' +
        '<h3>Colours</h3><div class="row">' + ["primary", "secondary", "accent"].map(function (k) { return '<label class="f"><span>' + k[0].toUpperCase() + k.slice(1) + '</span><input class="in" type="color" name="c_' + k + '" value="' + esc(h.colors[k]) + '" style="width:90px"></label>'; }).join("") + '</div><div><button class="btn pri">Save identity</button></div></form></div>' : "";
      var sys = E.can("sys.settings") ? '<div class="card"><h2>System</h2><form class="form" id="sysF"><div class="two"><label class="f"><span>Timezone</span><input class="in" name="timezone" value="' + esc(h.timezone) + '" list="tzList"><datalist id="tzList"><option value="Asia/Kolkata"><option value="UTC"><option value="Europe/London"><option value="America/New_York"><option value="America/Los_Angeles"></datalist><div class="hint">Times are stored in UTC and shown in this timezone.</div></label>' +
        '<label class="f"><span>EMS ID prefix</span><input class="in" name="idPrefix" value="' + esc(s.idPrefix) + '" maxlength="8"><div class="hint">New members get IDs like ' + esc(s.idPrefix) + '-0012. Existing IDs never change.</div></label></div><div><button class="btn pri">Save</button></div></form></div>' : "";
      var dirs = members.filter(function (m) { return m.isDirector; });
      var director = E.me.isDirector ? '<div class="card"><h2>Director access</h2><p class="muted">Directors can do everything in EMS Command, including giving and removing Director access. It can\'t be given through permissions or roles. There must always be at least one Director.</p>' +
        dirs.map(function (m) { return '<div class="spread" style="padding:6px 0;border-top:1px solid var(--line)"><span>' + esc(m.fullName) + ' <span class="muted small">' + esc(m.emsId) + "</span></span>" + (dirs.length > 1 ? '<button class="btn sm bad" data-undir="' + m.id + '">Remove Director access</button>' : '<span class="muted small">the only Director</span>') + "</div>"; }).join("") +
        '<div style="margin-top:10px"><button class="btn" data-adddir>Give Director access…</button></div></div>' : "";
      var extra = E.settingsSections.filter(function (x) { return !x.show || x.show(); }).map(function (x) { return x.html(s); }).join("");
      E._settingsMembers = members;
      return '<div class="page-head"><div><h1>Settings</h1><p class="sub">The hospital\'s identity is used on every EMS page and document.</p></div></div><div class="stack">' + ident + sys + extra + director + "</div>";
    });
  }, { title: "Settings", perms: ["sys.settings", "sys.branding", "duty.config"], crumbs: [["/ems/dashboard", "Admin"]], after: function () {
    var f = $("#idF"); if (f) f.onsubmit = function (e) {
      e.preventDefault(); var d = E.formData(f);
      E.api("PUT", "/settings", { hospital: { name: d.name, short: d.short, department: d.department, location: d.location, description: d.description, contact: d.contact }, colors: { primary: d.c_primary, secondary: d.c_secondary, accent: d.c_accent } }).then(function (r) {
        if (!r.success) return E.toast(r.message, true);
        E.hospital = Object.assign(E.hospital, r.hospital); E.applyBranding(); E.toast("Saved. Every EMS page now uses it."); E.route();
      });
    };
    var g = $("#sysF"); if (g) g.onsubmit = function (e) { e.preventDefault(); E.api("PUT", "/settings", E.formData(g)).then(function (r) { if (r.success) E.hospital = Object.assign(E.hospital, r.hospital); E.toast(r.success ? "Saved." : r.message, !r.success); }); };
    E.settingsSections.forEach(function (x) { if (x.wire) x.wire(); });
    var pw = '<label class="f"><span>Your password, to confirm</span><input class="in" type="password" name="password" autocomplete="current-password"></label>';
    var add = $("[data-adddir]"); if (add) add.onclick = function () {
      var list = (E._settingsMembers || []).filter(function (m) { return !m.isDirector && m.status === "Active"; });
      E.dialog({ title: "Give Director access", body: '<div class="form"><div class="msg warn">A Director can do everything, including removing your Director access. Only give it to someone you fully trust.</div><label class="f"><span>Member</span><select class="in" name="member">' + E.opts(list.map(function (m) { return [m.id, m.fullName + " (" + m.emsId + ")"]; })) + "</select></label>" + pw + "</div>", ok: "Give Director access", danger: true, submit: function (f) { return E.send("POST", "/director/grant", E.formData(f)); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } });
    };
    $$("[data-undir]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Remove Director access", body: '<div class="form"><p style="margin:0">They\'ll be signed out and keep only their rank\'s and own permissions.</p>' + pw + "</div>", ok: "Remove", danger: true, submit: function (f) { return E.send("POST", "/director/revoke", { member: b.dataset.undir, password: f.password.value }); } }).then(function (r) { if (r) { E.toast(r.message); if (b.dataset.undir === E.me.id) location.href = "/ems/login"; else E.route(); } }); }; });
  } });
})();
