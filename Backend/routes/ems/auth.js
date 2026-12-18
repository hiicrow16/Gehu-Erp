// EMS sign-in, sign-out, the first-Director setup, password reset links, and a member's own sessions and logins.
const express = require("express");
const bcrypt = require("bcryptjs");
const router = express.Router();
const { User, Session, LoginEvent, ResetToken, Rank, Setting, next: counter, CAN_SIGN_IN } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const P = require("../../lib/ems/permissions");
const V = require("./views");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str } = A;

const loginLimit = rateLimit({ windowMs: 15 * 60e3, max: 30, message: "Too many sign-in attempts from here. Wait 15 minutes." });
const setupLimit = rateLimit({ windowMs: 60 * 60e3, max: 10, message: "Too many tries. Wait an hour." });
const resetLimit = rateLimit({ windowMs: 15 * 60e3, max: 20, message: "Too many tries. Wait 15 minutes." });
const DUMMY = bcrypt.hashSync(require("crypto").randomBytes(16).toString("hex"), 12); // compared when there's no account, so timing gives nothing away

// starting ranks and settings, made once (the first-run setup, or tests)
async function seed() {
  await A.settings(true);
  if (!(await Rank.estimatedDocumentCount())) {
    for (const [i, [name, short, d, callsignPrefix, perms]] of P.RANKS.entries())
      await Rank.create({ name, short, order: i + 1, division: P.DIVISIONS[d], callsignPrefix, perms: [...new Set(perms)], ftoEligible: P.FTO_RANKS.includes(name) });
  }
  await require("../../lib/ems/permRollout").rollout();
}
async function newId() { const s = await A.settings(); return `${s.idPrefix}-${String(await counter("emsId")).padStart(4, "0")}`; }

/* ---------- first-run setup: makes the first Director, once ---------- */
const setupCode = () => String(process.env.EMS_SETUP_CODE || "");
router.get("/setup/status", wrap(async (req, res) => {
  const hasDirector = !!(await User.exists({ isDirector: true }));
  res.json({ success: true, needed: !hasDirector, enabled: !hasDirector && setupCode().length >= 12 });
}));
router.post("/setup", setupLimit, wrap(async (req, res) => {
  need(!(await User.exists({ isDirector: true })), "EMS Command is already set up.", 409);
  need(setupCode().length >= 12, "Setup is switched off. Set EMS_SETUP_CODE (12+ characters) on the server first.", 503);
  const b = req.body || {};
  need(A.same(str(b.code, 200), setupCode()), "That setup code is wrong.", 403);
  const username = str(b.username, 30).toLowerCase(), fullName = str(b.fullName, 80);
  need(/^[a-z0-9._-]{3,30}$/.test(username), "Username: 3–30 letters, numbers, dots, dashes or underscores.");
  need(fullName.length >= 2, "Enter your full name.");
  const bad = A.passwordProblem(b.password, username); need(!bad, bad);
  await seed();
  const top = await Rank.findOne().sort({ order: 1 });
  const s = await A.settings();
  const user = await User.create({ emsId: await newId(), username, fullName, passwordHash: await bcrypt.hash(String(b.password), 12), passwordChangedAt: new Date(), rank: top._id, division: top.division, hospital: s.hospital.name, isDirector: true, callSign: top.callsignPrefix ? top.callsignPrefix + "100" : "" });
  req.ems = { user, rank: top, perms: new Set(P.ALL) };
  await A.audit(req, "setup.director", { type: "user", id: user._id, label: user.fullName }, undefined, { username, emsId: user.emsId }, "First Director created by the setup code");
  await A.startSession(req, res, user).then((sess) => res.status(201).json({ success: true, csrf: sess.csrf }));
}));

