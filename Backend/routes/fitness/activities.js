// /api/fitness/activities: save a GPS recording or a hand-entered activity, see one, change it, delete it.
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const FitRoute = require("../../models/fitness/FitRoute");
const geo = require("../../lib/fitness/geo");
const quality = require("../../lib/fitness/quality");
const { need: signedIn, maybe } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const { card, CARD } = require("./shape");
const social = require("./social");
const purge = require("../../lib/fitness/purge");
const FitKudos = require("../../models/fitness/FitKudos");
const FitNotification = require("../../models/fitness/FitNotification");
const FitGear = require("../../models/fitness/FitGear");
const progress = require("../../lib/fitness/progress");
// the gear for an activity: the one asked for (it must be mine), else my default for the sport (Phase D)
async function gearFor(owner, asked, sport) {
  if (asked === null || asked === "") return null;
  if (asked !== undefined) {
    need(OID.test(String(asked)) && await FitGear.exists({ _id: asked, owner }), "Pick your own gear.");
    return asked;
  }
  return progress.defaultGear(owner, sport);
}

const saveLimit = rateLimit({ windowMs: 60 * 60e3, max: 40, message: "That's a lot of activities in an hour. Try again later.", key: (req) => "u" + req.fit._id });
const editLimit = rateLimit({ windowMs: 60e3, max: 60, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const VIS = ["public", "followers", "private"];
const WORD = { Gym: "Workout", Other: "Activity" };

// "Morning Run", by the time of day in India
function defaultTitle(sport, when) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(when));
  const part = h >= 5 && h < 12 ? "Morning" : h < 17 && h >= 12 ? "Afternoon" : h >= 17 && h < 21 ? "Evening" : "Night";
  return `${part} ${WORD[sport] || sport}`;
}

// may this viewer see this activity (or route) of this owner?
async function canView(viewer, owner, visibility) {
  if (!owner || owner.status !== "active") return false;
  if (viewer && String(viewer._id) === String(owner._id)) return true;
  if (visibility === "private") return false;
  const rel = await social.relation(viewer, owner);
  if (rel.blockedYou || rel.blockedByYou) return false;
  if (owner.isPrivate || visibility === "followers") return rel.following === "accepted";
  return true;
}
router.canView = canView;

function view(a, owner, mine) {
  let track = null, trimmed = false;
  if (a.track) {
    if (mine) track = a.track;
    else if (a.hideEnds) { track = geo.trimEnds(a.track); trimmed = true; }
    else track = a.track.map((s) => s.map((p) => [p[0], p[1]])); // others never get the times or heights of each point
  }
  return {
    id: String(a._id), owner: card(owner), mine, sport: a.sport, title: a.title, description: a.description, visibility: a.visibility, hideEnds: a.hideEnds,
    source: a.source, startedAt: a.startedAt, elapsedSec: a.elapsedSec, movingSec: a.movingSec, distanceM: a.distanceM, elevGainM: a.elevGainM, elevLossM: a.elevLossM,
    elevSource: a.elevSource, elevProfile: mine || !a.hideEnds ? a.elevProfile : null, avgSpeed: a.avgSpeed, maxSpeed: a.maxSpeed, gaps: a.gaps,
    track, trimmed, bbox: track ? a.bbox : null, route: a.route ? String(a.route) : null, createdAt: a.createdAt,
    photos: (a.photos || []).map((p) => String(p.id)), kudosCount: a.kudosCount || 0, commentCount: a.commentCount || 0, prs: a.prs || [],
    madeBy: a.madeBy || null,
    // heart rate, power and cadence: to the owner, and to others only if the owner shares them
    sensors: mine || (owner && owner.settings && owner.settings.shareSensors) ? a.sensors || null : null,
    ...(mine ? {
      original: a.original && a.original.id ? { name: a.original.name, format: a.original.format, size: a.original.size } : null,
      archived: !!a.archived, replacedBy: (a.replacedBy || []).map(String), madeFrom: (a.madeFrom || []).map(String),
      gear: a.gear ? String(a.gear) : null,
    } : {}),
    event: a.event ? String(a.event) : null, // the event page itself decides who may open it
    // only the owner is told about quality flags, in plain words
    quality: mine && a.quality && a.quality.flagged ? { flagged: true, reasons: a.quality.issues.map((i) => quality.words(i, a.sport)) } : null,
  };
}
router.view = view;

