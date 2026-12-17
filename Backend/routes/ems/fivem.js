// EMS Command pages for the FiveM ↔ Discord link (signed in): the FiveM monitor, game servers and their keys, duty
// rules, game-character links, Discord rank roles, and the sync log with approvals. Nothing here is reachable by a
// game server; that is routes/ems/bridge.js.
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const { User, Rank, Setting } = require("../../models/ems/core");
const { Duty } = require("../../models/ems/ops");
const { FiveMServer, IdentityLink, LinkCode, Connection, Segment, Heartbeat, BridgeCommand, SyncEvent } = require("../../models/ems/fivem");
const A = require("../../lib/ems/auth");
const E = require("../../lib/ems/dutyEngine");
const D = require("../../lib/ems/discord");
const R = require("../../lib/ems/ranks");
const V = require("./views");
const { need, wrap, str, OID } = A;
const iso = V.iso;

/* ======================= monitor ======================= */
router.get("/fivem/monitor", A.can("fivem.monitor"), wrap(async (req, res) => {
  const s = await E.cfg(), now = new Date();
  const [servers, conns, duty, segs, ranks] = await Promise.all([
    FiveMServer.find().sort({ createdAt: 1 }).lean(), Connection.find({ open: true }).lean(), Duty.find({ open: true }).lean(), Segment.find({ open: true }).lean(), Rank.find().lean(),
  ]);
  const ids = [...new Set([...conns.filter((c) => c.user).map((c) => String(c.user)), ...duty.map((d) => String(d.user))])];
  const users = Object.fromEntries((await User.find({ _id: { $in: ids } }).select("fullName emsId callSign rank status").lean()).map((u) => [String(u._id), u]));
  const rk = Object.fromEntries(ranks.map((r) => [String(r._id), r])), sv = Object.fromEntries(servers.map((x) => [x.key, x]));
  const rows = ids.map((id) => {
    const u = users[id]; if (!u) return null;
    const c = conns.filter((x) => String(x.user) === id).sort((a, b) => b.lastSeen - a.lastSeen)[0], d = duty.find((x) => String(x.user) === id), g = segs.find((x) => String(x.user) === id);
    const server = c ? sv[c.server] : null;
    return {
      member: { id, fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "" }, rank: V.rankView(rk[String(u.rank)]),
      framework: c ? c.framework : "", job: c ? c.job : "", grade: c ? c.gradeName || String(c.grade) : "", jobDuty: c ? c.jobDuty : null, character: c ? c.charName : "",
      emsDuty: !!d, emsDutySince: d ? iso(d.start) : null, via: d ? d.via || "web" : null,
      fivem: c ? (server && !server.stale ? "connected" : "stale") : "offline", server: server ? server.name : "", lastSeen: c ? iso(c.lastSeen) : null,
      counting: !!g, countingSince: g ? iso(g.start) : null, eligibleSeconds: g ? Math.round((now - g.start) / 1000) : 0,
    };
  }).filter(Boolean).sort((a, b) => ((a.rank || {}).order || 99) - ((b.rank || {}).order || 99));
  const lastSync = await SyncEvent.findOne().sort({ at: -1 }).select("at").lean();
  res.json({
    success: true, now: iso(now),
    rules: { requireFiveM: !!s.requireFiveM, requiredSince: iso(s.requiredSince), requireJobDuty: !!s.requireJobDuty, emsJobs: s.emsJobs, staleTimeout: s.staleTimeout, heartbeatInterval: s.heartbeatInterval, sync: s.sync !== false },
    servers: servers.map((x) => ({ key: x.key, name: x.name, active: x.active, framework: x.framework, resourceVersion: x.resourceVersion, playerCount: x.playerCount, lastHeartbeat: iso(x.lastHeartbeat), stale: x.stale, staleSince: iso(x.staleSince), health: x.health, staff: conns.filter((c) => c.server === x.key && c.user).length })),
    counts: { players: servers.filter((x) => !x.stale).reduce((a, x) => a + (x.playerCount || 0), 0), staffInGame: rows.filter((r) => r.fivem === "connected").length, onDuty: duty.length, counting: segs.length, inGameNotOnDuty: rows.filter((r) => r.fivem === "connected" && !r.emsDuty).length, onDutyOffline: rows.filter((r) => r.emsDuty && r.fivem !== "connected").length, unlinked: conns.filter((c) => !c.user).length },
    rows, lastSync: lastSync ? iso(lastSync.at) : null,
  });
}));
router.get("/fivem/heartbeats", A.can("fivem.monitor"), wrap(async (req, res) => {
  const key = str(req.query.server, 31);
  const list = await Heartbeat.find(key ? { server: key } : {}).sort({ at: -1 }).limit(60).lean();
  res.json({ success: true, items: list.map((h) => ({ server: h.server, at: iso(h.at), players: h.players, staff: h.staff, framework: h.framework, note: h.note || "" })) });
}));

