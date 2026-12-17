/* Assignments with files, shared by the student, faculty and admin dashboards.
   ASG.student(box, onChange)  -> the student's list, hand-in form, marks and feedback
   ASG.teacher(box, opts)      -> post, edit and delete assignments, open a class to mark it
   ASG.report(box)             -> admin overview with filters
   Every rule is checked again by the server (/api/assignments); this only shows things. */
var ASG = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var auth = function () { return { Authorization: "Bearer " + localStorage.getItem("token") }; };
  var ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.txt,.jpg,.jpeg,.png", MAX = 10 * 1024 * 1024, MAXN = 5;

  function call(method, path, body) {
    var o = { method: method, headers: auth() };
    if (body instanceof FormData) o.body = body; else if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again.");
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  // uploads with a progress bar (fetch can't report upload progress)
  function upload(method, path, form, bar) {
    return new Promise(function (ok, no) {
      var x = new XMLHttpRequest(); x.open(method, API + path); x.setRequestHeader("Authorization", auth().Authorization);
      if (bar) x.upload.onprogress = function (e) { if (e.lengthComputable) bar.style.width = Math.round(e.loaded / e.total * 100) + "%"; };
      x.onload = function () { var d = {}; try { d = JSON.parse(x.responseText); } catch (e) { /* not json */ } if (x.status === 401) location.href = "login.html"; if (x.status >= 400 || d.success === false) no(new Error(d.message || "Upload failed. Try again.")); else ok(d); };
      x.onerror = function () { no(new Error("Couldn't reach the server. Check your connection.")); };
      x.send(form);
    });
  }
  // downloads need the sign-in header, so they go through fetch and a temporary link
  function download(path, name, btn) {
    if (btn) btn.disabled = true;
    return fetch(API + path, { headers: auth() }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.message || "That file couldn't be downloaded."); });
      return r.blob();
    }).then(function (b) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name || "file"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }).catch(function (e) { say(e.message, true); }).then(function () { if (btn) btn.disabled = false; });
  }
  function say(t, bad) {
    var el = document.getElementById("asgToast");
    if (!el) { el = document.createElement("div"); el.id = "asgToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(say.t); say.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var size = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; };
  var when = function (d) { return new Date(d).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };
  function left(d) {
    var ms = new Date(d) - Date.now(), h = Math.round(Math.abs(ms) / 36e5), days = Math.round(Math.abs(ms) / 864e5);
    var t = h < 1 ? "less than an hour" : h < 36 ? h + " hour" + (h === 1 ? "" : "s") : days + " day" + (days === 1 ? "" : "s");
    return ms >= 0 ? "in " + t : t + " ago";
  }
  var TONE = { "Not Submitted": "todo", Overdue: "bad", Submitted: "sent", "Late Submission": "warn", "Under Review": "info", Evaluated: "ok", "Resubmission Required": "bad" };
  var pill = function (s) { return '<span class="asg-st ' + (TONE[s] || "") + '">' + esc(s) + "</span>"; };
  var fileBtn = function (path, f) { return '<button type="button" class="asg-file" data-dl="' + esc(path) + '" data-name="' + esc(f.name) + '"><b>' + esc(f.name) + "</b><small>" + size(f.size || 0) + "</small></button>"; };
  function wireDownloads(root) { root.addEventListener("click", function (e) { var b = e.target.closest("[data-dl]"); if (b) download(b.dataset.dl, b.dataset.name, b); }); }

  // a file picker that shows what was chosen and checks it before anything is sent
  function picker(id, label) {
    return '<div class="asg-drop" data-drop="' + id + '"><input type="file" id="' + id + '" multiple accept="' + ACCEPT + '"><label for="' + id + '"><b>' + esc(label) + "</b><small>PDF, Word, PowerPoint, Excel, ZIP, text or images. Up to " + MAXN + " files, 10 MB each.</small></label><ul></ul></div>";
  }
  function pickerWire(root) {
    root.querySelectorAll("[data-drop]").forEach(function (box) {
      var inp = box.querySelector("input"), ul = box.querySelector("ul");
      var show = function () {
        var fs = Array.prototype.slice.call(inp.files || []), bad = "";
        if (fs.length > MAXN) bad = "Choose at most " + MAXN + " files.";
        fs.forEach(function (f) { if (f.size > MAX) bad = "“" + f.name + "” is bigger than 10 MB."; else if (!new RegExp("\\.(" + ACCEPT.replace(/\./g, "").replace(/,/g, "|") + ")$", "i").test(f.name)) bad = "“" + f.name + "” isn't a type that can be uploaded."; });
        ul.innerHTML = fs.map(function (f) { return "<li>" + esc(f.name) + " <small>" + size(f.size) + "</small></li>"; }).join("") + (bad ? '<li class="bad">' + esc(bad) + "</li>" : "");
        box.classList.toggle("has", fs.length > 0); inp.setCustomValidity(bad);
      };
      inp.addEventListener("change", show);
      ["dragenter", "dragover"].forEach(function (k) { box.addEventListener(k, function (e) { e.preventDefault(); box.classList.add("over"); }); });
      ["dragleave", "drop"].forEach(function (k) { box.addEventListener(k, function () { box.classList.remove("over"); }); });
      box.addEventListener("drop", function (e) { e.preventDefault(); if (e.dataTransfer.files.length) { inp.files = e.dataTransfer.files; show(); } });
    });
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var items = [], open = {}, busy = false, f = { subject: "", status: "", q: "" };
    wireDownloads(box);
    function counts() {
      var c = { todo: 0, sent: 0, marked: 0, redo: 0 };
      items.forEach(function (a) { if (a.status === "Not Submitted" || a.status === "Overdue") c.todo++; else if (a.status === "Evaluated") c.marked++; else if (a.status === "Resubmission Required") c.redo++; else c.sent++; });
      return c;
    }
    function card(a) {
      var s = a.submission, closed = new Date(a.deadline) < new Date();
      var due = closed ? "Closed " + when(a.deadline) : "Due " + when(a.deadline) + " · " + left(a.deadline);
      var head = '<summary><div class="asg-top"><span class="asg-sub">' + esc(a.subject ? a.subject.code + " · " + a.subject.name : "") + "</span>" + pill(a.status) + '</div><h3>' + esc(a.title) + '</h3><div class="asg-meta"><span class="' + (!closed && new Date(a.deadline) - Date.now() < 2 * 864e5 && !s ? "soon" : "") + '">' + esc(due) + "</span>" + (a.teacher ? "<span>" + esc(a.teacher) + "</span>" : "") + "<span>" + a.maxMarks + " marks</span>" + (s && s.marks != null ? '<span class="score">' + s.marks + "/" + a.maxMarks + "</span>" : "") + "</div></summary>";
      var body = "";
      if (a.description) body += '<p class="asg-desc">' + esc(a.description) + "</p>";
      if (a.files.length) body += '<div class="asg-lab">From your teacher</div><div class="asg-files">' + a.files.map(function (x) { return fileBtn("/assignments/" + a._id + "/files/" + x.id, x); }).join("") + "</div>";
      if (s && s.marks != null) body += '<div class="asg-mark"><div><small>Your marks</small><b>' + s.marks + "<i>/" + a.maxMarks + "</i></b></div>" + (s.feedback ? "<p>" + esc(s.feedback) + "</p>" : "<p class=\"m\">No written feedback.</p>") + "</div>";
      else if (a.status === "Resubmission Required") body += '<div class="asg-mark redo"><div><small>Hand it in again</small></div><p>' + esc(s.feedback) + "</p></div>";
      if (s) body += '<div class="asg-lab">Your work</div>' + (s.legacy ? '<p class="m">Marked as done before file uploads were added.</p>' : '<div class="asg-files">' + s.files.map(function (x) { return fileBtn("/assignments/submissions/" + s._id + "/files/" + x.id, x); }).join("") + "</div>") + '<p class="m">Handed in ' + when(s.submittedAt) + (s.late ? " · late" : "") + (s.replaced ? " · replaced " + s.replaced + " time" + (s.replaced === 1 ? "" : "s") : "") + "</p>" + (s.comment ? '<p class="asg-note">“' + esc(s.comment) + "”</p>" : "");
      if (a.canSubmit) {
        var verb = !s ? "Hand in" : a.status === "Resubmission Required" ? "Hand in again" : "Replace my work";
        body += '<form class="asg-form" data-id="' + a._id + '">' + (a.willBeLate ? '<p class="asg-warn">The deadline has passed. Your work will be marked as late.</p>' : "") + (s && a.status !== "Resubmission Required" ? '<p class="m">Handing in again replaces the files you sent before.</p>' : "") + picker("up-" + a._id, s ? "Choose new files" : "Choose your files") +
          '<label class="asg-lab" for="c-' + a._id + '">Note for your teacher (optional)</label><textarea id="c-' + a._id + '" name="comment" rows="2" maxlength="1000"></textarea><div class="asg-prog" hidden><i></i></div><div class="asg-acts"><button class="btn asg-go" type="submit">' + verb + "</button>" + (s && a.status === "Submitted" && !closed ? '<button class="btn o" type="button" data-back="' + a._id + '">Take it back</button>' : "") + "</div></form>";
      } else if (a.cannot && a.status !== "Evaluated") body += '<p class="m">' + esc(a.cannot) + "</p>";
      return '<details class="asg" data-id="' + a._id + '"' + (open[a._id] ? " open" : "") + ">" + head + '<div class="asg-body">' + body + "</div></details>";
    }
    function draw() {
      if (busy) return; // never wipe a form someone is filling in
      if (box.querySelector(".asg-form input[type=file]") && [].some.call(box.querySelectorAll(".asg-form"), function (fm) { return fm.querySelector("input[type=file]").files.length || fm.comment.value; })) return;
      var c = counts(), subs = {};
      items.forEach(function (a) { if (a.subject) subs[a.subject._id] = a.subject.name; });
      var q = f.q.toLowerCase(), list = items.filter(function (a) {
        return (!f.subject || (a.subject && a.subject._id === f.subject)) && (!f.status || (f.status === "todo" ? a.status === "Not Submitted" || a.status === "Overdue" || a.status === "Resubmission Required" : a.status === f.status)) && (!q || (a.title + " " + (a.description || "") + " " + (a.subject ? a.subject.name : "")).toLowerCase().indexOf(q) >= 0);
      });
      var sorted = list.slice().sort(function (x, y) { var u = function (a) { return a.status === "Resubmission Required" ? 0 : a.status === "Not Submitted" ? 1 : a.status === "Overdue" ? 2 : 3; }; return u(x) - u(y) || new Date(x.deadline) - new Date(y.deadline); });
      box.innerHTML = '<div class="asg-sum">' + [["To do", c.todo, "todo"], ["Handed in", c.sent, "sent"], ["Marked", c.marked, "ok"], ["Hand in again", c.redo, "bad"]].map(function (x) { return '<div class="' + x[2] + '"><b>' + x[1] + "</b><span>" + x[0] + "</span></div>"; }).join("") + "</div>" +
        '<div class="asg-bar"><input type="search" placeholder="Search assignments" aria-label="Search assignments" value="' + esc(f.q) + '" data-f="q"><select aria-label="Subject" data-f="subject"><option value="">All subjects</option>' + Object.keys(subs).map(function (k) { return '<option value="' + k + '"' + (f.subject === k ? " selected" : "") + ">" + esc(subs[k]) + "</option>"; }).join("") + '</select><select aria-label="Status" data-f="status">' + [["", "Any status"], ["todo", "Still to do"], ["Submitted", "Handed in"], ["Late Submission", "Handed in late"], ["Under Review", "Being checked"], ["Evaluated", "Marked"], ["Resubmission Required", "Hand in again"], ["Overdue", "Overdue"]].map(function (o) { return '<option value="' + o[0] + '"' + (f.status === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div>" +
        (sorted.length ? sorted.map(card).join("") : '<div class="empty">' + (items.length ? "Nothing matches these filters." : "No assignments have been posted for your class yet.") + "</div>");
      pickerWire(box);
    }
    box.addEventListener("toggle", function (e) { var d = e.target; if (d.matches && d.matches("details.asg")) open[d.dataset.id] = d.open; }, true);
    box.addEventListener("input", function (e) { var k = e.target.dataset && e.target.dataset.f; if (!k) return; f[k] = e.target.value; var pos = e.target.selectionStart; draw(); var n = box.querySelector('[data-f="' + k + '"]'); if (n) { n.focus(); if (k === "q" && n.setSelectionRange) n.setSelectionRange(pos, pos); } });
    box.addEventListener("submit", function (e) {
      var fm = e.target.closest(".asg-form"); if (!fm) return; e.preventDefault();
      var inp = fm.querySelector("input[type=file]");
      if (!inp.files.length) return say("Choose at least one file to hand in.", true);
      if (!inp.checkValidity()) return say(inp.validationMessage, true);
      var data = new FormData(); [].forEach.call(inp.files, function (x) { data.append("files", x); }); data.append("comment", fm.comment.value.trim());
      var btn = fm.querySelector(".asg-go"), prog = fm.querySelector(".asg-prog"); btn.disabled = true; btn.textContent = "Uploading…"; prog.hidden = false; busy = true;
      upload("POST", "/assignments/" + fm.dataset.id + "/submit", data, prog.firstChild).then(function (d) { busy = false; inp.value = ""; fm.comment.value = ""; say(d.message); return load(); }, function (er) { busy = false; btn.disabled = false; btn.textContent = "Try again"; prog.hidden = true; say(er.message, true); });
    });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-back]"); if (!b) return;
      if (!confirm("Take this work back? Your files will be removed, and you can hand in again before the deadline.")) return;
      b.disabled = true; call("DELETE", "/assignments/" + b.dataset.back + "/submission").then(function (d) { say(d.message); load(); }, function (er) { b.disabled = false; say(er.message, true); });
    });
    function load() {
      return call("GET", "/assignments/mine").then(function (d) { items = d.items; if (!items.length && d.note) box.innerHTML = '<div class="empty">' + esc(d.note) + "</div>"; else draw(); if (onChange) onChange(items); return items; }, function (er) { if (!items.length) box.innerHTML = '<div class="empty">' + esc(er.message) + ' <button type="button" class="btn">Try again</button></div>'; var r = box.querySelector(".empty .btn"); if (r) r.onclick = load; });
    }
    return { load: load, items: function () { return items; } };
  }

  /* ================================================================ TEACHER (and admin) */
  function teacher(box, opts) {
    opts = opts || {};
    var list = [], subjects = [], editing = null, classFor = null;
    wireDownloads(box);
    var local = function (d) { var x = new Date(d), p = function (n) { return String(n).padStart(2, "0"); }; return x.getFullYear() + "-" + p(x.getMonth() + 1) + "-" + p(x.getDate()) + "T" + p(x.getHours()) + ":" + p(x.getMinutes()); };
    function form() {
      var a = editing, sel = subjects.map(function (s) { return '<option value="' + s._id + '"' + (a && a.subject && a.subject._id === s._id ? " selected" : "") + ">" + esc(s.code + " · " + s.name + (s.course ? " (" + s.course.name + ", sem " + s.semester + ")" : "")) + "</option>"; }).join("");
      var def = new Date(Date.now() + 7 * 864e5); def.setHours(23, 59, 0, 0);
      return '<form class="card asg-new" id="asgForm"><h2>' + (a ? "Edit assignment" : "Post an assignment") + '</h2><div class="asg-grid">' +
        '<label>Subject<select name="subject" required' + (a ? " disabled" : "") + ">" + (sel || '<option value="">You have no subjects yet</option>') + "</select></label>" +
        '<label>Title<input name="title" required maxlength="150" value="' + esc(a ? a.title : "") + '"></label>' +
        '<label>Deadline<input type="datetime-local" name="dueDate" required value="' + local(a ? a.deadline : def) + '"></label>' +
        '<label>Maximum marks<input type="number" name="maxMarks" min="1" max="1000" step="0.5" value="' + (a ? a.maxMarks || 10 : 10) + '"></label>' +
        '<label class="wide">Instructions<textarea name="description" rows="3" maxlength="5000">' + esc(a ? a.description || "" : "") + "</textarea></label>" +
        '<label class="chk"><input type="checkbox" name="allowLate"' + (a && a.allowLate ? " checked" : "") + "> Accept late work (it is marked as late)</label>" +
        '<label class="chk"><input type="checkbox" name="allowResubmit"' + (!a || a.allowResubmit !== false ? " checked" : "") + "> Students may replace their work before the deadline</label>" +
        (a && a.files.length ? '<div class="wide"><div class="asg-lab">Attached files (untick to remove)</div>' + a.files.map(function (x) { return '<label class="chk"><input type="checkbox" name="keep" value="' + x.id + '" checked> ' + esc(x.name) + " <small>" + size(x.size) + "</small></label>"; }).join("") + "</div>" : "") +
        '<div class="wide">' + picker("asgFiles", a ? "Add more files" : "Attach the brief or reference files (optional)") + "</div></div>" +
        '<div class="asg-prog" hidden><i></i></div><div class="asg-acts"><button class="btn" type="submit">' + (a ? "Save changes" : "Post to the class") + "</button>" + (a ? '<button class="btn o" type="button" data-cancel>Cancel</button>' : "") + "</div></form>";
    }
    function row(a) {
      var c = a.counts, pc = c.students ? Math.round(c.submitted / c.students * 100) : 0, closed = new Date(a.deadline) < new Date();
      return '<div class="asg-row"><div class="asg-rmain"><span class="asg-sub">' + esc(a.subject ? a.subject.code + " · " + a.subject.name : "") + (a.course ? " · " + esc(a.course.name) + " sem " + a.semester : "") + '</span><b>' + esc(a.title) + '</b><small>' + (closed ? "Closed " : "Due ") + when(a.deadline) + " · " + (a.maxMarks || 10) + " marks" + (a.files.length ? " · " + a.files.length + " file" + (a.files.length === 1 ? "" : "s") : "") + (a.teacher && opts.admin ? " · " + esc(a.teacher) : "") + '</small><div class="asg-meter" title="' + c.submitted + " of " + c.students + ' handed in"><i style="width:' + pc + '%"></i></div><small>' + c.submitted + " of " + c.students + " handed in" + (c.late ? " (" + c.late + " late)" : "") + " · " + c.marked + " marked" + (c.toMark + c.reviewing ? ' · <b class="due">' + (c.toMark + c.reviewing) + " to mark</b>" : "") + (c.redo ? " · " + c.redo + " asked to redo" : "") + '</small></div><div class="asg-ract"><button class="btn" type="button" data-class="' + a._id + '">Open class</button>' + (opts.admin ? "" : '<button class="btn o" type="button" data-edit="' + a._id + '">Edit</button>') + '<button class="btn d" type="button" data-del="' + a._id + '">Delete</button></div></div>' + (classFor === a._id ? '<div class="asg-class" id="cls-' + a._id + '"><p class="m">Loading the class…</p></div>' : "");
    }
    function draw() {
      box.innerHTML = (opts.admin ? "" : form()) + '<div class="card"><h2>' + (opts.admin ? "Every assignment" : "Your assignments") + "</h2>" + (list.length ? list.map(row).join("") : '<div class="empty">No assignments posted yet.</div>') + "</div>";
      if (!opts.admin) { pickerWire(box); }
      if (classFor) openClass(classFor);
    }
    function load() {
      return Promise.all([opts.admin ? Promise.resolve({ items: [] }) : call("GET", "/academics/faculty/subjects"), call("GET", "/assignments")]).then(function (r) { subjects = r[0].items; list = r[1].items; if (!opts.admin && dirty()) drawList(); else draw(); if (opts.onChange) opts.onChange(list); }, function (er) { box.innerHTML = '<div class="empty">' + esc(er.message) + "</div>"; });
    }
    function dirty() { var fm = box.querySelector("#asgForm"); return fm && (fm.title.value || fm.description.value || fm.querySelector("input[type=file]").files.length); }
    function drawList() { var card = box.querySelector("#asgForm + .card"); if (card) { card.outerHTML = '<div class="card"><h2>Your assignments</h2>' + (list.length ? list.map(row).join("") : '<div class="empty">No assignments posted yet.</div>') + "</div>"; if (classFor) openClass(classFor); } }
    function openClass(aid) {
      var el = document.getElementById("cls-" + aid); if (!el) return;
      call("GET", "/assignments/" + aid + "/submissions").then(function (d) {
        var max = d.assignment.maxMarks;
        el.innerHTML = '<div class="asg-cl-h"><b>' + esc(d.assignment.title) + "</b> · " + d.items.length + ' students<button class="btn o" type="button" data-close>Close</button></div>' + (d.items.length ? d.items.map(function (x) {
          var s = x.submission;
          return '<div class="asg-st-row"><div class="asg-who"><b>' + esc(x.student.name) + "</b><small>" + esc(x.student.studentId) + "</small>" + pill(x.status) + "</div>" +
            (s ? '<div class="asg-work">' + (s.legacy ? '<p class="m">Marked as done (no files)</p>' : '<div class="asg-files">' + s.files.map(function (f) { return fileBtn("/assignments/submissions/" + s._id + "/files/" + f.id, f); }).join("") + "</div>") + '<p class="m">' + when(s.submittedAt) + (s.late ? " · late" : "") + (s.replaced ? " · replaced " + s.replaced + "×" : "") + "</p>" + (s.comment ? '<p class="asg-note">“' + esc(s.comment) + "”</p>" : "") + "</div>" +
              '<form class="asg-grade" data-sid="' + s._id + '"><label>Marks<input type="number" name="marks" min="0" max="' + max + '" step="0.5" value="' + (s.marks != null ? s.marks : "") + '"><small>/ ' + max + '</small></label><label>Feedback (only this student sees it)<textarea name="feedback" rows="2" maxlength="2000">' + esc(s.feedback) + '</textarea></label><div class="asg-acts"><button class="btn" type="submit" name="do" value="Evaluated">Save marks</button><button class="btn o" type="submit" name="do" value="Resubmission Required">Ask to hand in again</button>' + (s.status === "Submitted" ? '<button class="btn o" type="submit" name="do" value="Under Review">Start checking</button>' : "") + "</div></form>"
              : '<div class="asg-work"><p class="m">' + (x.status === "Overdue" ? "Didn't hand in before the deadline." : "Not handed in yet.") + "</p></div>") + "</div>";
        }).join("") : '<p class="m">No students are enrolled in this class yet.</p>');
      }, function (er) { el.innerHTML = '<p class="m">' + esc(er.message) + "</p>"; });
    }
    box.addEventListener("submit", function (e) {
      var g = e.target.closest(".asg-grade");
      if (g) {
        e.preventDefault(); var st = (e.submitter && e.submitter.value) || "Evaluated";
        if (st === "Evaluated" && g.marks.value === "") return say("Enter the marks first.", true);
        if (st === "Resubmission Required" && !g.feedback.value.trim()) return say("Write what the student should change in the feedback box.", true);
        [].forEach.call(g.querySelectorAll("button"), function (b) { b.disabled = true; });
        return call("PATCH", "/assignments/submissions/" + g.dataset.sid, { status: st, marks: g.marks.value, feedback: g.feedback.value }).then(function (d) { say(d.message); return load(); }, function (er) { [].forEach.call(g.querySelectorAll("button"), function (b) { b.disabled = false; }); say(er.message, true); });
      }
      var fm = e.target.closest("#asgForm"); if (!fm) return; e.preventDefault();
      var inp = fm.querySelector("input[type=file]"); if (!inp.checkValidity()) return say(inp.validationMessage, true);
      var due = new Date(fm.dueDate.value); if (isNaN(due)) return say("Choose a valid deadline.", true);
      var data = new FormData();
      if (!editing) data.append("subject", fm.subject.value);
      data.append("title", fm.title.value.trim()); data.append("description", fm.description.value.trim()); data.append("dueDate", due.toISOString()); data.append("maxMarks", fm.maxMarks.value);
      data.append("allowLate", fm.allowLate.checked); data.append("allowResubmit", fm.allowResubmit.checked);
      if (editing) data.append("removeFiles", [].filter.call(fm.querySelectorAll("[name=keep]"), function (c) { return !c.checked; }).map(function (c) { return c.value; }).join(","));
      [].forEach.call(inp.files, function (x) { data.append("files", x); });
      var btn = fm.querySelector("[type=submit]"), prog = fm.querySelector(".asg-prog"); btn.disabled = true; prog.hidden = false;
      upload(editing ? "PUT" : "POST", "/assignments" + (editing ? "/" + editing._id : ""), data, prog.firstChild).then(function (d) { say(d.message); editing = null; fm.reset(); inp.value = ""; return load().then(draw); }, function (er) { btn.disabled = false; prog.hidden = true; say(er.message, true); });
    });
    box.addEventListener("click", function (e) {
      var t = e.target.closest("button"); if (!t) return;
      if (t.dataset.class) { classFor = classFor === t.dataset.class ? null : t.dataset.class; draw(); }
      else if (t.hasAttribute("data-close")) { classFor = null; draw(); }
      else if (t.dataset.edit) { if (opts.admin) { say("Teachers edit their own assignments. You can delete one here.", true); return; } editing = list.find(function (a) { return a._id === t.dataset.edit; }); draw(); box.querySelector("#asgForm").scrollIntoView({ block: "start", behavior: "smooth" }); box.querySelector("#asgForm").title.focus({ preventScroll: true }); }
      else if (t.hasAttribute("data-cancel")) { editing = null; draw(); }
      else if (t.dataset.del) {
        var a = list.find(function (x) { return x._id === t.dataset.del; }); if (!a) return;
        var n = a.counts.submitted;
        if (!confirm("Delete “" + a.title + "”?" + (n ? " " + n + " student" + (n === 1 ? " has" : "s have") + " handed in work, which will be deleted too." : "") + " This can't be undone.")) return;
        t.disabled = true; call("DELETE", "/assignments/" + a._id + "?confirm=yes").then(function (d) { say(d.message); if (classFor === a._id) classFor = null; if (editing && editing._id === a._id) editing = null; load().then(draw); }, function (er) { t.disabled = false; say(er.message, true); });
      }
    });
    return { load: load, items: function () { return list; } };
  }

  /* ================================================================ ADMIN REPORT */
  function report(box) {
    var f = { course: "", faculty: "" }, inner;
    function load() {
      var q = Object.keys(f).filter(function (k) { return f[k]; }).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
      return call("GET", "/assignments/report" + (q ? "?" + q : "")).then(function (d) {
        var t = d.total, rate = t.expected ? Math.round(t.submitted / t.expected * 100) : 0;
        box.querySelector(".asg-tiles").innerHTML = [[t.assignments, "assignments", t.open + " still open"], [rate + "%", "handed in", t.submitted + " of " + t.expected + " expected"], [t.toMark, "waiting to be marked", "across all teachers"], [t.marked, "marked", t.late + " handed in late"]].map(function (x) { return '<div class="card"><b>' + x[0] + "</b><span>" + x[1] + "</span><small>" + x[2] + "</small></div>"; }).join("");
        var sel = function (k, items, label, txt) { return '<select data-r="' + k + '" aria-label="' + label + '"><option value="">' + label + "</option>" + items.map(function (x) { return '<option value="' + x._id + '"' + (f[k] === x._id ? " selected" : "") + ">" + esc(txt(x)) + "</option>"; }).join("") + "</select>"; };
        box.querySelector(".asg-filters").innerHTML = sel("course", d.courses, "All courses", function (x) { return x.name; }) + sel("faculty", d.faculty, "All teachers", function (x) { return x.name + " (" + x.facultyId + ")"; }) + '<button class="btn o" type="button" data-csv>Download CSV</button>';
        box.querySelector(".asg-filters [data-csv]").onclick = function () { csv(d.items); };
        box.querySelector(".asg-table").innerHTML = d.items.length ? "<table><thead><tr><th>Assignment</th><th>Class</th><th>Teacher</th><th>Deadline</th><th>Handed in</th><th>To mark</th><th>Marked</th></tr></thead><tbody>" + d.items.map(function (x) { var c = x.counts; return "<tr><td><b>" + esc(x.title) + "</b><br><small>" + esc(x.subject ? x.subject.code + " · " + x.subject.name : "") + "</small></td><td>" + esc(x.course ? x.course.name : "") + " · sem " + x.semester + "</td><td>" + esc(x.teacher || "—") + "</td><td>" + when(x.deadline) + (x.open ? "" : "<br><small>closed</small>") + "</td><td>" + c.submitted + "/" + c.students + (c.late ? "<br><small>" + c.late + " late</small>" : "") + "</td><td>" + (c.toMark + c.reviewing ? '<b class="due">' + (c.toMark + c.reviewing) + "</b>" : "0") + "</td><td>" + c.marked + "</td></tr>"; }).join("") + "</tbody></table>" : '<div class="empty">No assignments match.</div>';
      }, function (er) { box.querySelector(".asg-table").innerHTML = '<div class="empty">' + esc(er.message) + "</div>"; });
    }
    function csv(items) {
      var q = function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var rows = [["Assignment", "Subject", "Course", "Semester", "Teacher", "Deadline", "Students", "Handed in", "Late", "To mark", "Marked", "Asked to redo"]].concat(items.map(function (x) { var c = x.counts; return [x.title, x.subject ? x.subject.code : "", x.course ? x.course.name : "", x.semester, x.teacher, new Date(x.deadline).toISOString(), c.students, c.submitted, c.late, c.toMark + c.reviewing, c.marked, c.redo]; }));
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + rows.map(function (r) { return r.map(q).join(","); }).join("\r\n")], { type: "text/csv" })); a.download = "assignments-report.csv"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }
    box.innerHTML = '<div class="asg-tiles"></div><div class="card"><div class="asg-filters"></div><div class="asg-table"><p class="m">Loading…</p></div></div><div id="asgAdminList"></div>';
    box.addEventListener("change", function (e) { var k = e.target.dataset && e.target.dataset.r; if (k) { f[k] = e.target.value; load(); } });
    inner = teacher(box.querySelector("#asgAdminList"), { admin: true });
    return { load: function () { return Promise.all([load(), inner.load()]); } };
  }

  return { student: student, teacher: teacher, report: report, download: download };
})();
