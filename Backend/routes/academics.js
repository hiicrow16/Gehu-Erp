const express = require("express");
const router = express.Router();

const Student = require("../models/Student");
const Timetable = require("../models/Timetable");
const Exam = require("../models/Exam");
const Result = require("../models/Result");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Subject = require("../models/Subject");
const Faculty = require("../models/Faculty");
const { record: auditRecord } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");

const staff = [protect, authorize("admin", "faculty")];
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    const msg = err.name === "ValidationError" || err.code === 11000 ? err.message : "Server error";
    res.status(err.code === 11000 || err.name === "ValidationError" ? 400 : 500).json({ success: false, message: msg });
  });

// The logged-in student's profile (course + semester decide what they see)
async function me(req, res) {
  const s = await Student.findOne({ user: req.user.id });
  if (!s || !s.course || !s.semester) {
    res.json({ success: true, items: [], note: "Course/semester not assigned yet" });
    return null;
  }
  return s;
}

/* ---------------- STUDENT (own data only) ---------------- */

router.get("/me/timetable", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req, res); if (!s) return;
  const items = await Timetable.find({ course: s.course, semester: s.semester }).populate("subject").sort({ dayOfWeek: 1, startTime: 1 });
  res.json({ success: true, items });
}));

router.get("/me/exams", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req, res); if (!s) return;
  const items = await Exam.find({ course: s.course, semester: s.semester }).populate("subject").sort({ date: 1 });
  res.json({ success: true, items });
}));

// Published results only: unpublished marks never leave the server for students
router.get("/me/results", protect, authorize("student"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id });
  if (!s) return res.json({ success: true, items: [] });
  const items = await Result.find({ student: s._id, published: true }).populate("subject").sort({ updatedAt: -1 });
  res.json({ success: true, items });
}));

router.get("/me/assignments", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req, res); if (!s) return;
  const list = await Assignment.find({ course: s.course, semester: s.semester }).populate("subject").sort({ dueDate: 1 });
  const done = new Set((await Submission.find({ student: s._id })).map((x) => String(x.assignment)));
  const items = list.map((a) => ({ ...a.toObject(), done: done.has(String(a._id)) }));
  res.json({ success: true, items });
}));

// The old "mark as done" buttons. Work is now handed in with files at /api/assignments/:id/submit.
router.post("/assignments/:id/done", protect, authorize("student"), (req, res) => res.status(410).json({ success: false, message: "Hand in your work from the Assignments page." }));
router.delete("/assignments/:id/done", protect, authorize("student"), (req, res) => res.status(410).json({ success: false, message: "Use the Assignments page to take work back." }));

/* ---------------- ADMIN / FACULTY (manage) ---------------- */

// null = unrestricted (admin); otherwise the subject ids this faculty member teaches
async function mySubjectIds(req) {
  if (req.user.role === "admin") return null;
  const f = await Faculty.findOne({ user: req.user.id });
  return f ? f.subjects.map(String) : [];
}
const owns = (ids, subjectId) => ids === null || ids.includes(String(subjectId));
const deny = (res) => res.status(403).json({ success: false, message: "You are not assigned to this subject" });
const bad = (res, m) => res.status(400).json({ success: false, message: m });

// Subjects the caller may manage (faculty: only their own)
router.get("/faculty/subjects", ...staff, wrap(async (req, res) => {
  const ids = await mySubjectIds(req);
  const items = await Subject.find(ids === null ? {} : { _id: { $in: ids } }).populate("course").sort({ name: 1 });
  res.json({ success: true, items });
}));

// Students enrolled for a subject = students of its course + semester
router.get("/faculty/subjects/:id/students", ...staff, wrap(async (req, res) => {
  if (!owns(await mySubjectIds(req), req.params.id)) return deny(res);
  const sub = await Subject.findById(req.params.id);
  if (!sub) return res.status(404).json({ success: false, message: "Subject not found" });
  const items = await Student.find({ course: sub.course, semester: sub.semester }).select("name studentId email phone").sort({ studentId: 1 });
  res.json({ success: true, items });
}));

