// Assignments with files: teachers post them, students hand in work, teachers mark it,
// admins watch everything. Mounted at /api/assignments. Every rule is checked here, on the
// server: who may see an assignment, open a file, hand in, replace, mark or delete.

const express = require("express");
const router = express.Router();

const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Student = require("../models/Student");
const Subject = require("../models/Subject");
const Faculty = require("../models/Faculty");
const Course = require("../models/Course");
const files = require("../lib/files");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope || e instanceof files.FileError) return res.status(e.status || 400).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Assignments:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const id = (v, what = "item") => { need(OID.test(String(v || "")), `That ${what} doesn't exist.`, 404); return String(v); };
const deadline = (a) => Assignment.deadline(a);
const fileOut = (f) => ({ id: f.id, name: f.name, size: f.size, type: f.type });

// null = admin (everything), otherwise the subject ids this teacher teaches
async function mySubjects(req) {
  if (req.user.role === "admin") return null;
  const f = await Faculty.findOne({ user: req.user.id }).select("subjects").lean();
  return f ? f.subjects.map(String) : [];
}
const owns = (ids, subject) => ids === null || ids.includes(String(subject && subject._id ? subject._id : subject));
async function staffAssignment(req, aid) {
  const a = await Assignment.findById(id(aid, "assignment"));
  need(a, "That assignment doesn't exist.", 404);
  need(owns(await mySubjects(req), a.subject), "You don't teach this subject.", 403);
  return a;
}
async function myStudent(req) {
  const s = await Student.findOne({ user: req.user.id });
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  return s;
}
async function studentAssignment(req, aid) {
  const s = await myStudent(req), a = await Assignment.findById(id(aid, "assignment"));
  need(a && s.course && String(a.course) === String(s.course) && a.semester === s.semester, "That assignment doesn't exist.", 404);
  return [s, a];
}

// What a student sees as the state of their work
function shown(a, sub, now = new Date()) {
  if (!sub) return now > deadline(a) ? "Overdue" : "Not Submitted";
  if ((sub.status || "Submitted") === "Submitted" && sub.late) return "Late Submission";
  return sub.status || "Submitted";
}
// May this student hand in (or replace) now? -> { ok, why, late }
function canHandIn(a, sub, now = new Date()) {
  const past = now > deadline(a), st = sub && (sub.status || "Submitted");
  if (st === "Evaluated") return { ok: false, why: "This has been marked already." };
  if (st === "Under Review") return { ok: false, why: "Your teacher is checking this now, so it can't be changed." };
  if (st === "Resubmission Required") return { ok: true, late: false };
  if (sub) {
    if (!a.allowResubmit) return { ok: false, why: "This assignment can't be changed after handing in." };
    if (past) return { ok: false, why: "The deadline has passed, so your work can't be changed." };
    return { ok: true, late: false };
  }
  if (past && !a.allowLate) return { ok: false, why: "The deadline has passed and late work isn't accepted." };
  return { ok: true, late: past };
}

// teacher names per subject, for showing who set the work
async function teachersBySubject(subjectIds) {
  const fac = await Faculty.find({ subjects: { $in: subjectIds } }).select("name subjects user").lean();
  const m = {};
  fac.forEach((f) => f.subjects.forEach((s) => { (m[String(s)] = m[String(s)] || []).push(f.name); }));
  return { bySubject: m, byUser: Object.fromEntries(fac.map((f) => [String(f.user), f.name])) };
}

/* ======================================================================= STUDENTS */

