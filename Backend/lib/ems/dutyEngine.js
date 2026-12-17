// The one duty engine for every platform (website, Discord, the game). Nobody else decides when hours count.
//
//   PHMC duty      ON / OFF     an open emsDutySessions record (switched by /duty/clock-in, /clockin, /emsclockin)
//   FiveM          CONNECTED    an open emsFiveMConnections record on a game server whose heartbeat is current
//   identity       VERIFIED     that character has an active, game-verified link to this member
//   account        ACTIVE       the member's status is Active
//   job            EMS job      the character's framework job is one of the configured EMS jobs
//   job duty       ON           the framework's own duty flag (required in MODE A, only shown in MODE B)
//
// Only when every required condition holds does an eligible segment (emsDutySegments) stay open. Whenever one stops,
// the segment is closed at the moment it stopped (or, if the game server went quiet, at the last time it reported the
// player), so time is never invented for a gap. Reconciling is idempotent: running it twice changes nothing.
//
// Which hours "count" (reports, minimum hours, promotions): before the Director turns on "require FiveM", PHMC duty
// sessions count as they always have. From that moment (fivem.requiredSince) only eligible segments count; hours
// recorded before it are kept and shown as "website (before FiveM)".
const crypto = require("crypto");
const { User, Rank } = require("../../models/ems/core");
const { Duty } = require("../../models/ems/ops");
const { FiveMServer, IdentityLink, Connection, Segment, BridgeCommand, SyncEvent } = require("../../models/ems/fivem");
const A = require("./auth");
const live = require("./live");

const cfg = async () => { const s = await A.settings(); return Object.assign({ requireFiveM: false, requireJobDuty: true, emsJobs: ["ambulance"], staleTimeout: 90, heartbeatInterval: 30, allowWebClock: true, allowDiscordClock: true, allowGameClock: true, sync: true }, s.fivem || {}); };
const uuid = () => crypto.randomUUID();
const VIA = { web: "website", discord: "Discord", game: "in game", added: "added by command" };

const REASONS = {
  emsDuty: "PHMC duty is off", connected: "not connected to the game server", active: "account isn't active",
  verified: "character isn't linked and verified", emsJob: "not on an EMS job in the game", jobDuty: "framework job duty is off",
};

// the member's current state and whether hours are counting. Never changes anything.
async function evaluate(userId, s) {
  s = s || await cfg();
  const [u, duty, conn] = await Promise.all([
    User.findById(userId).select("fullName status archived discordId rank").lean(),
    Duty.findOne({ user: userId, open: true }).lean(),
    Connection.findOne({ user: userId, open: true }).sort({ lastSeen: -1 }).lean(),
  ]);
  if (!u) return null;
  const server = conn ? await FiveMServer.findOne({ key: conn.server }).lean() : null;
  const link = conn ? await IdentityLink.findOne({ user: userId, citizenId: conn.citizenId, active: true, verifiedAt: { $ne: null } }).lean() : null;
  const c = {
    emsDuty: !!duty,
    connected: !!(conn && server && server.active && !server.stale),
    active: u.status === "Active" && !u.archived,
    verified: !!link,
    emsJob: !!(conn && (s.emsJobs || []).includes(conn.job)),
    jobDuty: !!(conn && conn.jobDuty),
  };
  const need = ["emsDuty", "connected", "active", "verified", "emsJob"].concat(s.requireJobDuty ? ["jobDuty"] : []);
  const failing = need.filter((k) => !c[k]);
  // out of the game, the in-game checks can't be judged: say only that the player isn't connected
  const shown = c.connected ? failing : failing.filter((k) => !["verified", "emsJob", "jobDuty"].includes(k));
  return { user: u, duty, conn, server, link, conditions: c, required: need, eligible: !failing.length, why: shown.map((k) => REASONS[k]) };
}

async function closeSegment(seg, at, reason) {
  const end = new Date(Math.max(+seg.start, +at));
  const r = await Segment.updateOne({ _id: seg._id, open: true }, { $set: { open: false, end, endReason: String(reason || "").slice(0, 120), seconds: Math.round((end - seg.start) / 1000) } });
  return r.modifiedCount > 0;
}

