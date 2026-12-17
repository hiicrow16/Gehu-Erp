// Semester marks and grades (/api/grades).
//   Teachers (own subjects) and admin: GET /sheet/:subject?attempt=1 · PUT /sheet/:subject  draft marks
//   Admin (exam office):  GET /overview?course&semester · POST /publish/:subject · POST /unpublish/:subject
//                         POST /back-paper/:subject  (opens the next attempt for everyone who failed)
//   Student: GET /me      (grade card: SGPA per semester, CGPA, back papers)
//   Anyone signed in: GET /scale
// attempt 1 = regular exam. A back-paper attempt carries the internal marks over; only the end-semester
// exam is taken again. Published rows are locked until the exam office unpublishes them (with a reason).
const express = require("express");
const router = express.Router();
const SemesterMark = require("../models/SemesterMark");
const Subject = require("../models/Subject");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const User = require("../models/User");
const { record } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");
const grading = require("../lib/grading");

const OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s) { super(m); this.status = s || 400; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  console.error("grades:", e.message); res.status(500).json({ success: false, message: "Something went wrong. Try again." });
});
const staff = [protect, authorize("admin", "faculty")], admin = [protect, authorize("admin")];
const SUB = "name code credits internalMax externalMax course semester";

async function subjectFor(req) {
  need(OID.test(req.params.subject), "Subject not found.", 404);
  const sub = await Subject.findById(req.params.subject).populate("course", "name");
  need(sub, "Subject not found.", 404);
  if (req.user.role !== "admin") {
    const f = await Faculty.findOne({ user: req.user.id }).select("subjects");
    need(f && f.subjects.map(String).includes(String(sub._id)), "You are not assigned to this subject.", 403);
  }
  return sub;
}
const activeIds = async () => (await User.find({ role: "student", isActive: { $ne: false } }).select("_id")).map((u) => u._id);

// Who sits this attempt: the class for attempt 1; for a back paper, whoever has that attempt opened
async function rowsFor(sub, attempt) {
  if (attempt === 1) {
    const students = await Student.find({ course: sub.course._id || sub.course, semester: sub.semester, user: { $in: await activeIds() } }).select("studentId name").sort({ studentId: 1 }).lean();
    const marks = await SemesterMark.find({ subject: sub._id, attempt: 1 }).lean();
    const by = new Map(marks.map((m) => [String(m.student), m]));
    // students who sat it but have since moved semester still show
    const extra = marks.filter((m) => !students.some((s) => String(s._id) === String(m.student)));
    const more = extra.length ? await Student.find({ _id: { $in: extra.map((m) => m.student) } }).select("studentId name").lean() : [];
    return [...students, ...more].map((s) => ({ student: s, mark: by.get(String(s._id)) || null }));
  }
  const marks = await SemesterMark.find({ subject: sub._id, attempt }).populate("student", "studentId name").lean();
  return marks.filter((m) => m.student).sort((a, b) => a.student.studentId.localeCompare(b.student.studentId)).map((m) => ({ student: m.student, mark: m }));
}
const attemptOf = (v) => { const a = Number(v || 1); need(Number.isInteger(a) && a >= 1 && a <= 10, "Choose a valid attempt."); return a; };
const shapeRow = ({ student, mark }) => ({ student: { _id: student._id, studentId: student.studentId, name: student.name }, internal: mark ? mark.internal ?? null : null, external: mark ? mark.external ?? null : null, absent: !!(mark && mark.absent), published: !!(mark && mark.published), grade: mark && mark.published ? mark.grade : null });

router.get("/scale", protect, (req, res) => res.json({ success: true, scale: grading.scale() }));

router.get("/sheet/:subject", ...staff, wrap(async (req, res) => {
  const sub = await subjectFor(req), attempt = attemptOf(req.query.attempt);
  const rows = await rowsFor(sub, attempt);
  const attempts = (await SemesterMark.distinct("attempt", { subject: sub._id })).sort();
  res.json({ success: true, subject: { _id: sub._id, name: sub.name, code: sub.code, credits: sub.credits, course: sub.course && sub.course.name, semester: sub.semester }, attempt, attempts: attempts.length ? attempts : [1], ...grading.maxFor(sub), scale: grading.scale(), rows: rows.map(shapeRow) });
}));

