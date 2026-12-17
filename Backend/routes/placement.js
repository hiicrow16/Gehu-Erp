// Placement: the admin office posts drives (company, role, package, who may apply, deadline); students
// see the drives they're eligible for, apply with an optional CV, and follow their status; the office
// shortlists and announces results. Mounted at /api/placement. Every rule is checked here.

const express = require("express");
const router = express.Router();
const Drive = require("../models/Drive");
const Application = require("../models/Application");
const Student = require("../models/Student");
const Course = require("../models/Course");
const Attendance = require("../models/Attendance");
const files = require("../lib/files");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i, STATUSES = ["Applied", "Shortlisted", "Selected", "Not selected"];
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope || e instanceof files.FileError) return res.status(e.status || 400).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Placement:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const id = (v, w = "drive") => { need(OID.test(String(v || "")), `That ${w} doesn't exist.`, 404); return String(v); };
const endOf = (d) => new Date(d.getTime() + 864e5 - 1);
const isOpen = (d, now = new Date()) => !d.closed && now <= endOf(d.deadline);
function day(v, what, optional) {
  const s = String(v || "");
  if (!s && optional) return null;
  need(/^\d{4}-\d{2}-\d{2}$/.test(s), `Choose the ${what}.`);
  const d = new Date(s + "T00:00:00Z");
  need(!isNaN(d) && d.toISOString().slice(0, 10) === s, `Choose a real ${what}.`);
  return d;
}
async function attendancePct(studentId) {
  const [r] = await Attendance.aggregate([{ $match: { student: studentId } }, { $group: { _id: null, t: { $sum: 1 }, p: { $sum: { $cond: [{ $eq: ["$status", "Present"] }, 1, 0] } } } }]);
  return r && r.t ? Math.round((r.p / r.t) * 1000) / 10 : null;
}
// why a student can't apply, or null
function blocker(d, s, pct) {
  if (d.courses.length && !d.courses.some((c) => String(c) === String(s.course && s.course._id ? s.course._id : s.course))) return "This drive isn't open to your course.";
  if (d.semesters.length && !d.semesters.includes(s.semester)) return `Only for semester ${d.semesters.join(", ")}.`;
  if (d.minAttendance && (pct === null || pct < d.minAttendance)) return `Needs at least ${d.minAttendance}% attendance; yours is ${pct === null ? "not on record yet" : pct + "%"}.`;
  return null;
}
async function names(ids) { const m = {}; (await Course.find({ _id: { $in: ids } }).select("name").lean()).forEach((c) => (m[c._id] = c.name)); return m; }
const driveOut = (d, cm, extra = {}) => ({
  _id: d._id, company: d.company, role: d.role, kind: d.kind, package: d.package, location: d.location, description: d.description,
  courses: d.courses.map((c) => ({ _id: c, name: cm[c] || "Course removed" })), semesters: d.semesters, minAttendance: d.minAttendance,
  deadline: d.deadline, driveDate: d.driveDate, open: isOpen(d), closed: d.closed, resultsOut: d.resultsOut, createdAt: d.createdAt, ...extra,
});

/* ---------------- students ---------------- */
async function me(req) { const s = await Student.findOne({ user: req.user.id }).lean(); need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404); return s; }

router.get("/drives", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req), pct = await attendancePct(s._id);
  const drives = await Drive.find({}).sort({ deadline: -1 }).limit(200).lean();
  const apps = {}; (await Application.find({ student: s._id }).lean()).forEach((a) => (apps[a.drive] = a));
  const cm = await names([...new Set(drives.flatMap((d) => d.courses.map(String)))]);
  const items = drives.map((d) => {
    // a student sees open drives (with why they can't apply, if so) and anything they applied to;
    // "Selected" / "Not selected" stay hidden until the office announces results
    return { d, a: apps[d._id], why: blocker(d, s, pct) };
  }).filter((x) => x.a || isOpen(x.d)).map(({ d, a, why }) => driveOut(d, cm, {
    eligible: !why, why, mine: a ? { _id: a._id, status: a.status === "Applied" || a.status === "Withdrawn" || d.resultsOut || a.status === "Shortlisted" ? a.status : "Applied", note: d.resultsOut || a.status === "Shortlisted" ? a.note : "", resume: a.resume && a.resume.name, appliedAt: a.createdAt } : null,
  }));
  res.json({ success: true, attendance: pct, items });
}));

