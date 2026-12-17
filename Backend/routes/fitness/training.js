// Phase D: /api/fitness/gear, /goals and /training (training plans). All private to their owner.
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const FitGear = require("../../models/fitness/FitGear");
const FitGoal = require("../../models/fitness/FitGoal");
const FitTraining = require("../../models/fitness/FitTraining");
const progress = require("../../lib/fitness/progress");
const training = require("../../lib/fitness/training");
const { need: signedIn } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");

const editLimit = rateLimit({ windowMs: 60e3, max: 60, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const SPORTS = FitUser.SPORTS;
const KIND = ["shoes", "bike", "other"];
const numIn = (v, lo, hi, msg) => { const n = Number(v); need(v !== "" && v !== null && Number.isFinite(n) && n >= lo && n <= hi, msg); return n; };

/* ================= gear ================= */
router.get("/gear", signedIn, wrap(async (req, res) => {
  const list = await FitGear.find({ owner: req.fit._id }).sort({ retired: 1, createdAt: -1 }).lean();
  const use = await progress.gearUse(req.fit._id);
  res.json({ success: true, gear: list.map((g) => progress.gearView(g, use.get(String(g._id)))) });
}));
function readGear(b, g) {
  if (b.kind !== undefined) { need(KIND.includes(b.kind), "Pick shoes, bike or other."); g.kind = b.kind; }
  if (b.name !== undefined) { const n = str(b.name, 60); need(n, "Give it a name."); g.name = n; }
  if (b.brand !== undefined) g.brand = str(b.brand, 40);
  if (b.model !== undefined) g.model = str(b.model, 40);
  if (b.notes !== undefined) g.notes = str(b.notes, 300);
  if (b.startKm !== undefined) g.startM = b.startKm === "" || b.startKm === null ? 0 : Math.round(numIn(b.startKm, 0, 100000, "Check the distance already on it (0 to 100,000 km).") * 1000);
  if (b.alertKm !== undefined) {
    g.alertM = b.alertKm === "" || b.alertKm === null ? null : Math.round(numIn(b.alertKm, 1, 100000, "Check the reminder distance.") * 1000);
    g.alerted = false; // a new reminder distance starts again
  }
  if (b.retired !== undefined) g.retired = b.retired === true;
  if (b.defaultFor !== undefined) {
    need(Array.isArray(b.defaultFor) && b.defaultFor.every((s) => SPORTS.includes(s)), "Pick the sports it's used for.");
    g.defaultFor = [...new Set(b.defaultFor)];
  }
  if (g.retired) g.defaultFor = []; // retired gear isn't put on new activities
}
async function oneDefault(g) { // a sport has at most one default
  if (g.defaultFor.length) await FitGear.updateMany({ owner: g.owner, _id: { $ne: g._id } }, { $pull: { defaultFor: { $in: g.defaultFor } } });
}
router.post("/gear", signedIn, editLimit, wrap(async (req, res) => {
  need(await FitGear.countDocuments({ owner: req.fit._id }) < 30, "You can have up to 30 items. Delete or retire old ones first.");
  const b = req.body || {}, g = new FitGear({ owner: req.fit._id });
  need(b.kind && b.name, "Pick a kind and give it a name.");
  readGear(b, g);
  await g.save(); await oneDefault(g);
  res.status(201).json({ success: true, gear: progress.gearView(g), message: "Added." });
}));
async function myGear(req) {
  need(OID.test(req.params.id), "That item doesn't exist.", 404);
  const g = await FitGear.findOne({ _id: req.params.id, owner: req.fit._id });
  need(g, "That item doesn't exist.", 404);
  return g;
}
router.put("/gear/:id", signedIn, editLimit, wrap(async (req, res) => {
  const g = await myGear(req);
  readGear(req.body || {}, g);
  await g.save(); await oneDefault(g);
  res.json({ success: true, gear: progress.gearView(g, (await progress.gearUse(req.fit._id, [g._id])).get(String(g._id))), message: "Saved." });
}));
router.delete("/gear/:id", signedIn, editLimit, wrap(async (req, res) => {
  const g = await myGear(req);
  await FitActivity.updateMany({ owner: req.fit._id, gear: g._id }, { $set: { gear: null } }); // the activities stay, without it
  await g.deleteOne();
  res.json({ success: true, message: "Deleted. Its activities are kept." });
}));

/* ================= goals ================= */
const METRIC = { distance: [100, 1e8], time: [60, 1e7], count: [1, 1000], elevation: [10, 1e6] };
router.get("/goals", signedIn, wrap(async (req, res) => {
  const list = await FitGoal.find({ owner: req.fit._id }).sort({ createdAt: 1 }).lean();
  const history = Math.min(12, Math.max(0, Number(req.query.history) || 0));
  const out = [];
  for (const g of list) out.push(await progress.goalView(req.fit._id, g, history));
  res.json({ success: true, goals: out });
}));
function readTarget(metric, v) {
  const [lo, hi] = METRIC[metric];
  return Math.round(numIn(v, lo, hi, "Check the target."));
}
router.post("/goals", signedIn, editLimit, wrap(async (req, res) => {
  const b = req.body || {};
  need(await FitGoal.countDocuments({ owner: req.fit._id }) < 20, "You can have up to 20 goals.");
  need(["week", "month", "year"].includes(b.period), "Pick week, month or year.");
  need(Object.keys(METRIC).includes(b.metric), "Pick distance, time, activities or climb.");
  const sport = b.sport ? b.sport : null;
  need(sport === null || SPORTS.includes(sport), "Pick a sport.");
  need(!(await FitGoal.exists({ owner: req.fit._id, period: b.period, metric: b.metric, sport })), "You already have that goal. Change its target instead.", 409);
  const g = await FitGoal.create({ owner: req.fit._id, period: b.period, metric: b.metric, sport, target: readTarget(b.metric, b.target) });
  const v = await progress.goalView(req.fit._id, g);
  if (v.hit) { g.lastHit = v.start; await g.save(); } // already reached when it was set: no note for this period
  res.status(201).json({ success: true, goal: v, message: "Goal set." });
}));
router.put("/goals/:id", signedIn, editLimit, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That goal doesn't exist.", 404);
  const g = await FitGoal.findOne({ _id: req.params.id, owner: req.fit._id });
  need(g, "That goal doesn't exist.", 404);
  g.target = readTarget(g.metric, (req.body || {}).target);
  const v = await progress.goalView(req.fit._id, g);
  if (!v.hit && g.lastHit === v.start) g.lastHit = null; // raised above what's done: reaching it again tells you again
  await g.save();
  res.json({ success: true, goal: { ...v, target: g.target }, message: "Saved." });
}));
router.delete("/goals/:id", signedIn, editLimit, wrap(async (req, res) => {
  need(OID.test(req.params.id), "That goal doesn't exist.", 404);
  const r = await FitGoal.deleteOne({ _id: req.params.id, owner: req.fit._id });
  need(r.deletedCount, "That goal doesn't exist.", 404);
  res.json({ success: true, message: "Goal removed." });
}));