router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id }).lean();
  if (!s || !s.course || !s.semester) return res.json({ success: true, items: [], note: "Your course and semester haven't been set yet." });
  const list = await Assignment.find({ course: s.course, semester: s.semester }).populate("subject", "name code").sort({ dueDate: 1 }).lean();
  const subs = await Submission.find({ student: s._id, assignment: { $in: list.map((a) => a._id) } }).lean();
  const mine = Object.fromEntries(subs.map((x) => [String(x.assignment), x]));
  const t = await teachersBySubject(list.map((a) => a.subject && a.subject._id).filter(Boolean));
  const now = new Date();
  const items = list.map((a) => {
    const sub = mine[String(a._id)], st = shown(a, sub, now), can = canHandIn(a, sub, now), marked = sub && sub.status === "Evaluated";
    return {
      _id: a._id, title: a.title, description: a.description || "", subject: a.subject, dueDate: a.dueDate, deadline: deadline(a),
      maxMarks: a.maxMarks || 10, allowLate: !!a.allowLate, allowResubmit: a.allowResubmit !== false, files: (a.files || []).map(fileOut), postedAt: a.createdAt,
      teacher: (a.postedBy && t.byUser[String(a.postedBy)]) || ((a.subject && t.bySubject[String(a.subject._id)]) || []).join(", "),
      status: st, canSubmit: can.ok, cannot: can.ok ? "" : can.why, willBeLate: !!can.late,
      submission: sub ? {
        _id: sub._id, files: (sub.files || []).map(fileOut), comment: sub.comment || "", submittedAt: sub.submittedAt || sub.createdAt, late: !!sub.late,
        legacy: !(sub.files || []).length, marks: marked ? sub.marks : undefined, feedback: marked || sub.status === "Resubmission Required" ? sub.feedback || "" : "",
        evaluatedAt: marked ? sub.evaluatedAt : undefined, replaced: (sub.history || []).length,
      } : null,
    };
  });
  res.json({ success: true, items });
}));

const handInLimit = rateLimit({ windowMs: 10 * 60e3, max: 30, key: (req) => "hand-in:" + req.user.id, message: "Too many uploads in a short time. Wait a few minutes." });

router.post("/:id/submit", protect, authorize("student"), handInLimit, files.receive("files"), wrap(async (req, res) => {
  const [s, a] = await studentAssignment(req, req.params.id);
  const sub = await Submission.findOne({ assignment: a._id, student: s._id }), can = canHandIn(a, sub);
  need(can.ok, can.why, 409);
  need((req.files || []).length, "Attach at least one file.");
  const comment = String(req.body.comment || "").trim().slice(0, 1000);
  const saved = await files.store(req.files, { kind: "submission", assignment: a._id, student: s._id });
  const old = sub ? sub.files.map((f) => f.id) : [];
  const doc = sub || new Submission({ assignment: a._id, student: s._id });
  if (sub && (sub.files.length || sub.comment)) doc.history.push({ at: sub.submittedAt || sub.createdAt, files: sub.files.map((f) => f.name), comment: sub.comment, late: sub.late });
  Object.assign(doc, { files: saved, comment, submittedAt: new Date(), late: !!can.late, status: "Submitted", marks: undefined, evaluatedBy: undefined, evaluatedAt: undefined });
  try { await doc.save(); } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
  await files.remove(old);
  record(req, { action: sub ? "resubmit" : "submit", entity: "Submission", entityId: doc._id, summary: `${s.name} (${s.studentId}) handed in “${a.title}”${can.late ? " late" : ""}`, details: { files: saved.map((f) => f.name) } });
  res.status(sub ? 200 : 201).json({ success: true, message: can.late ? "Handed in. It is marked as late." : sub ? "Your work has been replaced." : "Handed in." });
}));

// take a hand-in back before the deadline, while nobody has started checking it
router.delete("/:id/submission", protect, authorize("student"), wrap(async (req, res) => {
  const [s, a] = await studentAssignment(req, req.params.id);
  const sub = await Submission.findOne({ assignment: a._id, student: s._id });
  need(sub, "There's nothing handed in to take back.", 404);
  need((sub.status || "Submitted") === "Submitted" && new Date() <= deadline(a), "This can't be taken back any more.", 409);
  await files.remove(sub.files.map((f) => f.id)); await sub.deleteOne();
  record(req, { action: "withdraw", entity: "Submission", entityId: sub._id, summary: `${s.name} (${s.studentId}) took back their work for “${a.title}”` });
  res.json({ success: true, message: "Taken back." });
}));

/* ======================================================================= FILES (each download is checked) */

router.get("/:id/files/:file", protect, wrap(async (req, res) => {
  const a = await Assignment.findById(id(req.params.id, "assignment")).lean();
  need(a, "That file is no longer available.", 404);
  if (req.user.role === "student") { const s = await myStudent(req); need(String(a.course) === String(s.course) && a.semester === s.semester, "That file is no longer available.", 404); }
  else need(owns(await mySubjects(req), a.subject), "You don't teach this subject.", 403);
  const f = (a.files || []).find((x) => String(x.id) === req.params.file);
  need(f, "That file is no longer available.", 404);
  await files.send(res, f.id, f.name);
}));