const applyLimit = rateLimit({ windowMs: 3600 * 1000, max: 30, key: (req) => "plc:" + req.user.id, message: "Too many tries. Wait a while." });
router.post("/drives/:id/apply", protect, authorize("student"), applyLimit, files.receive("resume"), wrap(async (req, res) => {
  const s = await me(req), d = await Drive.findById(id(req.params.id));
  need(d, "That drive doesn't exist.", 404);
  need(isOpen(d), "Applications for this drive are closed.", 409);
  const pct = await attendancePct(s._id), why = blocker(d, s, pct);
  need(!why, why, 403);
  need((req.files || []).length <= 1, "Attach one CV file.");
  const old = await Application.findOne({ drive: d._id, student: s._id });
  need(!old || old.status === "Withdrawn", "You've already applied to this drive.", 409);
  const f = req.files && req.files[0];
  if (f) need(/\.(pdf|docx?)$/i.test(f.originalname), "Attach the CV as a PDF or Word file.");
  const saved = f ? (await files.store([f], { kind: "cv", drive: d._id, student: s._id }))[0] : null;
  try {
    if (old) { if (old.resume && old.resume.id) await files.remove([old.resume.id]); Object.assign(old, { status: "Applied", resume: saved || undefined, attendanceAtApply: pct, note: "" }); await old.save(); }
    else await Application.create({ drive: d._id, student: s._id, resume: saved || undefined, attendanceAtApply: pct });
  } catch (e) { if (saved) await files.remove([saved.id]); if (e.code === 11000) throw new Nope("You've already applied to this drive.", 409); throw e; }
  record(req, { action: "placement-apply", entity: "Drive", entityId: d._id, summary: `${s.name} (${s.studentId}) applied to ${d.company}, ${d.role}` });
  res.status(201).json({ success: true, message: `Applied to ${d.company}. You'll see updates here.` });
}));

router.post("/drives/:id/withdraw", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req), d = await Drive.findById(id(req.params.id));
  need(d, "That drive doesn't exist.", 404);
  need(isOpen(d), "Applications are closed, so it can't be withdrawn now. Tell the placement office.", 409);
  const a = await Application.findOneAndUpdate({ drive: d._id, student: s._id, status: "Applied" }, { status: "Withdrawn" });
  need(a, "There's no application to withdraw.", 409);
  res.json({ success: true, message: "Application withdrawn." });
}));

/* ---------------- admin ---------------- */
const admin = [protect, authorize("admin")];
async function fields(b) {
  const o = { company: text(b.company, 120), role: text(b.role, 120), kind: b.kind === "Internship" ? "Internship" : "Full-time", package: text(b.package, 60), location: text(b.location, 120), description: text(b.description, 4000) };
  need(o.company.length >= 2, "Enter the company name.");
  need(o.role.length >= 2, "Enter the role.");
  o.courses = [...new Set((Array.isArray(b.courses) ? b.courses : []).map(String))];
  need(o.courses.every((c) => OID.test(c)), "Choose courses from the list.");
  if (o.courses.length) need((await Course.countDocuments({ _id: { $in: o.courses } })) === o.courses.length, "Choose courses from the list.");
  o.semesters = [...new Set((Array.isArray(b.semesters) ? b.semesters : []).map(Number))].sort((x, y) => x - y);
  need(o.semesters.every((n) => Number.isInteger(n) && n >= 1 && n <= 12), "Semesters are 1 to 12.");
  const m = b.minAttendance === "" || b.minAttendance == null ? 0 : Number(b.minAttendance);
  need(Number.isFinite(m) && m >= 0 && m <= 100, "Minimum attendance is 0 to 100%.");
  o.minAttendance = m;
  o.deadline = day(b.deadline, "last date to apply");
  o.driveDate = day(b.driveDate, "drive date", true);
  if (o.driveDate) need(o.driveDate >= o.deadline, "The drive can't be before the last date to apply.");
  return o;
}

