/* Course materials, shared by the student dashboard, faculty dashboard and admin panel (styles: materials.css).
   MAT.student(box, onChange)  the class's notes, slides and links by subject and unit, with search
   MAT.staff(box, onChange)    teachers (their own subjects) and admin (all) share, edit and remove materials
   Who may see or change what is checked by the server (routes/materials.js). */
var MAT = (function () {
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
  function download(mid, f) {
    return fetch(API + "/materials/" + mid + "/files/" + f.id, { headers: tok() }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (d) { throw new Error(d.message || "Couldn't download it."); });
      return r.blob().then(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = f.name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); });
    });
  }
  function toast(t, bad) {
    var el = document.getElementById("mtToast");
    if (!el) { el = document.createElement("div"); el.id = "mtToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var size = function (n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; };
  var d = function (x) { return new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
  var isNew = function (m) { return Date.now() - new Date(m.createdAt) < 7 * 864e5; };
  var ICON = { Notes: "📝", Slides: "📊", "Lab manual": "🧪", "Question bank": "❓", Reference: "📚", "Video link": "🎬", Other: "📎" };
  function item(m, staff) {
    return '<article class="mt-item" data-id="' + m._id + '"><div class="mt-ic" aria-hidden="true">' + (ICON[m.kind] || "📎") + '</div><div class="mt-body"><div class="mt-t"><b>' + esc(m.title) + "</b>" + (m.pinned ? '<span class="mt-tag pin">Pinned</span>' : "") + (isNew(m) ? '<span class="mt-tag new">New</span>' : "") + '<span class="mt-tag">' + esc(m.kind) + "</span></div>" +
      "<small>" + (staff ? esc((m.subject && m.subject.name) || "") + " · " : "") + (m.unit ? esc(m.unit) + " · " : "") + esc(m.byName) + " · " + d(m.createdAt) + (staff ? " · " + m.downloads + " download" + (m.downloads === 1 ? "" : "s") : "") + "</small>" +
      (m.description ? '<p class="mt-desc">' + esc(m.description).replace(/\n/g, "<br>") + "</p>" : "") +
      '<div class="mt-files">' + m.files.map(function (f) { return '<button type="button" class="mt-file" data-file="' + f.id + '">⬇ ' + esc(f.name) + " <span>" + size(f.size) + "</span></button>"; }).join("") +
      (m.link ? '<a class="mt-file" href="' + esc(m.link) + '" target="_blank" rel="noopener noreferrer">↗ Open link <span>' + esc(m.link.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</span></a>" : "") + "</div>" +
      (staff ? '<div class="mt-acts"><button type="button" class="btn sm" data-edit="' + m._id + '">Edit</button><button type="button" class="btn d sm" data-del="' + m._id + '">Remove</button></div>' : "") + "</div></article>";
  }
  function bindFiles(box, list) {
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-file]"); if (!b) return;
      var m = list().find(function (x) { return x._id === b.closest(".mt-item").dataset.id; }), f = m && m.files.find(function (x) { return String(x.id) === b.dataset.file; });
      if (!f) return;
      b.disabled = true; download(m._id, f).catch(function (er) { toast(er.message, true); }).then(function () { b.disabled = false; });
    });
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var subjects = [], items = [], pick = "", q = "";
    function draw() {
      var term = q.toLowerCase();
      var list = items.filter(function (m) { return (!pick || m.subject._id === pick) && (!term || (m.title + " " + m.description + " " + m.unit + " " + m.kind + " " + m.files.map(function (f) { return f.name; }).join(" ")).toLowerCase().indexOf(term) > -1); });
      var count = function (sid) { return items.filter(function (m) { return m.subject._id === sid; }).length; };
      var html = '<div class="mt-bar"><input type="search" data-q placeholder="Search notes, slides, units…" aria-label="Search materials" value="' + esc(q) + '"></div>' +
        '<div class="mt-chips" role="group" aria-label="Subject"><button type="button" data-sub="" aria-pressed="' + !pick + '">All <b>' + items.length + "</b></button>" + subjects.map(function (s) { return '<button type="button" data-sub="' + s._id + '" aria-pressed="' + (pick === s._id) + '">' + esc(s.name) + " <b>" + count(s._id) + "</b></button>"; }).join("") + "</div>";
      if (!items.length) html += '<div class="mt-empty">' + (subjects.length ? "Your teachers haven't shared any material yet. It shows up here when they do." : "No subjects are set up for your class yet.") + "</div>";
      else if (!list.length) html += '<div class="mt-empty">Nothing matches.</div>';
      else {
        subjects.filter(function (s) { return list.some(function (m) { return m.subject._id === s._id; }); }).forEach(function (s) {
          var mine = list.filter(function (m) { return m.subject._id === s._id; }), units = [];
          mine.forEach(function (m) { if (units.indexOf(m.unit) < 0) units.push(m.unit); });
          units.sort(function (a, b) { return !a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true }); });
          html += '<section class="mt-sub"><h3>' + esc(s.name) + " <small>" + esc(s.code) + "</small></h3>" + units.map(function (u) {
            return (units.length > 1 || u ? '<h4>' + esc(u || "General") + "</h4>" : "") + '<div class="mt-list">' + mine.filter(function (m) { return m.unit === u; }).map(function (m) { return item(m); }).join("") + "</div>";
          }).join("") + "</section>";
        });
      }
      box.innerHTML = html;
    }
    function load() {
      return call("GET", "/materials/mine").then(function (r) { subjects = r.subjects; items = r.items; if (onChange) onChange(items); draw(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    var typing;
    box.addEventListener("input", function (e) { if (!e.target.hasAttribute("data-q")) return; q = e.target.value; clearTimeout(typing); typing = setTimeout(function () { draw(); var n = box.querySelector("[data-q]"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200); });
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-sub]"); if (b) { pick = b.dataset.sub; draw(); } });
    bindFiles(box, function () { return items; });
    return { load: load };
  }

  /* ================================================================ STAFF */
  function staff(box, onChange) {
    var opt = null, items = [], filter = "";
    function form(m) {
      m = m || { files: [] };
      return '<form class="card mt-form" id="mtForm" data-id="' + (m._id || "") + '" novalidate><h3>' + (m._id ? "Edit material" : "Share material") + '</h3><div class="mt-grid">' +
        (m._id ? "" : '<label>Subject<select name="subject"><option value="">Choose…</option>' + opt.subjects.map(function (s) { return '<option value="' + s._id + '"' + (filter === s._id ? " selected" : "") + ">" + esc(s.name + " · " + (s.course || "") + " sem " + s.semester) + "</option>"; }).join("") + "</select></label>") +
        '<label>Title<input name="title" maxlength="150" value="' + esc(m.title) + '" placeholder="Unit 2 notes: normalisation"></label>' +
        '<label>Type<select name="kind">' + opt.kinds.map(function (k) { return "<option" + (m.kind === k ? " selected" : "") + ">" + esc(k) + "</option>"; }).join("") + "</select></label>" +
        '<label>Unit (optional)<input name="unit" maxlength="40" value="' + esc(m.unit) + '" placeholder="Unit 2"></label>' +
        '<label class="wide">Link (optional)<input name="link" type="url" maxlength="500" value="' + esc(m.link) + '" placeholder="https://…"></label>' +
        '<label class="wide">Description (optional)<textarea name="description" rows="3" maxlength="2000">' + esc(m.description) + "</textarea></label>" +
        (m.files.length ? '<fieldset class="wide"><legend>Files now (tick to remove)</legend>' + m.files.map(function (f) { return '<label class="mt-chk"><input type="checkbox" name="removeFiles" value="' + f.id + '"> ' + esc(f.name) + " (" + size(f.size) + ")</label>"; }).join("") + "</fieldset>" : "") +
        '<label class="wide">' + (m._id ? "Add files" : "Files") + " (up to " + opt.limits.files + ", " + opt.limits.mb + " MB each: " + esc(opt.limits.allowed) + ')<input type="file" name="files" multiple></label>' +
        '<label class="mt-chk wide"><input type="checkbox" name="pinned"' + (m.pinned ? " checked" : "") + "> Pin it to the top for the class</label></div>" +
        '<div class="mt-acts"><button class="btn pri" type="submit">' + (m._id ? "Save" : "Share with the class") + '</button><button class="btn" type="button" data-cancel>Cancel</button></div></form>';
    }
    function draw() {
      var list = items.filter(function (m) { return !filter || m.subject._id === filter; });
      box.innerHTML = '<div class="mt-bar"><select data-filter aria-label="Subject"><option value="">All my subjects</option>' + opt.subjects.map(function (s) { return '<option value="' + s._id + '"' + (filter === s._id ? " selected" : "") + ">" + esc(s.name + " · " + (s.course || "") + " sem " + s.semester) + "</option>"; }).join("") + '</select><button type="button" class="btn pri" data-new' + (opt.subjects.length ? "" : " disabled") + '>Share material</button></div><div id="mtFormBox"></div>' +
        (!opt.subjects.length ? '<div class="mt-empty">You have no subjects assigned yet. The admin office assigns them.</div>' : list.length ? '<div class="mt-list">' + list.map(function (m) { return item(m, true); }).join("") + "</div>" : '<div class="mt-empty">Nothing shared yet. Share notes, slides or a link with your class.</div>');
    }
    function load() {
      return Promise.all([opt ? null : call("GET", "/materials/options").then(function (r) { opt = r; }), call("GET", "/materials").then(function (r) { items = r.items; })]).then(function () { if (onChange) onChange(items); draw(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    box.addEventListener("change", function (e) { if (e.target.hasAttribute("data-filter")) { filter = e.target.value; draw(); } });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-new")) { box.querySelector("#mtFormBox").innerHTML = form(); box.querySelector("#mtForm [name=title]").focus(); return; }
      if (b.hasAttribute("data-cancel")) { box.querySelector("#mtFormBox").innerHTML = ""; return; }
      if (b.dataset.edit) { box.querySelector("#mtFormBox").innerHTML = form(items.find(function (x) { return x._id === b.dataset.edit; })); box.querySelector("#mtForm").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      if (b.dataset.del) {
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to remove"; return; }
        b.disabled = true; call("DELETE", "/materials/" + b.dataset.del).then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); });
      }
    });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector("[type=submit]"), editing = !!f.dataset.id;
      if (!editing && !f.subject.value) { f.subject.focus(); return toast("Choose the subject.", true); }
      if (f.title.value.trim().length < 3) { f.title.focus(); return toast("Give it a title, like “Unit 2 notes: normalisation”.", true); }
      var fl = f.files.files, keep = editing ? items.find(function (x) { return x._id === f.dataset.id; }).files.length - f.querySelectorAll("[name=removeFiles]:checked").length : 0;
      if (!fl.length && !keep && !f.link.value.trim()) return toast("Attach a file or add a link.", true);
      if (f.link.value.trim() && !/^https?:\/\//i.test(f.link.value.trim())) { f.link.focus(); return toast("The link must start with https://", true); }
      if (fl.length + keep > opt.limits.files) return toast("At most " + opt.limits.files + " files.", true);
      for (var i = 0; i < fl.length; i++) if (fl[i].size > opt.limits.mb * 1048576) return toast("“" + fl[i].name + "” is over " + opt.limits.mb + " MB.", true);
      var fd = new FormData();
      ["title", "kind", "unit", "link", "description"].forEach(function (n) { fd.append(n, f[n].value.trim()); });
      if (!editing) fd.append("subject", f.subject.value);
      fd.append("pinned", f.pinned.checked);
      f.querySelectorAll("[name=removeFiles]:checked").forEach(function (c) { fd.append("removeFiles", c.value); });
      for (var k = 0; k < fl.length; k++) fd.append("files", fl[k]);
      btn.disabled = true; btn.textContent = "Uploading…";
      call(editing ? "PUT" : "POST", "/materials" + (editing ? "/" + f.dataset.id : ""), fd).then(function (r) { toast(r.message); load(); }, function (er) { btn.disabled = false; btn.textContent = editing ? "Save" : "Share with the class"; toast(er.message, true); });
    });
    bindFiles(box, function () { return items; });
    return { load: load };
  }

  return { student: student, staff: staff };
})();
