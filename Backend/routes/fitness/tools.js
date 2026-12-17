// Phase B of Hiicrow Fitness: import GPX/TCX/FIT files, spot duplicates, merge and split activities, undo.
// Nothing here throws data away: an imported file is kept exactly as uploaded, and merge/split keep the activities
// they came from (hidden, `archived`) so "Undo" brings them back.
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const geo = require("../../lib/fitness/geo");
const media = require("../../lib/fitness/media");
const purge = require("../../lib/fitness/purge");
const importers = require("../../lib/fitness/importers");
const { need: signedIn } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const acts = require("./activities");
const streams = require("../../lib/fitness/streams");
const { ensure } = require("./analysis");
const progress = require("../../lib/fitness/progress");
const social = require("./social");

const MAX_FILE = 25 * 1024 * 1024;
const importLimit = rateLimit({ windowMs: 60 * 60e3, max: 120, message: "That's a lot of files for one hour. Try again later.", key: (req) => "u" + req.fit._id });
const toolLimit = rateLimit({ windowMs: 60e3, max: 20, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const upload = (req, res, next) => multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE, files: 1, fields: 10 } }).single("file")(req, res, (err) => {
  if (!err) return next();
  res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "A file can be at most 25 MB." : "The file couldn't be read. Try again." });
});
const LIVE = { archived: { $ne: true } };
const endOf = (a) => new Date(a.startedAt).getTime() + (a.elapsedSec || 0) * 1000;
const RANK = { private: 0, followers: 1, public: 2 };

// my activities that overlap this time span by more than half of the shorter one
async function overlapping(owner, start, end, not) {
  const near = await FitActivity.find({ owner, ...LIVE, startedAt: { $gte: new Date(start - 48 * 3600e3), $lt: new Date(end) }, ...(not ? { _id: { $nin: not } } : {}) })
    .select("title sport startedAt elapsedSec distanceM source").lean();
  return near.filter((a) => {
    const s = a.startedAt.getTime(), e = endOf(a), shared = Math.min(e, end) - Math.max(s, start);
    return shared > 0 && shared >= 0.5 * Math.max(1000, Math.min(e - s, end - start));
  });
}
const brief = (a) => ({ id: String(a._id), title: a.title, sport: a.sport, startedAt: a.startedAt, distanceM: a.distanceM, source: a.source });

// segments of [lat, lng, ms, alt] (absolute times) → cleaned track relative to its first point
function toTrack(segsMs, sport) {
  const first = Math.min(...segsMs.filter((s) => s.length).map((s) => s[0][2]));
  let segs = segsMs.map((s) => s.map((p) => [p[0], p[1], (p[2] - first) / 1000, ...(p[3] === null || p[3] === undefined ? [] : [p[3]])]));
  const total = segs.reduce((n, s) => n + s.length, 0);
  if (total > geo.MAX_POINTS) { const k = Math.ceil(total / geo.MAX_POINTS); segs = segs.map((s) => s.filter((p, i) => i % k === 0 || i === s.length - 1)); } // a 1-second watch file of a long day
  const c = geo.clean(segs, sport); // the same checks as a phone recording: jumps, times going backwards
  return { first, ...c, t: geo.analyze(c.segs, sport) };
}

