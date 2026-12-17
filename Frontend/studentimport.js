/* Admin: add students from a CSV file (routes/studentImport.js). SIMP.admin(box, onDone)
   Choose a file, check it (every row is checked by the server and nothing is saved), then import.
   Rows without a password get a first-time password; the office downloads them once as a CSV. */
var SIMP = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function call(path, csv) {
    return fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }, body: JSON.stringify({ csv: csv }) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again."); return d; });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  var cell = function (v) { var s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function save(name, rows) { var b = new Blob(["\ufeff" + rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n")], { type: "text/csv" }), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

  function admin(box, onDone) {
    var csv = "";
    box.innerHTML = '<div class="card si-card"><h3>Add students from a CSV file</h3><p class="hint">Columns: <b>student id</b> and <b>name</b> are needed; <b>username</b>, <b>email</b>, <b>phone</b>, <b>course</b> (name or code), <b>semester</b>, <b>department</b>, <b>admission year</b> and <b>password</b> are optional. Without a username the student ID is used; without a password one is made up for you to hand out.</p>' +
      '<div class="si-row"><label class="btn">Choose CSV file<input type="file" accept=".csv,text/csv" data-file hidden></label><button type="button" class="btn" data-sample>Download a sample</button><span class="si-name" data-name>No file chosen</span></div><div data-out aria-live="polite"></div></div>';
    var out = box.querySelector("[data-out]");
    function msg(t, bad) { out.innerHTML = '<p class="si-msg' + (bad ? " bad" : "") + '">' + esc(t) + "</p>"; }
    box.querySelector("[data-sample]").onclick = function () { save("students-sample.csv", [["student id", "name", "username", "email", "phone", "course", "semester", "department", "admission year"], ["22011001", "Asha Rawat", "", "asha@example.com", "9876543210", "BCA", "3", "Computer Applications", "2025"]]); };
    box.querySelector("[data-file]").onchange = function (e) {
      var f = e.target.files[0]; if (!f) return;
      box.querySelector("[data-name]").textContent = f.name;
      if (f.size > 900 * 1024) return msg("The file is too big. Split it into parts of about 2000 students.", true);
      var rd = new FileReader();
      rd.onload = function () { csv = String(rd.result); msg("Checking…"); call("/student-import/preview", csv).then(preview, function (er) { msg(er.message, true); }); };
      rd.readAsText(f);
      e.target.value = "";
    };
    function preview(r) {
      var bad = r.rows.filter(function (x) { return !x.ok; });
      out.innerHTML = '<div class="si-sum"><b>' + r.ready + "</b> ready to add · <b>" + r.problems + "</b> with problems (these are skipped)</div>" +
        (bad.length ? '<div class="si-bad"><b>Rows with problems</b><ul>' + bad.slice(0, 200).map(function (x) { return "<li>Line " + x.line + (x.studentId ? " (" + esc(x.studentId) + ")" : "") + ": " + esc(x.why.join("; ")) + "</li>"; }).join("") + "</ul>" + (bad.length > 200 ? "<p>and " + (bad.length - 200) + " more</p>" : "") + "</div>" : "") +
        (r.ready ? '<div class="si-tbl"><table><thead><tr><th>Line</th><th>Student ID</th><th>Name</th><th>Username</th><th>Course</th><th>Sem</th><th>Password</th></tr></thead><tbody>' + r.rows.filter(function (x) { return x.ok; }).slice(0, 100).map(function (x) { return "<tr><td>" + x.line + "</td><td>" + esc(x.studentId) + "</td><td>" + esc(x.name) + "</td><td>" + esc(x.username) + "</td><td>" + esc(x.course || "—") + "</td><td>" + esc(x.semester || "—") + "</td><td>" + esc(x.password) + "</td></tr>"; }).join("") + "</tbody></table>" + (r.ready > 100 ? "<p>Showing the first 100.</p>" : "") + '</div><div class="si-row"><button type="button" class="btn pri" data-go>Add ' + r.ready + " student" + (r.ready === 1 ? "" : "s") + "</button></div>" : "");
      var go = out.querySelector("[data-go]");
      if (go) go.onclick = function () {
        if (!go.dataset.sure) { go.dataset.sure = "1"; go.textContent = "Press again to add them"; return; }
        go.disabled = true; go.textContent = "Adding…";
        call("/student-import", csv).then(done, function (er) { go.disabled = false; go.textContent = "Try again"; msg(er.message, true); });
      };
    }
    function done(r) {
      var pw = r.made.filter(function (m) { return m.password; });
      out.innerHTML = '<p class="si-msg ok">' + esc(r.message) + "</p>" +
        (pw.length ? '<div class="si-warn"><b>Download the first-time passwords now.</b> They are shown only this once and aren\'t stored anywhere readable. Hand each student theirs and ask them to change it after signing in.<div class="si-row"><button type="button" class="btn pri" data-pw>Download ' + pw.length + " password" + (pw.length === 1 ? "" : "s") + "</button></div></div>" : "") +
        (r.failed.length ? '<div class="si-bad"><b>Skipped</b><ul>' + r.failed.slice(0, 200).map(function (x) { return "<li>Line " + x.line + (x.studentId ? " (" + esc(x.studentId) + ")" : "") + ": " + esc(x.why) + "</li>"; }).join("") + "</ul></div>" : "");
      var b = out.querySelector("[data-pw]");
      if (b) b.onclick = function () { save("first-time-passwords.csv", [["Student ID", "Name", "Username", "First-time password"]].concat(pw.map(function (m) { return [m.studentId, m.name, m.username, m.password]; }))); };
      csv = ""; if (onDone) onDone(r);
    }
    return { load: function () {} };
  }
  return { admin: admin };
})();
