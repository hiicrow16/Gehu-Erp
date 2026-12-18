// EMS member accounts. Only command staff with the right permissions create accounts; a new member gets a one-time
// welcome link (24 h) to choose their own password, so no password ever passes between people.
// You can only manage members below your own rank (the Director manages everyone).
const express = require("express");
const router = express.Router();
const { User, Rank, Session, ResetToken, LoginEvent, STATUSES } = require("../../models/ems/core");
const { Department, Slot } = require("../../models/ems/ops");
const DC = require("../../lib/ems/discord");
const A = require("../../lib/ems/auth");
const V = require("./views");
const { need, wrap, str, OID } = A;
const auth = require("./auth");

const linkFor = async (req, user, purpose) => {
  const raw = A.secret();
  await ResetToken.updateMany({ user: user._id, usedAt: null }, { $set: { usedAt: new Date() } }); // only the newest link works
  await ResetToken.create({ user: user._id, tokenHash: A.sha(raw), purpose, createdBy: req.ems.user._id, expiresAt: new Date(Date.now() + 24 * 3600e3) });
  return { path: `/ems/reset/${raw}`, expiresAt: new Date(Date.now() + 24 * 3600e3).toISOString() };
};
async function rankBelowMe(req, rankId) {
  need(OID.test(String(rankId || "")), "Pick a rank.");
  const r = await Rank.findById(rankId).lean(); need(r, "Pick a rank.");
  need(req.ems.user.isDirector || (req.ems.rank && r.order > req.ems.rank.order), "You can only give ranks below your own.", 403);
  return r;
}
const fields = (b) => {
  const out = {};
  if (b.fullName !== undefined) { out.fullName = str(b.fullName, 80); need(out.fullName.length >= 2, "Enter the member's full name."); }
  if (b.callSign !== undefined) out.callSign = str(b.callSign, 16).toUpperCase();
  if (b.discordId !== undefined) { const d = str(b.discordId, 22); need(!d || /^\d{15,22}$/.test(d), "A Discord ID is 15 to 22 digits (Discord: Settings → Advanced → Developer Mode, then right-click → Copy User ID)."); out.discordId = d || undefined; }
  if (b.discordName !== undefined) out.discordName = str(b.discordName, 40);
  if (b.hospital !== undefined) out.hospital = str(b.hospital, 80);
  if (b.division !== undefined) out.division = str(b.division, 60);
  if (b.joinedAt !== undefined) { const d = new Date(b.joinedAt); need(!isNaN(d) && d <= Date.now() + 864e5, "Joining date isn't a real date."); out.joinedAt = d; }
  if (b.specialisations !== undefined) out.specialisations = [...new Set((Array.isArray(b.specialisations) ? b.specialisations : []).map((x) => str(x, 40)).filter(Boolean))].slice(0, 12);
  return out;
};

