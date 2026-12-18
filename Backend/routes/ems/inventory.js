// EMS inventory and fleet maintenance (master plan Phase 10).
// inventory.view: see stock and record what you used · inventory.manage: items, stock in, counts (adjust),
// categories, fleet maintenance. Every change is a transaction with who, when, why and the quantity after it.
// When an item reaches its minimum, holders of inventory.manage get one alert (and the Discord "inventory" channel)
// until it's restocked above the minimum.
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);

const itemSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  category: { type: String, default: "General", maxlength: 40 },
  unit: { type: String, default: "each", maxlength: 20 },
  sku: { type: String, default: "", maxlength: 30 },
  location: { type: String, default: "", maxlength: 60 }, // "Pillbox store", "AMB-01" …
  quantity: { type: Number, default: 0, min: 0 },
  minQty: { type: Number, default: 0, min: 0 },
  lowAlerted: { type: Boolean, default: false },
  notes: { type: String, default: "", maxlength: 500 },
  archived: { type: Boolean, default: false },
}, { timestamps: true, collection: "emsInventory" });
itemSchema.index({ name: 1, location: 1 }, { unique: true });
const Item = mongoose.models.EmsInventoryItem || mongoose.model("EmsInventoryItem", itemSchema);

const txSchema = new Schema({
  item: { type: ID, ref: "EmsInventoryItem", required: true, index: true }, itemName: String,
  kind: { type: String, enum: ["In", "Out", "Count"], required: true },
  qty: { type: Number, required: true }, // + in, − out, the difference for a count
  after: { type: Number, required: true },
  reason: { type: String, default: "", maxlength: 200 },
  call: { type: ID, ref: "EmsCall", default: null },
  by: { type: ID, ref: "EmsUser" }, byName: String,
  at: { type: Date, default: Date.now, index: true },
}, { collection: "emsInventoryTx", versionKey: false });
const Tx = mongoose.models.EmsInventoryTx || mongoose.model("EmsInventoryTx", txSchema);

const maintSchema = new Schema({
  asset: { type: ID, ref: "EmsAsset", required: true, index: true },
  kind: { type: String, enum: ["Service", "Repair", "Inspection", "Cleaning", "Other"], default: "Service" },
  title: { type: String, required: true, maxlength: 100 },
  dueAt: { type: Date, default: null },
  doneAt: { type: Date, default: null },
  notes: { type: String, default: "", maxlength: 1000 },
  byName: String, doneByName: String,
}, { timestamps: true, collection: "emsMaintenance" });
const Maint = mongoose.models.EmsMaintenance || mongoose.model("EmsMaintenance", maintSchema);
require("../../lib/ems/registry").add(Item, Tx, Maint);

const DEF_CATS = ["Airway", "Breathing", "Circulation", "Medication", "Trauma", "Immobilisation", "PPE", "Diagnostics", "General"];
const cats = (s) => { const c = ((s.phases || {}).inventory || {}).categories; return Array.isArray(c) && c.length ? c : DEF_CATS; };
const iview = (i) => ({ id: String(i._id), name: i.name, category: i.category, unit: i.unit, sku: i.sku, location: i.location, quantity: i.quantity, minQty: i.minQty, low: i.quantity <= i.minQty && i.minQty > 0, out: i.quantity === 0, notes: i.notes, archived: i.archived, updatedAt: iso(i.updatedAt) });

async function lowCheck(item) {
  if (item.minQty > 0 && item.quantity <= item.minQty && !item.lowAlerted) {
    item.lowAlerted = true; await item.save();
    const who = await N.holders("inventory.manage");
    require("../../lib/ems/automation").safeEmit("stock.low", { item: item.name, quantity: item.quantity, minimum: item.minQty, location: item.location || "" });
    await N.safe(N.notify(who, { kind: "inventory", title: `Low stock: ${item.name}`, body: `${item.quantity} ${item.unit} left${item.location ? " at " + item.location : ""} (minimum ${item.minQty}).`, link: "/ems/inventory" }));
    await N.safe(require("../../lib/ems/discord").notifyKind("inventory", { title: `Low stock: ${item.name}`, body: `${item.quantity} ${item.unit} left${item.location ? " at " + item.location : ""}. Minimum ${item.minQty}.`, color: 0xf59e0b, link: "/ems/inventory" }, {}));
  } else if (item.lowAlerted && item.quantity > item.minQty) { item.lowAlerted = false; await item.save(); }
}