router.get("/admin/drives", ...admin, wrap(async (req, res) => {
  const drives = await Drive.find({}).sort({ deadline: -1 }).limit(300).lean();
  const counts = {};
  (await Application.aggregate([{ $match: { status: { $ne: "Withdrawn" } } }, { $group: { _id: { d: "$drive", s: "$status" }, n: { $sum: 1 } } }])).forEach((r) => { const c = (counts[r._id.d] = counts[r._id.d] || { total: 0 }); c[r._id.s] = r.n; c.total += r.n; });
  const cm = await names([...new Set(drives.flatMap((d) => d.courses.map(String)))]);
  const placed = (await Application.distinct("student", { status: "Selected" })).length;
  res.json({ success: true, placed, items: drives.map((d) => driveOut(d, cm, { counts: counts[d._id] || { total: 0 } })) });
}));

router.post("/admin/drives", ...admin, wrap(async (req, res) => {
  const o = await fields(req.body || {});
  need(o.deadline >= require("../lib/clock").today(), "The last date to apply can't be in the past.");
  const d = await Drive.create({ ...o, createdBy: req.user.id });
  record(req, { action: "placement-drive-add", entity: "Drive", entityId: d._id, summary: `Posted drive: ${d.company}, ${d.role}` });
  res.status(201).json({ success: true, message: "Drive posted. Eligible students can apply now." });
}));

router.put("/admin/drives/:id", ...admin, wrap(async (req, res) => {
  const d = await Drive.findById(id(req.params.id)); need(d, "That drive doesn't exist.", 404);
  Object.assign(d, await fields(req.body || {})); await d.save();
  record(req, { action: "placement-drive-edit", entity: "Drive", entityId: d._id, summary: `Edited drive: ${d.company}, ${d.role}` });
  res.json({ success: true, message: "Saved." });
}));

// POST /admin/drives/:id/state { closed?, resultsOut? }
router.post("/admin/drives/:id/state", ...admin, wrap(async (req, res) => {
  const d = await Drive.findById(id(req.params.id)); need(d, "That drive doesn't exist.", 404);
  const b = req.body || {}, msg = [];
  if (typeof b.closed === "boolean" && b.closed !== d.closed) { d.closed = b.closed; msg.push(b.closed ? "Applications closed." : "Applications open again."); }
  if (typeof b.resultsOut === "boolean" && b.resultsOut !== d.resultsOut) {
    if (b.resultsOut) { const left = await Application.countDocuments({ drive: d._id, status: { $in: ["Applied", "Shortlisted"] } }); need(!left, `${left} applicant${left === 1 ? " is" : "s are"} still “Applied” or “Shortlisted”. Mark each one Selected or Not selected first.`, 409); }
    d.resultsOut = b.resultsOut; msg.push(b.resultsOut ? "Results announced to students." : "Results hidden again.");
  }
  need(msg.length, "Nothing to change.");
  await d.save();
  record(req, { action: "placement-drive-state", entity: "Drive", entityId: d._id, summary: `${d.company}: ${msg.join(" ")}` });
  res.json({ success: true, message: msg.join(" ") });
}));

