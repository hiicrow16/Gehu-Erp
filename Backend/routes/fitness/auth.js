// /api/fitness/auth: sign up, sign in, sign in with a GEHU portal account, email check, password reset.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitToken = require("../../models/fitness/FitToken");
const User = require("../../models/User");
const captcha = require("../../lib/captcha");
const mail = require("../../lib/fitness/mail");
const { issue, need: signedIn, forget } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str } = require("../../lib/fitness/util");
const { me } = require("./shape");

const RESERVED = new Set(["admin", "admins", "fitness", "hiicrow", "settings", "explore", "dashboard", "record", "activities", "activity", "routes", "challenges", "leaderboard", "notifications", "profile", "support", "help", "root", "system", "moderator", "official", "gehu"]);
const USERNAME = /^[a-z0-9_.]{3,30}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

function checkUsername(u) {
  need(USERNAME.test(u), "Usernames are 3–30 letters, numbers, dots or underscores.");
  need(!/^[._]|[._]$|\.\./.test(u), "A username can't start or end with a dot or underscore.");
  need(!RESERVED.has(u), "That username is reserved. Pick another.");
}
function checkPassword(p, username) {
  need(p.length >= 8 && p.length <= 128, "Use a password of at least 8 characters.");
  need(/[a-z]/i.test(p) && /\d/.test(p), "Use letters and at least one number in your password.");
  need(p.toLowerCase() !== username, "Your password can't be your username.");
}
const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
const signInReply = (res, u, status = 200) => res.status(status).json({ success: true, token: issue(u), me: me(u) });

const signupLimit = rateLimit({ windowMs: 60 * 60e3, max: 10, message: "Too many sign-ups from here. Try again in an hour." });
const loginLimit = rateLimit({ windowMs: 15 * 60e3, max: 20, message: "Too many sign-in attempts. Wait 15 minutes." });
const mailLimit = rateLimit({ windowMs: 60 * 60e3, max: 6, message: "Too many emails asked for. Try again in an hour." });

router.get("/config", (req, res) => res.json({ success: true, email: mail.ready() }));

router.post("/register", signupLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const username = str(b.username, 40).toLowerCase(), password = String(b.password || "").slice(0, 200), email = str(b.email, 254).toLowerCase();
  need(captcha.check(str(b.captchaToken, 2000), str(b.captchaAnswer, 20)), "The letters in the picture didn't match. Try the new picture.", 400, { captcha: true });
  checkUsername(username);
  need(EMAIL.test(email), "Enter a valid email address.");
  checkPassword(password, username);
  need(b.agree === true, "Please accept the community rules to continue.");
  need(!(await FitUser.exists({ username })), "That username is taken. Pick another.", 409);
  need(!(await FitUser.exists({ email })), "An account already uses that email. Sign in, or reset your password.", 409);
  const u = await FitUser.create({ username, email, password, name: str(b.name, 60), primarySport: FitUser.SPORTS.includes(b.primarySport) ? b.primarySport : "Run" });
  if (mail.ready()) sendVerify(u).catch(() => {}); // best effort; they can ask again from Settings
  signInReply(res, u, 201);
}));

router.post("/login", loginLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const id = str(b.login, 254).toLowerCase(), password = String(b.password || "").slice(0, 200);
  need(id && password, "Enter your username (or email) and password.");
  const u = await FitUser.findOne(id.includes("@") ? { email: id } : { username: id });
  const wrong = "Wrong username or password.";
  need(u, wrong, 401);
  need(!(u.lockedUntil && u.lockedUntil > new Date()), "Too many wrong passwords. This account is locked for 15 minutes.", 423);
  if (!(await u.checkPassword(password))) {
    u.failedLogins = (u.failedLogins || 0) + 1;
    if (u.failedLogins >= 8) { u.failedLogins = 0; u.lockedUntil = new Date(Date.now() + 15 * 60e3); }
    await u.save();
    need(false, u.password ? wrong : "This account signs in with a GEHU portal account. Use that button instead.", 401);
  }
  need(u.status === "active", `This account is ${u.status}.${u.statusReason ? " " + u.statusReason : ""} Contact the site admins.`, 403);
  u.failedLogins = 0; u.lockedUntil = null; u.lastLoginAt = new Date();
  await u.save();
  signInReply(res, u);
}));