// bring the member's eligible segment in line with the facts. `at` is when the change happened (defaults to now);
// `endAt` lets a lost-contact close use the last time the game server saw the player.
async function reconcile(userId, reason, opts = {}) {
  const s = await cfg(), now = new Date();
  const ev = await evaluate(userId, s);
  if (!ev) return null;
  const open = await Segment.findOne({ user: userId, open: true });
  if (open && (!ev.eligible || String(open.connection) !== String(ev.conn && ev.conn._id) || String(open.duty) !== String(ev.duty && ev.duty._id))) {
    const endAt = opts.endAt || (!ev.conditions.connected && ev.conn && ev.server && ev.server.stale ? ev.conn.lastSeen : now);
    await closeSegment(open, endAt, ev.eligible ? "character or duty session changed" : (reason ? reason + ": " : "") + ev.why.join(", "));
  }
  let seg = ev.eligible ? await Segment.findOne({ user: userId, open: true }).lean() : null;
  if (ev.eligible && !seg) {
    try {
      seg = (await Segment.create({
        user: userId, duty: ev.duty._id, connection: ev.conn._id, server: ev.conn.server, citizenId: ev.conn.citizenId, discordId: ev.user.discordId || "",
        activatedVia: ev.duty.via || "web", framework: ev.conn.framework, job: ev.conn.job, jobDuty: ev.conn.jobDuty, connectedAt: ev.conn.connectedAt, start: now,
      })).toObject();
    } catch (e) { if (e.code !== 11000) throw e; seg = await Segment.findOne({ user: userId, open: true }).lean(); } // a parallel call already opened it
  }
  const view = stateView(ev, seg);
  live.toUsers([userId], "duty", view);
  live.toAll("fivem", { member: String(userId) });
  return view;
}

function stateView(ev, seg) {
  return {
    member: { id: String(ev.user._id), fullName: ev.user.fullName },
    emsDuty: ev.conditions.emsDuty, emsDutySince: ev.duty ? ev.duty.start : null, via: ev.duty ? ev.duty.via || "web" : null,
    fivem: ev.conditions.connected ? "connected" : ev.conn ? "stale" : "offline",
    server: ev.server ? ev.server.name : "", framework: ev.conn ? ev.conn.framework : "", job: ev.conn ? ev.conn.job : "", grade: ev.conn ? ev.conn.gradeName || String(ev.conn.grade) : "",
    jobDuty: ev.conn ? ev.conn.jobDuty : null, verified: ev.conditions.verified, active: ev.conditions.active,
    counting: !!seg, countingSince: seg ? seg.start : null, required: ev.required, why: ev.eligible ? [] : ev.why,
  };
}
async function state(userId) { const ev = await evaluate(userId); if (!ev) return null; return stateView(ev, await Segment.findOne({ user: userId, open: true }).lean()); }

/* ---------- PHMC duty on / off, from any platform ---------- */
class DutyError extends Error { constructor(msg, status) { super(msg); this.status = status || 409; } }
async function clockIn(user, via, actor) {
  const s = await cfg();
  const allowed = { web: s.allowWebClock, discord: s.allowDiscordClock, game: s.allowGameClock }[via];
  if (allowed === false) throw new DutyError(`Clocking in ${VIA[via]} is switched off. Use another way.`, 403);
  if (user.status !== "Active" || user.archived) throw new DutyError(user.status === "On Leave" ? "You're on leave. Ask command staff to end your leave first." : "Only active members can go on duty.", 403);
  let d;
  try { d = await Duty.create({ user: user._id, start: new Date(), via }); } catch (e) { if (e.code === 11000) throw new DutyError("You're already on PHMC duty.", 409); throw e; }
  const st = await reconcile(user._id, "clock in");
  await afterDuty(user, true, via, actor, st);
  return { duty: d, state: st };
}
async function clockOut(user, via, actor, opts = {}) {
  const d = await Duty.findOneAndUpdate({ user: user._id, open: true }, { $set: Object.assign({ open: false, end: new Date() }, opts.endedBy ? { endedBy: opts.endedBy, note: opts.note || "" } : {}) }, { new: true });
  if (!d) throw new DutyError("You're not on PHMC duty.", 409);
  const seg = await Segment.findOne({ user: user._id, open: true });
  if (seg) await closeSegment(seg, d.end, `clocked out ${VIA[via] || via}`);
  const st = await reconcile(user._id, "clock out");
  // eligible time in this PHMC duty session
  const segs = await Segment.find({ duty: d._id, void: false }).lean();
  const eligibleSeconds = segs.reduce((a, x) => a + Math.round(((x.end ? +x.end : Date.now()) - +x.start) / 1000), 0);
  await afterDuty(user, false, via, actor, st, { seconds: Math.round((d.end - d.start) / 1000), eligibleSeconds });
  return { duty: d, state: st, seconds: Math.round((d.end - d.start) / 1000), eligibleSeconds };
}
// tell the other platforms; never throws
async function afterDuty(user, on, via, actor, st, extra = {}) {
  try {
    await SyncEvent.create({ _id: uuid(), syncId: uuid(), kind: "duty", source: via === "added" ? "web" : via, actor: actor ? actor._id : user._id, actorName: actor ? actor.fullName : user.fullName, target: user._id, targetName: user.fullName, before: { emsDuty: !on }, after: Object.assign({ emsDuty: on }, extra), status: "applied" });
    const conn = await Connection.findOne({ user: user._id, open: true }).lean();
    if (conn && via !== "game") await BridgeCommand.create({ server: conn.server, citizenId: conn.citizenId, type: "notify", data: { text: on ? `PHMC duty ON (${VIA[via] || via}).` + (st && st.counting ? " Hours are counting." : st && st.why.length ? " Not counting yet: " + st.why.join(", ") + "." : "") : "PHMC duty OFF. Hours stopped.", kind: on ? "success" : "primary" } });
    require("./discord").dutyLog(user, on, via, st, extra).catch(() => {});
  } catch (e) { /* the duty change itself already happened */ }
}

