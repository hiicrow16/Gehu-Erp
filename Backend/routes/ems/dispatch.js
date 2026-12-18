// EMS dispatch (master plan Phase 6). Calls come from the website (dispatch.create) or from a registered FiveM
// server through the signed bridge (routes/ems/bridge.js → createCall). Units attach themselves while on PHMC duty,
// or a dispatcher (dispatch.manage) assigns them. Every change goes on the call's timeline and live to open pages.
const express = require("express");
const router = express.Router();
const { User } = require("../../models/ems/core");
const { Duty } = require("../../models/ems/ops");
const { Call, UNIT } = require("../../models/ems/dispatch");
const { next } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const N = require("../../lib/ems/notify");
const live = require("../../lib/ems/live");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);

const DEFAULTS = { types: ["Medical", "Trauma", "Vehicle collision", "Fall", "Overdose", "Cardiac arrest", "Fire assist", "Mass casualty", "Transfer", "Other"], requireDuty: true, notifyPriority: 2 };
const cfgOf = (s) => { const d = ((s.phases || {}).dispatch) || {}; return { types: Array.isArray(d.types) && d.types.length ? d.types : DEFAULTS.types, requireDuty: d.requireDuty !== false, notifyPriority: [1, 2, 3, 4].includes(d.notifyPriority) ? d.notifyPriority : DEFAULTS.notifyPriority }; };
const label = (c) => `CALL-${String(c.number).padStart(4, "0")}`;
const view = (c, full) => ({
  id: String(c._id), number: c.number, ref: label(c), title: c.title, type: c.type, priority: c.priority, location: c.location, postal: c.postal, coords: c.coords || null,
  details: c.details, caller: c.caller, source: c.source, server: c.server, status: c.status, outcome: c.outcome,
  units: (c.units || []).map((u) => ({ id: String(u.user), name: u.name, callSign: u.callSign, status: u.status, at: iso(u.at) })),
  createdAt: iso(c.createdAt), closedAt: iso(c.closedAt), ...(full ? { timeline: (c.timeline || []).map((t) => ({ at: iso(t.at), byName: t.byName, text: t.text })) } : {}),
});
const push = (c, by, text) => c.timeline.push({ at: new Date(), by: by ? by._id : null, byName: by ? by.fullName : "System", text: String(text).slice(0, 300) });
const tell = (c) => live.toAll("dispatch", { id: String(c._id), status: c.status });
const onDuty = (userId) => Duty.exists({ user: userId, open: true, void: { $ne: true } });

function fields(b, types) {
  const out = {};
  out.title = str(b.title, 120); need(out.title.length >= 3, "Say what the call is (at least 3 characters).");
  out.type = types.includes(b.type) ? b.type : types.includes("Other") ? "Other" : types[0];
  const p = Number(b.priority); out.priority = [1, 2, 3, 4].includes(p) ? p : 2;
  out.location = str(b.location, 160); out.postal = str(b.postal, 12); out.details = str(b.details, 2000); out.caller = str(b.caller, 80);
  if (b.coords && typeof b.coords === "object") { const x = Number(b.coords.x), y = Number(b.coords.y), z = Number(b.coords.z || 0); if ([x, y, z].every(Number.isFinite) && Math.abs(x) < 1e5 && Math.abs(y) < 1e5) out.coords = { x, y, z }; }
  return out;
}

// shared by the website and the FiveM bridge
async function createCall(b, { by = null, source = "web", server = "", externalId = "" } = {}) {
  const c = cfgOf(await A.settings());
  if (externalId) { const old = await Call.findOne({ server, externalId }); if (old) return { call: old, duplicate: true }; }
  const f = fields(b, c.types);
  const call = new Call({ ...f, number: await next("call"), source, server, externalId: str(externalId, 60), createdBy: by ? by._id : null });
  push(call, by, source === "fivem" ? `Call received from game server ${server}` : "Call created");
  await call.save();
  tell(call);
  if (call.priority <= c.notifyPriority) {
    const ids = (await Duty.find({ open: true, void: { $ne: true } }).select("user").lean()).map((d) => d.user);
    await N.safe(N.notify(ids, { kind: "dispatch", urgent: call.priority === 1, title: `${label(call)} P${call.priority}: ${call.title}`, body: [call.location, call.postal && "postal " + call.postal].filter(Boolean).join(" · "), link: "/ems/dispatch/" + call._id }));
  }
  await N.safe(require("../../lib/ems/discord").notifyKind("dispatch", { title: `${label(call)} · P${call.priority} · ${call.title}`, body: [call.type, call.location, call.postal && "Postal " + call.postal].filter(Boolean).join(" · "), color: call.priority === 1 ? 0xdc2626 : 0xf59e0b, link: "/ems/dispatch/" + call._id }, {}));
  require("../../lib/ems/automation").safeEmit("call.created", { priority: call.priority, type: call.type, source: call.source, title: call.title, location: call.location, ref: label(call) });
  return { call, duplicate: false };
}

