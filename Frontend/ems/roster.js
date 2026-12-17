// HIICROW EMS Command: the roster and member profiles (accounts, rank, status, permissions).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var STATUSES = ["Active", "Inactive", "On Leave", "Suspended", "Terminated", "Pending Approval"];
  E.STATUSES = STATUSES;
  E.memberColumns = []; // Phase 2 adds duty columns: { head, cell(member) }
  E.memberSections = []; // later phases add profile sections: { show(m), html(m) → Promise<html>, wire(m) }

  E.navItem({ group: "Department", href: "/ems/roster", label: "Roster", icon: "users", show: function () { return E.can("personnel.view"); } });

  var ranksCache = null;
  E.ranks = function (fresh) { return ranksCache && !fresh ? Promise.resolve(ranksCache) : E.api("GET", "/ranks").then(function (d) { ranksCache = d.items || []; return ranksCache; }); };
  E.ranksBelowMe = function (ranks) { var my = E.me.isDirector ? 0 : E.me.rank ? E.me.rank.order : 999; return ranks.filter(function (r) { return r.order > my; }); };

  function linkBox(link) {
    var url = location.origin + link.path;
    return '<div class="msg good" style="margin-bottom:10px">Send this link to the member (on Discord, for example). It works once, until ' + E.fmt.dt(link.expiresAt) + '. Anyone with it can set the password, so send it privately.</div><div class="link-box"><input class="in mono" readonly value="' + esc(url) + '" data-linkurl><button type="button" class="btn" data-copy>Copy</button></div>';
  }
  function wireCopy() { var b = $("[data-copy]"); if (b) b.onclick = function () { var i = $("[data-linkurl]"); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { document.execCommand("copy"); b.textContent = "Copied"; }); }; }
  E.showLink = function (title, link) { return E.dialog({ title: title, body: linkBox(link), ok: false, cancel: "Done", onOpen: wireCopy }); };

  /* ---------- the roster ---------- */
  E.page(/^\/ems\/roster$/, function () {
    var p = E.params(), qs = ["q", "rank", "status", "archived", "department"].filter(function (k) { return p.get(k); }).map(function (k) { return k + "=" + encodeURIComponent(p.get(k)); }).join("&");
    return Promise.all([E.api("GET", "/members" + (qs ? "?" + qs : "")), E.ranks(), E.departments ? E.departments() : []]).then(function (r) {
      var d = r[0], ranks = r[1], depts = r[2]; if (!d.success) return E.errorBox(d);
      var extra = E.memberColumns;
      return '<div class="page-head"><div><h1>Roster</h1><p class="sub">' + d.items.length + " member" + (d.items.length === 1 ? "" : "s") + (p.get("archived") ? " (archived)" : "") + '</p></div><div class="row">' + (E.rosterActions || []).map(function (f) { return f(); }).join("") + (E.can("personnel.create") ? '<button class="btn pri" data-add>Add member</button>' : "") + "</div></div>" +
        '<form class="filters" id="rosterF"><input class="in" type="search" name="q" placeholder="Name, username, EMS ID, call sign" value="' + esc(p.get("q") || "") + '" style="min-width:240px"><select class="in" name="rank"><option value="">All ranks</option>' + E.opts(ranks.map(function (x) { return [x.id, x.name]; }), p.get("rank")) + "</select>" +
        '<select class="in" name="status"><option value="">Any status</option>' + E.opts(STATUSES, p.get("status")) + "</select>" + (depts.length ? '<select class="in" name="department"><option value="">All departments</option>' + E.opts(depts.map(function (x) { return [x.id, x.name]; }), p.get("department")) + "</select>" : "") + '<label class="check" style="align-self:center"><input type="checkbox" name="archived" value="1"' + (p.get("archived") ? " checked" : "") + "> <span>Archived</span></label><button class=\"btn\">Filter</button></form>" +
        E.table(["Member", "EMS ID", "Rank", "Call sign", "Division", "Status"].concat(extra.map(function (c) { return c.head; })), d.items.map(function (m) {
          return ['<div class="row" style="flex-wrap:nowrap">' + E.avatar(m) + "<div><b>" + esc(m.fullName) + '</b><div class="muted small">@' + esc(m.username) + (m.isDirector ? " · Director" : "") + "</div></div></div>", '<span class="mono">' + esc(m.emsId) + "</span>", E.rankChip(m.rank), esc(m.callSign || "–"), esc(m.division || "–"), E.statusBadge(m.status)]
            .concat(extra.map(function (c) { return c.cell(m); }));
        }), E.empty("No members match", p.toString() ? "Try other filters." : "Add the first member to start your roster.", E.can("personnel.create") ? '<button class="btn pri" data-add>Add member</button>' : ""), function (i) { return ' data-href="/ems/roster/' + d.items[i].id + '"'; });
    });
  }, { title: "Roster", perm: "personnel.view", after: function () {
    var f = $("#rosterF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var d = E.formData(f); var q = Object.keys(d).filter(function (k) { return d[k]; }).map(function (k) { return k + "=" + encodeURIComponent(d[k]); }).join("&"); E.go("/ems/roster" + (q ? "?" + q : "")); };
    $$("[data-add]").forEach(function (b) { b.onclick = addMember; });
    (E.rosterWire || []).forEach(function (fn) { fn(); });
  } });

  /* ---------- the roster as a sheet: rank blocks of call-sign positions, like the department's Google Sheet ---------- */
  E.page(/^\/ems\/roster\/sheet$/, function () {
    return E.api("GET", "/roster/sheet").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var c = d.counts, canX = E.can("personnel.edit") || E.can("reports.export");
      var st = function (s) { return E.badge(s, s === "Active" ? "good" : s === "Vacant" ? "plain" : s === "LOA" ? "warn" : "bad"); };
      var heads = ["Rank", "Call sign", "Name", "Status", "Joined", "Last promotion"].map(esc).concat(d.specs.map(esc)).concat(d.showDiscord ? ["Discord ID"] : []);
      var cols = heads.length;
      var body = d.sections.map(function (sec) {
        return '<tr class="sheet-sec"><td colspan="' + cols + '">' + esc(sec.title) + ' <span class="muted small">' + sec.rows.filter(function (r) { return r.member; }).length + " / " + sec.rows.length + "</span></td></tr>" +
          sec.rows.map(function (r) {
            var m = r.member;
            return "<tr" + (m ? ' data-href="/ems/roster/' + m.id + '"' : ' class="vacant"') + "><td>" + esc(r.rank) + '</td><td class="mono">' + esc(r.callSign || "–") + "</td><td>" +
              (m ? "<b>" + esc(m.fullName) + "</b>" + (r.other.length ? '<div class="muted small">' + esc(r.other.join(", ")) + "</div>" : "") : '<span class="muted">Vacant</span>') +
              "</td><td>" + st(r.status) + "</td><td>" + esc(m ? m.joined : "") + "</td><td>" + esc(m ? m.lastPromotion : "") + "</td>" +
              r.specs.map(function (t) { return '<td class="tick">' + (t ? "✓" : "") + "</td>"; }).join("") + (d.showDiscord ? '<td class="mono small">' + esc(m ? m.discordId : "") + "</td>" : "") + "</tr>";
          }).join("");
      }).join("");
      return '<div class="page-head"><div><h1>Roster sheet</h1><p class="sub">' + c.active + " active · " + c.vacant + " vacant · " + c.leave + " on leave · " + c.positions + (c.positions === 1 ? " position" : " positions") + '</p></div><div class="row"><a class="btn" href="/ems/roster">List view</a>' +
        (canX ? '<a class="btn pri" download href="/ems/api/v1/roster/sheet.xlsx">Download Excel</a>' : "") + '<a class="btn" href="/ems/roster/positions">Positions</a></div></div>' +
        (d.sections.length ? '<div class="tbl-wrap"><table class="tbl sheet"><thead><tr>' + heads.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" + body + "</tbody></table></div>" :
          E.empty("No positions yet", "Add call-sign positions (Roster → Positions) or import your roster sheet, and they'll show here in rank blocks.", '<a class="btn pri" href="/ems/roster/positions">Positions</a>'));
    });
  }, { title: "Roster sheet", perm: "personnel.view" });

  function addMember() {
    E.ranks().then(function (ranks) {
      var mine = E.ranksBelowMe(ranks);
      E.dialog({ title: "Add member", body: '<div class="form"><div class="two"><label class="f"><span>Full name (character name)</span><input class="in" name="fullName" required></label><label class="f"><span>Username</span><input class="in" name="username" autocapitalize="none" required><div class="hint">They sign in with this. Letters, numbers, . _ -</div></label></div>' +
        '<div class="two"><label class="f"><span>Rank</span><select class="in" name="rank">' + E.opts(mine.slice().reverse().map(function (r) { return [r.id, r.name]; })) + '</select></label><label class="f"><span>Call sign</span><input class="in" name="callSign" placeholder="e.g. P-210"></label></div>' +
        '<div class="two"><label class="f"><span>Discord username</span><input class="in" name="discordName"></label><label class="f"><span>Discord ID</span><input class="in" name="discordId" inputmode="numeric" placeholder="optional, 15–22 digits"></label></div>' +
        '<label class="f"><span>Joining date</span><input class="in" type="date" name="joinedAt" value="' + new Date().toISOString().slice(0, 10) + '"></label><p class="muted small" style="margin:0">They\'ll get a one-time link to choose their own password.</p></div>', ok: "Create account",
        submit: function (f) { return E.send("POST", "/members", E.formData(f)); } }).then(function (r) {
        if (!r) return;
        E.showLink("Account made for " + r.member.fullName, r.link).then(function () { E.go("/ems/roster/" + r.member.id); });
      });
    });
  }

  /* ---------- a member's profile ---------- */
  E.page(/^\/ems\/roster\/([a-f0-9]{24})$/, function (id) {
    return Promise.all([E.api("GET", "/members/" + id), E.ranks(), E.can("sys.admins") ? E.api("GET", "/members/" + id + "/permissions") : null, E.departments ? E.departments() : []]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      var m = d.member, ranks = r[1], perm = r[2], can = d.canManage, depts = r[3], dept = depts.filter(function (x) { return x.id === m.department; })[0];
      E._member = { m: m, ranks: ranks, perm: perm, depts: depts };
      var actions = can ? '<div class="row">' + (E.can("personnel.edit") ? '<button class="btn" data-edit>Edit</button>' : "") + (E.can("personnel.rank") ? '<button class="btn" data-rank>Change rank</button>' : "") +
        (E.can("personnel.accounts") ? '<button class="btn" data-status>Status</button><button class="btn" data-link>' + (m.passwordSet ? "Reset link" : "Welcome link") + '</button><button class="btn" data-signout>Sign out everywhere</button>' : "") +
        (E.can("personnel.archive") ? '<button class="btn ' + (m.archived ? "" : "bad") + '" data-archive>' + (m.archived ? "Restore" : "Archive") + "</button>" : "") + "</div>" : "";
      var facts = '<dl class="facts"><dt>EMS ID</dt><dd class="mono">' + esc(m.emsId) + "</dd><dt>Username</dt><dd>@" + esc(m.username) + "</dd><dt>Rank</dt><dd>" + E.rankChip(m.rank) + "</dd><dt>Call sign</dt><dd>" + esc(m.callSign || "–") + "</dd><dt>Status</dt><dd>" + E.statusBadge(m.status) + (m.statusReason ? ' <span class="muted small">' + esc(m.statusReason) + "</span>" : "") + (m.archived ? " " + E.badge("Archived", "bad") : "") +
        "</dd><dt>Division</dt><dd>" + esc(m.division || "–") + "</dd><dt>Department</dt><dd>" + (dept ? '<a href="/ems/roster?department=' + dept.id + '">' + esc(dept.name) + "</a>" : "–") + "</dd><dt>Hospital</dt><dd>" + esc(m.hospital || "–") + "</dd><dt>Specialisations</dt><dd>" + (m.specialisations.length ? m.specialisations.map(function (s) { return E.badge(s, "plain"); }).join(" ") : "–") +
        "</dd><dt>Discord</dt><dd>" + esc(m.discordName || "–") + (m.discordId ? ' <span class="muted small mono">' + esc(m.discordId) + "</span>" : "") + "</dd><dt>Joined</dt><dd>" + E.fmt.date(m.joinedAt) + "</dd><dt>Last rank change</dt><dd>" + E.fmt.date(m.lastPromotedAt) + "</dd><dt>Last sign-in</dt><dd>" + E.fmt.ago(m.lastLoginAt) + "</dd><dt>Password</dt><dd>" + (m.passwordSet ? "Set" : E.badge("Not set yet (welcome link)", "warn")) + "</dd></dl>";
      var sections = E.memberSections.filter(function (s) { return !s.show || s.show(m); });
      return Promise.all(sections.map(function (s) { return Promise.resolve(s.html(m)).catch(function () { return ""; }); })).then(function (extra) {
        return '<div class="page-head"><div class="row" style="gap:14px">' + E.avatar(m, "lg") + "<div><h1>" + esc(m.fullName) + '</h1><p class="sub">' + esc(m.rank ? m.rank.name : "") + (m.isDirector ? " · Director" : "") + "</p></div></div>" + actions + "</div>" +
          (!can && E.can("personnel.edit") ? '<div class="msg" style="margin-bottom:14px">You can see this member but not manage them: they\'re at or above your rank' + (m.isDirector ? ", or a Director" : "") + ".</div>" : "") +
          '<div class="grid g2" style="align-items:start"><div class="card"><h2>Details</h2>' + facts + "</div><div class=\"stack\">" + extra.join("") + (perm && perm.success ? permCard(perm, can) : "") + "</div></div>";
      });
    });
  }, { title: "Member", perm: "personnel.view", crumbs: [["/ems/roster", "Roster"]], after: function () {
    var x = E._member; if (!x) return; var m = x.m;
    var reload = function (msg) { if (msg) E.toast(msg); E.route(); };
    var b;
    if ((b = $("[data-edit]"))) b.onclick = function () {
      E.dialog({ title: "Edit " + m.fullName, body: '<div class="form"><div class="two"><label class="f"><span>Full name</span><input class="in" name="fullName" value="' + esc(m.fullName) + '"></label><label class="f"><span>Call sign</span><input class="in" name="callSign" value="' + esc(m.callSign) + '"></label></div>' +
        '<div class="two"><label class="f"><span>Discord username</span><input class="in" name="discordName" value="' + esc(m.discordName) + '"></label><label class="f"><span>Discord ID</span><input class="in" name="discordId" value="' + esc(m.discordId || "") + '"></label></div>' +
        '<div class="two"><label class="f"><span>Hospital</span><input class="in" name="hospital" value="' + esc(m.hospital) + '"></label>' + (E.can("personnel.departments") ? '<label class="f"><span>Division</span><input class="in" name="division" value="' + esc(m.division) + '"></label>' : "") + "</div>" +
        (E.can("personnel.departments") && x.depts.length ? '<label class="f"><span>Department</span><select class="in" name="department"><option value="">(none)</option>' + E.opts(x.depts.map(function (dd) { return [dd.id, dd.name]; }), m.department || "") + "</select></label>" : "") +
        '<div class="two"><label class="f"><span>Joining date</span><input class="in" type="date" name="joinedAt" value="' + (m.joinedAt || "").slice(0, 10) + '"></label><label class="f"><span>Specialisations</span><input class="in" name="specialisations" value="' + esc(m.specialisations.join(", ")) + '"><div class="hint">Comma-separated, e.g. MFC, Forensic, Surgeon</div></label></div></div>',
        submit: function (f) { var d = E.formData(f); d.specialisations = d.specialisations ? d.specialisations.split(",").map(function (s) { return s.trim(); }).filter(Boolean) : []; return E.send("PUT", "/members/" + m.id, d); } }).then(function (r) { if (r) reload("Saved."); });
    };
    if ((b = $("[data-rank]"))) b.onclick = function () {
      var mine = E.ranksBelowMe(x.ranks);
      E.dialog({ title: "Change rank", body: '<label class="f"><span>New rank for ' + esc(m.fullName) + '</span><select class="in" name="rank">' + E.opts(mine.map(function (r) { return [r.id, r.name]; }), m.rankId) + '</select></label><p class="muted small">This is recorded in the audit log. Promotion requests with approvals come in the HR module.</p>', submit: function (f) { return E.send("PUT", "/members/" + m.id, { rank: f.rank.value }); } }).then(function (r) { if (r) reload("Rank changed."); });
    };
    if ((b = $("[data-status]"))) b.onclick = function () {
      E.dialog({ title: "Account status", body: '<div class="form"><label class="f"><span>Status</span><select class="in" name="status">' + E.opts(STATUSES, m.status) + '</select></label><label class="f"><span>Reason</span><input class="in" name="reason" value="' + esc(m.statusReason) + '"><div class="hint">Needed for Suspended and Terminated. Suspended, Terminated and Pending accounts can\'t sign in and are signed out at once.</div></label></div>', submit: function (f) { return E.send("PUT", "/members/" + m.id, E.formData(f)); } }).then(function (r) { if (r) reload("Status saved."); });
    };
    if ((b = $("[data-link]"))) b.onclick = function () { E.api("POST", "/members/" + m.id + "/reset-link").then(function (r) { if (!r.success) return E.toast(r.message, true); E.showLink(m.passwordSet ? "Password reset link" : "Welcome link", r.link); }); };
    if ((b = $("[data-signout]"))) b.onclick = function () { E.confirm("Sign out everywhere?", "Every device " + m.fullName + " is signed in on will be signed out.", "Sign out").then(function (ok) { if (ok) E.api("POST", "/members/" + m.id + "/sign-out").then(function (r) { E.toast(r.success ? r.count + " session(s) ended." : r.message, !r.success); }); }); };
    if ((b = $("[data-archive]"))) b.onclick = function () {
      var on = !m.archived;
      E.dialog({ title: on ? "Archive " + m.fullName + "?" : "Restore " + m.fullName + "?", body: on ? '<p style="margin-top:0">They leave the roster and are signed out. Their history stays and they can be restored.</p><label class="f"><span>Reason</span><input class="in" name="reason"></label>' : "<p style=\"margin:0\">They come back to the roster.</p>", ok: on ? "Archive" : "Restore", danger: on, submit: function (f) { return E.send("POST", "/members/" + m.id + "/archive", { archived: on, reason: f.reason ? f.reason.value : "" }); } }).then(function (r) { if (r) reload(on ? "Archived." : "Restored."); });
    };
    if ((b = $("[data-perms]"))) b.onclick = function () { editPerms(x); };
    E.memberSections.forEach(function (s) { if (s.wire && (!s.show || s.show(m))) s.wire(m); });
  } });

  function permCard(p, can) {
    var extra = p.member.grants.length + p.member.roles.length + p.member.denies.length;
    return '<div class="card"><div class="spread"><h2 style="margin:0">Access</h2>' + (can && !p.member.isDirector && p.member.id !== E.me.id ? '<button class="btn sm" data-perms>Edit access</button>' : "") + "</div>" +
      '<p class="muted small">' + (p.member.isDirector ? "Director: everything." : p.effective.length + " permissions: " + p.fromRank.length + " from the rank" + (extra ? ", plus " + [p.roles.length ? p.roles.length + " role(s)" : "", p.member.grants.length ? p.member.grants.length + " granted" : "", p.member.denies.length ? p.member.denies.length + " denied" : ""].filter(Boolean).join(", ") : "") + ".") + "</p>" +
      (p.roles.length ? '<div class="row">' + p.roles.map(function (r) { return E.badge(r.name, "info"); }).join("") + "</div>" : "") + "</div>";
  }
  function editPerms(x) {
    Promise.all([E.catalogue(), E.api("GET", "/roles")]).then(function (r) {
      var cat = r[0], roles = r[1].items || [], p = x.perm, mem = p.member;
      var roleBoxes = roles.length ? '<div class="row">' + roles.map(function (ro) { return '<label class="check"><input type="checkbox" name="role" value="' + ro.id + '"' + (mem.roles.indexOf(ro.id) >= 0 ? " checked" : "") + "> <span>" + esc(ro.name) + "</span></label>"; }).join("") + "</div>" : '<p class="muted small">No roles exist yet.</p>';
      E.dialog({ title: "Access for " + mem.fullName, wide: true, body: "<h3>Roles</h3>" + roleBoxes + '<h3 style="margin-top:16px">Extra permissions</h3><p class="muted small">Greyed ones come from the rank. You can only tick permissions you hold.</p>' + E.permBoxes(cat, mem.grants, { name: "grant", fixed: p.fromRank, fixedLabel: "rank" }) +
        '<h3 style="margin-top:16px">Taken away</h3><p class="muted small">Denied permissions are removed even when the rank or a role gives them.</p>' + E.permBoxes(cat, mem.denies, { name: "deny" }),
        submit: function (f) {
          var roleIds = $$('input[name="role"]', f).filter(function (i) { return i.checked; }).map(function (i) { return i.value; });
          return E.send("PUT", "/members/" + mem.id + "/permissions", { roles: roleIds, grants: E.permsFrom(f, "grant", mem.grants).filter(function (k) { return p.fromRank.indexOf(k) < 0; }), denies: E.permsFrom(f, "deny", mem.denies) });
        } }).then(function (res) { if (res) { E.toast("Access saved: " + res.effective.length + " permissions."); E.route(); } });
    });
  }
})();