/* ================= training plans ================= */
router.get("/training/plans", wrap(async (req, res) => {
  res.json({ success: true, plans: training.PLANS.map(training.summary), note: training.NOTE });
}));
router.get("/training/plans/:id", wrap(async (req, res) => {
  const p = training.byId(req.params.id);
  need(p, "That plan doesn't exist.", 404);
  res.json({ success: true, plan: { ...training.summary(p), weeks: p.weeks }, note: training.NOTE });
}));
// my plan: the active one (finished automatically once its last day is over) and the last ones
router.get("/training", signedIn, wrap(async (req, res) => {
  let t = await FitTraining.findOne({ owner: req.fit._id, status: "active" });
  let view = t ? await progress.planView(t) : null;
  if (t && (!view || view.over)) { t.status = "finished"; t.endedAt = new Date(); await t.save(); view = view ? { ...view, status: "finished" } : null; t = null; }
  const past = await FitTraining.find({ owner: req.fit._id, status: { $ne: "active" } }).sort({ updatedAt: -1 }).limit(10).lean();
  const history = [];
  for (const p of past) { const v = await progress.planView(p); if (v) history.push({ id: v.id, plan: v.plan, start: v.start, end: v.end, status: p.status, done: v.done, total: v.total }); }
  res.json({ success: true, active: t ? view : null, history, note: training.NOTE });
}));
router.post("/training", signedIn, editLimit, wrap(async (req, res) => {
  const b = req.body || {}, p = training.byId(b.plan);
  need(p, "Pick a plan.");
  const old = await FitTraining.findOne({ owner: req.fit._id, status: "active" });
  if (old) {
    need(b.replace === true, "You're already following a plan. Stop it first, or start this one instead of it.", 409);
    old.status = "stopped"; old.endedAt = new Date(); await old.save();
  }
  const week = progress.period("week"), start = b.start === "this" ? week.key : progress.period("week", week.end + 1000).key;
  const t = await FitTraining.create({ owner: req.fit._id, plan: p.id, start });
  res.status(201).json({ success: true, active: await progress.planView(t), message: b.start === "this" ? "Plan started this week." : "Plan starts next Monday." });
}));
router.post("/training/tick", signedIn, editLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const t = await FitTraining.findOne({ owner: req.fit._id, status: "active" });
  need(t, "You're not following a plan.", 404);
  const v = await progress.planView(t), s = v && [].concat(...v.weeks).find((x) => x.key === b.key);
  need(s, "That session isn't in your plan.", 404);
  need(s.date <= progress.todayKey(), "You can only tick off today's session or earlier ones.");
  if (b.done === false) t.ticked = t.ticked.filter((k) => k !== s.key);
  else if (!t.ticked.includes(s.key)) t.ticked.push(s.key);
  await t.save();
  res.json({ success: true, active: await progress.planView(t) });
}));
router.post("/training/stop", signedIn, editLimit, wrap(async (req, res) => {
  const t = await FitTraining.findOne({ owner: req.fit._id, status: "active" });
  need(t, "You're not following a plan.", 404);
  t.status = "stopped"; t.endedAt = new Date(); await t.save();
  res.json({ success: true, message: "Plan stopped. Your activities are kept." });
}));

module.exports = router;
