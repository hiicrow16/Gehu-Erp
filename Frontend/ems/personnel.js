// HIICROW EMS Command, master plan Phase 3: org chart, departments with sub-departments and supervisors, admin-defined
// profile fields, awards and commendations, performance reviews, temporary access.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  E.navItem({ group: "Department", href: "/ems/org", label: "Org chart", icon: "users", show: function () { return E.can("personnel.view"); } });
  var memberList = function () { return E.api("GET", "/members").then(function (d) { return (d.items || []).filter(function (m) { return !m.archived; }); }); };

  /* ---------- org chart ---------- */
  E.page(/^\/ems\/org$/, function () {
    return E.api("GET", "/org/chart").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var who = function (p) { return p ? '<a href="/ems/roster/' + p.id + '">' + esc(p.fullName) + "</a>" + (p.callSign ? ' <span class="muted mono small">' + esc(p.callSign) + "</span>" : "") : '<span class="muted">–</span>'; };
      var node = function (n) {
        return '<div class="org-node"><div class="org-card" style="border-left-color:' + esc(n.color) + '"><b>' + esc(n.name) + '</b> <a class="muted small" href="/ems/roster?department=' + n.id + '">' + n.members + " member" + (n.members === 1 ? "" : "s") + "</a>" +
          '<div class="small">Head: ' + who(n.head) + "</div>" + (n.supervisors.length ? '<div class="small">Supervisors: ' + n.supervisors.map(who).join(", ") + "</div>" : "") + "</div>" +
          (n.children.length ? '<div class="org-kids">' + n.children.map(node).join("") + "</div>" : "") + "</div>";
      };
      return '<div class="page-head"><div><h1>Org chart</h1><p class="sub">Chain of command by rank, and departments with their sub-departments.</p></div><div class="row">' + (E.can("personnel.departments") ? '<a class="btn" href="/ems/admin/departments">Edit departments</a>' : "") + "</div></div>" +
        '<div class="card"><h2>Chain of command</h2><div class="org-ranks">' + d.divisions.map(function (dv) {
          return '<div class="org-div"><h3>' + esc(dv.name) + "</h3>" + dv.ranks.map(function (r) {
            return '<div class="org-rank"><span class="rank-chip"><i style="background:' + esc(r.color || "#64748b") + '"></i>' + esc(r.name) + '</span><div class="small">' + (r.members.length ? r.members.map(who).join(", ") : '<span class="muted">Vacant</span>') + "</div></div>";
          }).join("") + "</div>";
        }).join("") + "</div></div>" +
        '<div class="card" style="margin-top:14px"><h2>Departments</h2>' + (d.departments.length ? '<div class="org-tree">' + d.departments.map(node).join("") + "</div>" : E.empty("No departments yet", "Create departments and sub-departments to see them here.")) +
        '<p class="muted small">' + d.unassigned + " member" + (d.unassigned === 1 ? " is" : "s are") + " not in a department.</p></div>";
    });
  }, { title: "Org chart", perm: "personnel.view" });

  /* ---------- departments (replaces the simple page): parent, supervisors, archive ---------- */
  E.pages = E.pages.filter(function (p) { return String(p.re) !== String(/^\/ems\/admin\/departments$/); });
  E.page(/^\/ems\/admin\/departments$/, function () {
    return Promise.all([E.api("GET", "/departments"), E.can("personnel.departments") ? memberList() : []]).then(function (r) {
      var list = r[0].items || []; E._depts = list; E._mem = r[1];
      var name = function (id) { var x = list.filter(function (d) { return d.id === id; })[0]; return x ? x.name : ""; };
      var can = E.can("personnel.departments");
      var rows = list.slice().sort(function (a, b) { return (a.archived - b.archived) || a.name.localeCompare(b.name); });
      return '<div class="page-head"><div><h1>Departments</h1><p class="sub">Departments and sub-departments, each with a head and supervisors. See them together on the <a href="/ems/org">org chart</a>.</p></div>' + (can ? '<button class="btn pri" data-adddept>New department</button>' : "") + "</div>" +
        E.table(["Department", "Inside", "Members", ""], rows.map(function (d) {
          return ['<span class="rank-chip"><i style="background:' + esc(d.color) + '"></i>' + esc(d.name) + "</span>" + (d.archived ? " " + E.badge("Archived", "plain") : "") + '<div class="muted small">' + esc(d.description) + "</div>",
            esc(name(d.parent) || "–"), '<a href="/ems/roster?department=' + d.id + '">' + d.members + "</a>",
            can ? '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-editdept="' + d.id + '">Edit</button><button class="btn sm bad" data-deldept="' + d.id + '">Delete</button></div>' : ""];
        }), E.empty("No departments yet", "Add the first one."));
    });
  }, { title: "Departments", perm: "personnel.view", after: function () {
    var list = E._depts || [], mem = E._mem || [];
    var form = function (d) {
      d = d || { name: "", description: "", color: "#38bdf8", parent: null, supervisors: [], head: null, archived: false };
      return '<div class="form"><div class="two"><label class="f"><span>Name</span><input class="in" name="name" value="' + esc(d.name) + '"></label><label class="f"><span>Colour</span><input class="in" type="color" name="color" value="' + esc(d.color) + '" style="width:90px"></label></div>' +
        '<label class="f"><span>Description</span><input class="in" name="description" value="' + esc(d.description) + '"></label>' +
        '<div class="two"><label class="f"><span>Inside (parent department)</span><select class="in" name="parent"><option value="">None: top level</option>' + E.opts(list.filter(function (x) { return x.id !== d.id; }).map(function (x) { return [x.id, x.name]; }), d.parent || "") + "</select></label>" +
        '<label class="f"><span>Head</span><select class="in" name="head"><option value="">None</option>' + E.opts(mem.map(function (m) { return [m.id, m.fullName]; }), d.head || "") + "</select></label></div>" +
        '<div class="f"><span>Supervisors (up to 10)</span><div class="check-list" style="max-height:150px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px">' + mem.map(function (m) { return '<label class="check"><input type="checkbox" name="sup" value="' + m.id + '"' + (d.supervisors.indexOf(m.id) >= 0 ? " checked" : "") + "> " + esc(m.fullName) + "</label>"; }).join("<br>") + "</div></div>" +
        (d.id ? '<label class="check"><input type="checkbox" name="archived"' + (d.archived ? " checked" : "") + "> Archived (hidden from the org chart; members keep it)</label>" : "") + "</div>";
    };
    var read = function (f) { var v = E.formData(f); v.supervisors = $$("[name=sup]:checked", f).map(function (x) { return x.value; }); delete v.sup; v.archived = !!$("[name=archived]", f) && $("[name=archived]", f).checked; v.parent = v.parent || null; v.head = v.head || null; return v; };
    var a = $("[data-adddept]"); if (a) a.onclick = function () { E.dialog({ title: "New department", wide: true, body: form(), ok: "Create", submit: function (f) { return E.send("POST", "/departments", read(f)); } }).then(function (r) { if (r) E.route(); }); };
    $$("[data-editdept]").forEach(function (b) { b.onclick = function () { var d = list.filter(function (x) { return x.id === b.dataset.editdept; })[0]; E.dialog({ title: "Edit department", wide: true, body: form(d), submit: function (f) { return E.send("PUT", "/departments/" + d.id, read(f)); } }).then(function (r) { if (r) E.route(); }); }; });
    $$("[data-deldept]").forEach(function (b) { b.onclick = function () { E.confirm("Delete this department?", "Its members stay, without a department. Its sub-departments move up one level.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/departments/" + b.dataset.deldept).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); E.route(); }); }); }; });
  } });

  /* ---------- profile sections ---------- */
  var cache = {};
  var extra = function (m) { if (!cache[m.id]) cache[m.id] = E.api("GET", "/members/" + m.id + "/extra"); return cache[m.id]; };
  var show = function (v, f) { if (v === null || v === undefined || v === "") return '<span class="muted">–</span>'; if (f.type === "checkbox") return v ? "Yes" : "No"; return esc(String(v)); };
  var input = function (f) {
    var v = f.value === null || f.value === undefined ? "" : f.value, n = 'name="' + esc(f.key) + '"';
    if (f.type === "longtext") return '<textarea class="in" rows="3" ' + n + ">" + esc(v) + "</textarea>";
    if (f.type === "select") return '<select class="in" ' + n + '><option value=""></option>' + E.opts(f.options, v) + "</select>";
    if (f.type === "checkbox") return '<input type="checkbox" ' + n + (v ? " checked" : "") + ">";
    return '<input class="in" type="' + (f.type === "number" ? "number" : f.type === "date" ? "date" : "text") + '" ' + n + ' value="' + esc(v) + '">';
  };
  E.memberSections.push({
    html: function (m) {
      delete cache[m.id];
      return extra(m).then(function (d) {
        if (!d.success) return "";
        var out = "";
        if (d.fields.length) out += '<div class="card"><div class="spread"><h2 style="margin:0">More details</h2>' + (d.fields.some(function (f) { return f.canEdit; }) ? '<button class="btn sm" data-editcustom>Edit</button>' : "") + '</div><dl class="facts">' + d.fields.map(function (f) { return "<dt>" + esc(f.label) + "</dt><dd>" + show(f.value, f) + "</dd>"; }).join("") + "</dl></div>";
        if (d.awards.length || d.can.award) out += '<div class="card"><div class="spread"><h2 style="margin:0">Awards & commendations</h2>' + (d.can.award ? '<button class="btn sm" data-award>Give one</button>' : "") + "</div>" +
          (d.awards.length ? d.awards.map(function (a) { return '<div style="border-top:1px solid var(--line);padding:8px 0">' + E.badge(a.kind, a.kind === "Award" ? "info" : "good") + " <b>" + esc(a.title) + '</b><div class="small">' + esc(a.reason) + '</div><div class="muted small">' + esc(a.byName) + " · " + E.fmt.date(a.at) + (d.can.award ? ' · <a href="#" data-delaward="' + a.id + '">Remove</a>' : "") + "</div></div>"; }).join("") : '<p class="muted">None yet.</p>') + "</div>";
        if (d.reviews && (d.reviews.length || d.can.review)) out += '<div class="card"><div class="spread"><h2 style="margin:0">Performance reviews</h2>' + (d.can.review ? '<button class="btn sm" data-review>Write a review</button>' : "") + "</div>" +
          (d.reviews.length ? d.reviews.map(function (r) { return '<div style="border-top:1px solid var(--line);padding:8px 0"><b>' + esc(r.period) + "</b> · overall " + r.overall + "/5 " + (r.acknowledgedAt ? E.badge("Read", "good") : m.id === E.me.id ? '<button class="btn sm" data-ackrev="' + r.id + '">I\'ve read it</button>' : E.badge("Not read yet", "warn")) +
            '<div class="small">' + r.scores.map(function (s) { return esc(s.label) + ": " + s.score; }).join(" · ") + "</div>" + (r.strengths ? '<div class="small"><b>Strengths:</b> ' + esc(r.strengths) + "</div>" : "") + (r.improve ? '<div class="small"><b>To improve:</b> ' + esc(r.improve) + "</div>" : "") + '<div class="muted small">' + esc(r.byName) + " · " + E.fmt.date(r.at) + "</div></div>"; }).join("") : '<p class="muted">None yet.</p>') + "</div>";
        if (d.tempGrants && (d.tempGrants.length || d.can.grant)) out += '<div class="card"><div class="spread"><h2 style="margin:0">Temporary access</h2>' + (d.can.grant ? '<button class="btn sm" data-tempgrant>Give temporary access</button>' : "") + "</div>" +
          (d.tempGrants.length ? d.tempGrants.map(function (g) { return '<div style="border-top:1px solid var(--line);padding:8px 0"><b>' + esc(g.label) + '</b> until ' + E.fmt.dt(g.until) + '<div class="muted small">' + esc(g.byName) + ": " + esc(g.reason) + (d.can.grant ? ' · <a href="#" data-revoke="' + esc(g.perm) + '">End now</a>' : "") + "</div></div>"; }).join("") : '<p class="muted">None. It ends by itself at the time you set.</p>') + "</div>";
        return out;
      });
    },
    wire: function (m) {
      extra(m).then(function (d) {
        if (!d.success) return;
        var b = $("[data-editcustom]"); if (b) b.onclick = function () {
          E.dialog({ title: "More details", body: '<div class="form">' + d.fields.filter(function (f) { return f.canEdit; }).map(function (f) { return '<label class="f"><span>' + esc(f.label) + (f.required ? " *" : "") + "</span>" + input(f) + (f.help ? '<div class="hint">' + esc(f.help) + "</div>" : "") + "</label>"; }).join("") + "</div>",
            submit: function (f) { var v = {}; d.fields.filter(function (x) { return x.canEdit; }).forEach(function (x) { var el = f.querySelector('[name="' + x.key + '"]'); v[x.key] = x.type === "checkbox" ? el.checked : el.value; }); return E.send("PUT", "/members/" + m.id + "/custom", { values: v }); } }).then(function (r) { if (r) E.route(); });
        };
        b = $("[data-award]"); if (b) b.onclick = function () {
          E.dialog({ title: "Award or commendation for " + m.fullName, body: '<div class="form"><label class="f"><span>Kind</span><select class="in" name="kind"><option>Commendation</option><option>Award</option></select></label><label class="f"><span>Title</span><input class="in" name="title" maxlength="80" placeholder="e.g. Lifesaver of the month"></label><label class="f"><span>Why</span><textarea class="in" rows="3" name="reason" maxlength="1000"></textarea></label></div>', ok: "Give",
            submit: function (f) { return E.send("POST", "/members/" + m.id + "/awards", E.formData(f)); } }).then(function (r) { if (r) E.route(); });
        };
        $$("[data-delaward]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); E.confirm("Remove this award?", "It's taken off their profile. The audit log keeps a record.", "Remove", true).then(function (ok) { if (ok) E.api("DELETE", "/awards/" + a.dataset.delaward).then(function () { E.route(); }); }); }; });
        b = $("[data-review]"); if (b) b.onclick = function () {
          E.dialog({ title: "Performance review: " + m.fullName, wide: true, body: '<div class="form"><label class="f"><span>Period</span><input class="in" name="period" placeholder="e.g. December 2026"></label>' + d.scorecard.map(function (s, i) { return '<label class="f"><span>' + esc(s) + '</span><select class="in" name="s' + i + '"><option value="">Not scored</option>' + E.opts([["1", "1: well below"], ["2", "2: below"], ["3", "3: meets"], ["4", "4: above"], ["5", "5: excellent"]]) + "</select></label>"; }).join("") +
            '<label class="f"><span>Strengths</span><textarea class="in" rows="2" name="strengths"></textarea></label><label class="f"><span>To improve</span><textarea class="in" rows="2" name="improve"></textarea></label></div>', ok: "Save review",
            submit: function (f) { var v = E.formData(f); return E.send("POST", "/members/" + m.id + "/reviews", { period: v.period, strengths: v.strengths, improve: v.improve, scores: d.scorecard.map(function (s, i) { return { label: s, score: Number(v["s" + i]) }; }).filter(function (x) { return x.score; }) }); } }).then(function (r) { if (r) E.route(); });
        };
        $$("[data-ackrev]").forEach(function (a) { a.onclick = function () { E.api("POST", "/reviews/" + a.dataset.ackrev + "/acknowledge").then(function () { E.route(); }); }; });
        b = $("[data-tempgrant]"); if (b) b.onclick = function () {
          E.api("GET", "/permissions/catalogue").then(function (c) {
            var mine = (c.groups || []).map(function (g) { return [g.name || g[0], (g.perms || g.items || g[1] || []).filter(function (p) { return E.can(p.key || p[0]); })]; });
            var opts = mine.map(function (g) { return '<optgroup label="' + esc(g[0]) + '">' + g[1].map(function (p) { var k = p.key || p[0], l = p.label || p[1]; return '<option value="' + esc(k) + '">' + esc(l) + "</option>"; }).join("") + "</optgroup>"; }).join("");
            E.dialog({ title: "Temporary access for " + m.fullName, body: '<div class="form"><label class="f"><span>Permission (only ones you hold)</span><select class="in" name="perm">' + opts + '</select></label><label class="f"><span>For</span><select class="in" name="days">' + E.opts([["0.125", "3 hours"], ["1", "1 day"], ["3", "3 days"], ["7", "1 week"], ["14", "2 weeks"], ["30", "30 days"]], "1") + '</select></label><label class="f"><span>Why</span><input class="in" name="reason" maxlength="200"></label></div>', ok: "Give access",
              submit: function (f) { var v = E.formData(f); return E.send("POST", "/members/" + m.id + "/temp-grants", { perm: v.perm, days: Number(v.days), reason: v.reason }); } }).then(function (r) { if (r) E.route(); });
          });
        };
        $$("[data-revoke]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); E.api("DELETE", "/members/" + m.id + "/temp-grants/" + encodeURIComponent(a.dataset.revoke)).then(function () { E.route(); }); }; });
      });
    },
  });

  /* ---------- my profile: the same sections for members who can't open the roster ---------- */
  E.navItem({ group: "HR", href: "/ems/my-profile", label: "My profile", icon: "user" });
  E.page(/^\/ems\/my-profile$/, function () {
    var me = { id: E.me.id, fullName: E.me.fullName };
    var mine = E.memberSections.filter(function (s) { return !s.show || s.show(me); });
    return Promise.all(mine.map(function (s) { return Promise.resolve(s.html(me)).catch(function () { return ""; }); })).then(function (parts) {
      return '<div class="page-head"><div><h1>My profile</h1><p class="sub">Your details, awards, reviews, duty and certificates.</p></div>' + (E.can("personnel.view") ? '<a class="btn" href="/ems/roster/' + me.id + '">Full roster profile</a>' : "") + '</div><div class="stack">' + (parts.join("") || '<div class="card muted">Nothing here yet.</div>') + "</div>";
    });
  }, { title: "My profile", after: function () { var me = { id: E.me.id, fullName: E.me.fullName }; E.memberSections.forEach(function (s) { if (s.wire && (!s.show || s.show(me))) s.wire(me); }); } });

  /* ---------- control centre: profile fields ---------- */
  E.page(/^\/ems\/admin\/control\/fields$/, function () {
    return E.api("GET", "/personnel/fields").then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._pf = d;
      return '<div class="page-head"><div><h1>Profile fields</h1><p class="sub">Extra fields on every member\'s profile (for example badge number, phone in city, blood type). No code needed.</p></div><div class="row"><a class="btn" href="/ems/admin/control">Control centre</a></div></div>' +
        '<form class="card form" id="pfF"><div id="pfRows"></div>' + (d.canEdit ? '<div class="row"><button type="button" class="btn" data-addpf>Add a field</button><button class="btn pri">Save fields</button></div>' : '<p class="muted small">Only members with “Configure system settings” can change these.</p>') + "</form>";
    });
  }, { title: "Profile fields", perms: ["sys.settings", "sys.modules", "sys.audit"], after: function () {
    var d = E._pf; if (!d) return;
    var row = function (f) {
      f = f || { key: "", label: "", type: "text", options: [], required: false, visibility: "all", selfEdit: false, help: "" };
      return '<div class="pf-row" style="border-top:1px solid var(--line);padding:10px 0"><div class="two"><label class="f"><span>Label</span><input class="in" data-k="label" value="' + esc(f.label) + '"></label><label class="f"><span>Type</span><select class="in" data-k="type">' + E.opts(d.types.map(function (t) { return [t, { text: "Short text", longtext: "Long text", number: "Number", date: "Date", select: "Choice list", checkbox: "Yes / no" }[t]]; }), f.type) + "</select></label></div>" +
        '<div class="two"><label class="f"><span>Choices (for a choice list, comma-separated)</span><input class="in" data-k="options" value="' + esc((f.options || []).join(", ")) + '"></label><label class="f"><span>Help text</span><input class="in" data-k="help" value="' + esc(f.help || "") + '"></label></div>' +
        '<div class="row" style="gap:16px"><label class="check"><input type="checkbox" data-k="required"' + (f.required ? " checked" : "") + '> Required</label><label class="check"><input type="checkbox" data-k="selfEdit"' + (f.selfEdit ? " checked" : "") + '> Members can edit their own</label><label class="check"><input type="checkbox" data-k="staff"' + (f.visibility === "staff" ? " checked" : "") + '> Only staff can see it</label><input type="hidden" data-k="key" value="' + esc(f.key) + '"><button type="button" class="btn sm bad" data-delpf>Remove</button></div></div>';
    };
    var rows = $("#pfRows"); rows.innerHTML = d.fields.length ? d.fields.map(row).join("") : '<p class="muted" data-none>No extra fields yet.</p>';
    var wireDel = function () { $$("[data-delpf]").forEach(function (b) { b.onclick = function () { b.closest(".pf-row").remove(); }; }); };
    wireDel();
    var add = $("[data-addpf]"); if (add) add.onclick = function () { var n = $("[data-none]"); if (n) n.remove(); rows.insertAdjacentHTML("beforeend", row()); wireDel(); };
    $("#pfF").onsubmit = function (e) {
      e.preventDefault();
      var list = $$(".pf-row").map(function (r) { var g = function (k) { return r.querySelector('[data-k="' + k + '"]'); }; return { key: g("key").value, label: g("label").value, type: g("type").value, options: g("options").value, help: g("help").value, required: g("required").checked, selfEdit: g("selfEdit").checked, visibility: g("staff").checked ? "staff" : "all" }; });
      E.api("PUT", "/personnel/fields", { fields: list }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); if (r.success) E.route(); });
    };
  } });
})();
