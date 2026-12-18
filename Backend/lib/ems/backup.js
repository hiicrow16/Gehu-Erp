// EMS Command backups and Google Sheets exports.
// snapshot(): every EMS collection as Extended JSON (ObjectIds and dates survive a restore), WITHOUT secrets:
// no password hashes, sessions, password-reset tokens or sign-in history. Restore with
// `node scripts/ems-restore.js <file>` (docs/ems.md → Backup and restore).
const mongoose = require("mongoose");
const { EJSON } = mongoose.mongo.BSON;
const { Counter, Rank, Role, User, Audit, Setting } = require("../../models/ems/core");
const { Department, Slot, Duty, Shift } = require("../../models/ems/ops");
const { Sop, SopAck, Training } = require("../../models/ems/knowledge");
const { Application, Leave, Promotion, Discipline, Event } = require("../../models/ems/hr");
const { Announcement, AnnRead } = require("../../models/ems/comms");
const T = require("./time");

const MODELS = [Setting, Counter, Rank, Role, User, Department, Slot, Duty, Shift, Sop, SopAck, Training, Application, Leave, Promotion, Discipline, Event, Announcement, AnnRead, Audit];
const { Asset, Report } = require("../../models/ems/records");
const extra = () => [Asset, Report, ...require("./registry").list()];
const HIDE = { emsUsers: { passwordHash: 0, failedLogins: 0, lockUntil: 0, totp: 0 } };

async function snapshot() {
  const out = { format: "ems-command-backup", version: 1, createdAt: new Date().toISOString(), note: "No passwords, sessions or reset links are included. Members set a new password after a restore.", collections: {} };
  for (const M of MODELS.concat(extra())) {
    const name = M.collection.collectionName;
    const q = M.collection.find({}, { projection: HIDE[name] || {} });
    if (M === Audit) q.sort({ at: -1 }).limit(20000);
    out.collections[name] = await q.toArray();
  }
  return EJSON.stringify(out, { relaxed: false });
}

/* ---------- Sheets export: plain tables, one per tab ---------- */
async function sheetTabs() {
  const s = await Setting.findById("main").lean(), tz = (s && s.timezone) || "Asia/Kolkata", now = new Date();
  const local = (d) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "");
  const day = (d) => (d ? T.dayKey(new Date(d), tz) : "");
  const [ranks, depts, users] = await Promise.all([Rank.find().lean(), Department.find().lean(), User.find({ archived: false, status: { $ne: "Pending Approval" } }).lean()]);
  const R = Object.fromEntries(ranks.map((r) => [String(r._id), r])), D = Object.fromEntries(depts.map((d) => [String(d._id), d.name])), U = Object.fromEntries(users.map((u) => [String(u._id), u]));
  users.sort((a, b) => ((R[a.rank] || {}).order || 99) - ((R[b.rank] || {}).order || 99) || a.fullName.localeCompare(b.fullName));
  const stamp = `Exported from EMS Command ${local(now)} (${tz}). This tab is rewritten on every export: edits here are not read back.`;

  const roster = [["EMS ID", "Name", "Call sign", "Rank", "Department", "Division", "Status", "Joined", "Discord", stamp]];
  for (const u of users.filter((x) => x.status !== "Terminated")) roster.push([u.emsId, u.fullName, u.callSign || "", (R[u.rank] || {}).name || "", D[u.department] || "", u.division || "", u.status, day(u.joinedAt), u.discordName || ""]);

  const wk = new Date(now - 7 * 864e5), mo = new Date(now - 28 * 864e5);
  const duty = await require("./dutyEngine").intervals({ from: mo, to: now, now }); // the hours that count
  const within = (d, from) => Math.max(0, Math.min(+(d.end || now), +now) - Math.max(+d.start, +from)) / 3600e3;
  const hours = [["EMS ID", "Name", "Rank", "Hours, last 7 days", "Hours, last 28 days", "Weekly minimum", "On duty now", stamp]];
  for (const u of users.filter((x) => x.status !== "Terminated")) {
    const mine = duty.filter((d) => String(d.user) === String(u._id));
    hours.push([u.emsId, u.fullName, (R[u.rank] || {}).name || "", +mine.reduce((s, d) => s + within(d, wk), 0).toFixed(2), +mine.reduce((s, d) => s + within(d, mo), 0).toFixed(2), (R[u.rank] || {}).minWeeklyHours || 0, mine.some((d) => d.open) ? "yes" : ""]);
  }
  const today = T.dayKey(now, tz);
  const leave = [["EMS ID", "Name", "From", "To", "Status", "Decided by", stamp]];
  for (const l of await Leave.find({ to: { $gte: today }, status: { $in: ["Approved", "Pending"] } }).sort({ from: 1 }).populate("decidedBy", "fullName").lean()) { const u = U[l.user]; if (u) leave.push([u.emsId, u.fullName, l.from, l.to, l.status, l.decidedBy ? l.decidedBy.fullName : ""]); }
  const events = [["When", "Ends", "Title", "Kind", "Location", "Required", "Going", stamp]];
  for (const e of await Event.find({ cancelled: false, endsAt: { $gt: now } }).sort({ startsAt: 1 }).limit(200).lean()) events.push([local(e.startsAt), local(e.endsAt), e.title, e.kind, e.location || "", e.required ? "yes" : "", (e.rsvps || []).filter((r) => r.answer === "yes").length]);
  return [{ title: "Roster", rows: roster }, { title: "Duty hours", rows: hours }, { title: "Leave", rows: leave }, { title: "Events", rows: events }];
}

module.exports = { snapshot, sheetTabs, MODELS };
