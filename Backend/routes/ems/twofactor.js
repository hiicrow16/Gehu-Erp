// EMS two-factor sign-in (master plan Phase 14). Mounted with the sign-in routes; each route checks sign-in itself
// except the second sign-in step, which uses the short-lived ticket the password step gave out.
const express = require("express");
const bcrypt = require("bcryptjs");
const router = express.Router();
const { rateLimit } = require("../../lib/rateLimit");
const { User, Rank, Session, LoginEvent } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const T = require("../../lib/ems/totp");
const { notify, safe } = require("../../lib/ems/notify");
const { need, wrap, str, OID, sha } = A;

const limit = rateLimit({ windowMs: 15 * 60e3, max: 30, message: "Too many tries. Wait a few minutes." });
const ISSUER = "PHMC EMS";
// who must use it: "optional", "admins" (anyone holding a sys.* permission) or "all"
const required = T.required;
const withTotp = (id) => User.findById(id).select("+totp.secret +totp.pending +totp.recovery +totp.ticketHash +passwordHash");

// one code: the app's 6 digits, or one unused recovery code (used up when it works)
async function verify(user, input) {
  const t = user.totp || {}, raw = String(input || "").trim();
  if (/^\d{3}\s?\d{3}$/.test(raw)) {
    const step = T.check(await T.open(t.secret), raw, t.lastStep == null ? -1 : t.lastStep);
    if (step === null) return false;
    const r = await User.updateOne({ _id: user._id, $or: [{ "totp.lastStep": { $lt: step } }, { "totp.lastStep": null }] }, { $set: { "totp.lastStep": step } });
    return r.modifiedCount === 1; // a second request with the same code at the same moment loses
  }
  const h = T.hashCode(raw);
  if (!(t.recovery || []).includes(h)) return false;
  const r = await User.updateOne({ _id: user._id, "totp.recovery": h }, { $pull: { "totp.recovery": h } });
  return r.modifiedCount === 1 ? "recovery" : false;
}

/* ---------- second sign-in step ---------- */
router.post("/auth/login/2fa", limit, wrap(async (req, res) => {
  const b = req.body || {}, ticket = String(b.ticket || "");
  need(/^[A-Za-z0-9_-]{30,60}$/.test(ticket), "Sign in again.", 401);
  const user = await User.findOne({ "totp.ticketHash": sha(ticket) }).select("+totp.secret +totp.recovery +totp.ticketHash");
  need(user && user.totp.ticketUntil > new Date(), "That took too long. Sign in again.", 401);
  const ev = (ok, reason) => LoginEvent.create({ user: user._id, username: user.username, ok, reason, ip: req.ip, ua: str(req.headers["user-agent"], 200) });
  const ok = await verify(user, b.code);
  if (!ok) {
    const tries = (user.totp.ticketTries || 0) + 1;
    await User.updateOne({ _id: user._id }, tries >= 5 ? { $unset: { "totp.ticketHash": 1, "totp.ticketUntil": 1 }, $set: { "totp.ticketTries": 0 } } : { $set: { "totp.ticketTries": tries } });
    await ev(false, "wrong-2fa-code");
    throw new A.Nope(tries >= 5 ? "Too many wrong codes. Sign in again." : "That code didn't work. Check your app's clock and try the newest code.", 401);
  }
  await User.updateOne({ _id: user._id }, { $unset: { "totp.ticketHash": 1, "totp.ticketUntil": 1 }, $set: { "totp.ticketTries": 0, failedLogins: 0, lockUntil: null, lastLoginAt: new Date() } });
  await ev(true, ok === "recovery" ? "ok-recovery-code" : "ok-2fa");
  const sess = await A.startSession(req, res, user);
  req.ems = { user, rank: await Rank.findById(user.rank).lean() };
  await A.audit(req, "auth.login", { type: "user", id: user._id, label: user.fullName }, undefined, undefined, ok === "recovery" ? "with a recovery code" : "with two-factor");
  const left = ((await User.findById(user._id).select("+totp.recovery").lean()).totp.recovery || []).length;
  if (ok === "recovery") safe(notify(user._id, { kind: "access", title: "You signed in with a recovery code", body: `${left} recovery codes left. Make new ones under My security.`, link: "/ems/security", urgent: true }));
  res.json({ success: true, csrf: sess.csrf, recoveryLeft: ok === "recovery" ? left : undefined });
}));
// called by the password step when the member has two-factor on
async function ticketFor(user) {
  const ticket = A.secret(30);
  await User.updateOne({ _id: user._id }, { $set: { "totp.ticketHash": sha(ticket), "totp.ticketUntil": new Date(Date.now() + 5 * 60e3), "totp.ticketTries": 0 } });
  return ticket;
}