// the roster list (Phase 2 adds search, filters, duty columns and export)
router.get("/members", A.can("personnel.view"), wrap(async (req, res) => {
  const q = req.query, f = {};
  f.archived = q.archived === "1";
  if (q.status && STATUSES.includes(q.status)) f.status = q.status;
  if (q.rank && OID.test(q.rank)) f.rank = q.rank;
  if (q.department && OID.test(q.department)) f.department = q.department;
  if (q.q) { const rx = new RegExp(str(q.q, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); f.$or = [{ fullName: rx }, { username: rx }, { emsId: rx }, { callSign: rx }, { discordName: rx }]; }
  const [list, ranks] = await Promise.all([User.find(f).limit(500).lean(), Rank.find().lean()]);
  const byId = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  list.sort((a, b) => ((byId[a.rank] || {}).order || 99) - ((byId[b.rank] || {}).order || 99) || a.fullName.localeCompare(b.fullName));
  res.json({ success: true, items: list.map((u) => V.member(u, byId[String(u.rank)], true)) });
}));
router.post("/members", A.can("personnel.create"), wrap(async (req, res) => {
  const b = req.body || {}, f = fields(b);
  const username = str(b.username, 30).toLowerCase();
  need(/^[a-z0-9._-]{3,30}$/.test(username), "Username: 3–30 letters, numbers, dots, dashes or underscores.");
  need(f.fullName, "Enter the member's full name.");
  const rank = await rankBelowMe(req, b.rank);
  const s = await A.settings();
  const u = await User.create({ ...f, username, emsId: await auth.newId(), rank: rank._id, division: f.division || rank.division, hospital: f.hospital || s.hospital.name, status: "Active" });
  const link = await linkFor(req, u, "welcome");
  await A.audit(req, "member.create", { type: "user", id: u._id, label: u.fullName }, undefined, { emsId: u.emsId, username, rank: rank.name });
  require("../../lib/ems/automation").safeEmit("member.joined", { member: u.fullName, rank: rank.name }, u._id);
  DC.notifyKind("hr.join", { title: `👋 Welcome ${u.fullName}`, body: `Joined PHMC EMS as ${rank.name}.`, color: 0x22c55e }, null, req).catch(() => {});
  res.status(201).json({ success: true, member: V.member(u, rank, true), link, message: "Account made. Send them the welcome link: it works once, for 24 hours." });
}));
router.get("/members/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const self = String(req.ems.user._id) === req.params.id;
  need(self || A.has(req, "personnel.view"), "You don't have permission to see that.", 403);
  const u = await User.findById(req.params.id).lean(); need(u, "No such member.", 404);
  res.json({ success: true, member: V.member(u, await Rank.findById(u.rank).lean(), true), canManage: await A.outranks(req, u) });
}));
router.put("/members/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  const b = req.body || {};
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const before = V.member(u, null, true), f = fields(b);
  if (Object.keys(f).length) need(A.has(req, "personnel.edit"), "You don't have permission to edit members.", 403);
  if (f.division !== undefined) need(A.has(req, "personnel.departments"), "You don't have permission to change divisions.", 403);
  if (b.department !== undefined) {
    need(A.has(req, "personnel.departments"), "You don't have permission to change departments.", 403);
    if (!b.department) f.department = null;
    else { need(OID.test(String(b.department)) && await Department.exists({ _id: b.department }), "Pick a department."); f.department = b.department; }
  }
  let newRank = null;
  if (b.rank !== undefined && String(b.rank) !== String(u.rank)) {
    need(A.has(req, "personnel.rank"), "You don't have permission to change ranks.", 403);
    newRank = await rankBelowMe(req, b.rank);
    f.rank = newRank._id; f.lastPromotedAt = new Date();
  }
  if (b.status !== undefined && b.status !== u.status) {
    need(A.has(req, "personnel.accounts"), "You don't have permission to change account status.", 403);
    need(STATUSES.includes(b.status), "Pick a status.");
    f.status = b.status; f.statusReason = str(b.reason, 300);
    if (["Suspended", "Terminated"].includes(b.status)) need(f.statusReason.length >= 3, "Give a reason.");
  }
  const oldRank = u.rank;
  Object.assign(u, f); await u.save();
  if (newRank) await require("../../lib/ems/ranks").afterRankChange(u, newRank._id, oldRank, req); // Discord role + game grade (if mapped)
  if (newRank) { // a position belongs to a rank: leave it when the rank changes
    const held = await Slot.find({ member: u._id, rank: { $ne: newRank._id } });
    for (const sl of held) { sl.member = null; await sl.save(); if (u.callSign === sl.callSign) { u.callSign = ""; await u.save(); } }
  }
  if (f.status === "Terminated") await Slot.updateMany({ member: u._id }, { $set: { member: null } });
  if (f.status && !["Active", "Inactive", "On Leave"].includes(f.status)) await Session.deleteMany({ user: u._id });
  const rank = await Rank.findById(u.rank).lean();
  await A.audit(req, newRank ? "member.rank" : f.status ? "member.status" : "member.update", { type: "user", id: u._id, label: u.fullName }, before, V.member(u, rank, true), f.statusReason || "");
  res.json({ success: true, member: V.member(u, rank, true) });
}));
router.post("/members/:id/archive", A.can("personnel.archive"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const on = (req.body || {}).archived !== false;
  u.archived = on; await u.save();
  if (on) { await Session.deleteMany({ user: u._id }); await Slot.updateMany({ member: u._id }, { $set: { member: null } }); }
  await A.audit(req, on ? "member.archive" : "member.restore", { type: "user", id: u._id, label: u.fullName }, { archived: !on }, { archived: on }, str((req.body || {}).reason, 300));
  res.json({ success: true });
}));
router.post("/members/:id/reset-link", A.can("personnel.accounts"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u && !u.archived, "No such member.", 404);
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const link = await linkFor(req, u, u.passwordChangedAt ? "reset" : "welcome");
  await A.audit(req, "member.reset-link", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true, link, message: "New link made. It works once, for 24 hours. Any older link stopped working." });
}));
router.post("/members/:id/sign-out", A.can("personnel.accounts"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u, "No such member.", 404);
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const out = await Session.deleteMany({ user: u._id });
  await A.audit(req, "member.sign-out", { type: "user", id: u._id, label: u.fullName }, undefined, undefined, `${out.deletedCount} sessions`);
  res.json({ success: true, count: out.deletedCount });
}));
router.get("/members/:id/logins", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  need(String(req.ems.user._id) === req.params.id || A.has(req, "sys.security") || A.has(req, "personnel.accounts"), "You don't have permission to see that.", 403);
  const list = await LoginEvent.find({ user: req.params.id }).sort({ at: -1 }).limit(50).lean();
  res.json({ success: true, items: list.map(V.login) });
}));
// security overview: recent failed sign-ins and locked accounts
router.get("/security/logins", A.can("sys.security"), wrap(async (req, res) => {
  const list = await LoginEvent.find(req.query.failed === "1" ? { ok: false } : {}).sort({ at: -1 }).limit(100).lean();
  const locked = await User.find({ lockUntil: { $gt: new Date() } }).select("fullName emsId +lockUntil").lean();
  res.json({ success: true, items: list.map(V.login), locked: locked.map((u) => ({ id: String(u._id), fullName: u.fullName, emsId: u.emsId, until: u.lockUntil })) });
}));
router.post("/security/unlock/:id", A.can("sys.security"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findByIdAndUpdate(req.params.id, { $set: { lockUntil: null, failedLogins: 0 } }); need(u, "No such member.", 404);
  await A.audit(req, "member.unlock", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true });
}));

module.exports = router;
module.exports.linkFor = linkFor;
