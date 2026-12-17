// EMS calendar: meetings, training sessions and events (cal.manage), with RSVPs and attendance, shown together
// with shifts and leave. Times are stored in UTC and shown in the hospital's timezone.
const express = require("express");
const router = express.Router();
const { User, Rank } = require("../../models/ems/core");
const { Shift, Department } = require("../../models/ems/ops");
const { Event, Leave } = require("../../models/ems/hr");
const DC = require("../../lib/ems/discord");
const A = require("../../lib/ems/auth");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);

const visible = (req) => {
  const u = req.ems.user;
  if (A.has(req, "cal.manage") || u.isDirector) return {};
  return { $and: [{ $or: [{ ranks: { $size: 0 } }, { ranks: u.rank }] }, { $or: [{ department: null }, { department: u.department || null }] }] };
};
const view = (e, me, names) => {
  const mine = (e.rsvps || []).find((r) => String(r.user) === String(me));
  const c = { yes: 0, no: 0, maybe: 0 }; (e.rsvps || []).forEach((r) => c[r.answer]++);
  return {
    id: String(e._id), type: "event", title: e.title, kind: e.kind, startsAt: iso(e.startsAt), endsAt: iso(e.endsAt), location: e.location, description: e.description,
    ranks: (e.ranks || []).map(String), department: e.department ? String(e.department) : null, required: e.required, cancelled: e.cancelled,
    rsvp: mine ? mine.answer : "", counts: c, attended: (e.attended || []).length, iAttended: (e.attended || []).some((x) => String(x) === String(me)),
    ...(names ? { rsvps: (e.rsvps || []).map((r) => ({ user: String(r.user), name: names[String(r.user)] || "?", answer: r.answer })), attendedIds: (e.attended || []).map(String) } : {}),
  };
};
function fields(b, partial) {
  const f = {};
  if (!partial || b.title !== undefined) { f.title = str(b.title, 120); need(f.title.length >= 3, "Give it a title."); }
  if (b.kind !== undefined) { need(["Meeting", "Training", "Event", "Other"].includes(b.kind), "Pick a type."); f.kind = b.kind; }
  if (!partial || b.startsAt !== undefined || b.endsAt !== undefined) {
    const s = new Date(b.startsAt), e = new Date(b.endsAt);
    need(!isNaN(s) && !isNaN(e), "Pick when it starts and ends."); need(e > s, "It has to end after it starts."); need(e - s <= 24 * 3600e3, "Events can be at most 24 hours.");
    f.startsAt = s; f.endsAt = e;
  }
  if (b.location !== undefined) f.location = str(b.location, 120);
  if (b.description !== undefined) f.description = str(b.description, 3000);
  if (b.required !== undefined) f.required = !!b.required;
  if (b.ranks !== undefined) { const r = (Array.isArray(b.ranks) ? b.ranks : []).map(String); need(r.every((x) => OID.test(x)), "Pick ranks."); f.ranks = r; }
  if (b.department !== undefined) { need(!b.department || OID.test(String(b.department)), "Pick a department."); f.department = b.department || null; }
  return f;
}

