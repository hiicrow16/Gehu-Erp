// Parent view: a student makes a private, read-only link for a parent or guardian (no parent accounts or
// passwords). The parent sees attendance, published results and upcoming exams; nothing can be changed.
//   Student:  GET /links · POST /links {label, days 7|30|90} (the link is shown once) · DELETE /links/:id
//   Public:   POST /view {token}  (the secret goes in the body, not the URL, so it stays out of server logs)
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const ParentLink = require("../models/ParentLink");
const Student = require("../models/Student");
const Attendance = require("../models/Attendance");
const Result = require("../models/Result");
const Exam = require("../models/Exam");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");
const settings = require("../lib/settings");

const MAX_ACTIVE = 3, DAYS = [7, 30, 90], OID = /^[a-f0-9]{24}$/i;
const hash = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error("parent:", e.message); res.status(500).json({ success: false, message: "Something went wrong. Try again." }); });
const me = (req) => Student.findOne({ user: req.user.id }).select("_id name");
const active = () => ({ revokedAt: null, expiresAt: { $gt: new Date() } });
const shape = (l) => ({ _id: l._id, label: l.label || "", expiresAt: l.expiresAt, createdAt: l.createdAt, views: l.views, lastSeenAt: l.lastSeenAt || null });

router.get("/links", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req); if (!s) return res.json({ success: true, items: [] });
  const items = await ParentLink.find({ student: s._id, ...active() }).sort({ createdAt: -1 });
  res.json({ success: true, items: items.map(shape), max: MAX_ACTIVE });
}));

const makeLimit = rateLimit({ windowMs: 24 * 3600 * 1000, max: 10, key: (req) => "plink:" + req.user.id, message: "You've made a lot of links today. Try again tomorrow." });
router.post("/links", protect, authorize("student"), makeLimit, wrap(async (req, res) => {
  const s = await me(req); if (!s) return res.status(404).json({ success: false, message: "Your student record wasn't found." });
  const days = Number(req.body.days), label = String(req.body.label || "").trim().slice(0, 40);
  if (!DAYS.includes(days)) return res.status(400).json({ success: false, message: "Choose how long the link should work: 7, 30 or 90 days." });
  if (await ParentLink.countDocuments({ student: s._id, ...active() }) >= MAX_ACTIVE) return res.status(409).json({ success: false, message: `You can have ${MAX_ACTIVE} links at once. Cancel one first.` });
  const token = crypto.randomBytes(24).toString("base64url");
  const l = await ParentLink.create({ student: s._id, tokenHash: hash(token), label, expiresAt: new Date(Date.now() + days * 86400000) });
  await record(req, { action: "parent-link.create", entity: "ParentLink", entityId: l._id, summary: `${s.name} made a ${days}-day parent link${label ? " (" + label + ")" : ""}` });
  res.status(201).json({ success: true, item: shape(l), token });
}));

router.delete("/links/:id", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req);
  if (!s || !OID.test(req.params.id)) return res.status(404).json({ success: false, message: "Link not found." });
  const l = await ParentLink.findOneAndUpdate({ _id: req.params.id, student: s._id, revokedAt: null }, { revokedAt: new Date() });
  if (!l) return res.status(404).json({ success: false, message: "Link not found." });
  await record(req, { action: "parent-link.cancel", entity: "ParentLink", entityId: l._id, summary: `${s.name} cancelled a parent link` });
  res.json({ success: true });
}));

const viewLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, key: (req) => "pview:" + req.ip, message: "Too many tries. Wait a few minutes." });
router.post("/view", viewLimit, wrap(async (req, res) => {
  const token = String(req.body.token || "");
  const gone = () => res.status(404).json({ success: false, message: "This link doesn't work. It may have expired or been cancelled; ask the student for a new one." });
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return gone();
  const l = await ParentLink.findOneAndUpdate({ tokenHash: hash(token), ...active() }, { $inc: { views: 1 }, lastSeenAt: new Date() }, { new: true });
  if (!l) return gone();
  const s = await Student.findById(l.student).populate("course", "name");
  if (!s) return gone();
  const [att, results, exams] = await Promise.all([
    Attendance.find({ student: s._id }).populate("subject", "name code").select("subject status date").lean(),
    Result.find({ student: s._id, published: true }).populate("subject", "name code").select("subject examTitle marksObtained maxMarks updatedAt").sort({ updatedAt: -1 }).lean(),
    Exam.find({ course: s.course && s.course._id, semester: s.semester, date: { $gte: new Date(Date.now() - 86400000) } }).populate("subject", "name").select("subject title date startTime").sort({ date: 1 }).limit(20).lean(),
  ]);
  const gc = await require("./grades").card(s._id);
  const by = new Map();
  let present = 0, last = null;
  for (const a of att) {
    const k = a.subject ? String(a.subject._id) : "-";
    if (!by.has(k)) by.set(k, { name: a.subject ? a.subject.name : "Subject removed", code: a.subject ? a.subject.code : "", present: 0, total: 0 });
    const x = by.get(k); x.total++; if (a.status === "Present") { x.present++; present++; }
    if (!last || a.date > last) last = a.date;
  }
  res.json({
    success: true,
    student: { name: s.name, studentId: s.studentId, course: s.course ? s.course.name : "", semester: s.semester },
    link: { expiresAt: l.expiresAt },
    minAttendance: settings.live.attendance.warnBelow,
    attendance: { present, total: att.length, lastMarked: last, subjects: [...by.values()].sort((a, b) => a.name.localeCompare(b.name)) },
    grades: { cgpa: gc.cgpa, earned: gc.earned, credits: gc.credits, backPapers: gc.backPapers.map((r) => r.subject.code + " " + r.subject.name), semesters: gc.semesters.map((x) => ({ semester: x.semester, sgpa: x.sgpa, earned: x.earned, credits: x.credits })) },
    results: results.map((r) => ({ subject: r.subject ? r.subject.name : "—", exam: r.examTitle, marks: r.marksObtained, max: r.maxMarks })),
    exams: exams.map((e) => ({ subject: e.subject ? e.subject.name : "—", title: e.title, date: e.date, startTime: e.startTime || "" })),
  });
}));

module.exports = router;