// Timetable clash check: a class can't overlap another class of the same course and semester, another
// class in the same room, or another class taught by the same teacher, on the same day.
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
async function timetableClash(t, selfId) {
  if (!/^\d{2}:\d{2}$/.test(t.startTime || "") || !/^\d{2}:\d{2}$/.test(t.endTime || "")) return "Enter a start and end time.";
  if (t.endTime <= t.startTime) return "The class must end after it starts.";
  const day = Number(t.dayOfWeek);
  if (!Number.isInteger(day) || day < 0 || day > 6) return "Choose the day.";
  const others = await Timetable.find({ dayOfWeek: day, startTime: { $lt: t.endTime }, endTime: { $gt: t.startTime }, ...(selfId ? { _id: { $ne: selfId } } : {}) }).populate("subject", "name").lean();
  if (!others.length) return null;
  const when = (o) => `${o.subject ? o.subject.name : "another class"} (${DAY[day]} ${o.startTime}–${o.endTime})`;
  const cls = others.find((o) => String(o.course) === String(t.course) && o.semester === t.semester);
  if (cls) return `This class already has ${when(cls)} at that time.`;
  const room = String(t.room || "").trim().toLowerCase();
  const inRoom = room && others.find((o) => String(o.room || "").trim().toLowerCase() === room);
  if (inRoom) return `Room ${String(t.room).trim()} is already used by ${when(inRoom)}.`;
  const teachers = await Faculty.find({ subjects: t.subject }).select("name subjects").lean();
  for (const f of teachers) {
    const mine = new Set(f.subjects.map(String));
    const busy = others.find((o) => o.subject && mine.has(String(o.subject._id)) && String(o.subject._id) !== String(t.subject));
    if (busy) return `${f.name} teaches this subject and already has ${when(busy)} then.`;
  }
  return null;
}

// GET /api/academics/timetable-clashes (admin): clashes already in the timetable, e.g. from before this check existed
router.get("/timetable-clashes", protect, authorize("admin"), wrap(async (req, res) => {
  const all = await Timetable.find().lean(), out = [];
  for (const t of all) { const why = await timetableClash(t, t._id); if (why) out.push({ _id: t._id, dayOfWeek: t.dayOfWeek, startTime: t.startTime, endTime: t.endTime, why }); }
  res.json({ success: true, items: out });
}));

// Timetable / exams are admin-managed (faculty can view their own subjects'); assignments are faculty-managed.
// course + semester are always taken from the chosen subject, never trusted from the request.
function crud(path, Model, fields, writeRoles) {
  router.get(`/${path}`, ...staff, wrap(async (req, res) => {
    const ids = await mySubjectIds(req);
    const f = {};
    if (req.query.course) f.course = req.query.course;
    if (req.query.semester) f.semester = Number(req.query.semester);
    if (ids !== null) f.subject = { $in: ids };
    let items = await Model.find(f).populate("subject").sort({ createdAt: -1 });
    if (path === "assignments") {
      const done = await Submission.aggregate([{ $match: { assignment: { $in: items.map((x) => x._id) } } }, { $group: { _id: "$assignment", n: { $sum: 1 } } }]);
      const n = Object.fromEntries(done.map((d) => [String(d._id), d.n]));
      items = items.map((x) => ({ ...x.toObject(), doneCount: n[String(x._id)] || 0 }));
    }
    res.json({ success: true, items });
  }));
  router.post(`/${path}`, protect, authorize(...writeRoles), wrap(async (req, res) => {
    if (!owns(await mySubjectIds(req), req.body.subject)) return deny(res);
    const sub = await Subject.findById(req.body.subject);
    if (!sub) return bad(res, "Choose a valid subject");
    const data = {};
    fields.forEach((k) => { if (req.body[k] !== undefined && req.body[k] !== "") data[k] = req.body[k]; });
    data.course = sub.course;
    data.semester = sub.semester;
    if (path === "assignments") data.postedBy = req.user.id;
    if (path === "timetable") { const why = await timetableClash(data); if (why) return res.status(409).json({ success: false, message: why }); }
    const item = await Model.create(data);
    res.status(201).json({ success: true, item });
  }));
  router.put(`/${path}/:id`, protect, authorize(...writeRoles), wrap(async (req, res) => {
    const doc = await Model.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    const ids = await mySubjectIds(req), subject = req.body.subject || doc.subject;
    if (!owns(ids, doc.subject) || !owns(ids, subject)) return deny(res);
    const sub = await Subject.findById(subject);
    if (!sub) return bad(res, "Choose a valid subject");
    fields.forEach((k) => { if (req.body[k] !== undefined) doc[k] = req.body[k] === "" ? undefined : req.body[k]; });
    doc.course = sub.course;
    doc.semester = sub.semester;
    if (path === "timetable") { const why = await timetableClash(doc, doc._id); if (why) return res.status(409).json({ success: false, message: why }); }
    await doc.save();
    res.json({ success: true, item: doc });
  }));
  router.delete(`/${path}/:id`, protect, authorize(...writeRoles), wrap(async (req, res) => {
    const doc = await Model.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    if (!owns(await mySubjectIds(req), doc.subject)) return deny(res);
    await doc.deleteOne();
    if (path === "assignments") { await require("./assignments").forget([doc._id]); await require("../lib/files").remove((doc.files || []).map((f) => f.id)); await Submission.deleteMany({ assignment: doc._id }); }
    res.json({ success: true });
  }));
}
crud("timetable", Timetable, ["subject", "dayOfWeek", "startTime", "endTime", "room"], ["admin"]);
crud("exams", Exam, ["subject", "title", "date", "startTime", "venue"], ["admin"]);
crud("assignments", Assignment, ["subject", "title", "description", "dueDate"], ["admin", "faculty"]);

