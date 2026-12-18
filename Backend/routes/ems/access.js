// Ranks, roles, the permission list, members' permissions and the Director flag.
// Rules that stop anyone raising their own access:
//  - you can only give permissions you hold yourself (the Director holds all);
//  - you can't change your own permissions, a Director's, or those of anyone at or above your rank;
//  - a role or rank default can only contain permissions you hold; ranks at or above yours are the Director's to edit;
//  - the Director flag can only be given or removed by a Director re-entering their password, and the last Director stays.
const express = require("express");
const bcrypt = require("bcryptjs");
const router = express.Router();
const { User, Rank, Role, Session } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const P = require("../../lib/ems/permissions");
const V = require("./views");
const { need, wrap, str, OID } = A;

const cleanPerms = (list) => [...new Set((Array.isArray(list) ? list : []).map(String).filter(P.valid))];
const missing = (req, list) => list.filter((k) => !req.ems.perms.has(k));

router.get("/permissions/catalogue", wrap(async (req, res) => {
  res.json({ success: true, groups: P.GROUPS.map(([name, list]) => ({ name, items: list.map(([key, label]) => ({ key, label })) })) });
}));

/* ---------- ranks ---------- */
const rankOut = (r, counts) => ({ ...V.rankView(r), callsignPrefix: r.callsignPrefix, minWeeklyHours: r.minWeeklyHours, promotionRequirements: r.promotionRequirements, trainingRequirements: r.trainingRequirements, ftoEligible: !!r.ftoEligible, promoteDays: r.promoteDays || 0, promoteHours28: r.promoteHours28 || 0, promoteCerts: r.promoteCerts || [], payRate: r.payRate || 0, perms: r.perms, members: counts ? counts[String(r._id)] || 0 : undefined });
router.get("/ranks", wrap(async (req, res) => {
  const ranks = await Rank.find().sort({ order: 1 }).lean();
  const counts = Object.fromEntries((await User.aggregate([{ $match: { archived: false } }, { $group: { _id: "$rank", n: { $sum: 1 } } }])).map((x) => [String(x._id), x.n]));
  res.json({ success: true, items: ranks.map((r) => rankOut(r, counts)), divisions: [...new Set(ranks.map((r) => r.division).filter(Boolean))] });
}));
function rankFields(b, req, old) {
  const out = {};
  if (b.name !== undefined) { out.name = str(b.name, 60); need(out.name.length >= 2, "Give the rank a name."); }
  if (b.short !== undefined) out.short = str(b.short, 10).toUpperCase();
  if (b.division !== undefined) out.division = str(b.division, 60);
  if (b.callsignPrefix !== undefined) out.callsignPrefix = str(b.callsignPrefix, 10);
  if (b.color !== undefined) { need(/^#[0-9a-f]{6}$/i.test(b.color), "Pick a colour."); out.color = b.color; }
  if (b.ftoEligible !== undefined) out.ftoEligible = !!b.ftoEligible;
  if (b.minWeeklyHours !== undefined) { const n = Number(b.minWeeklyHours); need(Number.isFinite(n) && n >= 0 && n <= 168, "Minimum weekly hours: 0 to 168."); out.minWeeklyHours = Math.round(n * 10) / 10; }
  if (b.promotionRequirements !== undefined) out.promotionRequirements = str(b.promotionRequirements, 2000);
  if (b.promoteDays !== undefined) { const n = Number(b.promoteDays || 0); need(Number.isInteger(n) && n >= 0 && n <= 3650, "Days in rank before promotion: 0 to 3650."); out.promoteDays = n; }
  if (b.promoteHours28 !== undefined) { const n = Number(b.promoteHours28 || 0); need(Number.isFinite(n) && n >= 0 && n <= 700, "Duty hours (28 days) before promotion: 0 to 700."); out.promoteHours28 = Math.round(n * 10) / 10; }
  if (b.promoteCerts !== undefined) out.promoteCerts = (Array.isArray(b.promoteCerts) ? b.promoteCerts : String(b.promoteCerts).split(/\n|,/)).map((x) => str(x, 100)).filter(Boolean).slice(0, 10);
  if (b.payRate !== undefined) { const n = Number(b.payRate || 0); need(Number.isFinite(n) && n >= 0 && n <= 1e7, "Pay per hour: 0 or more."); out.payRate = Math.round(n * 100) / 100; }
  if (b.trainingRequirements !== undefined) out.trainingRequirements = str(b.trainingRequirements, 2000);
  if (b.perms !== undefined) {
    out.perms = cleanPerms(b.perms);
    const added = out.perms.filter((k) => !(old && old.perms || []).includes(k)), removed = (old && old.perms || []).filter((k) => !out.perms.includes(k));
    const bad = missing(req, [...added, ...removed]);
    need(!bad.length, `You can only add or remove permissions you hold yourself (${bad.slice(0, 3).join(", ")}).`, 403);
  }
  return out;
}
const myOrder = (req) => (req.ems.user.isDirector ? 0 : req.ems.rank ? req.ems.rank.order : 999);
router.post("/ranks", A.can("sys.ranks"), wrap(async (req, res) => {
  const b = req.body || {}, f = rankFields(b, req, null);
  need(f.name, "Give the rank a name.");
  const count = await Rank.countDocuments(); need(count < 60, "That's a lot of ranks already.");
  // a new rank goes to the bottom unless a place is asked for; only the Director can place one at or above their own rank
  let order = Number.isInteger(b.order) ? b.order : count + 1;
  order = Math.max(1, Math.min(count + 1, order));
  need(order > myOrder(req), "Only the Director can add a rank at or above yours.", 403);
  await Rank.updateMany({ order: { $gte: order } }, { $inc: { order: 1 } });
  const r = await Rank.create({ ...f, order });
  await A.audit(req, "rank.create", { type: "rank", id: r._id, label: r.name }, undefined, rankOut(r.toObject()));
  res.status(201).json({ success: true, rank: rankOut(r.toObject()) });
}));
router.put("/ranks/order", A.can("sys.ranks"), A.director, wrap(async (req, res) => {
  const ids = (Array.isArray((req.body || {}).ids) ? req.body.ids : []).map(String);
  const all = await Rank.find().select("_id name order").lean();
  need(ids.length === all.length && ids.every((id) => all.some((r) => String(r._id) === id)) && new Set(ids).size === ids.length, "Send every rank once, in the new order.");
  const before = all.sort((a, b) => a.order - b.order).map((r) => r.name);
  // two passes so the unique-looking orders never clash half-way
  await Rank.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: 1000 + i } } } })));
  await Rank.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: i + 1 } } } })));
  const after = ids.map((id) => all.find((r) => String(r._id) === id).name);
  await A.audit(req, "rank.reorder", { type: "rank", label: "hierarchy" }, before, after);
  res.json({ success: true });
}));
router.put("/ranks/:id", A.can("sys.ranks"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such rank.", 404);
  const r = await Rank.findById(req.params.id); need(r, "No such rank.", 404);
  need(r.order > myOrder(req), "Only the Director can edit ranks at or above yours.", 403);
  const before = rankOut(r.toObject()), f = rankFields(req.body || {}, req, r);
  Object.assign(r, f); await r.save();
  await A.audit(req, "rank.update", { type: "rank", id: r._id, label: r.name }, before, rankOut(r.toObject()));
  res.json({ success: true, rank: rankOut(r.toObject()) });
}));
router.delete("/ranks/:id", A.can("sys.ranks"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such rank.", 404);
  const r = await Rank.findById(req.params.id); need(r, "No such rank.", 404);
  need(r.order > myOrder(req), "Only the Director can remove ranks at or above yours.", 403);
  const n = await User.countDocuments({ rank: r._id });
  need(!n, `${n} member${n === 1 ? " has" : "s have"} this rank (archived members count too). Move them first.`, 409);
  need((await Rank.countDocuments()) > 1, "The last rank can't be removed.", 409);
  await r.deleteOne();
  await Rank.updateMany({ order: { $gt: r.order } }, { $inc: { order: -1 } });
  await A.audit(req, "rank.delete", { type: "rank", id: r._id, label: r.name }, rankOut(r.toObject()));
  res.json({ success: true });
}));