/* ======================= game servers (Director / int.fivem) ======================= */
const newSecret = () => crypto.randomBytes(32).toString("base64url");
const serverView = (x) => ({ key: x.key, name: x.name, active: x.active, framework: x.framework, resourceVersion: x.resourceVersion, lastHeartbeat: iso(x.lastHeartbeat), stale: x.stale, playerCount: x.playerCount, createdAt: iso(x.createdAt) });
router.get("/fivem/servers", A.can("int.fivem"), wrap(async (req, res) => res.json({ success: true, items: (await FiveMServer.find().sort({ createdAt: 1 }).lean()).map(serverView) })));
router.post("/fivem/servers", A.can("int.fivem"), wrap(async (req, res) => {
  const b = req.body || {}, key = str(b.key, 31).toLowerCase(), name = str(b.name, 60);
  need(/^[a-z0-9][a-z0-9-]{1,30}$/.test(key), "Server ID: 2 to 31 lowercase letters, numbers or dashes (e.g. phmc-main).");
  need(name.length >= 2, "Give the server a name.");
  need((await FiveMServer.countDocuments()) < 10, "At most 10 game servers.");
  need(!(await FiveMServer.exists({ key })), "That server ID is taken.", 409);
  const secret = newSecret();
  const x = await FiveMServer.create({ key, name, secretHash: A.sha(secret), createdBy: req.ems.user._id });
  await A.audit(req, "fivem.server.create", { type: "fivem", id: key, label: name });
  res.status(201).json({ success: true, server: serverView(x), secret, message: "Copy the key now: it is shown only once." });
}));
router.post("/fivem/servers/:key/rotate", A.can("int.fivem"), wrap(async (req, res) => {
  const x = await FiveMServer.findOne({ key: str(req.params.key, 31) }); need(x, "No such server.", 404);
  const secret = newSecret(); x.secretHash = A.sha(secret); await x.save();
  await A.audit(req, "fivem.server.rotate", { type: "fivem", id: x.key, label: x.name }, undefined, undefined, "new key; the old one stopped working");
  res.json({ success: true, secret, message: "New key made. The old key no longer works: update config.lua on the game server." });
}));
router.put("/fivem/servers/:key", A.can("int.fivem"), wrap(async (req, res) => {
  const x = await FiveMServer.findOne({ key: str(req.params.key, 31) }); need(x, "No such server.", 404);
  const b = req.body || {}, before = serverView(x);
  if (b.name !== undefined) { need(str(b.name, 60).length >= 2, "Give the server a name."); x.name = str(b.name, 60); }
  if (b.active !== undefined) x.active = !!b.active;
  await x.save();
  if (!x.active) { // a switched-off server's players stop counting now
    const open = await Connection.find({ server: x.key, open: true }).lean();
    for (const c of open) await E.closeConnection(c, new Date(), "game server switched off on EMS Command");
  }
  await A.audit(req, "fivem.server.update", { type: "fivem", id: x.key, label: x.name }, before, serverView(x));
  res.json({ success: true, server: serverView(x) });
}));