// Which students have marked an assignment as done
router.get("/assignments/:id/done-by", ...staff, wrap(async (req, res) => {
  const a = await Assignment.findById(req.params.id);
  if (!a) return res.status(404).json({ success: false, message: "Assignment not found" });
  if (!owns(await mySubjectIds(req), a.subject)) return deny(res);
  const list = await Submission.find({ assignment: a._id }).select("student createdAt").lean();
  res.json({ success: true, items: list.map((x) => ({ student: x.student, at: x.createdAt })) });
}));

// Single result by roll number (admin page)
router.post("/results", ...staff, wrap(async (req, res) => {
  const { studentId, subject, examTitle, marksObtained, maxMarks, published } = req.body;
  if (!owns(await mySubjectIds(req), subject)) return deny(res);
  const sub = await Subject.findById(subject);
  const st = await Student.findOne({ studentId: String(studentId || "").trim() });
  if (!sub || !st) return res.status(404).json({ success: false, message: "Subject or student not found" });
  if (String(st.course) !== String(sub.course) || st.semester !== sub.semester) return bad(res, "That student is not in this subject's course/semester");
  if (Number(marksObtained) > Number(maxMarks)) return bad(res, "Marks cannot exceed max marks");
  const was = await Result.findOne({ student: st._id, subject, examTitle });
  const item = await Result.findOneAndUpdate(
    { student: st._id, subject, examTitle },
    { marksObtained, maxMarks, published: !!published },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true }
  );
  const label = `${st.studentId} - ${st.name}`, ch = [];
  if (!was || was.marksObtained !== item.marksObtained) ch.push({ label, field: "marks", from: was ? was.marksObtained : "none", to: item.marksObtained });
  if ((was ? was.published : false) !== item.published) ch.push({ label, field: "published", from: was ? was.published : false, to: item.published });
  if (ch.length) await auditRecord(req, { action: "enter-marks", entity: "Result", entityId: subject, summary: `Entered ${sub.name} marks for "${examTitle}" - ${label}`, changes: ch });
  res.status(201).json({ success: true, item });
}));