/* ---------- roles ---------- */
const roleOut = (r, n) => ({ id: String(r._id), name: r.name, description: r.description, perms: r.perms, inherits: r.inherits ? String(r.inherits) : null, template: !!r.template, members: n });
router.get("/roles", wrap(async (req, res) => {
  const list = await Role.find().sort({ name: 1 }).lean();
  const counts = Object.fromEntries((await User.aggregate([{ $unwind: "$roles" }, { $group: { _id: "$roles", n: { $sum: 1 } } }])).map((x) => [String(x._id), x.n]));
  res.json({ success: true, items: list.map((r) => roleOut(r, counts[String(r._id)] || 0)) });
}));
async function rolePerms(id, seen = new Set()) { // a role's own permissions plus everything it inherits
  if (!id || seen.has(String(id)) || seen.size > 20) return [];
  seen.add(String(id));
  const r = await Role.findById(id).lean(); if (!r) return [];
  return [...new Set([...(r.perms || []), ...(await rolePerms(r.inherits, seen))])];
}
async function roleBody(b, req, self) {
  const out = {};
  if (b.name !== undefined) { out.name = str(b.name, 60); need(out.name.length >= 2, "Give the role a name."); }
  if (b.description !== undefined) out.description = str(b.description, 300);
  if (b.template !== undefined) out.template = b.template === true;
  if (b.perms !== undefined) out.perms = cleanPerms(b.perms);
  if (b.inherits !== undefined) {
    out.inherits = b.inherits && OID.test(b.inherits) ? b.inherits : null;
    if (out.inherits) {
      need(await Role.exists({ _id: out.inherits }), "That role to inherit from doesn't exist.");
      // no loops: the parent mustn't (eventually) inherit from this role
      let cur = out.inherits, guard = 0;
      while (cur && guard++ < 25) { need(!self || String(cur) !== String(self), "A role can't inherit from itself, even through another role."); const p = await Role.findById(cur).select("inherits").lean(); cur = p && p.inherits; }
    }
  }
  const total = [...new Set([...(out.perms || []), ...(out.inherits ? await rolePerms(out.inherits) : [])])];
  const bad = missing(req, total);
  need(!bad.length, `A role can only hold permissions you hold yourself (${bad.slice(0, 3).join(", ")}).`, 403);
  return out;
}
router.post("/roles", A.can("sys.roles"), wrap(async (req, res) => {
  const f = await roleBody(req.body || {}, req, null); need(f.name, "Give the role a name.");
  need((await Role.countDocuments()) < 100, "That's a lot of roles already.");
  const r = await Role.create(f);
  await A.audit(req, "role.create", { type: "role", id: r._id, label: r.name }, undefined, roleOut(r.toObject()));
  res.status(201).json({ success: true, role: roleOut(r.toObject(), 0) });
}));
router.put("/roles/:id", A.can("sys.roles"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such role.", 404);
  const r = await Role.findById(req.params.id); need(r, "No such role.", 404);
  // editing a role you can't fully hold yourself is the Director's job (otherwise you could strip others' access)
  const bad = missing(req, await rolePerms(r._id)); need(!bad.length, "This role has permissions you don't hold, so only someone who holds them all can edit it.", 403);
  const b = { ...(req.body || {}) }; if (b.perms === undefined) b.perms = r.perms; if (b.inherits === undefined) b.inherits = r.inherits ? String(r.inherits) : null;
  const before = roleOut(r.toObject()), f = await roleBody(b, req, r._id);
  Object.assign(r, f); await r.save();
  await A.audit(req, "role.update", { type: "role", id: r._id, label: r.name }, before, roleOut(r.toObject()));
  res.json({ success: true, role: roleOut(r.toObject()) });
}));
router.delete("/roles/:id", A.can("sys.roles"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such role.", 404);
  const r = await Role.findById(req.params.id); need(r, "No such role.", 404);
  const bad = missing(req, await rolePerms(r._id)); need(!bad.length, "This role has permissions you don't hold, so you can't remove it.", 403);
  const n = await User.countDocuments({ roles: r._id });
  await User.updateMany({ roles: r._id }, { $pull: { roles: r._id } });
  await Role.updateMany({ inherits: r._id }, { $set: { inherits: null } });
  await r.deleteOne();
  await A.audit(req, "role.delete", { type: "role", id: r._id, label: r.name }, roleOut(r.toObject()), undefined, `removed from ${n} members`);
  res.json({ success: true });
}));

