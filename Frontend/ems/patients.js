// HIICROW EMS Command, master plan Phase 7: patient records (MDT), certificates, public certificate check.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  E.navItem({ group: "Operations", href: "/ems/patients", label: "Patient records", icon: "file", show: function () { return E.can("patients.view"); } });
  E.navItem({ group: "Training", href: "/ems/certificates", label: "Certificates", icon: "cap" });
  var RP = '<p class="muted small">Records of role-play characters on the server. Opening a record is written to the audit log.</p>';
  var flagBadge = function (f) { return E.badge(f, /DNR|Violent|Infectious|Allergy/.test(f) ? "bad" : "warn"); };

  var pForm = function (meta, p) {
    p = p || { name: "", citizenId: "", dob: "", sex: "", phone: "", bloodType: "", allergies: "", conditions: "", medications: "", emergencyContact: "", flags: [], notes: "" };
    return '<div class="form"><div class="two"><label class="f"><span>Name</span><input class="in" name="name" maxlength="80" value="' + esc(p.name) + '"></label><label class="f"><span>Citizen ID (in game)</span><input class="in" name="citizenId" maxlength="40" value="' + esc(p.citizenId) + '"></label></div>' +
      '<div class="two"><label class="f"><span>Date of birth</span><input class="in" type="date" name="dob" value="' + esc(p.dob) + '"></label><label class="f"><span>Sex</span><input class="in" name="sex" maxlength="20" value="' + esc(p.sex) + '"></label></div>' +
      '<div class="two"><label class="f"><span>Phone</span><input class="in" name="phone" maxlength="30" value="' + esc(p.phone) + '"></label><label class="f"><span>Blood type</span><select class="in" name="bloodType"><option value="">Unknown</option>' + E.opts(meta.bloodTypes, p.bloodType) + "</select></label></div>" +
      '<label class="f"><span>Allergies</span><input class="in" name="allergies" maxlength="500" value="' + esc(p.allergies) + '"></label>' +
      '<label class="f"><span>Conditions</span><textarea class="in" rows="2" name="conditions" maxlength="1000">' + esc(p.conditions) + '</textarea></label><label class="f"><span>Medications</span><textarea class="in" rows="2" name="medications" maxlength="1000">' + esc(p.medications) + "</textarea></label>" +
      '<label class="f"><span>Emergency contact</span><input class="in" name="emergencyContact" maxlength="120" value="' + esc(p.emergencyContact) + '"></label>' +
      '<div class="f"><span>Flags</span><div class="row" style="flex-wrap:wrap;gap:4px 14px">' + meta.flags.map(function (f) { return '<label class="check"><input type="checkbox" name="flag" value="' + esc(f) + '"' + (p.flags.indexOf(f) >= 0 ? " checked" : "") + "> " + esc(f) + "</label>"; }).join("") + "</div></div>" +
      '<label class="f"><span>Notes</span><textarea class="in" rows="3" name="notes" maxlength="2000">' + esc(p.notes) + "</textarea></label></div>";
  };
  var readP = function (f) { var v = E.formData(f); v.flags = $$("[name=flag]:checked", f).map(function (x) { return x.value; }); delete v.flag; return v; };

  /* ---------- search ---------- */
  E.page(/^\/ems\/patients$/, function () {
    var q = E.params().get("q") || "";
    return Promise.all([E.api("GET", "/patients?q=" + encodeURIComponent(q)), E.api("GET", "/patients/meta")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d); E._pm = r[1];
      return '<div class="page-head"><div><h1>Patient records</h1>' + RP + "</div>" + (r[1].canEdit ? '<button class="btn pri" data-newpat>New patient</button>' : "") + "</div>" +
        '<form class="filters" id="pq"><input class="in" name="q" placeholder="Name, citizen ID, phone or PAT number" value="' + esc(q) + '" style="max-width:360px"><button class="btn">Search</button></form>' +
        E.table(["Patient", "Citizen ID", "Born", "Flags", "Updated"], d.items.map(function (p) { return ["<b>" + esc(p.name) + '</b> <span class="muted mono small">' + esc(p.ref) + "</span>", esc(p.citizenId || "–"), esc(p.dob || "–"), p.flags.map(flagBadge).join(" "), E.fmt.dt(p.updatedAt)]; }),
          E.empty(q ? "No match" : "No records yet", q ? "Try another name or ID." : "Add the first patient."), function (i) { return 'data-href="/ems/patients/' + d.items[i].id + '"'; });
    });
  }, { title: "Patient records", perm: "patients.view", after: function () {
    $("#pq").onsubmit = function (e) { e.preventDefault(); E.go("/ems/patients?q=" + encodeURIComponent(E.formData(e.target).q)); };
    var b = $("[data-newpat]"); if (b) b.onclick = function () { E.dialog({ title: "New patient", wide: true, body: pForm(E._pm), ok: "Create", submit: function (f) { return E.send("POST", "/patients", readP(f)); } }).then(function (r) { if (r && r.patient) E.go("/ems/patients/" + r.patient.id); }); };
  } });

  /* ---------- one patient ---------- */
  E.page(/^\/ems\/patients\/([a-f0-9]{24})$/, function (m) {
    return Promise.all([E.api("GET", "/patients/" + m), E.api("GET", "/patients/meta")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d); E._pm = r[1]; E._pat = d;
      var p = d.patient, row = function (k, v) { return "<dt>" + k + "</dt><dd>" + (v ? esc(v) : '<span class="muted">–</span>') + "</dd>"; };
      return '<div class="page-head"><div><h1>' + esc(p.name) + ' <span class="muted mono" style="font-size:.6em">' + esc(p.ref) + '</span></h1><p class="sub">' + p.flags.map(flagBadge).join(" ") + (p.archived ? " " + E.badge("Archived", "plain") : "") + '</p></div><div class="row"><a class="btn" href="/ems/patients">Search</a>' + (d.canEdit ? '<button class="btn" data-editpat>Edit</button><button class="btn pri" data-addenc>Add encounter</button>' : "") + "</div></div>" +
        '<div class="grid g2" style="align-items:start"><div class="card"><h2>Details</h2><dl class="facts">' + row("Citizen ID", p.citizenId) + row("Born", p.dob) + row("Sex", p.sex) + row("Phone", p.phone) + row("Blood type", p.bloodType) + row("Allergies", p.allergies) + row("Conditions", p.conditions) + row("Medications", p.medications) + row("Emergency contact", p.emergencyContact) + "</dl>" + (p.notes ? '<p style="white-space:pre-wrap">' + esc(p.notes) + "</p>" : "") + '<p class="muted small">Record made by ' + esc(p.createdByName || "–") + " · " + E.fmt.dt(p.createdAt) + "</p></div>" +
        '<div class="card"><h2>Encounters (' + d.encounters.length + ")</h2>" + (d.encounters.length ? d.encounters.map(function (e) { return '<div style="border-top:1px solid var(--line);padding:8px 0">' + E.badge(e.kind, "info") + " " + E.fmt.dt(e.at) + '<div style="white-space:pre-wrap">' + esc(e.summary) + '</div><div class="muted small">' + esc(e.byName) + (e.report ? ' · <a href="/ems/reports/' + e.report.id + '">' + esc(e.report.ref) + "</a>" : "") + (e.call ? ' · <a href="/ems/dispatch/' + e.call.id + '">' + esc(e.call.ref) + "</a>" : "") + "</div></div>"; }).join("") : '<p class="muted">None yet.</p>') + "</div></div>";
    });
  }, { title: "Patient", perm: "patients.view", after: function () {
    var d = E._pat; if (!d) return; var p = d.patient;
    var b = $("[data-editpat]"); if (b) b.onclick = function () { E.dialog({ title: "Edit " + p.name, wide: true, body: pForm(E._pm, p) + '<label class="check" style="margin-top:8px"><input type="checkbox" name="archived"' + (p.archived ? " checked" : "") + "> Archived (hidden from search)</label>", submit: function (f) { var v = readP(f); v.archived = f.archived.checked; return E.send("PUT", "/patients/" + p.id, v); } }).then(function (r) { if (r) E.route(); }); };
    b = $("[data-addenc]"); if (b) b.onclick = function () {
      E.dialog({ title: "Add encounter", wide: true, body: '<div class="form"><div class="two"><label class="f"><span>Kind</span><select class="in" name="kind">' + E.opts(["Treatment", "Transport", "Hospital visit", "Follow-up", "Note"]) + '</select></label><label class="f"><span>When</span><input class="in" type="datetime-local" name="at" value="' + E.toInput(new Date().toISOString()) + '"></label></div>' +
        '<label class="f"><span>What happened</span><textarea class="in" rows="4" name="summary" maxlength="2000"></textarea></label><div class="two"><label class="f"><span>Report (optional)</span><input class="in" name="report" placeholder="e.g. PCR-000012"></label><label class="f"><span>Dispatch call (optional)</span><input class="in" name="call" placeholder="e.g. CALL-0007"></label></div></div>', ok: "Add",
        submit: function (f) { var v = E.formData(f); if (v.at) v.at = E.fromInput ? E.fromInput(v.at) : new Date(v.at).toISOString(); return E.send("POST", "/patients/" + p.id + "/encounters", v); } }).then(function (r) { if (r) E.route(); });
    };
  } });

  /* ---------- certificates ---------- */
  var ST = { Valid: "good", Expired: "warn", Revoked: "bad" };
  E.page(/^\/ems\/certificates$/, function () {
    var mine = E.params().get("mine") === "1";
    return E.api("GET", "/certificates" + (mine ? "?mine=1" : "")).then(function (d) {
      if (!d.success) return E.errorBox(d); E._certs = d;
      var all = E.can("certs.issue") || E.can("personnel.view");
      return '<div class="page-head"><div><h1>Certificates</h1><p class="sub">Each certificate has a code anyone can check at <a href="/ems/verify">/ems/verify</a>.</p></div><div class="row">' + (all ? '<a class="btn' + (mine ? " pri" : "") + '" href="/ems/certificates' + (mine ? "" : "?mine=1") + '">' + (mine ? "Everyone's" : "Only mine") + "</a>" : "") + (d.canIssue ? '<button class="btn pri" data-issue>Issue a certificate</button>' : "") + "</div></div>" +
        E.table(["Member", "Certificate", "Issued", "Valid until", "State", "Code", ""], d.items.map(function (c) { return [esc(c.memberName), "<b>" + esc(c.title) + '</b><div class="muted small">' + esc(c.kind) + (c.source && c.source.type === "course" ? " · academy" : "") + "</div>", E.fmt.date(c.issuedAt), c.expiresAt ? E.fmt.date(c.expiresAt) : "No expiry", E.badge(c.state, ST[c.state]) + (c.revokedReason ? '<div class="muted small">' + esc(c.revokedReason) + "</div>" : ""), '<span class="mono small">' + esc(c.code) + "</span>",
          '<div class="row" style="justify-content:flex-end"><a class="btn sm" target="_blank" rel="noopener" href="/ems/api/v1/certificates/' + c.id + '/pdf">PDF</a>' + (d.canIssue && c.state !== "Revoked" ? '<button class="btn sm bad" data-revoke="' + c.id + '">Revoke</button>' : "") + "</div>"]; }), E.empty("No certificates yet", "Certificates appear here when command issues them or you pass an academy course."));
    });
  }, { title: "Certificates", after: function () {
    var d = E._certs; if (!d) return;
    var b = $("[data-issue]"); if (b) b.onclick = function () {
      E.api("GET", "/members").then(function (mm) {
        var list = (mm.items || []).filter(function (x) { return !x.archived && x.id !== E.me.id; });
        E.dialog({ title: "Issue a certificate", body: '<div class="form"><label class="f"><span>Member</span><select class="in" name="member">' + E.opts(list.map(function (x) { return [x.id, x.fullName]; })) + '</select></label><div class="two"><label class="f"><span>Kind</span><select class="in" name="kind">' + E.opts(["Certification", "Specialisation", "Course", "Award", "Other"]) + '</select></label><label class="f"><span>Valid until (optional)</span><input class="in" type="date" name="expiresAt"></label></div><label class="f"><span>Title</span><input class="in" name="title" maxlength="100" placeholder="e.g. Advanced Life Support"></label><label class="f"><span>Details (optional)</span><input class="in" name="details" maxlength="500"></label></div>', ok: "Issue",
          submit: function (f) { return E.send("POST", "/certificates", E.formData(f)); } }).then(function (r) { if (r) E.route(); });
      });
    };
    $$("[data-revoke]").forEach(function (x) { x.onclick = function () { E.dialog({ title: "Revoke certificate", danger: true, body: '<div class="form"><label class="f"><span>Why (shown on the check page)</span><input class="in" name="reason" maxlength="200"></label></div>', ok: "Revoke", submit: function (f) { return E.send("POST", "/certificates/" + x.dataset.revoke + "/revoke", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); }; });
  } });

  /* ---------- public check ---------- */
  E.page(/^\/ems\/verify(?:\/([A-Za-z0-9-]+))?$/, function (m) {
    var code = m || "";
    var form = '<form class="form" id="vF"><label class="f"><span>Certificate code</span><input class="in mono" name="code" value="' + esc(code) + '" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" maxlength="16"></label><button class="btn pri">Check</button></form>';
    if (!code) return E.authCard('<h2 style="margin:0 0 6px">Check a certificate</h2><p class="muted small">Type the code printed on the certificate.</p>' + form);
    return E.api("GET", "/verify/" + encodeURIComponent(code), undefined, { quiet: true }).then(function (d) {
      if (!d.success) return E.authCard('<h2 style="margin:0 0 6px">Check a certificate</h2><div class="msg bad">' + esc(d.message || "Not found.") + "</div>" + form);
      var c = d.certificate;
      return E.authCard('<h2 style="margin:0 0 6px">' + (c.state === "Valid" ? "✔ Valid certificate" : c.state === "Expired" ? "Expired certificate" : "Revoked certificate") + "</h2>" +
        '<div class="msg ' + (c.state === "Valid" ? "good" : "bad") + '"><b>' + esc(c.name) + "</b> · " + esc(c.title) + "</div>" +
        '<dl class="facts"><dt>Kind</dt><dd>' + esc(c.kind) + "</dd><dt>Issued by</dt><dd>" + esc(c.issuer) + "</dd><dt>Issued</dt><dd>" + E.fmt.date(c.issuedAt) + "</dd><dt>Valid until</dt><dd>" + (c.expiresAt ? E.fmt.date(c.expiresAt) : "No expiry") + "</dd>" + (c.revokedReason ? "<dt>Revoked because</dt><dd>" + esc(c.revokedReason) + "</dd>" : "") + '<dt>Code</dt><dd class="mono">' + esc(c.code) + "</dd></dl>" +
        '<p class="muted small">A role-play certificate for a GTA V roleplay community, not a real qualification.</p>' + form);
    });
  }, { public: true, title: "Check a certificate", after: function () {
    var f = $("#vF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var c = E.formData(f).code.toUpperCase().replace(/[^A-Z0-9]/g, ""); E.go("/ems/verify/" + c.replace(/(.{4})(?=.)/g, "$1-")); };
  } });
})();