/* ---------- what counts as hours ---------- */
// returns intervals shaped like duty sessions ({ user, start, end, void, open, kind }) for the members and time range.
async function intervals({ users, from, to, now = new Date() } = {}) {
  const s = await cfg(), since = s.requireFiveM && s.requiredSince ? new Date(s.requiredSince) : null;
  const uf = users ? { user: { $in: users } } : {};
  const timeF = (a, b) => Object.assign({ void: false }, uf, b ? { start: { $lt: b } } : {}, a ? { $or: [{ end: null }, { end: { $gt: a } }] } : {});
  let legacy = await Duty.find(timeF(from, since && (!to || since < to) ? since : to)).select("user start end open void").lean();
  legacy = legacy.map((d) => ({ user: d.user, start: d.start, end: since && (!d.end || d.end > since) ? since : d.end, open: !since && d.open, void: false, kind: since ? "website (before FiveM)" : "duty" }));
  if (!since) return legacy;
  const segs = await Segment.find(timeF(from && from > since ? from : since, to)).select("user start end open").lean();
  return legacy.filter((d) => d.end && d.end > d.start).concat(segs.map((g) => ({ user: g.user, start: g.start < since ? since : g.start, end: g.end, open: g.open, void: false, kind: "in game" })));
}
const countsFrom = async () => { const s = await cfg(); return s.requireFiveM ? "game" : "duty"; };

/* ---------- game server reports ---------- */
const hashLicense = (l) => (l ? crypto.createHash("sha256").update("phmc-license:" + String(l)).digest("hex") : "");
// which member this character belongs to: only an active link, and if the link recorded a licence it must match
async function ownerOf(citizenId, licenseHash) {
  const link = await IdentityLink.findOne({ citizenId, active: true, verifiedAt: { $ne: null } }).lean();
  if (!link) return { user: null };
  if (link.licenseHash && licenseHash && link.licenseHash !== licenseHash) return { user: null, mismatch: true, link };
  return { user: link.user, link };
}
const cleanPlayer = (p) => ({
  source: Math.max(0, Math.min(1e6, parseInt(p.source, 10) || 0)), citizenId: A.str(p.citizenId, 32),
  // the bridge sends sha256("phmc-license:" + licence), so the raw Rockstar licence never leaves the game server
  licenseHash: /^[0-9a-f]{64}$/.test(String(p.licenseHash || "")) ? String(p.licenseHash) : hashLicense(A.str(p.license, 80)),
  charName: A.str(p.name, 80), job: A.str(p.job, 40).toLowerCase(), grade: Math.max(0, Math.min(99, parseInt(p.grade, 10) || 0)), gradeName: A.str(p.gradeName, 40), jobDuty: p.jobDuty === true,
});