/* ---------- a member's permissions ---------- */
router.get("/members/:id/permissions", A.can("sys.admins"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  const { rank, roles, perms } = await A.load(u);
  res.json({ success: true, member: V.member(u, rank, true), fromRank: rank ? rank.perms : [], roles: roles.map((r) => ({ id: String(r._id), name: r.name })), effective: [...perms].sort(), canEdit: await A.outranks(req, u) });
}));
router.put("/members/:id/permissions", A.can("sys.admins"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  need(String(u._id) !== String(req.ems.user._id), "You can't change your own permissions.", 403);
  need(!u.isDirector, "A Director's access can't be changed here.", 403);
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const b = req.body || {}, before = { grants: u.grants, denies: u.denies, roles: u.roles.map(String) };
  const grants = b.grants !== undefined ? cleanPerms(b.grants) : u.grants, denies = b.denies !== undefined ? cleanPerms(b.denies) : u.denies;
  const roles = b.roles !== undefined ? [...new Set((Array.isArray(b.roles) ? b.roles : []).map(String).filter((x) => OID.test(x)))] : u.roles.map(String);
  need(!grants.some((k) => denies.includes(k)), "A permission can't be both granted and denied.");
  const changed = [...grants.filter((k) => !u.grants.includes(k)), ...u.grants.filter((k) => !grants.includes(k)), ...denies.filter((k) => !u.denies.includes(k)), ...u.denies.filter((k) => !denies.includes(k))];
  let bad = missing(req, changed);
  need(!bad.length, `You can only grant or deny permissions you hold yourself (${bad.slice(0, 3).join(", ")}).`, 403);
  const roleChanges = [...roles.filter((r) => !before.roles.includes(r)), ...before.roles.filter((r) => !roles.includes(r))];
  for (const id of roleChanges) {
    need(await Role.exists({ _id: id }), "One of those roles doesn't exist.");
    bad = missing(req, await rolePerms(id));
    need(!bad.length, "You can only give or take away roles whose permissions you hold yourself.", 403);
  }
  u.grants = grants; u.denies = denies; u.roles = roles;
  await u.save();
  await A.audit(req, "member.permissions", { type: "user", id: u._id, label: u.fullName }, before, { grants, denies, roles });
  const { perms } = await A.load(u);
  res.json({ success: true, effective: [...perms].sort() });
}));