/* ---------- sign in / out ---------- */
router.post("/auth/login", loginLimit, wrap(async (req, res) => {
  const b = req.body || {}, username = str(b.username, 40).toLowerCase(), password = String(b.password || "").slice(0, 200);
  need(username && password, "Enter your username and password.");
  const s = await A.settings();
  const user = await User.findOne({ username }).select("+passwordHash +failedLogins +lockUntil");
  const ev = (ok, reason) => LoginEvent.create({ user: user ? user._id : null, username, ok, reason, ip: req.ip, ua: str(req.headers["user-agent"], 200) });
  const wrong = "Wrong username or password.";
  if (!user) { await bcrypt.compare(password, DUMMY); await ev(false, "no-account"); throw new A.Nope(wrong, 401); }
  if (user.lockUntil && user.lockUntil > Date.now()) { await ev(false, "locked"); throw new A.Nope(`Too many wrong passwords. Try again in ${Math.ceil((user.lockUntil - Date.now()) / 60e3)} minutes.`, 429); }
  const ok = user.passwordHash ? await bcrypt.compare(password, user.passwordHash) : (await bcrypt.compare(password, DUMMY), false);
  if (!ok) {
    const fails = (user.failedLogins || 0) + 1, lock = fails >= s.security.lockAfter;
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: lock ? 0 : fails, lockUntil: lock ? new Date(Date.now() + s.security.lockMinutes * 60e3) : user.lockUntil } });
    await ev(false, user.passwordHash ? (lock ? "wrong-password-locked" : "wrong-password") : "no-password");
    if (lock) { req.ems = { user, rank: null }; await A.audit(req, "auth.locked", { type: "user", id: user._id, label: user.fullName }, undefined, undefined, `${s.security.lockAfter} wrong passwords`); }
    throw new A.Nope(wrong, 401);
  }
  if (user.archived || !CAN_SIGN_IN.includes(user.status)) { await ev(false, "status"); throw new A.Nope(`This account is ${user.archived ? "archived" : user.status.toLowerCase()}${user.statusReason ? ": " + user.statusReason : ""}. Speak to command staff.`, 403); }
  if (user.totp && user.totp.enabled) { // the password was right; now the code from their app (routes/ems/twofactor.js)
    await ev(true, "password-ok");
    return res.json({ success: true, twoFactor: true, ticket: await require("./twofactor").ticketFor(user) });
  }
  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lockUntil: null, lastLoginAt: new Date() } });
  await ev(true, "ok");
  const sess = await A.startSession(req, res, user);
  req.ems = { user, rank: await Rank.findById(user.rank).lean() };
  await A.audit(req, "auth.login", { type: "user", id: user._id, label: user.fullName });
  res.json({ success: true, csrf: sess.csrf });
}));
router.post("/auth/logout", A.signedIn, wrap(async (req, res) => {
  await Session.deleteOne({ _id: req.ems.session._id });
  A.clearCookie(res);
  await A.audit(req, "auth.logout", { type: "user", id: req.ems.user._id, label: req.ems.user.fullName });
  res.json({ success: true });
}));

// who am I: profile, rank, permissions, the CSRF token for this session, and the hospital identity
router.get("/auth/me", A.signedIn, wrap(async (req, res) => {
  const s = await A.settings();
  res.json({ success: true, csrf: req.ems.session.csrf, me: { ...V.member(req.ems.user, req.ems.rank, true), isDirector: !!req.ems.user.isDirector, twoFactor: !!(req.ems.user.totp && req.ems.user.totp.enabled), must2fa: !(req.ems.user.totp && req.ems.user.totp.enabled) && require("../../lib/ems/totp").required(await A.settings(), req.ems.user, req.ems.perms), perms: [...req.ems.perms].sort() }, hospital: V.publicSettings(s), modules: require("../../lib/ems/config").modState(s), modulePages: Object.fromEntries(require("../../lib/ems/config").MODULES.map((m) => [m.key, m.pages])) });
}));

