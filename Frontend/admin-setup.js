/* Admin panel extras, loaded by admin-dashboard.html before its main script:
   - first-time setup checklist + "Needs attention" tiles on the dashboard   (GET /api/setup/status)
   - starter departments and programmes in one click                         (POST /api/setup/starter)
   - import students, faculty, subjects or courses from a CSV file (Excel: Save As > CSV)
   - turn an approved application into a student account
   Uses the page's own helpers (api, send, modal, toast, table, esc, btn, S...), which exist by the time these run. */

/* ---------- dashboard ---------- */
async function setupPanel() {
  const d = await api("/setup/status");
  if (!d.success) return "";
  const c = d.counts, p = d.pending;
  const steps = [
    [c.departments && c.courses, "Departments and courses", c.courses ? `${c.departments} departments, ${c.courses} courses` : `Add the ${d.starter.courses} programmes from your application form in one click`, c.departments && c.courses ? btn("View", "go('courses')") : btn("Add them for me", "addStarter()", "pri")],
    [c.currentTerm, "Current semester", c.currentTerm ? "Set" : "Add the term with its start and end dates, then make it current", btn(c.currentTerm ? "View" : "Set term", "go('terms')", c.currentTerm ? "" : "pri")],
    [c.subjects, "Subjects", c.subjects ? `${c.subjects} subjects` : "Add each course's subjects, or import them from Excel (CSV)", btn(c.subjects ? "View" : "Add subjects", "go('subjects')", c.subjects ? "" : "pri")],
    [c.faculty && !c.unassigned && c.subjects, "Faculty and who teaches what", !c.faculty ? "Add teachers, then tick the subjects they teach" : c.unassigned ? `${c.unassigned} subject(s) still have no teacher` : `${c.faculty} faculty, every subject has a teacher`, btn(c.faculty ? "View" : "Add faculty", "go('faculty')")],
    [c.students && !c.studentsNoCourse, "Students", !c.students ? "Add students one by one or import a list" : c.studentsNoCourse ? `${c.studentsNoCourse} student(s) have no course or semester, so their dashboard is empty` : `${c.students} students`, btn(c.students ? "View" : "Add students", "go('students')")],
    [c.timetable, "Timetable", c.timetable ? `${c.timetable} classes a week` : "Add weekly classes so students see their schedule", `<a class="btn sm" href="academics-admin.html">Open</a>`]
  ];
  const left = steps.filter(s => !s[0]).length;
  const tiles = [[p.admissions, "New applications", "go('admissions')"], [p.leaves, "Leave requests", "go('leave')"], [p.papers, "Question papers to review", "location.href='admin-pyq.html'"], [p.payments, "Payments to verify", "go('orders')"], [p.feedback, "Unread feedback", "go('feedback')"]].filter(t => t[0]);
  return (tiles.length ? `<h3 style="margin:0 0 12px">Needs attention</h3><div class="grid" style="margin-bottom:26px">${tiles.map(t => `<button type="button" class="card stat su-tile" onclick="${t[2]}"><b style="color:var(--warn)">${t[0]}</b><span>${t[1]}</span></button>`).join("")}</div>` : "") +
    (left ? `<div class="card" style="margin-bottom:26px"><h3 style="margin:0 0 4px">Finish setting up</h3><p class="sub-note" style="margin:0 0 8px">${steps.length - left} of ${steps.length} done. Work from the top: each step needs the one before it.</p>
      ${steps.map(s => `<div class="su-step${s[0] ? " ok" : ""}"><i aria-hidden="true">${s[0] ? "✓" : ""}</i><div><b>${s[1]}</b><span>${esc(s[2])}</span></div>${s[3]}</div>`).join("")}</div>` : "");
}
async function addStarter() {
  if (!await ask("Add the 5 departments and 20 programmes from your public application form? Anything you already have is left alone, and you can edit or delete each one later.", "Add them")) return;
  const d = await send("POST", "/setup/starter");
  toast(d.success ? `Added ${d.added.departments} departments and ${d.added.courses} courses` : d.message || "Failed", !d.success);
  loadDash();
}

/* ---------- CSV import ---------- */
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  text = text.replace(/^\uFEFF/, "");
  const sep = (text.split(/\r?\n/)[0].match(/;/g) || []).length > (text.split(/\r?\n/)[0].match(/,/g) || []).length ? ";" : ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && !cell) q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter(r => r.some(Boolean));
}
function saveCsv(name, rows) {
  // A leading = + - @ would run as a formula when the file is opened in Excel
  const safe = v => { v = String(v ?? ""); return `"${(/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`; };
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF" + rows.map(r => r.map(safe).join(",")).join("\r\n")], { type: "text/csv" })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function newPassword() {
  const set = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alikes such as 0/O or 1/l
  return [...crypto.getRandomValues(new Uint32Array(10))].map(n => set[n % set.length]).join("");
}
const low = v => String(v || "").trim().toLowerCase();
const findCourse = v => S.courses.find(c => low(c.code) === low(v) || low(c.name) === low(v));
function needCourse(r, b, req) {
  if (!r.course) return req ? "Course is missing" : "";
  const c = findCourse(r.course); if (!c) return `No course called "${r.course}"`;
  b.course = c._id; b.department = b.department || c.department; return "";
}
const num = (v, lo, hi, what) => v === "" || v == null ? "" : Number.isInteger(+v) && +v >= lo && +v <= hi ? "" : `${what} must be a number from ${lo} to ${hi}`;