router.post("/", signedIn, saveLimit, wrap(async (req, res) => {
  const b = req.body || {}, me = await FitUser.findById(req.fit._id);
  need(me, "Please sign in to Hiicrow Fitness.", 401);
  const clientId = b.clientId ? str(b.clientId, 64) : null;
  if (clientId) {
    need(/^[\w-]{8,64}$/.test(clientId), "Bad recording id.");
    const dup = await FitActivity.findOne({ owner: me._id, clientId });
    if (dup) return res.json({ success: true, activity: view(dup, me, true), again: true }); // the phone retried an upload that already worked
  }
  need(FitUser.SPORTS.includes(b.sport), "Pick a sport.");
  const startedAt = new Date(Number(b.startedAt));
  need(!isNaN(startedAt), "When did it start?");
  need(startedAt <= new Date(Date.now() + 10 * 60e3), "That start time is in the future.");
  need(startedAt >= new Date(Date.now() - 366 * 864e5), "Activities more than a year old can't be added.");
  const visibility = VIS.includes(b.visibility) ? b.visibility : me.settings.defaultVisibility || "followers";
  const doc = {
    owner: me._id, clientId, sport: b.sport, startedAt, visibility, hideEnds: me.settings.hideEnds !== false,
    title: str(b.title, 80) || defaultTitle(b.sport, startedAt), description: str(b.description, 1000),
  };
  if (b.routeId && OID.test(String(b.routeId))) {
    const r = await FitRoute.findById(b.routeId).select("owner visibility").lean();
    if (r && (String(r.owner) === String(me._id) || r.visibility === "public")) doc.route = r._id;
  }
  if (Array.isArray(b.segments)) {
    let c;
    try { c = geo.clean(b.segments, b.sport); } catch (e) { need(false, e.message); }
    const t = geo.analyze(c.segs, b.sport);
    need(t.elapsedSec >= 30, "This recording is under 30 seconds, too short to save.");
    need(startedAt.getTime() + t.elapsedSec * 1000 <= Date.now() + 10 * 60e3, "The recording's times are in the future. Check your phone's clock.");
    need(t.elapsedSec <= 48 * 3600, "A recording can be at most 48 hours long.");
    Object.assign(doc, { source: "gps", track: c.segs, gaps: c.gaps, elapsedSec: t.elapsedSec, movingSec: t.movingSec, distanceM: t.distanceM, avgSpeed: t.avgSpeed, maxSpeed: t.maxSpeed, bbox: t.bbox }, await geo.elevation(c.segs));
  } else {
    const m = b.manual || {};
    const sec = Math.round(Number(m.elapsedSec)), d = m.distanceM === "" || m.distanceM == null ? 0 : Number(m.distanceM), up = m.elevGainM === "" || m.elevGainM == null ? null : Number(m.elevGainM);
    need(Number.isFinite(sec) && sec >= 60 && sec <= 48 * 3600, "Enter how long it took (1 minute to 48 hours).");
    need(Number.isFinite(d) && d >= 0 && d <= 1e6, "Check the distance.");
    need(up === null || (Number.isFinite(up) && up >= 0 && up <= 15000), "Check the elevation gain.");
    need(startedAt <= new Date(Date.now() + 60e3), "That start time is in the future.");
    const speed = d / sec, cap = geo.MAX_SPEED[b.sport] || 40;
    need(speed <= cap, `That's faster than anyone ${b.sport === "Ride" ? "rides" : "moves"} (over ${Math.round(cap * 3.6)} km/h). Check the distance and time.`);
    Object.assign(doc, { source: "manual", elapsedSec: sec, movingSec: sec, distanceM: Math.round(d), avgSpeed: Math.round(speed * 100) / 100, elevGainM: up === null ? null : Math.round(up), elevSource: up === null ? null : "manual" });
  }
  if (doc.track) {
    doc.bests = geo.bests(doc.track, doc.sport);
    doc.prs = await newBests(me._id, doc.sport, doc.bests);
  }
  doc.gear = await gearFor(me._id, b.gear, doc.sport);
  if (b.event) doc.event = await require("./clubs").eventFor(me._id, b.event, startedAt);
  let a, fresh = true;
  try { a = await FitActivity.create(doc); }
  catch (e) { if (e.code === 11000 && clientId) { a = await FitActivity.findOne({ owner: me._id, clientId }); fresh = false; } else throw e; }
  if (fresh) { await notifyPrs(a); await progress.afterSave(a, social.notify); }
  res.status(201).json({ success: true, activity: view(a, me, true) });
}));
async function notifyPrs(a) {
  if (!a.prs || !a.prs.length || Date.now() - a.startedAt > 7 * 864e5) return; // old history being imported: marked, but no notification
  const words = a.prs.map((d) => `${label(d)} in ${clock(a.bests[d])}`).join(", ");
  await FitNotification.create({ to: a.owner, type: "record", ref: a._id, text: `New personal best${a.prs.length > 1 ? "s" : ""}: ${words} (${a.title})`.slice(0, 300) });
}