/* ======================= duty rules ======================= */
const ruleView = (s, ranks) => ({
  requireFiveM: !!s.requireFiveM, requiredSince: iso(s.requiredSince), requireJobDuty: !!s.requireJobDuty, emsJobs: s.emsJobs || [],
  allowWebClock: s.allowWebClock !== false, allowDiscordClock: s.allowDiscordClock !== false, allowGameClock: s.allowGameClock !== false,
  heartbeatInterval: s.heartbeatInterval, staleTimeout: s.staleTimeout, gradeSync: !!s.gradeSync, gradeMap: s.gradeMap || {}, sync: s.sync !== false,
  ranks: ranks ? ranks.map((r) => ({ id: String(r._id), name: r.name })) : undefined,
});
router.get("/fivem/settings", A.can("int.fivem"), wrap(async (req, res) => res.json({ success: true, settings: ruleView(await E.cfg(), await Rank.find().sort({ order: 1 }).lean()) })));
router.put("/fivem/settings", A.can("int.fivem"), wrap(async (req, res) => {
  const b = req.body || {}, s = await E.cfg(), set = {}, before = ruleView(s);
  for (const k of ["requireJobDuty", "allowWebClock", "allowDiscordClock", "allowGameClock", "gradeSync", "sync"]) if (b[k] !== undefined) set["fivem." + k] = !!b[k];
  if (b.requireFiveM !== undefined && !!b.requireFiveM !== !!s.requireFiveM) {
    if (b.requireFiveM) need(await FiveMServer.exists({ active: true, stale: false }), "No game server is reporting yet. Install the bridge and wait for its first heartbeat before requiring FiveM.", 409);
    set["fivem.requireFiveM"] = !!b.requireFiveM; set["fivem.requiredSince"] = b.requireFiveM ? new Date() : null;
  }
  if (b.emsJobs !== undefined) {
    const jobs = (Array.isArray(b.emsJobs) ? b.emsJobs : String(b.emsJobs).split(",")).map((j) => str(j, 40).toLowerCase()).filter(Boolean);
    need(jobs.length >= 1 && jobs.length <= 10 && jobs.every((j) => /^[a-z0-9_-]{2,40}$/.test(j)), "Give 1 to 10 job names (like ambulance), letters, numbers, _ or -.");
    set["fivem.emsJobs"] = [...new Set(jobs)];
  }
  if (b.heartbeatInterval !== undefined) { const n = parseInt(b.heartbeatInterval, 10); need(n >= 10 && n <= 300, "Heartbeat: 10 to 300 seconds."); set["fivem.heartbeatInterval"] = n; }
  if (b.staleTimeout !== undefined) { const n = parseInt(b.staleTimeout, 10); need(n >= 30 && n <= 900, "Stale timeout: 30 to 900 seconds."); set["fivem.staleTimeout"] = n; }
  const hbi = set["fivem.heartbeatInterval"] || s.heartbeatInterval, sto = set["fivem.staleTimeout"] || s.staleTimeout;
  need(sto >= hbi * 2, "The stale timeout must be at least twice the heartbeat interval, or one late heartbeat would pause everyone.");
  if (b.gradeMap !== undefined) {
    const valid = new Set((await Rank.find().select("_id").lean()).map((r) => String(r._id))), out = {};
    for (const [k, v] of Object.entries(b.gradeMap || {})) {
      if (!valid.has(k) || !v || v.job === "" || v.job == null) continue;
      const job = str(v.job, 40).toLowerCase(), grade = parseInt(v.grade, 10);
      need(/^[a-z0-9_-]{2,40}$/.test(job) && Number.isInteger(grade) && grade >= 0 && grade <= 50, "Each grade mapping needs a job name and a grade number 0 to 50.");
      out[k] = { job, grade };
    }
    set["fivem.gradeMap"] = out;
  }
  if (set["fivem.gradeSync"]) need(Object.keys(set["fivem.gradeMap"] || s.gradeMap || {}).length, "Map at least one rank to a job grade before switching grade sync on.");
  need(Object.keys(set).length, "Nothing to change.");
  await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear();
  const after = await E.cfg();
  // rules changed: bring everyone's counting in line now
  const users = new Set([...(await Duty.distinct("user", { open: true })), ...(await Connection.distinct("user", { open: true, user: { $ne: null } }))].map(String));
  for (const u of users) await E.reconcile(u, "duty rules changed");
  await A.audit(req, "fivem.settings", { type: "settings", id: "fivem", label: "FiveM duty rules" }, before, ruleView(after));
  res.json({ success: true, settings: ruleView(after) });
}));

