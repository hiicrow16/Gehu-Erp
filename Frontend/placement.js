/* Placement, shared by the student dashboard and the admin panel (styles: placement.css).
   PLC.student(box, onChange)  drives the student can apply to, apply with an optional CV, follow the status
   PLC.admin(box, onChange)    post and edit drives, shortlist applicants, announce results, export CSV
   Eligibility (course, semester, attendance) and deadlines are checked by the server; the page only explains them. */
var PLC = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tok = function () { return { Authorization: "Bearer " + localStorage.getItem("token") }; };
  function call(method, path, body) {
    var o = { method: method, headers: tok() };
    if (body instanceof FormData) o.body = body;
    else if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again.");
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  function download(path, name) {
    return fetch(API + path, { headers: tok() }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.message || "Couldn't download it."); });
      return r.blob().then(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); });
    });
  }
  function toast(t, bad) {
    var el = document.getElementById("plToast");
    if (!el) { el = document.createElement("div"); el.id = "plToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var d = function (x) { return new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
  var iso = function (x) { return x ? new Date(x).toISOString().slice(0, 10) : ""; };
  var left = function (x) { var n = Math.ceil((new Date(x).getTime() + 864e5 - Date.now()) / 864e5); return n <= 0 ? "closes today" : n === 1 ? "1 day left" : n + " days left"; };
  var SC = { Applied: "open", Shortlisted: "info", Selected: "ok", "Not selected": "bad", Withdrawn: "off" };
  var pill = function (s) { return '<span class="pl-st ' + (SC[s] || "off") + '">' + esc(s) + "</span>"; };
  function who(dr) {
    var p = [];
    p.push(dr.courses.length ? dr.courses.map(function (c) { return c.name; }).join(", ") : "All courses");
    if (dr.semesters.length) p.push("semester " + dr.semesters.join(", "));
    if (dr.minAttendance) p.push(dr.minAttendance + "%+ attendance");
    return p.join(" · ");
  }
  function head(dr) {
    return '<div class="pl-top"><div><div class="pl-co">' + esc(dr.company) + '</div><div class="pl-role">' + esc(dr.role) + ' <span class="pl-kind">' + esc(dr.kind) + "</span></div></div>" +
      (dr.package ? '<div class="pl-pay">' + esc(dr.package) + "</div>" : "") + '</div><div class="pl-meta">' +
      (dr.location ? "<span>📍 " + esc(dr.location) + "</span>" : "") + "<span>Apply by " + d(dr.deadline) + (dr.open ? " (" + left(dr.deadline) + ")" : "") + "</span>" + (dr.driveDate ? "<span>Drive on " + d(dr.driveDate) + "</span>" : "") + "<span>For: " + esc(who(dr)) + "</span></div>";
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var items = [], att = null, tab = "open";
    function draw() {
      var open = items.filter(function (x) { return x.open && !x.mine; }), mine = items.filter(function (x) { return x.mine; });
      var list = tab === "open" ? open : mine;
      box.innerHTML = '<div class="pl-tabs" role="tablist"><button type="button" role="tab" data-tab="open" aria-selected="' + (tab === "open") + '">Open drives <b>' + open.length + '</b></button><button type="button" role="tab" data-tab="mine" aria-selected="' + (tab === "mine") + '">My applications <b>' + mine.length + "</b></button></div>" +
        '<p class="pl-att">Your attendance on record: <b>' + (att === null ? "none yet" : att + "%") + "</b>. Some drives ask for a minimum.</p>" +
        (list.length ? '<div class="pl-list">' + list.map(function (dr) {
          var m = dr.mine, act = "";
          if (m) {
            act = '<div class="pl-mine">' + pill(m.status) + "<small>Applied " + d(m.appliedAt) + (m.resume ? " · CV: " + esc(m.resume) : "") + "</small>" + (m.note ? '<p class="pl-note">Placement office: ' + esc(m.note) + "</p>" : "") +
              (m.status === "Applied" && dr.open ? '<button type="button" class="btn sm" data-withdraw="' + dr._id + '">Withdraw</button>' : "") +
              (m.status === "Withdrawn" && dr.open && dr.eligible ? '<button type="button" class="btn pri sm" data-again="' + dr._id + '">Apply again</button>' : "") + "</div>";
          } else if (!dr.eligible) act = '<p class="pl-why">' + esc(dr.why) + "</p>";
          else act = '<button type="button" class="btn pri sm" data-again="' + dr._id + '">Apply</button>';
          return '<article class="pl-card" data-id="' + dr._id + '">' + head(dr) + (dr.description ? '<details class="pl-desc"><summary>About the role</summary><p>' + esc(dr.description).replace(/\n/g, "<br>") + "</p></details>" : "") + '<div class="pl-act">' + act + "</div></article>";
        }).join("") + "</div>" : '<div class="pl-empty">' + (tab === "open" ? "No drives are open for you right now. New ones show up here." : "You haven't applied to any drive yet.") + "</div>");
    }
    function load() {
      return call("GET", "/placement/drives").then(function (r) { items = r.items; att = r.attendance; if (onChange) onChange(items); draw(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    function applyForm(card, idv) {
      var a = card.querySelector(".pl-act");
      a.innerHTML = '<form class="pl-apply" novalidate><label>CV (optional, PDF or Word, up to 10 MB)<input type="file" name="resume" accept=".pdf,.doc,.docx"></label><div class="pl-row"><button class="btn pri sm" type="submit">Send application</button><button class="btn sm" type="button" data-back>Cancel</button></div></form>';
      var f = a.querySelector("form");
      f.addEventListener("submit", function (e) {
        e.preventDefault(); var file = f.resume.files[0], btn = f.querySelector("[type=submit]");
        if (file && !/\.(pdf|docx?)$/i.test(file.name)) return toast("Attach the CV as a PDF or Word file.", true);
        if (file && file.size > 10 * 1024 * 1024) return toast("The CV can be at most 10 MB.", true);
        var fd = new FormData(); if (file) fd.append("resume", file);
        btn.disabled = true; btn.textContent = "Sending…";
        call("POST", "/placement/drives/" + idv + "/apply", fd).then(function (r) { toast(r.message); tab = "mine"; load(); }, function (er) { btn.disabled = false; btn.textContent = "Send application"; toast(er.message, true); });
      });
    }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; draw(); return; }
      if (b.hasAttribute("data-back")) { draw(); return; }
      if (b.dataset.again) return applyForm(b.closest(".pl-card"), b.dataset.again);
      if (b.dataset.withdraw) {
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to withdraw"; return; }
        b.disabled = true; call("POST", "/placement/drives/" + b.dataset.withdraw + "/withdraw").then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); });
      }
    });
    return { load: load };
  }

  /* ================================================================ ADMIN */
  function admin(box, onChange) {
    var drives = [], placed = 0, courses = null, view = null; // view: {drive, items} when looking at applicants
    function form(dr) {
      dr = dr || { courses: [], semesters: [] };
      var has = function (c) { return dr.courses.some(function (x) { return String(x._id) === String(c._id); }); };
      return '<form class="card pl-form" id="plForm" data-id="' + (dr._id || "") + '" novalidate><h3>' + (dr._id ? "Edit drive" : "Post a drive") + '</h3><div class="pl-grid">' +
        '<label>Company<input name="company" maxlength="120" value="' + esc(dr.company) + '"></label><label>Role<input name="role" maxlength="120" value="' + esc(dr.role) + '"></label>' +
        '<label>Type<select name="kind"><option' + (dr.kind === "Internship" ? "" : " selected") + '>Full-time</option><option' + (dr.kind === "Internship" ? " selected" : "") + ">Internship</option></select></label>" +
        '<label>Package or stipend<input name="package" maxlength="60" placeholder="As the company states it, like ₹4.5 LPA" value="' + esc(dr.package) + '"></label>' +
        '<label>Location<input name="location" maxlength="120" value="' + esc(dr.location) + '"></label><label>Minimum attendance %<input name="minAttendance" type="number" min="0" max="100" value="' + esc(dr.minAttendance || "") + '" placeholder="None"></label>' +
        '<label>Last date to apply<input name="deadline" type="date" value="' + iso(dr.deadline) + '"></label><label>Drive date (optional)<input name="driveDate" type="date" value="' + iso(dr.driveDate) + '"></label>' +
        '<fieldset class="wide"><legend>Courses (none ticked means all)</legend><div class="pl-chips">' + courses.map(function (c) { return '<label><input type="checkbox" name="courses" value="' + c._id + '"' + (has(c) ? " checked" : "") + "> " + esc(c.name) + "</label>"; }).join("") + "</div></fieldset>" +
        '<fieldset class="wide"><legend>Semesters (none ticked means all)</legend><div class="pl-chips">' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return '<label><input type="checkbox" name="semesters" value="' + n + '"' + (dr.semesters.indexOf(n) > -1 ? " checked" : "") + "> " + n + "</label>"; }).join("") + "</div></fieldset>" +
        '<label class="wide">About the role<textarea name="description" rows="4" maxlength="4000">' + esc(dr.description) + '</textarea></label></div><div class="pl-row"><button class="btn pri" type="submit">' + (dr._id ? "Save" : "Post drive") + '</button><button class="btn" type="button" data-cancelform>Cancel</button></div></form>';
    }
    function drawList() {
      box.innerHTML = '<div class="pl-bar"><div class="pl-stat"><b>' + drives.filter(function (x) { return x.open; }).length + "</b> open drives · <b>" + placed + '</b> students selected so far</div><button type="button" class="btn pri" data-new>Post a drive</button></div><div id="plFormBox"></div>' +
        (drives.length ? '<div class="pl-list">' + drives.map(function (dr) {
          var c = dr.counts || {};
          return '<article class="pl-card">' + head(dr) + '<div class="pl-counts"><span>' + (c.total || 0) + " applied</span><span>" + (c.Shortlisted || 0) + " shortlisted</span><span>" + (c.Selected || 0) + " selected</span>" + (dr.open ? '<span class="pl-st ok">Open</span>' : '<span class="pl-st off">Closed</span>') + (dr.resultsOut ? '<span class="pl-st info">Results out</span>' : "") + '</div><div class="pl-row">' +
            '<button type="button" class="btn pri sm" data-apps="' + dr._id + '">Applicants</button><button type="button" class="btn sm" data-edit="' + dr._id + '">Edit</button>' +
            '<button type="button" class="btn sm" data-state="' + dr._id + '" data-key="closed" data-val="' + !dr.closed + '">' + (dr.closed ? "Reopen" : "Close applications") + "</button>" +
            '<button type="button" class="btn sm" data-state="' + dr._id + '" data-key="resultsOut" data-val="' + !dr.resultsOut + '">' + (dr.resultsOut ? "Hide results" : "Announce results") + "</button>" +
            (c.total ? "" : '<button type="button" class="btn d sm" data-del="' + dr._id + '">Remove</button>') + "</div></article>";
        }).join("") + "</div>" : '<div class="pl-empty">No drives yet. Post the first one.</div>');
    }
    function drawApps() {
      var dr = view.drive, it = view.items;
      box.innerHTML = '<div class="pl-bar"><button type="button" class="btn sm" data-backlist>← All drives</button><button type="button" class="btn sm" data-csv="' + dr._id + '">Download CSV</button></div><article class="pl-card">' + head(dr) + "</article>" +
        (it.length ? '<form class="pl-mark" id="plMark" novalidate><label><input type="checkbox" data-all> Select all</label><select name="status" aria-label="New status"><option value="">Mark selected as…</option><option>Shortlisted</option><option>Selected</option><option>Not selected</option><option>Applied</option></select><input name="note" maxlength="500" placeholder="Message to them (optional), like the interview time"><button class="btn pri sm" type="submit">Apply</button></form>' +
          '<div class="pl-table" role="table">' + it.map(function (a) {
            var s = a.student;
            return '<label class="pl-app" role="row"><input type="checkbox" value="' + a._id + '" aria-label="Select ' + esc(s.name) + '"><div><b>' + esc(s.name) + "</b><small>" + esc([s.studentId, s.course, s.semester && "sem " + s.semester].filter(Boolean).join(" · ")) + "</small><small>" + esc([s.email, s.phone].filter(Boolean).join(" · ")) + "</small>" + (a.note ? '<small class="pl-note">“' + esc(a.note) + "”</small>" : "") + '</div><div class="pl-appr">' + pill(a.status) + "<small>" + (a.attendance == null ? "no attendance" : a.attendance + "% attendance") + "</small>" + (a.resume ? '<button type="button" class="btn sm" data-cv="' + a._id + '" data-name="' + esc(a.resume.name) + '">CV</button>' : "<small>No CV</small>") + "</div></label>";
          }).join("") + "</div>" : '<div class="pl-empty">No one has applied yet.</div>');
    }
    function load() {
      return Promise.all([courses ? null : call("GET", "/courses").then(function (r) { courses = r.courses; }), call("GET", "/placement/admin/drives").then(function (r) { drives = r.items; placed = r.placed; })]).then(function () {
        if (onChange) onChange(drives.filter(function (x) { return x.open; }).length);
        if (view) return openApps(view.drive._id); drawList();
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    function openApps(idv) { return call("GET", "/placement/admin/drives/" + idv + "/applicants").then(function (r) { view = { drive: r.drive, items: r.items }; drawApps(); }, function (e) { toast(e.message, true); }); }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"), t = e.target;
      if (t.matches("[data-all]")) { box.querySelectorAll(".pl-app input").forEach(function (c) { c.checked = t.checked; }); return; }
      if (!b) return;
      if (b.hasAttribute("data-new")) { box.querySelector("#plFormBox").innerHTML = form(); box.querySelector("#plForm [name=company]").focus(); return; }
      if (b.hasAttribute("data-cancelform")) { box.querySelector("#plFormBox").innerHTML = ""; return; }
      if (b.dataset.edit) { var dr = drives.find(function (x) { return x._id === b.dataset.edit; }); box.querySelector("#plFormBox").innerHTML = form(dr); box.querySelector("#plForm").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      if (b.dataset.apps) return openApps(b.dataset.apps);
      if (b.hasAttribute("data-backlist")) { view = null; load(); return; }
      if (b.dataset.csv) { e.preventDefault(); download("/placement/admin/drives/" + b.dataset.csv + "/export.csv", "applicants-" + view.drive.company.replace(/\W+/g, "_") + ".csv").catch(function (er) { toast(er.message, true); }); return; }
      if (b.dataset.cv) { e.preventDefault(); download("/placement/admin/applications/" + b.dataset.cv + "/resume", b.dataset.name).catch(function (er) { toast(er.message, true); }); return; }
      if (b.dataset.state) { var body = {}; body[b.dataset.key] = b.dataset.val === "true"; b.disabled = true; call("POST", "/placement/admin/drives/" + b.dataset.state + "/state", body).then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); }); return; }
      if (b.dataset.del) {
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to remove"; return; }
        b.disabled = true; call("DELETE", "/placement/admin/drives/" + b.dataset.del).then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); });
      }
    });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector("[type=submit]");
      if (f.id === "plMark") {
        var ids = [].map.call(box.querySelectorAll(".pl-app input:checked"), function (c) { return c.value; });
        if (!ids.length) return toast("Tick the applicants first.", true);
        if (!f.status.value) { f.status.focus(); return toast("Choose what to mark them as.", true); }
        btn.disabled = true;
        call("PATCH", "/placement/admin/applications", { ids: ids, status: f.status.value, note: f.note.value.trim() || undefined }).then(function (r) { toast(r.message); openApps(view.drive._id); }, function (er) { btn.disabled = false; toast(er.message, true); });
        return;
      }
      var g = function (n) { return [].map.call(f.querySelectorAll("[name=" + n + "]:checked"), function (c) { return c.value; }); };
      var body = { company: f.company.value.trim(), role: f.role.value.trim(), kind: f.kind.value, package: f.package.value.trim(), location: f.location.value.trim(), minAttendance: f.minAttendance.value, deadline: f.deadline.value, driveDate: f.driveDate.value, courses: g("courses"), semesters: g("semesters").map(Number), description: f.description.value };
      if (body.company.length < 2) { f.company.focus(); return toast("Enter the company name.", true); }
      if (body.role.length < 2) { f.role.focus(); return toast("Enter the role.", true); }
      if (!body.deadline) { f.deadline.focus(); return toast("Choose the last date to apply.", true); }
      btn.disabled = true;
      call(f.dataset.id ? "PUT" : "POST", "/placement/admin/drives" + (f.dataset.id ? "/" + f.dataset.id : ""), body).then(function (r) { toast(r.message); load(); }, function (er) { btn.disabled = false; toast(er.message, true); });
    });
    return { load: load };
  }

  return { student: student, admin: admin };
})();
