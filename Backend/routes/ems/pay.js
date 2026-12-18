// Weekly pay (docs/ems.md "Pay"): verified duty hours in the week (Monday to Sunday, hospital timezone) x the rank's
// pay per hour (Ranks → pay). A pay run is a draft until someone with hr.pay.approve approves it; then it can be
// exported for the game (citizen ID + amount) and marked paid. Nothing here moves money: paying in the city is done
// by people, from the export.
const express = require("express");
const router = express.Router();
const A = require("../../lib/ems/auth");
const { need, wrap, str, OID } = A;
const T = require("../../lib/ems/time");
const { User, Rank } = require("../../models/ems/core");
const { PayRun } = require("../../models/ems/hr");
const { writeXlsx, S } = require("../../lib/ems/xlsxWrite");
const iso = (d) => (d ? new Date(d).toISOString() : null);
const round2 = (n) => Math.round(n * 100) / 100;

async function weekOf(key) {
  const tz = (await A.settings()).timezone || "Asia/Kolkata";
  const start = T.startOfWeek(key ? T.fromKey(key, tz) || new Date() : new Date(Date.now() - 7 * 864e5), tz); // default: last full week
  const end = T.addDays(start, 7, tz);
  return { tz, start, end, key: T.dayKey(start, tz) };
}
// what each member earned that week, from the same verified hours the duty pages use
async function compute(w) {
  const now = new Date(), to = w.end < now ? w.end : now;
  const sessions = await require("../../lib/ems/dutyEngine").intervals({ from: w.start, to, now });
  const secs = {}; for (const s of sessions) secs[String(s.user)] = (secs[String(s.user)] || 0) + T.overlap(+s.start, +(s.end || now), +w.start, +to);
  const users = await User.find({ _id: { $in: Object.keys(secs) } }).select("fullName emsId rank").lean();
  const ranks = Object.fromEntries((await Rank.find().lean()).map((r) => [String(r._id), r]));
  const { IdentityLink } = require("../../models/ems/fivem");
  const links = await IdentityLink.find({ user: { $in: users.map((u) => u._id) }, active: true }).select("user citizenId").lean();
  const cids = {}; for (const l of links) (cids[String(l.user)] = cids[String(l.user)] || []).push(l.citizenId);
  return users.map((u) => {
    const r = ranks[String(u.rank)] || {}, hours = Math.round((secs[String(u._id)] || 0) / 36) / 100, rate = r.payRate || 0;
    return { user: u._id, name: u.fullName, emsId: u.emsId, rank: r.name || "", citizenIds: cids[String(u._id)] || [], hours, rate, amount: round2(hours * rate), adjust: 0, note: "" };
  }).filter((l) => l.hours > 0).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}
const total = (lines) => round2(lines.reduce((n, l) => n + l.amount + (l.adjust || 0), 0));
const view = (p, canApprove) => ({ id: p._id ? String(p._id) : null, weekStart: p.weekStart, status: p.status || "Preview", total: p.total, createdByName: p.createdByName || "", approvedByName: p.approvedByName || "", approvedAt: iso(p.approvedAt), paidByName: p.paidByName || "", paidAt: iso(p.paidAt),
  lines: p.lines.map((l) => ({ user: String(l.user), name: l.name, emsId: l.emsId, rank: l.rank, citizenIds: l.citizenIds || [], hours: l.hours, rate: l.rate, amount: l.amount, adjust: l.adjust || 0, note: l.note || "", pay: round2(l.amount + (l.adjust || 0)) })), canApprove });

