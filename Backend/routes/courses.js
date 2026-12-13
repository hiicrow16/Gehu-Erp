const express = require("express");
const router = express.Router();

const Course = require("../models/Course");
const { protect, authorize } = require("../middleware/auth");

// How many records point at this one. Deleting it anyway would leave them broken.
async function usedBy(models, filter) {
  const parts = await Promise.all(Object.entries(models).map(async ([name, label]) => [await require("../models/" + name).countDocuments(filter(name)), label]));
  return parts.filter(([n]) => n).map(([n, label]) => `${n} ${label}`).join(", ");
}

// GET /api/courses - any authenticated user can view the list
router.get("/", protect, async (req, res) => {
  const courses = await Course.find().sort({ name: 1 });
  res.json({ success: true, courses });
});

// POST /api/courses  (admin)
router.post("/", protect, authorize("admin"), async (req, res) => {
  try {
    const { name, code, department, durationYears } = req.body;
    if (!name || !code) return res.status(400).json({ success: false, message: "name and code are required" });

    const course = await Course.create({ name, code, department, durationYears });
    res.status(201).json({ success: true, course });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: "Course code already exists" });
    res.status(500).json({ success: false, message: "Could not create course" });
  }
});

// PUT /api/courses/:id  (admin)
router.put("/:id", protect, authorize("admin"), async (req, res) => {
  const { name, code, department, durationYears } = req.body;
  if (code && (await Course.exists({ code: String(code).trim(), _id: { $ne: req.params.id } }))) return res.status(409).json({ success: false, message: "Course code already exists" });
  const course = await Course.findByIdAndUpdate(
    req.params.id,
    { name, code, department, durationYears },
    { returnDocument: "after", runValidators: true }
  );
  if (!course) return res.status(404).json({ success: false, message: "Course not found" });
  res.json({ success: true, course });
});

// DELETE /api/courses/:id  (admin)
router.delete("/:id", protect, authorize("admin"), async (req, res) => {
  const used = await usedBy({ Student: "student(s)", Subject: "subject(s)", Pyq: "question paper(s)" }, () => ({ course: req.params.id }));
  if (used) return res.status(400).json({ success: false, message: `In use by ${used}. Move or delete those first.` });
  const course = await Course.findByIdAndDelete(req.params.id);
  if (!course) return res.status(404).json({ success: false, message: "Course not found" });
  res.json({ success: true, message: "Course deleted" });
});

module.exports = router;
