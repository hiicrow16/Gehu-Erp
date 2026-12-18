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
  const [ranks, deps] = await Promise.all([Rank.find().sort({ order: 1 }).select("name").lean(), Department.find().sort({ name: 1 }).select("name").lean()]);
  res.json({ success: true, discord: await discord.status(), ranks: ranks.map((r) => ({ id: String(r._id), name: r.name })), departments: deps.map((d) => ({ id: String(d._id), name: d.name })), env: { DISCORD_BOT_TOKEN: !!process.env.DISCORD_BOT_TOKEN }, commandList: require("../../lib/ems/discordBot").COMMANDS.map(([name, description]) => ({ name, description })) });
}));
const snow = (v, label) => { const s = str(v, 22); need(!s || discord.SNOW.test(s), `${label}: a Discord ID is 15 to 22 digits (Developer Mode on, then right-click → Copy ID).`); return s; };
const audited = async (req, before, label = "Discord") => {
  const after = await discord.status();
  await A.audit(req, "integration.discord", { type: "settings", id: "discord", label }, { ...before, lastCheck: undefined, bot: undefined, kinds: undefined }, { ...after, lastCheck: undefined, bot: undefined, kinds: undefined });
  return after;
};
async function rankMap(input) {
  const out = {}, valid = new Set((await Rank.find().select("_id").lean()).map((r) => String(r._id)));
  for (const [k, v] of Object.entries(input || {})) { if (!valid.has(k)) continue; const r = snow(v, "Role"); if (r) out[k] = r; }
  return out;
}
async function refresh(req, idsChanged) { // after a change: re-register slash commands, connect/disconnect the bot
  const bot = require("../../lib/ems/discordBot"), c = await discord.cfg();
  if (idsChanged !== false && c.appId && bot.status().status === "ready") await bot.registerCommands(c.appId).catch((e) => discord.log("commands", false, e.message));
  bot.tick();
}
router.put("/integrations/discord", A.can("int.discord"), wrap(async (req, res) => {
  const b = req.body || {}, set = {}, before = await discord.status(), c = await discord.cfg();
  // the single-server fields of the first version edit the first server (made if there is none)
  const LEG = ["guildId", "announceChannel", "emergencyChannel", "logChannel", "mentionOnEmergency", "rankRoles", "adminRoles"];
  let ids = false;
  if (LEG.some((k) => b[k] !== undefined)) {
    const list = c.servers; if (!list.length) list.push(discord.normServer({ id: "main" }));
    const sv = list[0], cur = before.servers.length ? { a: before.channels.announce, e: before.channels.emergency, l: before.channels.log, m: before.mentionOnEmergency } : { a: "", e: "", l: "", m: false };
    if (b.guildId !== undefined) { sv.guildId = snow(b.guildId, "Server ID"); ids = true; }
    if (b.announceChannel !== undefined) { cur.a = snow(b.announceChannel, "Announcements channel"); ids = true; }
    if (b.emergencyChannel !== undefined) { cur.e = snow(b.emergencyChannel, "Emergency channel"); ids = true; }
    if (b.logChannel !== undefined) { cur.l = snow(b.logChannel, "Log channel"); ids = true; }
    if (b.mentionOnEmergency !== undefined) cur.m = !!b.mentionOnEmergency;
    if (["announceChannel", "emergencyChannel", "logChannel", "mentionOnEmergency"].some((k) => b[k] !== undefined)) sv.channels = [...discord.legacyChannels(cur.a, cur.e, cur.l, cur.m), ...sv.channels.filter((x) => !discord.LEGACY.includes(x.id))];
    if (b.adminRoles !== undefined) { need(Array.isArray(b.adminRoles) && b.adminRoles.length <= 20, "Pick up to 20 roles."); sv.adminRoles = [...new Set(b.adminRoles.map((v) => snow(v, "Admin role")).filter(Boolean))]; }
    if (b.rankRoles !== undefined) sv.rankRoles = await rankMap(b.rankRoles);
    set["discord.servers"] = list;
  }
  if (b.gateway !== undefined) { if (b.gateway) need(before.enabled || b.enabled, "Turn Discord on first (it needs a passing check).", 409); set["discord.gateway"] = !!b.gateway; }
  if (b.rankFromDiscord !== undefined) set["discord.rankFromDiscord"] = !!b.rankFromDiscord;
  if (b.commands !== undefined) { set["discord.commands"] = !!b.commands; set["discord.commandsAt"] = null; }
  if (b.commandsOff !== undefined) { const names = new Set(require("../../lib/ems/discordBot").COMMANDS.map((x) => x[0])); need(Array.isArray(b.commandsOff) && b.commandsOff.every((n) => names.has(n)), "Unknown slash command."); set["discord.commandsOff"] = [...new Set(b.commandsOff)]; set["discord.commandsAt"] = null; }
  if (b.enabled !== undefined) {
    if (b.enabled) { need(process.env.DISCORD_BOT_TOKEN, "Add DISCORD_BOT_TOKEN on the server first. Until then Discord stays off.", 409); const s = await discord.status(); need(s.state === "connected", "Run a successful check first, so we know Discord answers.", 409); }
    set["discord.enabled"] = !!b.enabled;
  }
  need(Object.keys(set).length, "Nothing to change.");
  if (ids) set["discord.lastCheck"] = null; // IDs changed: check again before trusting them
  if (set["discord.servers"]) set["discord.servers"] = set["discord.servers"].map(discord.normServer);
  await require("../../lib/ems/config").save(req, set, "discord");
  const after = await audited(req, before);
  await refresh(req, set["discord.commands"] !== undefined || set["discord.commandsOff"] !== undefined || ids);
  res.json({ success: true, discord: after });
}));

