// Event sign-ups. Events are notices with category "Event" (routes/notices.js); this adds registration:
// the poster (or admin) opens sign-ups with an optional capacity and closing day, students register or
// cancel, and staff see the list, mark who attended and download it. Mounted at /api/events.

const express = require("express");
const router = express.Router();
const Notice = require("../models/Notice");
const Reg = require("../models/EventRegistration");
const Student = require("../models/Student");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Events:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const id = (v) => { need(OID.test(String(v || "")), "That event doesn't exist.", 404); return String(v); };
const today = () => require("../lib/clock").today();
const closesOn = (n) => n.regCloses || (n.eventDate ? new Date(n.eventDate.getTime() - 864e5) : null);
const signupOpen = (n, now = new Date()) => n.regOpen && n.eventDate && now < new Date(closesOn(n).getTime() + 864e5);
const forStudents = { audience: { $in: ["all", "student", "public"] } };
const out = (n, extra) => ({
  _id: n._id, title: n.title, content: n.content, eventDate: n.eventDate, venue: n.venue, regOpen: n.regOpen, signupOpen: signupOpen(n),
  regCapacity: n.regCapacity, regCount: n.regCount, regCloses: n.regOpen ? closesOn(n) : null, spotsLeft: n.regCapacity ? Math.max(0, n.regCapacity - n.regCount) : null, ...extra,
});

/* ---------------- students ---------------- */
async function me(req) { const s = await Student.findOne({ user: req.user.id }).lean(); need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404); return s; }

router.get("/", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req);
  const mineRegs = await Reg.find({ student: s._id }).lean(), my = {};
  mineRegs.forEach((r) => (my[r.notice] = r));
  const list = await Notice.find({ category: "Event", ...forStudents, $or: [{ eventDate: { $gte: today() } }, { _id: { $in: mineRegs.map((r) => r.notice) }, eventDate: { $gte: new Date(Date.now() - 60 * 864e5) } }] }).sort({ eventDate: 1 }).limit(100);
  res.json({ success: true, items: list.map((n) => out(n, { mine: my[n._id] ? { status: my[n._id].status, attended: my[n._id].attended } : null, past: n.eventDate < today() })) });
}));

const regLimit = rateLimit({ windowMs: 3600 * 1000, max: 40, key: (req) => "evt:" + req.user.id, message: "Too many tries. Wait a while." });
router.post("/:id/register", protect, authorize("student"), regLimit, wrap(async (req, res) => {
  const s = await me(req), n = await Notice.findOne({ _id: id(req.params.id), category: "Event", ...forStudents });
  need(n, "That event doesn't exist.", 404);
  need(n.regOpen, "This event doesn't take sign-ups.", 409);
  need(signupOpen(n), "Sign-ups for this event have closed.", 409);
  const old = await Reg.findOne({ notice: n._id, student: s._id });
  need(!old || old.status === "Cancelled", "You're already registered.", 409);
  // take a place only if one is left
  const took = await Notice.findOneAndUpdate({ _id: n._id, regOpen: true, $or: [{ regCapacity: 0 }, { $expr: { $lt: ["$regCount", "$regCapacity"] } }] }, { $inc: { regCount: 1 } }, { new: true });
  need(took, "Sorry, this event is full.", 409);
  try {
    if (old) { const r = await Reg.findOneAndUpdate({ _id: old._id, status: "Cancelled" }, { status: "Registered", attended: false }); if (!r) throw new Nope("You're already registered.", 409); }
    else await Reg.create({ notice: n._id, student: s._id });
  } catch (e) {
    await Notice.updateOne({ _id: n._id, regCount: { $gt: 0 } }, { $inc: { regCount: -1 } });
    if (e.code === 11000) throw new Nope("You're already registered.", 409);
    throw e;
  }
  res.status(201).json({ success: true, message: `You're registered for ${n.title}.` });
}));

router.post("/:id/cancel", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req), n = await Notice.findOne({ _id: id(req.params.id), category: "Event" });
  need(n, "That event doesn't exist.", 404);
  need(n.eventDate && n.eventDate >= today(), "The event has already happened.", 409);
  const r = await Reg.findOneAndUpdate({ notice: n._id, student: s._id, status: "Registered" }, { status: "Cancelled" });
  need(r, "You aren't registered for this event.", 409);
  await Notice.updateOne({ _id: n._id, regCount: { $gt: 0 } }, { $inc: { regCount: -1 } });
  res.json({ success: true, message: "Registration cancelled. Your place is free for someone else." });
}));

/* ---------------- staff: the event's poster, or admin ---------------- */
const staff = [protect, authorize("admin", "faculty")];
async function myEvent(req, nid) {
  const n = await Notice.findOne({ _id: id(nid), category: "Event" });
  need(n, "That event doesn't exist.", 404);
  need(req.user.role === "admin" || String(n.postedBy) === String(req.user.id), "Only the person who posted this event, or the admin office, can manage it.", 403);
  return n;
}

