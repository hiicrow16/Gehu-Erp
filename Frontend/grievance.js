/* Grievances, shared by the student, faculty and admin dashboards (styles: grievance.css).
   GRV.student(box, onChange)      raise a grievance, follow it, reply, withdraw, close with a rating, reopen
   GRV.staff(box, { admin, onChange })  admin: every case, stats, assign, priority, resolve; teacher: assigned cases
   The server (/api/grievances) checks every rule again; this only shows what is allowed. */
var GRV = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tok = function () { return "Bearer " + localStorage.getItem("token"); };
  var ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.txt,.jpg,.jpeg,.png", MAXF = 3, MAXB = 10 * 1024 * 1024;
  var opts = null;

  function call(method, path, body) {
    var o = { method: method, headers: { Authorization: tok() } };
    if (body instanceof FormData) o.body = body; else if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again.");
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  function options() { return opts ? Promise.resolve(opts) : call("GET", "/grievances/options").then(function (d) { opts = d; return d; }); }
  function download(path, name, btn) {
    if (btn) btn.disabled = true;
    fetch(API + path, { headers: { Authorization: tok() } }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.message || "That file couldn't be downloaded."); });
      return r.blob();
    }).then(function (b) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name || "file"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }).catch(function (e) { toast(e.message, true); }).then(function () { if (btn) btn.disabled = false; });
  }
  function toast(t, bad) {
    var el = document.getElementById("grvToast");
    if (!el) { el = document.createElement("div"); el.id = "grvToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var size = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; };
  var when = function (d) { return new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); };
  var ago = function (d) { var m = Math.round((Date.now() - new Date(d)) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " day" + (Math.round(m / 1440) === 1 ? "" : "s") + " ago"; };
  var ST = { Open: "open", "In Progress": "prog", Resolved: "res", Closed: "closed" };
  var pill = function (s, withdrawn) { return '<span class="gv-st ' + ST[s] + '">' + esc(withdrawn ? "Withdrawn" : s) + "</span>"; };
  var prio = function (p) { return p === "Urgent" || p === "High" ? '<span class="gv-pr ' + p.toLowerCase() + '">' + p + "</span>" : ""; };
  var fileBtn = function (gid, f) { return '<button type="button" class="gv-file" data-dl="/grievances/' + gid + "/files/" + f.id + '" data-name="' + esc(f.name) + '"><b>' + esc(f.name) + "</b><small>" + size(f.size || 0) + "</small></button>"; };

  function picker(id) {
    return '<div class="gv-pick"><input type="file" id="' + id + '" multiple accept="' + ACCEPT + '"><label for="' + id + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12l-8.5 8.5a5 5 0 01-7-7L14 5a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 8"/></svg>Attach files <small>(up to ' + MAXF + ", 10 MB each)</small></label><ul></ul></div>";
  }
  function pickerWire(root) {
    root.querySelectorAll(".gv-pick input").forEach(function (inp) {
      inp.onchange = function () {
        var fs = [].slice.call(inp.files), bad = fs.length > MAXF ? "Attach at most " + MAXF + " files." : "";
        fs.forEach(function (f) { if (f.size > MAXB) bad = "“" + f.name + "” is bigger than 10 MB."; });
        inp.setCustomValidity(bad);
        inp.parentNode.querySelector("ul").innerHTML = fs.map(function (f) { return "<li>" + esc(f.name) + " <small>" + size(f.size) + "</small></li>"; }).join("") + (bad ? '<li class="bad">' + esc(bad) + "</li>" : "");
      };
    });
  }
  function busy(btn, on, label) { btn.disabled = on; if (label) { if (on) { btn.dataset.l = btn.textContent; btn.textContent = label; } else if (btn.dataset.l) btn.textContent = btn.dataset.l; } }

  // the conversation, shared by both views
  function thread(g) {
    return '<ol class="gv-thread">' + g.messages.map(function (m) {
      if (m.role === "system") return '<li class="gv-sys"><span>' + esc(m.text) + " · " + when(m.at) + "</span></li>";
      return '<li class="gv-msg ' + (m.mine ? "me" : "them") + (m.internal ? " internal" : "") + '"><div class="gv-b"><div class="gv-h"><b>' + esc(m.mine ? "You" : m.name) + '</b><span class="gv-role">' + (m.internal ? "Staff-only note" : m.role === "student" ? "Student" : m.role === "faculty" ? "Teacher" : "Admin office") + "</span></div><p>" + esc(m.text) + "</p>" + (m.files.length ? '<div class="gv-files">' + m.files.map(function (f) { return fileBtn(g._id, f); }).join("") + "</div>" : "") + "<time>" + when(m.at) + "</time></div></li>";
    }).join("") + "</ol>";
  }
  function replyForm(g, staff) {
    return '<form class="gv-reply" data-act="reply" novalidate><label class="gv-lab" for="rp-' + g._id + '">' + (staff ? "Reply to the student, or add a staff-only note" : "Add a message") + '</label><textarea id="rp-' + g._id + '" name="text" rows="3" maxlength="3000" required placeholder="' + (staff ? "Write a reply…" : "Add details, or answer the office…") + '"></textarea>' + picker("rf-" + g._id) +
      '<div class="gv-acts">' + (staff ? '<label class="gv-chk"><input type="checkbox" name="internal"> Staff-only note (the student won\'t see it)</label>' : "") + '<button class="btn pri" type="submit">Send</button></div></form>';
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var items = [], cur = null, mode = "list";
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-dl]"); if (b) download(b.dataset.dl, b.dataset.name, b); });

    function drawList() {
      mode = "list"; cur = null;
      var c = { a: 0, r: 0, c: 0 }; items.forEach(function (g) { if (g.status === "Resolved") c.r++; else if (g.status === "Closed") c.c++; else c.a++; });
      box.innerHTML = '<div class="gv-top"><div class="gv-sum"><div><b>' + c.a + '</b><span>Being handled</span></div><div><b>' + c.r + '</b><span>Resolved, waiting for you</span></div><div><b>' + c.c + '</b><span>Closed</span></div></div><button type="button" class="btn pri gv-new" data-go="new">Raise a grievance</button></div>' +
        (items.length ? '<div class="gv-list">' + items.map(function (g) {
          return '<button type="button" class="gv-item" data-open="' + g._id + '"><div class="gv-i1"><span class="gv-code">' + esc(g.code) + '</span><span class="gv-cat">' + esc(g.category) + "</span>" + prio(g.priority) + pill(g.status, g.withdrawn) + '</div><b class="gv-t">' + esc(g.title) + '</b><small>' + (g.assignee ? "With " + esc(g.assignee.name) + " · " : "") + g.messageCount + " message" + (g.messageCount === 1 ? "" : "s") + " · updated " + ago(g.lastActivityAt) + "</small>" + (g.status === "Resolved" ? '<span class="gv-nudge">Is it solved? Close it with a rating, or reopen it.</span>' : "") + "</button>";
        }).join("") + "</div>" : '<div class="gv-empty"><b>No grievances yet.</b><span>If something on campus isn\'t right (classes, exams, fees, facilities, or how someone treats you), raise it here. The admin office reads every one.</span></div>');
    }
    function drawNew() {
      mode = "new";
      options().then(function (o) {
        box.innerHTML = '<button type="button" class="gv-back" data-go="list">← All grievances</button><form class="card gv-form" id="gvNew" novalidate><h3>Raise a grievance</h3><p class="hint">Be specific: what happened, where, when, and who was involved. The office replies here.</p>' +
          '<label class="gv-lab" for="gvCat">Category</label><select id="gvCat" name="category" required><option value="">Choose one…</option>' + o.categories.map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("") + "</select>" +
          '<p class="gv-warn" id="gvRag" hidden>Ragging or harassment cases are treated as urgent. If you are in danger, tell a teacher or security now. You can also call the national anti-ragging helpline, 1800-180-5522.</p>' +
          '<label class="gv-lab" for="gvTitle">Title</label><input id="gvTitle" name="title" maxlength="150" required placeholder="For example: Wi-Fi not working in Lab 3">' +
          '<label class="gv-lab" for="gvDesc">What happened <small id="gvCount">0 / 3000</small></label><textarea id="gvDesc" name="description" rows="6" maxlength="3000" required></textarea>' +
          picker("gvFiles") +
          '<label class="gv-chk"><input type="checkbox" name="anonymous"> Hide my name from teachers</label><p class="hint gv-anon">The admin office always sees who raised it, so they can help you. Teachers working on it will see "Anonymous student".</p>' +
          '<div class="gv-acts"><button class="btn pri" type="submit">Send grievance</button><button class="btn" type="button" data-go="list">Cancel</button></div></form>';
        pickerWire(box);
        var f = box.querySelector("#gvNew");
        f.category.onchange = function () { box.querySelector("#gvRag").hidden = f.category.value !== "Ragging or harassment"; };
        f.description.oninput = function () { box.querySelector("#gvCount").textContent = f.description.value.length + " / 3000"; };
        f.category.focus();
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    function drawOne(g) {
      mode = "one"; cur = g;
      var c = g.can, until = c.reopenUntil ? new Date(c.reopenUntil).toLocaleDateString(undefined, { day: "numeric", month: "long" }) : "";
      box.innerHTML = '<button type="button" class="gv-back" data-go="list">← All grievances</button><article class="card gv-case"><div class="gv-i1"><span class="gv-code">' + esc(g.code) + '</span><span class="gv-cat">' + esc(g.category) + "</span>" + prio(g.priority) + pill(g.status, g.withdrawn) + "</div><h3>" + esc(g.title) + '</h3><p class="gv-meta">Raised ' + when(g.createdAt) + (g.anonymous ? " · your name is hidden from teachers" : "") + (g.assignee ? " · being handled by " + esc(g.assignee.name) : "") + '</p><p class="gv-desc">' + esc(g.description) + "</p>" + (g.files.length ? '<div class="gv-files">' + g.files.map(function (f) { return fileBtn(g._id, f); }).join("") + "</div>" : "") +
        (g.resolution && (g.status === "Resolved" || g.status === "Closed") ? '<div class="gv-resol"><small>Resolution</small><p>' + esc(g.resolution) + "</p></div>" : "") +
        (g.rating ? '<p class="gv-meta">You rated this ' + "★".repeat(g.rating) + "☆".repeat(5 - g.rating) + (g.feedback ? " · “" + esc(g.feedback) + "”" : "") + "</p>" : "") + "</article>" +
        '<h4 class="gv-h4">Conversation</h4>' + thread(g) +
        (c.close ? '<form class="card gv-closef" data-act="close" novalidate><h3>Is the problem solved?</h3><p class="hint">Rate how it was handled to close it' + (c.reopen ? ", or reopen it until " + until + " if it isn't solved." : ".") + '</p><div class="gv-stars" role="radiogroup" aria-label="Rating">' + [1, 2, 3, 4, 5].map(function (n) { return '<label><input type="radio" name="rating" value="' + n + '" required><span aria-hidden="true">★</span><i class="sr">' + n + " star" + (n > 1 ? "s" : "") + "</i></label>"; }).join("") + '</div><textarea name="feedback" rows="2" maxlength="1000" placeholder="Anything to add? (optional)"></textarea><div class="gv-acts"><button class="btn pri" type="submit">Close with this rating</button>' + (c.reopen ? '<button class="btn" type="button" data-go="reopen">It isn\'t solved: reopen</button>' : "") + "</div></form>" : "") +
        '<form class="card gv-reopenf" data-act="reopen" novalidate hidden><h3>Reopen this grievance</h3><p class="hint">Say what is still wrong. You can reopen it only once.</p><textarea name="reason" rows="3" maxlength="3000" required></textarea><div class="gv-acts"><button class="btn pri" type="submit">Reopen</button><button class="btn" type="button" data-go="noreopen">Cancel</button></div></form>' +
        (c.reply ? replyForm(g, false) : "") +
        (c.withdraw ? '<div class="gv-acts gv-wd"><button type="button" class="btn d" data-go="withdraw">Withdraw this grievance</button><small>Only possible until the office starts on it.</small></div>' : "");
      pickerWire(box);
    }
    function open(id) {
      box.innerHTML = '<p class="empty">Opening…</p>';
      return call("GET", "/grievances/" + id).then(function (d) { drawOne(d.item); }, function (e) { toast(e.message, true); drawList(); });
    }
    function after(d) { toast(d.message); return load(true).then(function () { if (d.item) drawOne(d.item); }); }

    box.addEventListener("click", function (e) {
      var o = e.target.closest("[data-open]"), go = e.target.closest("[data-go]");
      if (o) return open(o.dataset.open);
      if (!go) return;
      var k = go.dataset.go;
      if (k === "list") drawList();
      else if (k === "new") drawNew();
      else if (k === "reopen") { box.querySelector(".gv-reopenf").hidden = false; box.querySelector(".gv-reopenf textarea").focus(); }
      else if (k === "noreopen") box.querySelector(".gv-reopenf").hidden = true;
      else if (k === "withdraw") {
        if (!confirm("Withdraw this grievance? It will be closed and the office won't act on it.")) return;
        busy(go, true); call("POST", "/grievances/" + cur._id + "/withdraw").then(after, function (er) { busy(go, false); toast(er.message, true); });
      }
    });
    box.addEventListener("submit", function (e) {
      var f = e.target; e.preventDefault();
      var btn = f.querySelector("[type=submit]");
      if (f.id === "gvNew") {
        var v = function (n) { return f[n].value.trim(); }, inp = f.querySelector("input[type=file]");
        if (!v("category")) { f.category.focus(); return toast("Choose a category.", true); }
        if (v("title").length < 5) { f.title.focus(); return toast("Give it a short title (at least 5 characters).", true); }
        if (v("description").length < 20) { f.description.focus(); return toast("Describe what happened (at least 20 characters).", true); }
        if (!inp.checkValidity()) return toast(inp.validationMessage, true);
        var fd = new FormData(); fd.append("category", v("category")); fd.append("title", v("title")); fd.append("description", v("description")); fd.append("anonymous", f.anonymous.checked);
        [].forEach.call(inp.files, function (x) { fd.append("files", x); });
        busy(btn, true, "Sending…");
        return call("POST", "/grievances", fd).then(after, function (er) { busy(btn, false); toast(er.message, true); });
      }
      var act = f.dataset.act;
      if (act === "reply") {
        var t = f.text.value.trim(), fi = f.querySelector("input[type=file]");
        if (t.length < 2) { f.text.focus(); return toast("Write a message.", true); }
        if (!fi.checkValidity()) return toast(fi.validationMessage, true);
        var m = new FormData(); m.append("text", t); [].forEach.call(fi.files, function (x) { m.append("files", x); });
        busy(btn, true, "Sending…"); call("POST", "/grievances/" + cur._id + "/messages", m).then(after, function (er) { busy(btn, false); toast(er.message, true); });
      } else if (act === "close") {
        var r = f.querySelector("[name=rating]:checked");
        if (!r) return toast("Choose a rating from 1 to 5 stars.", true);
        busy(btn, true); call("POST", "/grievances/" + cur._id + "/close", { rating: Number(r.value), feedback: f.feedback.value.trim() }).then(after, function (er) { busy(btn, false); toast(er.message, true); });
      } else if (act === "reopen") {
        if (f.reason.value.trim().length < 10) { f.reason.focus(); return toast("Say what is still wrong (at least 10 characters).", true); }
        busy(btn, true); call("POST", "/grievances/" + cur._id + "/reopen", { reason: f.reason.value.trim() }).then(after, function (er) { busy(btn, false); toast(er.message, true); });
      }
    });

    // quiet: keep whatever screen is open (used by the dashboard's 30-second refresh)
    function load(quiet) {
      return call("GET", "/grievances/mine").then(function (d) {
        items = d.items; if (onChange) onChange(items);
        if (!quiet || mode === "list") drawList();
        return items;
      }, function (er) { if (!items.length) box.innerHTML = '<div class="empty">' + esc(er.message) + "</div>"; });
    }
    return { load: load, items: function () { return items; }, open: open };
  }

  /* ================================================================ STAFF (admin and teachers) */
  function staff(box, o) {
    o = o || {};
    var admin = !!o.admin, items = [], cur = null, mode = "list", teachers = null, f = { status: "active", category: "", priority: "", q: "" };
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-dl]"); if (b) download(b.dataset.dl, b.dataset.name, b); });

    function stats() {
      if (!admin) return Promise.resolve("");
      return call("GET", "/grievances/stats").then(function (s) {
        var b = s.byStatus;
        return '<div class="gv-tiles">' + [[(b.Open || 0) + (b["In Progress"] || 0), "being handled", (b.Open || 0) + " not started yet"], [s.urgentOpen, "urgent and open", "ragging, harassment or marked urgent"], [s.avgDays == null ? "—" : s.avgDays + " d", "average time to resolve", (b.Resolved || 0) + " resolved · " + (b.Closed || 0) + " closed"], [s.avgRating == null ? "—" : s.avgRating + " ★", "average rating", s.rated + " rated by students"]].map(function (x) { return '<div class="card"><b>' + x[0] + "</b><span>" + x[1] + "</span><small>" + x[2] + "</small></div>"; }).join("") + "</div>";
      }, function () { return ""; });
    }
    function drawList(head) {
      mode = "list"; cur = null;
      var sel = function (k, list, label) { return '<select data-f="' + k + '" aria-label="' + label + '">' + list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (f[k] === x[0] ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select>"; };
      box.innerHTML = (head || "") + (admin || items.length ? '<div class="gv-bar">' + (admin ? '<input type="search" data-f="q" placeholder="Search number, title, student" aria-label="Search grievances" value="' + esc(f.q) + '">' : "") + sel("status", [["active", "Being handled"], ["Open", "Not started"], ["In Progress", "In progress"], ["Resolved", "Resolved"], ["Closed", "Closed"], ["", "All"]], "Status") +
        (opts ? sel("category", [["", "All categories"]].concat(opts.categories.map(function (c) { return [c, c]; })), "Category") + sel("priority", [["", "Any priority"]].concat(opts.priorities.map(function (c) { return [c, c]; })), "Priority") : "") + "</div>" : "") +
        (items.length ? '<div class="gv-list">' + items.map(function (g) {
          var waited = g.status === "Open" || g.status === "In Progress" ? Math.floor((Date.now() - new Date(g.createdAt)) / 864e5) : null;
          return '<button type="button" class="gv-item' + (g.priority === "Urgent" && waited !== null ? " urgent" : "") + '" data-open="' + g._id + '"><div class="gv-i1"><span class="gv-code">' + esc(g.code) + '</span><span class="gv-cat">' + esc(g.category) + "</span>" + prio(g.priority) + pill(g.status, g.withdrawn) + '</div><b class="gv-t">' + esc(g.title) + "</b><small>" + esc(g.student.name) + (g.student.studentId ? " (" + esc(g.student.studentId) + ")" : "") + (admin ? " · " + (g.assignee ? "with " + esc(g.assignee.name) : "not assigned") : "") + " · updated " + ago(g.lastActivityAt) + (waited !== null ? ' · <span class="' + (waited >= 7 ? "gv-late" : "") + '">open ' + waited + " day" + (waited === 1 ? "" : "s") + "</span>" : "") + "</small></button>";
        }).join("") + "</div>" : '<div class="gv-empty"><b>' + (admin ? "No grievances match." : "Nothing assigned to you.") + "</b><span>" + (admin ? "Try another filter." : "When the admin office gives you a student's grievance, it shows up here.") + "</span></div>");
    }
    function drawOne(g) {
      mode = "one"; cur = g;
      var s = g.student, active = g.status === "Open" || g.status === "In Progress";
      var who = '<dl class="gv-who"><div><dt>Student</dt><dd>' + esc(s.name) + "</dd></div>" + (s.studentId ? "<div><dt>Student ID</dt><dd>" + esc(s.studentId) + "</dd></div>" : "") + (s.course ? "<div><dt>Class</dt><dd>" + esc(s.course) + (s.semester ? ", semester " + s.semester : "") + "</dd></div>" : "") + (s.email ? "<div><dt>E-mail</dt><dd>" + esc(s.email) + "</dd></div>" : "") + (s.phone ? "<div><dt>Phone</dt><dd>" + esc(s.phone) + "</dd></div>" : "") + "</dl>";
      var manage = !active ? "" : '<form class="card gv-manage" data-act="manage" novalidate><h3>' + (admin ? "Handle this case" : "Your part") + '</h3><div class="gv-grid">' +
        (admin ? '<label>Assigned teacher<select name="assignedTo"><option value="">Not assigned (admin office)</option>' + (teachers || []).map(function (t) { return '<option value="' + t.user + '"' + (g.assignee && String(g.assignee.id) === String(t.user) ? " selected" : "") + ">" + esc(t.name + (t.department ? " · " + t.department : "")) + "</option>"; }).join("") + "</select></label>" +
          '<label>Priority<select name="priority">' + opts.priorities.map(function (p) { return "<option" + (p === g.priority ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></label>" : "") +
        '<label>Status<select name="status">' + (admin ? ["Open", "In Progress", "Resolved"] : ["In Progress", "Resolved"]).map(function (p) { return "<option" + (p === g.status ? " selected" : "") + ">" + p + "</option>"; }).join("") + "</select></label></div>" +
        '<label class="gv-resolve" hidden>What was done to resolve it (the student sees this)<textarea name="resolution" rows="3" maxlength="3000"></textarea></label><div class="gv-acts"><button class="btn pri" type="submit">Save</button></div></form>';
      box.innerHTML = '<button type="button" class="gv-back" data-go="list">← All grievances</button><div class="gv-two"><div><article class="card gv-case"><div class="gv-i1"><span class="gv-code">' + esc(g.code) + '</span><span class="gv-cat">' + esc(g.category) + "</span>" + prio(g.priority) + pill(g.status, g.withdrawn) + "</div><h3>" + esc(g.title) + '</h3><p class="gv-meta">Raised ' + when(g.createdAt) + (g.anonymous ? " · asked to stay anonymous" + (admin ? " (teachers don't see the name)" : "") : "") + (g.reopened ? " · reopened by the student" : "") + '</p><p class="gv-desc">' + esc(g.description) + "</p>" + (g.files.length ? '<div class="gv-files">' + g.files.map(function (x) { return fileBtn(g._id, x); }).join("") + "</div>" : "") + (g.resolution ? '<div class="gv-resol"><small>Resolution</small><p>' + esc(g.resolution) + "</p></div>" : "") + (g.rating ? '<p class="gv-meta">Student rated it ' + "★".repeat(g.rating) + "☆".repeat(5 - g.rating) + (g.feedback ? " · “" + esc(g.feedback) + "”" : "") + "</p>" : "") + '</article><h4 class="gv-h4">Conversation</h4>' + thread(g) + (g.status !== "Closed" ? replyForm(g, true) : "") + "</div>" +
        '<aside><div class="card">' + who + "</div>" + manage + "</aside></div>";
      pickerWire(box);
      var m = box.querySelector(".gv-manage");
      if (m) { var sync = function () { box.querySelector(".gv-resolve").hidden = m.status.value !== "Resolved" || g.status === "Resolved"; }; m.status.onchange = sync; sync(); }
    }
    function open(id) {
      box.innerHTML = '<p class="empty">Opening…</p>';
      var need = admin && !teachers ? call("GET", "/grievances/assignees").then(function (d) { teachers = d.items; }) : Promise.resolve();
      return Promise.all([options(), need, call("GET", "/grievances/" + id)]).then(function (r) { drawOne(r[2].item); }, function (e) { toast(e.message, true); load(); });
    }
    function after(d) { toast(d.message); if (o.onChange) refreshCount(); if (d.item) drawOne(d.item); }
    function refreshCount() { call("GET", "/grievances?status=active").then(function (d) { if (o.onChange) o.onChange(d.items); }, function () {}); }

    box.addEventListener("click", function (e) {
      var op = e.target.closest("[data-open]"), go = e.target.closest("[data-go]");
      if (op) open(op.dataset.open); else if (go && go.dataset.go === "list") load();
    });
    var typing;
    box.addEventListener("input", function (e) { var k = e.target.dataset && e.target.dataset.f; if (k !== "q") return; f.q = e.target.value; clearTimeout(typing); typing = setTimeout(function () { load().then(function () { var n = box.querySelector('[data-f="q"]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 350); });
    box.addEventListener("change", function (e) { var k = e.target.dataset && e.target.dataset.f; if (k && k !== "q") { f[k] = e.target.value; load(); } });
    box.addEventListener("submit", function (e) {
      var fm = e.target, btn = fm.querySelector("[type=submit]"); e.preventDefault();
      if (fm.dataset.act === "reply") {
        var t = fm.text.value.trim(), fi = fm.querySelector("input[type=file]");
        if (t.length < 2) { fm.text.focus(); return toast("Write a message.", true); }
        if (!fi.checkValidity()) return toast(fi.validationMessage, true);
        var d = new FormData(); d.append("text", t); d.append("internal", fm.internal.checked); [].forEach.call(fi.files, function (x) { d.append("files", x); });
        busy(btn, true, "Sending…"); call("POST", "/grievances/" + cur._id + "/messages", d).then(after, function (er) { busy(btn, false); toast(er.message, true); });
      } else if (fm.dataset.act === "manage") {
        var b = { status: fm.status.value };
        if (admin) { b.priority = fm.priority.value; b.assignedTo = fm.assignedTo.value; }
        if (b.status === "Resolved" && cur.status !== "Resolved") { b.resolution = fm.resolution.value.trim(); if (b.resolution.length < 10) { fm.resolution.focus(); return toast("Write what was done to resolve it (at least 10 characters).", true); } }
        var same = b.status === cur.status && (!admin || (b.priority === cur.priority && String(b.assignedTo || "") === String(cur.assignee ? cur.assignee.id : "")));
        if (same) return toast("Nothing has changed.", true);
        busy(btn, true); call("PATCH", "/grievances/" + cur._id, b).then(function (d) { busy(btn, false); after(d); }, function (er) { busy(btn, false); toast(er.message, true); });
      }
    });

    function load() {
      var q = Object.keys(f).filter(function (k) { return f[k]; }).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
      return Promise.all([options(), call("GET", "/grievances" + (q ? "?" + q : "")), stats()]).then(function (r) {
        items = r[1].items; drawList(r[2]);
        if (o.onChange && f.status === "active" && !f.category && !f.priority && !f.q) o.onChange(items);
      }, function (er) { box.innerHTML = '<div class="empty">' + esc(er.message) + "</div>"; });
    }
    return { load: load, open: open, mode: function () { return mode; } };
  }

  return { student: student, staff: staff };
})();