/* ---------- the Director flag ---------- */
async function confirmPassword(req) {
  const me = await User.findById(req.ems.user._id).select("+passwordHash");
  need(me.passwordHash && await bcrypt.compare(String((req.body || {}).password || ""), me.passwordHash), "Your password is wrong.", 403);
}
router.post("/director/grant", A.director, wrap(async (req, res) => {
  await confirmPassword(req);
  const id = String((req.body || {}).member || ""); need(OID.test(id), "Pick a member.");
  const u = await User.findById(id); need(u && !u.archived && u.status === "Active", "Pick an active member.");
  need(!u.isDirector, "They're already a Director.", 409);
  u.isDirector = true; await u.save();
  await A.audit(req, "director.grant", { type: "user", id: u._id, label: u.fullName }, { isDirector: false }, { isDirector: true });
  res.json({ success: true, message: `${u.fullName} is now a Director.` });
}));
router.post("/director/revoke", A.director, wrap(async (req, res) => {
  await confirmPassword(req);
  const id = String((req.body || {}).member || ""); need(OID.test(id), "Pick a member.");
  const u = await User.findById(id); need(u && u.isDirector, "They aren't a Director.", 409);
  need((await User.countDocuments({ isDirector: true, archived: false })) > 1, "The last Director can't be removed. Make someone else Director first.", 409);
  u.isDirector = false; await u.save();
  await Session.deleteMany({ user: u._id }); // their access just shrank: sign them in again
  await A.audit(req, "director.revoke", { type: "user", id: u._id, label: u.fullName }, { isDirector: true }, { isDirector: false });
  res.json({ success: true, message: `${u.fullName} is no longer a Director.` });
}));

module.exports = router;
module.exports.rolePerms = rolePerms;
