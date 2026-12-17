const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();

const User = require("../models/User");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");
const AuthHelp = require("../models/AuthHelp");
const captcha = require("../lib/captcha");
const crypto = require("crypto");
const { record: auditRecord } = require("../lib/audit");

// Slow down password guessing: 10 tries per 15 minutes per IP + username
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Please wait 15 minutes and try again.",
  key: (req) => `${req.ip}:${String((req.body && req.body.username) || "").toLowerCase()}`,
});

// ---- sign-in protection ---------------------------------------------------------------
// - CAPTCHA: the sign-in page always sends one. The server insists on it once an ID or a
//   network has had 2 wrong tries, so scripts can't keep guessing without solving pictures.
// - Lock: 5 wrong passwords in a row lock that account for 15 minutes. An admin password
//   reset lifts it early.
// - "Remember me": 30-day session instead of 12 hours.
const LOCK_AFTER = 5, LOCK_MS = 15 * 60 * 1000, CAPTCHA_AFTER = 2;
const ipFails = new Map(); // ip -> [times] of wrong tries, for IDs that don't exist too
setInterval(() => { const cut = Date.now() - LOCK_MS; for (const [k, l] of ipFails) if (!l.some((t) => t > cut)) ipFails.delete(k); }, 60e3).unref();
const recentIpFails = (ip) => (ipFails.get(ip) || []).filter((t) => t > Date.now() - LOCK_MS).length;
const noteIpFail = (ip) => ipFails.set(ip, [...(ipFails.get(ip) || []).filter((t) => t > Date.now() - LOCK_MS), Date.now()]);
const minutes = (d) => Math.max(1, Math.ceil((d - Date.now()) / 60000));
const ROLE_NAME = { student: "Student", faculty: "Faculty", admin: "Admin" };

// GET /api/auth/captcha -> { token, svg }. A new picture every call.
const captchaLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, message: "Too many new pictures. Wait a minute." });
router.get("/captcha", captchaLimiter, (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ success: true, ...captcha.make() });
});

// POST /api/auth/login
// Body: { username, password, role?, remember?, captchaToken?, captchaAnswer? }
// Passwords are checked against the bcrypt hash; the answer is a signed JWT.
router.post("/login", loginLimiter, async (req, res) => {
  try {
    // String() so a JSON body like {"username":{"$ne":null}} can't be used as a Mongo query operator
    const b = req.body || {};
    const username = String(b.username || "").trim().slice(0, 60);
    const password = String(b.password || "").slice(0, 200);
    const role = ROLE_NAME[b.role] ? b.role : "";
    const sentCaptcha = b.captchaToken != null && b.captchaToken !== "";

    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Enter your Campus ID and password." });
    }

    const user = await User.findOne({ username, isActive: true });
    if (user && user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).json({ success: false, locked: true, message: `This account is locked for ${minutes(user.lockedUntil)} more minute(s) after too many wrong passwords. Try again later, or use “Forgot password”.` });
    }

    // the picture is checked whenever it is sent, and required after a few wrong tries
    const needCaptcha = recentIpFails(req.ip) >= CAPTCHA_AFTER || (user && user.failedLogins >= CAPTCHA_AFTER);
    if (sentCaptcha || needCaptcha) {
      if (!sentCaptcha) return res.status(400).json({ success: false, captcha: true, message: "Type the security code from the picture." });
      if (!captcha.check(b.captchaToken, b.captchaAnswer)) {
        return res.status(400).json({ success: false, captcha: true, message: "The security code didn't match. Try the new picture." });
      }
    }

    if (!user || !(await user.comparePassword(password))) {
      noteIpFail(req.ip);
      if (user) {
        user.failedLogins = (user.failedLogins || 0) + 1;
        if (user.failedLogins >= LOCK_AFTER) {
          user.failedLogins = 0;
          user.lockedUntil = new Date(Date.now() + LOCK_MS);
          await user.save();
          auditRecord(req, { action: "account-locked", entity: "User", entityId: user._id, summary: `${user.username} locked for 15 minutes after ${LOCK_AFTER} wrong passwords` });
          return res.status(423).json({ success: false, locked: true, captcha: true, message: "Too many wrong passwords. This account is locked for 15 minutes. Use “Forgot password” if you can't remember it." });
        }
        await user.save();
      }
      return res.status(401).json({ success: false, captcha: true, message: "Wrong Campus ID or password." });
    }

    if (role && role !== user.role) {
      return res.status(403).json({ success: false, wrongRole: user.role, message: `This is ${user.role === "admin" ? "an" : "a"} ${ROLE_NAME[user.role]} account. Choose “${ROLE_NAME[user.role]}” and sign in again.` });
    }

    user.failedLogins = 0; user.lockedUntil = null; user.lastLoginAt = new Date();
    await user.save();

    // Look up the linked profile so the frontend gets a display name immediately
    let profile = null;
    if (user.role === "student") {
      profile = await Student.findOne({ user: user._id }).populate("course");
    } else if (user.role === "faculty") {
      profile = await Faculty.findOne({ user: user._id });
    }

    const life = b.remember === true ? "30d" : b.remember === false ? "12h" : process.env.JWT_EXPIRES_IN || "7d";
    const token = jwt.sign(
      { id: user._id, role: user.role, profileId: profile ? profile._id : null },
      process.env.JWT_SECRET,
      { expiresIn: life }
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

// ---- "Forgot password" / "Forgot Campus ID" ----------------------------------------
// No e-mail service is set up, so a request goes to the admin office (Admin > Sign-in help).
// The answer is the same whether or not the details match an account, so nobody can use
// this form to find out which IDs or e-mails exist.
// 20 an hour per network: a whole campus can share one address, and the picture already stops scripts
const helpLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, message: "Too many requests from here. Try again in an hour." });
const statusLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: "Too many checks. Wait a few minutes." });
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