// distances where these bests beat everything this person did before in the sport (the first ever doesn't count).
// With `before`, only activities that started earlier count, so imported history gets its records in date order.
async function newBests(owner, sport, b, before, not) {
  const keys = Object.keys(b || {});
  if (!keys.length) return [];
  const old = await FitActivity.find({ owner, sport, archived: { $ne: true }, "quality.flagged": { $ne: true }, bests: { $exists: true }, ...(before ? { startedAt: { $lt: before } } : {}), ...(not ? { _id: { $nin: not } } : {}) }).select("bests").lean();
  return keys.filter((d) => { const prev = old.map((o) => o.bests && o.bests[d]).filter((x) => x > 0); return prev.length && b[d] < Math.min(...prev); });
}
const label = (d) => ({ 400: "400 m", 1609: "1 mile", 21097: "half marathon", 42195: "marathon" }[d] || (d >= 1000 ? d / 1000 + " km" : d + " m"));
const clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
router.label = label; router.newBests = newBests; router.notifyPrs = notifyPrs; router.defaultTitle = defaultTitle; router.VIS = VIS;

// my own activities, newest first, without the full tracks
router.get("/mine", signedIn, wrap(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const before = req.query.before && !isNaN(Date.parse(req.query.before)) ? new Date(req.query.before) : null;
  const sport = FitUser.SPORTS.includes(req.query.sport) ? req.query.sport : null;
  const rows = await FitActivity.find({ owner: req.fit._id, archived: { $ne: true }, ...(sport ? { sport } : {}), ...(before ? { startedAt: { $lt: before } } : {}) }).sort({ startedAt: -1 }).limit(limit + 1)
    .select("-track -elevProfile -clientId").lean();
  const owner = await FitUser.findById(req.fit._id).select(CARD).lean();
  const items = rows.slice(0, limit).map((a) => ({ ...view(a, owner, true), preview: null }));
  // a small outline of each map, from the stored track, for the list
  const ids = items.filter((x) => x.source === "gps").map((x) => x.id);
  if (ids.length) {
    const tr = await FitActivity.find({ _id: { $in: ids } }).select("track").lean();
    const m = new Map(tr.map((t) => [String(t._id), t.track]));
    items.forEach((x) => { const t = m.get(x.id); if (t) { const flat = [].concat(...t); const n = Math.min(60, flat.length); x.preview = Array.from({ length: n }, (_, i) => flat[Math.round((i * (flat.length - 1)) / (n - 1))]).map((p) => [p[0], p[1]]); } });
  }
  res.json({ success: true, items, more: rows.length > limit });
}));

