// The FiveM bridge API: only registered game servers may call it, never a browser or a player.
// Mounted in server.js at /api/ems/v1/bridge, *before* the JSON body parser, because the signature covers the exact
// bytes that were sent. Every request carries:
//   X-PHMC-Server     the server ID registered on EMS Command (FiveM → Game servers)
//   X-PHMC-Time       unix seconds; refused if more than 60 seconds off
//   X-PHMC-Nonce      16–64 hex characters, never reused (kept 10 minutes)
//   X-PHMC-Signature  hex HMAC-SHA256 with key = hex sha256(server secret), over
//                     time + "\n" + nonce + "\n" + METHOD + "\n" + endpoint (e.g. "/heartbeat") + "\n" + body
// The player data comes from the game server's own framework calls (QBCore/Qbox server side). A player can't
// reach this API, so a player can't fake being connected or on duty.
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const { rateLimit } = require("../../lib/rateLimit");
const { User } = require("../../models/ems/core");
const { FiveMServer, IdentityLink, LinkCode, Connection, Heartbeat, BridgeNonce, BridgeCommand, SyncEvent } = require("../../models/ems/fivem");
const A = require("../../lib/ems/auth");
const E = require("../../lib/ems/dutyEngine");
const live = require("../../lib/ems/live");

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const HEX = /^[0-9a-f]+$/;
const hmac = (key, msg) => crypto.createHmac("sha256", key).update(msg).digest("hex");

router.use(express.raw({ type: () => true, limit: "256kb" }));
router.use(rateLimit({ windowMs: 60e3, max: 240, key: (req) => "fivem:" + String(req.get("x-phmc-server") || req.ip), message: "Too many bridge requests." }));
router.use(A.wrap(async (req, res, next) => {
  if (req.method !== "POST") return fail(res, 405, "POST only.");
  const key = String(req.get("x-phmc-server") || ""), t = Number(req.get("x-phmc-time")), nonce = String(req.get("x-phmc-nonce") || "").toLowerCase(), sig = String(req.get("x-phmc-signature") || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(key) || !Number.isFinite(t) || !/^[0-9a-f]{16,64}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(sig)) return fail(res, 401, "Unsigned request.");
  if (Math.abs(Date.now() / 1000 - t) > 60) return fail(res, 401, "Clock is off: check the game server's time (more than 60 seconds apart).");
  const server = await FiveMServer.findOne({ key }).select("+secretHash");
  const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
  const expected = server ? hmac(server.secretHash, `${Math.trunc(t)}\n${nonce}\n${req.method}\n${req.path}\n${raw}`) : hmac("x", "x");
  if (!server || !server.active || !crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sig, "hex"))) return fail(res, 401, "Bad signature or unknown server.");
  try { await BridgeNonce.create({ _id: key + ":" + nonce }); } catch (e) { if (e.code === 11000) return fail(res, 409, "Replayed request."); throw e; }
  const s = await E.cfg();
  if (s.sync === false) return fail(res, 503, "FiveM sync is switched off on EMS Command.");
  try { req.data = raw ? JSON.parse(raw) : {}; } catch (e) { return fail(res, 400, "Body isn't JSON."); }
  if (!req.data || typeof req.data !== "object" || Array.isArray(req.data)) return fail(res, 400, "Body must be an object.");
  req.server = server; req.cfg = s;
  next();
}));
const FW = (v) => (["qbcore", "qbox"].includes(String(v)) ? String(v) : "");
const config = (s) => ({ heartbeatInterval: s.heartbeatInterval, staleTimeout: s.staleTimeout, requireJobDuty: !!s.requireJobDuty, emsJobs: s.emsJobs || [], allowGameClock: s.allowGameClock !== false });

// queued work for characters on this server (notifications, an approved grade change)
async function takeCommands(server) {
  const online = await Connection.distinct("citizenId", { server: server.key, open: true });
  if (!online.length) return [];
  const list = await BridgeCommand.find({ status: "queued", citizenId: { $in: online }, server: { $in: ["", server.key] } }).sort({ createdAt: 1 }).limit(50).lean();
  if (list.length) await BridgeCommand.updateMany({ _id: { $in: list.map((c) => c._id) } }, { $set: { status: "sent", sentAt: new Date(), server: server.key } });
  return list.map((c) => ({ id: String(c._id), citizenId: c.citizenId, type: c.type, data: c.data }));
}