router.get("/pay", A.can("hr.pay"), wrap(async (req, res) => {
  const w = await weekOf(req.query.week);
  const saved = await PayRun.findOne({ weekStart: w.key }).lean();
  const runs = await PayRun.find().sort({ weekStart: -1 }).limit(12).select("weekStart status total").lean();
  const lines = saved ? saved.lines : await compute(w), noRate = (await Rank.countDocuments({ payRate: { $gt: 0 } })) === 0;
  res.json({ success: true, week: { start: w.key, from: iso(w.start), to: iso(w.end), done: w.end <= new Date() }, run: view(saved || { weekStart: w.key, lines, total: total(lines) }, A.has(req, "hr.pay.approve")), noRate,
    runs: runs.map((r) => ({ weekStart: r.weekStart, status: r.status, total: r.total })) });
}));
// save (or recompute) the week's draft; adjustments typed earlier are kept
router.post("/pay", A.can("hr.pay"), wrap(async (req, res) => {
  const w = await weekOf((req.body || {}).week);
  need(w.end <= new Date(), "That week hasn't finished yet. Pay is worked out once the week is over.", 409);
  let p = await PayRun.findOne({ weekStart: w.key });
  need(!p || p.status === "Draft", "This week's pay is already approved. Reopen it to change it.", 409);
  const lines = await compute(w), old = Object.fromEntries(((p && p.lines) || []).map((l) => [String(l.user), l]));
  for (const l of lines) { const o = old[String(l.user)]; if (o) { l.adjust = o.adjust || 0; l.note = o.note || ""; } }
  if (!p) p = new PayRun({ weekStart: w.key, createdByName: req.ems.user.fullName });
  p.lines = lines; p.total = total(lines); await p.save();
  await A.audit(req, "pay.draft", { type: "payrun", id: p._id, label: `Week of ${w.key}` }, undefined, { total: p.total, members: lines.length });
  res.json({ success: true, run: view(p.toObject(), A.has(req, "hr.pay.approve")) });
}));
const load = async (id) => { need(OID.test(String(id)), "No such pay run.", 404); const p = await PayRun.findById(id); need(p, "No such pay run.", 404); return p; };
router.put("/pay/:id/line", A.can("hr.pay"), wrap(async (req, res) => {
  const p = await load(req.params.id), b = req.body || {};
  need(p.status === "Draft", "Only a draft can be changed. Reopen it first.", 409);
  const l = p.lines.find((x) => String(x.user) === String(b.user)); need(l, "That member isn't on this pay run.", 404);
  const n = Number(b.adjust || 0); need(Number.isFinite(n) && Math.abs(n) <= 1e7, "Adjustment: a number (minus to take off).");
  const before = { adjust: l.adjust, note: l.note };
  l.adjust = round2(n); l.note = str(b.note, 200); need(!l.adjust || l.note.length >= 3, "Say why the pay is adjusted (kept on the pay run).");
  p.total = total(p.lines); p.markModified("lines"); await p.save();
  await A.audit(req, "pay.adjust", { type: "payrun", id: p._id, label: `${p.weekStart}: ${l.name}` }, before, { adjust: l.adjust, note: l.note });
  res.json({ success: true, run: view(p.toObject(), A.has(req, "hr.pay.approve")) });
}));
router.post("/pay/:id/:act(approve|paid|reopen)", A.can("hr.pay.approve"), wrap(async (req, res) => {
  const p = await load(req.params.id), act = req.params.act, before = p.status;
  if (act === "approve") { need(p.status === "Draft", "Only a draft can be approved.", 409); need(p.lines.length, "Nobody has pay this week.", 409); p.status = "Approved"; p.approvedBy = req.ems.user._id; p.approvedByName = req.ems.user.fullName; p.approvedAt = new Date(); }
  if (act === "paid") { need(p.status === "Approved", "Approve it before marking it paid.", 409); p.status = "Paid"; p.paidByName = req.ems.user.fullName; p.paidAt = new Date(); }
  if (act === "reopen") { need(p.status === "Approved", "Only an approved (not yet paid) run can be reopened.", 409); p.status = "Draft"; p.approvedBy = null; p.approvedByName = ""; p.approvedAt = null; }
  await p.save();
  await A.audit(req, "pay." + act, { type: "payrun", id: p._id, label: `Week of ${p.weekStart}` }, { status: before }, { status: p.status, total: p.total });
  res.json({ success: true, run: view(p.toObject(), true) });
}));
// Excel for command; the payout file (citizen ID, amount) only once approved
router.get("/pay/:id/export.xlsx", A.can("hr.pay"), wrap(async (req, res) => {
  const p = await load(req.params.id), s = await A.settings();
  const rows = [[{ v: `${s.hospital.short} pay, week of ${p.weekStart} (${p.status})`, s: S.title }], [],
    ["Member", "EMS ID", "Rank", "Citizen ID", "Hours", "Rate", "Earned", "Adjustment", "Pay", "Note"].map((v) => ({ v, s: S.head })),
    ...p.lines.map((l) => [l.name, l.emsId, l.rank, (l.citizenIds || []).join(", "), String(l.hours), String(l.rate), String(l.amount), String(l.adjust || 0), String(round2(l.amount + (l.adjust || 0))), l.note || ""]),
    [], ["Total", "", "", "", "", "", "", "", String(p.total)]];
  await A.audit(req, "pay.export", { type: "payrun", id: p._id, label: `Week of ${p.weekStart}` });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="pay-${p.weekStart}.xlsx"`);
  res.send(writeXlsx([{ name: "Pay", widths: [24, 12, 18, 16, 8, 8, 10, 11, 10, 30], freeze: 3, rows }]));
}));
router.get("/pay/:id/payout.csv", A.can("hr.pay"), wrap(async (req, res) => {
  const p = await load(req.params.id);
  need(["Approved", "Paid"].includes(p.status), "Approve the pay run before downloading the payout file.", 409);
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = ["citizenid,name,amount,ems_id", ...p.lines.filter((l) => l.amount + (l.adjust || 0) > 0).map((l) => [q((l.citizenIds || [])[0] || ""), q(l.name), round2(l.amount + (l.adjust || 0)), q(l.emsId)].join(","))];
  await A.audit(req, "pay.payout", { type: "payrun", id: p._id, label: `Week of ${p.weekStart}` });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="payout-${p.weekStart}.csv"`);
  res.send(lines.join("\r\n") + "\r\n");
}));

module.exports = router;
