// Live EMS availability for the public website, worked out on the server from verified records only.
// A member is "available" only when ALL of these hold:
//   1. the EMS account is active (not archived, status Active)
//   2. their identity is verified: an active character link the game server confirmed
//   3. an open PHMC duty session
//   4. an open, fresh game connection for that character (seen within the FiveM stale timeout, server not stale)
//   5. the framework job is an EMS job (and job duty is on, when the FiveM rules require it)
//   6. their unit status is Available (not on a call, transporting, on a break or unavailable)
// A website clock-in alone never makes anyone available. Without a fresh game server nothing is "live".
const { User } = require("../../models/ems/core");
const { Duty } = require("../../models/ems/ops");
const { Call } = require("../../models/ems/dispatch");
const { FiveMServer, IdentityLink, Connection } = require("../../models/ems/fivem");
const A = require("./auth");

// fixed keys (the logic depends on them); labels and what the public sees are set in the Public Website Manager
const STATUS_KEYS = ["available", "call", "transport", "hospital", "break", "off", "unavailable"];
const DEFAULT_STATUSES = [
  { key: "available", label: "Available", public: true }, { key: "call", label: "On emergency call", public: true },
  { key: "transport", label: "Transporting patient", public: true }, { key: "hospital", label: "At hospital", public: true },
  { key: "break", label: "On break", public: true }, { key: "off", label: "Off duty", public: true }, { key: "unavailable", label: "Unavailable", public: true },
];
const UNIT_TO_STATUS = { Assigned: "call", "En route": "call", "On scene": "call", Transporting: "transport", "At hospital": "hospital" };
const SELF = ["available", "break", "unavailable"]; // what members set for themselves while on duty

async function compute() {
  const s = await A.settings(), f = s.fivem || {}, now = Date.now();
  const staleMs = Math.max(30, f.staleTimeout || 90) * 1000, jobs = (f.emsJobs && f.emsJobs.length ? f.emsJobs : ["ambulance"]).map((j) => String(j).toLowerCase());
  const [users, duties, links, servers, calls] = await Promise.all([
    User.find({ archived: false }).select("fullName status unitStatus rank department").lean(),
    Duty.find({ open: true }).select("user start").lean(),
    IdentityLink.find({ active: true, verifiedAt: { $ne: null } }).select("user citizenId").lean(),
    FiveMServer.find({ active: { $ne: false } }).select("key lastHeartbeat stale").lean(),
    Call.find({ status: { $in: ["Pending", "Assigned"] } }).select("units status").lean(),
  ]);
  const freshServers = new Set(servers.filter((x) => !x.stale && x.lastHeartbeat && now - new Date(x.lastHeartbeat) < staleMs).map((x) => x.key));
  const conns = freshServers.size ? await Connection.find({ open: true, server: { $in: [...freshServers] }, user: { $ne: null }, lastSeen: { $gte: new Date(now - staleMs) } }).select("user citizenId job jobDuty server lastSeen").lean() : [];
  const onDuty = new Set(duties.map((d) => String(d.user)));
  const verified = new Map(); for (const l of links) verified.set(String(l.user), (verified.get(String(l.user)) || new Set()).add(l.citizenId));
  const inCity = new Map();
  for (const c of conns) {
    const id = String(c.user), cids = verified.get(id);
    const jobOk = jobs.includes(String(c.job || "").toLowerCase()) && (f.requireJobDuty === false || c.jobDuty);
    if (cids && cids.has(c.citizenId) && jobOk) inCity.set(id, c);
  }
  const unitOf = new Map(); // the member's status on an active call
  for (const c of calls) for (const u of c.units || []) if (UNIT_TO_STATUS[u.status]) unitOf.set(String(u.user), UNIT_TO_STATUS[u.status]);
  const lastBeat = servers.reduce((m, x) => (x.lastHeartbeat && (!m || x.lastHeartbeat > m) ? x.lastHeartbeat : m), null);
  const members = users.filter((u) => u.status === "Active").map((u) => {
    const id = String(u._id); let status;
    if (!onDuty.has(id)) status = "off";
    else if (!inCity.has(id)) status = "unavailable"; // on PHMC duty, but not verified in the city right now
    else if (unitOf.has(id)) status = unitOf.get(id);
    else status = SELF.includes(u.unitStatus && u.unitStatus.status) ? u.unitStatus.status : "available";
    return { id, status };
  });
  const counts = Object.fromEntries(STATUS_KEYS.map((k) => [k, 0])); for (const m of members) counts[m.status]++;
  return {
    at: new Date(now).toISOString(), live: freshServers.size > 0, lastVerifiedAt: lastBeat ? new Date(lastBeat).toISOString() : null,
    serversRegistered: servers.length, totalPersonnel: users.filter((u) => ["Active", "On Leave"].includes(u.status)).length,
    counts, members, activeCalls: calls.length, activeUnits: members.filter((m) => ["available", "call", "transport", "hospital"].includes(m.status)).length,
  };
}
// cached briefly so many visitors don't each run the queries
let cache = null, cacheAt = 0;
async function snapshot(maxAgeMs = 5000) { if (!cache || Date.now() - cacheAt > maxAgeMs) { cache = await compute(); cacheAt = Date.now(); } return cache; }
const clear = () => { cache = null; };
module.exports = { compute, snapshot, clear, STATUS_KEYS, DEFAULT_STATUSES, SELF };
