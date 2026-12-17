// /api/fitness: my profile and settings, other people's profiles, follow, block, report, search, notifications.
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitFollow = require("../../models/fitness/FitFollow");
const FitBlock = require("../../models/fitness/FitBlock");
const FitReport = require("../../models/fitness/FitReport");
const FitNotification = require("../../models/fitness/FitNotification");
const FitToken = require("../../models/fitness/FitToken");
const media = require("../../lib/fitness/media");
const mail = require("../../lib/fitness/mail");
const { need: signedIn, maybe, issue, forget } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const { me, card, CARD } = require("./shape");
const auth = require("./auth");

const writeLimit = rateLimit({ windowMs: 60e3, max: 60, message: "Slow down a little and try again.", key: (req) => (req.fit ? "u" + req.fit._id : req.ip) });
const reportLimit = rateLimit({ windowMs: 60 * 60e3, max: 20, message: "You've sent a lot of reports. Try again later.", key: (req) => (req.fit ? "u" + req.fit._id : req.ip) });

// how two people relate. Blocks hide people from each other completely.
async function relation(viewer, target) {
  if (!viewer) return { self: false, following: null, followsYou: false, blockedByYou: false, blockedYou: false };
  if (String(viewer._id) === String(target._id)) return { self: true, following: null, followsYou: false, blockedByYou: false, blockedYou: false };
  const [out, inn, b1, b2] = await Promise.all([
    FitFollow.findOne({ follower: viewer._id, followee: target._id }).select("status").lean(),
    FitFollow.findOne({ follower: target._id, followee: viewer._id, status: "accepted" }).select("_id").lean(),
    FitBlock.exists({ blocker: viewer._id, blocked: target._id }),
    FitBlock.exists({ blocker: target._id, blocked: viewer._id }),
  ]);
  return { self: false, following: out ? out.status : null, followsYou: !!inn, blockedByYou: !!b1, blockedYou: !!b2 };
}
// may the viewer see this person's followers, following and (later) activities?
const canSeeInside = (t, rel) => rel.self || (!rel.blockedYou && !rel.blockedByYou && (!t.isPrivate || rel.following === "accepted"));
async function blockedIds(uid) {
  const [a, b] = await Promise.all([FitBlock.find({ blocker: uid }).select("blocked").lean(), FitBlock.find({ blocked: uid }).select("blocker").lean()]);
  return [...a.map((x) => x.blocked), ...b.map((x) => x.blocker)];
}
async function findPerson(username) {
  const u = await FitUser.findOne({ username: str(username, 40).toLowerCase(), status: "active" }).select(CARD.replace("settings.shareSensors", "bio createdAt settings"));
  need(u, "No one has that username.", 404);
  return u;
}
async function notify(to, type, actor, extra) {
  if (String(to) === String(actor)) return;
  if (actor && await FitBlock.exists({ blocker: to, blocked: actor })) return;
  await FitNotification.create({ to, type, actor, ...(extra || {}) });
}
router.notify = notify; router.relation = relation; router.canSeeInside = canSeeInside; router.blockedIds = blockedIds;

/* ---------------- me ---------------- */
router.get("/me", signedIn, wrap(async (req, res) => {
  const u = await FitUser.findById(req.fit._id);
  need(u, "Please sign in to Hiicrow Fitness.", 401, { signin: true });
  const [followers, following, requests, unread] = await Promise.all([
    FitFollow.countDocuments({ followee: u._id, status: "accepted" }), FitFollow.countDocuments({ follower: u._id, status: "accepted" }),
    FitFollow.countDocuments({ followee: u._id, status: "pending" }), FitNotification.countDocuments({ to: u._id, read: false }),
  ]);
  const activities = router.countActivities ? await router.countActivities(u, u) : 0;
  res.json({ success: true, me: me(u), counts: { followers, following, requests, unread, activities }, email: mail.ready() });
}));

