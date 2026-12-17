// Phase D: distance on gear, progress on goals and training plans, all worked out from real activities when asked.
// Weeks start on Monday, India time (no daylight saving, so a fixed offset is exact).
const mongoose = require("mongoose");
const FitActivity = require("../../models/fitness/FitActivity");
const FitGear = require("../../models/fitness/FitGear");
const FitGoal = require("../../models/fitness/FitGoal");
const training = require("./training");

const IST = 330 * 60e3, DAY = 864e5;
const LIVE = { archived: { $ne: true } };
const ymd = (shifted) => new Date(shifted).toISOString().slice(0, 10);
const oid = (x) => new mongoose.Types.ObjectId(String(x));

// the period containing time t: { start, end } as real times, and `key`, its first day in India
function period(kind, t = Date.now(), back = 0) {
  const d = new Date(t + IST);
  let s, e;
  if (kind === "week") { s = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * back); e = s + 7 * DAY; }
  else if (kind === "month") { s = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1); e = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back + 1, 1); }
  else { s = Date.UTC(d.getUTCFullYear() - back, 0, 1); e = Date.UTC(d.getUTCFullYear() - back + 1, 0, 1); }
  return { start: s - IST, end: e - IST, key: ymd(s) };
}
const todayKey = (t = Date.now()) => ymd(t + IST);
const dayStart = (key) => Date.parse(key + "T00:00:00Z") - IST;