/* ---------------- import ---------------- */
router.post("/activities/import", signedIn, importLimit, upload, wrap(async (req, res) => {
  const me = await FitUser.findById(req.fit._id);
  need(me, "Please sign in to Hiicrow Fitness.", 401);
  need(req.file && req.file.buffer && req.file.buffer.length, "Choose a GPX, TCX or FIT file.");
  const b = req.body || {}, raw = req.file.buffer;
  const file = await importers.read(raw);
  const hash = crypto.createHash("sha256").update(file.unzipped).digest("hex");
  const same = await FitActivity.findOne({ owner: me._id, "original.hash": hash }).select("title sport startedAt distanceM source archived replacedBy").lean();
  if (same) return res.status(409).json({ success: false, same: true, duplicate: brief(same), message: `You've already imported this file ("${same.title}").` });
  const sport = FitUser.SPORTS.includes(b.sport) ? b.sport : file.sport || me.primarySport || "Run";
  const doc = { owner: me._id, sport, source: "import", visibility: acts.VIS.includes(b.visibility) ? b.visibility : me.settings.defaultVisibility || "followers", hideEnds: me.settings.hideEnds !== false };
  if (file.segs.length) {
    let tr;
    try { tr = toTrack(file.segs, sport); } catch (e) { need(false, e.status ? e.message : e.message || "This file's track couldn't be used."); }
    need(tr.t.elapsedSec >= 30, "This activity is under 30 seconds, too short to save.");
    need(tr.t.elapsedSec <= 72 * 3600, "An activity can be at most 72 hours long.");
    Object.assign(doc, { startedAt: new Date(tr.first), track: tr.segs, gaps: tr.gaps, elapsedSec: tr.t.elapsedSec, movingSec: tr.t.movingSec, distanceM: tr.t.distanceM, avgSpeed: tr.t.avgSpeed, maxSpeed: tr.t.maxSpeed, bbox: tr.t.bbox }, await geo.elevation(tr.segs));
  } else {
    const t = file.totals || {};
    need(t.startedAt && t.elapsedSec >= 60, "This file has no GPS points and no total time, so there's nothing to save.");
    const moving = Math.round(t.movingSec || t.elapsedSec), d = Math.round(t.distanceM || 0), cap = geo.MAX_SPEED[sport] || 40;
    need(d / moving <= cap, `The file's distance and time give an impossible speed for ${sport}. Check the sport.`);
    Object.assign(doc, { startedAt: new Date(t.startedAt), elapsedSec: Math.round(t.elapsedSec), movingSec: moving, distanceM: d, avgSpeed: Math.round((d / moving) * 100) / 100 });
  }
  need(doc.startedAt <= new Date(Date.now() + 10 * 60e3) && endOf(doc) <= Date.now() + 10 * 60e3, "The times in this file are in the future. Check the file.");
  if (b.force !== "1") {
    const dup = await overlapping(me._id, doc.startedAt.getTime(), endOf(doc));
    if (dup.length) return res.status(409).json({ success: false, duplicate: brief(dup[0]), message: `This looks like an activity you already have: "${dup[0].title}" at the same time.` });
  }
  doc.title = str(b.title, 80) || str(file.name, 80) || acts.defaultTitle(sport, doc.startedAt);
  doc.description = str(b.description, 1000);
  if (doc.track) { doc.bests = geo.bests(doc.track, sport); doc.prs = await acts.newBests(me._id, sport, doc.bests, doc.startedAt); }
  doc.streams = streams.build(file.sensors, doc.startedAt.getTime(), doc.elapsedSec, sport); // heart rate, power, cadence (Phase C)
  doc.sensors = streams.summary(doc.streams);
  doc.gear = await progress.defaultGear(me._id, sport);
  const name = str(req.file.originalname, 120) || "activity." + file.format;
  const fid = await media.storeRaw(raw, { kind: "original", owner: me._id, name, format: file.format });
  doc.original = { id: fid, name, format: file.format, size: raw.length, hash };
  let a;
  try { a = await FitActivity.create(doc); } catch (e) { await media.remove(fid); throw e; }
  await acts.notifyPrs(a);
  await progress.afterSave(a, social.notify);
  res.status(201).json({ success: true, activity: acts.view(a, me, true), message: `Imported "${a.title}".` });
}));

router.get("/activities/:id/original", signedIn, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That activity doesn't exist.", 404);
  const a = await FitActivity.findOne({ _id: req.params.id, owner: req.fit._id }).select("original").lean();
  need(a && a.original && a.original.id, "This activity has no imported file.", 404);
  await media.download(res, a.original.id, a.original.name);
}));