// cols: [heading, field, example, required]
const IMPORTS = {
  students: { api: "/students", one: "student", login: 1, reload: () => loadStudents(),
    cols: [["Student ID", "studentId", "2026001", 1], ["Name", "name", "Full name", 1], ["Username", "username", "", 0], ["Password", "password", "", 0], ["Course", "course", "BCA", 0], ["Semester", "semester", "1", 0], ["Email", "email", "", 0], ["Phone", "phone", "", 0], ["Department", "department", "", 0], ["Admission year", "admissionYear", "2026", 0]],
    note: "Username can be left blank (the Student ID is used). Password can be left blank (a random one is made and given to you in a file at the end).",
    check: (r, b) => needCourse(r, b) || num(r.semester, 1, 12, "Semester") || num(r.admissionYear, 2000, 2100, "Admission year"),
    prep: b => { b.username = b.username || b.studentId; } },
  faculty: { api: "/faculty", one: "faculty member", login: 1, reload: () => loadFaculty(),
    cols: [["Faculty ID", "facultyId", "FAC001", 1], ["Name", "name", "Full name", 1], ["Username", "username", "", 0], ["Password", "password", "", 0], ["Email", "email", "", 0], ["Phone", "phone", "", 0], ["Department", "department", "", 0], ["Subject codes", "subjects", "BCA101 BCA102", 0]],
    note: "Separate several subject codes with spaces. Blank usernames use the Faculty ID; blank passwords are made for you and given in a file at the end.",
    check: (r, b) => { if (!r.subjects) { delete b.subjects; return ""; } const ids = []; for (const code of r.subjects.split(/[\s;,]+/).filter(Boolean)) { const m = S.subjects.filter(x => low(x.code) === low(code)); if (!m.length) return `No subject with code "${code}"`; ids.push(...m.map(x => x._id)); } b.subjects = ids; return ""; },
    prep: b => { b.username = b.username || b.facultyId; } },
  subjects: { api: "/subjects", one: "subject", reload: () => loadCrud("subjects"),
    cols: [["Subject name", "name", "Subject name", 1], ["Subject code", "code", "BCA101", 1], ["Course", "course", "BCA", 1], ["Semester", "semester", "1", 1]],
    note: "Course can be the course name or its code.", check: (r, b) => { const e = needCourse(r, b, 1) || num(r.semester, 1, 12, "Semester"); delete b.department; return e; } },
  courses: { api: "/courses", one: "course", reload: () => loadCrud("courses"),
    cols: [["Course name", "name", "BCA", 1], ["Course code", "code", "BCA", 1], ["Department", "department", "Computer Applications", 0], ["Duration (years)", "durationYears", "3", 0]],
    note: "", check: r => num(r.durationYears, 1, 6, "Duration") }
};
const importBtn = k => `<button class="btn" onclick="importCsv('${k}')">Import CSV</button>`;