async function load(req, id) {
  need(OID.test(String(id)), "That activity doesn't exist.", 404);
  const a = await FitActivity.findById(id);
  need(a, "That activity doesn't exist.", 404);
  const owner = await FitUser.findById(a.owner).select(CARD + " _id").lean();
  return { a, owner, mine: !!(req.fit && String(req.fit._id) === String(a.owner)) };
}
router.get("/:id", maybe, wrap(async (req, res) => {
  const { a, owner, mine } = await load(req, req.params.id);
  // one answer for "gone" and "not yours to see", so nobody can test which activities exist
  need(await canView(req.fit, owner, a.visibility) && (!a.archived || mine), "That activity doesn't exist, or you can't see it.", 404);
  const kudosByMe = !!(req.fit && !mine && await FitKudos.exists({ activity: a._id, from: req.fit._id }));
  res.json({ success: true, activity: { ...view(a, owner, mine), kudosByMe } });
}));
router.get("/:id/gpx", signedIn, wrap(async (req, res) => {
  const { a, mine } = await load(req, req.params.id);
  need(mine, "That activity doesn't exist, or you can't see it.", 404);
  need(a.track, "This activity was added by hand, so it has no map to download.", 400);
  res.set({ "Content-Type": "application/gpx+xml; charset=utf-8", "Content-Disposition": `attachment; filename="hiicrow-${a.startedAt.toISOString().slice(0, 10)}-${String(a._id).slice(-6)}.gpx"` });
  res.send(geo.gpx({ name: a.title, segs: a.track, start: a.startedAt }));
}));
router.put("/:id", signedIn, editLimit, wrap(async (req, res) => {
  const { a, owner, mine } = await load(req, req.params.id);
  need(mine, "That activity doesn't exist, or you can't see it.", 404);
  need(!a.archived, "This activity was merged or split. Undo that to change it.", 409);
  const b = req.body || {};
  if (b.title !== undefined) { const t = str(b.title, 80); need(t, "Give it a title."); a.title = t; }
  if (b.description !== undefined) a.description = str(b.description, 1000);
  if (b.visibility !== undefined) { need(VIS.includes(b.visibility), "Pick who can see it."); a.visibility = b.visibility; }
  if (b.hideEnds !== undefined) a.hideEnds = b.hideEnds === true;
  if (b.sport !== undefined) {
    need(FitUser.SPORTS.includes(b.sport), "Pick a sport.");
    if (b.sport !== a.sport && a.track) { a.bests = geo.bests(a.track, b.sport); a.prs = []; a.markModified("bests"); } // records belong to one sport
    a.sport = b.sport;
  }
  if (b.gear !== undefined) a.gear = await gearFor(a.owner, b.gear, a.sport);
  if (b.event !== undefined) a.event = b.event ? await require("./clubs").eventFor(a.owner, b.event, a.startedAt) : null;
  await a.save();
  res.json({ success: true, activity: view(a, owner, true), message: "Saved." });
}));
router.delete("/:id", signedIn, editLimit, wrap(async (req, res) => {
  const { a, mine } = await load(req, req.params.id);
  need(mine, "That activity doesn't exist, or you can't see it.", 404);
  need(!a.archived, "This activity was merged or split. Undo that, or delete the new one.", 409);
  await purge.activities({ _id: a._id });
  res.json({ success: true, message: "Activity deleted." });
}));

// how many of someone's activities this viewer can see
async function countFor(viewer, owner) {
  if (viewer && String(viewer._id) === String(owner._id)) return FitActivity.countDocuments({ owner: owner._id, archived: { $ne: true } });
  const rel = await social.relation(viewer, owner);
  if (rel.blockedYou || rel.blockedByYou) return 0;
  const follows = rel.following === "accepted";
  if (owner.isPrivate && !follows) return 0;
  return FitActivity.countDocuments({ owner: owner._id, archived: { $ne: true }, visibility: { $in: follows ? ["public", "followers"] : ["public"] } });
}
router.countFor = countFor;
social.countActivities = countFor;

social.DELETE_HOOKS.push((uid) => purge.traces(uid), (uid) => purge.activities({ owner: uid }));
module.exports = router;
