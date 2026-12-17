// Phase H: Year in Sport. GET /api/fitness/me/year?y=2026, the signed-in person's own year, worked out from
// their own activities (India time). Nothing is compared with other people and nothing is estimated.
const express = require("express");
const router = express.Router();
const FitActivity = require("../../models/fitness/FitActivity");
const FitGear = require("../../models/fitness/FitGear");
const FitTraining = require("../../models/fitness/FitTraining");
const FitRsvp = require("../../models/fitness/FitRsvp");
const FitEvent = require("../../models/fitness/FitEvent");
const { need: signedIn } = require("../../lib/fitness/auth");
const { need, wrap } = require("../../lib/fitness/util");
const acts = require("./activities");

const IST = 330 * 60e3, DAY = 864e5;
const ymd = (t) => new Date(t + IST).toISOString().slice(0, 10);
const yearStart = (y) => Date.UTC(y, 0, 1) - IST;
const ref = (a, value) => (a ? { id: String(a._id), title: a.title, sport: a.sport, startedAt: a.startedAt, value } : null);

router.get("/me/year", signedIn, wrap(async (req, res) => {
  const me = req.fit._id, LIVE = { owner: me, archived: { $ne: true } };
  const years = (await FitActivity.aggregate([{ $match: LIVE }, { $group: { _id: { $year: { date: "$startedAt", timezone: "Asia/Kolkata" } } } }, { $sort: { _id: -1 } }])).map((x) => x._id);
  const thisYear = new Date(Date.now() + IST).getUTCFullYear();
  const y = req.query.y ? Number(req.query.y) : years[0] || thisYear;
  need(Number.isInteger(y) && y >= 2000 && y <= thisYear, "Pick a year.");
  const from = new Date(yearStart(y)), to = new Date(yearStart(y + 1));
  const list = await FitActivity.find({ ...LIVE, startedAt: { $gte: from, $lt: to } }).select("sport title startedAt distanceM movingSec elevGainM prs bests kudosCount commentCount photos gear quality").sort({ startedAt: 1 }).lean();
  const base = { success: true, year: y, years: years.length ? years : [thisYear], partial: y === thisYear };
  if (!list.length) return res.json({ ...base, empty: true });

  const zero = () => ({ n: 0, distanceM: 0, movingSec: 0, elevGainM: 0 });
  const add = (o, a) => { o.n++; o.distanceM += a.distanceM || 0; o.movingSec += a.movingSec || 0; o.elevGainM += a.elevGainM || 0; return o; };
  const total = zero(), sports = {}, months = Array.from({ length: 12 }, zero), days = new Set(), weeks = {}, hours = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  let longest = null, timeiest = null, climb = null, kudos = 0, comments = 0, photos = 0, liked = null;
  const gearM = {};
  for (const a of list) {
    const t = new Date(a.startedAt).getTime(), d = new Date(t + IST);
    add(total, a); add(sports[a.sport] = sports[a.sport] || zero(), a); add(months[d.getUTCMonth()], a);
    days.add(ymd(t));
    const wk = ymd(t - ((d.getUTCDay() + 6) % 7) * DAY); add(weeks[wk] = weeks[wk] || zero(), a);
    const h = d.getUTCHours(); hours[h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 22 ? "evening" : "night"]++;
    if (a.distanceM && (!longest || a.distanceM > longest.distanceM)) longest = a;
    if (a.movingSec && (!timeiest || a.movingSec > timeiest.movingSec)) timeiest = a;
    if (a.elevGainM && (!climb || a.elevGainM > climb.elevGainM)) climb = a;
    kudos += a.kudosCount || 0; comments += a.commentCount || 0; photos += (a.photos || []).length;
    if (a.kudosCount && (!liked || a.kudosCount > liked.kudosCount)) liked = a;
    if (a.gear) gearM[a.gear] = (gearM[a.gear] || 0) + (a.distanceM || 0);
  }
  // the longest run of days in a row with an activity
  const sorted = [...days].sort();
  let best = { len: 0 }, cur = null;
  for (const k of sorted) {
    if (cur && Date.parse(k) - Date.parse(cur.to) === DAY) { cur.to = k; cur.len++; } else cur = { from: k, to: k, len: 1 };
    if (cur.len > best.len) best = { ...cur };
  }
  const topWeek = Object.entries(weeks).sort((a, b) => b[1].distanceM - a[1].distanceM || b[1].n - a[1].n)[0];
  // personal bests set this year (flagged activities set none)
  const prs = [];
  for (const a of list) for (const dst of a.prs || []) if (!(a.quality && a.quality.flagged)) prs.push({ distance: dst, label: acts.label(dst), sec: a.bests && a.bests[dst], id: String(a._id), title: a.title, sport: a.sport, at: a.startedAt });
  const topGear = Object.entries(gearM).sort((a, b) => b[1] - a[1])[0];
  const g = topGear ? await FitGear.findOne({ _id: topGear[0], owner: me }).select("name kind").lean() : null;
  const plans = await FitTraining.countDocuments({ owner: me, status: "finished", endedAt: { $gte: from, $lt: to } });
  const rs = await FitRsvp.find({ user: me, answer: "going" }).select("event").lean();
  const events = await FitEvent.countDocuments({ _id: { $in: rs.map((r) => r.event) }, status: "scheduled", startAt: { $gte: from, $lt: new Date(Math.min(to.getTime(), Date.now())) } });

  res.json({
    ...base, total, activeDays: days.size,
    sports: Object.entries(sports).map(([sport, v]) => ({ sport, ...v })).sort((a, b) => b.n - a.n),
    months, streak: best.len ? best : null, week: topWeek ? { start: topWeek[0], ...topWeek[1] } : null,
    longest: ref(longest, longest && longest.distanceM), longestTime: ref(timeiest, timeiest && timeiest.movingSec), biggestClimb: ref(climb, climb && climb.elevGainM),
    timeOfDay: Object.entries(hours).sort((a, b) => b[1] - a[1])[0][0], hours,
    prs: prs.slice(-20).reverse(), kudos, comments, photos, mostKudos: ref(liked, liked && liked.kudosCount),
    gear: g ? { name: g.name, kind: g.kind, distanceM: Math.round(topGear[1]) } : null, plansFinished: plans, eventsGone: events,
    first: ref(list[0], null), last: ref(list[list.length - 1], null),
  });
}));

module.exports = router;
