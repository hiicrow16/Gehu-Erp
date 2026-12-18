// EMS shifts, part two (master plan Phase 9): shift types, swap requests, and attendance worked out from the real
// duty sessions (present / late / missed), which shifts.swap holders can correct with a reason. The basic shift
// planner (create, join, leave) stays in routes/ems/duty.js.
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { User } = require("../../models/ems/core");
const { Shift, Duty } = require("../../models/ems/ops");
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);

const swapSchema = new mongoose.Schema({
  shift: { type: mongoose.Schema.Types.ObjectId, ref: "EmsShift", required: true, index: true },
  from: { type: mongoose.Schema.Types.ObjectId, ref: "EmsUser", required: true }, fromName: String,
  to: { type: mongoose.Schema.Types.ObjectId, ref: "EmsUser", default: null }, toName: String, // null = anyone may take it
  status: { type: String, enum: ["Open", "Accepted", "Approved", "Rejected", "Cancelled"], default: "Open" },
  note: { type: String, default: "", maxlength: 300 },
  takenBy: { type: mongoose.Schema.Types.ObjectId, ref: "EmsUser", default: null }, takenByName: String,
  decidedByName: String, decidedAt: Date,
}, { timestamps: true, collection: "emsShiftSwaps" });
const Swap = mongoose.models.EmsShiftSwap || mongoose.model("EmsShiftSwap", swapSchema);
require("../../lib/ems/registry").add(Swap);

const DEFAULTS = { types: [{ key: "standard", label: "Standard", color: "#38bdf8" }, { key: "night", label: "Night", color: "#6366f1" }, { key: "event", label: "Event cover", color: "#f59e0b" }, { key: "training", label: "Training", color: "#22c55e" }], lateMinutes: 15, presentPct: 50, swapApproval: true };
const cfgOf = (s) => { const d = ((s.phases || {}).shifts) || {}; return { types: Array.isArray(d.types) && d.types.length ? d.types : DEFAULTS.types, lateMinutes: Number.isFinite(d.lateMinutes) ? d.lateMinutes : DEFAULTS.lateMinutes, presentPct: Number.isFinite(d.presentPct) ? d.presentPct : DEFAULTS.presentPct, swapApproval: d.swapApproval !== false }; };

router.get("/shifts/config", wrap(async (req, res) => res.json({ success: true, settings: cfgOf(await A.settings()), canEdit: A.has(req, "duty.config") })));
router.put("/shifts/config", A.can("duty.config"), wrap(async (req, res) => {
  const b = req.body || {}, set = {};
  if (b.types !== undefined) {
    need(Array.isArray(b.types) && b.types.length >= 1 && b.types.length <= 12, "1 to 12 shift types.");
    const seen = new Set();
    set["phases.shifts.types"] = b.types.map((t) => { const label = str(t.label, 30); need(label.length >= 2, "Every type needs a name."); const key = (str(t.key, 20) || label).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); need(!seen.has(key), "Two types have the same name."); seen.add(key); const color = /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : "#38bdf8"; return { key, label, color }; });
  }
  if (b.lateMinutes !== undefined) { const n = Number(b.lateMinutes); need(Number.isInteger(n) && n >= 0 && n <= 120, "Late after 0 to 120 minutes."); set["phases.shifts.lateMinutes"] = n; }
  if (b.presentPct !== undefined) { const n = Number(b.presentPct); need(Number.isInteger(n) && n >= 1 && n <= 100, "Present: 1 to 100% of the shift."); set["phases.shifts.presentPct"] = n; }
  if (b.swapApproval !== undefined) set["phases.shifts.swapApproval"] = !!b.swapApproval;
  need(Object.keys(set).length, "Nothing to change.");
  const version = await CFG.save(req, set, "duty", str(b.reason, 300));
  await A.audit(req, "settings.shifts", { type: "settings", id: "shifts", label: "Shift rules" }, undefined, set);
  res.json({ success: true, settings: cfgOf(await A.settings(true)), version });
}));