router.get("/calendar", wrap(async (req, res) => {
  const from = new Date(req.query.from), to = new Date(req.query.to);
  need(!isNaN(from) && !isNaN(to) && to > from && to - from <= 62 * 864e5, "Pick a range of up to 62 days.");
  const me = req.ems.user._id, staff = A.has(req, "hr.leave") || A.has(req, "personnel.view");
  const [events, shifts, leaves] = await Promise.all([
    Event.find({ ...visible(req), startsAt: { $lt: to }, endsAt: { $gt: from } }).sort({ startsAt: 1 }).lean(),
    Shift.find({ startsAt: { $lt: to }, endsAt: { $gt: from } }).sort({ startsAt: 1 }).lean(),
    Leave.find({ status: { $in: ["Approved", "Pending"] }, ...(staff ? {} : { user: me }) }).populate("user", "fullName").lean(),
  ]);
  const tz = (await A.settings()).timezone || "Asia/Kolkata", T = require("../../lib/ems/time");
  const fk = T.dayKey(from, tz), tk = T.dayKey(new Date(to - 1), tz);
  res.json({
    success: true, canManage: A.has(req, "cal.manage"),
    items: [
      ...events.map((e) => view(e, me)),
      ...shifts.map((s) => ({ id: String(s._id), type: "shift", title: s.title, startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), going: (s.members || []).some((m) => String(m) === String(me)), places: s.capacity, taken: (s.members || []).length })),
      ...leaves.filter((l) => l.from <= tk && l.to >= fk).map((l) => ({ id: String(l._id), type: "leave", title: (String(l.user._id) === String(me) ? "Your leave" : l.user.fullName + " on leave") + (l.status === "Pending" ? " (pending)" : ""), from: l.from, to: l.to, status: l.status })),
    ],
  });
}));
router.get("/events/upcoming", wrap(async (req, res) => {
  const list = await Event.find({ ...visible(req), cancelled: false, endsAt: { $gt: new Date() } }).sort({ startsAt: 1 }).limit(5).lean();
  res.json({ success: true, items: list.map((e) => view(e, req.ems.user._id)) });
}));
const load = async (req, id) => {
  need(OID.test(String(id)), "No such event.", 404);
  const e = await Event.findOne({ _id: id, ...visible(req) }); need(e, "No such event.", 404); return e;
};
router.get("/events/:id", wrap(async (req, res) => {
  const e = await load(req, req.params.id), manage = A.has(req, "cal.manage");
  let names = null;
  if (manage) names = Object.fromEntries((await User.find({ _id: { $in: (e.rsvps || []).map((r) => r.user) } }).select("fullName").lean()).map((u) => [String(u._id), u.fullName]));
  const out = { success: true, event: view(e, req.ems.user._id, names) };
  if (manage) { // who it's for, to take attendance
    const f = { archived: false, status: { $in: ["Active", "Inactive", "On Leave"] } };
    if (e.ranks.length) f.rank = { $in: e.ranks };
    if (e.department) f.department = e.department;
    out.audience = (await User.find(f).select("fullName emsId callSign").sort({ fullName: 1 }).limit(400).lean()).map((u) => ({ id: String(u._id), fullName: u.fullName, callSign: u.callSign || "" }));
  }
  res.json(out);
}));
router.post("/events", A.can("cal.manage"), wrap(async (req, res) => {
  const f = fields(req.body || {});
  if (f.ranks && f.ranks.length) need((await Rank.countDocuments({ _id: { $in: f.ranks } })) === f.ranks.length, "Pick ranks.");
  if (f.department) need(await Department.exists({ _id: f.department }), "Pick a department.");
  const e = await Event.create({ ...f, createdBy: req.ems.user._id });
  await A.audit(req, "event.create", { type: "event", id: e._id, label: e.title }, undefined, { startsAt: iso(e.startsAt), kind: e.kind });
  if (e.endsAt > new Date()) DC.notifyKind("event", { title: `📅 ${e.kind}: ${e.title}`, body: `<t:${Math.floor(new Date(e.startsAt).getTime() / 1000)}:F>` + (e.location ? ` · ${e.location}` : ""), link: "/ems/calendar" }, { ranks: e.ranks, department: e.department }, req).catch(() => {});
  if (e.endsAt > new Date()) await N.safe(N.audience({ ranks: e.ranks, department: e.department }).then((ids) => N.notify(ids.filter((x) => String(x) !== String(req.ems.user._id)), { kind: "event", title: `${e.kind}: ${e.title}` + (e.required ? " (required)" : ""), body: e.location, link: "/ems/calendar/" + e._id })));
  res.status(201).json({ success: true, event: view(e, req.ems.user._id) });
}));
router.put("/events/:id", A.can("cal.manage"), wrap(async (req, res) => {
  const e = await load(req, req.params.id), f = fields(req.body || {}, true), before = view(e);
  Object.assign(e, f); await e.save();
  await A.audit(req, "event.update", { type: "event", id: e._id, label: e.title }, before, view(e));
  res.json({ success: true, event: view(e, req.ems.user._id) });
}));
router.post("/events/:id/cancel", A.can("cal.manage"), wrap(async (req, res) => {
  const e = await load(req, req.params.id); need(!e.cancelled, "Already cancelled.", 409);
  const note = str((req.body || {}).note, 300);
  e.cancelled = true; await e.save();
  await A.audit(req, "event.cancel", { type: "event", id: e._id, label: e.title }, undefined, undefined, note);
  await N.safe(N.notify((e.rsvps || []).filter((r) => r.answer !== "no").map((r) => r.user), { kind: "event", title: `Cancelled: ${e.title}`, body: note, link: "/ems/calendar/" + e._id }));
  res.json({ success: true, event: view(e, req.ems.user._id) });
}));
router.post("/events/:id/rsvp", wrap(async (req, res) => {
  const e = await load(req, req.params.id), a = (req.body || {}).answer;
  need(["yes", "no", "maybe"].includes(a), "Going, not going or maybe?");
  need(!e.cancelled, "This event was cancelled.", 409);
  need(e.endsAt > new Date(), "This event is over.", 409);
  e.rsvps = (e.rsvps || []).filter((r) => String(r.user) !== String(req.ems.user._id));
  e.rsvps.push({ user: req.ems.user._id, answer: a, at: new Date() }); await e.save();
  res.json({ success: true, event: view(e, req.ems.user._id) });
}));
router.put("/events/:id/attendance", A.can("cal.manage"), wrap(async (req, res) => {
  const e = await load(req, req.params.id), ids = [...new Set((Array.isArray((req.body || {}).attended) ? req.body.attended : []).map(String))];
  need(ids.every((x) => OID.test(x)), "Pick members.");
  need(e.startsAt <= new Date(), "Attendance is taken once the event has started.", 409);
  const before = e.attended.length; e.attended = ids; await e.save();
  await A.audit(req, "event.attendance", { type: "event", id: e._id, label: e.title }, { attended: before }, { attended: ids.length });
  res.json({ success: true, event: view(e, req.ems.user._id) });
}));

module.exports = router;