// attach a member as a unit (self or by a dispatcher)
async function attach(call, user, by) {
  need(!["Closed", "Cancelled"].includes(call.status), "This call is closed.", 409);
  need(!call.units.some((u) => String(u.user) === String(user._id)), `${user.fullName} is already on this call.`, 409);
  const c = cfgOf(await A.settings());
  if (c.requireDuty) need(await onDuty(user._id), `${String(by._id) === String(user._id) ? "You're" : user.fullName + " is"} not on PHMC duty. Clock in first.`, 409);
  const busy = await Call.findOne({ _id: { $ne: call._id }, status: "Assigned", units: { $elemMatch: { user: user._id, status: { $ne: "Cleared" } } } }).select("number").lean();
  need(!busy, `${user.fullName} is still on ${busy ? label(busy) : ""}. Clear from it first.`, 409);
  call.units.push({ user: user._id, name: user.fullName, callSign: user.callSign || "", status: "Assigned", at: new Date() });
  if (call.status === "Pending") call.status = "Assigned";
  push(call, by, String(by._id) === String(user._id) ? `${user.fullName} attached` : `${user.fullName} assigned by ${by.fullName}`);
  await call.save(); tell(call);
  if (String(by._id) !== String(user._id)) await N.safe(N.notify(user._id, { kind: "dispatch", urgent: call.priority === 1, title: `Assigned: ${label(call)} ${call.title}`, body: call.location, link: "/ems/dispatch/" + call._id }));
}
async function unitStatus(call, userId, status, by) {
  need(UNIT.includes(status), "Unknown unit status.");
  const u = call.units.find((x) => String(x.user) === String(userId)); need(u, "That member isn't on this call.", 404);
  need(!["Closed", "Cancelled"].includes(call.status), "This call is closed.", 409);
  if (u.status === status) return;
  u.status = status; u.at = new Date();
  push(call, by, `${u.name}${u.callSign ? " (" + u.callSign + ")" : ""}: ${status}`);
  await call.save(); tell(call);
}

const load = async (id) => { need(OID.test(id), "No such call.", 404); const c = await Call.findById(id); need(c, "No such call.", 404); return c; };
const manage = (req) => A.has(req, "dispatch.manage");

router.get("/dispatch/settings", A.can("dispatch.view"), wrap(async (req, res) => res.json({ success: true, settings: cfgOf(await A.settings()), canEdit: A.has(req, "dispatch.manage") })));
router.put("/dispatch/settings", A.can("dispatch.manage"), wrap(async (req, res) => {
  const b = req.body || {}, set = {};
  if (b.types !== undefined) { const t = [...new Set((Array.isArray(b.types) ? b.types : String(b.types).split(",")).map((x) => str(x, 40)).filter(Boolean))].slice(0, 30); need(t.length >= 2, "Keep at least two call types."); set["phases.dispatch.types"] = t; }
  if (b.requireDuty !== undefined) set["phases.dispatch.requireDuty"] = !!b.requireDuty;
  if (b.notifyPriority !== undefined) { const p = Number(b.notifyPriority); need([1, 2, 3, 4].includes(p), "Pick P1 to P4."); set["phases.dispatch.notifyPriority"] = p; }
  need(Object.keys(set).length, "Nothing to change.");
  const version = await CFG.save(req, set, "dispatch", str(b.reason, 300));
  await A.audit(req, "settings.dispatch", { type: "settings", id: "dispatch", label: "Dispatch" }, undefined, set);
  res.json({ success: true, settings: cfgOf(await A.settings(true)), version });
}));

