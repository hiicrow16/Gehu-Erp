// HIICROW EMS Command, Phase 7: reports (SOP Appendix C–J forms, PDF), the fleet & equipment register, analytics,
// logo uploads (Settings) and profile photos.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var RSTAT = { Draft: "plain", Submitted: "info", Returned: "warn", Approved: "good" };
  var ASTAT = { "In Service": "good", Maintenance: "warn", "Out of Service": "bad", Retired: "plain" };
  var analyst = function () { return E.can("duty.view") || E.can("reports.view") || E.can("hr.promotions"); };

  E.navItem({ group: "Operations", href: "/ems/reports", label: "Reports", icon: "file" });
  E.navItem({ group: "Operations", href: "/ems/fleet", label: "Fleet & equipment", icon: "truck", show: function () { return E.can("assets.view"); } });
  E.navItem({ group: "Operations", href: "/ems/analytics", label: "Analytics", icon: "chart", show: analyst });

  var forms = null;
  var loadForms = function () { return forms ? Promise.resolve(forms) : E.api("GET", "/reports/forms").then(function (d) { forms = d.forms || []; return forms; }); };
  var formOf = function (k) { return (forms || []).filter(function (f) { return f.key === k; })[0]; };
  var toLocal = function (iso) { return iso ? E.toInput(iso) : ""; };

  /* ---------- report list ---------- */
  E.page(/^\/ems\/reports$/, function () {
    var p = E.params(), scope = p.get("scope") || "mine";
    return Promise.all([loadForms(), E.api("GET", "/reports?scope=" + scope + (p.get("form") ? "&form=" + p.get("form") : ""))]).then(function (r) {
      var d = r[1]; if (!d.success) return E.errorBox(d);
      var tabs = '<div class="tabs"><a href="/ems/reports" class="' + (scope === "mine" ? "on" : "") + '">Mine</a>' + (d.can.approve ? '<a href="/ems/reports?scope=review" class="' + (scope === "review" ? "on" : "") + '">To review</a>' : "") + (d.can.all ? '<a href="/ems/reports?scope=all" class="' + (scope === "all" ? "on" : "") + '">All</a>' : "") + "</div>";
      return '<div class="page-head"><div><h1>Reports</h1><p class="sub">The report forms from the SOP (§17, forms in §28). A submitted report is never edited: corrections are dated addenda.</p></div><div class="row"><button class="btn pri" data-newrep>New report</button>' + (d.can.export ? '<button class="btn" data-export>Export CSV</button>' : "") + "</div></div>" + tabs +
        (d.items.length ? '<div class="card">' + E.table(["Reference", "Form", "Written by", "When", "Status"], d.items.map(function (x) { return ['<a href="/ems/reports/' + x.id + '" class="mono">' + esc(x.ref) + "</a>", esc(x.formTitle) + (x.assetCode ? ' <span class="muted small">' + esc(x.assetCode) + "</span>" : "") + (x.title ? '<div class="muted small">' + esc(x.title) + "</div>" : ""), esc(x.author.name), F.dt(x.incidentAt || x.createdAt), E.badge(x.status, RSTAT[x.status]) + (x.late ? " " + E.badge("Late", "warn") : "")]; })) + "</div>" : '<div class="card">' + E.empty(scope === "review" ? "Nothing to review" : "No reports yet", scope === "mine" ? "Start one with New report." : "") + "</div>");
    });
  }, { title: "Reports", after: function () {
    $("[data-newrep]").onclick = function () {
      E.dialog({ title: "New report", body: '<div class="pick-list">' + forms.map(function (f) { return '<a class="hit" href="/ems/reports/new/' + f.key + '"><b>' + esc(f.title) + '</b><span class="muted small">SOP ' + esc(f.section) + "</span></a>"; }).join("") + "</div>", ok: false, cancel: "Close" });
      $$("#modal .pick-list a").forEach(function (a) { a.addEventListener("click", function () { var x = $("#modal [data-x]"); if (x) x.click(); }); });
    };
    var x = $("[data-export]"); if (x) x.onclick = function () {
      E.dialog({ title: "Export reports", body: '<div class="form"><label class="f"><span>Form</span><select class="in" name="form">' + E.opts(forms.map(function (f) { return [f.key, f.title]; })) + '</select></label><div class="two"><label class="f"><span>From (optional)</span><input class="in" type="date" name="from"></label><label class="f"><span>To (optional)</span><input class="in" type="date" name="to"></label></div><p class="muted small">Submitted and approved reports only.</p></div>', ok: "Download",
        submit: function (f) { location.href = "/ems/api/v1/reports/export.csv?form=" + f.form.value + (f.from.value ? "&from=" + f.from.value : "") + (f.to.value ? "&to=" + f.to.value : ""); return Promise.resolve(true); } });
    };
  } });

  /* ---------- writing a report ---------- */
  function fieldHtml(f, v, assets) {
    var id = "f_" + f.key, req = f.required ? ' <span class="req">*</span>' : "";
    if (f.type === "check") return '<label class="check sopcheck"><input type="checkbox" name="' + f.key + '"' + (v ? " checked" : "") + "> <span>" + esc(f.label) + "</span></label>";
    var input = f.type === "textarea" ? '<textarea class="in" rows="3" name="' + f.key + '" id="' + id + '" maxlength="4000">' + esc(v || "") + "</textarea>"
      : f.type === "select" ? '<select class="in" name="' + f.key + '" id="' + id + '"><option value="">Choose…</option>' + E.opts(f.options.map(function (o) { return [o, o]; }), v || "") + "</select>"
      : f.type === "asset" ? '<select class="in" name="' + f.key + '" id="' + id + '"><option value="">Choose…</option>' + E.opts(assets.filter(function (a) { return f.kind === "any" || a.kind === f.kind; }).map(function (a) { return [a.id, a.code + (a.name ? " · " + a.name : "") + (a.status !== "In Service" ? " (" + a.status + ")" : "")]; }), v || "") + "</select>"
      : '<input class="in" name="' + f.key + '" id="' + id + '" type="' + (f.type === "number" ? "number" : f.type === "month" ? "month" : "text") + '"' + (f.type === "number" ? ' min="0"' : ' maxlength="200"') + ' value="' + esc(v === null || v === undefined ? "" : v) + '">';
    return '<label class="f" for="' + id + '"><span>' + esc(f.label) + req + "</span>" + input + (f.hint ? '<div class="hint">' + esc(f.hint) + "</div>" : "") + "</label>";
  }
  function editor(form, rep) {
    var needAssets = form.fields.some(function (f) { return f.type === "asset"; });
    return (needAssets && E.can("assets.view") ? E.api("GET", "/assets") : Promise.resolve({ items: [] })).then(function (a) {
      var data = (rep && rep.data) || {}, assets = a.items || [];
      if (needAssets && !assets.length) return '<div class="card">' + E.empty("No vehicles or equipment yet", "Command adds them under Fleet & equipment first.") + "</div>";
      var checks = form.fields.filter(function (f) { return f.type === "check"; }), rest = form.fields.filter(function (f) { return f.type !== "check"; });
      var first = rest.filter(function (f) { return f.type === "asset" || f.type === "text" && ["location", "patient", "facility", "incident"].indexOf(f.key) >= 0; });
      var others = rest.filter(function (f) { return first.indexOf(f) < 0; });
      return (rep && rep.status === "Returned" ? '<div class="msg warn"><b>Returned by ' + esc(rep.reviewedBy) + ":</b> " + esc(rep.reviewNote) + "</div>" : "") +
        '<form class="card form" id="repF" novalidate>' + (form.note ? '<p class="muted small" style="margin:0">' + esc(form.note) + "</p>" : "") +
        '<div class="two">' + (form.when ? '<label class="f"><span>When it happened <span class="req">*</span></span><input class="in" type="datetime-local" name="incidentAt" value="' + (rep ? toLocal(rep.incidentAt) : E.toInput(new Date().toISOString())) + '"></label>' : "") + '<label class="f"><span>Short title (optional)</span><input class="in" name="title" maxlength="140" value="' + esc((rep && rep.title) || "") + '"></label></div>' +
        first.map(function (f) { return fieldHtml(f, data[f.key], assets); }).join("") +
        (checks.length ? '<div class="f"><span>Checklist</span><div class="checks">' + checks.map(function (f) { return fieldHtml(f, data[f.key]); }).join("") + "</div></div>" : "") +
        others.map(function (f) { return fieldHtml(f, data[f.key], assets); }).join("") +
        '<p class="msg bad" data-err hidden></p><div class="row"><button type="button" class="btn" data-save>Save draft</button><button type="button" class="btn pri" data-submit>Submit</button>' + (rep ? '<button type="button" class="btn ghost" data-deldraft' + (rep.status === "Draft" ? "" : " hidden") + ">Delete draft</button>" : "") + "</div></form>";
    });
  }
  function wireEditor(form, rep) {
    var f = $("#repF"); if (!f) return;
    var collect = function () {
      var data = {}; form.fields.forEach(function (x) { var el = f.elements[x.key]; if (el) data[x.key] = x.type === "check" ? el.checked : el.value; });
      var b = { data: data, title: f.title.value }; if (f.incidentAt) b.incidentAt = f.incidentAt.value ? E.fromInput(f.incidentAt.value) : null; return b;
    };
    var go = function (submit, btn) {
      var b = collect(), err = $("[data-err]", f); b.submit = submit; if (!rep) b.form = form.key; err.hidden = true; E.busy(btn, true);
      E.api(rep ? "PUT" : "POST", rep ? "/reports/" + rep.id : "/reports", b).then(function (r) {
        E.busy(btn, false);
        if (!r.success) { err.textContent = r.message; err.hidden = false; if (!rep && /^Saved, but/.test(r.message)) { /* draft created; reload list */ } return; }
        E.toast(r.message || "Saved."); E.go("/ems/reports/" + r.report.id, true);
      });
    };
    $("[data-save]", f).onclick = function () { go(false, this); };
    $("[data-submit]", f).onclick = function () { go(true, this); };
    var del = $("[data-deldraft]", f); if (del) del.onclick = function () { E.confirm("Delete this draft?", "It can't be brought back.").then(function (y) { if (y) E.api("DELETE", "/reports/" + rep.id).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); if (r.success) E.go("/ems/reports"); }); }); };
  }
  E.page(/^\/ems\/reports\/new\/([a-z]+)$/, function (key) {
    return loadForms().then(function () {
      var form = formOf(key); if (!form) return E.errorBox({ message: "No such form." });
      E._form = form;
      return editor(form).then(function (h) { return '<div class="page-head"><div><h1>' + esc(form.title) + '</h1><p class="sub">SOP ' + esc(form.section) + "</p></div></div>" + h; });
    });
  }, { title: "New report", crumbs: [["/ems/reports", "Reports"]], after: function () { wireEditor(E._form); } });

  /* ---------- one report ---------- */
  E.page(/^\/ems\/reports\/([a-f0-9]{24})$/, function (id) {
    return Promise.all([loadForms(), E.api("GET", "/reports/" + id)]).then(function (r) {
      var d = r[1]; if (!d.success) return E.errorBox(d);
      var rep = d.report, form = formOf(rep.form) || { fields: [], title: rep.formTitle, appendix: "", section: "" }; E._rep = d; E._form = form;
      var head = '<div class="page-head"><div><h1><span class="mono">' + esc(rep.ref) + "</span> " + esc(form.title) + '</h1><p class="sub">' + E.badge(rep.status, RSTAT[rep.status]) + (rep.late ? " " + E.badge("Submitted after " + form.dueHours + " hours", "warn") : "") + " · " + esc(rep.author.name) + (rep.submittedAt ? " · submitted " + F.dt(rep.submittedAt) : "") + "</p></div>" + (rep.status !== "Draft" ? '<div class="row"><a class="btn" target="_blank" rel="noopener" href="/ems/api/v1/reports/' + rep.id + '/pdf">PDF</a></div>' : "") + "</div>";
      if (d.can.edit) return editor(form, rep).then(function (h) { return head + h; });
      var val = function (f) { var v = rep.data[f.key]; return f.type === "check" ? (v ? "✔ " : "✘ ") : f.type === "asset" ? (rep.assetCode ? '<a href="/ems/fleet/' + rep.asset + '">' + esc(rep.assetCode) + "</a>" : "–") : v === null || v === undefined || v === "" ? '<span class="muted">–</span>' : esc(String(v)).replace(/\n/g, "<br>"); };
      return head + (rep.reviewNote ? '<div class="msg ' + (rep.status === "Approved" ? "ack" : "warn") + '"><b>' + esc(rep.status) + " by " + esc(rep.reviewedBy) + ":</b> " + esc(rep.reviewNote) + "</div>" : rep.status === "Approved" ? '<div class="msg ack">Approved by ' + esc(rep.reviewedBy) + " · " + F.dt(rep.reviewedAt) + "</div>" : "") +
        '<div class="card"><dl class="facts rep">' + (form.when ? "<dt>When it happened</dt><dd>" + F.dt(rep.incidentAt) + "</dd>" : "") + (rep.title ? "<dt>Title</dt><dd>" + esc(rep.title) + "</dd>" : "") +
        form.fields.map(function (f) { return f.type === "check" ? '<dt class="ck ' + (rep.data[f.key] ? "y" : "n") + '">' + (rep.data[f.key] ? "✔" : "✘") + "</dt><dd>" + esc(f.label) + "</dd>" : "<dt>" + esc(f.label) + "</dt><dd>" + val(f) + "</dd>"; }).join("") + "</dl></div>" +
        (d.can.review ? '<div class="card" style="margin-top:14px"><h2>Review</h2><label class="f"><span>Note (needed to return it)</span><textarea class="in" rows="2" id="revNote" maxlength="1000"></textarea></label><div class="row"><button class="btn pri" data-review="approve">Approve</button><button class="btn" data-review="return">Return for fixing</button></div></div>' : "") +
        '<div class="card" style="margin-top:14px"><h2>Addenda</h2>' + (form.addendaNote ? '<p class="muted small">' + esc(form.addendaNote) + "</p>" : "") + (rep.addenda.length ? rep.addenda.map(function (a) { return '<div class="addendum"><small class="muted">' + F.dt(a.at) + " · " + esc(a.byName) + "</small><p>" + esc(a.text).replace(/\n/g, "<br>") + "</p></div>"; }).join("") : '<p class="muted">None.</p>') +
        (d.can.addendum ? '<label class="f"><span>Add an addendum</span><textarea class="in" rows="2" id="addText" maxlength="2000"></textarea></label><div><button class="btn" data-addend>Add, dated and signed</button></div>' : "") + "</div>";
    });
  }, { title: "Report", crumbs: [["/ems/reports", "Reports"]], after: function () {
    var d = E._rep; if (!d) return;
    if (d.can.edit) return wireEditor(E._form, d.report);
    $$("[data-review]").forEach(function (b) { b.onclick = function () { E.api("POST", "/reports/" + d.report.id + "/review", { decision: b.dataset.review, note: $("#revNote").value }).then(function (r) { E.toast(r.success ? (b.dataset.review === "approve" ? "Approved." : "Returned.") : r.message, !r.success); if (r.success) E.route(); }); }; });
    var a = $("[data-addend]"); if (a) a.onclick = function () { E.api("POST", "/reports/" + d.report.id + "/addenda", { text: $("#addText").value }).then(function (r) { E.toast(r.success ? "Added." : r.message, !r.success); if (r.success) E.route(); }); };
  } });

  /* ---------- fleet & equipment ---------- */
  var assetDialog = function (a) {
    return Promise.all([E.departments(), E.api("GET", "/members/pick?for=assets", undefined, { quiet: true })]).then(function (r) {
      var x = a || { kind: "Vehicle" }, people = (r[1] && r[1].items) || [];
      return E.dialog({ title: a ? "Edit " + a.code : "Add vehicle or equipment", body: '<div class="form"><div class="two"><label class="f"><span>ID</span><input class="in mono" name="code" maxlength="20" placeholder="AMB-01" value="' + esc(x.code || "") + '"></label><label class="f"><span>Kind</span><select class="in" name="kind">' + E.opts([["Vehicle", "Vehicle"], ["Equipment", "Equipment"]], x.kind) + '</select></label></div><div class="two"><label class="f"><span>Type</span><input class="in" name="type" maxlength="40" placeholder="Ambulance, defibrillator…" value="' + esc(x.type || "") + '"></label><label class="f"><span>Name (optional)</span><input class="in" name="name" maxlength="80" value="' + esc(x.name || "") + '"></label></div>' +
        '<div class="two"><label class="f"><span>Plate (vehicles)</span><input class="in mono" name="plate" maxlength="16" value="' + esc(x.plate || "") + '"></label><label class="f"><span>Department</span><select class="in" name="department"><option value="">None</option>' + E.opts(r[0].map(function (k) { return [k.id, k.name]; }), x.department ? x.department.id : "") + "</select></label></div>" +
        (people.length ? '<label class="f"><span>Assigned to (optional)</span><select class="in" name="assignedTo"><option value="">Nobody</option>' + E.opts(people.map(function (p) { return [p.id, p.fullName + " · " + p.emsId]; }), x.assignedTo ? x.assignedTo.id : "") + "</select></label>" : "") +
        '<label class="f"><span>Notes</span><textarea class="in" name="notes" rows="2" maxlength="1000">' + esc(x.notes || "") + "</textarea></label></div>", ok: a ? "Save" : "Add",
        submit: function (f) { var b = E.formData(f); return E.send(a ? "PUT" : "POST", a ? "/assets/" + a.id : "/assets", b); } });
    });
  };
  E.page(/^\/ems\/fleet$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/assets" + (st ? "?status=" + encodeURIComponent(st) : "")).then(function (d) {
      if (!d.success) return E.errorBox(d); E._fleet = d;
      var due = d.items.filter(function (a) { return a.auditDue; }).length;
      return '<div class="page-head"><div><h1>Fleet &amp; equipment</h1><p class="sub">SOP §16: vehicles and equipment are audited at least weekly (Appendix J); ambulances are inspected before each shift (Appendix C).</p></div><div class="row"><a class="btn" href="/ems/reports/new/inspection">Inspect a vehicle</a><a class="btn" href="/ems/reports/new/audit">Log an audit</a>' + (d.canManage ? '<button class="btn pri" data-addasset>Add</button>' : "") + "</div></div>" +
        '<div class="tabs"><a href="/ems/fleet" class="' + (st ? "" : "on") + '">Current</a>' + ["Out of Service", "Maintenance", "Retired"].map(function (s) { return '<a href="/ems/fleet?status=' + encodeURIComponent(s) + '" class="' + (st === s ? "on" : "") + '">' + s + "</a>"; }).join("") + "</div>" +
        (due && !st ? '<div class="msg warn">' + due + " " + (due === 1 ? "item hasn't" : "items haven't") + " been audited in the last 7 days.</div>" : "") +
        (d.items.length ? '<div class="card">' + E.table(["ID", "What", "Status", "Last inspection", "Last audit"], d.items.map(function (a) { return ['<a class="mono" href="/ems/fleet/' + a.id + '">' + esc(a.code) + "</a>", esc(a.type || a.kind) + (a.name ? ' <span class="muted small">' + esc(a.name) + "</span>" : "") + (a.plate ? ' <span class="mono small">' + esc(a.plate) + "</span>" : ""), E.badge(a.status, ASTAT[a.status]), a.kind === "Vehicle" ? (a.lastInspection ? F.ago(a.lastInspection.at) + " " + (a.lastInspection.ok ? E.badge("OK", "good") : E.badge("Issues", "bad")) : '<span class="muted">never</span>') : '<span class="muted">–</span>', a.lastAudit ? F.ago(a.lastAudit.at) + " " + E.badge(a.lastAudit.result, a.lastAudit.result === "Pass" ? "good" : "bad") + (a.auditDue ? " " + E.badge("Due", "warn") : "") : E.badge("Never audited", "warn")]; })) + "</div>" : '<div class="card">' + E.empty("Nothing here", d.canManage ? "Add the department's vehicles and equipment." : "") + "</div>");
    });
  }, { title: "Fleet & equipment", perm: "assets.view", after: function () { var b = $("[data-addasset]"); if (b) b.onclick = function () { assetDialog().then(function (r) { if (r) { E.toast("Added."); E.route(); } }); }; } });
  E.page(/^\/ems\/fleet\/([a-f0-9]{24})$/, function (id) {
    return E.api("GET", "/assets/" + id).then(function (d) {
      if (!d.success) return E.errorBox(d); E._asset = d; var a = d.asset;
      return '<div class="page-head"><div><h1><span class="mono">' + esc(a.code) + "</span> " + esc(a.type || a.kind) + '</h1><p class="sub">' + E.badge(a.status, ASTAT[a.status]) + (a.statusNote ? " " + esc(a.statusNote) : "") + "</p></div>" + (d.canManage ? '<div class="row"><button class="btn" data-editasset>Edit</button><button class="btn" data-assetstatus>Change status</button></div>' : "") + "</div>" +
        '<div class="grid g2" style="align-items:start"><div class="card"><dl class="facts"><dt>Kind</dt><dd>' + esc(a.kind) + "</dd>" + (a.name ? "<dt>Name</dt><dd>" + esc(a.name) + "</dd>" : "") + (a.plate ? '<dt>Plate</dt><dd class="mono">' + esc(a.plate) + "</dd>" : "") + "<dt>Department</dt><dd>" + esc(a.department ? a.department.name : "–") + "</dd><dt>Assigned to</dt><dd>" + (a.assignedTo ? esc(a.assignedTo.fullName) : "–") + "</dd>" +
        "<dt>Last inspection</dt><dd>" + (a.lastInspection ? F.dt(a.lastInspection.at) + " · " + esc(a.lastInspection.byName) + " " + (a.lastInspection.ok ? E.badge("OK", "good") : E.badge("Issues", "bad")) : "never") + "</dd><dt>Last audit</dt><dd>" + (a.lastAudit ? F.dt(a.lastAudit.at) + " · " + esc(a.lastAudit.result) + " · " + esc(a.lastAudit.byName) : "never") + (a.auditDue ? " " + E.badge("Due", "warn") : "") + "</dd>" + (a.notes ? "<dt>Notes</dt><dd>" + esc(a.notes) + "</dd>" : "") + '</dl><div class="row" style="margin-top:12px">' + (a.kind === "Vehicle" ? '<a class="btn sm" href="/ems/reports/new/inspection">Inspect</a>' : "") + '<a class="btn sm" href="/ems/reports/new/audit">Log an audit</a></div></div>' +
        '<div class="card"><h2>Reports</h2>' + (d.reports.length ? d.reports.map(function (r) { return '<a class="hit" href="/ems/reports/' + r.id + '"><b class="mono">' + esc(r.ref) + "</b> " + esc(r.formTitle) + ' <span class="muted small">' + esc(r.author.name) + " · " + F.dt(r.incidentAt || r.submittedAt) + "</span></a>"; }).join("") : '<p class="muted">None yet.</p>') + '<h2 style="margin-top:16px">Status history</h2>' + (a.history.length ? a.history.map(function (h) { return '<div class="small" style="padding:4px 0;border-top:1px solid var(--line)">' + F.dt(h.at) + " · " + esc(h.byName) + ": " + (h.from ? esc(h.from) + " → " : "") + esc(h.to) + (h.note ? ' <span class="muted">' + esc(h.note) + "</span>" : "") + "</div>"; }).join("") : '<p class="muted">–</p>') + "</div></div>";
    });
  }, { title: "Vehicle / equipment", perm: "assets.view", crumbs: [["/ems/fleet", "Fleet & equipment"]], after: function () {
    var d = E._asset; if (!d || !d.canManage) return;
    $("[data-editasset]").onclick = function () { assetDialog(d.asset).then(function (r) { if (r) { E.toast("Saved."); E.route(); } }); };
    $("[data-assetstatus]").onclick = function () {
      E.dialog({ title: "Change status", body: '<div class="form"><label class="f"><span>Status</span><select class="in" name="status">' + E.opts(["In Service", "Maintenance", "Out of Service", "Retired"].map(function (s) { return [s, s]; }), d.asset.status) + '</select></label><label class="f"><span>Why (needed unless it goes back into service)</span><input class="in" name="note" maxlength="300"></label></div>', ok: "Save",
        submit: function (f) { return E.send("POST", "/assets/" + d.asset.id + "/status", { status: f.status.value, note: f.note.value }); } }).then(function (r) { if (r) { E.toast("Saved."); E.route(); } });
    };
  } });

  /* ---------- analytics ---------- */
  function bars(series, key, label, unit) {
    var max = Math.max.apply(null, series.map(function (w) { return w[key]; }).concat([1]));
    var total = series.reduce(function (s, w) { return s + w[key]; }, 0);
    if (!total) return '<div class="card chart"><h3 style="margin:0">' + esc(label) + '</h3><p class="muted chart-empty">Nothing recorded in these ' + series.length + " weeks.</p></div>";
    return '<div class="card chart"><div class="spread"><h3 style="margin:0">' + esc(label) + '</h3><span class="muted small">' + (Math.round(total * 10) / 10) + " " + unit + " in " + series.length + ' weeks</span></div><div class="bars" role="img" aria-label="' + esc(label) + ' per week">' +
      series.map(function (w) { var h = Math.round((w[key] / max) * 100); return '<div class="bar' + (w.partial ? " partial" : "") + '" tabindex="0"><i style="height:' + Math.max(h, w[key] ? 2 : 0) + '%"></i><span class="tip"><b>' + w[key] + " " + unit + "</b>Week of " + F.date(w.week) + (w.partial ? " (so far)" : "") + "</span></div>"; }).join("") +
      '</div><div class="bar-axis"><span>' + F.date(series[0].week) + "</span><span>this week</span></div></div>";
  }
  E.page(/^\/ems\/analytics$/, function () {
    var weeks = Number(E.params().get("weeks")) || 12;
    return E.api("GET", "/analytics?weeks=" + weeks).then(function (d) {
      if (!d.success) return E.errorBox(d); E._an = d;
      var w = d.weeks, last = w[w.length - 2] || w[0];
      var tile = function (n, l, s) { return '<div class="card stat"><b>' + n + "</b><span>" + esc(l) + "</span>" + (s ? '<small class="muted">' + s + "</small>" : "") + "</div>"; };
      var rmax = Math.max.apply(null, d.roster.byRank.map(function (r) { return r.count; }).concat([1]));
      return '<div class="page-head"><div><h1>Analytics</h1><p class="sub">Week by week, in ' + esc(d.tz) + ' time. Only real records are counted.</p></div><div class="row"><select class="in" data-weeks>' + E.opts([["4", "4 weeks"], ["12", "12 weeks"], ["26", "26 weeks"]], String(weeks)) + "</select><a class=\"btn\" href=\"/ems/analytics/ops\">Operations</a>" + (d.canExport ? '<a class="btn" href="/ems/api/v1/analytics/export.csv?weeks=' + weeks + '" download>Export CSV</a>' : "") + "</div></div>" +
        '<div class="grid g4">' + tile(d.roster.total, "members", (d.roster.byStatus.Active || 0) + " active") + tile(last.dutyHours, "duty hours last week", last.activeMembers + " members on duty") + tile(last.reports, "reports last week", last.pcrs + " PCRs") + tile(d.fleet.total, "vehicles & equipment", d.fleet.auditDue ? d.fleet.auditDue + " audit due" : "all audited") + "</div>" +
        '<div class="grid g2" style="margin-top:14px">' + bars(w, "dutyHours", "Duty hours", "h") + bars(w, "activeMembers", "Members on duty", "members") + bars(w, "reports", "Reports submitted", "reports") + bars(w, "leaveDays", "Leave days", "days") + "</div>" +
        '<div class="grid g2" style="margin-top:14px"><div class="card"><h3>Members by rank</h3>' + d.roster.byRank.map(function (r) { return '<div class="hbar"><span>' + esc(r.name) + '</span><div><i style="width:' + Math.round((r.count / rmax) * 100) + '%"></i></div><b>' + r.count + "</b></div>"; }).join("") + "</div>" +
        '<div class="card"><h3>In these ' + w.length + " weeks</h3>" + E.table(["", "Count"], [["Reports by form", ""]].concat(d.reportsByForm.filter(function (f) { return f.count; }).map(function (f) { return ['<span style="padding-left:12px">' + esc(f.title) + "</span>", f.count]; })).concat([["Applications", Object.keys(d.applications).reduce(function (s, k) { return s + d.applications[k]; }, 0)], ["Promotions approved", w.reduce(function (s, x) { return s + x.promotions; }, 0)], ["Discipline records", w.reduce(function (s, x) { return s + x.discipline; }, 0)], ["Field training passed", w.reduce(function (s, x) { return s + x.trainingPassed; }, 0)]])) + "</div></div>" +
        '<details class="card" style="margin-top:14px"><summary>Table view</summary>' + E.table(["Week of", "Duty hours", "On duty", "Reports", "PCRs", "Leave days", "Applications", "Promotions", "Discipline", "Training passed"], w.map(function (x) { return [F.date(x.week) + (x.partial ? " (so far)" : ""), x.dutyHours, x.activeMembers, x.reports, x.pcrs, x.leaveDays, x.applications, x.promotions, x.discipline, x.trainingPassed]; })) + "</details>";
    });
  }, { title: "Analytics", show: analyst, after: function () { var s = $("[data-weeks]"); if (s) s.onchange = function () { E.go("/ems/analytics?weeks=" + s.value); }; } });

  /* ---------- logos (Settings) ---------- */
  var SLOTS = [["emsLogo", "EMS logo", "Top-left of every page"], ["hospitalLogo", "Hospital logo", "Used where there's no EMS logo"], ["loginLogo", "Sign-in page logo", "Optional"], ["favicon", "Browser tab icon", "Square PNG, up to 256 KB"], ["defaultAvatar", "Default profile photo", "Optional"]];
  E.settingsSections.push({ show: function () { return E.can("sys.branding"); }, html: function () {
    var L = (E.hospital && E.hospital.logos) || {};
    return '<div class="card"><h2>Logos</h2><p class="muted small">PNG, JPG or WebP, up to 1 MB. Logos are public: the sign-in page shows them.</p><div class="logo-grid">' + SLOTS.map(function (s) { return '<div class="logo-slot"><div class="logo-prev">' + (L[s[0]] ? '<img alt="" src="/ems/api/v1/files/' + esc(L[s[0]]) + '">' : '<span class="muted small">none</span>') + "</div><b>" + s[1] + '</b><small class="muted">' + s[2] + '</small><div class="row"><label class="btn sm">Upload<input type="file" accept="image/png,image/jpeg,image/webp" data-logo="' + s[0] + '" hidden></label>' + (L[s[0]] ? '<button class="btn sm ghost" data-unlogo="' + s[0] + '">Remove</button>' : "") + "</div></div>"; }).join("") + "</div></div>";
  }, wire: function () {
    var after = function () { E.loadMe().then(function () { E.applyBranding(); E.route(); }); };
    $$("[data-logo]").forEach(function (i) { i.onchange = function () { if (!i.files[0]) return; var fd = new FormData(); fd.append("file", i.files[0]); E.api("POST", "/settings/logos/" + i.dataset.logo, fd).then(function (r) { E.toast(r.success ? "Uploaded." : r.message, !r.success); if (r.success) after(); }); }; });
    $$("[data-unlogo]").forEach(function (b) { b.onclick = function () { E.api("DELETE", "/settings/logos/" + b.dataset.unlogo).then(function (r) { E.toast(r.success ? "Removed." : r.message, !r.success); if (r.success) after(); }); }; });
  } });

  /* ---------- profile photos ---------- */
  function photoTools(who, has) {
    return '<div class="row" style="margin-top:8px"><label class="btn sm">' + (has ? "Change photo" : "Add a photo") + '<input type="file" accept="image/png,image/jpeg,image/webp" data-photo="' + who + '" hidden></label>' + (has ? '<button class="btn sm ghost" data-unphoto="' + who + '">Remove</button>' : "") + "</div>";
  }
  function wirePhoto(done) {
    $$("[data-photo]").forEach(function (i) { i.onchange = function () { if (!i.files[0]) return; var fd = new FormData(); fd.append("file", i.files[0]); E.api("POST", "/members/" + i.dataset.photo + "/avatar", fd).then(function (r) { E.toast(r.success ? "Photo saved." : r.message, !r.success); if (r.success) done(); }); }; });
    $$("[data-unphoto]").forEach(function (b) { b.onclick = function () { E.api("DELETE", "/members/" + b.dataset.unphoto + "/avatar").then(function (r) { E.toast(r.success ? "Removed." : r.message, !r.success); if (r.success) done(); }); }; });
  }
  E.profileAfter = E.profileAfter || [];
  E.profileAfter.push(function () {
    var box = $("[data-profile-photo]"); if (!box) return;
    box.innerHTML = photoTools("me", !!E.me.avatar) + '<p class="muted small" style="margin:4px 0 0">PNG, JPG or WebP, up to 1 MB.</p>';
    wirePhoto(function () { E.loadMe().then(function () { E.route(); }); });
  });
  E.memberSections.push({ show: function (m) { return E.can("personnel.edit") && m.id !== E.me.id && !m.isDirector; }, html: function (m) { return Promise.resolve('<div class="card"><h2>Photo</h2>' + photoTools(m.id, !!m.avatar) + "</div>"); }, wire: function () { wirePhoto(function () { E.route(); }); } });
})();