router.get("/submissions/:sid/files/:file", protect, wrap(async (req, res) => {
  const sub = await Submission.findById(id(req.params.sid, "file")).lean();
  need(sub, "That file is no longer available.", 404);
  if (req.user.role === "student") { const s = await myStudent(req); need(String(sub.student) === String(s._id), "That file is no longer available.", 404); }
  else { const a = await Assignment.findById(sub.assignment).select("subject").lean(); need(a && owns(await mySubjects(req), a.subject), "You don't teach this subject.", 403); }
  const f = (sub.files || []).find((x) => String(x.id) === req.params.file);
  need(f, "That file is no longer available.", 404);
  await files.send(res, f.id, f.name);
}));

/* ======================================================================= TEACHERS AND ADMIN */

const staff = [protect, authorize("admin", "faculty")];
const yes = (v) => v === true || v === "true" || v === "on" || v === "1";

function readForm(body, old) {
  const out = {};
  if (body.title !== undefined || !old) { out.title = String(body.title || "").trim(); need(out.title, "Give the assignment a title."); need(out.title.length <= 150, "Keep the title under 150 characters."); }
  if (body.description !== undefined) { out.description = String(body.description).trim(); need(out.description.length <= 5000, "Keep the description under 5,000 characters."); }
  if (body.dueDate !== undefined || !old) { const d = new Date(body.dueDate); need(body.dueDate && !isNaN(d), "Choose a valid deadline."); out.dueDate = d; }
  if (body.maxMarks !== undefined && body.maxMarks !== "") { const m = Number(body.maxMarks); need(Number.isFinite(m) && m >= 1 && m <= 1000, "Maximum marks must be between 1 and 1,000."); out.maxMarks = Math.round(m * 2) / 2; }
  if (body.allowLate !== undefined) out.allowLate = yes(body.allowLate);
  if (body.allowResubmit !== undefined) out.allowResubmit = yes(body.allowResubmit);
  return out;
}

// counts for a list of assignments: class size, handed in, waiting to be marked, marked
async function stats(list) {
  const groups = {};
  for (const a of list) groups[`${a.course}|${a.semester}`] = { course: a.course, semester: a.semester };
  const sizes = {};
  await Promise.all(Object.entries(groups).map(async ([k, g]) => { sizes[k] = await Student.countDocuments({ course: g.course, semester: g.semester }); }));
  const agg = await Submission.aggregate([{ $match: { assignment: { $in: list.map((a) => a._id) } } }, { $group: { _id: { a: "$assignment", s: { $ifNull: ["$status", "Submitted"] } }, n: { $sum: 1 }, late: { $sum: { $cond: ["$late", 1, 0] } } } }]);
  const by = {};
  agg.forEach((g) => { const o = (by[String(g._id.a)] = by[String(g._id.a)] || { submitted: 0, toMark: 0, reviewing: 0, marked: 0, redo: 0, late: 0 }); o.submitted += g.n; o.late += g.late; if (g._id.s === "Submitted") o.toMark += g.n; if (g._id.s === "Under Review") o.reviewing += g.n; if (g._id.s === "Evaluated") o.marked += g.n; if (g._id.s === "Resubmission Required") o.redo += g.n; });
  return (a) => ({ students: sizes[`${a.course}|${a.semester}`] || 0, ...(by[String(a._id)] || { submitted: 0, toMark: 0, reviewing: 0, marked: 0, redo: 0, late: 0 }) });
}

router.get("/", ...staff, wrap(async (req, res) => {
  const ids = await mySubjects(req), f = {};
  if (ids !== null) f.subject = { $in: ids };
  if (req.query.subject) { need(owns(ids, id(req.query.subject, "subject")), "You don't teach this subject.", 403); f.subject = req.query.subject; }
  const list = await Assignment.find(f).populate("subject", "name code semester").populate("course", "name code").sort({ dueDate: -1 }).lean();
  const count = await stats(list), t = await teachersBySubject(list.map((a) => a.subject && a.subject._id).filter(Boolean));
  res.json({ success: true, items: list.map((a) => ({ ...a, deadline: deadline(a), files: (a.files || []).map(fileOut), teacher: (a.postedBy && t.byUser[String(a.postedBy)]) || "", counts: count(a) })) });
}));