router.get("/dispatch/board", A.can("dispatch.view"), wrap(async (req, res) => {
  const [open, recent, duty] = await Promise.all([
    Call.find({ status: { $in: ["Pending", "Assigned"] } }).sort({ priority: 1, createdAt: 1 }).lean(),
    Call.find({ status: { $in: ["Closed", "Cancelled"] } }).sort({ closedAt: -1 }).limit(15).lean(),
    Duty.find({ open: true, void: { $ne: true } }).select("user start").lean(),
  ]);
  const users = await User.find({ _id: { $in: duty.map((d) => d.user) } }).select("fullName callSign").lean();
  const busy = {}; for (const c of open) for (const u of c.units) if (u.status !== "Cleared") busy[String(u.user)] = { call: String(c._id), ref: label(c), status: u.status };
  res.json({
    success: true, open: open.map((c) => view(c)), recent: recent.map((c) => view(c)),
    units: users.map((u) => ({ id: String(u._id), name: u.fullName, callSign: u.callSign || "", since: iso((duty.find((d) => String(d.user) === String(u._id)) || {}).start), busy: busy[String(u._id)] || null })).sort((a, b) => a.name.localeCompare(b.name)),
    settings: cfgOf(await A.settings()), can: { create: A.has(req, "dispatch.create"), manage: manage(req) }, me: { onDuty: !!(await onDuty(req.ems.user._id)) },
  });
}));
router.get("/dispatch/calls", A.can("dispatch.view"), wrap(async (req, res) => {
  const q = {}, s = String(req.query.status || "all");
  if (s === "open") q.status = { $in: ["Pending", "Assigned"] }; else if (s === "closed") q.status = { $in: ["Closed", "Cancelled"] };
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const [items, total] = await Promise.all([Call.find(q).sort({ createdAt: -1 }).skip((page - 1) * 50).limit(50).lean(), Call.countDocuments(q)]);
  res.json({ success: true, items: items.map((c) => view(c)), total, page });
}));
router.get("/dispatch/calls/:id", A.can("dispatch.view"), wrap(async (req, res) => {
  const c = await load(req.params.id);
  res.json({ success: true, call: view(c, true), can: { manage: manage(req), mine: c.units.some((u) => String(u.user) === String(req.ems.user._id)) } });
}));
router.post("/dispatch/calls", A.can("dispatch.create"), wrap(async (req, res) => {
  const { call } = await createCall(req.body || {}, { by: req.ems.user });
  await A.audit(req, "dispatch.create", { type: "call", id: call._id, label: label(call) }, undefined, { title: call.title, priority: call.priority });
  res.status(201).json({ success: true, call: view(call, true) });
}));
router.put("/dispatch/calls/:id", A.can("dispatch.manage"), wrap(async (req, res) => {
  const c = await load(req.params.id); need(!["Closed", "Cancelled"].includes(c.status), "This call is closed.", 409);
  const f = fields({ ...view(c), ...(req.body || {}) }, cfgOf(await A.settings()).types), changed = [];
  for (const k of ["title", "type", "priority", "location", "postal", "details", "caller"]) if (String(f[k]) !== String(c[k])) { changed.push(k); c[k] = f[k]; }
  need(changed.length, "Nothing to change.");
  push(c, req.ems.user, "Updated: " + changed.join(", ")); await c.save(); tell(c);
  res.json({ success: true, call: view(c, true) });
}));
router.post("/dispatch/calls/:id/attach", A.can("dispatch.view"), wrap(async (req, res) => {
  const c = await load(req.params.id); await attach(c, req.ems.user, req.ems.user);
  res.json({ success: true, call: view(c, true) });
}));
router.post("/dispatch/calls/:id/assign", A.can("dispatch.manage"), wrap(async (req, res) => {
  const c = await load(req.params.id), id = String((req.body || {}).member || "");
  need(OID.test(id), "Pick a member."); const u = await User.findOne({ _id: id, archived: false }); need(u, "No such member.", 404);
  await attach(c, u, req.ems.user);
  res.json({ success: true, call: view(c, true) });
}));
router.post("/dispatch/calls/:id/unit", A.can("dispatch.view"), wrap(async (req, res) => {
  const c = await load(req.params.id), b = req.body || {}, who = b.member ? String(b.member) : String(req.ems.user._id);
  need(who === String(req.ems.user._id) || manage(req), "You can only change your own unit status.", 403);
  await unitStatus(c, who, String(b.status || ""), req.ems.user);
  res.json({ success: true, call: view(c, true) });
}));
router.post("/dispatch/calls/:id/note", A.can("dispatch.view"), wrap(async (req, res) => {
  const c = await load(req.params.id), text = str((req.body || {}).text, 300); need(text.length >= 2, "Write a note.");
  need(manage(req) || c.units.some((u) => String(u.user) === String(req.ems.user._id)), "Only units on this call or dispatchers can add notes.", 403);
  push(c, req.ems.user, text); await c.save(); tell(c);
  res.json({ success: true, call: view(c, true) });
}));
router.post("/dispatch/calls/:id/:act(close|cancel|reopen)", A.can("dispatch.view"), wrap(async (req, res) => {
  const c = await load(req.params.id), act = req.params.act, mine = c.units.some((u) => String(u.user) === String(req.ems.user._id));
  need(manage(req) || (act === "close" && mine), act === "close" ? "Only units on this call or dispatchers can close it." : "Only dispatchers can do that.", 403);
  if (act === "reopen") { need(["Closed", "Cancelled"].includes(c.status), "This call is open.", 409); c.status = c.units.length ? "Assigned" : "Pending"; c.closedAt = null; push(c, req.ems.user, "Reopened"); }
  else {
    need(!["Closed", "Cancelled"].includes(c.status), "Already closed.", 409);
    c.outcome = str((req.body || {}).outcome, 500); if (act === "cancel") need(c.outcome.length >= 3, "Say why it's cancelled.");
    c.status = act === "close" ? "Closed" : "Cancelled"; c.closedAt = new Date();
    for (const u of c.units) if (u.status !== "Cleared") { u.status = "Cleared"; u.at = new Date(); }
    push(c, req.ems.user, (act === "close" ? "Closed" : "Cancelled") + (c.outcome ? ": " + c.outcome : ""));
  }
  await c.save(); tell(c);
  await A.audit(req, "dispatch." + act, { type: "call", id: c._id, label: label(c) }, undefined, { outcome: c.outcome });
  res.json({ success: true, call: view(c, true) });
}));

module.exports = router;
module.exports.createCall = createCall;
module.exports.attach = attach;
module.exports.unitStatus = unitStatus;
module.exports.label = label;
module.exports.Call = Call;
