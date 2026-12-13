const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();

const User = require("../models/User");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const { rateLimit } = require("../lib/rateLimit");
const { protect } = require("../middleware/auth");
const { record: auditRecord } = require("../lib/audit");

// Slow down password guessing: 10 tries per 15 minutes per IP + username
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Please wait 15 minutes and try again.",
  key: (req) => `${req.ip}:${String((req.body && req.body.username) || "").toLowerCase()}`,
});

// POST /api/auth/login
// Accepts { username, password }. Verifies against the hashed password in
// MongoDB (never plain text) and returns a signed JWT.
router.post("/login", loginLimiter, async (req, res) => {
  try {
    // String() so a JSON body like {"username":{"$ne":null}} can't be used as a Mongo query operator
    const username = String((req.body && req.body.username) || "").trim();
    const password = String((req.body && req.body.password) || "");

    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Username and password are required" });
    }

    const user = await User.findOne({ username, isActive: true });
    if (!user) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    const match = await user.comparePassword(password);
    if (!match) {
      return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    // Look up the linked profile so the frontend gets a display name immediately
    let profile = null;
    if (user.role === "student") {
      profile = await Student.findOne({ user: user._id }).populate("course");
    } else if (user.role === "faculty") {
      profile = await Faculty.findOne({ user: user._id });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, profileId: profile ? profile._id : null },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    res.json({
      success: true,
      token,
      role: user.role,
      username: user.username,
      profile,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Server error during login" });
  }
});

// Wrong current passwords count against the same kind of limit as logins
const changeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many attempts. Please wait 15 minutes and try again.",
  key: (req) => `pw:${req.ip}:${(req.user && req.user.id) || ""}`,
});

// POST /api/auth/change-password  (any signed-in user)
// Body: { currentPassword, newPassword }. The current password must be right, so a
// borrowed or stolen session alone can't lock the real owner out.
router.post("/change-password", protect, changeLimiter, async (req, res) => {
  try {
    const current = String((req.body && req.body.currentPassword) || "");
    const next = String((req.body && req.body.newPassword) || "");
    if (!current || !next) return res.status(400).json({ success: false, message: "Enter your current and new password" });
    if (next.length < 6) return res.status(400).json({ success: false, message: "New password must be at least 6 characters" });
    if (next.length > 128) return res.status(400).json({ success: false, message: "New password is too long" });
    if (next === current) return res.status(400).json({ success: false, message: "New password must be different from the current one" });

    const user = await User.findById(req.user.id);
    if (!user || user.isActive === false) return res.status(401).json({ success: false, message: "Not authenticated" });
    if (!(await user.comparePassword(current))) {
      return res.status(400).json({ success: false, message: "Current password is incorrect" });
    }

    user.password = next; // pre-save hook hashes it
    await user.save();
    auditRecord(req, { action: "change-password", entity: "User", entityId: user._id, summary: `${user.username} changed their password` });
    res.json({ success: true, message: "Password changed" });
  } catch (err) {
    console.error("Change password failed:", err);
    res.status(500).json({ success: false, message: "Could not change password" });
  }
});

module.exports = router;
