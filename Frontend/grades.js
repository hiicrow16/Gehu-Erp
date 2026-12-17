/* Semester marks and grades (UGC 10-point scale), talking to /api/grades.
   GRD.sheet(box)    teachers: enter internal and end-semester marks for their subjects (drafts)
   GRD.office(box)   admin / exam office: see which subjects are ready, publish, take back, open back papers
   GRD.student(box)  students: grade card with SGPA per semester, CGPA and back papers, printable
   Marks stay hidden from students until the exam office publishes them; published marks are locked. */
var GRD = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function call(path, method, body) {
    return fetch(API + "/grades" + path, { method: method || "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!d.success) throw new Error(d.message || "Something went wrong."); return d; }); });
  }
  function get(path) {
    return fetch(API + path, { headers: { Authorization: "Bearer " + localStorage.getItem("token") } }).then(function (r) { return r.json(); });
  }
  var gradeOf = function (pc, absent, scale) { if (absent) return "Ab"; for (var i = 0; i < scale.length; i++) if (pc >= scale[i].from) return scale[i].grade; return "F"; };
  var bad = function (g) { return g === "F" || g === "Ab"; };
  var attName = function (a) { return a === 1 ? "Regular exam" : "Back paper (attempt " + a + ")"; };

  /* ---------- marks sheet (teacher, and admin from the office view) ---------- */
  function sheet(box, opts) {
    opts = opts || {};
    var cur = null, dirty = false;
    function msg(t, isBad) { var m = box.querySelector(".gr-msg"); if (m) { m.textContent = t; m.className = "gr-msg" + (isBad ? " bad" : " ok"); } }
    function preview(tr) {
      var i = tr.querySelector("[name=i]"), e = tr.querySelector("[name=e]"), ab = tr.querySelector("[name=ab]"), out = tr.querySelector(".gr-prev");
      e.disabled = ab.checked || tr.dataset.locked === "1";
      if (i.value === "" || (!ab.checked && e.value === "")) { out.innerHTML = '<span class="gr-mut">—</span>'; return; }
      var tot = Number(i.value) + (ab.checked ? 0 : Number(e.value)), pc = Math.round(tot / (cur.internalMax + cur.externalMax) * 10000) / 100, g = gradeOf(pc, ab.checked, cur.scale);
      out.innerHTML = tot + ' <span class="gr-g' + (bad(g) ? " bad" : "") + '">' + g + "</span>";
    }
    function draw(d) {
      cur = d; dirty = false;
      var back = d.attempt > 1, locked = d.rows.length && d.rows.every(function (r) { return r.published; });
      box.querySelector(".gr-sheet").innerHTML =
        '<div class="gr-head"><div><b>' + esc(d.subject.code + " · " + d.subject.name) + "</b><small>" + esc(d.subject.course || "") + " · semester " + d.subject.semester + " · " + d.subject.credits + " credits · internal " + d.internalMax + " + end-semester " + d.externalMax + "</small></div>" +
        (d.attempts.length > 1 ? '<select class="gr-att" aria-label="Which exam">' + d.attempts.map(function (a) { return '<option value="' + a + '"' + (a === d.attempt ? " selected" : "") + ">" + attName(a) + "</option>"; }).join("") + "</select>" : "") + "</div>" +
        (back ? '<p class="gr-note">Back paper: the internal marks carry over from the earlier attempt; enter only the end-semester marks.</p>' : "") +
        (locked ? '<p class="gr-note">These marks are published and locked. The exam office can take them back to correct them.</p>' : "") +
        (d.rows.length ? '<div class="gr-wrap"><table class="gr-t"><thead><tr><th>ID</th><th>Name</th><th>Internal /' + d.internalMax + "</th><th>End-sem /" + d.externalMax + '</th><th>Absent</th><th>Total · grade</th></tr></thead><tbody>' +
          d.rows.map(function (r) {
            var lk = r.published ? "1" : "0";
            return '<tr data-id="' + r.student._id + '" data-locked="' + lk + '"><td>' + esc(r.student.studentId) + "</td><td>" + esc(r.student.name) + (r.published ? ' <span class="gr-pill">Published</span>' : "") +
              '</td><td><input name="i" type="number" min="0" max="' + d.internalMax + '" step="0.5" inputmode="decimal" value="' + (r.internal == null ? "" : r.internal) + '"' + (r.published || back ? " disabled" : "") + ' aria-label="Internal marks of ' + esc(r.student.name) + '"></td>' +
              '<td><input name="e" type="number" min="0" max="' + d.externalMax + '" step="0.5" inputmode="decimal" value="' + (r.external == null ? "" : r.external) + '"' + (r.published ? " disabled" : "") + ' aria-label="End-semester marks of ' + esc(r.student.name) + '"></td>' +
              '<td><input name="ab" type="checkbox"' + (r.absent ? " checked" : "") + (r.published ? " disabled" : "") + ' aria-label="' + esc(r.student.name) + ' was absent"></td><td class="gr-prev"></td></tr>';
          }).join("") + "</tbody></table></div>" +
          (locked ? "" : '<div class="gr-save"><button type="button" class="btn" data-g="save">Save marks</button><span class="gr-mut">Saved marks are drafts; students see them only when the exam office publishes the results.</span></div>')
          : '<p class="gr-mut">No students in this class.</p>') + '<p class="gr-msg" role="status"></p>';
      [].forEach.call(box.querySelectorAll(".gr-t tbody tr"), preview);
    }
    function open(subject, attempt) {
      if (dirty && !confirm("You have marks that aren't saved. Open another anyway?")) return Promise.resolve();
      var s = box.querySelector(".gr-sheet"); s.innerHTML = '<p class="gr-mut">Loading…</p>';
      return call("/sheet/" + subject + "?attempt=" + (attempt || 1)).then(draw).catch(function (e) { s.innerHTML = '<p class="gr-msg bad">' + esc(e.message) + "</p>"; });
    }
    function load() {
      box.innerHTML = (opts.picker === false ? "" : '<label class="gr-pick">Subject <select class="gr-sub"><option value="">Loading…</option></select></label>') + '<div class="gr-sheet"></div>';
      if (opts.picker === false) return Promise.resolve();
      return get("/academics/faculty/subjects").then(function (d) {
        var sel = box.querySelector(".gr-sub"), list = (d && d.items) || [];
        if (!list.length) { sel.innerHTML = '<option value="">No subjects assigned to you</option>'; return; }
        sel.innerHTML = list.map(function (s) { return '<option value="' + s._id + '">' + esc(s.code + " · " + s.name + (s.course ? " (" + s.course.name + " sem " + s.semester + ")" : "")) + "</option>"; }).join("");
        return open(sel.value);
      });
    }
    box.addEventListener("change", function (e) {
      if (e.target.classList.contains("gr-sub")) { var v = e.target.value; open(v); return; }
      if (e.target.classList.contains("gr-att")) { open(cur.subject._id, Number(e.target.value)); return; }
      var tr = e.target.closest(".gr-t tbody tr"); if (tr) { dirty = true; preview(tr); }
    });
    box.addEventListener("input", function (e) { var tr = e.target.closest(".gr-t tbody tr"); if (tr) { dirty = true; preview(tr); } });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-g=save]"); if (!b) return;
      var rows = [].map.call(box.querySelectorAll(".gr-t tbody tr[data-locked='0']"), function (tr) {
        return { student: tr.dataset.id, internal: tr.querySelector("[name=i]").value, external: tr.querySelector("[name=e]").value, absent: tr.querySelector("[name=ab]").checked };
      });
      b.disabled = true;
      call("/sheet/" + cur.subject._id, "PUT", { attempt: cur.attempt, rows: rows })
        .then(function (d) { dirty = false; return open(cur.subject._id, cur.attempt).then(function () { msg("Saved " + d.saved + " student" + (d.saved === 1 ? "" : "s") + "."); if (opts.onSave) opts.onSave(); }); })
        .catch(function (er) { b.disabled = false; msg(er.message, true); });
    });
    window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
    return { load: load, open: open, dirty: function () { return dirty; } };
  }

  /* ---------- exam office (admin) ---------- */
  function office(box) {
    var arm = null, sh = null;
    box.innerHTML = '<div class="gr-bar"><label>Course <select class="gr-c"></select></label><label>Semester <select class="gr-s">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return "<option>" + n + "</option>"; }).join("") + '</select></label></div><div class="gr-over"></div><p class="gr-msg" role="status"></p><div class="gr-sbox"></div>';
    sh = sheet(box.querySelector(".gr-sbox"), { picker: false, onSave: function () { over(); } });
    function msg(t, isBad) { var m = box.querySelector(":scope > .gr-msg"); m.textContent = t; m.className = "gr-msg" + (isBad ? " bad" : " ok"); }
    function over() {
      var c = box.querySelector(".gr-c").value, s = box.querySelector(".gr-s").value, el = box.querySelector(".gr-over");
      if (!c) { el.innerHTML = '<p class="gr-mut">Add a course first.</p>'; return Promise.resolve(); }
      return call("/overview?course=" + c + "&semester=" + s).then(function (d) {
        el.innerHTML = d.items.length ? '<div class="gr-wrap"><table class="gr-t"><thead><tr><th>Subject</th><th>Credits</th><th>Marks</th><th>Exam</th><th>Entered</th><th>Published</th><th></th></tr></thead><tbody>' + d.items.map(function (x) {
          var key = x.subject._id + ":" + x.attempt, done = x.students && x.published === x.students, ready = x.students && x.complete === x.students;
          return "<tr><td><b>" + esc(x.subject.code) + "</b> " + esc(x.subject.name) + "</td><td>" + x.subject.credits + "</td><td>" + x.internalMax + " + " + x.externalMax + "</td><td>" + attName(x.attempt) + "</td><td>" + x.complete + " of " + x.students + "</td><td>" + (x.published ? x.published + (x.failed ? ' <span class="gr-g bad">' + x.failed + " failed</span>" : "") : "—") + '</td><td class="gr-acts">' +
            '<button type="button" class="btn o" data-o="open" data-s="' + x.subject._id + '" data-a="' + x.attempt + '">Marks</button>' +
            (!done && ready ? '<button type="button" class="btn" data-o="pub" data-k="' + key + '">' + (arm === "pub:" + key ? "Press again to publish" : "Publish") + "</button>" : "") +
            (x.published ? '<button type="button" class="btn o" data-o="back" data-k="' + key + '">Take back</button>' : "") +
            (done && x.failed ? '<button type="button" class="btn o" data-o="bp" data-k="' + key + '">' + (arm === "bp:" + key ? "Press again" : "Open back paper") + "</button>" : "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<p class="gr-mut">No subjects in this course and semester.</p>';
      }).catch(function (e) { el.innerHTML = '<p class="gr-msg bad">' + esc(e.message) + "</p>"; });
    }
    function load() {
      return get("/courses").then(function (d) {
        var sel = box.querySelector(".gr-c"), keep = sel.value, list = (d && d.courses) || [];
        sel.innerHTML = list.map(function (c) { return '<option value="' + c._id + '">' + esc(c.name) + "</option>"; }).join("");
        if (keep) sel.value = keep;
        return over();
      });
    }
    box.addEventListener("change", function (e) { if (e.target.matches(".gr-c,.gr-s")) { box.querySelector(".gr-sbox .gr-sheet") && (box.querySelector(".gr-sbox").innerHTML = ""); over(); } });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-o]"); if (!b) return;
      var o = b.dataset.o, k = (b.dataset.k || "").split(":"), sid = k[0], att = Number(k[1]);
      if (o === "open") { var sb = box.querySelector(".gr-sbox"); if (!sb.querySelector(".gr-sheet")) sb.innerHTML = '<div class="gr-sheet"></div>'; sh.open(b.dataset.s, Number(b.dataset.a)).then(function () { sb.scrollIntoView({ behavior: "smooth", block: "start" }); }); return; }
      if (o === "back") {
        var why = prompt("Why are these results being taken back? This is written to the audit log.");
        if (why === null) return;
        call("/unpublish/" + sid, "POST", { attempt: att, reason: why }).then(function (d) { msg("Took back " + d.unpublished + " result(s). Correct the marks and publish again."); over(); }).catch(function (er) { msg(er.message, true); });
        return;
      }
      if (arm !== o + ":" + b.dataset.k) { arm = o + ":" + b.dataset.k; b.textContent = o === "pub" ? "Press again to publish" : "Press again"; return; }
      arm = null; b.disabled = true;
      (o === "pub" ? call("/publish/" + sid, "POST", { attempt: att }).then(function (d) { msg("Published " + d.published + " result(s). Students can see them now."); })
        : call("/back-paper/" + sid, "POST", {}).then(function (d) { msg("Back paper opened for " + d.students + " student(s). Enter their end-semester marks under Marks."); }))
        .then(over).catch(function (er) { b.disabled = false; msg(er.message, true); });
    });
    return { load: load };
  }

  /* ---------- student grade card ---------- */
  function student(box, onLoad) {
    var data = null;
    function table(s) {
      return '<div class="gr-wrap"><table class="gr-t"><thead><tr><th>Code</th><th>Subject</th><th class="n">Credits</th><th class="n">Internal</th><th class="n">End-sem</th><th class="n">Total</th><th>Grade</th><th class="n">Points</th></tr></thead><tbody>' + s.subjects.map(function (r) {
        return "<tr><td>" + esc(r.subject.code) + "</td><td>" + esc(r.subject.name) + (r.attempt > 1 ? ' <span class="gr-pill">Back paper</span>' : "") + '</td><td class="n">' + r.credits + '</td><td class="n">' + r.internal + "/" + r.internalMax + '</td><td class="n">' + (r.absent ? "Absent" : r.external + "/" + r.externalMax) + '</td><td class="n">' + r.total + "/" + (r.internalMax + r.externalMax) + '</td><td><span class="gr-g' + (bad(r.grade) ? " bad" : "") + '">' + r.grade + '</span></td><td class="n">' + r.points + "</td></tr>";
      }).join("") + "</tbody></table></div>";
    }
    function draw(d) {
      data = d;
      if (!d.semesters.length) { box.innerHTML = '<p class="gr-mut">No semester results have been published yet. They appear here when the exam office publishes them.</p>'; return; }
      box.innerHTML = '<div class="gr-tiles"><div><small>CGPA</small><b>' + (d.cgpa == null ? "—" : d.cgpa.toFixed(2)) + '</b></div><div><small>Credits earned</small><b>' + d.earned + " / " + d.credits + '</b></div><div class="' + (d.backPapers.length ? "bad" : "") + '"><small>Back papers</small><b>' + d.backPapers.length + "</b></div>" +
        '<button type="button" class="btn" data-g="print">Print grade card</button></div>' +
        (d.backPapers.length ? '<div class="gr-warn"><b>Back papers to clear:</b> ' + d.backPapers.map(function (r) { return esc(r.subject.code + " " + r.subject.name); }).join(", ") + ". Ask the exam office when the back-paper exam is.</div>" : "") +
        d.semesters.slice().reverse().map(function (s) { return '<div class="gr-sem"><div class="gr-semh"><h3>Semester ' + s.semester + '</h3><span>SGPA <b>' + (s.sgpa == null ? "—" : s.sgpa.toFixed(2)) + "</b> · " + s.earned + " of " + s.credits + " credits</span></div>" + table(s) + "</div>"; }).join("") +
        '<p class="gr-mut small">Grades on the UGC 10-point scale: ' + d.scale.map(function (x) { return x.grade + " " + x.from + "%+"; }).join(", ") + ", below " + d.scale[d.scale.length - 1].from + "% F. SGPA and CGPA = sum of (credits × points) ÷ credits; a failed subject counts with 0 points until it is cleared.</p>";
    }
    function print() {
      var st = window.meStudent || {}, el = document.getElementById("gcPrint");
      if (!el) { el = document.createElement("div"); el.id = "gcPrint"; document.body.appendChild(el); }
      el.innerHTML = '<div class="gc-page"><div class="gc-head"><div><small>Graphic Era Hill University · Haldwani campus</small><h2>Grade card</h2></div><div class="gc-when"><small>Printed</small>' + esc(new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })) + "</div></div>" +
        '<dl class="gc-who"><div><dt>Name</dt><dd>' + esc(st.name) + "</dd></div><div><dt>Student ID</dt><dd>" + esc(st.studentId) + "</dd></div><div><dt>Course</dt><dd>" + esc(st.course ? st.course.name : "—") + "</dd></div><div><dt>CGPA</dt><dd>" + (data.cgpa == null ? "—" : data.cgpa.toFixed(2)) + " (" + data.earned + " of " + data.credits + " credits earned)</dd></div></dl>" +
        data.semesters.map(function (s) { return "<h3>Semester " + s.semester + " · SGPA " + (s.sgpa == null ? "—" : s.sgpa.toFixed(2)) + "</h3>" + table(s); }).join("") +
        '<p class="gc-note">Printed from the student-built GEHU portal from results the exam office published there. It is <b>not an official grade card or mark sheet</b>; ask the examination office for one.</p></div>' +
        '<div class="gc-acts"><button type="button" class="btn pri" data-gc="print">Print or save as PDF</button><button type="button" class="btn" data-gc="close">Close</button></div>';
      el.className = "on";
      el.onclick = function (e) { var b = e.target.closest("[data-gc]"); if (e.target === el || (b && b.dataset.gc === "close")) el.className = ""; else if (b) { document.body.classList.add("gc-printing"); window.print(); } };
      el.querySelector("[data-gc=print]").focus();
    }
    box.addEventListener("click", function (e) { if (e.target.closest("[data-g=print]")) print(); });
    function load() { return call("/me").then(function (d) { draw(d); if (onLoad) onLoad(d); return d; }).catch(function (e) { box.innerHTML = '<p class="gr-msg bad">' + esc(e.message) + "</p>"; }); }
    return { load: load };
  }

  return { sheet: sheet, office: office, student: student };
})();