/* ---------- passwords ---------- */
router.post("/auth/password", A.signedIn, wrap(async (req, res) => {
  const b = req.body || {}, user = await User.findById(req.ems.user._id).select("+passwordHash");
  need(user.passwordHash && await bcrypt.compare(String(b.current || ""), user.passwordHash), "Your current password is wrong.", 403);
  const bad = A.passwordProblem(b.password, user.username); need(!bad, bad);
  user.passwordHash = await bcrypt.hash(String(b.password), 12); user.passwordChangedAt = new Date();
  await user.save();
  const out = await Session.deleteMany({ user: user._id, _id: { $ne: req.ems.session._id } });
  await A.audit(req, "auth.password", { type: "user", id: user._id, label: user.fullName }, undefined, undefined, `${out.deletedCount} other sessions signed out`);
  res.json({ success: true, message: "Password changed. Your other devices were signed out." });
}));
// a welcome or reset link made by command staff: /ems/reset/<token>
async function tokenDoc(raw) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(String(raw || ""))) return null;
  const t = await ResetToken.findOne({ tokenHash: A.sha(raw), usedAt: null, expiresAt: { $gt: new Date() } });
  return t;
}
router.get("/auth/reset/:token", resetLimit, wrap(async (req, res) => {
  const t = await tokenDoc(req.params.token);
  need(t, "This link has expired or was already used. Ask command staff for a new one.", 410);
  const u = await User.findById(t.user).lean();
  need(u && !u.archived && CAN_SIGN_IN.includes(u.status), "This account can't be used right now.", 403);
  res.json({ success: true, purpose: t.purpose, username: u.username, fullName: u.fullName });
}));
router.post("/auth/reset", resetLimit, wrap(async (req, res) => {
  const b = req.body || {}, t = await tokenDoc(b.token);
  need(t, "This link has expired or was already used. Ask command staff for a new one.", 410);
  const user = await User.findById(t.user).select("+passwordHash");
  need(user && !user.archived && CAN_SIGN_IN.includes(user.status), "This account can't be used right now.", 403);
  const bad = A.passwordProblem(b.password, user.username); need(!bad, bad);
  const used = await ResetToken.updateOne({ _id: t._id, usedAt: null }, { $set: { usedAt: new Date() } });
  need(used.modifiedCount === 1, "This link was already used.", 410);
  user.passwordHash = await bcrypt.hash(String(b.password), 12); user.passwordChangedAt = new Date(); user.failedLogins = 0; user.lockUntil = null;
  await user.save();
  await Session.deleteMany({ user: user._id });
  req.ems = { user, rank: await Rank.findById(user.rank).lean() };
  await A.audit(req, t.purpose === "welcome" ? "auth.password-set" : "auth.password-reset", { type: "user", id: user._id, label: user.fullName });
  res.json({ success: true, message: "Password saved. You can sign in now." });
}));

/* ---------- my sessions and sign-in history ---------- */
router.get("/auth/sessions", A.signedIn, wrap(async (req, res) => {
  const list = await Session.find({ user: req.ems.user._id, expiresAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).lean();
  res.json({ success: true, items: list.map((s) => ({ id: String(s._id), current: String(s._id) === String(req.ems.session._id), ua: s.ua, ip: s.ip, since: s.createdAt, lastSeen: s.lastSeenAt })) });
}));
router.delete("/auth/sessions/:id", A.signedIn, wrap(async (req, res) => {
  need(A.OID.test(req.params.id), "No such session.", 404);
  const out = await Session.deleteOne({ _id: req.params.id, user: req.ems.user._id });
  need(out.deletedCount, "No such session.", 404);
  await A.audit(req, "auth.session-revoked", { type: "user", id: req.ems.user._id, label: req.ems.user.fullName });
  res.json({ success: true });
}));
router.post("/auth/sessions/others", A.signedIn, wrap(async (req, res) => {
  const out = await Session.deleteMany({ user: req.ems.user._id, _id: { $ne: req.ems.session._id } });
  await A.audit(req, "auth.sessions-revoked", { type: "user", id: req.ems.user._id, label: req.ems.user.fullName }, undefined, undefined, `${out.deletedCount} signed out`);
  res.json({ success: true, count: out.deletedCount });
}));
router.get("/auth/logins", A.signedIn, wrap(async (req, res) => {
  const list = await LoginEvent.find({ user: req.ems.user._id }).sort({ at: -1 }).limit(30).lean();
  res.json({ success: true, items: list.map(V.login) });
}));

module.exports = router;
module.exports.seed = seed;
module.exports.newId = newId;