router.get("/inventory", A.can("inventory.view"), wrap(async (req, res) => {
  const f = { archived: req.query.archived === "1" };
  if (req.query.category) f.category = String(req.query.category);
  if (req.query.low === "1") f.$expr = { $and: [{ $gt: ["$minQty", 0] }, { $lte: ["$quantity", "$minQty"] }] };
  const items = await Item.find(f).sort({ category: 1, name: 1 }).lean();
  res.json({ success: true, items: items.map(iview), categories: cats(await A.settings()), canManage: A.has(req, "inventory.manage"), low: items.filter((i) => i.minQty > 0 && i.quantity <= i.minQty).length });
}));
function ifields(b, categories) {
  const o = {};
  if (b.name !== undefined) { o.name = str(b.name, 80); need(o.name.length >= 2, "Give the item a name."); }
  if (b.category !== undefined) { need(categories.includes(b.category), "Pick a category."); o.category = b.category; }
  for (const [k, n] of [["unit", 20], ["sku", 30], ["location", 60], ["notes", 500]]) if (b[k] !== undefined) o[k] = str(b[k], n);
  if (b.minQty !== undefined) { const v = Number(b.minQty); need(Number.isInteger(v) && v >= 0 && v <= 1e6, "Minimum: a whole number."); o.minQty = v; }
  if (b.archived !== undefined) o.archived = !!b.archived;
  return o;
}
router.post("/inventory", A.can("inventory.manage"), wrap(async (req, res) => {
  const b = req.body || {}, o = ifields(b, cats(await A.settings())); need(o.name, "Give the item a name.");
  const q = Number(b.quantity || 0); need(Number.isInteger(q) && q >= 0 && q <= 1e6, "Starting quantity: a whole number.");
  need(!(await Item.exists({ name: o.name, location: o.location || "" })), "That item already exists at that location.", 409);
  const i = await Item.create({ ...o, quantity: q });
  if (q) await Tx.create({ item: i._id, itemName: i.name, kind: "In", qty: q, after: q, reason: "Starting stock", by: req.ems.user._id, byName: req.ems.user.fullName });
  await lowCheck(i);
  await A.audit(req, "inventory.create", { type: "inventory", id: i._id, label: i.name }, undefined, { quantity: q, minQty: i.minQty });
  res.status(201).json({ success: true, item: iview(i) });
}));
router.put("/inventory/:id", A.can("inventory.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such item.", 404);
  const i = await Item.findById(req.params.id); need(i, "No such item.", 404);
  const o = ifields(req.body || {}, cats(await A.settings())); need(Object.keys(o).length, "Nothing to change.");
  Object.assign(i, o); await i.save(); await lowCheck(i);
  await A.audit(req, "inventory.edit", { type: "inventory", id: i._id, label: i.name }, undefined, o);
  res.json({ success: true, item: iview(i) });
}));
// stock movement: Out (anyone with inventory.view: what they used), In and Count (inventory.manage)
router.post("/inventory/:id/move", A.can("inventory.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such item.", 404);
  const b = req.body || {}, kind = String(b.kind || ""), qty = Number(b.qty);
  need(["In", "Out", "Count"].includes(kind), "Pick in, out or count.");
  if (kind !== "Out") need(A.has(req, "inventory.manage"), "Only stock managers can add stock or record a count.", 403);
  need(Number.isInteger(qty) && qty >= (kind === "Count" ? 0 : 1) && qty <= 1e6, kind === "Count" ? "Count: a whole number, 0 or more." : "Quantity: a whole number, 1 or more.");
  const reason = str(b.reason, 200); if (kind === "Count") need(reason.length >= 3, "Say why the count differs (or 'monthly count').");
  let call = null; if (b.call) { const { Call } = require("../../models/ems/dispatch"); const n = parseInt(String(b.call).replace(/\D/g, ""), 10); const c = await Call.findOne({ number: n }).select("_id").lean(); need(c, "No such call."); call = c._id; }
  // atomic: an "Out" never takes the quantity below zero, even with two medics at once
  let i;
  if (kind === "Out") { i = await Item.findOneAndUpdate({ _id: req.params.id, archived: false, quantity: { $gte: qty } }, { $inc: { quantity: -qty } }, { new: true }); if (!i) { const cur = await Item.findById(req.params.id).lean(); need(cur, "No such item.", 404); need(false, `Only ${cur.quantity} ${cur.unit} in stock.`, 409); } }
  else if (kind === "In") { i = await Item.findOneAndUpdate({ _id: req.params.id, archived: false }, { $inc: { quantity: qty } }, { new: true }); need(i, "No such item.", 404); }
  else { const cur = await Item.findById(req.params.id); need(cur && !cur.archived, "No such item.", 404); const diff = qty - cur.quantity; cur.quantity = qty; await cur.save(); i = cur; i._diff = diff; }
  const t = await Tx.create({ item: i._id, itemName: i.name, kind, qty: kind === "In" ? qty : kind === "Out" ? -qty : i._diff, after: i.quantity, reason, call, by: req.ems.user._id, byName: req.ems.user.fullName });
  await lowCheck(i);
  if (kind === "Count" || qty >= 50) await A.audit(req, "inventory." + kind.toLowerCase(), { type: "inventory", id: i._id, label: i.name }, undefined, { qty: t.qty, after: t.after }, reason);
  res.json({ success: true, item: iview(i) });
}));
router.get("/inventory/:id/history", A.can("inventory.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such item.", 404);
  const list = await Tx.find({ item: req.params.id }).sort({ at: -1 }).limit(200).lean();
  res.json({ success: true, items: list.map((t) => ({ at: iso(t.at), kind: t.kind, qty: t.qty, after: t.after, reason: t.reason, byName: t.byName })) });
}));
router.get("/inventory/usage", A.can("inventory.manage"), wrap(async (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  const rows = await Tx.aggregate([{ $match: { kind: "Out", at: { $gte: new Date(Date.now() - days * 864e5) } } }, { $group: { _id: "$item", name: { $first: "$itemName" }, used: { $sum: { $multiply: ["$qty", -1] } }, times: { $sum: 1 } } }, { $sort: { used: -1 } }, { $limit: 50 }]);
  res.json({ success: true, days, items: rows.map((r) => ({ id: String(r._id), name: r.name, used: r.used, times: r.times })) });
}));
router.put("/inventory-settings", A.can("inventory.manage"), wrap(async (req, res) => {
  const b = req.body || {}, list = [...new Set((Array.isArray(b.categories) ? b.categories : String(b.categories || "").split(",")).map((x) => str(x, 40)).filter(Boolean))].slice(0, 40);
  need(list.length >= 1, "Keep at least one category.");
  const used = await Item.distinct("category", { archived: false }); const gone = used.filter((c) => !list.includes(c));
  need(!gone.length, `Items still use: ${gone.join(", ")}. Move them first.`, 409);
  const version = await CFG.save(req, { "phases.inventory.categories": list }, "inventory", str(b.reason, 300));
  res.json({ success: true, categories: list, version });
}));