/* ---------- attendance from duty sessions ---------- */
async function attendance(shift, c) {
  const ids = shift.members.map((m) => (m._id || m));
  const sessions = await Duty.find({ user: { $in: ids }, void: { $ne: true }, start: { $lt: shift.endsAt }, $or: [{ end: null }, { end: { $gt: shift.startsAt } }] }).lean();
  const len = shift.endsAt - shift.startsAt, now = Date.now(), over = shift.endsAt <= now;
  return ids.map((id) => {
    const mine = sessions.filter((s) => String(s.user) === String(id));
    let covered = 0, first = null;
    for (const s of mine) { const a = Math.max(+s.start, +shift.startsAt), b = Math.min(+(s.end || now), +shift.endsAt); if (b > a) { covered += b - a; first = first === null ? a : Math.min(first, a); } }
    const pct = Math.round((covered / len) * 100), manual = (shift.attendance || []).find((x) => String(x.user) === String(id));
    let auto = !over && shift.startsAt > now ? "Upcoming" : covered === 0 ? (over ? "Missed" : "Not yet") : first - shift.startsAt > c.lateMinutes * 6e4 ? "Late" : over && pct < c.presentPct ? "Left early" : "Present";
    return { member: String(id), minutes: Math.round(covered / 6e4), pct, auto, status: manual ? manual.status : auto, manual: manual ? { status: manual.status, note: manual.note, byName: manual.byName } : null };
  });
}
router.get("/shifts/:id/attendance", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such shift.", 404);
  const s = await Shift.findById(req.params.id).populate("members", "fullName callSign").lean(); need(s, "No such shift.", 404);
  const mine = s.members.some((m) => String(m._id) === String(req.ems.user._id));
  need(mine || A.has(req, "duty.view") || A.has(req, "shifts.swap"), "You don't have permission to see that.", 403);
  const rows = await attendance(s, cfgOf(await A.settings())), names = Object.fromEntries(s.members.map((m) => [String(m._id), m]));
  res.json({ success: true, items: rows.filter((r) => mine && !A.has(req, "duty.view") ? r.member === String(req.ems.user._id) : true).map((r) => ({ ...r, name: (names[r.member] || {}).fullName, callSign: (names[r.member] || {}).callSign || "" })), canMark: A.has(req, "shifts.swap") });
}));
router.post("/shifts/:id/attendance/:member", A.can("shifts.swap"), wrap(async (req, res) => {
  need(OID.test(req.params.id) && OID.test(req.params.member), "No such shift.", 404);
  const s = await Shift.findById(req.params.id); need(s, "No such shift.", 404);
  need(s.members.some((m) => String(m) === req.params.member), "They aren't on this shift.", 404);
  const b = req.body || {}, status = String(b.status || "");
  need(["Present", "Late", "Missed", "Excused", "Left early", "auto"].includes(status), "Pick a status.");
  const note = str(b.note, 200); if (status !== "auto") need(note.length >= 3, "Say why you're changing it.");
  s.attendance = (s.attendance || []).filter((x) => String(x.user) !== req.params.member);
  if (status !== "auto") s.attendance.push({ user: req.params.member, status, note, by: req.ems.user._id, byName: req.ems.user.fullName, at: new Date() });
  s.markModified("attendance"); await s.save();
  await A.audit(req, "shift.attendance", { type: "shift", id: s._id, label: s.title }, undefined, { member: req.params.member, status }, note);
  res.json({ success: true });
}));
// a member's record over the last N days (profile, HR and the missed-shift check)
router.get("/shifts/record/:member", wrap(async (req, res) => {
  need(OID.test(req.params.member), "No such member.", 404);
  need(String(req.ems.user._id) === req.params.member || A.has(req, "duty.view"), "You don't have permission to see that.", 403);
  const days = Math.min(180, Math.max(7, Number(req.query.days) || 30)), c = cfgOf(await A.settings());
  const list = await Shift.find({ members: req.params.member, endsAt: { $lte: new Date(), $gt: new Date(Date.now() - days * 864e5) } }).sort({ startsAt: -1 }).lean();
  const out = [];
  for (const s of list) { const r = (await attendance(s, c)).find((x) => x.member === req.params.member); out.push({ id: String(s._id), title: s.title, type: s.type || "standard", startsAt: iso(s.startsAt), status: r.status, minutes: r.minutes }); }
  const count = (k) => out.filter((x) => x.status === k).length;
  res.json({ success: true, days, items: out, totals: { shifts: out.length, present: count("Present"), late: count("Late"), missed: count("Missed"), excused: count("Excused"), leftEarly: count("Left early") } });
}));

