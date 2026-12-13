// Truth or Dare admin API. Everything here needs the portal's admin sign-in; the game itself runs over a socket (lib/truthOrDare.js).
const express = require("express");
const { protect, authorize } = require("../middleware/auth");
const { record } = require("../lib/audit");
const { LEVELS, CATEGORIES, Question, Dare, Session, Player, Consent, Pack, Report } = require("../models/TruthDare");
const { admin } = require("../lib/truthOrDare");

const router = express.Router();
const ID = /^[a-f0-9]{24}$/, M = (k) => (admin.checkKind(k) === "truth" ? Question : Dare);
const log = (req, action, summary) => record(req, { action, entity: "TruthOrDare", summary });
const show = (kind) => (c) => ({ id: c._id, kind, text: c.text, level: c.level, category: c.category, seats: c.seats || "any", on: c.on });
const SEATS = ["any", "duo", "group"];
function read(b, kind) { admin.need(CATEGORIES.includes(b.category), "Choose a category."); const text = admin.checkText(b.text, b.level === "extreme" ? "extreme" : kind); return { text, key: admin.keyOf(text), level: admin.checkLevel(b.level), category: b.category, seats: SEATS.includes(b.seats) ? b.seats : "any", on: b.on !== false }; }

router.use(protect, authorize("admin"), async (req, res, next) => { res.set("Cache-Control", "no-store"); await admin.ready(); next(); });
const wrap = (f) => async (req, res, next) => { try { res.json({ success: true, ...(await f(req)) }); } catch (e) { if (e instanceof admin.Oops) return res.status(400).json({ success: false, message: e.message }); if (e.code === 11000) return res.status(409).json({ success: false, message: "That card already exists." }); next(e); } };
const id = (req) => { admin.need(ID.test(req.params.id), "That's gone already."); return req.params.id; };

router.get("/overview", wrap(async () => {
  const rooms = admin.rooms(), byLevel = async (Model) => Object.fromEntries((await Model.aggregate([{ $group: { _id: "$level", all: { $sum: 1 }, on: { $sum: { $cond: ["$on", 1, 0] } } } }])).map((x) => [x._id, { all: x.all, on: x.on }]));
  const [sessions, totals, q, d, reports, consents, packs] = await Promise.all([Session.countDocuments(), Session.aggregate([{ $group: { _id: null, players: { $sum: "$players" }, truths: { $sum: "$truths" }, dares: { $sum: "$dares" }, skips: { $sum: "$skips" } } }]), byLevel(Question), byLevel(Dare), Report.countDocuments({ status: "open" }), Consent.countDocuments(), Pack.countDocuments()]);
  return { sessions, players: await Player.countDocuments(), totals: totals[0] || {}, questions: q, dares: d, reports, consents, packs, rooms: rooms.length, playing: rooms.filter((r) => !["lobby", "ended"].includes(r.phase)).length, online: rooms.reduce((a, r) => a + r.players.filter((p) => p.on).length, 0) };
}));
router.get("/rooms", wrap(async () => ({ rooms: admin.rooms() })));
router.delete("/rooms/:code", wrap(async (req) => { admin.close(req.params.code); await log(req, "close-room", `closed Truth or Dare room ${req.params.code}`); return {}; }));
router.delete("/rooms/:code/players/:player", wrap(async (req) => { admin.removePlayer(req.params.code, req.params.player); await log(req, "remove-player", `removed a player from Truth or Dare room ${req.params.code}`); return {}; }));