router.post("/help", helpLimiter, async (req, res) => {
  try {
    const b = req.body || {};
    if (!captcha.check(b.captchaToken, b.captchaAnswer)) return res.status(400).json({ success: false, captcha: true, message: "The security code didn't match. Try the new picture." });
    const kind = b.kind === "id" ? "id" : b.kind === "password" ? "password" : "";
    if (!kind) return res.status(400).json({ success: false, message: "Choose what you need help with." });
    const r = { kind, campusId: clean(b.campusId, 60), name: clean(b.name, 100), email: clean(b.email, 120).toLowerCase(), phone: clean(b.phone, 20), message: clean(b.message, 500), role: ROLE_NAME[b.role] ? b.role : "" };
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return res.status(400).json({ success: false, message: "That e-mail address doesn't look right." });
    if (r.phone && !/^[+\d][\d\s-]{6,18}$/.test(r.phone)) return res.status(400).json({ success: false, message: "That phone number doesn't look right." });
    if (kind === "password" && !r.campusId) return res.status(400).json({ success: false, message: "Enter your Campus ID." });
    if (!r.name) return res.status(400).json({ success: false, message: "Enter your full name." });
    if (!r.email && !r.phone) return res.status(400).json({ success: false, message: "Enter the e-mail or phone number the college has for you." });

    // best guess at the account, for the admin to check (never shown to the requester)
    let user = null;
    if (r.campusId) user = await User.findOne({ username: r.campusId });
    if (!user) {
      const or = [r.email && { email: r.email }, r.phone && { phone: r.phone }].filter(Boolean);
      const byName = { name: new RegExp("^" + esc(r.name) + "$", "i") };
      const p = (await Student.findOne({ $and: [byName, { $or: or }] })) || (await Faculty.findOne({ $and: [byName, { $or: or }] }));
      if (p) user = await User.findById(p.user);
    }
    const code = crypto.randomBytes(6).toString("base64url").replace(/[-_]/g, "x").slice(0, 8).toUpperCase();
    await AuthHelp.create({ ...r, code, user: user ? user._id : null, ip: req.ip });
    res.status(201).json({ success: true, code, message: "Request sent. The admin office will check your details and contact you. Keep this code to check the status." });
  } catch (err) {
    console.error("Sign-in help request failed:", err);
    res.status(500).json({ success: false, message: "Couldn't send the request. Try again." });
  }
});