router.put("/me", signedIn, writeLimit, wrap(async (req, res) => {
  const b = req.body || {}, u = await FitUser.findById(req.fit._id);
  if (b.username !== undefined) {
    const n = str(b.username, 40).toLowerCase();
    if (n !== u.username) { auth.checkUsername(n); need(!(await FitUser.exists({ username: n })), "That username is taken. Pick another.", 409); u.username = n; }
  }
  if (b.name !== undefined) u.name = str(b.name, 60);
  if (b.bio !== undefined) u.bio = str(b.bio, 300);
  if (b.city !== undefined) u.city = str(b.city, 60);
  const num = (v, lo, hi, label) => { if (v === "" || v === null) return null; const n = Number(v); need(Number.isFinite(n) && n >= lo && n <= hi, `Check ${label}.`); return Math.round(n * 10) / 10; };
  if (b.birthYear !== undefined) { const y = num(b.birthYear, 1900, new Date().getFullYear() - 10, "your birth year"); u.birthYear = y === null ? null : Math.round(y); }
  if (b.heightCm !== undefined) u.heightCm = num(b.heightCm, 50, 260, "your height");
  if (b.weightKg !== undefined) u.weightKg = num(b.weightKg, 20, 400, "your weight");
  if (b.maxHr !== undefined) { const v = num(b.maxHr, 100, 230, "your max heart rate (100 to 230)"); u.maxHr = v === null ? null : Math.round(v); }
  if (b.emergency !== undefined) {
    const e = b.emergency;
    if (!e || (!e.name && !e.phone && !e.email)) u.emergency = undefined;
    else {
      const name = str(e.name, 60), phone = str(e.phone, 20).replace(/[\s-]/g, ""), email = str(e.email, 254).toLowerCase();
      need(name, "Give your emergency contact's name.");
      need(/^\+?\d{6,15}$/.test(phone), "Enter your emergency contact's phone number (digits, + allowed).");
      need(!email || auth.EMAIL.test(email), "Check your emergency contact's email.");
      u.emergency = { name, phone, relation: str(e.relation, 30), email };
    }
  }
  if (b.ftp !== undefined) { const v = num(b.ftp, 30, 700, "your FTP (30 to 700 watts)"); u.ftp = v === null ? null : Math.round(v); }
  if (b.primarySport !== undefined) { need(FitUser.SPORTS.includes(b.primarySport), "Pick a sport from the list."); u.primarySport = b.primarySport; }
  if (b.isPrivate !== undefined) {
    const was = u.isPrivate; u.isPrivate = b.isPrivate === true;
    // going public lets everyone who asked in
    if (was && !u.isPrivate) {
      const waiting = await FitFollow.find({ followee: u._id, status: "pending" }).select("follower").lean();
      await FitFollow.updateMany({ followee: u._id, status: "pending" }, { $set: { status: "accepted" } });
      for (const w of waiting) await notify(w.follower, "follow_accepted", u._id);
    }
  }
  if (b.settings && typeof b.settings === "object") {
    const s = b.settings;
    if (s.defaultVisibility !== undefined) { need(["public", "followers", "private"].includes(s.defaultVisibility), "Pick who sees new activities."); u.settings.defaultVisibility = s.defaultVisibility; }
    if (s.hideEnds !== undefined) u.settings.hideEnds = s.hideEnds === true;
    if (s.showStats !== undefined) u.settings.showStats = s.showStats === true;
    if (s.shareSensors !== undefined) u.settings.shareSensors = s.shareSensors === true;
  }
  if (b.email !== undefined) {
    const e = str(b.email, 254).toLowerCase();
    if (e !== (u.email || "")) {
      if (e === "") need(!u.password, "Accounts with a password need an email address, for password resets.");
      else need(auth.EMAIL.test(e), "Enter a valid email address.");
      if (e) need(!(await FitUser.exists({ email: e, _id: { $ne: u._id } })), "Another account already uses that email.", 409);
      u.email = e || undefined; u.emailVerified = false;
      await FitToken.deleteMany({ user: u._id, kind: "verify" });
    }
  }
  await u.save(); forget(u._id);
  res.json({ success: true, me: me(u), message: "Saved." });
}));

