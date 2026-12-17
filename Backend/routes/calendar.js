// Academic calendar (/api/calendar): holidays, exam periods and events.
//   Anyone signed in: GET /?from=YYYY-MM-DD&to=YYYY-MM-DD  (default: 30 days back to a year ahead)
//   Admin: POST / · PUT /:id · DELETE /:id  (audited)
const express = require("express");
const router = express.Router();
const CalendarEntry = require("../models/CalendarEntry");
const AcademicTerm = require("../models/AcademicTerm");
const { record } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");
const { dayOf, fmt } = require("../lib/calendar");

const KINDS = CalendarEntry.schema.path("kind").enumValues, OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s) { super(m); this.status = s || 400; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  console.error("calendar:", e.message); res.status(500).json({ success: false, message: "Something went wrong. Try again." });
});

router.get("/", protect, wrap(async (req, res) => {
  const today = require("../lib/clock").today();
  const from = dayOf(req.query.from) || new Date(today.getTime() - 30 * 864e5), to = dayOf(req.query.to) || new Date(today.getTime() + 366 * 864e5);
  need(to >= from && to - from <= 800 * 864e5, "Choose a range of up to two years.");
  const [items, term] = await Promise.all([
    CalendarEntry.find({ startDate: { $lte: to }, endDate: { $gte: from } }).select("-by").sort({ startDate: 1 }).lean(),
    AcademicTerm.findOne({ isCurrent: true }).select("name startDate endDate").lean(),
  ]);
  res.json({ success: true, items, term, kinds: KINDS });
}));

function clean(b) {
  const title = String(b.title || "").trim(), kind = KINDS.includes(b.kind) ? b.kind : null;
  const s = dayOf(b.startDate), e = dayOf(b.endDate || b.startDate);
  need(title, "Give the entry a name, e.g. Diwali.");
  need(title.length <= 80, "Keep the name under 80 characters.");
  need(kind, "Choose what kind of day it is.");
  need(s && e, "Choose the dates.");
  need(e >= s, "The last day can't be before the first.");
  need((e - s) / 864e5 <= 120, "One entry can cover at most 120 days.");
  return { title, kind, startDate: s, endDate: e, noClasses: b.noClasses === undefined ? kind !== "Event" : !!b.noClasses, note: String(b.note || "").trim().slice(0, 300) };
}
const span = (x) => fmt(x.startDate) + (+x.endDate !== +x.startDate ? " – " + fmt(x.endDate) : "");

router.post("/", protect, authorize("admin"), wrap(async (req, res) => {
  const data = clean(req.body);
  need(!(await CalendarEntry.exists({ title: data.title, startDate: data.startDate })), "That entry is already in the calendar.", 409);
  const item = await CalendarEntry.create({ ...data, by: req.user.id });
  await record(req, { action: "calendar.add", entity: "CalendarEntry", entityId: item._id, summary: `Added ${data.kind.toLowerCase()} “${data.title}”, ${span(data)}${data.noClasses ? " (no classes)" : ""}` });
  res.status(201).json({ success: true, item });
}));

router.put("/:id", protect, authorize("admin"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "Entry not found.", 404);
  const data = clean(req.body);
  const item = await CalendarEntry.findByIdAndUpdate(req.params.id, data, { new: true });
  need(item, "Entry not found.", 404);
  await record(req, { action: "calendar.edit", entity: "CalendarEntry", entityId: item._id, summary: `Changed “${data.title}” to ${span(data)}${data.noClasses ? " (no classes)" : ""}` });
  res.json({ success: true, item });
}));

router.delete("/:id", protect, authorize("admin"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "Entry not found.", 404);
  const item = await CalendarEntry.findByIdAndDelete(req.params.id);
  need(item, "Entry not found.", 404);
  await record(req, { action: "calendar.delete", entity: "CalendarEntry", entityId: item._id, summary: `Removed “${item.title}”, ${span(item)}` });
  res.json({ success: true });
}));

module.exports = router;