/* ---------- my security ---------- */
router.get("/auth/2fa", A.signedIn, wrap(async (req, res) => {
  const u = await User.findById(req.ems.user._id).select("+totp.recovery +totp.pending").lean(), t = u.totp || {};
  res.json({ success: true, enabled: !!t.enabled, enabledAt: t.enabledAt || null, recoveryLeft: (t.recovery || []).length, pending: !!t.pending, required: required(await A.settings(), u, req.ems.perms), keyOutsideDb: String(process.env.EMS_TOTP_KEY || "").length >= 16 });
}));
router.post("/auth/2fa/setup", A.signedIn, limit, wrap(async (req, res) => {
  const u = await withTotp(req.ems.user._id);
  need(!(u.totp && u.totp.enabled), "Two-factor sign-in is already on.", 409);
  need(u.passwordHash && (await bcrypt.compare(String((req.body || {}).password || "").slice(0, 200), u.passwordHash)), "Wrong password.", 401);
  const secret = T.newSecret();
  await User.updateOne({ _id: u._id }, { $set: { "totp.pending": await T.seal(secret) } });
  res.json({ success: true, secret: secret.replace(/(.{4})/g, "$1 ").trim(), uri: T.uri(secret, u.username, ISSUER) });
}));
router.post("/auth/2fa/enable", A.signedIn, limit, wrap(async (req, res) => {
  const u = await withTotp(req.ems.user._id);
  need(u.totp && u.totp.pending && !u.totp.enabled, "Start the setup again.", 409);
  const secret = await T.open(u.totp.pending), step = T.check(secret, (req.body || {}).code);
  need(step !== null, "That code didn't work. Check the time on your phone and try the newest code.");
  const codes = T.recoveryCodes();
  await User.updateOne({ _id: u._id }, { $set: { "totp.secret": await T.seal(secret), "totp.enabled": true, "totp.enabledAt": new Date(), "totp.lastStep": step, "totp.recovery": codes.map(T.hashCode) }, $unset: { "totp.pending": 1 } });
  await A.audit(req, "auth.2fa.on", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true, recoveryCodes: codes });
}));
router.post("/auth/2fa/recovery", A.signedIn, limit, wrap(async (req, res) => {
  const u = await withTotp(req.ems.user._id); need(u.totp && u.totp.enabled, "Two-factor sign-in is off.", 409);
  need((await verify(u, (req.body || {}).code)) === true, "Enter a code from your app.", 401);
  const codes = T.recoveryCodes(); await User.updateOne({ _id: u._id }, { $set: { "totp.recovery": codes.map(T.hashCode) } });
  await A.audit(req, "auth.2fa.recovery", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true, recoveryCodes: codes });
}));
router.post("/auth/2fa/disable", A.signedIn, limit, wrap(async (req, res) => {
  const u = await withTotp(req.ems.user._id), b = req.body || {}; need(u.totp && u.totp.enabled, "Two-factor sign-in is already off.", 409);
  need(!required(await A.settings(), u, req.ems.perms), "Your position has to use two-factor sign-in, so it can't be turned off.", 403);
  need(u.passwordHash && (await bcrypt.compare(String(b.password || "").slice(0, 200), u.passwordHash)), "Wrong password.", 401);
  need(await verify(u, b.code), "That code didn't work.", 401);
  await User.updateOne({ _id: u._id }, { $unset: { totp: 1 } });
  await A.audit(req, "auth.2fa.off", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true });
}));
// lost phone and no recovery codes: an admin above them turns it off; they set it up again at the next sign-in
router.post("/members/:id/2fa/reset", A.signedIn, A.can("sys.admins"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  need(String(u._id) !== String(req.ems.user._id), "Use My security for your own account.", 403);
  need(await A.outranks(req, u), "You can only reset members below you.", 403);
  const reason = str((req.body || {}).reason, 200); need(reason.length >= 3, "Say why (for the audit log).");
  need(u.totp && u.totp.enabled, "Two-factor sign-in is off for this member.", 409);
  await User.updateOne({ _id: u._id }, { $unset: { totp: 1 } });
  await Session.deleteMany({ user: u._id }); // they sign in again, and set it up again if their position needs it
  await A.audit(req, "auth.2fa.reset", { type: "user", id: u._id, label: u.fullName }, null, null, reason);
  safe(notify(u._id, { kind: "access", title: "Your two-factor sign-in was reset", body: `By ${req.ems.user.fullName}: ${reason}`, link: "/ems/security", urgent: true }));
  res.json({ success: true });
}));

module.exports = router;
module.exports.required = required;
module.exports.ticketFor = ticketFor;
