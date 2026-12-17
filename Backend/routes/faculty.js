const express = require("express");
const router = express.Router();

const User = require("../models/User");
const Faculty = require("../models/Faculty");
const { protect, authorize, forgetUser } = require("../middleware/auth");

// GET /api/faculty  (admin)
router.get("/", protect, authorize("admin"), async (req, res) => {
  const faculty = await Faculty.find().populate("subjects").populate("user", "username isActive").sort({ createdAt: -1 });
  res.json({ success: true, faculty });
});

// GET /api/faculty/me  (faculty)
router.get("/me", protect, authorize("faculty"), async (req, res) => {
  const faculty = await Faculty.findOne({ user: req.user.id }).populate("subjects");
  if (!faculty) return res.status(404).json({ success: false, message: "Profile not found" });
  res.json({ success: true, faculty });
});

// POST /api/faculty  (admin) - creates both the login User and the Faculty profile
router.post("/", protect, authorize("admin"), async (req, res) => {
  try {
    const { password, name, email, phone, department, subjects } = req.body;
    const username = String(req.body.username || "").trim();
    const facultyId = String(req.body.facultyId || "").trim();

    if (!username || !password || !facultyId || !name) {
      return res.status(400).json({ success: false, message: "username, password, facultyId and name are required" });
    }

    if (String(password).length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    if (await Faculty.exists({ facultyId })) return res.status(409).json({ success: false, message: `Faculty ID "${facultyId}" already exists` });
    if (await User.exists({ username })) return res.status(409).json({ success: false, message: `Username "${username}" is already taken` });

    const user = await User.create({ username, password: String(password), role: "faculty" });
    let faculty;
    try {
      faculty = await Faculty.create({ user: user._id, facultyId, name, email, phone, department, subjects: subjects || [] });
    } catch (err) {
      await User.deleteOne({ _id: user._id }); // don't leave a login behind that blocks the username
      throw err;
    }

    res.status(201).json({ success: true, faculty });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ success: false, message: "Username or faculty ID already exists" });
    }
    if (err.name === "ValidationError" || err.name === "CastError") return res.status(400).json({ success: false, message: err.message });
    console.error("Create faculty failed:", err);
    res.status(500).json({ success: false, message: "Could not create faculty" });
  }
});

// PUT /api/faculty/:id  (admin)
router.put("/:id", protect, authorize("admin"), async (req, res) => {
  const upd = {};
  ["name", "email", "phone", "department", "subjects"].forEach((k) => { if (req.body[k] !== undefined) upd[k] = req.body[k]; });
  if (upd.subjects !== undefined && !Array.isArray(upd.subjects)) return res.status(400).json({ success: false, message: "subjects must be a list" });
  const username = String(req.body.username || "").trim();
  if (username) {
    const cur = await Faculty.findById(req.params.id);
    if (!cur) return res.status(404).json({ success: false, message: "Faculty not found" });
    if (await User.exists({ username, _id: { $ne: cur.user } })) return res.status(409).json({ success: false, message: "That username is already taken" });
    await User.findByIdAndUpdate(cur.user, { username });
  }
  const faculty = await Faculty.findByIdAndUpdate(
    req.params.id,
    upd,
    { returnDocument: "after", runValidators: true }
  ).populate("subjects").populate("user", "username isActive");

  if (!faculty) return res.status(404).json({ success: false, message: "Faculty not found" });
  res.json({ success: true, faculty });
});

// PUT /api/faculty/:id/password  (admin) - reset a teacher's password (saved through the model so it is hashed)
router.put("/:id/password", protect, authorize("admin"), async (req, res) => {
  const password = String(req.body.password || "");
  if (password.length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
  const faculty = await Faculty.findById(req.params.id);
  const user = faculty && (await User.findById(faculty.user));
  if (!user) return res.status(404).json({ success: false, message: "Faculty login not found" });
  user.password = password; user.failedLogins = 0; user.lockedUntil = null; // a reset also lifts a sign-in lock
 
  await user.save();
  res.json({ success: true, message: "Password updated" });
});

// PUT /api/faculty/:id/active  (admin) - disable or re-enable a teacher's login without deleting anything
router.put("/:id/active", protect, authorize("admin"), async (req, res) => {
  const faculty = await Faculty.findById(req.params.id);
  if (!faculty) return res.status(404).json({ success: false, message: "Faculty not found" });
  const active = !(req.body.isActive === false || req.body.isActive === "false");
  await User.findByIdAndUpdate(faculty.user, { isActive: active });
  forgetUser(faculty.user); // take effect immediately, not after the auth cache expires
  res.json({ success: true, isActive: active });
});

// DELETE /api/faculty/:id  (admin)
router.delete("/:id", protect, authorize("admin"), async (req, res) => {
  const faculty = await Faculty.findById(req.params.id);
  if (!faculty) return res.status(404).json({ success: false, message: "Faculty not found" });

  await Faculty.deleteOne({ _id: faculty._id });
  await User.deleteOne({ _id: faculty.user });
  forgetUser(faculty.user);

  res.json({ success: true, message: "Faculty deleted" });
});

module.exports = router;