/* ---------- fleet maintenance ---------- */
const mview = (m, a) => ({ id: String(m._id), asset: a ? { id: String(a._id), code: a.code, name: a.name || a.type } : String(m.asset), kind: m.kind, title: m.title, dueAt: iso(m.dueAt), doneAt: iso(m.doneAt), notes: m.notes, byName: m.byName, doneByName: m.doneByName || "", overdue: !m.doneAt && m.dueAt && m.dueAt < new Date() });
router.get("/inventory/maintenance", A.can("assets.view"), wrap(async (req, res) => {
  const { Asset } = require("../../models/ems/records");
  const f = req.query.asset && OID.test(String(req.query.asset)) ? { asset: req.query.asset } : req.query.all === "1" ? {} : { doneAt: null };
  const list = await Maint.find(f).sort({ doneAt: 1, dueAt: 1 }).limit(300).lean();
  const assets = Object.fromEntries((await Asset.find({ _id: { $in: list.map((m) => m.asset) } }).lean()).map((a) => [String(a._id), a]));
  res.json({ success: true, items: list.map((m) => mview(m, assets[String(m.asset)])), canManage: A.has(req, "inventory.manage") || A.has(req, "assets.manage") });
}));
const fleetManager = (req) => A.has(req, "inventory.manage") || A.has(req, "assets.manage");
router.post("/inventory/maintenance", wrap(async (req, res) => {
  need(fleetManager(req), "Only fleet managers can plan maintenance.", 403);
  const { Asset } = require("../../models/ems/records"), b = req.body || {};
  need(OID.test(String(b.asset || "")), "Pick a vehicle or piece of equipment."); const a = await Asset.findById(b.asset); need(a, "No such asset.", 404);
  const title = str(b.title, 100); need(title.length >= 3, "Say what needs doing.");
  let dueAt = null; if (b.dueAt) { dueAt = new Date(b.dueAt); need(!isNaN(dueAt), "Pick a due date."); }
  const m = await Maint.create({ asset: a._id, kind: ["Service", "Repair", "Inspection", "Cleaning", "Other"].includes(b.kind) ? b.kind : "Service", title, dueAt, notes: str(b.notes, 1000), byName: req.ems.user.fullName });
  await A.audit(req, "fleet.maintenance-plan", { type: "asset", id: a._id, label: a.code }, undefined, { title, dueAt });
  res.status(201).json({ success: true, item: mview(m, a) });
}));
router.post("/inventory/maintenance/:id/done", wrap(async (req, res) => {
  need(fleetManager(req), "Only fleet managers can sign off maintenance.", 403);
  need(OID.test(req.params.id), "No such job.", 404);
  const m = await Maint.findById(req.params.id); need(m, "No such job.", 404); need(!m.doneAt, "Already done.", 409);
  m.doneAt = new Date(); m.doneByName = req.ems.user.fullName; if ((req.body || {}).notes) m.notes = str(req.body.notes, 1000); await m.save();
  const { Asset } = require("../../models/ems/records"), a = await Asset.findById(m.asset);
  if (a && (req.body || {}).backInService && a.status === "Maintenance") { a.history.push({ at: new Date(), byName: req.ems.user.fullName, from: a.status, to: "In Service", note: "Maintenance done: " + m.title }); a.status = "In Service"; await a.save(); }
  await A.audit(req, "fleet.maintenance-done", { type: "asset", id: m.asset, label: a ? a.code : "" }, undefined, { title: m.title });
  res.json({ success: true, item: mview(m, a) });
}));

module.exports = router;
module.exports.Item = Item;
module.exports.Tx = Tx;
module.exports.Maint = Maint;