router.put("/sheet/:subject", ...staff, wrap(async (req, res) => {
  const sub = await subjectFor(req), attempt = attemptOf(req.body.attempt), max = grading.maxFor(sub);
  need(Array.isArray(req.body.rows) && req.body.rows.length <= 1000, "Nothing to save.");
  const allowed = new Map((await rowsFor(sub, attempt)).map((r) => [String(r.student._id), r.mark]));
  const num = (v, hi, label, who) => {
    if (v === "" || v === null || v === undefined) return null;
    const n = Number(v); need(Number.isFinite(n) && n >= 0 && n <= hi && Math.round(n * 2) === n * 2, `${who}: ${label} must be from 0 to ${hi} (halves allowed).`);
    return n;
  };
  let saved = 0, locked = 0;
  for (const r of req.body.rows) {
    const id = String(r.student || "");
    if (!allowed.has(id)) continue;
    const cur = allowed.get(id);
    if (cur && cur.published) { locked++; continue; }
    const who = "Row " + (saved + locked + 1);
    const set = { internal: num(r.internal, max.internalMax, "internal marks", who), external: r.absent ? null : num(r.external, max.externalMax, "end-semester marks", who), absent: !!r.absent, course: sub.course._id || sub.course, semester: sub.semester, enteredBy: req.user.id };
    // a back paper keeps the internal marks of the earlier attempt
    if (attempt > 1 && cur) set.internal = cur.internal;
    await SemesterMark.updateOne({ student: id, subject: sub._id, attempt }, { $set: set }, { upsert: true });
    saved++;
  }
  await record(req, { action: "grades.save", entity: "Subject", entityId: sub._id, summary: `Saved ${saved} draft mark(s) for ${sub.code} ${sub.name}${attempt > 1 ? " (back paper, attempt " + attempt + ")" : ""}` });
  res.json({ success: true, saved, locked });
}));

// exam office: which subjects of a class are entered and published
router.get("/overview", ...admin, wrap(async (req, res) => {
  need(OID.test(req.query.course || ""), "Choose a course.");
  const semester = Number(req.query.semester); need(Number.isInteger(semester) && semester >= 1, "Choose a semester.");
  const subs = await Subject.find({ course: req.query.course, semester }).select(SUB).sort({ code: 1 }).lean();
  const out = [];
  for (const s of subs) {
    const attempts = (await SemesterMark.distinct("attempt", { subject: s._id })).sort();
    for (const attempt of attempts.length ? attempts : [1]) {
      const rows = await rowsFor({ ...s, course: s.course }, attempt);
      const marks = rows.map((r) => r.mark).filter(Boolean);
      const complete = marks.filter((m) => m.internal != null && (m.absent || m.external != null)).length;
      const pub = marks.filter((m) => m.published);
      out.push({ subject: { _id: s._id, name: s.name, code: s.code, credits: s.credits }, ...grading.maxFor(s), attempt, students: rows.length, complete, published: pub.length, failed: pub.filter((m) => ["F", "Ab"].includes(m.grade)).length });
    }
  }
  res.json({ success: true, items: out });
}));

