// EMS communication: announcements (scheduled, emergency, for everyone / some ranks / a department), read receipts,
// each member's notifications, and the Discord settings page. Scheduled announcements go live from a small sweep
// that runs every 30 seconds while the server is awake (Render's free plan sleeps after ~15 idle minutes; the
// sweep catches up as soon as it wakes, and pages only ever show announcements whose time has come).
const express = require("express");
const router = express.Router();
const { Rank, Setting } = require("../../models/ems/core");
const { Department } = require("../../models/ems/ops");
const { Announcement, AnnRead, Notification, SyncLog } = require("../../models/ems/comms");
const A = require("../../lib/ems/auth");
const N = require("../../lib/ems/notify");
const discord = require("../../lib/ems/discord");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const manager = (req) => ["ann.create", "ann.edit", "ann.delete", "ann.schedule", "ann.emergency"].some((k) => A.has(req, k));

/* ---------- going live ---------- */
let running = false;
async function sweep() {
  if (running) return; running = true;
  try {
    const due = await Announcement.find({ notified: false, archived: false, publishAt: { $lte: new Date() } }).limit(20);
    for (const a of due) {
      a.notified = true; await a.save(); // first, so two sweeps never post twice
      const ids = await N.audience({ ranks: a.ranks, department: a.department });
      await N.notify(ids, { kind: "announcement", title: (a.priority === "emergency" ? "Emergency: " : "") + a.title, body: a.body.slice(0, 160), link: "/ems/announcements#a-" + a._id, urgent: a.priority === "emergency" });
      const d = await discord.postAnnouncement(a);
      if (!d.skipped) { a.discord = { messageId: d.messageId || "", channel: d.channel || "", error: d.error || "" }; await a.save(); }
    }
  } catch (e) { console.error("EMS announcements:", e.message); }
  finally { running = false; }
}
setInterval(sweep, 30e3).unref();

const visible = (req) => {
  if (manager(req)) return {};
  const u = req.ems.user, now = new Date();
  return { archived: false, publishAt: { $lte: now }, $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }, { $or: [{ ranks: { $size: 0 } }, { ranks: u.rank }] }, { $or: [{ department: null }, { department: u.department || null }] }] };
};
const view = (a, read) => {
  const now = Date.now();
  return {
    id: String(a._id), title: a.title, body: a.body, priority: a.priority, pinned: a.pinned, archived: a.archived,
    ranks: (a.ranks || []).map(String), department: a.department ? String(a.department) : null,
    publishAt: iso(a.publishAt), expiresAt: iso(a.expiresAt), createdBy: a.createdByName, createdAt: iso(a.createdAt), editedAt: iso(a.editedAt),
    state: a.archived ? "archived" : a.publishAt > now ? "scheduled" : a.expiresAt && a.expiresAt <= now ? "expired" : "live",
    read: !!read, discord: a.discord && (a.discord.messageId || a.discord.error) ? { posted: !!a.discord.messageId, error: a.discord.error || "" } : null,
  };
};
function fields(req, b, partial, current) {
  const f = {};
  if (!partial || b.title !== undefined) { f.title = str(b.title, 140); need(f.title.length >= 3, "Give it a title."); }
  if (!partial || b.body !== undefined) { f.body = String(b.body || "").replace(/\r/g, "").trim().slice(0, 8000); need(f.body.length >= 3, "Write the announcement."); }
  if (b.priority !== undefined) { need(["normal", "important", "emergency"].includes(b.priority), "Pick a priority."); f.priority = b.priority; }
  if ((f.priority || (current && current.priority)) === "emergency") need(A.has(req, "ann.emergency"), "You don't have permission to publish emergency notices.", 403);
  if (b.publishAt !== undefined && b.publishAt !== null && b.publishAt !== "") {
    const d = new Date(b.publishAt); need(!isNaN(d), "Pick when it goes out.");
    if (d > Date.now() + 60e3) { need(A.has(req, "ann.schedule"), "You don't have permission to schedule announcements.", 403); need(d < Date.now() + 90 * 864e5, "Schedule at most 90 days ahead."); }
    f.publishAt = d > Date.now() ? d : new Date();
  } else if (!partial) f.publishAt = new Date();
  if (b.expiresAt !== undefined) { if (!b.expiresAt) f.expiresAt = null; else { const d = new Date(b.expiresAt); need(!isNaN(d) && d > (f.publishAt || (current && current.publishAt) || new Date()), "It has to expire after it goes out."); f.expiresAt = d; } }
  if (b.pinned !== undefined) f.pinned = !!b.pinned;
  if (b.ranks !== undefined) { const r = (Array.isArray(b.ranks) ? b.ranks : []).map(String); need(r.every((x) => OID.test(x)), "Pick ranks."); f.ranks = r; }
  if (b.department !== undefined) { need(!b.department || OID.test(String(b.department)), "Pick a department."); f.department = b.department || null; }
  return f;
}