router.post("/", ...staff, files.receive("files"), wrap(async (req, res) => {
  const ids = await mySubjects(req), subject = id(req.body.subject, "subject");
  need(owns(ids, subject), "You don't teach this subject.", 403);
  const sub = await Subject.findById(subject); need(sub, "Choose a valid subject.");
  const data = readForm(req.body);
  const saved = await files.store(req.files, { kind: "assignment" });
  try {
    const a = await Assignment.create({ ...data, subject: sub._id, course: sub.course, semester: sub.semester, files: saved, postedBy: req.user.id });
    record(req, { action: "create", entity: "Assignment", entityId: a._id, summary: `Posted “${a.title}” for ${sub.name} (${sub.code})`, details: { dueDate: a.dueDate, files: saved.map((f) => f.name) } });
    res.status(201).json({ success: true, item: a, message: "Assignment posted. The class can see it now." });
  } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
}));

router.put("/:id", ...staff, files.receive("files"), wrap(async (req, res) => {
  const a = await staffAssignment(req, req.params.id), before = a.toObject(), data = readForm(req.body, a);
  if (data.maxMarks !== undefined) {
    const top = await Submission.findOne({ assignment: a._id, marks: { $gt: data.maxMarks } }).select("_id").lean();
    need(!top, "Some students already have more marks than that. Change their marks first.");
  }
  const drop = String(req.body.removeFiles || "").split(",").filter((x) => OID.test(x));
  const keep = a.files.filter((f) => !drop.includes(String(f.id)));
  need(keep.length + (req.files || []).length <= files.MAX_FILES, `An assignment can have at most ${files.MAX_FILES} files.`);
  const saved = await files.store(req.files, { kind: "assignment" });
  Object.assign(a, data, { files: keep.concat(saved) });
  try { await a.save(); } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
  await files.remove(before.files.filter((f) => drop.includes(String(f.id))).map((f) => f.id));
  const changes = ["title", "description", "dueDate", "maxMarks", "allowLate", "allowResubmit"].filter((k) => String(before[k]) !== String(a[k])).map((k) => ({ field: k, from: before[k], to: a[k] }));
  if (drop.length || saved.length) changes.push({ field: "files", from: before.files.map((f) => f.name).join(", "), to: a.files.map((f) => f.name).join(", ") });
  record(req, { action: "update", entity: "Assignment", entityId: a._id, summary: `Changed “${a.title}”`, changes });
  res.json({ success: true, item: a, message: "Changes saved." });
}));

router.delete("/:id", ...staff, wrap(async (req, res) => {
  const a = await staffAssignment(req, req.params.id);
  const subs = await Submission.find({ assignment: a._id }).select("files").lean();
  if (req.user.role !== "admin") need(!subs.length || req.query.confirm === "yes", `${subs.length} student(s) have handed in work. Deleting removes it too.`, 409);
  await files.remove(a.files.map((f) => f.id).concat(subs.flatMap((s) => (s.files || []).map((f) => f.id))));
  await Submission.deleteMany({ assignment: a._id }); await a.deleteOne();
  record(req, { action: "delete", entity: "Assignment", entityId: a._id, summary: `Deleted “${a.title}” and ${subs.length} hand-in(s)` });
  res.json({ success: true, message: "Deleted." });
}));

// the whole class for one assignment, with each student's work
router.get("/:id/submissions", ...staff, wrap(async (req, res) => {
  const a = await staffAssignment(req, req.params.id);
  const [roster, subs] = await Promise.all([
    Student.find({ course: a.course, semester: a.semester }).select("name studentId").sort({ studentId: 1 }).lean(),
    Submission.find({ assignment: a._id }).lean(),
  ]);
  const by = Object.fromEntries(subs.map((s) => [String(s.student), s])), now = new Date();
  const items = roster.map((st) => { const s = by[String(st._id)]; return { student: st, status: shown(a, s, now), submission: s ? { _id: s._id, files: (s.files || []).map(fileOut), comment: s.comment || "", submittedAt: s.submittedAt || s.createdAt, late: !!s.late, status: s.status || "Submitted", marks: s.marks, feedback: s.feedback || "", evaluatedAt: s.evaluatedAt, replaced: (s.history || []).length, legacy: !(s.files || []).length } : null }; });
  res.json({ success: true, assignment: { _id: a._id, title: a.title, maxMarks: a.maxMarks || 10, deadline: deadline(a) }, items });
}));