/* ---------------- possible duplicates ---------------- */
router.get("/activities/duplicates", signedIn, wrap(async (req, res) => {
  const list = await FitActivity.find({ owner: req.fit._id, ...LIVE }).sort({ startedAt: 1 }).limit(5000).select("title sport startedAt elapsedSec distanceM source").lean();
  const pairs = [];
  for (let i = 0; i < list.length && pairs.length < 50; i++) {
    const a = list[i], ae = endOf(a);
    for (let j = i + 1; j < list.length && list[j].startedAt.getTime() < ae; j++) {
      const b = list[j], be = endOf(b), shared = Math.min(ae, be) - b.startedAt.getTime();
      if (shared >= 0.5 * Math.max(1000, Math.min(ae - a.startedAt.getTime(), be - b.startedAt.getTime()))) pairs.push([brief(a), brief(b)]);
    }
  }
  res.json({ success: true, pairs });
}));

/* ---------------- merge ---------------- */
router.post("/activities/merge", signedIn, toolLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String))];
  need(ids.length >= 2 && ids.length <= 10 && ids.every((x) => OID.test(x)), "Pick 2 to 10 activities to merge.");
  const list = await FitActivity.find({ _id: { $in: ids }, owner: req.fit._id, ...LIVE }).select("+streams").sort({ startedAt: 1 });
  need(list.length === ids.length, "Some of those activities don't exist any more.", 404);
  need(list.every((a) => a.track), "Only activities with a GPS track can be merged. Ones added by hand have no track to join.");
  for (let i = 1; i < list.length; i++) need(list[i].startedAt.getTime() >= endOf(list[i - 1]) - 5000, `"${list[i - 1].title}" and "${list[i].title}" overlap in time, so they can't be joined. If one is a duplicate, delete it.`);
  need(endOf(list[list.length - 1]) - list[0].startedAt.getTime() <= 72 * 3600e3, "Merged activities can span at most 72 hours.");
  const sport = FitUser.SPORTS.includes(b.sport) ? b.sport : list[0].sport;
  const segsMs = list.flatMap((a) => a.track.map((s) => s.map((p) => [p[0], p[1], a.startedAt.getTime() + p[2] * 1000, p.length > 3 ? p[3] : null])));
  let tr;
  try { tr = toTrack(segsMs, sport); } catch (e) { need(false, e.message); }
  const me = await FitUser.findById(req.fit._id).select("username settings");
  const doc = {
    owner: req.fit._id, sport, source: list.every((a) => a.source === "gps") ? "gps" : "import", madeBy: "merge", madeFrom: list.map((a) => a._id),
    title: str(b.title, 80) || list[0].title, description: list.map((a) => a.description).filter(Boolean).join("\n\n").slice(0, 1000),
    visibility: list.reduce((v, a) => (RANK[a.visibility] < RANK[v] ? a.visibility : v), "public"), // the most private of them
    hideEnds: list.some((a) => a.hideEnds), route: list[0].route || null,
    startedAt: new Date(tr.first), track: tr.segs, gaps: list.reduce((n, x) => n + (x.gaps || 0), 0), /* the stops between the parts were on purpose, not GPS gaps */ elapsedSec: tr.t.elapsedSec, movingSec: tr.t.movingSec, distanceM: tr.t.distanceM, avgSpeed: tr.t.avgSpeed, maxSpeed: tr.t.maxSpeed, bbox: tr.t.bbox,
    ...(await geo.elevation(tr.segs)),
  };
  doc.bests = geo.bests(doc.track, sport);
  doc.prs = await acts.newBests(req.fit._id, sport, doc.bests, doc.startedAt, list.map((a) => a._id));
  const parts = [];
  for (const x of list) parts.push({ st: await ensure(x), offset: (x.startedAt.getTime() - tr.first) / 1000 });
  doc.streams = streams.join(parts);
  doc.gear = (list.find((x) => x.gear) || {}).gear || null;
  doc.sensors = streams.summary(doc.streams);
  const a = await FitActivity.create(doc);
  await FitActivity.updateMany({ _id: { $in: list.map((x) => x._id) } }, { $set: { archived: true, replacedBy: [a._id] } });
  await acts.notifyPrs(a);
  res.status(201).json({ success: true, activity: acts.view(a, me, true), message: `Merged ${list.length} activities.` });
}));

