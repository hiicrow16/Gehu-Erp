const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Leave = require("../models/Leave");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const Subject = require("../models/Subject");
const { protect, authorize } = require("../middleware/auth");
const { record: auditRecord } = require("../lib/audit");

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, m, code = 400) => res.status(code).json({ success: false, message: m });
const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
const TYPES = Leave.schema.path("type").enumValues;
const MAX_DAYS = 60;

// "2026-12-11" -> Date at midnight UTC; anything else -> null
function day(v) {
  const s = str(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return isNaN(d) ? null : d;
}

async function myStudent(req) {
  return Student.findOne({ user: req.user.id });
}

// Which students' leave a staff member may see and decide on.
// Admin: everyone (null). Faculty: students in the course + semester of a subject they teach.
async function visibleStudentFilter(req) {
  if (req.user.role === "admin") return null;
  const f = await Faculty.findOne({ user: req.user.id }).select("subjects");
  const subs = f && f.subjects.length ? await Subject.find({ _id: { $in: f.subjects } }).select("course semester") : [];
  if (!subs.length) return { _id: { $in: [] } };
  return { $or: subs.map((s) => ({ course: s.course, semester: s.semester })) };
}

/* ---------------- student ---------------- */

// GET /api/leaves/me - the signed-in student's own applications, newest first
router.get("/me", protect, authorize("student"), wrap(async (req, res) => {
  const s = await myStudent(req);
  if (!s) return bad(res, "Student profile not found", 404);
  const items = await Leave.find({ student: s._id }).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, items, types: TYPES });
}));

// POST /api/leaves - apply. Body: { type, fromDate, toDate, reason } (dates as YYYY-MM-DD)
router.post("/", protect, authorize("student"), wrap(async (req, res) => {
  const s = await myStudent(req);
  if (!s) return bad(res, "Student profile not found", 404);
  const fromDate = day(req.body.fromDate), toDate = day(req.body.toDate);
  const reason = str(req.body.reason, 1000);
  const type = TYPES.includes(req.body.type) ? req.body.type : "Personal";
  if (!fromDate || !toDate) return bad(res, "Choose the first and last day of your leave");
  if (toDate < fromDate) return bad(res, "The last day can't be before the first day");
  const days = Math.round((toDate - fromDate) / 86400000) + 1;
  if (days > MAX_DAYS) return bad(res, `A single application can cover at most ${MAX_DAYS} days`);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  if (fromDate < new Date(today - 30 * 86400000)) return bad(res, "Leave can't start more than 30 days in the past");
  if (reason.length < 5) return bad(res, "Please give a short reason");

  // No two open applications for overlapping days
  const clash = await Leave.findOne({ student: s._id, status: { $ne: "Rejected" }, fromDate: { $lte: toDate }, toDate: { $gte: fromDate } });
  if (clash) return bad(res, "You already have a leave application covering some of these days");

  const pending = await Leave.countDocuments({ student: s._id, status: "Pending" });
  if (pending >= 5) return bad(res, "You have 5 applications waiting for a decision. Wait for those first.");

  const leave = await Leave.create({ student: s._id, type, fromDate, toDate, reason });
  res.status(201).json({ success: true, item: leave });
}));

// DELETE /api/leaves/:id - student withdraws their own application while it is still Pending
router.delete("/:id", protect, authorize("student"), wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Application not found", 404);
  const s = await myStudent(req);
  const leave = s && (await Leave.findOne({ _id: req.params.id, student: s._id }));
  if (!leave) return bad(res, "Application not found", 404);
  if (leave.status !== "Pending") return bad(res, "Only a pending application can be withdrawn");
  await leave.deleteOne();
  res.json({ success: true });
}));

/* ---------------- faculty / admin ---------------- */

// GET /api/leaves?status=Pending - applications from students the caller may review
router.get("/", protect, authorize("admin", "faculty"), wrap(async (req, res) => {
  const filter = {};
  if (["Pending", "Approved", "Rejected"].includes(req.query.status)) filter.status = req.query.status;
  const sf = await visibleStudentFilter(req);
  if (sf) filter.student = { $in: await Student.find(sf).distinct("_id") };
  const items = await Leave.find(filter)
    .populate({ path: "student", select: "name studentId semester course", populate: { path: "course", select: "name" } })
    .sort({ status: 1, fromDate: 1 })
    .limit(500);
  res.json({ success: true, items: items.filter((l) => l.student) });
}));

// PATCH /api/leaves/:id - approve or reject. Body: { status: "Approved" | "Rejected", reviewNote }
router.patch("/:id", protect, authorize("admin", "faculty"), wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, "Application not found", 404);
  const status = req.body.status;
  if (!["Approved", "Rejected"].includes(status)) return bad(res, "Status must be Approved or Rejected");
  const leave = await Leave.findById(req.params.id).populate("student", "name studentId course semester");
  if (!leave || !leave.student) return bad(res, "Application not found", 404);

  const sf = await visibleStudentFilter(req);
  if (sf && !(await Student.exists({ _id: leave.student._id, ...sf }))) {
    return bad(res, "This student isn't in any of your subjects", 403);
  }

  const from = leave.status;
  leave.status = status;
  leave.reviewNote = str(req.body.reviewNote, 500) || undefined;
  leave.reviewedBy = req.user.id;
  leave.reviewedAt = new Date();
  await leave.save();

  auditRecord(req, {
    action: status === "Approved" ? "approve-leave" : "reject-leave",
    entity: "Leave", entityId: leave._id,
    summary: `${status} leave for ${leave.student.studentId} - ${leave.student.name} (${leave.fromDate.toISOString().slice(0, 10)} to ${leave.toDate.toISOString().slice(0, 10)})`,
    changes: [{ label: leave.student.studentId, field: "status", from, to: status }],
  });
  res.json({ success: true, item: leave });
}));

module.exports = router;