router.get("/announcements", wrap(async (req, res) => {
  const q = req.query, f = visible(req);
  if (manager(req)) f.archived = q.show === "archived"; // managers also see scheduled and expired ones
  const list = await Announcement.find(f).sort({ pinned: -1, publishAt: -1 }).limit(100).lean();
  const reads = new Set((await AnnRead.find({ user: req.ems.user._id, ann: { $in: list.map((a) => a._id) } }).lean()).map((r) => String(r.ann)));
  res.json({ success: true, items: list.map((a) => view(a, reads.has(String(a._id)))), manager: manager(req), can: { create: A.has(req, "ann.create"), edit: A.has(req, "ann.edit"), delete: A.has(req, "ann.delete"), schedule: A.has(req, "ann.schedule"), emergency: A.has(req, "ann.emergency") } });
}));
router.get("/announcements/emergency", wrap(async (req, res) => { // the newest live emergency the member hasn't confirmed
  const now = new Date(), u = req.ems.user;
  const list = await Announcement.find({ archived: false, priority: "emergency", publishAt: { $lte: now }, $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }, { $or: [{ ranks: { $size: 0 } }, { ranks: u.rank }] }, { $or: [{ department: null }, { department: u.department || null }] }] }).sort({ publishAt: -1 }).limit(5).lean();
  const reads = new Set((await AnnRead.find({ user: u._id, ann: { $in: list.map((a) => a._id) } }).lean()).map((r) => String(r.ann)));
  const a = list.find((x) => !reads.has(String(x._id)));
  res.json({ success: true, item: a ? view(a) : null });
}));
router.post("/announcements", A.can("ann.create"), wrap(async (req, res) => {
  const b = req.body || {}, f = fields(req, b);
  if (f.ranks && f.ranks.length) need((await Rank.countDocuments({ _id: { $in: f.ranks } })) === f.ranks.length, "Pick ranks.");
  if (f.department) need(await Department.exists({ _id: f.department }), "Pick a department.");
  const a = await Announcement.create({ ...f, createdBy: req.ems.user._id, createdByName: req.ems.user.fullName });
  await A.audit(req, "announcement.create", { type: "announcement", id: a._id, label: a.title }, undefined, { priority: a.priority, publishAt: iso(a.publishAt) });
  if (a.publishAt <= new Date()) await sweep();
  const fresh = await Announcement.findById(a._id).lean();
  res.status(201).json({ success: true, announcement: view(fresh, false), message: a.publishAt > new Date() ? "Scheduled." : "Published." });
}));
const load = async (req, id) => { need(OID.test(String(id)), "No such announcement.", 404); const a = await Announcement.findOne({ _id: id, ...visible(req) }); need(a, "No such announcement.", 404); return a; };
router.put("/announcements/:id", A.can("ann.edit"), wrap(async (req, res) => {
  const a = await load(req, req.params.id), b = req.body || {};
  const f = fields(req, b, true, a), before = view(a);
  if (f.publishAt && a.notified) delete f.publishAt; // already out: the time can't move
  Object.assign(a, f, { editedBy: req.ems.user._id, editedAt: new Date() }); await a.save();
  await A.audit(req, "announcement.edit", { type: "announcement", id: a._id, label: a.title }, before, view(a));
  res.json({ success: true, announcement: view(a) });
}));
router.post("/announcements/:id/archive", A.can("ann.delete"), wrap(async (req, res) => {
  const a = await load(req, req.params.id), on = (req.body || {}).archived !== false;
  a.archived = on; await a.save();
  await A.audit(req, on ? "announcement.archive" : "announcement.restore", { type: "announcement", id: a._id, label: a.title });
  res.json({ success: true, announcement: view(a) });
}));
router.post("/announcements/:id/read", wrap(async (req, res) => {
  const a = await load(req, req.params.id);
  await AnnRead.updateOne({ ann: a._id, user: req.ems.user._id }, { $setOnInsert: { at: new Date() } }, { upsert: true });
  res.json({ success: true });
}));
router.get("/announcements/:id/reads", wrap(async (req, res) => {
  need(manager(req), "You don't have permission to see that.", 403);
  const a = await load(req, req.params.id), ids = await N.audience({ ranks: a.ranks, department: a.department });
  res.json({ success: true, audience: ids.length, read: await AnnRead.countDocuments({ ann: a._id, user: { $in: ids } }) });
}));

/* ---------- notifications ---------- */
router.get("/notifications", wrap(async (req, res) => {
  const me = req.ems.user._id, f = { user: me };
  if (req.query.before) { const d = new Date(req.query.before); if (!isNaN(d)) f.at = { $lt: d }; }
  const [list, unread] = await Promise.all([Notification.find(f).sort({ at: -1 }).limit(Math.min(50, Number(req.query.limit) || 20)).lean(), Notification.countDocuments({ user: me, readAt: null })]);
  res.json({ success: true, unread, items: list.map((n) => ({ id: String(n._id), kind: n.kind, title: n.title, body: n.body, link: n.link, urgent: n.urgent, at: iso(n.at), read: !!n.readAt })) });
}));
router.post("/notifications/read", wrap(async (req, res) => {
  const ids = Array.isArray((req.body || {}).ids) ? req.body.ids.filter((x) => OID.test(String(x))).slice(0, 100) : null;
  const r = await Notification.updateMany({ user: req.ems.user._id, readAt: null, ...(ids ? { _id: { $in: ids } } : {}) }, { $set: { readAt: new Date() } });
  res.json({ success: true, marked: r.modifiedCount });
}));

