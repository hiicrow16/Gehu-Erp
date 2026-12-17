// Admin: add many students at once from a CSV file. Mounted at /api/student-import.
// POST /preview { csv } checks every row and says what would happen; POST / { csv } creates the valid rows.
// Rows without a password get a random first-time password, returned once so the office can hand them out.

const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const User = require("../models/User");
const Student = require("../models/Student");
const Course = require("../models/Course");
const { parseCsv } = require("../lib/csv");
const { record } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");

const MAX = 2000;
const ALIAS = {
  studentid: "studentId", "student id": "studentId", id: "studentId", roll: "studentId", "roll no": "studentId", "roll number": "studentId", "enrolment no": "studentId", "enrollment no": "studentId",
  name: "name", "full name": "name", "student name": "name", username: "username", login: "username", email: "email", "e-mail": "email", phone: "phone", mobile: "phone",
  course: "course", programme: "course", program: "course", semester: "semester", sem: "semester", department: "department", dept: "department",
  "admission year": "admissionYear", admissionyear: "admissionYear", batch: "admissionYear", year: "admissionYear", password: "password",
};
const ALPHA = "abcdefghjkmnpqrstuvwxyzACDEFHJKLMNPQRTUVWXY3479";
const tempPassword = () => [...crypto.randomBytes(10)].map((b) => ALPHA[b % ALPHA.length]).join("");
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

async function check(csv) {
  const rows = parseCsv(csv || "");
  if (rows.length < 2) return { error: "The file needs a header row and at least one student." };
  if (rows.length > MAX + 1) return { error: `Import at most ${MAX} students at a time.` };
  const head = rows[0].map((h) => ALIAS[h.trim().toLowerCase().replace(/[_.]/g, " ").replace(/\s+/g, " ")] || ALIAS[h.trim().toLowerCase()] || null);
  for (const k of ["studentId", "name"]) if (!head.includes(k)) return { error: `The header row needs a “${k === "studentId" ? "student id" : "name"}” column.` };
  const courses = await Course.find().select("name code").lean(), byKey = {};
  courses.forEach((c) => { byKey[c.name.toLowerCase()] = c; if (c.code) byKey[String(c.code).toLowerCase()] = c; });
  const takenIds = new Set((await Student.find().select("studentId").lean()).map((s) => s.studentId.toLowerCase()));
  const takenUsers = new Set((await User.find().select("username").lean()).map((u) => String(u.username).toLowerCase()));
  const seenIds = new Set(), seenUsers = new Set(), out = [];
  rows.slice(1).forEach((r, i) => {
    const o = {}; head.forEach((k, j) => { if (k) o[k] = clean(r[j], 200); });
    const line = i + 2, why = [];
    const studentId = clean(o.studentId, 40), name = clean(o.name, 120), username = clean(o.username || studentId, 60).toLowerCase();
    if (!studentId) why.push("no student ID");
    if (name.length < 2) why.push("no name");
    if (studentId && (takenIds.has(studentId.toLowerCase()) || seenIds.has(studentId.toLowerCase()))) why.push(`student ID ${studentId} is already ${seenIds.has(studentId.toLowerCase()) ? "earlier in this file" : "on the portal"}`);
    if (username && !/^[a-z0-9._-]{3,60}$/.test(username)) why.push("the username can only have letters, digits, dot, dash and underscore (3 or more)");
    else if (username && (takenUsers.has(username) || seenUsers.has(username))) why.push(`username ${username} is already ${seenUsers.has(username) ? "earlier in this file" : "taken"}`);
    let course = null;
    if (o.course) { course = byKey[o.course.toLowerCase()]; if (!course) why.push(`no course called “${o.course}”`); }
    let semester;
    if (o.semester) { semester = Number(o.semester); if (!Number.isInteger(semester) || semester < 1 || semester > 12) why.push("semester must be 1 to 12"); }
    let admissionYear;
    if (o.admissionYear) { admissionYear = Number(o.admissionYear); if (!Number.isInteger(admissionYear) || admissionYear < 1990 || admissionYear > new Date().getFullYear() + 1) why.push("admission year isn't a real year"); }
    if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) why.push("the e-mail doesn't look right");
    if (o.phone && !/^[+\d][\d\s-]{6,18}$/.test(o.phone)) why.push("the phone number doesn't look right");
    if (o.password && o.password.length < 8) why.push("a password must have at least 8 characters");
    if (studentId) seenIds.add(studentId.toLowerCase());
    if (username) seenUsers.add(username);
    out.push({ line, ok: !why.length, why, row: { studentId, name, username, email: o.email ? o.email.toLowerCase() : undefined, phone: o.phone || undefined, course: course ? course._id : undefined, courseName: course ? course.name : "", semester, department: o.department || undefined, admissionYear, password: o.password || "" } });
  });
  return { rows: out };
}
const summary = (rows) => rows.map((r) => ({ line: r.line, ok: r.ok, why: r.why, studentId: r.row.studentId, name: r.row.name, username: r.row.username, course: r.row.courseName, semester: r.row.semester, password: r.row.password ? "from file" : "made up" }));

router.post("/preview", protect, authorize("admin"), async (req, res) => {
  try {
    const c = await check((req.body || {}).csv);
    if (c.error) return res.status(400).json({ success: false, message: c.error });
    res.json({ success: true, ready: c.rows.filter((r) => r.ok).length, problems: c.rows.filter((r) => !r.ok).length, rows: summary(c.rows) });
  } catch (e) { console.error("Student import:", e); res.status(500).json({ success: false, message: "Server error. Try again." }); }
});

router.post("/", protect, authorize("admin"), async (req, res) => {
  try {
    const c = await check((req.body || {}).csv);
    if (c.error) return res.status(400).json({ success: false, message: c.error });
    const made = [], failed = c.rows.filter((r) => !r.ok).map((r) => ({ line: r.line, studentId: r.row.studentId, why: r.why.join("; ") }));
    for (const r of c.rows.filter((x) => x.ok)) {
      const { password, courseName, ...p } = r.row, pw = password || tempPassword();
      let user = null;
      try {
        user = await User.create({ username: p.username, password: pw, role: "student" });
        await Student.create({ ...p, user: user._id });
        made.push({ studentId: p.studentId, name: p.name, username: p.username, password: password ? "" : pw });
      } catch (e) {
        if (user) await User.deleteOne({ _id: user._id });
        failed.push({ line: r.line, studentId: p.studentId, why: e.code === 11000 ? "the student ID or username was taken just now" : "couldn't be saved" });
      }
    }
    record(req, { action: "student-import", entity: "Student", summary: `Imported ${made.length} student(s) from CSV; ${failed.length} row(s) skipped` });
    res.json({ success: true, message: `Added ${made.length} student${made.length === 1 ? "" : "s"}${failed.length ? `; ${failed.length} row${failed.length === 1 ? "" : "s"} skipped` : ""}.`, made, failed });
  } catch (e) { console.error("Student import:", e); res.status(500).json({ success: false, message: "Server error. Try again." }); }
});

module.exports = router;