/* ----- several Discord servers, each with its own channels and rank roles ----- */
const findServer = (c, id) => { const sv = c.servers.find((x) => x.id === String(id)); need(sv, "No such Discord server.", 404); return sv; };
async function cleanChannels(list) {
  need(Array.isArray(list) && list.length <= 40, "Up to 40 channels per server.");
  const ranks = new Set((await Rank.find().select("_id").lean()).map((r) => String(r._id))), deps = new Set((await Department.find().select("_id").lean()).map((d) => String(d._id)));
  const seen = new Set();
  return list.map((ch, i) => {
    ch = ch || {}; const n = `Channel ${i + 1}`;
    const channelId = snow(ch.channelId, n); need(channelId, `${n}: paste the channel ID.`);
    need(!seen.has(channelId), `${n}: that channel is listed twice. Tick several kinds on one entry instead.`); seen.add(channelId);
    const kinds = (Array.isArray(ch.kinds) ? ch.kinds : []).map(String).filter((k) => discord.KIND_IDS.has(k));
    const a = ch.access || {}, roles = (Array.isArray(a.roles) ? a.roles : []).slice(0, 20).map((v) => snow(v, `${n} extra role`)).filter(Boolean);
    const out = discord.normChannel({ id: str(ch.id, 20) || undefined, channelId, name: str(ch.name, 60), kinds, departments: (ch.departments || []).map(String).filter((d) => deps.has(d)),
      access: { manage: !!a.manage, ranks: (a.ranks || []).map(String).filter((r) => ranks.has(r)), roles }, mentionEveryone: !!ch.mentionEveryone });
    if (out.access.manage) need(out.access.ranks.length || out.access.roles.length, `${n}: pick at least one rank or role that can see it, or untick "Bot sets who can see it".`);
    return out;
  });
}
router.post("/integrations/discord/servers", A.can("int.discord"), wrap(async (req, res) => {
  const b = req.body || {}, before = await discord.status(), c = await discord.cfg();
  need(c.servers.length < 10, "Up to 10 Discord servers.");
  const guildId = snow(b.guildId, "Server ID"); need(guildId, "Paste the server ID.");
  need(!c.servers.some((x) => x.guildId === guildId), "That server is already added.", 409);
  const sv = discord.normServer({ name: str(b.name, 60), guildId });
  await discord.saveServers([...c.servers, sv], { "discord.lastCheck": null }, req);
  await audited(req, before);
  res.status(201).json({ success: true, server: sv, discord: await discord.status() });
}));
router.put("/integrations/discord/servers/:sid", A.can("int.discord"), wrap(async (req, res) => {
  const b = req.body || {}, before = await discord.status(), c = await discord.cfg(), sv = findServer(c, req.params.sid);
  let ids = false, accessChanged = false;
  if (b.name !== undefined) sv.name = str(b.name, 60);
  if (b.guildId !== undefined) { const g = snow(b.guildId, "Server ID"); need(g, "Paste the server ID."); need(!c.servers.some((x) => x !== sv && x.guildId === g), "That server is already added.", 409); if (g !== sv.guildId) ids = true; sv.guildId = g; }
  if (b.enabled !== undefined) { sv.enabled = !!b.enabled; ids = true; }
  if (b.commands !== undefined) sv.commands = !!b.commands;
  if (b.adminRoles !== undefined) { need(Array.isArray(b.adminRoles) && b.adminRoles.length <= 20, "Pick up to 20 roles."); sv.adminRoles = [...new Set(b.adminRoles.map((v) => snow(v, "Admin role")).filter(Boolean))]; }
  if (b.rankRoles !== undefined) { sv.rankRoles = await rankMap(b.rankRoles); accessChanged = true; }
  if (b.channels !== undefined) {
    const next = await cleanChannels(b.channels), old = new Set(sv.channels.map((x) => x.channelId));
    if (next.some((x) => !old.has(x.channelId))) ids = true;
    sv.channels = next; accessChanged = true;
  }
  if (ids) sv.lastCheck = null;
  await discord.saveServers(c.servers, ids ? { "discord.lastCheck": null } : {}, req);
  await audited(req, before, "Discord server " + discord.label(sv));
  await refresh(req, b.commands !== undefined || ids);
  // new IDs while Discord is on: check them straight away (sending carries on for what already worked)
  let check = null, access = null;
  if (ids && c.enabled && discord.token()) check = await discord.check(req);
  // channels whose access the bot manages: apply right away once the IDs have passed a check
  if (accessChanged && c.enabled && (!ids || (check && check.ok)) && sv.enabled && sv.channels.some((x) => x.access.manage)) access = await discord.syncAccess(sv.id, req).catch((e) => [{ ok: false, error: e.message }]);
  res.json({ success: true, check, access, needsCheck: ids && !(check && check.ok), discord: await discord.status() });
}));
router.delete("/integrations/discord/servers/:sid", A.can("int.discord"), wrap(async (req, res) => {
  const before = await discord.status(), c = await discord.cfg(), sv = findServer(c, req.params.sid);
  if (c.appId && sv.guildId && discord.token()) await discord.call("PUT", `/applications/${c.appId}/guilds/${sv.guildId}/commands`, []).catch(() => {}); // its slash commands go too
  const rest = c.servers.filter((x) => x !== sv);
  await discord.saveServers(rest, rest.some((x) => x.enabled && x.guildId) ? {} : { "discord.lastCheck": null }, req);
  await audited(req, before, "Discord server " + discord.label(sv));
  await refresh(req, false);
  res.json({ success: true, discord: await discord.status() });
}));
const dErr = (e) => { if (e instanceof discord.DiscordError) throw new A.Nope(e.message, e.status >= 400 && e.status < 500 ? 409 : 502); throw e; };
router.get("/integrations/discord/servers/:sid/channels", A.can("int.discord"), wrap(async (req, res) => {
  try { res.json({ success: true, channels: await discord.channels(req.params.sid) }); } catch (e) { dErr(e); }
}));
router.get("/integrations/discord/servers/:sid/roles", A.can("int.discord"), wrap(async (req, res) => {
  try { res.json({ success: true, roles: await discord.roles(req.params.sid) }); } catch (e) { dErr(e); }
}));
router.post("/integrations/discord/servers/:sid/access", A.can("int.discord"), wrap(async (req, res) => {
  const c = await discord.cfg(); findServer(c, req.params.sid);
  need(c.enabled, "Turn Discord on first.", 409);
  try {
    const results = await discord.syncAccess(req.params.sid, req);
    await A.audit(req, "integration.discord.access", { type: "settings", id: "discord", label: "Discord channel access" }, undefined, { results });
    res.json({ success: true, results });
  } catch (e) { dErr(e); }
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
