// EMS operations analytics (master plan Phase 11): dispatch, academy, certificates, shift attendance, inventory.
// Only real records are counted; nothing is estimated. analytics.view, or the people who could already see the
// weekly analytics (duty.view / reports.view / hr.promotions).
const express = require("express");
const router = express.Router();
const { User } = require("../../models/ems/core");
const { Shift } = require("../../models/ems/ops");
const { Call } = require("../../models/ems/dispatch");
const { Course, Enrolment } = require("../../models/ems/academy");
const { Certificate } = require("../../models/ems/patients");
const A = require("../../lib/ems/auth");
const { need, wrap } = A;

const can = (req) => A.has(req, "analytics.view") || A.has(req, "duty.view") || A.has(req, "reports.view") || A.has(req, "hr.promotions");
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mins = (ms) => (ms === null ? null : Math.round((ms / 6e4) * 10) / 10);

async function ops(days) {
  const since = new Date(Date.now() - days * 864e5), now = new Date();
  const calls = await Call.find({ createdAt: { $gte: since } }).lean();
  const byKey = (k) => { const o = {}; for (const c of calls) o[c[k]] = (o[c[k]] || 0) + 1; return o; };
  // response: created → first unit attached; created → first "On scene" on the timeline of statuses
  const attach = [], scene = [];
  for (const c of calls) {
    const first = (c.timeline || []).find((t) => / attached$| assigned by /.test(t.text)); if (first) attach.push(new Date(first.at) - new Date(c.createdAt));
    const on = (c.timeline || []).find((t) => /: On scene$/.test(t.text)); if (on) scene.push(new Date(on.at) - new Date(c.createdAt));
  }
  const unitCalls = {}; for (const c of calls) for (const u of c.units || []) unitCalls[String(u.user)] = (unitCalls[String(u.user)] || 0) + 1;
  const names = Object.fromEntries((await User.find({ _id: { $in: Object.keys(unitCalls) } }).select("fullName").lean()).map((u) => [String(u._id), u.fullName]));

  const [courses, enrols, certs] = await Promise.all([Course.find({ archived: false }).select("title published").lean(), Enrolment.find().lean(), Certificate.find({ revoked: false }).lean()]);
  const courseRows = courses.map((c) => { const e = enrols.filter((x) => String(x.course) === String(c._id)), tried = e.filter((x) => x.attempts.some((a) => a.submittedAt)); return { title: c.title, published: c.published, enrolled: e.length, tried: tried.length, passed: e.filter((x) => x.passedAt).length, passRate: tried.length ? Math.round((e.filter((x) => x.passedAt).length / tried.length) * 100) : null, overdue: e.filter((x) => x.dueAt && x.dueAt < now && !x.passedAt).length }; });
  const soon = certs.filter((c) => c.expiresAt && c.expiresAt > now && c.expiresAt < new Date(Date.now() + 30 * 864e5)).length, expired = certs.filter((c) => c.expiresAt && c.expiresAt <= now).length;

  const S = require("./shifts"), cfg = S.cfgOf(await A.settings());
  const shifts = await Shift.find({ endsAt: { $gte: since, $lte: now } }).lean(), att = { Present: 0, Late: 0, Missed: 0, Excused: 0, "Left early": 0 }, missedBy = {};
  for (const s of shifts) for (const r of await S.attendance(s, cfg)) { att[r.status] = (att[r.status] || 0) + 1; if (r.status === "Missed") missedBy[r.member] = (missedBy[r.member] || 0) + 1; }
  const mnames = Object.fromEntries((await User.find({ _id: { $in: Object.keys(missedBy) } }).select("fullName").lean()).map((u) => [String(u._id), u.fullName]));

  const INV = require("./inventory");
  const [items, used] = await Promise.all([INV.Item.find({ archived: false }).lean(), INV.Tx.aggregate([{ $match: { kind: "Out", at: { $gte: since } } }, { $group: { _id: "$itemName", used: { $sum: { $multiply: ["$qty", -1] } } } }, { $sort: { used: -1 } }, { $limit: 8 }])]);

  return {
    days,
    dispatch: { total: calls.length, open: calls.filter((c) => ["Pending", "Assigned"].includes(c.status)).length, byPriority: [1, 2, 3, 4].map((p) => ({ p, count: calls.filter((c) => c.priority === p).length })), byType: Object.entries(byKey("type")).map(([k, n]) => ({ type: k, count: n })).sort((a, b) => b.count - a.count), bySource: byKey("source"), cancelled: calls.filter((c) => c.status === "Cancelled").length, medianAttachMin: mins(med(attach)), medianSceneMin: mins(med(scene)), topUnits: Object.entries(unitCalls).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ name: names[id] || "?", calls: n })) },
    academy: { courses: courseRows, certificates: { valid: certs.length - expired, expiringIn30Days: soon, expired } },
    shifts: { count: shifts.length, attendance: att, mostMissed: Object.entries(missedBy).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ name: mnames[id] || "?", missed: n })) },
    inventory: { items: items.length, low: items.filter((i) => i.minQty > 0 && i.quantity <= i.minQty).length, out: items.filter((i) => i.quantity === 0).length, topUsed: used.map((u) => ({ name: u._id, used: u.used })) },
  };
}
router.get("/analytics/ops", wrap(async (req, res) => {
  need(can(req), "You don't have permission to see analytics.", 403);
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  res.json({ success: true, ...(await ops(days)) });
}));

module.exports = router;
