/* Faculty dashboard extras (faculty-dashboard.html): welcome panel, next class, things to do, week timetable,
   what search finds. Needs dash.js. The page's main script calls FD.draw() whenever its data changes.
   Everything shown comes from the teacher's own subjects, classes and posts. */
var FD = (function () {
  var $ = DASH.$, safe = DASH.safe, me = null, leaves = 0, marked = {}, ready = false;   // marked: subject id -> how many are marked today
  var today = function () { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var clock = function () { var d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  var on = function (day) { return tt.filter(function (c) { return c.dayOfWeek === day && c.subject; }).sort(function (a, b) { return a.startTime.localeCompare(b.startTime); }); };
  var plural = function (n, w) { return n + " " + w + (n === 1 ? "" : w.slice(-1) === "s" ? "es" : "s"); };

  DASH.search(function () {
    var out = [], seen = {};
    subs.forEach(function (s) { out.push({ t: s.name, x: s.code, k: "Subject", run: function () { openSubject(s._id); } }); });
    subs.forEach(function (s) {
      (roster[s._id] || []).forEach(function (st) {
        if (seen[st._id]) return; seen[st._id] = 1;
        out.push({ t: st.name, x: st.studentId, k: st.studentId, run: function () { openSubject(s._id, st._id); } });
      });
    });
    asgs.forEach(function (a) { out.push({ t: a.title, x: a.subject && a.subject.name, k: "Assignment", run: function () { go("asg"); } }); });
    drafts.forEach(function (d) { out.push({ t: d.exam + ", " + d.name, k: "Draft marks", run: function () { openMarks(d.subject, d.exam); } }); });
    notes.forEach(function (n) { out.push({ t: n.title, x: n.content, k: "Notice", run: function () { go("notices"); } }); });
    return out;
  });

  function hero() {
    var name = me ? me.name : localStorage.getItem("displayName") || "Faculty";
    $("greet").textContent = DASH.greeting();
    $("hello").textContent = "Welcome back, " + name;
    $("meta").textContent = [me && me.department, plural(subs.length, "subject"), plural(tt.length, "class") + " a week"].filter(Boolean).join(" · ");

    // the class running now, else the next one within a week
    var now = clock(), d0 = new Date().getDay(), pick = null, when = "";
    var live = on(d0).filter(function (c) { return c.startTime <= now && now < c.endTime; })[0];
    if (live) { pick = live; when = "On now, until " + t12(live.endTime); }
    for (var i = 0; !pick && i <= 7; i++) {
      var c = on((d0 + i) % 7).filter(function (x) { return i > 0 || x.startTime > now; })[0];
      if (c) { pick = c; when = (i === 0 ? "Today" : i === 1 ? "Tomorrow" : DAYS[c.dayOfWeek]) + ", " + t12(c.startTime) + " to " + t12(c.endTime); }
    }
    var row = function (k, v) { return v ? "<dt>" + k + "</dt><dd>" + safe(v) + "</dd>" : ""; }, full = pick && subs.filter(function (s) { return s._id === pick.subject._id; })[0];
    $("sdNext").innerHTML = pick
      ? '<div class="hd"><span>' + (live ? "Class now" : "Next class") + '</span><span class="st">Room ' + safe(pick.room || "not set") + "</span></div><p class=\"big\">" + safe(pick.subject.name) + "</p><dl>" + row("When", when) + row("Course", full && full.course && full.course.name) + row("Semester", full && full.semester) + "</dl>"
      : '<div class="hd"><span>Next class</span></div><p class="big">No classes yet</p><dl></dl><p class="why">The admin adds your timetable.</p>';
  }

  function todo() {
    var now = clock(), list = [], done = {};
    on(new Date().getDay()).forEach(function (c) {
      var id = c.subject._id; if (c.startTime > now || marked[id] || done[id] || marked[id] === undefined || !(roster[id] || []).length) return; done[id] = 1;
      list.push(["Attendance not marked", c.subject.name + ", " + t12(c.startTime), "Mark now", function () { openAtt(id); }]);
    });
    if (leaves) list.push([plural(leaves, "leave request") + " waiting", "Students are waiting for your decision", "Review", function () { go("leave"); }]);
    drafts.forEach(function (d) { list.push(["Marks not published", d.exam + ", " + d.name + " (" + plural(d.n, "student") + ")", "Open", function () { openMarks(d.subject, d.exam); }]); });
    $("todo").innerHTML = !ready ? '<div class="empty">Loading…</div>' : list.length
      ? list.map(function (i, n) { return '<div class="row"><div><b>' + safe(i[0]) + "</b><small>" + safe(i[1]) + '</small></div><button type="button" class="btn o" data-n="' + n + '">' + i[2] + "</button></div>"; }).join("")
      : '<div class="empty">' + (subs.length ? "Nothing is waiting for you." : "The admin hasn't assigned you any subjects yet.") + "</div>";
    $("todo").onclick = function (e) { var b = e.target.closest("[data-n]"); if (b) list[+b.dataset.n][3](); };
  }

  function day() {
    var now = clock(), l = on(new Date().getDay()), off = window.CAL && CAL.offOn();
    if (off) { $("today").innerHTML = '<div class="cal-off">No classes today: <b>' + safe(off.title) + "</b> (" + safe(off.kind.toLowerCase()) + ").</div>"; return; }
    $("today").innerHTML = l.length ? l.map(function (c) {
      var id = c.subject._id, n = marked[id], of = (roster[id] || []).length, live = c.startTime <= now && now < c.endTime;
      var st = n ? '<span class="pill ok">Marked ' + n + " of " + of + "</span>" : live ? '<span class="pill">On now</span>' : c.endTime <= now ? '<span class="pill">Finished</span>' : "";
      return '<div class="row' + (live ? " now" : "") + '"><div class="t">' + t12(c.startTime) + "<small>" + t12(c.endTime) + "</small></div><div class=\"w\"><b>" + safe(c.subject.name) + "</b><small>" + safe(c.room ? "Room " + c.room : "Room not set") + "</small>" + st + '</div><button type="button" class="btn o" aria-label="' + (n ? "Change" : "Mark") + " attendance for " + safe(c.subject.name) + '" onclick="openAtt(\'' + id + "')\">" + (n ? "Change" : "Mark") + "</button></div>";
    }).join("") : '<div class="empty">' + (tt.length ? "No classes today." : "No timetable has been set for your subjects yet. The admin adds it.") + "</div>";
  }

  function week() {
    var d0 = new Date().getDay(), days = [1, 2, 3, 4, 5, 6, 0].filter(function (d) { return on(d).length; });
    $("weekBox").innerHTML = days.length ? days.map(function (d) {
      return '<div class="card"><h2>' + DAYS[d] + (d === d0 ? ' <span class="pill">Today</span>' : "") + "</h2>" + on(d).map(function (c) {
        return '<div class="row"><div class="t">' + t12(c.startTime) + "<small>" + t12(c.endTime) + '</small></div><div class="w"><b>' + safe(c.subject.name) + "</b><small>" + safe(c.room ? "Room " + c.room : "Room not set") + "</small></div></div>";
      }).join("") + "</div>";
    }).join("") : '<div class="card empty">No timetable has been set for your subjects yet. The admin adds it.</div>';
  }

  function draw() { hero(); todo(); day(); week(); }

  // who is signed in, the current session, and which of today's classes are already marked
  async function load() {
    var ids = on(new Date().getDay()).map(function (c) { return c.subject._id; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    await Promise.all([
      me ? 0 : call("/faculty/me").then(function (d) { me = d.faculty; DASH.profile(me.name, me.facultyId, "faculty ID"); }).catch(function () { DASH.profile(localStorage.getItem("displayName") || "Faculty", localStorage.getItem("username") || "", "username"); }),
      call("/terms").then(function (d) { DASH.term(d.terms); }).catch(function () { /* the session is only a label */ })
    ].concat(ids.map(function (id) { return call("/attendance/subject/" + id + "?date=" + today()).then(function (d) { marked[id] = d.records.length; }).catch(function () { /* left out of the to-do list */ }); })));
    ready = true; draw();
  }
  setInterval(function () { if (ready && !document.hidden) draw(); }, 60000);   // "On now" moves with the clock

  return { draw: draw, load: load, today: today, leaves: function (n) { leaves = n; if (ready) todo(); }, marked: function (id, date, n) { if (date === today()) { marked[id] = n; draw(); } } };
})();