router.post("/me/avatar", signedIn, writeLimit, media.one("picture"), wrap(async (req, res) => {
  need(req.file, "Choose a picture first.");
  const u = await FitUser.findById(req.fit._id);
  const id = await media.store(req.file, { owner: String(u._id), kind: "avatar" });
  const old = u.avatar; u.avatar = id; await u.save(); forget(u._id);
  await media.remove(old);
  res.json({ success: true, me: me(u) });
}));
router.delete("/me/avatar", signedIn, writeLimit, wrap(async (req, res) => {
  const u = await FitUser.findById(req.fit._id);
  await media.remove(u.avatar); u.avatar = null; await u.save(); forget(u._id);
  res.json({ success: true, me: me(u) });
}));

router.put("/me/password", signedIn, writeLimit, wrap(async (req, res) => {
  const b = req.body || {}, u = await FitUser.findById(req.fit._id);
  if (u.password) need(await u.checkPassword(String(b.current || "")), "Your current password is wrong.", 401);
  const p = String(b.password || "").slice(0, 200);
  auth.checkPassword(p, u.username);
  need(u.password || u.email, "Add an email address first, so you can reset this password if you forget it.");
  u.password = p; u.tokenVersion = (u.tokenVersion || 0) + 1;
  await u.save(); forget(u._id);
  res.json({ success: true, token: issue(u), me: me(u), message: "Password changed. You're signed out on other devices." });
}));

// Delete my account and everything that is mine. Later parts (activities, routes, ...) add to DELETE_HOOKS.
const DELETE_HOOKS = [];
router.DELETE_HOOKS = DELETE_HOOKS;
router.delete("/me", signedIn, writeLimit, wrap(async (req, res) => {
  const b = req.body || {}, u = await FitUser.findById(req.fit._id);
  if (u.password) need(await u.checkPassword(String(b.password || "")), "Your password is wrong.", 401);
  else need(str(b.confirm, 40).toLowerCase() === u.username, "Type your username to confirm.");
  for (const h of DELETE_HOOKS) await h(u._id);
  await Promise.all([
    FitFollow.deleteMany({ $or: [{ follower: u._id }, { followee: u._id }] }),
    FitBlock.deleteMany({ $or: [{ blocker: u._id }, { blocked: u._id }] }),
    FitNotification.deleteMany({ $or: [{ to: u._id }, { actor: u._id }] }),
    FitToken.deleteMany({ user: u._id }),
    FitReport.updateMany({ reporter: u._id }, { $set: { reporter: null } }),
    media.remove(u.avatar),
  ]);
  await u.deleteOne(); forget(u._id);
  res.json({ success: true, message: "Your account and everything in it have been deleted." });
}));

/* ---------------- pictures ---------------- */
// profile pictures are public (like on any sports network), except to someone the owner blocked
router.get("/media/:id", maybe, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That picture is gone.", 404);
  const owner = await FitUser.findOne({ avatar: req.params.id, status: "active" }).select("_id").lean();
  need(owner, "That picture is gone.", 404);
  if (req.fit) need(!(await FitBlock.exists({ blocker: owner._id, blocked: req.fit._id })), "That picture is gone.", 404);
  await media.show(res, req.params.id, { cache: "public, max-age=86400" });
}));