// a player is in the game with this character (loaded, or seen in a heartbeat, or their job changed)
async function playerSeen(server, raw, framework, at = new Date()) {
  const p = cleanPlayer(raw);
  if (!p.citizenId) return null;
  const owner = await ownerOf(p.citizenId, p.licenseHash);
  // the same game number now carries another character (character switch without an unload): close the old one
  const clash = await Connection.find({ server: server.key, source: p.source, open: true, citizenId: { $ne: p.citizenId } }).lean();
  for (const c of clash) await closeConnection(c, at, "character switched");
  const set = { source: p.source, licenseHash: p.licenseHash, charName: p.charName, user: owner.user, framework, job: p.job, grade: p.grade, gradeName: p.gradeName, jobDuty: p.jobDuty, lastSeen: at };
  let conn = await Connection.findOneAndUpdate({ server: server.key, citizenId: p.citizenId, open: true }, { $set: set }, { new: true }).lean();
  if (!conn) {
    try { conn = (await Connection.create(Object.assign({ server: server.key, citizenId: p.citizenId, connectedAt: at, open: true }, set))).toObject(); }
    catch (e) { if (e.code !== 11000) throw e; conn = await Connection.findOne({ server: server.key, citizenId: p.citizenId, open: true }).lean(); }
  }
  if (conn.user) await reconcile(conn.user, "game report");
  return { conn, owner };
}
async function closeConnection(conn, at, reason) {
  const r = await Connection.updateOne({ _id: conn._id, open: true }, { $set: { open: false, endedAt: at, endReason: String(reason).slice(0, 120) } });
  if (r.modifiedCount && conn.user) await reconcile(conn.user, reason, { endAt: at });
  return r.modifiedCount > 0;
}
async function playerGone(server, citizenId, reason, at = new Date()) {
  const conn = await Connection.findOne({ server: server.key, citizenId: A.str(citizenId, 32), open: true }).lean();
  if (conn) await closeConnection(conn, at, reason);
  return !!conn;
}
// a full list of who is in the game right now: anyone not on it has left (we only know they were there at lastSeen)
async function snapshot(server, players, framework) {
  const at = new Date(), seen = new Set();
  for (const raw of (Array.isArray(players) ? players : []).slice(0, 2048)) { const r = await playerSeen(server, raw, framework, at); if (r) seen.add(r.conn.citizenId); }
  const gone = await Connection.find({ server: server.key, open: true, citizenId: { $nin: [...seen] } }).lean();
  for (const c of gone) await closeConnection(c, c.lastSeen, "no longer in the game");
  return { players: seen.size, closed: gone.length };
}
// game servers whose heartbeat stopped: nothing counts on them until they come back and report who is there
async function sweepStale() {
  const s = await cfg(), cutoff = new Date(Date.now() - s.staleTimeout * 1000);
  const lost = await FiveMServer.find({ stale: false, $or: [{ lastHeartbeat: null }, { lastHeartbeat: { $lt: cutoff } }] });
  for (const sv of lost) {
    sv.stale = true; sv.staleSince = new Date(); await sv.save();
    const users = await Connection.distinct("user", { server: sv.key, open: true, user: { $ne: null } });
    for (const u of users) await reconcile(u, "game server stopped reporting");
    const N = require("./notify");
    N.safe(N.holders("fivem.monitor").then((ids) => N.notify(ids, { title: `Game server "${sv.name}" stopped reporting`, body: `No heartbeat for ${s.staleTimeout} seconds. Duty hours on it are paused until it reports again.`, link: "/ems/admin/fivem", kind: "fivem", urgent: true })));
    live.toAll("fivem", { server: sv.key });
  }
  // connections nobody has confirmed for a long time are closed for good (at the last time they were seen)
  const old = await Connection.find({ open: true, lastSeen: { $lt: new Date(Date.now() - Math.max(15 * 60, s.staleTimeout * 10) * 1000) } }).lean();
  for (const c of old) await closeConnection(c, c.lastSeen, "lost contact with the game server");
  // a PHMC duty session that closed by itself (forgotten clock-out) must not leave a segment open
  const orphans = await Segment.find({ open: true }).select("user").lean();
  for (const g of orphans) { const ev = await evaluate(g.user, s); if (ev && !ev.eligible) await reconcile(g.user, "check"); }
  return lost.length;
}
let timer = null;
function start() { if (!timer) { timer = setInterval(() => sweepStale().catch((e) => console.error("[ems] fivem sweep:", e.message)), 15e3); timer.unref(); } }

module.exports = { cfg, evaluate, reconcile, state, clockIn, clockOut, DutyError, intervals, countsFrom, playerSeen, playerGone, snapshot, closeConnection, closeSegment, sweepStale, start, hashLicense, ownerOf, VIA, uuid };