/* ======================= game-character links ======================= */
const linkView = (l) => ({ id: String(l._id), citizenId: l.citizenId, charName: l.charName, server: l.server, active: l.active, verified: !!l.verifiedAt, verifiedAt: iso(l.verifiedAt), how: l.how, linkedByName: l.linkedByName || "", createdAt: iso(l.createdAt), unlinkedAt: iso(l.unlinkedAt), unlinkedByName: l.unlinkedByName || "", unlinkReason: l.unlinkReason || "" });
async function targetFor(req, id, allowSelf) {
  need(OID.test(String(id)), "No such member.", 404);
  const u = await User.findById(id); need(u && !u.archived, "No such member.", 404);
  const self = String(u._id) === String(req.ems.user._id);
  need((allowSelf && self) || req.ems.user.isDirector || (!self && await A.outranks(req, u)), self ? "Ask command staff to link your character." : "You can only manage links for members below your rank.", 403);
  return u;
}
router.get("/members/:id/links", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  need(String(req.params.id) === String(req.ems.user._id) || A.has(req, "fivem.link") || A.has(req, "fivem.monitor"), "You don't have permission to see that.", 403);
  const list = await IdentityLink.find({ user: req.params.id }).sort({ createdAt: -1 }).limit(30).lean();
  const u = await User.findById(req.params.id).select("discordId discordName").lean();
  res.json({ success: true, discordId: u ? u.discordId || null : null, items: list.map(linkView), canManage: A.has(req, "fivem.link") });
}));
// a code the member types in the game (/emslink CODE): the game server confirms the character is really theirs
router.post("/members/:id/link-code", A.can("fivem.link"), wrap(async (req, res) => {
  const u = await targetFor(req, req.params.id, true);
  await LinkCode.deleteMany({ user: u._id });
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let code = "";
  for (const b of crypto.randomBytes(8)) code += alphabet[b % alphabet.length];
  await LinkCode.create({ user: u._id, codeHash: A.sha("link:" + code), by: req.ems.user._id, byName: req.ems.user.fullName, expiresAt: new Date(Date.now() + 30 * 60e3) });
  await A.audit(req, "fivem.link-code", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true, code, expiresInMinutes: 30, message: `In the game, on the character to link, type: /emslink ${code}` });
}));
// characters in the game right now that nobody has linked (the game server vouches for these)
router.get("/fivem/unlinked", A.can("fivem.link"), wrap(async (req, res) => {
  const list = await Connection.find({ open: true, user: null }).sort({ connectedAt: -1 }).limit(100).lean();
  const sv = Object.fromEntries((await FiveMServer.find().lean()).map((x) => [x.key, x]));
  const taken = new Set((await IdentityLink.find({ citizenId: { $in: list.map((c) => c.citizenId) }, active: true }).select("citizenId").lean()).map((l) => l.citizenId));
  res.json({ success: true, items: list.map((c) => ({ id: String(c._id), citizenId: c.citizenId, charName: c.charName, job: c.job, server: (sv[c.server] || {}).name || c.server, since: iso(c.connectedAt), linkedElsewhere: taken.has(c.citizenId) })) });
}));
router.post("/members/:id/links", A.can("fivem.link"), wrap(async (req, res) => {
  const u = await targetFor(req, req.params.id, false), b = req.body || {};
  need(OID.test(String(b.connection)), "Pick a character that is in the game now.");
  const c = await Connection.findOne({ _id: b.connection, open: true }).lean(); need(c, "That character isn't in the game any more.", 409);
  const taken = await IdentityLink.findOne({ citizenId: c.citizenId, active: true }).lean();
  need(!taken, String(taken && taken.user) === String(u._id) ? "Already linked." : "That character is linked to another member. Unlink it there first.", 409);
  const l = await IdentityLink.create({ user: u._id, citizenId: c.citizenId, licenseHash: c.licenseHash, charName: c.charName, server: c.server, verifiedAt: new Date(), linkedBy: req.ems.user._id, linkedByName: req.ems.user.fullName, how: "picked" });
  await Connection.updateOne({ _id: c._id }, { $set: { user: u._id } });
  await SyncEvent.create({ _id: E.uuid(), syncId: E.uuid(), kind: "link", source: "web", actor: req.ems.user._id, actorName: req.ems.user.fullName, target: u._id, targetName: u.fullName, after: { citizenId: c.citizenId, charName: c.charName }, status: "applied", detail: "picked from characters in the game" });
  await A.audit(req, "fivem.link", { type: "user", id: u._id, label: u.fullName }, undefined, { citizenId: c.citizenId, charName: c.charName });
  await E.reconcile(u._id, "character linked");
  res.status(201).json({ success: true, link: linkView(l) });
}));
router.delete("/links/:id", A.can("fivem.link"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such link.", 404);
  const l = await IdentityLink.findOne({ _id: req.params.id, active: true }); need(l, "No such link.", 404);
  const u = await targetFor(req, l.user, false), reason = str((req.body || {}).reason, 200);
  need(reason.length >= 3, "Give a reason.");
  l.active = false; l.unlinkedAt = new Date(); l.unlinkedBy = req.ems.user._id; l.unlinkedByName = req.ems.user.fullName; l.unlinkReason = reason; await l.save();
  await Connection.updateMany({ citizenId: l.citizenId, open: true, user: u._id }, { $set: { user: null } });
  await SyncEvent.create({ _id: E.uuid(), syncId: E.uuid(), kind: "link", source: "web", actor: req.ems.user._id, actorName: req.ems.user.fullName, target: u._id, targetName: u.fullName, before: { citizenId: l.citizenId }, status: "applied", detail: "unlinked: " + reason });
  await A.audit(req, "fivem.unlink", { type: "user", id: u._id, label: u.fullName }, { citizenId: l.citizenId, charName: l.charName }, undefined, reason);
  await E.reconcile(u._id, "character unlinked");
  res.json({ success: true });
}));