/* ---------------- people ---------------- */
router.get("/users/search", maybe, wrap(async (req, res) => {
  const q = str(req.query.q, 40).toLowerCase().replace(/^@/, "");
  need(q.length >= 2, "Type at least 2 letters.");
  const rx = new RegExp("^" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), rxWord = new RegExp("\\b" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const hide = req.fit ? [req.fit._id, ...(await blockedIds(req.fit._id))] : [];
  const list = await FitUser.find({ status: "active", _id: { $nin: hide }, $or: [{ username: rx }, { name: rxWord }] }).select(CARD).sort({ username: 1 }).limit(20).lean();
  const mine = req.fit ? new Map((await FitFollow.find({ follower: req.fit._id, followee: { $in: list.map((x) => x._id) } }).select("followee status").lean()).map((f) => [String(f.followee), f.status])) : new Map();
  res.json({ success: true, items: list.map((u) => card(u, { following: mine.get(String(u._id)) || null })) });
}));

router.get("/users/:username", maybe, wrap(async (req, res) => {
  const t = await findPerson(req.params.username), rel = await relation(req.fit, t);
  need(!rel.blockedYou, "No one has that username.", 404); // to someone they blocked, they don't exist
  const [followers, following] = await Promise.all([FitFollow.countDocuments({ followee: t._id, status: "accepted" }), FitFollow.countDocuments({ follower: t._id, status: "accepted" })]);
  const open = canSeeInside(t, rel);
  const activities = router.countActivities ? await router.countActivities(req.fit, t) : 0;
  res.json({ success: true, user: card(t, { bio: t.bio || "", joined: t.createdAt }), relation: rel, counts: { followers, following, activities }, canSeeInside: open });
}));

async function listOf(req, res, which) {
  const t = await findPerson(req.params.username), rel = await relation(req.fit, t);
  need(!rel.blockedYou, "No one has that username.", 404);
  need(canSeeInside(t, rel), "This account is private. Follow it to see who they follow and who follows them.", 403);
  const page = Math.max(0, Math.min(200, Number(req.query.page) || 0));
  const q = which === "followers" ? { followee: t._id, status: "accepted" } : { follower: t._id, status: "accepted" };
  const rows = await FitFollow.find(q).sort({ createdAt: -1 }).skip(page * 50).limit(51).populate(which === "followers" ? "follower" : "followee", CARD).lean();
  const hide = new Set(req.fit ? (await blockedIds(req.fit._id)).map(String) : []);
  const people = rows.slice(0, 50).map((r) => r[which === "followers" ? "follower" : "followee"]).filter((u) => u && u.status === "active" && !hide.has(String(u._id)));
  const mine = req.fit ? new Map((await FitFollow.find({ follower: req.fit._id, followee: { $in: people.map((x) => x._id) } }).select("followee status").lean()).map((f) => [String(f.followee), f.status])) : new Map();
  res.json({ success: true, items: people.map((u) => card(u, { following: mine.get(String(u._id)) || null, self: req.fit && String(u._id) === String(req.fit._id) })), more: rows.length > 50 });
}
router.get("/users/:username/followers", maybe, wrap((req, res) => listOf(req, res, "followers")));
router.get("/users/:username/following", maybe, wrap((req, res) => listOf(req, res, "following")));

router.post("/users/:username/follow", signedIn, writeLimit, wrap(async (req, res) => {
  const t = await findPerson(req.params.username), rel = await relation(req.fit, t);
  need(!rel.self, "You can't follow yourself.");
  need(!rel.blockedYou, "No one has that username.", 404);
  need(!rel.blockedByYou, "You blocked this person. Unblock them first.", 409);
  if (rel.following) return res.json({ success: true, following: rel.following });
  const status = t.isPrivate ? "pending" : "accepted";
  try { await FitFollow.create({ follower: req.fit._id, followee: t._id, status }); } catch (e) { if (e.code !== 11000) throw e; }
  await notify(t._id, status === "pending" ? "follow_request" : "follow", req.fit._id);
  res.status(201).json({ success: true, following: status });
}));
router.delete("/users/:username/follow", signedIn, writeLimit, wrap(async (req, res) => {
  const t = await findPerson(req.params.username);
  await FitFollow.deleteOne({ follower: req.fit._id, followee: t._id });
  await FitNotification.deleteMany({ to: t._id, actor: req.fit._id, type: "follow_request" });
  res.json({ success: true, following: null });
}));
// stop someone following me (without blocking them)
router.delete("/users/:username/follower", signedIn, writeLimit, wrap(async (req, res) => {
  const t = await findPerson(req.params.username);
  await FitFollow.deleteOne({ follower: t._id, followee: req.fit._id });
  res.json({ success: true });
}));

router.get("/me/requests", signedIn, wrap(async (req, res) => {
  const rows = await FitFollow.find({ followee: req.fit._id, status: "pending" }).sort({ createdAt: -1 }).limit(100).populate("follower", CARD).lean();
  res.json({ success: true, items: rows.filter((r) => r.follower && r.follower.status === "active").map((r) => ({ id: String(r._id), at: r.createdAt, user: card(r.follower) })) });
}));
router.post("/me/requests/:id/:act", signedIn, writeLimit, wrap(async (req, res) => {
  need(OID.test(req.params.id) && ["accept", "decline"].includes(req.params.act), "That request is gone.", 404);
  const f = await FitFollow.findOne({ _id: req.params.id, followee: req.fit._id, status: "pending" });
  need(f, "That request is gone.", 404);
  if (req.params.act === "accept") { f.status = "accepted"; await f.save(); await notify(f.follower, "follow_accepted", req.fit._id); }
  else await f.deleteOne();
  await FitNotification.deleteMany({ to: req.fit._id, actor: f.follower, type: "follow_request" });
  res.json({ success: true });
}));

/* ---------------- block and report ---------------- */
router.get("/me/blocks", signedIn, wrap(async (req, res) => {
  const rows = await FitBlock.find({ blocker: req.fit._id }).sort({ createdAt: -1 }).populate("blocked", CARD).lean();
  res.json({ success: true, items: rows.filter((r) => r.blocked).map((r) => card(r.blocked)) });
}));
router.post("/users/:username/block", signedIn, writeLimit, wrap(async (req, res) => {
  const t = await FitUser.findOne({ username: str(req.params.username, 40).toLowerCase() }).select("_id");
  need(t, "No one has that username.", 404);
  need(String(t._id) !== String(req.fit._id), "You can't block yourself.");
  try { await FitBlock.create({ blocker: req.fit._id, blocked: t._id }); } catch (e) { if (e.code !== 11000) throw e; }
  await FitFollow.deleteMany({ $or: [{ follower: req.fit._id, followee: t._id }, { follower: t._id, followee: req.fit._id }] });
  await FitNotification.deleteMany({ to: req.fit._id, actor: t._id });
  res.json({ success: true, message: "Blocked. They can't see your profile or find you, and you no longer follow each other." });
}));
router.delete("/users/:username/block", signedIn, writeLimit, wrap(async (req, res) => {
  const t = await FitUser.findOne({ username: str(req.params.username, 40).toLowerCase() }).select("_id");
  need(t, "No one has that username.", 404);
  await FitBlock.deleteOne({ blocker: req.fit._id, blocked: t._id });
  res.json({ success: true, message: "Unblocked." });
}));

router.post("/reports", signedIn, reportLimit, wrap(async (req, res) => {
  const b = req.body || {};
  need(["user"].includes(b.type), "That can't be reported here."); // activities and comments: feed.js
  need(["spam", "harassment", "inappropriate", "fake", "impersonation", "other"].includes(b.reason), "Pick a reason.");
  const t = await FitUser.findOne({ username: str(b.username, 40).toLowerCase() }).select("_id");
  need(t, "No one has that username.", 404);
  need(String(t._id) !== String(req.fit._id), "You can't report yourself.");
  const dup = await FitReport.exists({ reporter: req.fit._id, targetType: "user", targetId: t._id, status: "open" });
  if (!dup) await FitReport.create({ reporter: req.fit._id, targetType: "user", targetId: t._id, targetUser: t._id, reason: b.reason, details: str(b.details, 1000) });
  res.status(201).json({ success: true, message: "Thanks. The site admins will look at it." });
}));

/* ---------------- notifications ---------------- */
router.get("/notifications", signedIn, wrap(async (req, res) => {
  const before = req.query.before && !isNaN(Date.parse(req.query.before)) ? new Date(req.query.before) : null;
  const rows = await FitNotification.find({ to: req.fit._id, ...(before ? { createdAt: { $lt: before } } : {}) }).sort({ createdAt: -1 }).limit(31).populate("actor", CARD).lean();
  const items = rows.slice(0, 30).filter((n) => !n.actor || n.actor.status === "active").map((n) => ({ id: String(n._id), type: n.type, read: n.read, at: n.createdAt, text: n.text, ref: n.ref ? String(n.ref) : null, actor: n.actor ? card(n.actor) : null }));
  res.json({ success: true, items, more: rows.length > 30, unread: await FitNotification.countDocuments({ to: req.fit._id, read: false }) });
}));
router.post("/notifications/read", signedIn, writeLimit, wrap(async (req, res) => {
  const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.filter((x) => OID.test(String(x))).slice(0, 100) : null;
  await FitNotification.updateMany({ to: req.fit._id, read: false, ...(ids ? { _id: { $in: ids } } : {}) }, { $set: { read: true } });
  res.json({ success: true, unread: await FitNotification.countDocuments({ to: req.fit._id, read: false }) });
}));

module.exports = router;
