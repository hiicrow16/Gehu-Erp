// HIICROW EMS Command, master plan Phases 12–13: forms, automation rules, my notification settings, documents.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  E.navItem({ group: "HR", href: "/ems/forms", label: "Forms", icon: "file" });
  E.navItem({ group: "Operations", href: "/ems/documents", label: "Documents", icon: "book", show: function () { return E.can("docs.view"); } });
  E.navItem({ group: "Administration", href: "/ems/admin/automation", label: "Automation", icon: "zap", show: function () { return E.can("automation.manage"); } });
  var TYPES = [["text", "Short text"], ["longtext", "Long text"], ["number", "Number"], ["date", "Date"], ["select", "Choice"], ["checkbox", "Tick box"]];
  var badge = function (s) { return E.badge(s, s === "Approved" ? "good" : s === "Rejected" ? "bad" : "warn"); };
  var answer = function (f, v) { if (v === null || v === undefined || v === "") return '<span class="muted">–</span>'; if (f.type === "checkbox") return v ? "Yes" : "No"; if (f.type === "date") return E.fmt.date(v); return esc(String(v)).replace(/\n/g, "<br>"); };

  /* ---------- forms list ---------- */
  E.page(/^\/ems\/forms$/, function () {
    return Promise.all([E.api("GET", "/forms"), E.api("GET", "/forms/answers/mine")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Forms</h1><p class="sub">Requests and sign-ups made by command staff.</p></div>' + (d.canManage ? '<a class="btn pri" href="/ems/forms/new">New form</a>' : "") + "</div>" +
        (d.items.length ? '<div class="grid g2">' + d.items.map(function (f) { return '<div class="card"><div class="spread"><b>' + esc(f.title) + "</b>" + (f.open ? "" : E.badge("Closed", "plain")) + "</div>" + (f.about ? '<p class="muted small">' + esc(f.about) + "</p>" : "") + '<div class="row">' + (f.open ? '<a class="btn sm pri" href="/ems/forms/' + f.id + '">Fill in</a>' : "") + (f.canReview ? '<a class="btn sm" href="/ems/forms/' + f.id + '/answers">Answers' + (f.waiting ? " (" + f.waiting + " waiting)" : "") + "</a>" : "") + (d.canManage ? '<a class="btn sm" href="/ems/forms/' + f.id + '/edit">Edit</a>' : "") + (f.mine ? '<span class="muted small">You sent ' + f.mine + "</span>" : "") + "</div></div>"; }).join("") + "</div>" : E.empty("No forms yet", d.canManage ? "Make the first one." : "")) +
        (r[1].items && r[1].items.length ? '<h2>What I sent</h2>' + E.table(["Form", "Sent", "Status", ""], r[1].items.map(function (s) { return [esc(s.formTitle), E.fmt.dt(s.at), badge(s.status), '<a class="btn sm" href="/ems/forms/answers/' + s.id + '">Open</a>']; })) : "");
    });
  }, { title: "Forms" });

  /* ---------- fill in ---------- */
  var input = function (f) {
    var n = ' name="' + esc(f.key) + '"' + (f.required ? " required" : "");
    var el = f.type === "longtext" ? '<textarea class="in" rows="4"' + n + "></textarea>" : f.type === "number" ? '<input class="in" type="number"' + n + ">" : f.type === "date" ? '<input class="in" type="date"' + n + ">" : f.type === "select" ? '<select class="in"' + n + '><option value="">Choose…</option>' + E.opts(f.options) + "</select>" : f.type === "checkbox" ? '<label class="check"><input type="checkbox"' + n + "> " + esc(f.label) + (f.required ? " *" : "") + "</label>" : '<input class="in"' + n + ' maxlength="300">';
    return f.type === "checkbox" ? el + (f.help ? '<p class="muted small">' + esc(f.help) + "</p>" : "") : '<label class="f"><span>' + esc(f.label) + (f.required ? " *" : "") + "</span>" + el + (f.help ? '<small class="muted">' + esc(f.help) + "</small>" : "") + "</label>";
  };
  E.page(/^\/ems\/forms\/([a-f0-9]{24})$/, function (id) {
    return E.api("GET", "/forms/" + id).then(function (d) {
      if (!d.success) return E.errorBox(d); var f = d.form; E._form = f;
      return '<div class="page-head"><div><h1>' + esc(f.title) + '</h1>' + (f.about ? '<p class="sub">' + esc(f.about) + "</p>" : "") + '</div><a class="btn" href="/ems/forms">All forms</a></div>' +
        (d.done ? '<div class="msg">You have already filled in this form.</div>' : !f.open ? '<div class="msg warn">This form is closed.</div>' : '<form class="card form" id="fillF" style="max-width:720px">' + f.fields.map(input).join("") + '<div class="row"><button class="btn pri" type="submit">Send</button></div></form>');
    });
  }, { title: "Form", after: function () {
    var fm = $("#fillF"), f = E._form; if (!fm) return;
    fm.onsubmit = function (ev) { ev.preventDefault(); var a = {}; f.fields.forEach(function (x) { var el = fm.elements[x.key]; a[x.key] = x.type === "checkbox" ? el.checked : el.value; });
      E.api("POST", "/forms/" + f.id + "/submit", { answers: a }).then(function (r) { if (!r.success) return E.toast(r.message, true); E.toast("Sent."); E.go("/ems/forms/answers/" + r.submission.id); }); };
  } });

  /* ---------- one answer ---------- */
  E.page(/^\/ems\/forms\/answers\/([a-f0-9]{24})$/, function (id) {
    return E.api("GET", "/forms/answers/" + id).then(function (d) {
      if (!d.success) return E.errorBox(d); var s = d.submission, f = d.form || { fields: [] }; E._sub = d;
      return '<div class="page-head"><div><h1>' + esc(s.formTitle) + '</h1><p class="sub">' + esc(s.memberName) + " · " + E.fmt.dt(s.at) + " · " + badge(s.status) + '</p></div><a class="btn" href="/ems/forms">Forms</a></div>' +
        '<div class="card" style="max-width:760px">' + E.table(["Question", "Answer"], f.fields.map(function (x) { return [esc(x.label), answer(x, s.answers[x.key])]; })) +
        (s.decidedAt ? '<p class="small">' + esc(s.status) + " by " + esc(s.decidedByName) + " · " + E.fmt.dt(s.decidedAt) + (s.decisionNote ? "<br>" + esc(s.decisionNote) : "") + "</p>" : "") +
        (d.canReview && s.status === "Submitted" ? '<div class="row"><button class="btn good" data-dec="approve">Approve</button><button class="btn danger" data-dec="reject">Reject</button></div>' : "") + "</div>";
    });
  }, { title: "Answer", after: function () {
    $$("[data-dec]").forEach(function (b) { b.onclick = function () { var rej = b.dataset.dec === "reject";
      E.dialog({ title: rej ? "Reject" : "Approve", body: '<div class="form"><label class="f"><span>' + (rej ? "Why (they will see this)" : "Note (optional)") + '</span><input class="in" name="note" maxlength="500"></label></div>', ok: rej ? "Reject" : "Approve", danger: rej, submit: function (f) { return E.send("POST", "/forms/answers/" + E._sub.submission.id + "/" + b.dataset.dec, { note: E.formData(f).note }); } }).then(function (r) { if (r) E.route(); }); }; });
  } });

  /* ---------- answers for a form ---------- */
  E.page(/^\/ems\/forms\/([a-f0-9]{24})\/answers$/, function (id) {
    var st = E.params().get("status") || "";
    return E.api("GET", "/forms/" + id + "/answers" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>' + esc(d.form.title) + ': answers</h1></div><a class="btn" href="/ems/forms">Forms</a></div><div class="filters">' + ["", "Submitted", "Approved", "Rejected"].map(function (x) { return '<a class="btn sm' + (st === x ? " pri" : "") + '" href="/ems/forms/' + id + "/answers" + (x ? "?status=" + x : "") + '">' + (x || "All") + "</a>"; }).join("") + "</div>" +
        E.table(["Member", "Sent", "Status", ""], d.items.map(function (s) { return [esc(s.memberName), E.fmt.dt(s.at), badge(s.status), '<a class="btn sm" href="/ems/forms/answers/' + s.id + '">Open</a>']; }), E.empty("Nothing yet", ""));
    });
  }, { title: "Answers" });

  /* ---------- form builder ---------- */
  var fieldRow = function (f) { f = f || { label: "", type: "text", required: false, options: [], help: "" };
    return '<div class="card fb-row" style="padding:10px;margin:6px 0"><div class="two"><label class="f"><span>Question</span><input class="in" data-k="label" maxlength="80" value="' + esc(f.label) + '"></label><label class="f"><span>Type</span><select class="in" data-k="type">' + E.opts(TYPES, f.type) + '</select></label></div><div class="two"><label class="f"><span>Choices (one per line, for Choice)</span><textarea class="in" rows="2" data-k="options">' + esc((f.options || []).join("\n")) + '</textarea></label><label class="f"><span>Help text</span><input class="in" data-k="help" maxlength="200" value="' + esc(f.help || "") + '"></label></div><div class="spread"><label class="check"><input type="checkbox" data-k="required"' + (f.required ? " checked" : "") + '> Required</label><span class="row"><button type="button" class="btn sm" data-up>↑</button><button type="button" class="btn sm" data-down>↓</button><button type="button" class="btn sm danger" data-rm>Remove</button></span></div></div>'; };
  E.page(/^\/ems\/forms\/(new|[a-f0-9]{24}\/edit)$/, function (k) {
    var id = k === "new" ? null : k.slice(0, 24);
    return Promise.all([id ? E.api("GET", "/forms/" + id) : Promise.resolve({ success: true, form: null }), E.api("GET", "/automation").catch(function () { return {}; })]).then(function (r) {
      if (!r[0].success) return E.errorBox(r[0]); var f = r[0].form || { title: "", about: "", fields: [], reviewPerm: "forms.manage", open: true, oncePerMember: false }; E._fb = f;
      var perms = (r[1] && r[1].perms) || [["forms.manage", "Build forms"], ["hr.recruitment", "Recruitment"], ["hr.leave", "Leave"]];
      return '<div class="page-head"><div><h1>' + (id ? "Edit form" : "New form") + '</h1></div><a class="btn" href="/ems/forms">Forms</a></div><form class="form" id="fbF" style="max-width:860px"><div class="card"><label class="f"><span>Title</span><input class="in" name="title" maxlength="100" value="' + esc(f.title) + '"></label><label class="f"><span>About</span><textarea class="in" name="about" rows="2" maxlength="1000">' + esc(f.about) + '</textarea></label><div class="two"><label class="f"><span>Who sees and decides the answers</span><select class="in" name="reviewPerm">' + E.opts(perms, f.reviewPerm) + '</select></label><div><label class="check"><input type="checkbox" name="open"' + (f.open ? " checked" : "") + '> Open for answers</label><label class="check"><input type="checkbox" name="once"' + (f.oncePerMember ? " checked" : "") + '> One answer per member</label>' + (id ? '<label class="check"><input type="checkbox" name="archived"' + (f.archived ? " checked" : "") + "> Archived</label>" : "") + '</div></div></div><h2>Questions</h2><div id="fbList">' + (f.fields.length ? f.fields : [null]).map(fieldRow).join("") + '</div><div class="row"><button type="button" class="btn" data-addq>Add a question</button><button class="btn pri" type="submit">Save</button></div></form>';
    });
  }, { title: "Form builder", perm: "forms.manage", after: function () {
    var list = $("#fbList"), fm = $("#fbF"), f = E._fb; if (!fm) return;
    var wire = function () { $$(".fb-row", list).forEach(function (row) { row.querySelector("[data-rm]").onclick = function () { row.remove(); }; row.querySelector("[data-up]").onclick = function () { if (row.previousElementSibling) list.insertBefore(row, row.previousElementSibling); }; row.querySelector("[data-down]").onclick = function () { if (row.nextElementSibling) list.insertBefore(row.nextElementSibling, row); }; }); };
    wire(); $("[data-addq]").onclick = function () { list.insertAdjacentHTML("beforeend", fieldRow()); wire(); };
    fm.onsubmit = function (ev) { ev.preventDefault(); var v = E.formData(fm);
      var fields = $$(".fb-row", list).map(function (row) { var g = function (k) { return row.querySelector('[data-k="' + k + '"]'); }; return { label: g("label").value, type: g("type").value, options: g("options").value, help: g("help").value, required: g("required").checked }; });
      var body = { title: v.title, about: v.about, reviewPerm: v.reviewPerm, open: fm.open.checked, oncePerMember: fm.once.checked, fields: fields }; if (fm.archived) body.archived = fm.archived.checked;
      E.api(f.id ? "PUT" : "POST", f.id ? "/forms/" + f.id : "/forms", body).then(function (r) { if (!r.success) return E.toast(r.message, true); E.toast("Saved."); E.go("/ems/forms"); }); };
  } });

  /* ---------- automation ---------- */
  E.page(/^\/ems\/admin\/automation$/, function () {
    return Promise.all([E.api("GET", "/automation"), E.api("GET", "/automation/runs")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d); E._au = d;
      var aLabel = function (a) { return esc(d.actions[a.type] ? d.actions[a.type].label : a.type) + (a.perm ? " (" + esc(a.perm) + ")" : "") + (a.kind ? " (#" + esc(a.kind) + ")" : ""); };
      return '<div class="page-head"><div><h1>Automation</h1><p class="sub">When something happens, check conditions, then do fixed actions. Rules can\'t run code.</p></div><button class="btn pri" data-newrule>New rule</button></div>' +
        E.table(["Rule", "When", "Then", "Runs", ""], d.items.map(function (x) { return ["<b>" + esc(x.name) + "</b> " + (x.enabled ? E.badge("On", "good") : E.badge("Off", "plain")) + (x.lastError ? '<div class="small" style="color:var(--bad)">' + esc(x.lastError) + "</div>" : ""), esc(d.triggers[x.trigger] ? d.triggers[x.trigger].label : x.trigger) + (x.conditions.length ? '<div class="muted small">' + x.conditions.map(function (c) { return esc(c.field + " " + d.ops[c.op] + " " + c.value); }).join(" and ") + "</div>" : ""), x.actions.map(aLabel).join("<br>"), x.runs + (x.lastRun ? '<div class="muted small">' + E.fmt.dt(x.lastRun) + "</div>" : ""), '<div class="row"><button class="btn sm" data-editrule="' + x.id + '">Edit</button><button class="btn sm danger" data-delrule="' + x.id + '">Delete</button></div>']; }), E.empty("No rules", "Example: when a P1 call comes in, post it to the command Discord channel.")) +
        "<h2>Last runs</h2>" + E.table(["When", "Rule", "Result"], (r[1].items || []).slice(0, 30).map(function (x) { return [E.fmt.dt(x.at), esc(x.ruleName), x.ok ? esc(x.done.join(", ") || "nothing to do") : '<span style="color:var(--bad)">' + esc(x.error) + "</span>"]; }), '<p class="muted">No runs yet.</p>');
    });
  }, { title: "Automation", perm: "automation.manage", after: function () {
    var d = E._au; if (!d) return;
    var edit = function (rule) {
      rule = rule || { name: "", enabled: true, trigger: Object.keys(d.triggers)[0], conditions: [], actions: [{ type: "notify_perm", perm: "dispatch.manage", title: "" }] };
      var cRow = function (c, trig) { c = c || { field: "", op: "eq", value: "" }; var fields = Object.keys(d.triggers[trig].fields); return '<div class="row au-c"><select class="in" data-c="field">' + E.opts(fields, c.field) + '</select><select class="in" data-c="op">' + E.opts(Object.keys(d.ops).map(function (k) { return [k, d.ops[k]]; }), c.op) + '</select><input class="in" data-c="value" value="' + esc(c.value) + '" style="max-width:160px"><button type="button" class="btn sm" data-rmc>×</button></div>'; };
      var aRow = function (a) { a = a || { type: "notify_perm" }; return '<div class="card au-a" style="padding:8px;margin:6px 0"><div class="two"><select class="in" data-a="type">' + E.opts(Object.keys(d.actions).map(function (k) { return [k, d.actions[k].label]; }), a.type) + '</select><button type="button" class="btn sm" data-rma>Remove</button></div><div class="two"><label class="f"><span>Permission (for "everyone holding")</span><select class="in" data-a="perm"><option value=""></option>' + E.opts(d.perms, a.perm) + '</select></label><label class="f"><span>Discord channel purpose</span><select class="in" data-a="kind"><option value=""></option>' + E.opts(d.discordKinds, a.kind) + '</select></label></div><label class="f"><span>Course (for "assign")</span><select class="in" data-a="course"><option value=""></option>' + E.opts(d.courses, a.course) + '</select></label><label class="f"><span>Title</span><input class="in" data-a="title" maxlength="160" value="' + esc(a.title || "") + '"></label><label class="f"><span>Text</span><input class="in" data-a="body" maxlength="400" value="' + esc(a.body || "") + '"></label></div>'; };
      var fieldsHelp = function (t) { return "Placeholders: " + Object.keys(d.triggers[t].fields).map(function (k) { return "{{" + k + "}}"; }).join(" "); };
      E.dialog({ title: rule.id ? "Edit rule" : "New rule", wide: true, ok: "Save", body: '<div class="form"><div class="two"><label class="f"><span>Name</span><input class="in" name="name" maxlength="80" value="' + esc(rule.name) + '"></label><label class="f"><span>When</span><select class="in" name="trigger">' + E.opts(Object.keys(d.triggers).map(function (k) { return [k, d.triggers[k].label]; }), rule.trigger) + '</select></label></div><label class="check"><input type="checkbox" name="enabled"' + (rule.enabled ? " checked" : "") + '> On</label><h3>Only if</h3><div id="auC">' + rule.conditions.map(function (c) { return cRow(c, rule.trigger); }).join("") + '</div><button type="button" class="btn sm" data-addc>Add a condition</button><h3>Then</h3><p class="muted small" id="auHelp">' + fieldsHelp(rule.trigger) + '</p><div id="auA">' + rule.actions.map(aRow).join("") + '</div><button type="button" class="btn sm" data-adda>Add an action</button></div>',
        submit: function (f) { var v = E.formData(f);
          var body = { name: v.name, trigger: v.trigger, enabled: f.enabled.checked, conditions: $$("#auC .au-c").map(function (r) { return { field: r.querySelector('[data-c="field"]').value, op: r.querySelector('[data-c="op"]').value, value: r.querySelector('[data-c="value"]').value }; }), actions: $$("#auA .au-a").map(function (r) { var g = function (k) { return r.querySelector('[data-a="' + k + '"]').value; }; return { type: g("type"), perm: g("perm"), kind: g("kind"), course: g("course"), title: g("title"), body: g("body") }; }) };
          return E.send(rule.id ? "PUT" : "POST", rule.id ? "/automation/" + rule.id : "/automation", body); } }).then(function (r) { if (r) E.route(); });
      var wire = function () { $$("[data-rmc]").forEach(function (b) { b.onclick = function () { b.parentNode.remove(); }; }); $$("[data-rma]").forEach(function (b) { b.onclick = function () { b.closest(".au-a").remove(); }; }); };
      setTimeout(function () { var trig = $("#modal [name=trigger]"); wire();
        $("[data-addc]").onclick = function () { $("#auC").insertAdjacentHTML("beforeend", cRow(null, trig.value)); wire(); };
        $("[data-adda]").onclick = function () { $("#auA").insertAdjacentHTML("beforeend", aRow()); wire(); };
        trig.onchange = function () { $("#auC").innerHTML = ""; $("#auHelp").textContent = fieldsHelp(trig.value); }; }, 30);
    };
    $("[data-newrule]").onclick = function () { edit(); };
    $$("[data-editrule]").forEach(function (b) { b.onclick = function () { edit(d.items.filter(function (x) { return x.id === b.dataset.editrule; })[0]); }; });
    $$("[data-delrule]").forEach(function (b) { b.onclick = function () { E.confirm("Delete this rule?", "Its run history stays.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/automation/" + b.dataset.delrule).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); E.route(); }); }); }; });
  } });

  /* ---------- my notification settings (on My profile) ---------- */
  E.memberSections.push({ show: function (m) { return E.me && m.id === E.me.id; }, html: function () {
    return E.api("GET", "/notifications/settings").then(function (d) { if (!d.success) return "";
      return '<div class="card"><h2>Notifications</h2><p class="muted small">Untick what you don\'t want in your bell. Urgent ones always come through.</p><div class="grid g3" id="nsBox">' + d.kinds.map(function (k) { return '<label class="check"><input type="checkbox" data-ns="' + k[0] + '"' + (d.muted.indexOf(k[0]) < 0 ? " checked" : "") + "> " + esc(k[1]) + "</label>"; }).join("") + "</div></div>"; });
  }, wire: function () { $$("[data-ns]").forEach(function (c) { c.onchange = function () { E.api("PUT", "/notifications/settings", { muted: $$("[data-ns]").filter(function (x) { return !x.checked; }).map(function (x) { return x.dataset.ns; }) }).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); }; }); } });

  E.memberSections.push({ show: function (m) { return E.can("sys.admins") && E.me && m.id !== E.me.id; }, html: function (m) {
    return E.api("GET", "/members/" + m.id + "/extra").then(function (d) { if (!d.success || !d.twoFactor) return "";
      return '<div class="card"><div class="spread"><h2 style="margin:0">Two-factor sign-in</h2>' + E.badge("On", "good") + '</div><p class="muted small">If they lost their phone and their recovery codes, reset it. They are signed out everywhere and set it up again.</p><button class="btn danger sm" data-tfareset="' + m.id + '">Reset two-factor</button></div>'; });
  }, wire: function () { var b = $("[data-tfareset]"); if (b) b.onclick = function () { E.dialog({ title: "Reset two-factor sign-in", danger: true, ok: "Reset", body: '<div class="form"><label class="f"><span>Why (for the audit log)</span><input class="in" name="reason" maxlength="200"></label></div>', submit: function (f) { return E.send("POST", "/members/" + b.dataset.tfareset + "/2fa/reset", { reason: f.reason.value }); } }).then(function (r) { if (r) { E.toast("Reset."); E.route(); } }); }; } });

  /* ---------- documents ---------- */
  var size = function (n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; };
  E.page(/^\/ems\/documents$/, function () {
    var p = E.params(), q = p.get("q") || "", folder = p.get("folder") || "", arch = p.get("archived") === "1";
    return E.api("GET", "/documents?" + (q ? "q=" + encodeURIComponent(q) + "&" : "") + (arch ? "archived=1" : "")).then(function (d) {
      if (!d.success) return E.errorBox(d); E._docs = d;
      var items = d.items.filter(function (x) { return !folder || x.folder === folder; });
      return '<div class="page-head"><div><h1>Documents</h1><p class="sub">Files up to ' + d.maxMb + ' MB, and links to Google files. Google links are only links: nothing is copied from Google.</p></div>' + (d.canManage ? '<div class="row"><a class="btn" href="/ems/documents' + (arch ? "" : "?archived=1") + '">' + (arch ? "Current" : "Archived") + '</a><button class="btn pri" data-adddoc>Add</button></div>' : "") + "</div>" +
        '<form class="filters" id="dq"><input class="in" name="q" placeholder="Search" value="' + esc(q) + '" style="max-width:240px"><a class="btn sm' + (!folder ? " pri" : "") + '" href="/ems/documents">All</a>' + d.folders.map(function (f) { return '<a class="btn sm' + (folder === f ? " pri" : "") + '" href="/ems/documents?folder=' + encodeURIComponent(f) + '">' + esc(f) + "</a>"; }).join("") + "</form>" +
        E.table(["Document", "Folder", "Updated", ""], items.map(function (x) { return [(x.pinned ? "📌 " : "") + "<b>" + esc(x.title) + "</b>" + (x.about ? '<div class="muted small">' + esc(x.about) + "</div>" : "") + (x.kind === "link" ? '<div class="small">' + E.badge("Google link", "info") + "</div>" : x.current ? '<div class="muted small">' + esc(x.current.name) + " · " + size(x.current.size) + "</div>" : ""), esc(x.folder), E.fmt.date(x.updatedAt) + '<div class="muted small">' + esc(x.updatedByName) + "</div>",
          '<div class="row" style="justify-content:flex-end">' + (x.kind === "link" ? '<a class="btn sm" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">Open</a>' : '<a class="btn sm" href="/ems/api/v1/documents/' + x.id + '/file" target="_blank" rel="noopener">' + (x.current && x.current.inline ? "Open" : "Download") + "</a>") + (d.canManage ? '<a class="btn sm" href="/ems/documents/' + x.id + '">Manage</a>' : "") + "</div>"]; }), E.empty("No documents", d.canManage ? "Upload the first one." : ""));
    });
  }, { title: "Documents", perm: "docs.view", after: function () {
    var d = E._docs; if (!d) return;
    var dq = $("#dq"); if (dq) dq.onsubmit = function (ev) { ev.preventDefault(); E.go("/ems/documents?q=" + encodeURIComponent(dq.q.value)); };
    var b = $("[data-adddoc]"); if (b) b.onclick = function () {
      E.dialog({ title: "Add a document", wide: true, ok: "Add", body: '<div class="form"><div class="two"><label class="f"><span>Title</span><input class="in" name="title" maxlength="120"></label><label class="f"><span>Folder</span><input class="in" name="folder" list="dfolders" maxlength="60" value="General"><datalist id="dfolders">' + d.folders.map(function (f) { return '<option value="' + esc(f) + '">'; }).join("") + '</datalist></label></div><label class="f"><span>File (PDF, picture, docx, xlsx, pptx, txt, csv)</span><input class="in" type="file" name="file"></label><label class="f"><span>…or a Google Docs / Sheets / Drive link</span><input class="in" name="url" placeholder="https://docs.google.com/…"></label><label class="f"><span>About</span><input class="in" name="about" maxlength="1000"></label><label class="f"><span>Who can see it</span><select class="in" name="viewPerm">' + E.opts(d.perms, "docs.view") + '</select></label><label class="check"><input type="checkbox" name="pinned"> Pin to the top</label></div>',
        submit: function (f) { var fd = new FormData(); ["title", "folder", "about", "viewPerm", "url"].forEach(function (k) { fd.append(k, f[k].value); }); fd.append("pinned", f.pinned.checked ? "true" : "false"); if (f.file.files[0]) fd.append("file", f.file.files[0]); return E.send("POST", "/documents", fd); } }).then(function (r) { if (r) E.route(); });
    };
  } });
  E.page(/^\/ems\/documents\/([a-f0-9]{24})$/, function (id) {
    return Promise.all([E.api("GET", "/documents/" + id), E.api("GET", "/documents")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d); var x = d.document; E._doc = { x: x, perms: r[1].perms || [] };
      return '<div class="page-head"><div><h1>' + esc(x.title) + '</h1><p class="sub">' + esc(x.folder) + (x.archived ? " · " + E.badge("Archived", "plain") : "") + '</p></div><a class="btn" href="/ems/documents">Documents</a></div>' +
        '<form class="card form" id="dmF" style="max-width:760px"><div class="two"><label class="f"><span>Title</span><input class="in" name="title" maxlength="120" value="' + esc(x.title) + '"></label><label class="f"><span>Folder</span><input class="in" name="folder" maxlength="60" value="' + esc(x.folder) + '"></label></div>' + (x.kind === "link" ? '<label class="f"><span>Google link</span><input class="in" name="url" value="' + esc(x.url) + '"></label>' : "") + '<label class="f"><span>About</span><input class="in" name="about" maxlength="1000" value="' + esc(x.about) + '"></label><label class="f"><span>Who can see it</span><select class="in" name="viewPerm">' + E.opts(E._doc.perms, x.viewPerm) + '</select></label><label class="check"><input type="checkbox" name="pinned"' + (x.pinned ? " checked" : "") + '> Pinned</label><label class="check"><input type="checkbox" name="archived"' + (x.archived ? " checked" : "") + '> Archived</label><div class="row"><button class="btn pri" type="submit">Save</button>' + (x.archived && E.me.isDirector ? '<button type="button" class="btn danger" data-deldoc>Delete for good</button>' : "") + "</div></form>" +
        (x.kind === "file" ? '<h2>Versions</h2><div class="row"><label class="btn">Upload a new version<input type="file" data-newver hidden></label></div>' + E.table(["", "File", "Size", "By", "When", ""], x.versions.map(function (v, i) { return [i === 0 ? E.badge("Current", "good") : "", esc(v.name) + (v.note ? '<div class="muted small">' + esc(v.note) + "</div>" : ""), size(v.size), esc(v.byName), E.fmt.dt(v.at), '<a class="btn sm" href="/ems/api/v1/documents/' + x.id + "/file/" + v.id + '?download=1">Download</a>']; })) : "");
    });
  }, { title: "Document", perm: "docs.manage", after: function () {
    var o = E._doc; if (!o) return; var x = o.x, fm = $("#dmF");
    fm.onsubmit = function (ev) { ev.preventDefault(); var v = E.formData(fm); var body = { title: v.title, folder: v.folder, about: v.about, viewPerm: v.viewPerm, pinned: fm.pinned.checked, archived: fm.archived.checked }; if (fm.url) body.url = fm.url.value; E.api("PUT", "/documents/" + x.id, body).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); if (r.success) E.route(); }); };
    var nv = $("[data-newver]"); if (nv) nv.onchange = function () { if (!nv.files[0]) return; E.dialog({ title: "New version", body: '<div class="form"><p>' + esc(nv.files[0].name) + '</p><label class="f"><span>What changed (optional)</span><input class="in" name="note" maxlength="200"></label></div>', ok: "Upload", submit: function (f) { var fd = new FormData(); fd.append("note", f.note.value); fd.append("file", nv.files[0]); return E.send("POST", "/documents/" + x.id + "/version", fd); } }).then(function (r) { if (r) E.route(); }); };
    var del = $("[data-deldoc]"); if (del) del.onclick = function () { E.confirm("Delete this document for good?", "Every version is removed. This can't be undone.", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/documents/" + x.id).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); if (r.success) E.go("/ems/documents"); }); }); };
  } });
})();
