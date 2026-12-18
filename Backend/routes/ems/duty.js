// EMS duty: clock in / out, hours per week in the hospital's timezone, corrections (always with a reason and kept in
// the session's history and the audit log), shifts, the duty report and CSV export, and the command dashboard numbers.
const express = require("express");
const router = express.Router();
const { User, Rank } = require("../../models/ems/core");
const { Duty, Shift, Slot } = require("../../models/ems/ops");
const A = require("../../lib/ems/auth");
const T = require("../../lib/ems/time");
const V = require("./views");
const E = require("../../lib/ems/dutyEngine");
const { need, wrap, str, OID } = A;

const iso = V.iso;
// a cell that a spreadsheet won't run as a formula
const cell = (v) => { let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = (rows) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const sendCsv = (res, name, rows) => { res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` }); res.send(csv(rows)); };

// sessions left open past the longest allowed length are closed at that length (the member forgot to clock out)
async function closeStale(maxHours) {
  const cutoff = new Date(Date.now() - maxHours * 3600e3);
  const stale = await Duty.find({ open: true, start: { $lt: cutoff } }).select("_id start").lean();
  for (const d of stale) await Duty.updateOne({ _id: d._id, open: true }, { $set: { open: false, end: new Date(d.start.getTime() + maxHours * 3600e3), autoClosed: true } });
}
const ctx = async () => { const s = await A.settings(); await closeStale((s.duty && s.duty.maxHours) || 12); return { tz: s.timezone || "Asia/Kolkata", maxHours: (s.duty && s.duty.maxHours) || 12 }; };
const secs = (d, from, to, now) => (d.void ? 0 : T.overlap(+d.start, +(d.end || now), +from, +to));
const sessionView = (d, who) => ({
  id: String(d._id), member: who ? { id: String(who._id), fullName: who.fullName, emsId: who.emsId, callSign: who.callSign || "" } : undefined,
  start: iso(d.start), end: iso(d.end), open: !!d.open, seconds: Math.round(((d.end ? +d.end : Date.now()) - +d.start) / 1000),
  source: d.source, autoClosed: !!d.autoClosed, void: !!d.void, note: d.note || "", endedBy: d.endedBy ? String(d.endedBy) : null,
  corrections: (d.corrections || []).map((c) => ({ byName: c.byName, at: iso(c.at), reason: c.reason, before: { start: iso(c.before && c.before.start), end: iso(c.before && c.before.end), void: !!(c.before && c.before.void) }, after: { start: iso(c.after && c.after.start), end: iso(c.after && c.after.end), void: !!(c.after && c.after.void) } })),
});
const range = (q, tz) => {
  const now = new Date();
  let from = T.fromKey(q.from, tz) || T.startOfWeek(now, tz), to = q.to ? T.fromKey(q.to, tz) : null;
  to = to ? T.addDays(to, 1, tz) : T.addDays(from, 7, tz); // "to" is the last day included
  need(to > from, "The end date is before the start date.");
  need(to - from <= 370 * 864e5, "Pick at most a year.");
  return { from, to };
};
const daily = (sessions, days, tz, now) => {
  const out = [], today = T.startOfDay(now, tz);
  for (let i = days - 1; i >= 0; i--) {
    const a = T.addDays(today, -i, tz), b = T.addDays(a, 1, tz);
    out.push({ day: T.dayKey(a, tz), seconds: Math.round(sessions.reduce((s, d) => s + secs(d, a, b, now), 0)) });
  }
  return out;
};

/* ---------- my duty ---------- */
router.get("/duty/me", wrap(async (req, res) => {
  const { tz, maxHours } = await ctx(), now = new Date(), me = req.ems.user;
  const week = T.startOfWeek(now, tz), day0 = T.addDays(T.startOfDay(now, tz), -13, tz);
  const from = week < day0 ? week : day0;
  const [list, recent, shifts, openDuty] = await Promise.all([
    E.intervals({ users: [me._id], from, now }),
    Duty.find({ user: me._id }).sort({ start: -1 }).limit(15).lean(),
    Shift.find({ members: me._id, endsAt: { $gt: now } }).sort({ startsAt: 1 }).limit(5).lean(),
    Duty.findOne({ user: me._id, open: true }).lean(),
  ]);
  const open = openDuty;
  const rank = req.ems.rank;
  res.json({
    success: true, maxHours, timezone: tz, counts: await E.countsFrom(), state: await E.state(me._id),
    open: open ? { id: String(open._id), start: iso(open.start) } : null,
    week: { from: iso(week), seconds: Math.round(list.reduce((s, d) => s + secs(d, week, now, now), 0)), minSeconds: Math.round(((rank && rank.minWeeklyHours) || 0) * 3600) },
    today: Math.round(list.reduce((s, d) => s + secs(d, T.startOfDay(now, tz), now, now), 0)),
    daily: daily(list, 14, tz, now), recent: recent.map((d) => sessionView(d)), shifts: shifts.map((s) => shiftView(s, me._id)),
  });
}));
// PHMC duty on/off from the website. The duty engine decides whether hours count (see lib/ems/dutyEngine.js).
const dutyErr = (e) => { if (e instanceof E.DutyError) throw new A.Nope(e.message, e.status); throw e; };
router.post("/duty/clock-in", wrap(async (req, res) => {
  await ctx();
  const r = await E.clockIn(req.ems.user, "web", req.ems.user).catch(dutyErr);
  res.status(201).json({ success: true, open: { id: String(r.duty._id), start: iso(r.duty.start) }, state: r.state, message: r.state && !r.state.counting && (await E.countsFrom()) === "game" ? "PHMC duty is on. Hours start when you're in the game and meet the duty rules." : "You're on duty." });
}));
router.post("/duty/clock-out", wrap(async (req, res) => {
  await ctx();
  const r = await E.clockOut(req.ems.user, "web", req.ems.user).catch(dutyErr);
  res.json({ success: true, session: sessionView(r.duty), state: r.state, eligibleSeconds: r.eligibleSeconds, message: "You're off duty." });
}));
// where I stand right now on every platform
router.get("/duty/state", wrap(async (req, res) => res.json({ success: true, counts: await E.countsFrom(), state: await E.state(req.ems.user._id) })));

/* ---------- command: who's on, sessions, corrections ---------- */
router.get("/duty/on", A.can("duty.view"), wrap(async (req, res) => {
  await ctx();
  const list = await Duty.find({ open: true }).sort({ start: 1 }).populate("user", "fullName emsId callSign rank").lean();
  const ranks = Object.fromEntries((await Rank.find().lean()).map((r) => [String(r._id), r]));
  res.json({ success: true, items: list.filter((d) => d.user).map((d) => ({ ...sessionView(d, d.user), rank: V.rankView(ranks[String(d.user.rank)]) })) });
}));
router.get("/duty/sessions", wrap(async (req, res) => {
  const { tz } = await ctx(), q = req.query;
  const member = q.member && OID.test(q.member) ? q.member : String(req.ems.user._id);
  need(member === String(req.ems.user._id) || A.has(req, "duty.view"), "You don't have permission to see that.", 403);
  const { from, to } = range({ from: q.from || T.dayKey(T.addDays(T.startOfDay(new Date(), tz), -30, tz), tz), to: q.to || T.dayKey(new Date(), tz) }, tz);
  const f = { user: member, start: { $lt: to }, $or: [{ end: null }, { end: { $gt: from } }] };
  if (q.void !== "1") f.void = false;
  const list = await Duty.find(f).sort({ start: -1 }).limit(500).lean();
  const now = new Date();
  res.json({ success: true, from: iso(from), to: iso(to), seconds: Math.round(list.reduce((s, d) => s + secs(d, from, to, now), 0)), items: list.map((d) => sessionView(d)) });
}));
async function target(req, userId) {
  need(OID.test(String(userId || "")), "No such member.", 404);
  const u = await User.findById(userId); need(u, "No such member.", 404);
  need(String(u._id) !== String(req.ems.user._id) || req.ems.user.isDirector, "You can't correct your own duty hours. Ask another member of command staff.", 403);
  need(req.ems.user.isDirector || await A.outranks(req, u), "You can only correct the hours of members below your rank.", 403);
  return u;
}
async function noOverlap(userId, start, end, except) {
  const f = { user: userId, void: false, start: { $lt: end }, $or: [{ end: null }, { end: { $gt: start } }] };
  if (except) f._id = { $ne: except };
  need(!(await Duty.exists(f)), "That overlaps another duty session for this member.", 409);
}
const times = (b, maxHours) => {
  const start = new Date(b.start), end = new Date(b.end);
  need(!isNaN(start) && !isNaN(end), "Enter a start and an end time.");
  need(end > start, "The end is before the start.");
  need(end <= Date.now() + 60e3, "The end can't be in the future.");
  need(end - start <= 24 * 3600e3, "One session can be at most 24 hours. Add separate sessions for longer.");
  return { start, end };
};
const reasonOf = (b) => { const r = str(b && b.reason, 300); need(r.length >= 3, "Give a reason for the change."); return r; };

router.post("/duty/sessions", A.can("duty.correct"), wrap(async (req, res) => {
  const { maxHours } = await ctx(), b = req.body || {};
  const u = await target(req, b.member), t = times(b, maxHours), reason = reasonOf(b);
  await noOverlap(u._id, t.start, t.end);
  const d = await Duty.create({ user: u._id, start: t.start, end: t.end, open: false, source: "added", note: reason, corrections: [{ by: req.ems.user._id, byName: req.ems.user.fullName, reason, before: {}, after: { start: t.start, end: t.end, void: false } }] });
  await A.audit(req, "duty.add", { type: "user", id: u._id, label: u.fullName }, undefined, { start: iso(t.start), end: iso(t.end) }, reason);
  res.status(201).json({ success: true, session: sessionView(d) });
}));
router.put("/duty/sessions/:id", A.can("duty.correct"), wrap(async (req, res) => {
  const { maxHours } = await ctx(), b = req.body || {};
  need(OID.test(req.params.id), "No such session.", 404);
  const d = await Duty.findById(req.params.id); need(d, "No such session.", 404);
  const u = await target(req, d.user), reason = reasonOf(b);
  need(!d.open, "This member is still on duty. Clock them out first, then correct the session.", 409);
  const t = times(b, maxHours);
  await noOverlap(d.user, t.start, t.end, d._id);
  const before = { start: d.start, end: d.end, void: d.void };
  d.corrections.push({ by: req.ems.user._id, byName: req.ems.user.fullName, reason, before, after: { start: t.start, end: t.end, void: d.void } });
  d.start = t.start; d.end = t.end; d.autoClosed = false; await d.save();
  await A.audit(req, "duty.correct", { type: "user", id: u._id, label: u.fullName }, { start: iso(before.start), end: iso(before.end) }, { start: iso(t.start), end: iso(t.end) }, reason);
  res.json({ success: true, session: sessionView(d) });
}));
router.post("/duty/sessions/:id/void", A.can("duty.correct"), wrap(async (req, res) => {
  await ctx(); const b = req.body || {};
  need(OID.test(req.params.id), "No such session.", 404);
  const d = await Duty.findById(req.params.id); need(d, "No such session.", 404);
  const u = await target(req, d.user), reason = reasonOf(b), on = b.void !== false;
  need(!d.open, "This member is still on duty. Clock them out first.", 409);
  if (!on) await noOverlap(d.user, d.start, d.end, d._id);
  d.corrections.push({ by: req.ems.user._id, byName: req.ems.user.fullName, reason, before: { start: d.start, end: d.end, void: d.void }, after: { start: d.start, end: d.end, void: on } });
  d.void = on; await d.save();
  await A.audit(req, on ? "duty.void" : "duty.restore", { type: "user", id: u._id, label: u.fullName }, { void: !on }, { void: on, start: iso(d.start), end: iso(d.end) }, reason);
  res.json({ success: true, session: sessionView(d) });
}));
router.post("/duty/force-out/:id", A.can("duty.correct"), wrap(async (req, res) => {
  await ctx();
  const u = await target(req, req.params.id), reason = reasonOf(req.body);
  const r = await E.clockOut(u, "web", req.ems.user, { endedBy: req.ems.user._id, note: reason }).catch((e) => { if (e instanceof E.DutyError) throw new A.Nope("They're not on duty.", 409); throw e; });
  const d = r.duty;
  await A.audit(req, "duty.force-out", { type: "user", id: u._id, label: u.fullName }, undefined, { start: iso(d.start), end: iso(d.end) }, reason);
  res.json({ success: true, session: sessionView(d) });
}));

/* ---------- report and export ---------- */
async function report(req) {
  const { tz } = await ctx(), { from, to } = range(req.query, tz), now = new Date();
  const [members, ranks, list] = await Promise.all([
    User.find({ archived: false, status: { $nin: ["Terminated", "Pending Approval"] } }).lean(), Rank.find().lean(),
    Duty.find({ void: false, start: { $lt: to }, $or: [{ end: null }, { end: { $gt: from } }] }).lean(),
  ]);
  const hours = await E.intervals({ from, to, now });
  const byRank = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  const weeks = (to - from) / (7 * 864e5);
  const rows = members.map((u) => {
    const mine = list.filter((d) => String(d.user) === String(u._id)), r = byRank[String(u.rank)];
    const seconds = Math.round(hours.filter((d) => String(d.user) === String(u._id)).reduce((s, d) => s + secs(d, from, to, now), 0)), minSeconds = Math.round(((r && r.minWeeklyHours) || 0) * 3600 * weeks);
    return { member: { id: String(u._id), fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "", status: u.status }, rank: V.rankView(r), seconds, sessions: mine.length, minSeconds, meets: !minSeconds || seconds >= minSeconds, onDuty: mine.some((d) => d.open) };
  }).sort((a, b) => ((a.rank || {}).order || 99) - ((b.rank || {}).order || 99) || b.seconds - a.seconds);
  return { tz, from, to, rows, list, members };
}
router.get("/duty/report", A.can("duty.view"), wrap(async (req, res) => {
  const r = await report(req);
  res.json({ success: true, from: iso(r.from), to: iso(r.to), toKey: T.dayKey(new Date(r.to - 1), r.tz), fromKey: T.dayKey(r.from, r.tz), partial: r.to > Date.now(), rows: r.rows, total: r.rows.reduce((s, x) => s + x.seconds, 0) });
}));
router.get("/duty/export.csv", A.can("duty.export"), wrap(async (req, res) => {
  const r = await report(req), fk = T.dayKey(r.from, r.tz), tk = T.dayKey(new Date(r.to - 1), r.tz);
  const h = (s) => (s / 3600).toFixed(2), local = (d) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: r.tz }) : "");
  if (req.query.kind === "sessions") {
    const who = Object.fromEntries(r.members.map((u) => [String(u._id), u]));
    const rows = [["EMS ID", "Name", "Call sign", "Start (" + r.tz + ")", "End (" + r.tz + ")", "Hours", "Added by command", "Closed automatically", "Corrections"]];
    for (const d of r.list.sort((a, b) => a.start - b.start)) { const u = who[String(d.user)]; if (!u) continue; rows.push([u.emsId, u.fullName, u.callSign, local(d.start), d.open ? "on duty" : local(d.end), h(secs(d, d.start, d.end || new Date(), new Date())), d.source === "added" ? "yes" : "", d.autoClosed ? "yes" : "", (d.corrections || []).map((c) => c.byName + ": " + c.reason).join(" | ")]); }
    await A.audit(req, "duty.export", { type: "duty", id: "sessions", label: `${fk} to ${tk}` });
    return sendCsv(res, `duty-sessions-${fk}-to-${tk}.csv`, rows);
  }
  const rows = [["EMS ID", "Name", "Call sign", "Rank", "Status", "Hours", "Sessions", "Minimum hours", "Meets minimum"]];
  for (const x of r.rows) rows.push([x.member.emsId, x.member.fullName, x.member.callSign, x.rank ? x.rank.name : "", x.member.status, h(x.seconds), x.sessions, h(x.minSeconds), x.meets ? "yes" : "no"]);
  await A.audit(req, "duty.export", { type: "duty", id: "summary", label: `${fk} to ${tk}` });
  sendCsv(res, `duty-hours-${fk}-to-${tk}.csv`, rows);
}));

/* ---------- shifts ---------- */
function shiftView(s, me) {
  return { id: String(s._id), title: s.title, type: s.type || "standard", startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), capacity: s.capacity, open: s.open, notes: s.notes,
    members: (s.members || []).map((m) => (m && m.fullName ? { id: String(m._id), fullName: m.fullName, callSign: m.callSign || "" } : { id: String(m) })),
    mine: (s.members || []).some((m) => String(m._id || m) === String(me)), full: !!s.capacity && (s.members || []).length >= s.capacity };
}
const shiftFields = async (b) => {
  const out = {};
  if (b.title !== undefined) { out.title = str(b.title, 80); need(out.title.length >= 2, "Give the shift a title."); }
  if (b.startsAt !== undefined || b.endsAt !== undefined) {
    const s = new Date(b.startsAt), e = new Date(b.endsAt);
    need(!isNaN(s) && !isNaN(e), "Enter a start and an end."); need(e > s, "The end is before the start."); need(e - s <= 24 * 3600e3, "A shift can be at most 24 hours.");
    out.startsAt = s; out.endsAt = e;
  }
  if (b.capacity !== undefined) { const n = Number(b.capacity || 0); need(Number.isInteger(n) && n >= 0 && n <= 100, "Places: 0 (no limit) to 100."); out.capacity = n; }
  if (b.open !== undefined) out.open = !!b.open;
  if (b.notes !== undefined) out.notes = str(b.notes, 600);
  if (b.type !== undefined) { const types = require("./shifts").cfgOf(await A.settings()).types.map((t) => t.key); need(types.includes(String(b.type)), "Pick a shift type."); out.type = String(b.type); }
  if (b.members !== undefined) {
    const ids = [...new Set((Array.isArray(b.members) ? b.members : []).map(String))].filter((x) => OID.test(x)).slice(0, 100);
    const found = await User.find({ _id: { $in: ids }, archived: false }).select("_id").lean();
    need(found.length === ids.length, "Someone on that list isn't a member.");
    out.members = ids;
  }
  return out;
};
router.get("/shifts", wrap(async (req, res) => {
  const { tz } = await ctx(), now = new Date();
  const from = T.fromKey(req.query.from, tz) || T.startOfDay(now, tz), to = T.fromKey(req.query.to, tz) ? T.addDays(T.fromKey(req.query.to, tz), 1, tz) : T.addDays(from, 14, tz);
  need(to > from && to - from <= 93 * 864e5, "Pick up to three months.");
  const list = await Shift.find({ endsAt: { $gt: from }, startsAt: { $lt: to } }).sort({ startsAt: 1 }).populate("members", "fullName callSign").lean();
  res.json({ success: true, items: list.map((s) => shiftView(s, req.ems.user._id)), canManage: A.has(req, "duty.shifts") });
}));
router.post("/shifts", A.can("duty.shifts"), wrap(async (req, res) => {
  const f = await shiftFields(req.body || {});
  need(f.title && f.startsAt, "Give a title, a start and an end.");
  if (f.capacity && f.members) need(f.members.length <= f.capacity, "More people than places.");
  const s = await Shift.create({ ...f, createdBy: req.ems.user._id });
  await A.audit(req, "shift.create", { type: "shift", id: s._id, label: s.title }, undefined, { startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), capacity: s.capacity });
  res.status(201).json({ success: true, shift: shiftView(s, req.ems.user._id) });
}));
router.put("/shifts/:id", A.can("duty.shifts"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such shift.", 404);
  const s = await Shift.findById(req.params.id); need(s, "No such shift.", 404);
  const f = await shiftFields(req.body || {}), before = { title: s.title, startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), capacity: s.capacity, members: s.members.length };
  Object.assign(s, f);
  need(!s.capacity || s.members.length <= s.capacity, "More people than places.");
  await s.save();
  await A.audit(req, "shift.update", { type: "shift", id: s._id, label: s.title }, before, { title: s.title, startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), capacity: s.capacity, members: s.members.length });
  res.json({ success: true, shift: shiftView(s, req.ems.user._id) });
}));
router.delete("/shifts/:id", A.can("duty.shifts"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such shift.", 404);
  const s = await Shift.findByIdAndDelete(req.params.id); need(s, "No such shift.", 404);
  await A.audit(req, "shift.delete", { type: "shift", id: s._id, label: s.title }, { startsAt: iso(s.startsAt), members: s.members.length });
  res.json({ success: true });
}));
router.post("/shifts/:id/:act(join|leave)", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such shift.", 404);
  const me = req.ems.user._id, join = req.params.act === "join";
  const s = await Shift.findById(req.params.id); need(s, "No such shift.", 404);
  need(s.endsAt > Date.now(), "That shift is over.", 409);
  if (join) {
    need(s.open, "Command staff fill this shift. Ask them to add you.", 403);
    need(req.ems.user.status === "Active", "Only active members can sign up for shifts.", 403);
    const f = { _id: s._id, members: { $ne: me } }; if (s.capacity) f[`members.${s.capacity - 1}`] = { $exists: false };
    const r = await Shift.updateOne(f, { $push: { members: me } });
    need(r.modifiedCount || s.members.some((m) => String(m) === String(me)), "That shift is full.", 409);
  } else await Shift.updateOne({ _id: s._id }, { $pull: { members: me } });
  const fresh = await Shift.findById(s._id).populate("members", "fullName callSign").lean();
  res.json({ success: true, shift: shiftView(fresh, me) });
}));

/* ---------- command dashboard numbers (all real, nothing estimated) ---------- */
router.get("/stats/command", wrap(async (req, res) => {
  need(A.has(req, "duty.view") || A.has(req, "personnel.view"), "You don't have permission to see that.", 403);
  const { tz } = await ctx(), now = new Date(), week = T.startOfWeek(now, tz), day0 = T.addDays(T.startOfDay(now, tz), -13, tz);
  const [members, ranks, slots] = await Promise.all([User.find({ archived: false }).lean(), Rank.find().sort({ order: 1 }).lean(), Slot.find().lean()]);
  const byStatus = {}; for (const u of members) byStatus[u.status] = (byStatus[u.status] || 0) + 1;
  const out = {
    success: true, timezone: tz, members: { total: members.length, byStatus, joined30: members.filter((u) => u.joinedAt && now - u.joinedAt <= 30 * 864e5).length },
    ranks: ranks.map((r) => ({ ...V.rankView(r), members: members.filter((u) => String(u.rank) === String(r._id) && !["Terminated"].includes(u.status)).length, slots: slots.filter((s) => String(s.rank) === String(r._id)).length, filled: slots.filter((s) => String(s.rank) === String(r._id) && s.member).length })),
    slots: { total: slots.length, filled: slots.filter((s) => s.member).length },
  };
  if (A.has(req, "duty.view")) {
    const from = week < day0 ? week : day0;
    const [list, hours] = await Promise.all([Duty.find({ void: false, open: true }).lean(), E.intervals({ from, now })]);
    const active = members.filter((u) => u.status === "Active");
    const byRank = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
    const weekBy = {}; for (const d of hours) weekBy[d.user] = (weekBy[d.user] || 0) + secs(d, week, now, now);
    out.duty = {
      onDuty: list.filter((d) => d.open).length, weekSeconds: Math.round(Object.values(weekBy).reduce((a, b) => a + b, 0)), weekFrom: iso(week),
      below: active.filter((u) => { const r = byRank[String(u.rank)]; return r && r.minWeeklyHours && (weekBy[u._id] || 0) < r.minWeeklyHours * 3600; }).length,
      withMinimum: active.filter((u) => (byRank[String(u.rank)] || {}).minWeeklyHours).length,
      daily: daily(hours, 14, tz, now),
      top: Object.entries(weekBy).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, s]) => { const u = members.find((m) => String(m._id) === String(id)); return u ? { id: String(u._id), fullName: u.fullName, callSign: u.callSign || "", seconds: Math.round(s) } : null; }).filter(Boolean),
    };
  }
  res.json(out);
}));

module.exports = router;
module.exports.csv = csv;
module.exports.sendCsv = sendCsv;