// Sign in with a GEHU portal pass (students, teachers, admin already signed in to the portal on this browser).
// Creates a linked fitness profile the first time. The portal pass is only read, never kept.
router.post("/portal", loginLimit, wrap(async (req, res) => {
  let p;
  try { p = jwt.verify(str(req.body && req.body.portalToken, 4000), process.env.JWT_SECRET); } catch { p = null; }
  need(p && p.id, "Sign in to the GEHU portal first, then try again.", 401);
  const pu = await User.findById(p.id).select("username role isActive").lean();
  need(pu && pu.isActive !== false, "That portal account is disabled.", 403);
  let u = await FitUser.findOne({ linkedUser: pu._id });
  if (!u) {
    // the username comes from the person's name, never from the Campus ID (a roll number shouldn't be public)
    const Student = require("../../models/Student"), Faculty = require("../../models/Faculty");
    const prof = pu.role === "student" ? await Student.findOne({ user: pu._id }).select("name").lean() : pu.role === "faculty" ? await Faculty.findOne({ user: pu._id }).select("name").lean() : null;
    const slug = String((prof && prof.name) || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 22);
    const base = slug.length >= 3 && !RESERVED.has(slug) ? slug : "athlete";
    let name;
    do name = `${base}.${crypto.randomInt(100, 10000)}`; while (await FitUser.exists({ username: name }));
    u = await FitUser.create({ username: name, linkedUser: pu._id, name: (prof && prof.name) || "" });
  }
  need(u.status === "active", `This account is ${u.status}. Contact the site admins.`, 403);
  u.lastLoginAt = new Date(); await u.save();
  signInReply(res, u);
}));

/* ---------- email check ---------- */
async function sendVerify(u) {
  const raw = crypto.randomBytes(24).toString("base64url");
  await FitToken.deleteMany({ user: u._id, kind: "verify" });
  await FitToken.create({ user: u._id, kind: "verify", hash: hash(raw), email: u.email, expiresAt: new Date(Date.now() + 24 * 3600e3) });
  await mail.send(u.email, "Confirm your email for Hiicrow Fitness", `Hi ${u.name || u.username},\n\nConfirm this email address for your Hiicrow Fitness account:\n${mail.site()}/fitness/verify#${raw}\n\nThe link works for 24 hours. If you didn't sign up, ignore this email.`);
}
router.post("/verify/send", signedIn, mailLimit, wrap(async (req, res) => {
  const u = await FitUser.findById(req.fit._id);
  need(u.email, "Add an email address in Settings first.");
  need(!u.emailVerified, "Your email is already confirmed.");
  need(mail.ready(), "Email isn't set up on this site yet, so addresses can't be confirmed for now.", 503);
  await sendVerify(u);
  res.json({ success: true, message: `We sent a link to ${u.email}.` });
}));
router.post("/verify", wrap(async (req, res) => {
  const t = await FitToken.findOne({ kind: "verify", hash: hash(str(req.body && req.body.token, 200)), expiresAt: { $gt: new Date() } });
  need(t, "That link has expired or was already used. Ask for a new one in Settings.", 400);
  const u = await FitUser.findById(t.user);
  need(u && u.email === t.email, "That link is for an older email address. Ask for a new one in Settings.", 400);
  u.emailVerified = true; await u.save(); await t.deleteOne();
  res.json({ success: true, message: "Email confirmed. Thank you!" });
}));

/* ---------- forgotten password ---------- */
router.post("/forgot", mailLimit, wrap(async (req, res) => {
  const b = req.body || {};
  need(captcha.check(str(b.captchaToken, 2000), str(b.captchaAnswer, 20)), "The letters in the picture didn't match. Try the new picture.", 400, { captcha: true });
  const email = str(b.email, 254).toLowerCase();
  need(EMAIL.test(email), "Enter the email address of your account.");
  need(mail.ready(), "Email isn't set up on this site yet, so passwords can't be reset by email. Contact the site admins.", 503);
  const u = await FitUser.findOne({ email, password: { $ne: null } });
  if (u && u.status === "active") {
    const raw = crypto.randomBytes(24).toString("base64url");
    await FitToken.deleteMany({ user: u._id, kind: "reset" });
    await FitToken.create({ user: u._id, kind: "reset", hash: hash(raw), expiresAt: new Date(Date.now() + 3600e3) });
    await mail.send(u.email, "Reset your Hiicrow Fitness password", `Hi ${u.name || u.username},\n\nSet a new password here:\n${mail.site()}/fitness/reset#${raw}\n\nThe link works for one hour. If you didn't ask for this, ignore this email; your password stays the same.`);
  }
  res.json({ success: true, message: "If an account uses that email, we've sent it a link. Check your inbox and spam folder." });
}));
router.post("/reset", loginLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const t = await FitToken.findOne({ kind: "reset", hash: hash(str(b.token, 200)), expiresAt: { $gt: new Date() } });
  need(t, "That link has expired or was already used. Ask for a new one.", 400);
  const u = await FitUser.findById(t.user);
  need(u, "That account no longer exists.", 404);
  const password = String(b.password || "").slice(0, 200);
  checkPassword(password, u.username);
  u.password = password; u.tokenVersion = (u.tokenVersion || 0) + 1; u.failedLogins = 0; u.lockedUntil = null;
  await u.save(); await FitToken.deleteMany({ user: u._id, kind: "reset" }); forget(u._id);
  signInReply(res, u);
}));

router.checkUsername = checkUsername;
router.checkPassword = checkPassword;
router.EMAIL = EMAIL;
router.sendVerify = sendVerify;
module.exports = router;