router.delete("/admin/drives/:id", ...admin, wrap(async (req, res) => {
  const d = await Drive.findById(id(req.params.id)); need(d, "That drive doesn't exist.", 404);
  need(!(await Application.exists({ drive: d._id, status: { $ne: "Withdrawn" } })), "Students have applied to this drive. Close it instead of removing it.", 409);
  const apps = await Application.find({ drive: d._id }).lean();
  await files.remove(apps.filter((a) => a.resume && a.resume.id).map((a) => a.resume.id));
  await Application.deleteMany({ drive: d._id }); await d.deleteOne();
  record(req, { action: "placement-drive-delete", entity: "Drive", entityId: d._id, summary: `Removed drive: ${d.company}, ${d.role}` });
  res.json({ success: true, message: "Drive removed." });
}));

router.get("/admin/drives/:id/applicants", ...admin, wrap(async (req, res) => {
  const d = await Drive.findById(id(req.params.id)).lean(); need(d, "That drive doesn't exist.", 404);
  const apps = await Application.find({ drive: d._id, status: { $ne: "Withdrawn" } }).sort({ createdAt: 1 }).lean();
  const sm = {}; (await Student.find({ _id: { $in: apps.map((a) => a.student) } }).populate("course", "name").select("name studentId course semester email phone").lean()).forEach((s) => (sm[s._id] = s));
  res.json({ success: true, drive: driveOut(d, await names(d.courses)), items: apps.map((a) => { const s = sm[a.student] || {}; return { _id: a._id, status: a.status, note: a.note, appliedAt: a.createdAt, attendance: a.attendanceAtApply, resume: a.resume && a.resume.id ? { name: a.resume.name, size: a.resume.size } : null, student: { name: s.name || "Student record removed", studentId: s.studentId, course: s.course && s.course.name, semester: s.semester, email: s.email, phone: s.phone } }; }) });
}));

// PATCH /admin/applications { ids: [...], status, note }
router.patch("/admin/applications", ...admin, wrap(async (req, res) => {
  const b = req.body || {}, ids = (Array.isArray(b.ids) ? b.ids : []).map(String);
  need(ids.length && ids.length <= 500 && ids.every((x) => OID.test(x)), "Choose the applicants first.");
  need(STATUSES.includes(b.status), "Choose a status.");
  const set = { status: b.status }; if (b.note !== undefined) set.note = text(b.note, 500);
  const r = await Application.updateMany({ _id: { $in: ids }, status: { $ne: "Withdrawn" } }, { $set: set });
  record(req, { action: "placement-status", entity: "Application", summary: `Marked ${r.modifiedCount} applicant(s) “${b.status}”` });
  res.json({ success: true, message: `${r.matchedCount} applicant${r.matchedCount === 1 ? "" : "s"} marked “${b.status}”.` });
}));

router.get("/admin/applications/:id/resume", ...admin, wrap(async (req, res) => {
  const a = await Application.findById(id(req.params.id, "application")).lean();
  need(a && a.resume && a.resume.id, "No CV was attached.", 404);
  await files.send(res, a.resume.id, a.resume.name);
}));

router.get("/admin/drives/:id/export.csv", ...admin, wrap(async (req, res) => {
  const d = await Drive.findById(id(req.params.id)).lean(); need(d, "That drive doesn't exist.", 404);
  const apps = await Application.find({ drive: d._id, status: { $ne: "Withdrawn" } }).lean();
  const sm = {}; (await Student.find({ _id: { $in: apps.map((a) => a.student) } }).populate("course", "name").lean()).forEach((s) => (sm[s._id] = s));
  const cell = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [["Student ID", "Name", "Course", "Semester", "E-mail", "Phone", "Attendance %", "Status", "Applied on"]].concat(apps.map((a) => { const s = sm[a.student] || {}; return [s.studentId, s.name, s.course && s.course.name, s.semester, s.email, s.phone, a.attendanceAtApply, a.status, a.createdAt.toISOString().slice(0, 10)]; }));
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="applicants-${d.company.replace(/[^\w-]+/g, "_").slice(0, 40)}.csv"`, "Cache-Control": "no-store" });
  res.send("\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n"));
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
