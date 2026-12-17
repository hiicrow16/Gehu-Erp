// HIICROW EMS Command, Phase 3: the SOP library (reader, search, acknowledgement, versions, import, draft editor) and
// the Field Training Program (files, checklist, exams, FTO evaluations, sign-off, FTO certification, sheet import).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc, F = E.fmt;
  var canDrafts = function () { return E.canAny("sop.edit", "sop.publish", "sop.versions", "sop.upload"); };

  /* ---------- SOP text ---------- */
  E.renderBlocks = function (blocks) {
    var out = "", list = false;
    blocks.forEach(function (b) {
      if (b.t !== "li" && list) { out += "</ul>"; list = false; }
      var lead = b.lead ? "<b>" + esc(b.lead) + "</b> — " : "";
      if (b.t === "h3") out += "<h3>" + esc(b.text) + "</h3>";
      else if (b.t === "p") out += "<p>" + lead + esc(b.text) + "</p>";
      else if (b.t === "li") { if (!list) { out += "<ul>"; list = true; } out += "<li>" + lead + esc(b.text) + "</li>"; }
      else if (b.t === "table") out += '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + (b.rows[0] || []).map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" + b.rows.slice(1).map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c).replace(/\n/g, "<br>") + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
    });
    return '<div class="sop-text">' + out + (list ? "</ul>" : "") + "</div>";
  };
  function tocHtml(toc, base, current) {
    var groups = [], by = {};
    toc.forEach(function (x) { var g = x.category || "Other"; if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(x); });
    return groups.map(function (g) {
      return '<div class="grp">' + esc(g) + "</div>" + by[g].map(function (x) { return '<a class="' + (x.key === current ? "on" : "") + '" href="' + base + "/" + x.key + '">' + (x.number ? '<span class="num">' + esc(x.number) + "</span>" : "") + esc(x.title) + (x.changed ? " " + E.badge(x.changed === "new" ? "New" : "Changed", "info") : "") + "</a>"; }).join("");
    }).join("");
  }
  function ackBanner(d) {
    return d.ack && d.ack.needed ? '<div class="msg warn ack"><div><b>SOP ' + esc(d.sop.version) + " is in force.</b> Read it, then confirm." + (d.sop.changes ? '<div class="small" style="margin-top:4px">What\'s new: ' + esc(d.sop.changes) + "</div>" : "") + '</div><button class="btn pri" data-ack="' + d.sop.id + '">I have read and understood it</button></div>' : "";
  }
  E.ready.push(function () { $$("[data-ack]").forEach(function (b) { b.onclick = function () { E.api("POST", "/sop/ack", { sop: b.dataset.ack }).then(function (r) { E.toast(r.message, !r.success); E.route(); }); }; }); });

  E.navItem({ group: "Training", href: "/ems/sop", label: "SOP", icon: "book", show: function () { return E.can("sop.view") || canDrafts(); } });
  E.navItem({ group: "Training", href: "/ems/training", label: "Field training", icon: "cap" });

  E.dashboardCards.push(function () {
    if (!E.can("sop.view")) return "";
    return E.api("GET", "/sop").then(function (d) { return d.success && d.sop && d.ack.needed ? '<div class="card">' + ackBanner(d) + '<a href="/ems/sop" class="small">Open the SOP</a></div>' : ""; });
  });

  E.page(/^\/ems\/sop$/, function () {
    return E.api("GET", "/sop").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var tools = d.canEdit ? '<div class="row">' + (E.can("sop.upload") ? '<a class="btn" href="/ems/sop/import">Import a Word SOP</a>' : "") + '<a class="btn" href="/ems/sop/versions">Versions</a>' + (E.canAny("sop.publish", "personnel.view") && d.sop ? '<a class="btn" href="/ems/sop/acks">Who has read it</a>' : "") + "</div>" : "";
      var drafts = d.drafts && d.drafts.length ? '<div class="card"><h2>Drafts</h2>' + d.drafts.map(function (x) { return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0"><span><b>Version ' + esc(x.version) + '</b> <span class="muted small">' + x.sections + " sections · changed " + F.ago(x.updatedAt) + '</span></span><a class="btn sm" href="/ems/sop/v/' + x.id + '">Open</a></div>'; }).join("") + "</div>" : "";
      if (!d.sop) return '<div class="page-head"><div><h1>SOP</h1></div>' + tools + "</div>" + drafts + '<div class="card">' + E.empty("No SOP published yet", d.canEdit ? "Import your Word SOP, check it, then publish it." : "Command staff haven't published one yet.") + "</div>";
      return '<div class="page-head"><div><h1>' + esc(d.sop.title) + '</h1><p class="sub">Version ' + esc(d.sop.version) + (d.sop.effective ? " · effective " + esc(d.sop.effective) : "") + " · published " + F.date(d.sop.publishedAt) + (d.ack.at ? " · you confirmed reading it " + F.date(d.ack.at) : "") + "</p></div>" + tools + "</div>" + ackBanner(d) + drafts +
        '<form class="filters" id="sopQ"><input class="in" type="search" name="q" placeholder="Search the SOP (e.g. tourniquet, LOA, 10-80)" value="' + esc(E.params().get("q") || "") + '" style="flex:1;min-width:220px"><button class="btn">Search</button></form><div id="sopHits"></div>' +
        '<div class="card sop-toc">' + tocHtml(d.toc, "/ems/sop", "") + "</div>";
    });
  }, { title: "SOP", perms: ["sop.view", "sop.edit", "sop.publish", "sop.versions", "sop.upload"], after: function () {
    var f = $("#sopQ"); if (!f) return;
    var run = function () {
      var q = f.q.value.trim(), box = $("#sopHits"); if (q.length < 2) { box.innerHTML = ""; return; }
      history.replaceState({}, "", "/ems/sop?q=" + encodeURIComponent(q));
      E.api("GET", "/sop/search?q=" + encodeURIComponent(q)).then(function (r) {
        box.innerHTML = '<div class="card"><h2>' + (r.items || []).length + " result" + ((r.items || []).length === 1 ? "" : "s") + "</h2>" + (r.items || []).map(function (x) { return '<a class="hit" href="/ems/sop/' + x.key + '"><b>' + (x.number ? x.number + ". " : "") + esc(x.title) + '</b><span class="muted small">' + esc(x.snippet) + "</span></a>"; }).join("") + (r.items && r.items.length ? "" : '<p class="muted">Nothing found.</p>') + "</div>";
      });
    };
    f.onsubmit = function (e) { e.preventDefault(); run(); };
    if (f.q.value) run();
  } });
  function sectionPage(base, idPath) {
    return function (a, b) {
      var id = b === undefined ? null : a, key = b === undefined ? a : b;
      return (id ? Promise.resolve({ id: id }) : E.api("GET", "/sop").then(function (d) { return d.sop ? { id: d.sop.id, d: d } : null; })).then(function (s) {
        if (!s) return '<div class="card">' + E.empty("No SOP published yet") + "</div>";
        return Promise.all([E.api("GET", "/sop/" + s.id + "/sections/" + key), E.api("GET", "/sop/" + s.id)]).then(function (r) {
          var x = r[0], t = r[1]; if (!x.success) return E.errorBox(x);
          var sec = x.section, draft = x.sop.status === "draft", link = id ? "/ems/sop/v/" + id : "/ems/sop";
          E._sec = { sop: x.sop, section: sec };
          var nav = '<div class="sop-nav no-print">' + (x.prev ? '<a class="btn" href="' + link + "/" + x.prev.key + '">← ' + esc((x.prev.number ? x.prev.number + ". " : "") + x.prev.title) + "</a>" : "") + (x.next ? '<a class="btn nx" href="' + link + "/" + x.next.key + '">' + esc((x.next.number ? x.next.number + ". " : "") + x.next.title) + " →</a>" : "") + "</div>";
          var body = draft && E.can("sop.edit") ? '<form class="form" id="secF"><div class="two"><label class="f"><span>Title</span><input class="in" name="title" value="' + esc(sec.title) + '"></label><div class="two"><label class="f"><span>Number</span><input class="in" name="number" value="' + esc(sec.number) + '"></label><label class="f"><span>Category</span><input class="in" name="category" value="' + esc(sec.category) + '"></label></div></div><label class="f"><span>Text</span><textarea class="in mono" name="text" rows="22">' + esc(sec.text) + '</textarea><div class="hint">One paragraph per line. <code>## Heading</code>, <code>- list item</code>, <code>**Bold lead** — text</code>, table rows as <code>| a | b |</code>.</div></label><div class="row"><button class="btn pri">Save section</button><button type="button" class="btn bad" data-delsec>Delete section</button></div></form><h3 style="margin-top:20px">Preview</h3>' + E.renderBlocks(sec.blocks) : E.renderBlocks(sec.blocks);
          return '<div class="sop-layout"><aside class="card sop-toc side-toc">' + tocHtml(t.toc || [], link, key) + '</aside><div><div class="page-head"><div><h1>' + (sec.number ? sec.number + ". " : "") + esc(sec.title) + '</h1><p class="sub">' + esc(sec.part || sec.category) + " · SOP " + esc(x.sop.version) + (x.sop.status !== "published" ? " " + E.badge(x.sop.status === "draft" ? "Draft" : "Archived", x.sop.status === "draft" ? "warn" : "plain") : "") + '</p></div><button class="btn ghost no-print" onclick="print()">Print</button></div><div class="card">' + body + "</div>" + nav + "</div></div>";
        });
      });
    };
  }
  E.page(/^\/ems\/sop\/(?!versions$|import$|acks$)([a-z0-9-]{1,60})$/, sectionPage(), { title: "Section", perms: ["sop.view", "sop.edit", "sop.publish", "sop.versions", "sop.upload"], crumbs: [["/ems/sop", "SOP"]] });
  E.page(/^\/ems\/sop\/v\/([a-f0-9]{24})\/([a-z0-9-]{1,60})$/, sectionPage(), { title: "SOP section", perms: ["sop.edit", "sop.publish", "sop.versions", "sop.upload"], crumbs: [["/ems/sop", "SOP"], ["/ems/sop/versions", "Versions"]], after: function () {
    var f = $("#secF"), x = E._sec; if (!f || !x) return;
    f.onsubmit = function (e) { e.preventDefault(); var b = $("button.pri", f); E.busy(b, true); E.api("PUT", "/sop/" + x.sop.id + "/sections/" + x.section.key, E.formData(f)).then(function (r) { E.busy(b, false); E.toast(r.success ? "Section saved." : r.message, !r.success); if (r.success) E.route(); }); };
    $("[data-delsec]").onclick = function () { E.confirm("Delete this section from the draft?", "The published version isn't affected.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/sop/" + x.sop.id + "/sections/" + x.section.key).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); if (r.success) E.go("/ems/sop/v/" + x.sop.id); }); }); };
  } });

  /* versions */
  E.page(/^\/ems\/sop\/versions$/, function () {
    return E.api("GET", "/sop/versions").then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._versions = d.items;
      return '<div class="page-head"><div><h1>SOP versions</h1><p class="sub">One version is live at a time. Older ones are kept, read-only.</p></div>' + (E.can("sop.upload") ? '<a class="btn pri" href="/ems/sop/import">Import a Word SOP</a>' : "") + "</div>" +
        E.table(["Version", "Status", "Sections", "Read by", "Dates", ""], d.items.map(function (x) {
          return ["<b>" + esc(x.version) + "</b>" + (x.file ? '<div class="muted small">' + esc(x.file) + "</div>" : ""), E.badge({ draft: "Draft", published: "Live", archived: "Archived" }[x.status], { draft: "warn", published: "good", archived: "plain" }[x.status]), x.sections, x.status === "draft" ? "–" : x.acks, (x.publishedAt ? "published " + F.date(x.publishedAt) : "made " + F.date(x.createdAt)),
            '<div class="row" style="justify-content:flex-end"><a class="btn sm" href="/ems/sop/v/' + x.id + '">Open</a>' + (E.can("sop.edit") ? '<button class="btn sm" data-copy="' + x.id + '">New draft from this</button>' : "") + "</div>"];
        }), E.empty("No versions yet"));
    });
  }, { title: "SOP versions", perms: ["sop.edit", "sop.publish", "sop.versions", "sop.upload"], crumbs: [["/ems/sop", "SOP"]], after: function () {
    $$("[data-copy]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "New draft", body: '<label class="f"><span>New version number</span><input class="in" name="version" placeholder="5.1"></label><p class="muted small">The draft starts as a copy. The live version stays live until you publish the draft.</p>', ok: "Make draft", submit: function (f) { return E.send("POST", "/sop/" + b.dataset.copy + "/copy", { version: f.version.value }); } }).then(function (r) { if (r) E.go("/ems/sop/v/" + r.sop.id); }); }; });
  } });
  E.page(/^\/ems\/sop\/v\/([a-f0-9]{24})$/, function (id) {
    return Promise.all([E.api("GET", "/sop/" + id), E.can("sop.edit") ? E.api("GET", "/sop/" + id + "/wording") : null]).then(function (r) {
      var d = r[0], w = r[1]; if (!d.success) return E.errorBox(d);
      var s = d.sop, draft = s.status === "draft"; E._ver = s;
      var changed = d.toc.filter(function (x) { return x.changed; }).length;
      var wording = w && w.success && w.items.length ? '<div class="card"><h2>Check the wording</h2><p class="muted small">These names appear in the text and may belong to another server or organisation. Nothing is changed unless you replace it' + (draft ? "" : " (in a draft)") + ". Procedures themselves are never rewritten.</p>" + E.table(["Name in the text", "Times", "Sections", ""], w.items.map(function (x) { return [esc(x.term), x.count, esc(x.sections.slice(0, 8).join(", ")) + (x.sections.length > 8 ? "…" : ""), draft && E.can("sop.edit") ? '<button class="btn sm" data-repl="' + esc(x.term) + '">Replace…</button>' : ""]; })) + "</div>" : "";
      return '<div class="page-head"><div><h1>SOP ' + esc(s.version) + " " + E.badge({ draft: "Draft", published: "Live", archived: "Archived" }[s.status], { draft: "warn", published: "good", archived: "plain" }[s.status]) + '</h1><p class="sub">' + s.sections + " sections" + (changed ? " · " + changed + " new or changed since the version before" : "") + (s.file ? " · from " + esc(s.file) : "") + "</p></div>" +
        (draft ? '<div class="row">' + (E.can("sop.edit") ? '<button class="btn" data-meta>Details</button><button class="btn" data-addsec>Add section</button><button class="btn" data-replfree>Find and replace</button><button class="btn bad" data-deldraft>Delete draft</button>' : "") + (E.can("sop.publish") ? '<button class="btn pri" data-publish>Publish</button>' : "") + "</div>" : "") + "</div>" +
        wording + '<div class="card sop-toc">' + tocHtml(d.toc, "/ems/sop/v/" + s.id, "") + "</div>";
    });
  }, { title: "SOP version", perms: ["sop.edit", "sop.publish", "sop.versions", "sop.upload"], crumbs: [["/ems/sop", "SOP"], ["/ems/sop/versions", "Versions"]], after: function () {
    var s = E._ver; if (!s) return;
    var repl = function (find) { E.dialog({ title: "Find and replace in this draft", body: '<div class="form"><label class="f"><span>Find (exact text)</span><input class="in" name="find" value="' + esc(find || "") + '"></label><label class="f"><span>Replace with</span><input class="in" name="replace" value="' + esc(find ? E.hospital.name : "") + '"></label><p class="muted small">Every match in this draft changes. Check the result before publishing.</p></div>', ok: "Replace", submit: function (f) { return E.send("POST", "/sop/" + s.id + "/replace", E.formData(f)); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } }); };
    $$("[data-repl]").forEach(function (b) { b.onclick = function () { repl(b.dataset.repl); }; });
    var b;
    if ((b = $("[data-replfree]"))) b.onclick = function () { repl(""); };
    if ((b = $("[data-meta]"))) b.onclick = function () { E.dialog({ title: "Draft details", body: '<div class="form"><div class="two"><label class="f"><span>Version</span><input class="in" name="version" value="' + esc(s.version) + '"></label><label class="f"><span>Effective date</span><input class="in" name="effective" value="' + esc(s.effective) + '"></label></div><label class="f"><span>Title</span><input class="in" name="title" value="' + esc(s.title) + '"></label><label class="f"><span>What changed (shown to members)</span><textarea class="in" name="changes">' + esc(s.changes) + "</textarea></label></div>", submit: function (f) { return E.send("PUT", "/sop/" + s.id, E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    if ((b = $("[data-addsec]"))) b.onclick = function () { E.dialog({ title: "Add a section", body: '<div class="form"><div class="two"><label class="f"><span>Number (optional)</span><input class="in" name="number"></label><label class="f"><span>Category</span><input class="in" name="category"></label></div><label class="f"><span>Title</span><input class="in" name="title"></label></div>', ok: "Add", submit: function (f) { return E.send("POST", "/sop/" + s.id + "/sections", E.formData(f)); } }).then(function (r) { if (r) E.go("/ems/sop/v/" + s.id + "/" + r.key); }); };
    if ((b = $("[data-deldraft]"))) b.onclick = function () { E.confirm("Delete this draft?", "The draft and its edits are removed. Published versions aren't touched.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/sop/" + s.id).then(function (r) { E.toast(r.success ? "Draft deleted." : r.message, !r.success); if (r.success) E.go("/ems/sop/versions"); }); }); };
    if ((b = $("[data-publish]"))) b.onclick = function () { E.dialog({ title: "Publish SOP " + s.version, body: '<div class="form"><p style="margin-top:0">It becomes the live SOP for everyone. The current live version is archived (kept, read-only).</p><label class="f"><span>What changed (shown to members)</span><textarea class="in" name="changes">' + esc(s.changes) + '</textarea></label><label class="check"><input type="checkbox" name="requiresAck" checked> <span>Ask every member to confirm they\'ve read it</span></label></div>', ok: "Publish", submit: function (f) { return E.send("POST", "/sop/" + s.id + "/publish", { changes: f.changes.value, requiresAck: f.requiresAck.checked }); } }).then(function (r) { if (r) { E.toast(r.message); E.go("/ems/sop"); } }); };
  } });
  E.page(/^\/ems\/sop\/import$/, function () {
    return '<div class="page-head"><div><h1>Import a Word SOP</h1><p class="sub">It becomes a draft. Nothing changes for members until you publish it.</p></div></div><div class="card"><form class="form" id="sopImp"><label class="f"><span>SOP file (.docx)</span><input class="in" type="file" name="file" accept=".docx"></label><label class="f"><span>Version number</span><input class="in" name="version" placeholder="Read from the document if left empty" style="max-width:260px"></label><div class="hint">Section titles must use Word\'s Heading 1 / Heading 2 styles (like LSEMS - SOP (v5.0).docx). Only text, lists and tables are kept.</div><div class="msg bad" data-err hidden></div><div><button class="btn pri">Import</button></div></form></div>';
  }, { title: "Import a Word SOP", perm: "sop.upload", crumbs: [["/ems/sop", "SOP"]], after: function () {
    var f = $("#sopImp"); if (!f) return;
    f.onsubmit = function (e) { e.preventDefault(); var err = $("[data-err]", f), b = $("button", f); if (!f.file.files[0]) { err.textContent = "Choose the file first."; err.hidden = false; return; } var fd = new FormData(); fd.append("file", f.file.files[0]); if (f.version.value.trim()) fd.append("version", f.version.value.trim()); E.busy(b, true); E.api("POST", "/sop/import", fd).then(function (r) { E.busy(b, false); if (!r.success) { err.textContent = r.message; err.hidden = false; return; } E.toast("Imported " + r.sop.sections + " sections (" + r.numbered + " numbered) as a draft."); E.go("/ems/sop/v/" + r.sop.id); }); };
  } });
  E.page(/^\/ems\/sop\/acks$/, function () {
    return E.api("GET", "/sop/acks").then(function (d) {
      if (!d.success) return E.errorBox(d); if (!d.sop) return '<div class="card">' + E.empty("No SOP published yet") + "</div>";
      var yes = d.items.filter(function (x) { return x.at; }).length;
      return '<div class="page-head"><div><h1>Who has read SOP ' + esc(d.sop.version) + '</h1><p class="sub">' + yes + " of " + d.items.length + " members confirmed</p></div></div>" + E.table(["Member", "Confirmed"], d.items.map(function (x) { return [esc(x.fullName) + ' <span class="muted small">' + esc(x.callSign || x.emsId) + "</span>", x.at ? E.badge(F.dt(x.at), "good") : E.badge("Not yet", "warn")]; }));
    });
  }, { title: "SOP acknowledgements", perms: ["sop.publish", "personnel.view"], crumbs: [["/ems/sop", "SOP"]] });

  /* ---------- field training ---------- */
  var STATUS_KIND = { "In Training": "info", "Ready for Sign-off": "warn", Passed: "good", "Not Passed": "bad", Withdrawn: "plain" };
  var progress = function (p) { return '<div class="progress" title="' + p.done + " of " + p.total + '"><i style="width:' + Math.round((p.done / Math.max(1, p.total)) * 100) + '%;background:var(--pri)"></i></div><span class="muted small">' + p.done + "/" + p.total + " · written " + (p.written || "–") + " · practical " + (p.practical || "–") + "</span>"; };
  E.dashboardCards.push(function () {
    return E.api("GET", "/training").then(function (d) {
      var mine = (d.items || []).filter(function (t) { return t.trainee.id === E.me.id; }), fto = (d.items || []).filter(function (t) { return t.fto && t.fto.id === E.me.id; });
      if (!mine.length && !fto.length) return "";
      return '<div class="card"><h2>Field training</h2>' + mine.map(function (t) { return '<a class="hit" href="/ems/training/' + t.id + '"><b>Your training</b> ' + E.badge(t.status, STATUS_KIND[t.status]) + progress(t.progress) + "</a>"; }).join("") +
        (fto.length ? '<p class="muted small" style="margin:10px 0 4px">Your trainees</p>' + fto.map(function (t) { return '<a class="hit" href="/ems/training/' + t.id + '"><b>' + esc(t.trainee.fullName) + "</b> " + E.badge(t.status, STATUS_KIND[t.status]) + progress(t.progress) + "</a>"; }).join("") : "") + "</div>";
    });
  });
  E.page(/^\/ems\/training$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/training" + (st ? "?status=" + encodeURIComponent(st) : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Field training</h1><p class="sub">SOP §19 and §34: FTP checklist, written and practical evaluations, FTO evaluations (Appendix B), then sign-off.</p></div><div class="row">' +
        (E.can("training.assignTrainees") ? '<button class="btn pri" data-start>Start training</button><a class="btn" href="/ems/training/import">Import FTP sheet</a>' : "") + (E.canAny("training.certify", "training.assignFto", "training.edit") ? '<a class="btn" href="/ems/training/ftos">FTOs</a>' : "") + "</div></div>" +
        (d.staff ? '<div class="tabs">' + [["", "Open"], ["Passed", "Passed"], ["Not Passed", "Not passed"], ["Withdrawn", "Withdrawn"], ["all", "All"]].map(function (x) { return '<a href="/ems/training' + (x[0] ? "?status=" + encodeURIComponent(x[0]) : "") + '" class="' + (st === x[0] ? "on" : "") + '">' + x[1] + "</a>"; }).join("") + "</div>" : "") +
        E.table(["Trainee", "FTO", "Status", "Progress", "Started"], d.items.map(function (t) { return ["<b>" + esc(t.trainee.fullName) + '</b> <span class="muted small">' + esc(t.trainee.callSign) + "</span>", t.fto ? esc(t.fto.fullName) : E.badge("No FTO", "warn"), E.badge(t.status, STATUS_KIND[t.status]), progress(t.progress), F.date(t.startedAt)]; }), E.empty("No training files here", E.can("training.assignTrainees") ? "Start one with Start training." : "You're not in field training, and you have no trainees."), function (i) { return ' data-href="/ems/training/' + d.items[i].id + '"'; });
    });
  }, { title: "Field training", after: function () {
    var b = $("[data-start]"); if (!b) return;
    b.onclick = function () {
      Promise.all([E.api("GET", "/members/pick"), E.can("training.assignFto") ? E.api("GET", "/training/ftos") : { items: [] }]).then(function (r) {
        var people = (r[0].items || []).filter(function (m) { return m.status === "Active"; }).reverse(), ftos = (r[1].items || []).filter(function (f) { return f.certified; });
        E.dialog({ title: "Start field training", body: '<div class="form"><label class="f"><span>Trainee</span><select class="in" name="trainee">' + E.opts(people.map(function (m) { return [m.id, m.fullName + " (" + (m.rank ? m.rank.name : "") + ")"]; })) + "</select></label>" + (E.can("training.assignFto") ? '<label class="f"><span>FTO</span><select class="in" name="fto"><option value="">(choose later)</option>' + E.opts(ftos.map(function (f) { return [f.id, f.fullName + " · " + f.rank.name + " · " + f.trainees + " trainee(s)"]; })) + '</select><div class="hint">Only FTO-certified members of Paramedic / Senior Doctor rank or above are listed (SOP §34).</div></label>' : "") + "</div>", ok: "Start", submit: function (f) { return E.send("POST", "/training", E.formData(f)); } }).then(function (res) { if (res) E.go("/ems/training/" + res.file.id); });
      });
    };
  } });
  E.page(/^\/ems\/training\/([a-f0-9]{24})$/, function (id) {
    return E.api("GET", "/training/" + id).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var t = d.file, open = t.status === "In Training" || t.status === "Ready for Sign-off", me = E.me.id, isTrainee = t.trainee.id === me;
      var canWrite = open && !isTrainee && ((t.fto && t.fto.id === me && E.can("training.fto")) || E.can("training.edit"));
      var canEval = open && !isTrainee && E.can("training.fto") && E.me.ftoCertified, canDecide = open && E.can("training.approve") && !isTrainee && (!t.fto || t.fto.id !== me || E.me.isDirector);
      E._file = { t: t, criteria: d.criteria };
      var exam = function (k, label) { var x = t[k]; return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0"><span><b>' + label + "</b> " + (x.result ? E.badge(x.result === "pass" ? "Passed" : "Failed", x.result === "pass" ? "good" : "bad") + (k === "written" && x.score != null ? " " + x.score + "%" : "") + ' <span class="muted small">' + esc(x.byName) + " · " + F.date(x.at) + (x.note ? " · " + esc(x.note) : "") + "</span>" : E.badge("Not yet", "plain")) + "</span>" + (canWrite ? '<button class="btn sm" data-exam="' + k + '">Record</button>' : "") + "</div>"; };
      return '<div class="page-head"><div><h1>' + esc(t.trainee.fullName) + " " + E.badge(t.status, STATUS_KIND[t.status]) + '</h1><p class="sub">FTO: ' + (t.fto ? esc(t.fto.fullName) : "none yet") + " · started " + F.date(t.startedAt) + "</p></div><div class=\"row\">" +
        (open && E.can("training.assignFto") ? '<button class="btn" data-setfto>' + (t.fto ? "Change FTO" : "Assign FTO") + "</button>" : "") + (canDecide ? (t.status === "Ready for Sign-off" ? '<button class="btn pri" data-decide="pass">Sign off: passed</button>' : "") + '<button class="btn" data-decide="fail">Not passed</button><button class="btn" data-decide="withdraw">Withdraw</button>' : "") + "</div></div>" +
        (t.status === "Ready for Sign-off" ? '<div class="msg good" style="margin-bottom:14px">Everything SOP §34 asks for is done. An approver (not the trainee\'s own FTO) can sign off.</div>' : "") + (t.decisionNote ? '<div class="msg" style="margin-bottom:14px">Decision ' + F.date(t.decidedAt) + ": " + esc(t.decisionNote) + "</div>" : "") +
        '<div class="grid g2" style="align-items:start"><div class="stack"><div class="card"><div class="spread"><h2 style="margin:0">FTP checklist</h2><span class="muted">' + t.progress.done + " of " + t.progress.total + "</span></div>" + progress(t.progress) +
        t.checklist.map(function (c) { return '<label class="check ck" style="border-top:1px solid var(--line);padding:8px 0;margin:0;display:flex"><input type="checkbox" data-ck="' + c.key + '"' + (c.done ? " checked" : "") + (canWrite ? "" : " disabled") + "> <span><b>" + esc(c.label) + "</b>" + (c.done ? '<span class="muted small" style="display:block">' + esc(c.byName) + " · " + F.date(c.at) + (c.note ? " · " + esc(c.note) : "") + "</span>" : "") + "</span></label>"; }).join("") + "</div>" +
        '<div class="card"><h2>Evaluations</h2>' + exam("written", "Written exam") + exam("practical", "Practical evaluation") + "</div></div>" +
        '<div class="stack"><div class="card"><div class="spread"><h2 style="margin:0">FTO evaluations</h2>' + (canEval ? '<button class="btn sm pri" data-eval>New evaluation</button>' : "") + "</div>" +
        (t.evaluations.length ? t.evaluations.slice().reverse().map(function (e) { return '<div style="border-top:1px solid var(--line);padding:10px 0;margin-top:10px"><div class="spread"><b>' + esc(e.ftoName) + '</b><span class="muted small">' + F.dt(e.at) + "</span></div>" + E.badge({ signoff: "Sign off to next rank", continue: "Continue supervised training", review: "Additional review needed" }[e.recommendation], e.recommendation === "signoff" ? "good" : e.recommendation === "review" ? "warn" : "info") + '<ul class="small" style="margin:8px 0 0;padding-left:18px">' + e.criteria.map(function (c) { return "<li>" + (c.meets ? "✓" : "✗") + " " + esc(c.label) + (c.note ? ' <span class="muted">— ' + esc(c.note) + "</span>" : "") + "</li>"; }).join("") + "</ul>" + (e.comments ? '<p class="small">' + esc(e.comments) + "</p>" : "") + "</div>"; }).join("") : '<p class="muted">None yet.' + (open && !canEval && !isTrainee && E.can("training.fto") ? " You need FTO certification to write one." : "") + "</p>") + "</div>" +
        '<div class="card"><h2>History</h2>' + t.history.map(function (h) { return '<div class="small" style="padding:4px 0"><span class="muted">' + F.dt(h.at) + "</span> · " + esc(h.byName) + ": " + esc(h.text) + "</div>"; }).join("") + "</div></div></div>";
    });
  }, { title: "Training file", crumbs: [["/ems/training", "Field training"]], after: function () {
    var x = E._file; if (!x) return; var t = x.t;
    var done = function (r, msg) { if (r && r.success) { if (msg) E.toast(msg); E.route(); } else if (r) E.toast(r.message, true); };
    $$("[data-ck]").forEach(function (c) { c.onchange = function () { E.api("POST", "/training/" + t.id + "/checklist", { key: c.dataset.ck, done: c.checked }).then(function (r) { done(r); }); }; });
    $$("[data-exam]").forEach(function (b) { b.onclick = function () { var k = b.dataset.exam; E.dialog({ title: k === "written" ? "Written exam" : "Practical evaluation", body: '<div class="form"><label class="f"><span>Result</span><select class="in" name="result">' + E.opts([["pass", "Passed"], ["fail", "Failed"], ["", "Clear the result"]], t[k].result || "pass") + "</select></label>" + (k === "written" ? '<label class="f"><span>Score % (optional)</span><input class="in" type="number" min="0" max="100" name="score" value="' + (t.written.score == null ? "" : t.written.score) + '"></label>' : "") + '<label class="f"><span>Note</span><input class="in" name="note"></label></div>', submit: function (f) { var d = E.formData(f); d.kind = k; return E.send("POST", "/training/" + t.id + "/exam", d); } }).then(function (r) { if (r) E.route(); }); }; });
    var b;
    if ((b = $("[data-eval]"))) b.onclick = function () {
      var key = function (l) { return l.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); };
      E.dialog({ title: "FTO evaluation (SOP Appendix B)", wide: true, body: '<div class="form">' + x.criteria.map(function (c) { var k = key(c); return '<div class="spread" style="border-top:1px solid var(--line);padding:8px 0;gap:10px;flex-wrap:wrap"><b style="flex:1;min-width:180px">' + esc(c) + '</b><span class="row"><label class="check"><input type="radio" name="m_' + k + '" value="1"> <span>Meets</span></label><label class="check"><input type="radio" name="m_' + k + '" value="0"> <span>Doesn\'t</span></label></span><input class="in" name="n_' + k + '" placeholder="Note" style="flex:1;min-width:160px"></div>'; }).join("") +
        '<label class="f"><span>Recommendation</span><select class="in" name="recommendation"><option value="continue">Continue supervised training</option><option value="signoff">Sign off to next rank</option><option value="review">Additional review needed</option></select></label><label class="f"><span>Comments</span><textarea class="in" name="comments"></textarea></label></div>', ok: "Save evaluation",
        submit: function (f) { var crit = x.criteria.map(function (c) { var k = key(c), v = f.querySelector('input[name="m_' + k + '"]:checked'); return { key: k, meets: v ? v.value === "1" : undefined, note: f["n_" + k].value }; }); if (crit.some(function (c) { return c.meets === undefined; })) return { error: "Mark every criterion Meets or Doesn't." }; return E.send("POST", "/training/" + t.id + "/evaluations", { criteria: crit, recommendation: f.recommendation.value, comments: f.comments.value }); } }).then(function (r) { if (r) E.route(); });
    };
    if ((b = $("[data-setfto]"))) b.onclick = function () { E.api("GET", "/training/ftos").then(function (d) { var list = (d.items || []).filter(function (f) { return f.certified && f.id !== t.trainee.id; }); E.dialog({ title: "FTO for " + t.trainee.fullName, body: '<label class="f"><span>FTO</span><select class="in" name="fto"><option value="">(none)</option>' + E.opts(list.map(function (f) { return [f.id, f.fullName + " · " + f.rank.name + " · " + f.trainees + " trainee(s)"]; }), t.fto ? t.fto.id : "") + "</select></label>", submit: function (f) { return E.send("PUT", "/training/" + t.id + "/fto", { fto: f.fto.value || null }); } }).then(function (r) { if (r) E.route(); }); }); };
    $$("[data-decide]").forEach(function (b) { var dec = b.dataset.decide; b.onclick = function () { E.dialog({ title: { pass: "Sign off as passed", fail: "Mark as not passed", withdraw: "Withdraw from training" }[dec], body: '<label class="f"><span>' + (dec === "pass" ? "Note (optional)" : "Reason") + '</span><textarea class="in" name="note"></textarea></label>' + (dec === "pass" ? '<p class="muted small">Their rank doesn\'t change automatically. Change it from their profile when command agrees.</p>' : ""), ok: "Confirm", danger: dec !== "pass", submit: function (f) { return E.send("POST", "/training/" + t.id + "/decide", { decision: dec, note: f.note.value }); } }).then(function (r) { if (r) { E.toast(r.message); E.route(); } }); }; });
  } });
  E.page(/^\/ems\/training\/ftos$/, function () {
    return Promise.all([E.api("GET", "/training/ftos"), E.api("GET", "/training/settings")]).then(function (r) {
      var d = r[0], s = r[1]; if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Field Training Officers</h1><p class="sub">SOP §34: an FTO holds at least Paramedic or Senior Doctor rank (set per rank on the Ranks page) and has passed FTO certification.</p></div></div>' +
        E.table(["Member", "Rank", "Certified", "Trainees", ""], d.items.map(function (f) { return [esc(f.fullName) + ' <span class="muted small">' + esc(f.callSign) + "</span>", E.rankChip(f.rank), f.certified ? E.badge("FTO", "good") : E.badge("Not certified", "plain"), f.trainees, E.can("training.certify") && f.id !== E.me.id ? '<button class="btn sm' + (f.certified ? " bad" : "") + '" data-cert="' + f.id + '" data-on="' + (f.certified ? "0" : "1") + '">' + (f.certified ? "Remove certification" : "Certify as FTO") + "</button>" : ""]; }), E.empty("No one holds an FTO-eligible rank yet")) +
        (E.can("training.edit") ? '<div class="card" style="margin-top:14px"><h2>Training lists</h2><form class="form" id="tlF"><div class="two"><label class="f"><span>FTP checklist (one per line)</span><textarea class="in" rows="12" name="checklist">' + esc(s.checklist.join("\n")) + '</textarea></label><label class="f"><span>FTO evaluation criteria (one per line)</span><textarea class="in" rows="12" name="criteria">' + esc(s.criteria.join("\n")) + '</textarea></label></div><p class="muted small" style="margin:0">From the FTP Training Tracker sheet and SOP Appendix B. New training files use these lists; existing files keep theirs.</p><div><button class="btn pri">Save lists</button></div></form></div>' : "");
    });
  }, { title: "FTOs", perms: ["training.certify", "training.assignFto", "training.edit"], crumbs: [["/ems/training", "Field training"]], after: function () {
    $$("[data-cert]").forEach(function (b) { var on = b.dataset.on === "1"; b.onclick = function () { E.dialog({ title: on ? "Certify as FTO" : "Remove FTO certification", body: '<label class="f"><span>' + (on ? "Note (optional)" : "Reason") + '</span><input class="in" name="note"></label>' + (on ? "" : '<p class="muted small">Their open trainees will need a new FTO.</p>'), ok: on ? "Certify" : "Remove", danger: !on, submit: function (f) { return E.send("POST", "/training/certify/" + b.dataset.cert, { certified: on, note: f.note.value }); } }).then(function (r) { if (r) E.route(); }); }; });
    var f = $("#tlF"); if (f) f.onsubmit = function (e) { e.preventDefault(); var sp = function (v) { return v.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); }; E.api("PUT", "/training/settings", { checklist: sp(f.checklist.value), criteria: sp(f.criteria.value) }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); };
  } });
  E.page(/^\/ems\/training\/import$/, function () {
    return '<div class="page-head"><div><h1>Import the FTP sheet</h1><p class="sub">Trainees from your FTP Training Tracker (.xlsx). You see everything first.</p></div></div><div class="card"><form class="form" id="ftpF"><label class="f"><span>FTP sheet</span><input class="in" type="file" name="file" accept=".xlsx"></label><div class="hint">Trainees must already be on the roster (matched by name). Ticks become checklist items done.</div><div class="msg bad" data-err hidden></div><div><button class="btn pri">Read the file</button></div></form></div><div id="ftpOut"></div>';
  }, { title: "Import the FTP sheet", perm: "training.assignTrainees", crumbs: [["/ems/training", "Field training"]], after: function () {
    var f = $("#ftpF"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault(); var err = $("[data-err]", f), b = $("button", f); if (!f.file.files[0]) { err.textContent = "Choose the file first."; err.hidden = false; return; }
      var fd = new FormData(); fd.append("file", f.file.files[0]); E.busy(b, true);
      E.api("POST", "/training/import/preview", fd).then(function (d) {
        E.busy(b, false); if (!d.success) { err.textContent = d.message; err.hidden = false; return; }
        var ok = d.people.filter(function (p) { return p.ok; });
        $("#ftpOut").innerHTML = '<div class="card"><h2>' + d.people.length + " trainee row" + (d.people.length === 1 ? "" : "s") + " in " + esc(d.file) + "</h2>" + (d.warnings.length ? '<ul class="small">' + d.warnings.map(function (w) { return "<li>Row " + w.row + ": " + esc(w.text) + "</li>"; }).join("") + "</ul>" : "") +
          (d.people.length ? E.table(["Row", "Trainee", "Ticked", "FTO", ""], d.people.map(function (p) { return [p.row, esc(p.name), p.ticks.length + "/" + d.checklist.length, p.fto ? esc(p.fto.fullName) : '<span class="muted">' + esc(p.ftoName || "–") + "</span>", p.ok ? E.badge("Will import", "info") : E.badge("Skipped", "warn")]; })) : '<p class="muted">No trainee rows to import.</p>') +
          (ok.length ? '<div style="margin-top:12px"><button class="btn pri" data-ftpgo>Import ' + ok.length + "</button></div>" : "") + "</div>";
        var go = $("[data-ftpgo]"); if (go) go.onclick = function () { E.busy(go, true); E.api("POST", "/training/import/commit", { file: d.file, people: ok }).then(function (r) { E.toast(r.success ? r.created.length + " training files made." + (r.failed.length ? " " + r.failed.length + " failed." : "") : r.message, !r.success || r.failed.length); if (r.success) E.go("/ems/training"); }); };
      });
    };
  } });

  /* ranks: FTO-eligible switch in the rank dialog */
  E.ready.push(function (path) { if (path !== "/ems/admin/ranks") return; });
})();