router.get("/manage", ...staff, wrap(async (req, res) => {
  const q = { category: "Event", eventDate: { $gte: new Date(Date.now() - 90 * 864e5) } };
  if (req.user.role !== "admin") q.postedBy = req.user.id;
  const list = await Notice.find(q).sort({ eventDate: -1 }).limit(200);
  const att = {}; (await Reg.aggregate([{ $match: { notice: { $in: list.map((n) => n._id) }, status: "Registered", attended: true } }, { $group: { _id: "$notice", n: { $sum: 1 } } }])).forEach((r) => (att[r._id] = r.n));
  res.json({ success: true, items: list.map((n) => out(n, { audience: n.audience, attended: att[n._id] || 0, past: n.eventDate < today() })) });
}));

// POST /manage/:id/registration { open, capacity, closesOn (YYYY-MM-DD or ""), venue }
router.post("/manage/:id/registration", ...staff, wrap(async (req, res) => {
  const n = await myEvent(req, req.params.id), b = req.body || {};
  need(n.eventDate, "Give the event a date first.");
  const cap = b.capacity === "" || b.capacity == null ? 0 : Number(b.capacity);
  need(Number.isInteger(cap) && cap >= 0 && cap <= 100000, "Capacity is a whole number; 0 or empty means no limit.");
  need(!cap || cap >= n.regCount, `${n.regCount} students have already registered, so the capacity can't be less than that.`);
  let closes = null;
  if (b.closesOn) {
    need(/^\d{4}-\d{2}-\d{2}$/.test(String(b.closesOn)), "Choose a real closing day.");
    closes = new Date(b.closesOn + "T00:00:00Z");
    need(!isNaN(closes) && closes <= n.eventDate, "Sign-ups must close on or before the event day.");
  }
  n.regOpen = b.open !== false; n.regCapacity = cap; n.regCloses = closes;
  n.venue = String(b.venue == null ? n.venue : b.venue).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);
  await n.save();
  record(req, { action: "event-registration", entity: "Notice", entityId: n._id, summary: `${n.regOpen ? "Opened" : "Stopped"} sign-ups for ${n.title}${cap ? ` (limit ${cap})` : ""}` });
  res.json({ success: true, message: n.regOpen ? "Sign-ups are open. Students see a Register button." : "Sign-ups stopped. Students already registered stay on the list." });
}));

async function regList(n) {
  const regs = await Reg.find({ notice: n._id, status: "Registered" }).sort({ createdAt: 1 }).lean();
  const sm = {}; (await Student.find({ _id: { $in: regs.map((r) => r.student) } }).populate("course", "name").select("name studentId course semester email phone").lean()).forEach((s) => (sm[s._id] = s));
  return regs.map((r) => { const s = sm[r.student] || {}; return { _id: r._id, attended: r.attended, at: r.createdAt, student: { name: s.name || "Student record removed", studentId: s.studentId, course: s.course && s.course.name, semester: s.semester, email: s.email, phone: s.phone } }; });
}
router.get("/manage/:id/registrations", ...staff, wrap(async (req, res) => {
  const n = await myEvent(req, req.params.id);
  res.json({ success: true, event: out(n), items: await regList(n) });
}));

// POST /manage/:id/attendance { ids: [...registration ids], attended: true|false }
router.post("/manage/:id/attendance", ...staff, wrap(async (req, res) => {
  const n = await myEvent(req, req.params.id), b = req.body || {};
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(String);
  need(ids.length && ids.length <= 5000 && ids.every((x) => OID.test(x)), "Tick the students first.");
  need(n.eventDate <= new Date(), "Attendance can be marked on or after the event day.", 409);
  const r = await Reg.updateMany({ _id: { $in: ids }, notice: n._id, status: "Registered" }, { attended: b.attended !== false });
  record(req, { action: "event-attendance", entity: "Notice", entityId: n._id, summary: `Marked ${r.modifiedCount} ${b.attended !== false ? "present" : "absent"} at ${n.title}` });
  res.json({ success: true, message: `${r.matchedCount} marked ${b.attended !== false ? "attended" : "not attended"}.` });
}));

router.get("/manage/:id/export.csv", ...staff, wrap(async (req, res) => {
  const n = await myEvent(req, req.params.id), items = await regList(n);
  const cell = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [["Student ID", "Name", "Course", "Semester", "E-mail", "Phone", "Registered on", "Attended"]].concat(items.map((r) => [r.student.studentId, r.student.name, r.student.course, r.student.semester, r.student.email, r.student.phone, r.at.toISOString().slice(0, 10), r.attended ? "Yes" : "No"]));
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="registrations-${n.title.replace(/[^\w-]+/g, "_").slice(0, 40)}.csv"`, "Cache-Control": "no-store" });
  res.send("\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n"));
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