/* ---------- heartbeat: the server is alive, and this is everyone in the game right now ---------- */
router.post("/heartbeat", A.wrap(async (req, res) => {
  const b = req.data, sv = req.server, wasStale = sv.stale;
  // the name command staff gave the server on EMS Command stays; the game's own Config.ServerName is ignored
  sv.framework = FW(b.framework) || sv.framework; sv.resourceVersion = A.str(b.resourceVersion, 20);
  sv.health = b.health && typeof b.health === "object" ? { uptime: Number(b.health.uptime) || 0, maxPlayers: Number(b.health.maxPlayers) || 0, frameworkState: A.str(b.health.frameworkState, 20) } : null;
  sv.playerCount = Math.max(0, Math.min(4096, parseInt(b.playerCount, 10) || 0)); sv.lastHeartbeat = new Date(); sv.stale = false; sv.staleSince = null;
  await sv.save();
  const snap = await E.snapshot(sv, b.players, sv.framework);
  const staff = await Connection.countDocuments({ server: sv.key, open: true, user: { $ne: null } });
  await Heartbeat.create({ server: sv.key, players: sv.playerCount, staff, framework: sv.framework, ok: true, note: wasStale ? "recovered" : "" });
  if (wasStale) { const users = await Connection.distinct("user", { server: sv.key, open: true, user: { $ne: null } }); for (const u of users) await E.reconcile(u, "game server reporting again"); }
  live.toAll("fivem", { server: sv.key });
  res.json({ success: true, recovered: wasStale, players: snap.players, closed: snap.closed, config: config(req.cfg), commands: await takeCommands(sv) });
}));

/* ---------- one player's lifecycle ---------- */
router.post("/player", A.wrap(async (req, res) => {
  const b = req.data, sv = req.server, ev = String(b.event || "");
  const p = b.player || {};
  if (["loaded", "job", "duty", "seen"].includes(ev)) {
    const r = await E.playerSeen(sv, p, FW(b.framework) || sv.framework);
    if (!r) return fail(res, 400, "Player has no citizen ID.");
    return res.json({ success: true, linked: !!r.conn.user, mismatch: !!r.owner.mismatch, state: r.conn.user ? await E.state(r.conn.user) : null });
  }
  if (ev === "unloaded") return res.json({ success: true, closed: await E.playerGone(sv, p.citizenId, "character logged out") });
  if (ev === "dropped") return res.json({ success: true, closed: await E.playerGone(sv, p.citizenId, "left the server" + (b.reason ? ": " + A.str(b.reason, 60) : "")) });
  fail(res, 400, "Unknown event.");
}));

// the member behind a player the game server vouches for (their character must be linked)
async function memberOf(req) {
  const r = await E.playerSeen(req.server, req.data.player || {}, FW(req.data.framework) || req.server.framework);
  if (!r) return { error: "No character loaded." };
  if (r.owner.mismatch) return { error: "This character's link doesn't match your Rockstar licence. Ask command staff to check your link." };
  if (!r.conn.user) return { error: "This character isn't linked to a PHMC EMS account. Ask command staff for a linking code, then use /emslink CODE." };
  const user = await User.findById(r.conn.user);
  if (!user || user.archived) return { error: "Your PHMC EMS account isn't available." };
  return { user, conn: r.conn };
}
const sayState = (st) => !st ? "" : st.counting ? "Eligible hours are counting." : st.emsDuty ? "Not counting yet: " + st.why.join(", ") + "." : "You're off PHMC duty.";

/* ---------- /emsclockin, /emsclockout, /emsduty, /emsstatus from the game ---------- */
router.post("/duty", A.wrap(async (req, res) => {
  const action = String(req.data.action || "");
  if (!["on", "off", "status"].includes(action)) return fail(res, 400, "Unknown action.");
  const m = await memberOf(req);
  if (m.error) return res.json({ success: false, message: m.error });
  try {
    if (action === "on") { const r = await E.clockIn(m.user, "game", m.user); return res.json({ success: true, message: "PHMC EMS duty ON. " + sayState(r.state), state: r.state }); }
    if (action === "off") { const r = await E.clockOut(m.user, "game", m.user); return res.json({ success: true, message: `PHMC EMS duty OFF. Eligible time this session: ${fmt(r.eligibleSeconds)}.`, state: r.state, eligibleSeconds: r.eligibleSeconds }); }
    const st = await E.state(m.user._id);
    return res.json({ success: true, message: `${m.user.fullName}: PHMC duty ${st.emsDuty ? "ON" : "OFF"} · job ${st.job || "-"} (${st.jobDuty ? "on duty" : "off duty"}) · ${sayState(st)}`, state: st });
  } catch (e) { if (e instanceof E.DutyError) return res.json({ success: false, message: e.message }); throw e; }
}));
const fmt = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };

/* ---------- dispatch: a call from the game (a 911 script, a panic button, an alert), and units responding ---------- */
// body: { externalId?, title, type?, priority?, location?, postal?, coords?: {x,y,z}, details?, caller? }
router.post("/calls", A.wrap(async (req, res) => {
  const s = await A.settings();
  if (s.modules && s.modules.dispatch === false) return fail(res, 403, "Dispatch is switched off on EMS Command.");
  const D = require("./dispatch");
  try {
    const { call, duplicate } = await D.createCall(req.data, { source: "fivem", server: req.server.key, externalId: A.str(req.data.externalId, 60) });
    res.status(duplicate ? 200 : 201).json({ success: true, duplicate, call: { id: String(call._id), ref: D.label(call), status: call.status } });
  } catch (e) { if (e instanceof A.Nope) return fail(res, e.status || 400, e.message); throw e; }
}));
// body: { player, call: number, action: "attach" | "status", status? }   → /emsattach 12, /emsunit "On scene"
router.post("/calls/respond", A.wrap(async (req, res) => {
  const s = await A.settings();
  if (s.modules && s.modules.dispatch === false) return res.json({ success: false, message: "Dispatch is switched off." });
  const m = await memberOf(req);
  if (m.error) return res.json({ success: false, message: m.error });
  const { perms } = await A.load(m.user);
  if (!perms.has("dispatch.view")) return res.json({ success: false, message: "Your PHMC rank can't take calls." });
  const D = require("./dispatch"), n = parseInt(req.data.call, 10), act = String(req.data.action || "");
  const call = Number.isFinite(n) ? await D.Call.findOne({ number: n }) : await D.Call.findOne({ status: "Assigned", units: { $elemMatch: { user: m.user._id, status: { $ne: "Cleared" } } } });
  if (!call) return res.json({ success: false, message: Number.isFinite(n) ? `No call ${n}.` : "You're not on a call." });
  try {
    if (act === "attach") await D.attach(call, m.user, m.user);
    else if (act === "status") await D.unitStatus(call, m.user._id, String(req.data.status || ""), m.user);
    else return fail(res, 400, "Unknown action.");
    res.json({ success: true, message: `${D.label(call)}: ${act === "attach" ? "attached" : String(req.data.status)}.`, call: { ref: D.label(call), title: call.title, location: call.location, postal: call.postal, coords: call.coords || null } });
  } catch (e) { if (e instanceof A.Nope) return res.json({ success: false, message: e.message }); throw e; }
}));

/* ---------- /emslink CODE: the player proves the character is theirs ---------- */
router.post("/link", A.wrap(async (req, res) => {
  const code = String(req.data.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z0-9]{8}$/.test(code)) return res.json({ success: false, message: "That isn't a linking code. It's 8 letters and numbers." });
  const p = req.data.player || {}, citizenId = A.str(p.citizenId, 32);
  if (!citizenId) return res.json({ success: false, message: "Load a character first." });
  const c = await LinkCode.findOneAndDelete({ codeHash: A.sha("link:" + code), expiresAt: { $gt: new Date() } });
  if (!c) return res.json({ success: false, message: "That code is wrong, already used or expired. Ask command staff for a new one." });
  const user = await User.findById(c.user);
  if (!user || user.archived) return res.json({ success: false, message: "That EMS account isn't available." });
  const taken = await IdentityLink.findOne({ citizenId, active: true }).lean();
  if (taken && String(taken.user) !== String(user._id)) return res.json({ success: false, message: "This character is already linked to another PHMC member. Command staff must unlink it first." });
  const licenseHash = /^[0-9a-f]{64}$/.test(String(p.licenseHash || "")) ? String(p.licenseHash) : E.hashLicense(A.str(p.license, 80)), charName = A.str(p.name, 80);
  if (taken) await IdentityLink.updateOne({ _id: taken._id }, { $set: { verifiedAt: new Date(), licenseHash: licenseHash || taken.licenseHash, charName: charName || taken.charName, server: req.server.key } });
  else await IdentityLink.create({ user: user._id, citizenId, licenseHash, charName, server: req.server.key, verifiedAt: new Date(), linkedBy: c.by, linkedByName: c.byName, how: "code" });
  await SyncEvent.create({ _id: E.uuid(), syncId: E.uuid(), kind: "link", source: "game", actor: c.by, actorName: c.byName || "", target: user._id, targetName: user.fullName, after: { citizenId, charName, server: req.server.key }, status: "applied", detail: "linked with a code in the game" });
  await A.audit({ ems: null, ip: "game:" + req.server.key, headers: {} }, "fivem.link", { type: "user", id: user._id, label: user.fullName, actorName: `game server ${req.server.name}` }, undefined, { citizenId, charName }, "linked with a code typed in the game");
  await E.playerSeen(req.server, p, req.server.framework);
  res.json({ success: true, message: `Linked ${charName || citizenId} to ${user.fullName} (${user.emsId}).` });
}));

/* ---------- results of commands the server ran ---------- */
router.post("/commands/ack", A.wrap(async (req, res) => {
  const list = Array.isArray(req.data.results) ? req.data.results.slice(0, 100) : [];
  for (const r of list) {
    if (!A.OID.test(String(r.id))) continue;
    const c = await BridgeCommand.findOneAndUpdate({ _id: r.id, server: req.server.key, status: "sent" }, { $set: { status: r.ok ? "done" : "failed", result: A.str(r.result, 200), doneAt: new Date() } }, { new: true }).lean();
    if (c && c.syncId && c.type === "setGrade") await SyncEvent.updateOne({ syncId: c.syncId, kind: "grade" }, { $set: { status: r.ok ? "applied" : "failed", detail: A.str(r.result, 200) } });
  }
  res.json({ success: true });
}));

module.exports = router;