function importCsv(k) {
  const I = IMPORTS[k]; let ready = [];
  modal("Import " + k + " from a file", `<p class="sub-note" style="margin-top:0">1. Download the template and fill it in with Excel or Google Sheets. 2. Save it as <b>CSV</b>. 3. Choose it here.</p>
    <p><button type="button" class="btn sm" id="imT">Download template</button></p>
    <p class="sub-note">Columns: ${I.cols.map(c => esc(c[0]) + (c[3] ? " *" : "")).join(", ")}. ${I.note}</p>
    <label>CSV file<input type="file" id="imF" accept=".csv,text/csv"></label><div id="imOut" style="margin-top:14px"></div>`, {
    ok: "Import",
    onOk: async () => {
      if (!ready.length) return "Choose a file with at least one correct row";
      const out = $("#imOut"), done = [], bad = []; let i = 0;
      for (const { b, line, made } of ready) {
        out.innerHTML = `<p class="sub-note" role="status">Adding ${++i} of ${ready.length}… keep this window open.</p><div class="pbar"><i style="width:${i / ready.length * 100}%"></i></div>`;
        const d = await send("POST", I.api, b);
        if (d.success) done.push({ b, made }); else bad.push([line, b.name, d.message || "Failed"]);
        if (!d.success && /Cannot reach|log in/i.test(d.message || "")) { bad.push(["", "", "Stopped here. Rows after this were not added."]); break; }
      }
      const logins = done.filter(x => x.made);
      setTimeout(() => {
        I.reload();
        modal("Import finished", `<p>Added <b>${done.length}</b> ${k}.${bad.length ? ` <b>${bad.length}</b> problem(s):` : ""}</p>` +
          (bad.length ? table(["Row", "Name", "Problem"], bad.map(r => r.map(esc)), "") : "") +
          (logins.length ? `<p class="sub-note">${logins.length} password(s) were made for you. <b>Download them now:</b> they are not shown again. Keep the file private and delete it once the logins are handed out.</p><button type="button" class="btn pri" id="imL">Download logins</button>` : ""));
        if (logins.length) $("#imL").onclick = () => saveCsv(k + "-logins.csv", [["Name", "Username", "Password"], ...logins.map(x => [x.b.name, x.b.username, x.b.password])]);
      }, 0);
    }
  });
  $("#imT").onclick = () => saveCsv(k + "-template.csv", [I.cols.map(c => c[0]), I.cols.map(c => c[2])]);
  $("#imF").onchange = async e => {
    ready = []; const f = e.target.files[0], out = $("#imOut"); if (!f) return (out.innerHTML = "");
    const rows = parseCsv(await f.text()), heads = (rows.shift() || []).map(h => low(h).replace(/[^a-z]/g, ""));
    const at = I.cols.map(c => heads.findIndex(h => h === low(c[0]).replace(/[^a-z]/g, "") || h === c[1].toLowerCase()));
    const missing = I.cols.filter((c, i) => c[3] && at[i] < 0).map(c => c[0]);
    if (missing.length) return (out.innerHTML = alertBox("This file has no column called: " + missing.join(", ") + ". Use the template."));
    const bad = [];
    if (rows.length > 1000) return (out.innerHTML = alertBox("Please import at most 1000 rows at a time."));
    rows.forEach((row, n) => {
      const r = {}, b = {}; I.cols.forEach((c, i) => { r[c[1]] = at[i] < 0 ? "" : row[at[i]] || ""; if (r[c[1]]) b[c[1]] = r[c[1]]; });
      const empty = I.cols.find(c => c[3] && !r[c[1]]);
      const err = empty ? empty[0] + " is missing" : I.check(r, b) || (r.password && r.password.length < 6 ? "Password is shorter than 6 characters" : "");
      if (err) return bad.push([n + 2, r.name, err]);
      let made = false; I.prep?.(b); if (I.login && !b.password) { b.password = newPassword(); made = true; }
      ready.push({ b, line: n + 2, made });
    });
    out.innerHTML = `<p><b>${ready.length}</b> row(s) ready to import${bad.length ? `, <b>${bad.length}</b> will be skipped:` : "."}</p>` + (bad.length ? table(["Row", "Name", "Problem"], bad.slice(0, 50).map(r => r.map(esc)), "") : "");
  };
}

/* ---------- approved application -> student account ---------- */
async function enrollApplicant(id) {
  const a = ADM.find(x => x._id === id);
  await Promise.all([load("courses", "/courses", "courses"), load("departments", "/departments", "departments"), load("students", "/students", "students")]);
  const same = S.students.find(s => s.email && low(s.email) === low(a.email));
  const course = findCourse(a.course), pass = newPassword();
  const pre = { name: a.name, email: a.email, phone: a.phone, course, department: course?.department, semester: 1, admissionYear: new Date().getFullYear(), password: pass };
  modal("Create student account", `<p class="sub-note" style="margin-top:0">From application ${esc(a.trackingId)} (${esc(a.course)}${a.campus ? ", " + esc(a.campus) : ""}). Give the student the username and password yourself; the site does not email them.</p>` +
    (same ? alertBox(`${same.name} (${same.studentId}) already uses this email. Check it isn't the same person.`) : "") +
    (course ? "" : alertBox(`No course called "${a.course}" yet. Choose one, or add it in Manage Courses first.`)) + formHtml(SF, pre, false), {
    ok: "Create account",
    onOk: async f => {
      const b = collect(SF, f, false), d = await send("POST", "/students", b);
      if (!d.success) return d.message || "Could not create the student";
      const l = await send("PATCH", "/admissions/" + id, { student: d.student._id });
      if (!l.success) toast("Student created, but the application could not be marked: " + (l.message || ""), 1);
      setTimeout(() => {
        loadAdmissions();
        modal("Student account created", `<p>${esc(b.name)} can now sign in. Note these down: the password is not shown again.</p><p>Username: <b>${esc(b.username)}</b><br>Password: <b>${esc(b.password)}</b></p>`);
      }, 0);
    }
  });
  const pw = $("#modal").querySelector("[name=password]"); pw.type = "text"; // the admin has to pass it on, so let them read it
  const sid = $("#modal").querySelector("[name=studentId]"), un = $("#modal").querySelector("[name=username]");
  sid.oninput = () => { if (!un.dataset.own) un.value = sid.value; }; un.oninput = () => { un.dataset.own = 1; };
  sid.focus();
}
async function delAdmission(id) {
  const a = ADM.find(x => x._id === id);
  if (!await ask(`Delete ${a.name}'s application (${a.trackingId}) and its ${(a.documents || []).length} document(s)? This cannot be undone.`)) return;
  const d = await send("DELETE", "/admissions/" + id); toast(d.success ? "Application deleted" : d.message || "Failed", !d.success); loadAdmissions();
}
