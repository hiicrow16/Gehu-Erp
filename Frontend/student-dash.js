/* Student dashboard extras (student-dashboard.html): welcome panel, course progress, tiles, what search finds.
   Needs dash.js. Loaded before the page's main script, which calls SD.profile() and SD.refresh() once its
   data has arrived. Everything shown comes from the student's own records. */
var SD = (function () {
  var $ = DASH.$, safe = DASH.safe, me = null, term = null;

  DASH.search(function () {
    var go = function (s) { return function () { showSection(s); }; }, out = [];
    subjects.forEach(function (s) { out.push({ t: s.name, x: s.code, k: "Subject", run: go("courses") }); });
    assigns.forEach(function (a) { out.push({ t: a.title, x: a.subject && a.subject.name, k: a.done ? "Assignment, done" : "Assignment", run: go("assign") }); });
    exams.forEach(function (e) { out.push({ t: (e.subject ? e.subject.name + ", " : "") + e.title, k: "Exam", run: go("exams") }); });
    results.forEach(function (r) { out.push({ t: (r.subject ? r.subject.name + ", " : "") + r.examTitle, k: "Result", run: go("exams") }); });
    noticeList.forEach(function (n) { out.push({ t: n.title, x: n.content, k: "Notice", run: go("notices") }); });
    return out;
  });

  /* ---------- who is signed in ---------- */
  function profile(st) {
    me = st;
    $("greet").textContent = DASH.greeting();
    $("hello").textContent = "Welcome back, " + String(st.name).trim().split(/\s+/)[0];
    DASH.profile(st.name, st.studentId, "student ID");
    var row = function (k, v) { return v ? "<dt>" + k + "</dt><dd>" + safe(v) + "</dd>" : ""; };
    $("sdId").innerHTML = '<div class="hd"><span>Digital student ID</span><span class="st">Show QR →</span></div><dl>' + row("Name", st.name) + row("Student ID", st.studentId) + row("Course", st.course && st.course.name) + row("Semester", st.semester) + row("Department", st.department) + row("Admitted", st.admissionYear) + "</dl>";
    progress();
  }
  function progress() {
    var el = $("sdProg"), c = me && me.course, n = c && Math.round((c.durationYears || 0) * 2), s = me && me.semester;
    el.hidden = !(n && s); if (el.hidden) return;
    n = Math.max(n, s); var cells = "";
    for (var i = 1; i <= n; i++) cells += '<i class="' + (i < s ? "past" : i === s ? "cur" : "") + '">' + i + "</i>";
    var t = "";
    if (term) {
      var a = new Date(term.startDate), b = new Date(term.endDate), pc = Math.max(0, Math.min(100, (Date.now() - a) / (b - a) * 100)), left = Math.ceil((b - Date.now()) / 864e5);
      t = '<div class="term" aria-hidden="true"><i style="width:' + pc.toFixed(1) + '%"></i></div><p>' + safe(term.name) + ": " + (Date.now() < a ? "starts " + a.toLocaleDateString(undefined, { day: "numeric", month: "long" }) : left > 0 ? left + " day" + (left === 1 ? "" : "s") + " left" : "ended") + "</p>";
    }
    el.innerHTML = "<h3>Course progress</h3><div class=\"hint\">" + safe(c.name) + ", semester " + s + " of " + n + '</div><div class="sems" aria-hidden="true">' + cells + "</div>" + t;
  }
  function loadTerm() {
    return api("/terms").then(function (d) { term = DASH.term(d && d.terms); progress(); });
  }

  /* ---------- tiles that need several lists at once ---------- */
  function refresh(sum) {
    var ring = $("attRing"), tile = $("attTile"), note = $("attNote"), pc = sum.total ? sum.percentage : 0, min = window.ATT_MIN || 75, risk = sum.total > 0 && pc < min;
    ring.querySelector(".arc").style.strokeDashoffset = 100 - pc; ring.classList.toggle("risk", risk); tile.classList.toggle("risk", risk);
    note.className = "note" + (risk ? " bad" : sum.total ? " ok" : "");
    note.textContent = !sum.total ? "No classes marked yet" : risk ? "At risk: " + min + "% is the minimum" : sum.present + " of " + sum.total + " classes attended";
  }
  function tasks() {
    var done = assigns.filter(function (a) { return a.done; }).length, left = assigns.length - done;
    $("sPend").textContent = assigns.length ? done + "/" + assigns.length : "—";
    $("pendNote").textContent = !assigns.length ? "None posted yet" : left ? left + " still to do" : "All caught up";
    var m = results.filter(function (r) { return r.maxMarks > 0; }), avg = m.length && m.reduce(function (t, r) { return t + r.marksObtained / r.maxMarks * 100; }, 0) / m.length;
    $("sMarks").textContent = m.length ? Math.round(avg) + "%" : "—"; $("marksNote").textContent = m.length ? "Across " + m.length + " published result" + (m.length === 1 ? "" : "s") : "No results published yet";
  }
  return { profile: profile, refresh: refresh, tasks: tasks, loadTerm: loadTerm };
})();