/* ---------- Discord settings ---------- */
router.get("/integrations/discord", A.can("int.discord"), wrap(async (req, res) => {
  const ranks = await Rank.find().sort({ order: 1 }).select("name").lean();
  res.json({ success: true, discord: await discord.status(), ranks: ranks.map((r) => ({ id: String(r._id), name: r.name })), env: { DISCORD_BOT_TOKEN: !!process.env.DISCORD_BOT_TOKEN } });
}));
router.put("/integrations/discord", A.can("int.discord"), wrap(async (req, res) => {
  const b = req.body || {}, set = {}, before = await discord.status();
  const id = (v, label) => { const s = str(v, 22); need(!s || discord.SNOW.test(s), `${label}: a Discord ID is 15 to 22 digits (Developer Mode on, then right-click → Copy ID).`); return s; };
  if (b.guildId !== undefined) set["discord.guildId"] = id(b.guildId, "Server ID");
  if (b.announceChannel !== undefined) set["discord.announceChannel"] = id(b.announceChannel, "Announcements channel");
  if (b.emergencyChannel !== undefined) set["discord.emergencyChannel"] = id(b.emergencyChannel, "Emergency channel");
  if (b.logChannel !== undefined) set["discord.logChannel"] = id(b.logChannel, "Log channel");
  if (b.mentionOnEmergency !== undefined) set["discord.mentionOnEmergency"] = !!b.mentionOnEmergency;
  if (b.gateway !== undefined) { if (b.gateway) need(before.enabled || b.enabled, "Turn Discord on first (it needs a passing check).", 409); set["discord.gateway"] = !!b.gateway; }
  if (b.rankFromDiscord !== undefined) set["discord.rankFromDiscord"] = !!b.rankFromDiscord;
  if (b.commands !== undefined) { set["discord.commands"] = !!b.commands; set["discord.commandsAt"] = null; }
  if (b.adminRoles !== undefined) { need(Array.isArray(b.adminRoles) && b.adminRoles.length <= 20, "Pick up to 20 roles."); set["discord.adminRoles"] = [...new Set(b.adminRoles.map((v) => id(v, "Admin role")).filter(Boolean))]; }
  if (b.rankRoles !== undefined) {
    const out = {}, valid = new Set((await Rank.find().select("_id").lean()).map((r) => String(r._id)));
    for (const [k, v] of Object.entries(b.rankRoles || {})) { if (!valid.has(k)) continue; const r = id(v, "Role"); if (r) out[k] = r; }
    set["discord.rankRoles"] = out;
  }
  if (b.enabled !== undefined) {
    if (b.enabled) { need(process.env.DISCORD_BOT_TOKEN, "Add DISCORD_BOT_TOKEN on the server first. Until then Discord stays off.", 409); const s = await discord.status(); need(s.state === "connected", "Run a successful check first, so we know Discord answers.", 409); }
    set["discord.enabled"] = !!b.enabled;
  }
  need(Object.keys(set).length, "Nothing to change.");
  if (Object.keys(set).some((k) => /guildId|Channel/.test(k))) set["discord.lastCheck"] = null; // IDs changed: check again before trusting them
  await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear();
  const after = await discord.status();
  await A.audit(req, "integration.discord", { type: "settings", id: "discord", label: "Discord" }, { ...before, lastCheck: undefined, bot: undefined }, { ...after, lastCheck: undefined, bot: undefined });
  const bot = require("../../lib/ems/discordBot");
  if (set["discord.commands"] !== undefined) { const c = await discord.cfg(); if (c.appId && bot.status().status === "ready") await bot.registerCommands(c.appId).catch((e) => discord.log("commands", false, e.message)); }
  bot.tick(); // connect or disconnect the bot to match
  res.json({ success: true, discord: after });
}));
router.post("/integrations/discord/check", A.can("int.discord"), wrap(async (req, res) => {
  need(process.env.DISCORD_BOT_TOKEN, "There's no bot token on the server yet (DISCORD_BOT_TOKEN), so there's nothing to check.", 409);
  const r = await discord.check(req);
  res.json({ success: true, check: r, discord: await discord.status() });
}));
router.get("/integrations/logs", wrap(async (req, res) => {
  need(A.has(req, "int.synclogs") || A.has(req, "int.discord") || A.has(req, "int.google"), "You don't have permission to see sync logs.", 403);
  const f = {}; if (["discord", "google-sheets", "google-drive"].includes(req.query.service)) f.service = req.query.service;
  const list = await SyncLog.find(f).sort({ at: -1 }).limit(100).lean();
  res.json({ success: true, items: list.map((l) => ({ service: l.service, action: l.action, ok: l.ok, detail: l.detail, byName: l.byName, at: iso(l.at) })) });
}));

module.exports = router;
module.exports.sweep = sweep;
