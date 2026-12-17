/* Printable statement of marks for the student dashboard, built only from results the teachers have
   published (GET /academics/me/results). GC.open(student, results, exam)  exam = "" for every exam.
   It shows marks and percentages only: the university's grading scale isn't on the portal, so no
   grades or SGPA are worked out, and the page says it is not an official mark sheet. */
var GC = (function () {
  "use strict";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pc = function (o, m) { return m ? Math.round((o / m) * 1000) / 10 : 0; };
  function open(st, results, exam) {
    var list = results.filter(function (r) { return !exam || r.examTitle === exam; });
    var exams = []; list.forEach(function (r) { if (exams.indexOf(r.examTitle) < 0) exams.push(r.examTitle); });
    var body = exams.map(function (ex) {
      var rows = list.filter(function (r) { return r.examTitle === ex; }).sort(function (a, b) { return String(a.subject && a.subject.name).localeCompare(String(b.subject && b.subject.name)); });
      var o = 0, m = 0; rows.forEach(function (r) { o += r.marksObtained; m += r.maxMarks; });
      return '<h3>' + esc(ex) + '</h3><table><thead><tr><th>Subject</th><th>Code</th><th class="n">Marks</th><th class="n">Out of</th><th class="n">%</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td>" + esc(r.subject ? r.subject.name : "—") + "</td><td>" + esc(r.subject ? r.subject.code : "") + '</td><td class="n">' + r.marksObtained + '</td><td class="n">' + r.maxMarks + '</td><td class="n">' + pc(r.marksObtained, r.maxMarks) + "</td></tr>"; }).join("") +
        '</tbody><tfoot><tr><td colspan="2">Total</td><td class="n">' + o + '</td><td class="n">' + m + '</td><td class="n">' + pc(o, m) + "</td></tr></tfoot></table>";
    }).join("");
    var el = document.getElementById("gcPrint");
    if (!el) { el = document.createElement("div"); el.id = "gcPrint"; document.body.appendChild(el); }
    el.innerHTML = '<div class="gc-page"><div class="gc-head"><div><small>Graphic Era Hill University · Haldwani campus</small><h2>Statement of marks</h2></div><div class="gc-when"><small>Printed</small>' + esc(new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })) + "</div></div>" +
      '<dl class="gc-who"><div><dt>Name</dt><dd>' + esc(st.name) + "</dd></div><div><dt>Student ID</dt><dd>" + esc(st.studentId) + "</dd></div><div><dt>Course</dt><dd>" + esc(st.course ? st.course.name : "—") + "</dd></div><div><dt>Semester</dt><dd>" + esc(st.semester || "—") + "</dd></div></dl>" +
      (body || "<p>No published results.</p>") +
      '<p class="gc-note">Printed from the student-built GEHU portal. It lists the marks your teachers have published there and is <b>not an official mark sheet</b>; ask the examination office for one.</p></div>' +
      '<div class="gc-acts"><button type="button" class="btn pri" data-gc="print">Print or save as PDF</button><button type="button" class="btn" data-gc="close">Close</button></div>';
    el.className = "on";
    el.onclick = function (e) { var b = e.target.closest("[data-gc]"); if (e.target === el || (b && b.dataset.gc === "close")) el.className = ""; else if (b) { document.body.classList.add("gc-printing"); window.print(); } };
    el.querySelector("[data-gc=print]").focus();
  }
  window.addEventListener("afterprint", function () { document.body.classList.remove("gc-printing"); });
  document.addEventListener("keydown", function (e) { var el = document.getElementById("gcPrint"); if (e.key === "Escape" && el && el.className) el.className = ""; });
  return { open: open };
})();