/* ======================= sync log and approvals ======================= */
const evView = (e) => ({ id: e._id, kind: e.kind, source: e.source, status: e.status, actorName: e.actorName || "", actorDiscord: e.actorDiscord || "", target: e.target ? String(e.target) : null, targetName: e.targetName || "", before: e.before, after: e.after, detail: e.detail || "", at: iso(e.at), decidedByName: e.decidedByName || "", decidedAt: iso(e.decidedAt) });
router.get("/sync/events", wrap(async (req, res) => {
  need(A.has(req, "int.synclogs") || A.has(req, "sync.approve") || A.has(req, "fivem.monitor"), "You don't have permission to see that.", 403);
  const q = req.query, f = {};
  if (["applied", "pending", "approved", "rejected", "echo", "failed", "ignored"].includes(q.status)) f.status = q.status;
  else f.status = { $ne: "echo" }; // the bot's own expected echoes: shown only when asked for
  if (["rank", "duty", "link", "grade"].includes(q.kind)) f.kind = q.kind;
  const list = await SyncEvent.find(f).sort({ at: -1 }).limit(Math.min(200, Number(q.limit) || 100)).lean();
  const ranks = Object.fromEntries((await Rank.find().select("name").lean()).map((r) => [String(r._id), r.name]));
  res.json({ success: true, items: list.map(evView), ranks, pending: await SyncEvent.countDocuments({ status: "pending" }), failed: await SyncEvent.countDocuments({ status: "failed", at: { $gt: new Date(Date.now() - 7 * 864e5) } }) });
}));
router.post("/sync/events/:id/:act(approve|reject)", A.can("sync.approve"), wrap(async (req, res) => {
  const e = await SyncEvent.findOne({ _id: str(req.params.id, 40), status: "pending", kind: "rank" }); need(e, "That request was already decided.", 409);
  const user = await User.findById(e.target); need(user && !user.archived, "That member no longer exists.", 409);
  const c = await D.cfg(), bot = require("../../lib/ems/discordBot");
  const note = str((req.body || {}).note, 300);
  if (req.params.act === "approve") {
    const rank = await Rank.findById(e.after && e.after.rank).lean(); need(rank, "That rank no longer exists.", 409);
    need(String(user.rank) === String(e.before && e.before.rank), "Their rank changed since. Reject this one.", 409);
    const why = await R.mayChange(req.ems.user, user, rank); need(!why, "You can't approve this: " + why + ".", 403);
    const sv = D.serverByGuild(c, e.after.guild || "") || D.live(c)[0];
    await R.applyFromDiscord(user, rank, req.ems.user, "approved on EMS Command" + (note ? ": " + note : ""), e.syncId, sv ? sv.guildId : "");
    if (sv && e.after.oldRole && user.discordId && D.token()) await bot.removeRole(user, e.after.oldRole, sv, e.syncId);
  } else {
    need(note.length >= 3, "Give a reason.");
    const sv = D.serverByGuild(c, (e.after && e.after.guild) || "") || D.live(c)[0];
    if (sv && user.discordId && D.token() && e.after && e.after.role) await bot.putBack(user, e.after.role, sv.rankRoles[String(user.rank)], sv);
  }
  e.status = req.params.act === "approve" ? "approved" : "rejected"; e.decidedBy = req.ems.user._id; e.decidedByName = req.ems.user.fullName; e.decidedAt = new Date(); if (note) e.detail = (e.detail + " · " + note).slice(0, 500);
  await e.save();
  await A.audit(req, "sync." + req.params.act, { type: "user", id: user._id, label: user.fullName }, e.before, e.after, note);
  res.json({ success: true, event: evView(e.toObject()) });
}));
// bridge work (notifications, grade changes): see what failed and send it again
router.get("/fivem/commands", A.can("int.fivem"), wrap(async (req, res) => {
  const list = await BridgeCommand.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, items: list.map((c) => ({ id: String(c._id), citizenId: c.citizenId, type: c.type, data: c.data, status: c.status, result: c.result, createdAt: iso(c.createdAt), doneAt: iso(c.doneAt) })) });
}));
router.post("/fivem/commands/:id/retry", A.can("int.fivem"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such item.", 404);
  const c = await BridgeCommand.findOneAndUpdate({ _id: req.params.id, status: { $in: ["failed", "sent"] } }, { $set: { status: "queued", result: "" } }, { new: true }); need(c, "Only failed or unanswered items can be sent again.", 409);
  await A.audit(req, "fivem.command.retry", { type: "fivem", id: String(c._id), label: c.type });
  res.json({ success: true });
}));

