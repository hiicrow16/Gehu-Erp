// Step 5 of Hiicrow Fitness: the feed, other people's activity lists, kudos, comments, photos, stats and
// personal records. Every list goes through the same privacy rules as a single activity (activities.js canView).
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitFollow = require("../../models/fitness/FitFollow");
const FitBlock = require("../../models/fitness/FitBlock");
const FitActivity = require("../../models/fitness/FitActivity");
const FitKudos = require("../../models/fitness/FitKudos");
const FitComment = require("../../models/fitness/FitComment");
const FitReport = require("../../models/fitness/FitReport");
const FitNotification = require("../../models/fitness/FitNotification");
const geo = require("../../lib/fitness/geo");
const media = require("../../lib/fitness/media");
const { need: signedIn, maybe } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const { card, CARD } = require("./shape");
const social = require("./social");
const acts = require("./activities");

const kudosLimit = rateLimit({ windowMs: 60e3, max: 60, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const commentLimit = rateLimit({ windowMs: 10 * 60e3, max: 30, message: "That's a lot of comments. Wait a few minutes.", key: (req) => "u" + req.fit._id });
const photoLimit = rateLimit({ windowMs: 60 * 60e3, max: 30, message: "That's a lot of photos for one hour. Try again later.", key: (req) => "u" + req.fit._id });
const reportLimit = rateLimit({ windowMs: 60 * 60e3, max: 20, message: "You've sent a lot of reports. Try again later.", key: (req) => "u" + req.fit._id });
const MAX_PHOTOS = 6, GONE = "That activity doesn't exist, or you can't see it.";
const isMe = (viewer, id) => !!viewer && String(viewer._id) === String(id);

// Which of this owner's activities may this viewer see? A database filter, or null for none.
async function visible(viewer, owner) {
  if (!owner || owner.status !== "active") return null;
  if (isMe(viewer, owner._id)) return { owner: owner._id, archived: { $ne: true } };
  const rel = await social.relation(viewer, owner);
  if (rel.blockedYou || rel.blockedByYou) return null;
  const follows = rel.following === "accepted";
  if (owner.isPrivate && !follows) return null;
  return { owner: owner._id, archived: { $ne: true }, visibility: { $in: follows ? ["public", "followers"] : ["public"] } };
}

// small outline of the map for lists; other people get it without the hidden start and finish
function preview(a, mine) {
  if (!a.track) return null;
  const segs = mine || !a.hideEnds ? a.track : geo.trimEnds(a.track);
  if (!segs) return null;
  const flat = [].concat(...segs), n = Math.min(60, flat.length);
  return n < 2 ? null : Array.from({ length: n }, (_, i) => flat[Math.round((i * (flat.length - 1)) / (n - 1))]).map((p) => [p[0], p[1]]);
}
// list rows (no full tracks), with "did I give kudos" filled in
async function rows(list, viewer) {
  const owners = new Map((await FitUser.find({ _id: { $in: [...new Set(list.map((a) => String(a.owner)))] } }).select(CARD).lean()).map((u) => [String(u._id), u]));
  const mine = viewer ? new Set((await FitKudos.find({ from: viewer._id, activity: { $in: list.map((a) => a._id) } }).select("activity").lean()).map((k) => String(k.activity))) : new Set();
  return list.filter((a) => owners.get(String(a.owner))).map((a) => {
    const self = isMe(viewer, a.owner), v = acts.view({ ...a, track: null }, owners.get(String(a.owner)), self);
    delete v.track; delete v.elevProfile; delete v.bbox; delete v.trimmed;
    return { ...v, preview: preview(a, self), kudosByMe: mine.has(String(a._id)) };
  });
}
const beforeOf = (q) => (q && !isNaN(Date.parse(q)) ? new Date(q) : null);
const LIST = "-elevProfile -clientId -bests";

/* ---------------- feed and lists ---------------- */
// my activities and those of people I follow, newest first
router.get("/feed", signedIn, wrap(async (req, res) => {
  const meId = req.fit._id, before = beforeOf(req.query.before);
  const [follows, blocked] = await Promise.all([FitFollow.find({ follower: meId, status: "accepted" }).select("followee").lean(), social.blockedIds(meId)]);
  const no = new Set(blocked.map(String));
  const ids = follows.map((f) => f.followee).filter((id) => !no.has(String(id)));
  const active = (await FitUser.find({ _id: { $in: ids }, status: "active" }).select("_id").lean()).map((u) => u._id);
  const list = await FitActivity.find({
    $or: [{ owner: meId }, { owner: { $in: active }, visibility: { $in: ["public", "followers"] } }], archived: { $ne: true },
    ...(before ? { startedAt: { $lt: before } } : {}),
  }).sort({ startedAt: -1 }).limit(21).select(LIST).lean();
  res.json({ success: true, items: await rows(list.slice(0, 20), req.fit), more: list.length > 20, following: ids.length });
}));

// someone's activities, as far as this viewer may see them
router.get("/users/:username/activities", maybe, wrap(async (req, res) => {
  const u = await FitUser.findOne({ username: str(req.params.username, 40).toLowerCase(), status: "active" }).select(CARD.replace("settings.shareSensors", "settings"));
  need(u, "No one has that username.", 404);
  const f = await visible(req.fit, u);
  if (!f) return res.json({ success: true, items: [], more: false, hidden: true });
  const before = beforeOf(req.query.before), sport = FitUser.SPORTS.includes(req.query.sport) ? req.query.sport : null;
  const list = await FitActivity.find({ ...f, ...(sport ? { sport } : {}), ...(before ? { startedAt: { $lt: before } } : {}) }).sort({ startedAt: -1 }).limit(21).select(LIST).lean();
  res.json({ success: true, items: await rows(list.slice(0, 20), req.fit), more: list.length > 20 });
}));

/* ---------------- one activity: kudos, comments, photos ---------------- */
async function open(req, id) {
  need(OID.test(String(id)), GONE, 404);
  const a = await FitActivity.findById(id).select("-track -elevProfile");
  need(a, GONE, 404);
  const owner = await FitUser.findById(a.owner).select(CARD).lean();
  need(!a.archived && await acts.canView(req.fit, owner, a.visibility), GONE, 404); // merged/split originals are put away
  return { a, owner, mine: isMe(req.fit, a.owner) };
}

router.get("/activities/:id/kudos", maybe, wrap(async (req, res) => {
  const { a } = await open(req, req.params.id);
  const no = req.fit ? new Set((await social.blockedIds(req.fit._id)).map(String)) : new Set();
  const list = await FitKudos.find({ activity: a._id }).sort({ createdAt: -1 }).limit(200).populate("from", CARD).lean();
  res.json({ success: true, count: a.kudosCount, items: list.filter((k) => k.from && k.from.status === "active" && !no.has(String(k.from._id))).map((k) => card(k.from)) });
}));
router.post("/activities/:id/kudos", signedIn, kudosLimit, wrap(async (req, res) => {
  const { a, mine } = await open(req, req.params.id);
  need(!mine, "You can't give kudos to your own activity.");
  try {
    await FitKudos.create({ activity: a._id, owner: a.owner, from: req.fit._id });
    await FitActivity.updateOne({ _id: a._id }, { $inc: { kudosCount: 1 } });
    await social.notify(a.owner, "like", req.fit._id, { ref: a._id, text: `gave you kudos on "${a.title}"`.slice(0, 300) });
  } catch (e) { if (e.code !== 11000) throw e; } // already given
  const n = await FitActivity.findById(a._id).select("kudosCount").lean();
  res.json({ success: true, kudos: true, count: n.kudosCount });
}));
router.delete("/activities/:id/kudos", signedIn, kudosLimit, wrap(async (req, res) => {
  const { a } = await open(req, req.params.id);
  const r = await FitKudos.deleteOne({ activity: a._id, from: req.fit._id });
  if (r.deletedCount) {
    await FitActivity.updateOne({ _id: a._id }, { $inc: { kudosCount: -1 } });
    await FitNotification.deleteMany({ to: a.owner, actor: req.fit._id, type: "like", ref: a._id }); // taken back: no stale "gave you kudos"
  }
  const n = await FitActivity.findById(a._id).select("kudosCount").lean();
  res.json({ success: true, kudos: false, count: n.kudosCount });
}));

const commentNote = (title, text) => `commented on "${title}": ${text}`.slice(0, 300);
router.commentNote = commentNote;
const commentOut = (c, viewer, owner) => ({ id: String(c._id), author: card(c.author), text: c.text, at: c.createdAt, canDelete: isMe(viewer, c.author._id) || isMe(viewer, owner) });
router.get("/activities/:id/comments", maybe, wrap(async (req, res) => {
  const { a } = await open(req, req.params.id);
  // comments from people this viewer blocked (or who blocked them) are left out for them
  const no = req.fit ? new Set((await social.blockedIds(req.fit._id)).map(String)) : new Set();
  const list = await FitComment.find({ activity: a._id }).sort({ createdAt: 1 }).limit(500).populate("author", CARD).lean();
  res.json({ success: true, items: list.filter((c) => c.author && c.author.status === "active" && !no.has(String(c.author._id))).map((c) => commentOut(c, req.fit, a.owner)) });
}));
router.post("/activities/:id/comments", signedIn, commentLimit, wrap(async (req, res) => {
  const { a } = await open(req, req.params.id);
  const text = str((req.body || {}).text, 500);
  need(text, "Write something first.");
  const c = await FitComment.create({ activity: a._id, owner: a.owner, author: req.fit._id, text });
  await FitActivity.updateOne({ _id: a._id }, { $inc: { commentCount: 1 } });
  await social.notify(a.owner, "comment", req.fit._id, { ref: a._id, text: commentNote(a.title, text) });
  await c.populate("author", CARD);
  res.status(201).json({ success: true, comment: commentOut(c.toObject(), req.fit, a.owner) });
}));
router.delete("/activities/:id/comments/:cid", signedIn, kudosLimit, wrap(async (req, res) => {
  need(OID.test(req.params.cid), "That comment is gone.", 404);
  const c = await FitComment.findOne({ _id: req.params.cid, activity: OID.test(req.params.id) ? req.params.id : null });
  need(c && (isMe(req.fit, c.author) || isMe(req.fit, c.owner)), "That comment is gone.", 404);
  await c.deleteOne();
  await FitActivity.updateOne({ _id: c.activity }, { $inc: { commentCount: -1 } });
  const t = await FitActivity.findById(c.activity).select("title").lean();
  if (t) await FitNotification.deleteOne({ to: c.owner, actor: c.author, type: "comment", ref: c.activity, text: commentNote(t.title, c.text) });
  res.json({ success: true, message: "Comment deleted." });
}));

// photos: only the owner adds them; whoever can see the activity can see them. Location data is removed.
router.post("/activities/:id/photos", signedIn, photoLimit, media.one("photo"), wrap(async (req, res) => {
  const { a, mine } = await open(req, req.params.id);
  need(mine, GONE, 404);
  need((a.photos || []).length < MAX_PHOTOS, `An activity can have at most ${MAX_PHOTOS} photos.`);
  const id = await media.store(req.file, { kind: "activity", activity: a._id, owner: a.owner }, { only: ["image/jpeg", "image/png"], strip: true });
  const r = await FitActivity.updateOne({ _id: a._id, $expr: { $lt: [{ $size: { $ifNull: ["$photos", []] } }, MAX_PHOTOS] } }, { $push: { photos: { id, at: new Date() } } });
  if (!r.modifiedCount) { await media.remove(id); need(false, `An activity can have at most ${MAX_PHOTOS} photos.`); }
  const n = await FitActivity.findById(a._id).select("photos").lean();
  res.status(201).json({ success: true, photos: n.photos.map((p) => String(p.id)), message: "Photo added." });
}));
router.delete("/activities/:id/photos/:pid", signedIn, kudosLimit, wrap(async (req, res) => {
  const { a, mine } = await open(req, req.params.id);
  need(mine && OID.test(req.params.pid) && (a.photos || []).some((p) => String(p.id) === req.params.pid), "That photo is gone.", 404);
  await FitActivity.updateOne({ _id: a._id }, { $pull: { photos: { id: a.photos.find((p) => String(p.id) === req.params.pid).id } } });
  await media.remove(req.params.pid);
  res.json({ success: true, message: "Photo deleted." });
}));
router.get("/activities/:id/photos/:pid", maybe, wrap(async (req, res) => {
  const { a } = await open(req, req.params.id);
  need((a.photos || []).some((p) => String(p.id) === req.params.pid), "That photo is gone.", 404);
  await media.show(res, req.params.pid, { cache: "private, max-age=3600" });
}));

/* ---------------- reports on activities and comments (people: social.js) ---------------- */
router.post("/reports", signedIn, reportLimit, wrap(async (req, res, next) => {
  const b = req.body || {};
  if (!["activity", "comment"].includes(b.type)) return next();
  need(["spam", "harassment", "inappropriate", "fake", "impersonation", "other"].includes(b.reason), "Pick a reason.");
  need(OID.test(String(b.id)), "That's gone.", 404);
  let act = b.id, owner;
  if (b.type === "comment") {
    const c = await FitComment.findById(b.id).lean();
    need(c, "That comment is gone.", 404);
    act = c.activity; owner = c.author;
  }
  const { a } = await open(req, act);
  if (b.type === "activity") owner = a.owner;
  need(!isMe(req.fit, owner), "You can't report your own.");
  const dup = await FitReport.exists({ reporter: req.fit._id, targetType: b.type, targetId: b.id, status: "open" });
  if (!dup) await FitReport.create({ reporter: req.fit._id, targetType: b.type, targetId: b.id, targetUser: owner, reason: b.reason, details: str(b.details, 1000) });
  res.status(201).json({ success: true, message: "Thanks. The site admins will look at it." });
}));

/* ---------------- stats and personal records ---------------- */
const IST = 330 * 60e3; // India has no daylight saving, so a fixed offset is exact
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
function weekStart(t) { const d = new Date(t + IST); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.getTime(); } // Monday, India time (as a shifted date)
const add = (o, a) => { o.n++; o.distanceM += a.distanceM || 0; o.movingSec += a.movingSec || 0; o.elevGainM += a.elevGainM || 0; return o; };
const zero = () => ({ n: 0, distanceM: 0, movingSec: 0, elevGainM: 0 });

async function whoseStats(req) {
  const u = await FitUser.findOne({ username: str(req.params.username, 40).toLowerCase(), status: "active" }).select(CARD.replace("settings.shareSensors", "settings"));
  need(u, "No one has that username.", 404);
  const self = isMe(req.fit, u._id);
  const f = await visible(req.fit, u);
  const hidden = !f || (!self && u.settings && u.settings.showStats === false);
  return { u, f, hidden, self };
}

router.get("/users/:username/stats", maybe, wrap(async (req, res) => {
  const { f, hidden } = await whoseStats(req);
  if (hidden) return res.json({ success: true, hidden: true });
  const sport = FitUser.SPORTS.includes(req.query.sport) ? req.query.sport : null;
  const q = { ...f, ...(sport ? { sport } : {}) };
  const now = Date.now(), thisWeek = weekStart(now), shifted = new Date(now + IST);
  const firstMonth = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() - 11, 1) - IST;
  const since = Math.min(thisWeek - 11 * 7 * 864e5 - IST, firstMonth);
  const [recent, all, sports] = await Promise.all([
    FitActivity.find({ ...q, startedAt: { $gte: new Date(since) } }).select("startedAt sport distanceM movingSec elevGainM").lean(),
    FitActivity.aggregate([{ $match: q }, { $group: { _id: null, n: { $sum: 1 }, distanceM: { $sum: "$distanceM" }, movingSec: { $sum: "$movingSec" }, elevGainM: { $sum: { $ifNull: ["$elevGainM", 0] } }, first: { $min: "$startedAt" } } }]),
    FitActivity.aggregate([{ $match: f }, { $group: { _id: "$sport", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
  ]);
  const weeks = Array.from({ length: 12 }, (_, i) => ({ start: ymd(thisWeek - (11 - i) * 7 * 864e5), ...zero() }));
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() - 11 + i, 1)); return { month: d.toISOString().slice(0, 7), ...zero() }; });
  const year = String(shifted.getUTCFullYear()), ytd = zero(), bySport = {};
  for (const a of recent) {
    const t = a.startedAt.getTime(), w = weeks.find((x) => x.start === ymd(weekStart(t))), m = months.find((x) => x.month === new Date(t + IST).toISOString().slice(0, 7));
    if (w) add(w, a); if (m) add(m, a);
    if (new Date(t + IST).toISOString().slice(0, 4) === year) { add(ytd, a); add(bySport[a.sport] = bySport[a.sport] || zero(), a); }
  }
  const tot = all[0] || { ...zero(), first: null };
  res.json({ success: true, sport, weeks, months, year: { year, ...ytd, bySport }, all: { n: tot.n, distanceM: tot.distanceM, movingSec: tot.movingSec, elevGainM: tot.elevGainM, since: tot.first }, sports: sports.map((s) => s._id) });
}));

router.get("/users/:username/records", maybe, wrap(async (req, res) => {
  const { f, hidden } = await whoseStats(req);
  if (hidden) return res.json({ success: true, hidden: true });
  // older GPS activities saved before records existed get their bests worked out now, a few at a time
  const old = await FitActivity.find({ owner: f.owner, track: { $ne: null }, bests: { $exists: false } }).limit(30).select("track sport");
  for (const a of old) { a.bests = geo.bests(a.track, a.sport); await FitActivity.updateOne({ _id: a._id }, { $set: { bests: a.bests } }); }
  const list = await FitActivity.find({ ...f, "quality.flagged": { $ne: true }, bests: { $exists: true } }).select("sport title startedAt bests distanceM elevGainM movingSec").lean();
  const out = {};
  for (const a of list) {
    const r = out[a.sport] = out[a.sport] || { bests: {}, longest: null, climb: null, time: null };
    const ref = (v) => ({ value: v, id: String(a._id), title: a.title, at: a.startedAt });
    for (const [d, s] of Object.entries(a.bests || {})) if (!r.bests[d] || s < r.bests[d].value) r.bests[d] = ref(s);
    if (a.distanceM && (!r.longest || a.distanceM > r.longest.value)) r.longest = ref(a.distanceM);
    if (a.elevGainM && (!r.climb || a.elevGainM > r.climb.value)) r.climb = ref(a.elevGainM);
    if (a.movingSec && (!r.time || a.movingSec > r.time.value)) r.time = ref(a.movingSec);
  }
  const sports = Object.keys(out).map((sport) => ({ sport, ...out[sport], bests: (geo.BEST_DIST[sport] || []).filter((d) => out[sport].bests[d]).map((d) => ({ distance: d, label: acts.label(d), ...out[sport].bests[d] })) }));
  res.json({ success: true, sports, counted: list.length });
}));

module.exports = router;