router.post("/publish/:subject", ...admin, wrap(async (req, res) => {
  const sub = await subjectFor(req), attempt = attemptOf(req.body.attempt), max = grading.maxFor(sub);
  const rows = await rowsFor(sub, attempt);
  need(rows.length, "There are no students to publish.");
  const missing = rows.filter((r) => !r.mark || r.mark.internal == null || (!r.mark.absent && r.mark.external == null));
  need(!missing.length, `${missing.length} student(s) still need marks (for example ${missing.slice(0, 3).map((r) => r.student.studentId).join(", ")}). Mark absentees as absent.`, 409);
  let n = 0;
  for (const r of rows) {
    if (r.mark.published) continue;
    await SemesterMark.updateOne({ _id: r.mark._id }, { $set: { published: true, publishedAt: new Date(), ...max, credits: sub.credits ?? 4, ...grading.work(r.mark, max) } });
    n++;
  }
  await record(req, { action: "grades.publish", entity: "Subject", entityId: sub._id, summary: `Published ${n} result(s) for ${sub.code} ${sub.name}${attempt > 1 ? " (back paper, attempt " + attempt + ")" : ""}` });
  res.json({ success: true, published: n });
}));

router.post("/unpublish/:subject", ...admin, wrap(async (req, res) => {
  const sub = await subjectFor(req), attempt = attemptOf(req.body.attempt), why = String(req.body.reason || "").trim();
  need(why.length >= 5, "Give the reason for taking the results back (at least 5 characters).");
  need(!(await SemesterMark.exists({ subject: sub._id, attempt: attempt + 1 })), "A back-paper attempt has already been opened after this one; correct that one instead.", 409);
  const r = await SemesterMark.updateMany({ subject: sub._id, attempt, published: true }, { $set: { published: false }, $unset: { publishedAt: 1, grade: 1, points: 1, total: 1, percent: 1 } });
  await record(req, { action: "grades.unpublish", entity: "Subject", entityId: sub._id, summary: `Took back ${r.modifiedCount} result(s) for ${sub.code} ${sub.name}: ${why.slice(0, 200)}` });
  res.json({ success: true, unpublished: r.modifiedCount });
}));

// open the next attempt (a back paper) for every student whose latest published attempt is F or Ab
router.post("/back-paper/:subject", ...admin, wrap(async (req, res) => {
  const sub = await subjectFor(req);
  const all = await SemesterMark.find({ subject: sub._id }).lean();
  const latest = new Map();
  for (const m of all) { const k = String(m.student); if (!latest.has(k) || latest.get(k).attempt < m.attempt) latest.set(k, m); }
  const failed = [...latest.values()].filter((m) => m.published && ["F", "Ab"].includes(m.grade));
  need(![...latest.values()].some((m) => !m.published && m.attempt > 1), "A back-paper attempt is already open for this subject; publish it first.", 409);
  need(failed.length, "Nobody needs a back paper in this subject.", 409);
  for (const m of failed) await SemesterMark.create({ student: m.student, subject: sub._id, course: m.course, semester: m.semester, attempt: m.attempt + 1, internal: m.internal });
  const attempt = Math.max(...failed.map((m) => m.attempt + 1));
  await record(req, { action: "grades.back-paper", entity: "Subject", entityId: sub._id, summary: `Opened a back paper for ${failed.length} student(s) in ${sub.code} ${sub.name}` });
  res.status(201).json({ success: true, students: failed.length, attempt });
}));

async function card(studentId) {
  const rows = await SemesterMark.find({ student: studentId, published: true }).populate("subject", "name code").lean();
  const sum = grading.summarize(rows);
  const clean = (r) => ({ subject: r.subject ? { name: r.subject.name, code: r.subject.code } : { name: "Subject removed", code: "" }, attempt: r.attempt, internal: r.internal, external: r.external, absent: r.absent, internalMax: r.internalMax, externalMax: r.externalMax, total: r.total, percent: r.percent, grade: r.grade, points: r.points, credits: r.credits, publishedAt: r.publishedAt });
  return { cgpa: sum.cgpa, credits: sum.credits, earned: sum.earned, semesters: sum.semesters.map((s) => ({ ...s, subjects: s.subjects.map(clean) })), backPapers: sum.backPapers.map(clean) };
}
router.card = card;

router.get("/me", protect, authorize("student"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id }).select("_id");
  if (!s) return res.json({ success: true, cgpa: null, semesters: [], backPapers: [], scale: grading.scale() });
  res.json({ success: true, ...(await card(s._id)), scale: grading.scale() });
}));

module.exports = router;