/* ---------------- gear ---------------- */
// { gearId: { distanceM, count, lastUsed } } from live activities
async function gearUse(owner, ids) {
  const rows = await FitActivity.aggregate([
    { $match: { owner: oid(owner), ...LIVE, gear: ids ? { $in: ids.map(oid) } : { $type: "objectId" } } },
    { $group: { _id: "$gear", distanceM: { $sum: "$distanceM" }, movingSec: { $sum: "$movingSec" }, count: { $sum: 1 }, lastUsed: { $max: "$startedAt" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}
const gearView = (g, use) => {
  const u = use || { distanceM: 0, movingSec: 0, count: 0, lastUsed: null };
  const total = Math.round((g.startM || 0) + u.distanceM);
  return {
    id: String(g._id), kind: g.kind, name: g.name, brand: g.brand, model: g.model, defaultFor: g.defaultFor || [], startM: g.startM || 0,
    alertM: g.alertM, retired: !!g.retired, notes: g.notes, distanceM: total, trackedM: Math.round(u.distanceM), movingSec: u.movingSec,
    activities: u.count, lastUsed: u.lastUsed, due: !!(g.alertM && total >= g.alertM), createdAt: g.createdAt,
  };
};
async function defaultGear(owner, sport) {
  const g = await FitGear.findOne({ owner, retired: false, defaultFor: sport }).select("_id").lean();
  return g ? g._id : null;
}

/* ---------------- goals ---------------- */
const FIELD = { distance: "$distanceM", time: "$movingSec", elevation: { $ifNull: ["$elevGainM", 0] }, count: 1 };
async function amount(owner, goal, p) {
  const r = await FitActivity.aggregate([
    { $match: { owner: oid(owner), ...LIVE, startedAt: { $gte: new Date(p.start), $lt: new Date(p.end) }, ...(goal.sport ? { sport: goal.sport } : {}) } },
    { $group: { _id: null, v: { $sum: FIELD[goal.metric] } } },
  ]);
  return Math.round(r[0] ? r[0].v : 0);
}
async function goalView(owner, g, history = 0) {
  const now = period(g.period), value = await amount(owner, g, now);
  const past = [];
  for (let i = 1; i <= history; i++) { const p = period(g.period, Date.now(), i); const v = await amount(owner, g, p); past.push({ key: p.key, value: v, hit: v >= g.target }); }
  return {
    id: String(g._id), period: g.period, metric: g.metric, sport: g.sport, target: g.target, value, pct: Math.min(100, Math.round((value / g.target) * 100)),
    hit: value >= g.target, start: now.key, end: ymd(now.end - 1 + IST), daysLeft: Math.max(0, Math.ceil((now.end - Date.now()) / DAY)), past,
  };
}

/* ---------------- training plans ---------------- */
// every session of an enrolment with its date and state: done (by an activity or ticked), missed, today, upcoming
async function planView(t) {
  const plan = training.byId(t.plan);
  if (!plan) return null;
  const first = dayStart(t.start), last = first + plan.weeks.length * 7 * DAY, today = todayKey();
  const acts = await FitActivity.find({ owner: t.owner, ...LIVE, startedAt: { $gte: new Date(first), $lt: new Date(last) } }).select("sport startedAt distanceM movingSec title").lean();
  const byDay = new Map();
  for (const a of acts) { const k = todayKey(a.startedAt.getTime()); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(a); }
  let done = 0, total = 0;
  const weeks = plan.weeks.map((w, wi) => w.map((x) => {
    const key = wi + "-" + x.d, date = ymd(first + IST + (wi * 7 + x.d) * DAY);
    const match = (byDay.get(date) || []).find((a) => training.counts(x.sport, a.sport) && (x.timeSec ? a.movingSec >= 0.8 * x.timeSec : a.distanceM >= 0.8 * x.distanceM));
    const ticked = t.ticked.includes(key);
    const state = match || ticked ? "done" : date < today ? "missed" : date === today ? "today" : "upcoming";
    total++; if (state === "done") done++;
    return { ...x, key, date, state, by: match ? { id: String(match._id), title: match.title } : ticked ? "ticked" : null };
  }));
  const week = Math.floor((Date.now() + IST - (first + IST)) / (7 * DAY));
  return {
    id: String(t._id), plan: training.summary(plan), start: t.start, end: ymd(last - DAY + IST), status: t.status, done, total,
    week: week < 0 ? null : Math.min(week, plan.weeks.length - 1) + 1, startsIn: week < 0 ? Math.ceil((first - Date.now()) / DAY) : 0, over: Date.now() >= last, weeks,
  };
}

/* ---------------- after a new activity is saved ---------------- */
// "gear due" and "goal reached" notes, each once; an old activity (imported later) doesn't count for this period
async function afterSave(a, notify) {
  if (a.gear) {
    const g = await FitGear.findById(a.gear);
    if (g && g.alertM && !g.alerted) {
      const v = gearView(g, (await gearUse(a.owner, [g._id])).get(String(g._id)));
      if (v.distanceM >= g.alertM) {
        g.alerted = true; await g.save();
        await notify(a.owner, "gear", null, { ref: g._id, text: `Your ${g.kind === "bike" ? "bike" : g.kind === "shoes" ? "shoes" : "gear"} "${g.name}" passed ${Math.round(g.alertM / 1000)} km. Time to check ${g.kind === "shoes" ? "them" : "it"}.`.slice(0, 300) });
      }
    }
  }
  const goals = await FitGoal.find({ owner: a.owner, $or: [{ sport: null }, { sport: a.sport }] });
  for (const g of goals) {
    const p = period(g.period);
    if (a.startedAt.getTime() < p.start || g.lastHit === p.key) continue;
    const v = await amount(a.owner, g, p);
    if (v < g.target) continue;
    g.lastHit = p.key; await g.save();
    await notify(a.owner, "goal", null, { ref: g._id, text: `You reached your ${g.period === "week" ? "weekly" : g.period === "month" ? "monthly" : "yearly"} goal: ${goalText(g)}.`.slice(0, 300) });
  }
}
function goalText(g) {
  const sp = g.sport ? " of " + (g.sport === "Ride" ? "riding" : g.sport === "Run" ? "running" : g.sport === "Walk" ? "walking" : g.sport.toLowerCase()) : "";
  if (g.metric === "distance") return Math.round(g.target / 100) / 10 + " km" + sp;
  if (g.metric === "time") return Math.round((g.target / 3600) * 10) / 10 + " hours" + sp;
  if (g.metric === "elevation") return g.target + " m climbed" + sp;
  return g.target + (g.target === 1 ? " activity" : " activities") + (g.sport ? " (" + g.sport + ")" : "");
}

module.exports = { period, todayKey, dayStart, gearUse, gearView, defaultGear, amount, goalView, planView, afterSave, goalText, IST, DAY };