// Whole class at once (faculty portal): entries = [{ student: <_id>, marks }]; blank marks are skipped
router.post("/results/bulk", ...staff, wrap(async (req, res) => {
  const { subject, examTitle, maxMarks, published, entries } = req.body;
  if (!owns(await mySubjectIds(req), subject)) return deny(res);
  const sub = await Subject.findById(subject);
  const max = Number(maxMarks);
  if (!sub || !String(examTitle || "").trim() || !(max > 0) || !Array.isArray(entries)) return bad(res, "Subject, exam name, max marks and entries are required");
  const valid = new Set((await Student.find({ course: sub.course, semester: sub.semester }).select("_id")).map((s) => String(s._id)));
  const ops = [];
  for (const e of entries) {
    if (e.marks === "" || e.marks == null) continue;
    const m = Number(e.marks);
    if (!valid.has(String(e.student)) || isNaN(m) || m < 0 || m > max) return bad(res, "Invalid marks entry (must be between 0 and max marks)");
    ops.push({ updateOne: { filter: { student: e.student, subject, examTitle: String(examTitle).trim() }, update: { $set: { marksObtained: m, maxMarks: max, published: !!published } }, upsert: true } });
  }
  const prevRows = await Result.find({ subject, examTitle: String(examTitle).trim(), student: { $in: ops.map((o) => o.updateOne.filter.student) } }).populate("student", "name studentId");
  const prev = Object.fromEntries(prevRows.map((r) => [String(r.student._id), r]));
  if (ops.length) await Result.bulkWrite(ops);
  const changes = [];
  const nameOf = Object.fromEntries((await Student.find({ _id: { $in: ops.map((o) => o.updateOne.filter.student) } }).select("name studentId")).map((x) => [String(x._id), `${x.studentId} - ${x.name}`]));
  ops.forEach((o) => {
    const sid = String(o.updateOne.filter.student), p = prev[sid], n = o.updateOne.update.$set, label = nameOf[sid];
    if (!p || p.marksObtained !== n.marksObtained) changes.push({ label, field: "marks", from: p ? p.marksObtained : "none", to: n.marksObtained });
    if (p && p.maxMarks !== n.maxMarks) changes.push({ label, field: "max marks", from: p.maxMarks, to: n.maxMarks });
    if ((p ? p.published : false) !== n.published) changes.push({ label, field: "published", from: p ? p.published : false, to: n.published });
  });
  if (changes.length) await auditRecord(req, { action: "enter-marks", entity: "Result", entityId: subject, summary: `Entered ${sub.name} marks for "${String(examTitle).trim()}" (${ops.length} students, ${changes.length} change(s))${published ? ", published" : ", saved as draft"}`, changes });
  res.json({ success: true, saved: ops.length });
}));

router.get("/results", ...staff, wrap(async (req, res) => {
  const ids = await mySubjectIds(req);
  const f = {};
  if (req.query.subject) { if (!owns(ids, req.query.subject)) return deny(res); f.subject = req.query.subject; }
  else if (ids !== null) f.subject = { $in: ids };
  if (req.query.examTitle) f.examTitle = req.query.examTitle;
  const items = await Result.find(f).populate("subject").populate("student", "name studentId").sort({ updatedAt: -1 }).limit(500);
  res.json({ success: true, items });
}));

// Publish every draft result for a subject + exam in one go
router.put("/results/publish", ...staff, wrap(async (req, res) => {
  const { subject, examTitle } = req.body;
  if (!owns(await mySubjectIds(req), subject)) return deny(res);
  const drafts = await Result.find({ subject, examTitle, published: false }).populate("student", "name studentId");
  const r = await Result.updateMany({ subject, examTitle }, { published: true });
  if (drafts.length) await auditRecord(req, { action: "publish-results", entity: "Result", entityId: subject, summary: `Published ${drafts.length} result(s) for "${examTitle}"`, changes: drafts.map((x) => ({ label: x.student ? `${x.student.studentId} - ${x.student.name}` : String(x.student), field: "published", from: false, to: true })) });
  res.json({ success: true, published: r.modifiedCount });
}));

router.delete("/results/:id", ...staff, wrap(async (req, res) => {
  const doc = await Result.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false, message: "Not found" });
  if (!owns(await mySubjectIds(req), doc.subject)) return deny(res);
  const owner = await Student.findById(doc.student).select("name studentId");
  await doc.deleteOne();
  await auditRecord(req, { action: "delete-result", entity: "Result", entityId: doc.subject, summary: `Deleted result "${doc.examTitle}" for ${owner ? owner.studentId + " - " + owner.name : "a student"}`, changes: [{ label: owner ? `${owner.studentId} - ${owner.name}` : "student", field: "marks", from: doc.marksObtained, to: "deleted" }] });
  res.json({ success: true });
}));

module.exports = router;