// GET /api/auth/help/status/:code -> status and the office's note
router.get("/help/status/:code", statusLimiter, async (req, res) => {
  const code = String(req.params.code || "").toUpperCase();
  const h = /^[A-Z0-9]{8}$/.test(code) && (await AuthHelp.findOne({ code }).lean());
  if (!h) return res.status(404).json({ success: false, message: "No request has that code." });
  res.json({ success: true, kind: h.kind, status: h.status, note: h.note, sentAt: h.createdAt, resolvedAt: h.resolvedAt });
});

// GET /api/auth/help (admin) -> requests, newest first, with the matched account
router.get("/help", protect, authorize("admin"), async (req, res) => {
  const q = ["Open", "Done", "Refused"].includes(req.query.status) ? { status: req.query.status } : {};
  const items = await AuthHelp.find(q).sort({ createdAt: -1 }).limit(200).populate("user", "username role isActive lockedUntil").lean();
  const ids = items.filter((x) => x.user).map((x) => x.user._id);
  const [st, fa] = await Promise.all([Student.find({ user: { $in: ids } }, "user name studentId email phone").lean(), Faculty.find({ user: { $in: ids } }, "user name facultyId email phone").lean()]);
  const prof = new Map([...st, ...fa].map((p) => [String(p.user), p]));
  items.forEach((x) => { if (x.user) x.profile = prof.get(String(x.user._id)) || null; delete x.ip; });
  res.json({ success: true, items, open: await AuthHelp.countDocuments({ status: "Open" }) });
});

// PATCH /api/auth/help/:id (admin) { status: Done|Refused, note, username?, newPassword? }
// A new password is set on the matched account (or the username the admin types after checking).
router.patch("/help/:id", protect, authorize("admin"), async (req, res) => {
  try {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ success: false, message: "Request not found" });
    const h = await AuthHelp.findById(req.params.id);
    if (!h) return res.status(404).json({ success: false, message: "Request not found" });
    const b = req.body || {}, status = ["Done", "Refused", "Open"].includes(b.status) ? b.status : "";
    if (!status) return res.status(400).json({ success: false, message: "Choose Done or Refused." });
    const note = clean(b.note, 500), pw = String(b.newPassword || "");
    if (status === "Refused" && !note) return res.status(400).json({ success: false, message: "Say why, so the person knows what to do." });
    let changed = null;
    if (pw) {
      if (pw.length < 6 || pw.length > 128) return res.status(400).json({ success: false, message: "The new password must be 6 to 128 characters." });
      if (/^(.)\1+$|^(123456|password|qwerty)/i.test(pw)) return res.status(400).json({ success: false, message: "Choose a password that's harder to guess." });
      const user = b.username ? await User.findOne({ username: String(b.username).trim() }) : h.user ? await User.findById(h.user) : null;
      if (!user) return res.status(400).json({ success: false, message: "No account to reset. Type the Campus ID you checked." });
      user.password = pw; user.failedLogins = 0; user.lockedUntil = null;
      await user.save();
      h.user = user._id; changed = user.username;
    }
    h.status = status; h.note = note; h.resolvedBy = req.user.id; h.resolvedAt = status === "Open" ? null : new Date();
    await h.save();
    auditRecord(req, { action: "sign-in-help", entity: "AuthHelp", entityId: h._id, summary: `${status} ${h.kind} request ${h.code}${changed ? `; new password set for ${changed}` : ""}` });
    res.json({ success: true, message: changed ? `Saved. ${changed} can sign in with the new password now. Give it to them in person.` : "Saved." });
  } catch (err) {
    console.error("Sign-in help update failed:", err);
    res.status(500).json({ success: false, message: "Couldn't save. Try again." });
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