/* ---------- swaps ---------- */
// names only, for choosing who takes a shift (members without roster access need this too)
router.get("/shifts/people", wrap(async (req, res) => { const list = await User.find({ archived: false, status: "Active", _id: { $ne: req.ems.user._id } }).select("fullName callSign").sort({ fullName: 1 }).lean(); res.json({ success: true, items: list.map((u) => ({ id: String(u._id), fullName: u.fullName, callSign: u.callSign || "" })) }); }));
const sv = (x, shift) => ({ id: String(x._id), shift: shift ? { id: String(shift._id), title: shift.title, startsAt: iso(shift.startsAt), endsAt: iso(shift.endsAt) } : String(x.shift), from: String(x.from), fromName: x.fromName, to: x.to ? String(x.to) : null, toName: x.toName || "", status: x.status, note: x.note, takenByName: x.takenByName || "", decidedByName: x.decidedByName || "", createdAt: iso(x.createdAt) });
router.get("/shifts/swaps", wrap(async (req, res) => {
  const me = req.ems.user._id, approver = A.has(req, "shifts.swap");
  const f = { status: { $in: ["Open", "Accepted"] } };
  const list = await Swap.find(f).sort({ createdAt: -1 }).limit(100).lean();
  const shifts = Object.fromEntries((await Shift.find({ _id: { $in: list.map((x) => x.shift) } }).lean()).map((s) => [String(s._id), s]));
  const visible = list.filter((x) => shifts[String(x.shift)] && shifts[String(x.shift)].endsAt > new Date() && (approver || String(x.from) === String(me) || !x.to || String(x.to) === String(me)));
  res.json({ success: true, items: visible.map((x) => ({ ...sv(x, shifts[String(x.shift)]), mine: String(x.from) === String(me), forMe: !x.to || String(x.to) === String(me) })), approver, approval: cfgOf(await A.settings()).swapApproval });
}));
router.post("/shifts/:id/swap", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such shift.", 404);
  const s = await Shift.findById(req.params.id); need(s, "No such shift.", 404);
  const me = req.ems.user; need(s.members.some((m) => String(m) === String(me._id)), "You're not on this shift.", 403);
  need(s.startsAt > new Date(), "That shift has started.", 409);
  need(!(await Swap.exists({ shift: s._id, from: me._id, status: { $in: ["Open", "Accepted"] } })), "You already asked to swap this shift.", 409);
  const b = req.body || {}; let to = null;
  if (b.to) { need(OID.test(String(b.to)), "Pick a member."); to = await User.findOne({ _id: b.to, archived: false, status: "Active" }); need(to, "Pick an active member."); need(String(to._id) !== String(me._id), "Pick someone else."); need(!s.members.some((m) => String(m) === String(to._id)), `${to.fullName} is already on this shift.`, 409); }
  const x = await Swap.create({ shift: s._id, from: me._id, fromName: me.fullName, to: to ? to._id : null, toName: to ? to.fullName : "", note: str(b.note, 300) });
  if (to) await N.safe(N.notify(to._id, { kind: "shift", title: `${me.fullName} asks you to take their shift`, body: `${s.title}, ${s.startsAt.toUTCString()}`, link: "/ems/shifts/swaps" }));
  res.status(201).json({ success: true, swap: sv(x, s) });
}));
async function apply(x, s) { // move the shift place from the requester to the taker
  s.members = s.members.filter((m) => String(m) !== String(x.from)); if (!s.members.some((m) => String(m) === String(x.takenBy))) s.members.push(x.takenBy);
  await s.save();
}
router.post("/shifts/swaps/:id/:act(accept|approve|reject|cancel)", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such request.", 404);
  const x = await Swap.findById(req.params.id); need(x, "No such request.", 404);
  const s = await Shift.findById(x.shift); need(s && s.startsAt > new Date(), "That shift has started or is gone.", 409);
  const me = req.ems.user, act = req.params.act, c = cfgOf(await A.settings());
  if (act === "cancel") { need(String(x.from) === String(me._id), "Only the person who asked can cancel.", 403); need(["Open", "Accepted"].includes(x.status), "It's already decided.", 409); x.status = "Cancelled"; }
  else if (act === "accept") {
    need(x.status === "Open", "Someone already took it.", 409); need(String(x.from) !== String(me._id), "You can't take your own shift.", 409);
    need(!x.to || String(x.to) === String(me._id), "This request is for someone else.", 403); need(me.status === "Active", "Only active members can take shifts.", 403);
    need(!s.members.some((m) => String(m) === String(me._id)), "You're already on this shift.", 409);
    x.takenBy = me._id; x.takenByName = me.fullName; x.status = "Accepted";
    if (!c.swapApproval) { x.status = "Approved"; x.decidedByName = "No approval needed"; x.decidedAt = new Date(); await apply(x, s); }
    await N.safe(N.notify(x.from, { kind: "shift", title: `${me.fullName} took your shift`, body: c.swapApproval ? "Waiting for command staff to approve." : "The swap is done.", link: "/ems/shifts/swaps" }));
  } else {
    need(A.has(req, "shifts.swap"), "Only command staff can approve swaps.", 403); need(x.status === "Accepted", "Nobody has accepted it yet.", 409);
    need(String(x.from) !== String(me._id) && String(x.takenBy) !== String(me._id), "Ask someone else to approve your own swap.", 403);
    x.status = act === "approve" ? "Approved" : "Rejected"; x.decidedByName = me.fullName; x.decidedAt = new Date();
    if (act === "approve") { await apply(x, s); require("../../lib/ems/automation").safeEmit("shift.swap", { shift: s.title, from: x.fromName, to: x.takenByName }); }
    await N.safe(N.notify([x.from, x.takenBy], { kind: "shift", title: `Shift swap ${x.status.toLowerCase()}: ${s.title}`, body: "", link: "/ems/shifts" }));
    await A.audit(req, "shift.swap-" + act, { type: "shift", id: s._id, label: s.title }, undefined, { from: x.fromName, to: x.takenByName });
  }
  await x.save();
  res.json({ success: true, swap: sv(x, s) });
}));

module.exports = router;
module.exports.attendance = attendance;
module.exports.cfgOf = cfgOf;