// mark, ask for a redo, or note that checking has started
router.patch("/submissions/:sid", ...staff, wrap(async (req, res) => {
  const sub = await Submission.findById(id(req.params.sid, "hand-in"));
  need(sub, "That hand-in doesn't exist.", 404);
  const a = await staffAssignment(req, sub.assignment), before = sub.toObject();
  const status = String(req.body.status || "");
  need(["Under Review", "Evaluated", "Resubmission Required"].includes(status), "Choose what to do with this work.");
  const feedback = req.body.feedback === undefined ? sub.feedback : String(req.body.feedback).trim();
  need(!feedback || feedback.length <= 2000, "Keep feedback under 2,000 characters.");
  if (status === "Evaluated") {
    const m = Number(req.body.marks), max = a.maxMarks || 10;
    need(req.body.marks !== "" && req.body.marks != null && Number.isFinite(m) && m >= 0 && m <= max, `Marks must be between 0 and ${max}.`);
    sub.marks = Math.round(m * 2) / 2; sub.evaluatedBy = req.user.id; sub.evaluatedAt = new Date();
  } else if (status === "Resubmission Required") { need(feedback, "Tell the student what to change."); sub.marks = undefined; sub.evaluatedAt = undefined; }
  sub.status = status; sub.feedback = feedback;
  await sub.save();
  const st = await Student.findById(sub.student).select("name studentId").lean();
  record(req, { action: status === "Evaluated" ? "mark" : status === "Resubmission Required" ? "ask-redo" : "review", entity: "Submission", entityId: sub._id,
    summary: `${status === "Evaluated" ? `Gave ${sub.marks}/${a.maxMarks || 10}` : status === "Resubmission Required" ? "Asked for a redo" : "Started checking"}: ${st ? `${st.name} (${st.studentId})` : "student"}, “${a.title}”`,
    changes: ["status", "marks", "feedback"].filter((k) => String(before[k]) !== String(sub[k])).map((k) => ({ field: k, from: before[k], to: sub[k] })) });
  res.json({ success: true, message: status === "Evaluated" ? "Marks saved. The student can see them now." : status === "Resubmission Required" ? "The student has been asked to hand it in again." : "Marked as being checked." });
}));

/* ======================================================================= ADMIN REPORT */

router.get("/report", protect, authorize("admin"), wrap(async (req, res) => {
  const f = {};
  if (req.query.course) f.course = id(req.query.course, "course");
  if (req.query.subject) f.subject = id(req.query.subject, "subject");
  if (req.query.faculty) { const fa = await Faculty.findById(id(req.query.faculty, "teacher")).select("subjects user").lean(); need(fa, "That teacher doesn't exist.", 404); f.$or = [{ subject: { $in: fa.subjects } }, { postedBy: fa.user }]; }
  const list = await Assignment.find(f).populate("subject", "name code").populate("course", "name code").sort({ dueDate: -1 }).lean();
  const count = await stats(list), t = await teachersBySubject(list.map((a) => a.subject && a.subject._id).filter(Boolean)), now = new Date();
  const items = list.map((a) => { const c = count(a); return { _id: a._id, title: a.title, course: a.course, semester: a.semester, subject: a.subject, deadline: deadline(a), open: now <= deadline(a), maxMarks: a.maxMarks || 10, teacher: (a.postedBy && t.byUser[String(a.postedBy)]) || ((a.subject && t.bySubject[String(a.subject._id)]) || []).join(", "), counts: c }; });
  const total = items.reduce((o, x) => { o.assignments++; o.open += x.open ? 1 : 0; o.expected += x.counts.students; o.submitted += x.counts.submitted; o.toMark += x.counts.toMark + x.counts.reviewing; o.marked += x.counts.marked; o.late += x.counts.late; return o; }, { assignments: 0, open: 0, expected: 0, submitted: 0, toMark: 0, marked: 0, late: 0 });
  const [courses, faculty] = await Promise.all([Course.find().select("name code").sort({ name: 1 }).lean(), Faculty.find().select("name facultyId").sort({ name: 1 }).lean()]);
  res.json({ success: true, total, items, courses, faculty });
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
module.exports.forget = async (assignmentIds) => { // used by the old academics routes when they delete
  const subs = await Submission.find({ assignment: { $in: assignmentIds } }).select("files").lean();
  await files.remove(subs.flatMap((s) => (s.files || []).map((f) => f.id)));
};