/* ---------------- split ---------------- */
router.post("/activities/:id/split", signedIn, toolLimit, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That activity doesn't exist.", 404);
  const a = await FitActivity.findOne({ _id: req.params.id, owner: req.fit._id, ...LIVE }).select("+streams");
  need(a, "That activity doesn't exist.", 404);
  need(a.track, "Only activities with a GPS track can be split.");
  const at = Number((req.body || {}).at);
  need(Number.isFinite(at), "Choose where to split it.");
  const one = a.track.map((s) => s.filter((p) => p[2] < at)).filter((s) => s.length > 1);
  const two = a.track.map((s) => s.filter((p) => p[2] >= at)).filter((s) => s.length > 1);
  need(one.length && two.length, "Choose a point with some of the activity on both sides.");
  const me = await FitUser.findById(req.fit._id).select("username settings");
  const parts = [], st = await ensure(a);
  for (const [segs, n] of [[one, 1], [two, 2]]) {
    const base = segs[0][0][2], rel = segs.map((s) => s.map((p) => [p[0], p[1], Math.round((p[2] - base) * 10) / 10, ...p.slice(3)]));
    const t = geo.analyze(rel, a.sport);
    need(t.elapsedSec >= 30, `Part ${n} would be under 30 seconds. Choose another point.`);
    const doc = {
      owner: a.owner, sport: a.sport, source: a.source, madeBy: "split", madeFrom: [a._id], title: `${a.title} (${n} of 2)`.slice(0, 80), description: a.description,
      visibility: a.visibility, hideEnds: a.hideEnds, route: a.route, startedAt: new Date(a.startedAt.getTime() + base * 1000),
      track: rel, gaps: Math.min(a.gaps || 0, rel.reduce((n, s, i) => n + (i && s[0][2] - rel[i - 1][rel[i - 1].length - 1][2] > geo.GAP ? 1 : 0), 0)), elapsedSec: t.elapsedSec, movingSec: t.movingSec, distanceM: t.distanceM, avgSpeed: t.avgSpeed, maxSpeed: t.maxSpeed, bbox: t.bbox, ...(await geo.elevation(rel)),
    };
    doc.bests = geo.bests(rel, a.sport);
    const lastT = segs[segs.length - 1][segs[segs.length - 1].length - 1][2];
    doc.streams = streams.slice(st, base, n === 1 ? lastT : Infinity);
    doc.gear = a.gear || null;
    doc.sensors = streams.summary(doc.streams);
    doc.prs = await acts.newBests(a.owner, a.sport, doc.bests, doc.startedAt, [a._id]);
    parts.push(doc);
  }
  for (const x of parts) require("../../lib/fitness/quality").apply(x); // insertMany skips the save hook, so check each part here
  const made = await FitActivity.insertMany(parts);
  await FitActivity.updateOne({ _id: a._id }, { $set: { archived: true, replacedBy: made.map((x) => x._id) } });
  res.status(201).json({ success: true, activities: made.map((x) => acts.view(x, me, true)), message: "Split in two." });
}));

/* ---------------- undo a merge or split ---------------- */
router.post("/activities/:id/undo", signedIn, toolLimit, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That activity doesn't exist.", 404);
  const a = await FitActivity.findOne({ _id: req.params.id, owner: req.fit._id, ...LIVE }).select("madeBy madeFrom");
  need(a && a.madeBy && a.madeFrom && a.madeFrom.length, "This activity wasn't made by a merge or a split.", 400);
  const sources = await FitActivity.find({ _id: { $in: a.madeFrom }, owner: req.fit._id, archived: true }).select("_id replacedBy").lean();
  need(sources.length === a.madeFrom.length, "The activities this was made from are gone, so it can't be undone.", 409);
  const made = [...new Set(sources.flatMap((s) => (s.replacedBy || []).map(String)))];
  const live = await FitActivity.find({ _id: { $in: made } }).select("archived").lean();
  need(live.every((x) => !x.archived), "Undo the later merge or split first.", 409);
  await FitActivity.updateMany({ _id: { $in: sources.map((s) => s._id) } }, { $set: { archived: false }, $unset: { replacedBy: 1 } });
  await purge.activities({ _id: { $in: made } }); // the originals are live again, so they stay
  res.json({ success: true, restored: sources.map((s) => String(s._id)), message: a.madeBy === "merge" ? "Merge undone." : "Split undone." });
}));

module.exports = router;