router.get("/cards", wrap(async () => { const [q, d] = await Promise.all([Question.find().sort({ createdAt: -1, _id: 1 }).lean(), Dare.find().sort({ createdAt: -1, _id: 1 }).lean()]); return { cards: [...q.map(show("truth")), ...d.map(show("dare"))], levels: LEVELS, categories: CATEGORIES }; }));
router.post("/cards/import", wrap(async (req) => { // a pack of cards; the good ones go in and the rest are explained
  const list = req.body.cards; admin.need(Array.isArray(list) && list.length && list.length <= 1000, "Choose a file with 1 to 1,000 cards."); let added = 0, already = 0; const bad = [], ops = { truth: [], dare: [] };
  list.forEach((b, i) => { try { const c = b && typeof b === "object" ? b : {}; ops[admin.checkKind(String(c.kind || "").toLowerCase())].push(read({ text: c.text, on: c.on, seats: c.seats, level: String(c.level || "").toLowerCase(), category: String(c.category || "bold").toLowerCase() }, String(c.kind).toLowerCase())); } catch (e) { if (!(e instanceof admin.Oops)) throw e; bad.push({ row: i + 1, why: e.message }); } });
  for (const k of ["truth", "dare"]) if (ops[k].length) { const r = await M(k).bulkWrite(ops[k].map((c) => ({ updateOne: { filter: { key: c.key }, update: { $setOnInsert: c }, upsert: true } })), { ordered: false }); added += r.upsertedCount; already += ops[k].length - r.upsertedCount; }
  await admin.loadCards(); await log(req, "import", `imported ${added} Truth or Dare cards`); return { added, already, bad: bad.slice(0, 50), badCount: bad.length };
}));
router.post("/cards/:kind", wrap(async (req) => { const c = await M(req.params.kind).create(read(req.body, req.params.kind)); await admin.loadCards(); await log(req, "create", `added a ${c.level} ${req.params.kind}`); return { card: show(req.params.kind)(c) }; }));
router.patch("/cards/:kind/:id", wrap(async (req) => { const m = M(req.params.kind), c = await m.findById(id(req)); admin.need(c, "That card is gone."); Object.assign(c, Object.keys(req.body).length === 1 && typeof req.body.on === "boolean" ? { on: req.body.on } : read({ ...show(req.params.kind)(c), ...req.body }, req.params.kind)); await c.save(); await admin.loadCards(); await log(req, "update", `changed a ${c.level} ${req.params.kind}`); return { card: show(req.params.kind)(c) }; }));
router.delete("/cards/:kind/:id", wrap(async (req) => { await M(req.params.kind).deleteOne({ _id: id(req) }); await admin.loadCards(); await log(req, "delete", `deleted a ${req.params.kind}`); return {}; }));

router.get("/settings", wrap(async () => ({ settings: admin.settings, categories: CATEGORIES, levels: LEVELS })));
router.put("/settings", wrap(async (req) => { const s = await admin.saveSettings(req.body); await log(req, "settings", "changed the Truth or Dare settings"); return { settings: s }; }));

router.get("/reports", wrap(async () => ({ reports: await Report.find().sort({ status: -1, at: -1 }).limit(200).lean() })));
router.patch("/reports/:id", wrap(async (req) => { // keep it, or switch off the card or pack it came from
  const r = await Report.findById(id(req)); admin.need(r, "That report is gone."); let off = false;
  if (req.body.off === true) { if (r.card && ID.test(r.card)) { off = (await M(r.kind).updateOne({ _id: r.card }, { on: false })).matchedCount > 0; await admin.loadCards(); } else if (r.pack) off = (await Pack.updateOne({ code: r.pack }, { on: false })).matchedCount > 0; }
  r.status = "closed"; await r.save(); await log(req, "report", `closed a Truth or Dare report${off ? " and switched the card off" : ""}`); return { off };
}));
router.get("/packs", wrap(async () => ({ packs: (await Pack.find().sort({ updatedAt: -1 }).limit(200).lean()).map((p) => ({ code: p.code, name: p.name, on: p.on, cards: p.cards.map((c) => ({ kind: c.kind, level: c.level, text: c.text })) })) })));
router.patch("/packs/:code", wrap(async (req) => { const r = await Pack.updateOne({ code: req.params.code }, { on: req.body.on === true }); admin.need(r.matchedCount, "That pack is gone."); await log(req, "pack", `switched pack ${req.params.code} ${req.body.on === true ? "on" : "off"}`); return {}; }));

module.exports = router;