/* ======================= Discord rank roles ======================= */
router.get("/integrations/discord/roles", A.can("int.discord"), wrap(async (req, res) => {
  try { res.json({ success: true, roles: await D.roles(req.query.server) }); } catch (e) { if (e instanceof D.DiscordError) throw new A.Nope(e.message, e.status >= 400 && e.status < 500 ? 409 : 502); throw e; }
}));
router.post("/integrations/discord/rank-roles/create", A.can("int.discord"), wrap(async (req, res) => {
  const ranks = await Rank.find().sort({ order: 1 }).lean();
  try {
    const r = await D.createRankRoles(ranks, req, (req.body || {}).server || req.query.server);
    await A.audit(req, "integration.discord.roles", { type: "settings", id: "discord", label: "Discord rank roles" }, undefined, { made: r.made });
    res.json({ success: true, made: r.made, rankRoles: r.rankRoles });
  } catch (e) { if (e instanceof D.DiscordError) throw new A.Nope(e.status === 403 ? "The bot needs the Manage Roles permission, and its own role must be above where the rank roles go (Server Settings → Roles: drag the bot's role up)." : e.message, 409); throw e; }
}));
// bring every linked member's Discord rank role in line with their website rank (website is authoritative)
router.post("/integrations/discord/rank-roles/sync-all", A.can("int.discord"), wrap(async (req, res) => {
  const c = await D.cfg(); need(c.enabled && D.live(c).length, "Turn Discord on first.", 409);
  const users = await User.find({ archived: false, discordId: { $type: "string" }, status: { $nin: ["Terminated"] } });
  let ok = 0, failed = 0, skipped = 0;
  for (const u of users) { const r = await D.alignMember(u, req); if (r.ok) ok++; else if (r.skipped) skipped++; else failed++; }
  await A.audit(req, "integration.discord.sync-all", { type: "settings", id: "discord", label: "Discord rank roles" }, undefined, { ok, failed, skipped });
  res.json({ success: true, ok, failed, skipped });
}));

module.exports = router;
