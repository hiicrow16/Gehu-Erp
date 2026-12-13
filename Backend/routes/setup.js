const express = require("express");
const router = express.Router();

const M = (n) => require("../models/" + n);
const { protect, authorize } = require("../middleware/auth");
const { record } = require("../lib/audit");
const starter = require("../lib/starterData");

const admin = [protect, authorize("admin")];

// GET /api/setup/status (admin) - counts behind the dashboard's "Finish setting up" list and "Needs attention" tiles
router.get("/status", ...admin, async (req, res) => {
  const n = (name, f = {}) => M(name).countDocuments(f);
  const taught = await M("Faculty").distinct("subjects");
  const [departments, courses, subjects, terms, currentTerm, faculty, students, timetable, exams, notices, unassigned, studentsNoCourse, admissions, leaves, papers, payments, feedback] = await Promise.all([
    n("Department"), n("Course"), n("Subject"), n("AcademicTerm"), n("AcademicTerm", { isCurrent: true }), n("Faculty"), n("Student"), n("Timetable"), n("Exam"), n("Notice"),
    n("Subject", { _id: { $nin: taught } }),
    n("Student", { $or: [{ course: null }, { semester: null }] }),
    n("Admission", { status: "Submitted" }), n("Leave", { status: "Pending" }), n("Pyq", { status: "pending" }),
    n("Order", { paymentStatus: "Awaiting Verification" }), n("Feedback", { isRead: { $ne: true } }),
  ]);
  res.json({
    success: true,
    counts: { departments, courses, subjects, terms, currentTerm, faculty, students, timetable, exams, notices, unassigned, studentsNoCourse },
    pending: { admissions, leaves, papers, payments, feedback },
    starter: { departments: starter.departments.length, courses: starter.courses.length },
  });
});

// POST /api/setup/starter (admin) - adds the starter departments and programmes that are missing.
// Never changes or removes anything that already exists, so it is safe to run again.
router.post("/starter", ...admin, async (req, res) => {
  const added = {};
  for (const [key, Model] of [["departments", M("Department")], ["courses", M("Course")]]) {
    const have = new Set((await Model.find().select("name code").lean()).flatMap((x) => [x.name, x.code]).map((v) => String(v).toLowerCase()));
    const missing = starter[key].filter((x) => !have.has(x.name.toLowerCase()) && !have.has(x.code.toLowerCase()));
    if (missing.length) await Model.insertMany(missing);
    added[key] = missing.length;
  }
  if (added.departments + added.courses) {
    await record(req, { action: "starter-data", entity: "Course", summary: `Added ${added.departments} starter department(s) and ${added.courses} programme(s)` });
  }
  res.json({ success: true, added });
});

module.exports = router;
