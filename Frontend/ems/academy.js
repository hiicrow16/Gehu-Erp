// HIICROW EMS Command, master plan Phase 8: academy (courses, lessons, exams marked on the server, certificates).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  E.navItem({ group: "Training", href: "/ems/academy", label: "Academy", icon: "cap", show: function () { return E.can("academy.view"); } });
  // lesson text: paragraphs, "# " headings, "- " bullets; everything escaped first
  var md = function (s) {
    return esc(s || "").split(/\n{2,}/).map(function (b) {
      if (/^# /.test(b)) return "<h3>" + b.slice(2) + "</h3>";
      if (/^- /m.test(b) && b.split("\n").every(function (l) { return /^- /.test(l); })) return "<ul>" + b.split("\n").map(function (l) { return "<li>" + l.slice(2) + "</li>"; }).join("") + "</ul>";
      return "<p>" + b.replace(/\n/g, "<br>") + "</p>";
    }).join("");
  };

  /* ---------- my academy ---------- */
  E.page(/^\/ems\/academy$/, function () {
    return E.api("GET", "/academy").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var card = function (c) {
        var p = c.progress, state = p && p.passedAt ? E.badge("Passed", "good") : p && p.attempts ? E.badge("Best " + p.best + "%", "warn") : p ? E.badge("In progress", "info") : E.badge("Not started", "plain");
        return '<a class="card hit" href="/ems/academy/' + c.id + '" style="display:block"><div class="spread"><b>' + esc(c.title) + "</b>" + state + '</div><div class="muted small">' + esc(c.category) + " · " + c.lessons + " lesson" + (c.lessons === 1 ? "" : "s") + (c.questions ? " · exam " + c.examSize + " questions, pass " + c.passPct + "%" : "") + "</div>" +
          (c.mandatory ? '<div class="small">' + E.badge("Required for your rank", "bad") + "</div>" : "") + (p && p.dueAt && !p.passedAt ? '<div class="small">Due ' + E.fmt.date(p.dueAt) + (p.assignedByName ? " · assigned by " + esc(p.assignedByName) : "") + "</div>" : "") + '<p class="small" style="margin:6px 0 0">' + esc(c.description).slice(0, 220) + "</p></a>";
      };
      return '<div class="page-head"><div><h1>Academy</h1><p class="sub">Courses, exams and certificates.</p></div><div class="row"><a class="btn" href="/ems/certificates?mine=1">My certificates</a>' + (d.canManage ? '<a class="btn pri" href="/ems/academy/manage">Manage courses</a>' : "") + "</div></div>" +
        (d.certificates.some(function (c) { return c.expired; }) ? '<div class="msg warn">One of your certificates has expired. Retake its course.</div>' : "") +
        (d.courses.length ? '<div class="grid g2">' + d.courses.map(card).join("") + "</div>" : E.empty("No courses yet", d.canManage ? "Write the first course." : "Command staff haven't published any courses yet."));
    });
  }, { title: "Academy", perm: "academy.view" });

  /* ---------- a course ---------- */
  E.page(/^\/ems\/academy\/([a-f0-9]{24})$/, function (m) {
    return E.api("GET", "/academy/courses/" + m).then(function (d) {
      if (!d.success) return E.errorBox(d); E._ac = d;
      var c = d.course;
      return '<div class="page-head"><div><h1>' + esc(c.title) + '</h1><p class="sub">' + esc(c.category) + (c.progress && c.progress.passedAt ? " · " + E.badge("Passed " + E.fmt.date(c.progress.passedAt), "good") : "") + '</p></div><div class="row"><a class="btn" href="/ems/academy">Academy</a>' + (d.canManage ? '<a class="btn" href="/ems/academy/manage/' + c.id + '">Edit</a>' : "") + "</div></div>" +
        (c.description ? '<div class="card"><p style="white-space:pre-wrap;margin:0">' + esc(c.description) + "</p></div>" : "") +
        '<div class="grid g2" style="align-items:start;margin-top:14px;grid-template-columns:2fr 1fr"><div class="stack">' + (c.lessons.length ? c.lessons.map(function (l, i) {
          return '<details class="card"' + (i === 0 && !l.done ? " open" : "") + '><summary><b>' + (i + 1) + ". " + esc(l.title) + "</b> " + (l.done ? E.badge("Read", "good") : '<span class="muted small">' + l.minutes + " min</span>") + '</summary><div class="lesson">' + md(l.body) + "</div>" + (l.done ? "" : '<button class="btn sm" data-done="' + l.id + '">Mark as read</button>') + "</details>";
        }).join("") : '<div class="card muted">This course has no lessons, only an exam.</div>') + "</div>" +
        '<div class="card"><h2>Exam</h2>' + (c.questions ? "<p>" + c.examSize + " questions · pass mark " + c.passPct + "%" + (c.timeLimitMin ? " · " + c.timeLimitMin + " minutes" : "") + (c.maxAttempts ? " · " + c.maxAttempts + " attempts" : "") + "</p>" : "<p class=muted>No exam.</p>") +
        (d.exam.ok ? '<button class="btn pri" data-exam>' + (d.exam.resume ? "Continue the exam" : "Start the exam") + "</button>" : '<p class="muted small">' + esc(d.exam.why || "") + "</p>") +
        (c.cert && c.cert.issue ? '<p class="small">Passing gives you the certificate <b>' + esc(c.cert.title || c.title) + "</b>" + (c.cert.validDays ? ", valid " + c.cert.validDays + " days" : "") + ".</p>" : "") +
        (d.history.length ? "<h3>Your attempts</h3>" + d.history.map(function (h) { return '<div class="small">' + E.fmt.dt(h.at) + " · " + h.pct + "% " + (h.passed ? E.badge("Pass", "good") : E.badge("Fail", "bad")) + "</div>"; }).join("") : "") + '</div></div><div id="examBox"></div>';
    });
  }, { title: "Course", perm: "academy.view", after: function () {
    var d = E._ac; if (!d) return; var c = d.course;
    $$("[data-done]").forEach(function (b) { b.onclick = function () { E.api("POST", "/academy/courses/" + c.id + "/lessons/" + b.dataset.done + "/done").then(function () { E.route(); }); }; });
    var b = $("[data-exam]"); if (b) b.onclick = function () {
      E.busy(b, true);
      E.api("POST", "/academy/courses/" + c.id + "/exam").then(function (r) {
        E.busy(b, false); if (!r.success) return E.toast(r.message, true);
        var a = r.attempt, box = $("#examBox");
        box.innerHTML = '<form class="card form" id="exF" style="margin-top:14px"><div class="spread"><h2 style="margin:0">Exam</h2>' + (a.endsAt ? '<b id="exT"></b>' : "") + "</div>" + a.questions.map(function (q) {
          return '<fieldset style="border:1px solid var(--line);border-radius:8px;padding:10px"><legend><b>' + (q.n + 1) + ".</b> " + esc(q.text) + "</legend>" + q.options.map(function (o, k) { return '<label class="check"><input type="radio" name="q' + q.n + '" value="' + k + '"> ' + esc(o) + "</label>"; }).join("") + "</fieldset>";
        }).join("") + '<button class="btn pri">Hand in</button></form>';
        box.scrollIntoView({ behavior: "smooth" });
        var t = a.endsAt ? setInterval(function () { var s = Math.max(0, Math.round((new Date(a.endsAt) - Date.now()) / 1000)), el = $("#exT"); if (!el) return clearInterval(t); el.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (!s) { clearInterval(t); $("#exF").requestSubmit(); } }, 1000) : null;
        $("#exF").onsubmit = function (e) {
          e.preventDefault(); if (t) clearInterval(t);
          var f = e.target, answers = a.questions.map(function (q) { var x = f.querySelector('[name="q' + q.n + '"]:checked'); return x ? Number(x.value) : -1; });
          if (answers.indexOf(-1) >= 0 && !confirm("Some questions have no answer. Hand in anyway?")) return;
          E.api("POST", "/academy/attempts/" + a.id + "/submit", { answers: answers }).then(function (r2) {
            if (!r2.success) return E.toast(r2.message, true);
            var x = r2.result;
            box.innerHTML = '<div class="card" style="margin-top:14px"><h2>' + (x.passed ? "Passed: " : "Not passed: ") + x.pct + "%</h2><p>" + x.score + " of " + x.total + " right. Pass mark " + x.passPct + "%." + (x.late ? " Handed in after the time limit, so no answers counted." : "") + "</p>" +
              (x.certificate ? '<div class="msg good">Certificate issued: <b>' + esc(x.certificate.title) + '</b> · code <span class="mono">' + esc(x.certificate.code) + '</span> · <a target="_blank" rel="noopener" href="/ems/api/v1/certificates/' + x.certificate.id + '/pdf">PDF</a></div>' : "") +
              x.review.map(function (q, i) { return '<div style="border-top:1px solid var(--line);padding:6px 0"><b>' + (i + 1) + ". " + esc(q.text) + "</b><div class=small>" + (q.chose === q.right ? E.badge("Right", "good") : E.badge("Wrong", "bad") + " Right answer: " + esc(q.options[q.right])) + (q.explain ? " · " + esc(q.explain) : "") + "</div></div>"; }).join("") +
              '<button class="btn" onclick="EMS.route()">Back to the course</button></div>';
          });
        };
      });
    };
  } });

  /* ---------- manage ---------- */
  E.page(/^\/ems\/academy\/manage$/, function () {
    return E.api("GET", "/academy/manage").then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Manage courses</h1><p class="sub">Write lessons and a question bank. Exams draw questions at random and shuffle the choices.</p></div><div class="row"><a class="btn" href="/ems/academy">Academy</a><button class="btn pri" data-newcourse>New course</button><button class="btn" data-expiry>Check expiring certificates</button></div></div>' +
        E.table(["Course", "Lessons", "Questions", "Enrolled", "Passed", ""], d.items.map(function (c) { return ["<b>" + esc(c.title) + '</b><div class="muted small">' + esc(c.category) + "</div>", c.lessons, c.questions, c.enrolled, c.passed, (c.archived ? E.badge("Archived", "plain") : c.published ? E.badge("Published", "good") : E.badge("Draft", "warn")) + (c.mandatory ? " " + E.badge("Required", "bad") : "")]; }), E.empty("No courses yet", "Create the first one."), function (i) { return 'data-href="/ems/academy/manage/' + d.items[i].id + '"'; });
    });
  }, { title: "Manage courses", perm: "academy.manage", after: function () {
    $("[data-newcourse]").onclick = function () { E.dialog({ title: "New course", body: '<div class="form"><label class="f"><span>Title</span><input class="in" name="title" maxlength="100"></label><label class="f"><span>Category</span><input class="in" name="category" maxlength="40" value="General"></label></div>', ok: "Create", submit: function (f) { return E.send("POST", "/academy/manage", E.formData(f)); } }).then(function (r) { if (r && r.course) E.go("/ems/academy/manage/" + r.course.id); }); };
    $("[data-expiry]").onclick = function () { E.api("POST", "/academy/check-expiry").then(function (r) { E.toast(r.success ? r.warned + " reminder" + (r.warned === 1 ? "" : "s") + " sent." : r.message, !r.success); }); };
  } });

  E.page(/^\/ems\/academy\/manage\/([a-f0-9]{24})$/, function (m) {
    return E.api("GET", "/academy/manage/" + m).then(function (d) {
      if (!d.success) return E.errorBox(d); E._cm = d;
      var c = d.course, num = function (n, l, v, min, max) { return '<label class="f"><span>' + l + '</span><input class="in" type="number" name="' + n + '" min="' + min + '" max="' + max + '" value="' + v + '"></label>'; };
      return '<div class="page-head"><div><h1>' + esc(c.title) + '</h1><p class="sub">' + (c.published ? E.badge("Published", "good") : E.badge("Draft", "warn")) + '</p></div><div class="row"><a class="btn" href="/ems/academy/manage">Courses</a><a class="btn" href="/ems/academy/' + c.id + '">Preview</a><button class="btn" data-assign>Assign</button></div></div>' +
        '<form id="cmF" class="stack"><div class="card form"><h2>About</h2><div class="two"><label class="f"><span>Title</span><input class="in" name="title" maxlength="100" value="' + esc(c.title) + '"></label><label class="f"><span>Category</span><input class="in" name="category" maxlength="40" value="' + esc(c.category) + '"></label></div><label class="f"><span>Description</span><textarea class="in" rows="3" name="description" maxlength="2000">' + esc(c.description) + "</textarea></label>" +
        '<div class="row" style="flex-wrap:wrap;gap:6px 16px"><label class="check"><input type="checkbox" name="published"' + (c.published ? " checked" : "") + '> Published</label><label class="check"><input type="checkbox" name="mandatory"' + (c.mandatory ? " checked" : "") + '> Required for the ranks below</label><label class="check"><input type="checkbox" name="lessonsFirst"' + (c.lessonsFirst ? " checked" : "") + '> Lessons before the exam</label><label class="check"><input type="checkbox" name="archived"' + (c.archived ? " checked" : "") + "> Archived</label></div>" +
        '<div class="f"><span>For ranks (none = everyone)</span><div class="row" style="flex-wrap:wrap;gap:4px 14px">' + d.ranks.map(function (r) { return '<label class="check"><input type="checkbox" name="rank" value="' + r.id + '"' + (c.ranks.indexOf(r.id) >= 0 ? " checked" : "") + "> " + esc(r.name) + "</label>"; }).join("") + "</div></div></div>" +
        '<div class="card form"><h2>Exam rules</h2><div class="two">' + num("examSize", "Questions per exam", c.examSize, 1, 100) + num("passPct", "Pass mark (%)", c.passPct, 1, 100) + '</div><div class="two">' + num("timeLimitMin", "Time limit (minutes, 0 = none)", c.timeLimitMin, 0, 240) + num("maxAttempts", "Attempts (0 = unlimited)", c.maxAttempts, 0, 20) + "</div>" + num("retakeHours", "Hours to wait before a retake", c.retakeHours, 0, 720) +
        '<h3>Certificate</h3><label class="check"><input type="checkbox" name="certIssue"' + (c.cert.issue ? " checked" : "") + '> Issue a certificate on a pass</label><div class="two"><label class="f"><span>Certificate title (blank = course title)</span><input class="in" name="certTitle" maxlength="100" value="' + esc(c.cert.title) + '"></label>' + num("certDays", "Valid for days (0 = no expiry)", c.cert.validDays, 0, 3650) + "</div></div>" +
        '<div class="card form"><div class="spread"><h2 style="margin:0">Lessons</h2><button type="button" class="btn sm" data-addl>Add lesson</button></div><p class="muted small">Text: blank line between paragraphs, "# " for a heading, "- " for bullets.</p><div id="lessons"></div></div>' +
        '<div class="card form"><div class="spread"><h2 style="margin:0">Question bank (' + c.questions.length + ')</h2><button type="button" class="btn sm" data-addq>Add question</button></div><div id="questions"></div></div>' +
        '<div class="card"><button class="btn pri">Save course</button></div></form>' +
        '<div class="card" style="margin-top:14px"><h2>Results</h2>' + E.table(["Member", "Lessons", "Attempts", "Best", "Passed", "Due", ""], d.results.map(function (r) { return [esc(r.member.name), r.lessonsDone + "/" + c.lessons.length, r.attempts, r.best + "%", r.passedAt ? E.fmt.date(r.passedAt) : "–", r.dueAt ? E.fmt.date(r.dueAt) : "–", r.attempts ? '<button class="btn sm" data-reset="' + r.member.id + '">Reset attempts</button>' : ""]; }), E.empty("Nobody has started yet", "")) + "</div>";
    });
  }, { title: "Edit course", perm: "academy.manage", after: function () {
    var d = E._cm; if (!d) return; var c = d.course;
    var lrow = function (l) { l = l || { id: "", title: "", body: "", minutes: 5 }; return '<div class="lrow" data-id="' + esc(l.id) + '" style="border-top:1px solid var(--line);padding:8px 0"><div class="two"><input class="in" data-k="title" placeholder="Lesson title" value="' + esc(l.title) + '"><input class="in" type="number" data-k="minutes" min="0" max="600" value="' + l.minutes + '" style="max-width:110px" title="minutes"></div><textarea class="in" rows="5" data-k="body" style="margin-top:6px">' + esc(l.body) + '</textarea><button type="button" class="btn sm bad" data-del>Remove</button></div>'; };
    var qrow = function (q) { q = q || { id: "", text: "", options: ["", "", "", ""], answer: 0, explain: "" }; var nm = "a" + Math.random().toString(36).slice(2); return '<div class="qrow" data-id="' + esc(q.id) + '" style="border-top:1px solid var(--line);padding:8px 0"><input class="in" data-k="text" placeholder="Question" value="' + esc(q.text) + '">' + [0, 1, 2, 3, 4, 5].map(function (i) { return '<div class="row" style="margin-top:4px"><input type="radio" name="' + nm + '" value="' + i + '"' + (q.answer === i ? " checked" : "") + ' title="right answer"><input class="in" data-opt="' + i + '" placeholder="Choice ' + (i + 1) + (i > 1 ? " (optional)" : "") + '" value="' + esc(q.options[i] || "") + '"></div>'; }).join("") + '<input class="in" data-k="explain" placeholder="Why (shown after marking, optional)" value="' + esc(q.explain) + '" style="margin-top:4px"><button type="button" class="btn sm bad" data-del>Remove</button></div>'; };
    $("#lessons").innerHTML = c.lessons.map(lrow).join(""); $("#questions").innerHTML = c.questions.map(qrow).join("");
    var wire = function () { $$("[data-del]").forEach(function (b) { b.onclick = function () { b.parentNode.remove(); }; }); };
    wire();
    $("[data-addl]").onclick = function () { $("#lessons").insertAdjacentHTML("beforeend", lrow()); wire(); };
    $("[data-addq]").onclick = function () { $("#questions").insertAdjacentHTML("beforeend", qrow()); wire(); };
    $("#cmF").onsubmit = function (e) {
      e.preventDefault(); var f = e.target, v = E.formData(f);
      var body = { title: v.title, category: v.category, description: v.description, published: f.published.checked, mandatory: f.mandatory.checked, lessonsFirst: f.lessonsFirst.checked, archived: f.archived.checked,
        ranks: $$("[name=rank]:checked", f).map(function (x) { return x.value; }), examSize: Number(v.examSize), passPct: Number(v.passPct), timeLimitMin: Number(v.timeLimitMin), maxAttempts: Number(v.maxAttempts), retakeHours: Number(v.retakeHours),
        cert: { issue: f.certIssue.checked, title: v.certTitle, validDays: Number(v.certDays) },
        lessons: $$(".lrow", f).map(function (r) { return { id: r.dataset.id, title: r.querySelector('[data-k=title]').value, minutes: Number(r.querySelector('[data-k=minutes]').value), body: r.querySelector('[data-k=body]').value }; }),
        questions: $$(".qrow", f).map(function (r) { var opts = $$("[data-opt]", r).map(function (x) { return x.value.trim(); }), chk = r.querySelector("input[type=radio]:checked"), ans = chk ? Number(chk.value) : 0, kept = [], map = {}; opts.forEach(function (o, i) { if (o) { map[i] = kept.length; kept.push(o); } }); return { id: r.dataset.id, text: r.querySelector('[data-k=text]').value, options: kept, answer: map[ans] === undefined ? -1 : map[ans], explain: r.querySelector('[data-k=explain]').value }; }) };
      E.api("PUT", "/academy/manage/" + c.id, body).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); if (r.success) E.route(); });
    };
    $("[data-assign]").onclick = function () {
      E.api("GET", "/members").then(function (mm) {
        var list = (mm.items || []).filter(function (x) { return !x.archived; });
        E.dialog({ title: "Assign " + c.title, wide: true, body: '<div class="form"><div class="f"><span>Members</span><div style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px">' + list.map(function (x) { return '<label class="check"><input type="checkbox" name="mem" value="' + x.id + '"> ' + esc(x.fullName) + (x.rank ? ' <span class="muted small">' + esc(x.rank.name) + "</span>" : "") + "</label>"; }).join("") + '</div></div><label class="f"><span>Due (optional)</span><input class="in" type="date" name="dueAt"></label></div>', ok: "Assign",
          submit: function (f) { return E.send("POST", "/academy/manage/" + c.id + "/assign", { members: $$("[name=mem]:checked", f).map(function (x) { return x.value; }), dueAt: E.formData(f).dueAt || null }); } }).then(function (r) { if (r) { E.toast("Assigned to " + r.assigned + "."); E.route(); } });
      });
    };
    $$("[data-reset]").forEach(function (b) { b.onclick = function () { E.confirm("Reset their attempts?", "They can take the exam again from the start. Their old scores stay in the audit log.", "Reset").then(function (ok) { if (ok) E.api("POST", "/academy/manage/" + c.id + "/reset/" + b.dataset.reset).then(function () { E.route(); }); }); }; });
  } });
})();
