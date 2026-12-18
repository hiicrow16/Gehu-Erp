// EMS HR: recruitment (public form → review → account only on acceptance), leave (SOP §22), promotions (§20,
// Appendix F: recommend → approve; the system never promotes anyone by itself), private discipline with appeals
// (§23, §24). Everything is audited.
const express = require("express");
const router = express.Router();
// the HR rules come from settings (defaults = the old fixed values)
router.use(async (req, res, next) => {
  try {
    const R = CFG.hrRules(await A.settings());
    APPEAL_DAYS = R.appealDays; SCORECARD = R.scorecard;
    GUIDE = Object.fromEntries([1, 2, 3].map((n) => [n, `SOP ${R.strikeSection}: ${R.strikeGuide[n]}`]));
    next();
  } catch (e) { next(e); }
});
const pub = express.Router();
const { User, Rank, Setting, Session, next: counter } = require("../../models/ems/core");
const { Slot, Duty } = require("../../models/ems/ops");
const { Training } = require("../../models/ems/knowledge");
const { Application, Leave, Promotion, Discipline, KINDS } = require("../../models/ems/hr");
const DC = require("../../lib/ems/discord");
const A = require("../../lib/ems/auth");
const T = require("../../lib/ems/time");
const V = require("./views");
const captcha = require("../../lib/captcha");
const { rateLimit } = require("../../lib/rateLimit");
const N = require("../../lib/ems/notify");
const discord = require("../../lib/ems/discord");
const CFG = require("../../lib/ems/config");
const AP = () => require("./applicants"); // Discord sign-in for applicants, status links, interview slots
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const person = (u) => (u && u.fullName ? { id: String(u._id), fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "" } : null);
const tzOf = async () => (await A.settings()).timezone || "Asia/Kolkata";
const today = async () => T.dayKey(new Date(), await tzOf());

/* ======================= member picker ======================= */
// names of the members below you, for HR and training dialogs, so people without personnel.view (a Lead
// Paramedic giving a verbal warning, a Senior Doctor recommending a promotion) can still pick someone
const PICKERS = ["hr.discipline", "hr.discipline.limited", "hr.promotions", "hr.promotions.recommend", "training.assignTrainees", "training.assignFto", "hr.leave", "assets.manage"];
router.get("/members/pick", wrap(async (req, res) => {
  need(PICKERS.some((k) => A.has(req, k)), "You don't have permission to see that.", 403);
  const ranks = await Rank.find().lean(), byId = Object.fromEntries(ranks.map((r) => [String(r._id), r])), my = req.ems.user.isDirector ? 0 : req.ems.rank ? req.ems.rank.order : 999;
  const users = await User.find({ archived: false, status: { $ne: "Terminated" }, isDirector: { $ne: true }, _id: { $ne: req.ems.user._id } }).select("fullName emsId callSign rank status").lean();
  const items = users.filter((u) => byId[String(u.rank)] && byId[String(u.rank)].order > my).sort((a, b) => byId[String(a.rank)].order - byId[String(b.rank)].order || a.fullName.localeCompare(b.fullName))
    .map((u) => ({ id: String(u._id), fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "", status: u.status, rank: V.rankView(byId[String(u.rank)]) }));
  res.json({ success: true, items });
}));

/* ======================= recruitment ======================= */
const recruitment = (s) => ({ open: !!(s.recruitment && s.recruitment.open) && !(s.modules && s.modules.recruitment === false), intro: (s.recruitment && s.recruitment.intro) || "" });
// the application test as published with the website (Public Website Manager → Recruitment)
const appQuestions = (s) => require("./website").siteOf(s.publicSite).recruitment.questions;
pub.get("/apply", wrap(async (req, res) => {
  const s = await A.settings(), r = recruitment(s);
  const test = r.open ? require("../../lib/ems/apptest").publicView(appQuestions(s)) : null;
  res.json({ success: true, ...r, hospital: V.publicSettings(s), captcha: r.open ? captcha.make() : null, test, discord: AP().discordInfo(s, req) });
}));
pub.post("/apply", rateLimit({ windowMs: 60 * 60e3, max: 10, message: "Too many tries from here. Try again in an hour." }), wrap(async (req, res) => {
  const b = req.body || {}, s = await A.settings();
  need(recruitment(s).open, "Applications are closed right now.", 403);
  if (b.website) return res.status(201).json({ success: true, ref: "APP-0000", message: "Application received." }); // bots fill the hidden field
  const me = AP().checkApplicant(s, req); // Discord sign-in (when required or used): the Discord account comes from Discord, not the form
  need(captcha.check(b.captchaToken, b.captcha), "The letters in the picture didn't match. Try the new picture.");
  const f = {
    fullName: str(b.fullName, 80), username: str(b.username, 30).toLowerCase(), discordName: str(b.discordName, 40), discordId: str(b.discordId, 22),
    timezone: str(b.timezone, 60), availability: str(b.availability, 300), experience: str(b.experience, 2000), motivation: str(b.motivation, 2000),
  };
  if (me) { f.discordName = me.username; f.discordId = me.id; f.discordVerified = true; }
  need(f.fullName.length >= 3, "Enter your character's full name.");
  need(!f.username || /^[a-z0-9._-]{3,30}$/.test(f.username), "Username: 3–30 letters, numbers, dots, dashes or underscores.");
  need(f.discordName.length >= 2, "Enter your Discord username so command can contact you.");
  need(!f.discordId || /^\d{15,22}$/.test(f.discordId), "A Discord ID is 15 to 22 digits.");
  need(f.motivation.length >= 30, "Tell us why you want to join (at least 30 characters).");
  if (b.age !== undefined && b.age !== "") { const n = Number(b.age); need(Number.isInteger(n) && n >= 13 && n <= 120, "Age: a whole number."); f.age = n; }
  const graded = require("../../lib/ems/apptest").grade(appQuestions(s), b.answers, b.testVersion); // throws a 400 with a clear message
  f.answers = graded.answers; f.score = graded.score;
  const recent = await Application.countDocuments({ $or: [{ discordName: f.discordName }, ...(f.discordId ? [{ discordId: f.discordId }] : [])], status: { $in: ["New", "Reviewing", "Interview"] } });
  need(!recent, me ? "Your Discord account already has an open application." : "There's already an open application for this Discord name.", 409);
  // pass mark: a pass can move the application to Interview by itself (Recruitment settings)
  const R = s.recruitment || {}, passed = !!(R.passMark && f.score && f.score.total && (f.score.right / f.score.total) * 100 >= R.passMark);
  if (passed && R.autoInterview) f.status = "Interview";
  f.statusKey = A.secret(24);
  const ref = "APP-" + String(await counter("emsApp")).padStart(4, "0");
  const a = await Application.create({ ...f, ref, ipHash: A.sha(String(req.ip || "")).slice(0, 16), notes: f.status === "Interview" ? [{ byName: "EMS Command", text: `Passed the test (${f.score.right} / ${f.score.total}, pass mark ${R.passMark}%): moved to Interview automatically` }] : [] });
  await A.audit(req, "application.new", { type: "application", id: a._id, label: `${ref} ${a.fullName}`, actorName: "Public form" });
  await N.safe(N.holders("hr.applications").then((ids) => N.notify(ids, { kind: "recruitment", title: `New application ${ref}`, body: a.fullName, link: "/ems/recruitment/" + a._id })));
  DC.notifyKind("hr.recruit", { title: `📝 New application ${ref}`, body: `${a.fullName} (Discord: ${a.discordName})`, link: "/ems/recruitment/" + a._id }).catch(() => {});
  AP().tellApplicant(a, a.status === "Interview" ? "Interview" : "received");
  res.status(201).json({ success: true, ref, statusUrl: "/ems/apply/status/" + f.statusKey, interview: a.status === "Interview", message: `Application ${ref} received. Command will contact you on Discord (${f.discordName}). No account is made until you're accepted.` });
}));

const appView = (a, full) => ({
  id: String(a._id), ref: a.ref, fullName: a.fullName, username: a.username, discordName: a.discordName, discordId: a.discordId, age: a.age, timezone: a.timezone,
  status: a.status, createdAt: iso(a.createdAt), decidedAt: iso(a.decidedAt), decisionNote: a.decisionNote, member: a.member ? String(a.member) : null,
  score: a.score || null, discordVerified: !!a.discordVerified,
  ...(full ? { answers: a.answers || [], availability: a.availability, experience: a.experience, motivation: a.motivation, notes: (a.notes || []).map((n) => ({ byName: n.byName, at: iso(n.at), text: n.text })).reverse() } : {}),
});
router.get("/recruitment", A.can("hr.applications"), wrap(async (req, res) => {
  const st = req.query.status, f = st === "closed" ? { status: { $in: ["Accepted", "Rejected", "Withdrawn"] } } : st === "all" ? {} : { status: { $in: ["New", "Reviewing", "Interview"] } };
  const list = await Application.find(f).sort({ createdAt: -1 }).limit(300).lean();
  const counts = Object.fromEntries((await Application.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));
  const s = await A.settings(), R = s.recruitment || {};
  res.json({ success: true, items: list.map((a) => appView(a)), counts, ...recruitment(s), settings: { discordLogin: R.discordLogin || "off", guildId: R.guildId || "", roleId: R.roleId || "", roleName: R.roleName || "", passMark: R.passMark || 0, autoInterview: !!R.autoInterview, discordReady: AP().configured(), botReady: !!process.env.DISCORD_BOT_TOKEN } });
}));
router.put("/recruitment/settings", A.can("hr.applications"), wrap(async (req, res) => {
  const b = req.body || {}, before = recruitment(await A.settings()), set = {};
  if (b.open !== undefined) set["recruitment.open"] = !!b.open;
  if (b.intro !== undefined) set["recruitment.intro"] = str(b.intro, 1500);
  if (b.discordLogin !== undefined) { need(["off", "optional", "required"].includes(b.discordLogin), "Discord sign-in: off, optional or required."); set["recruitment.discordLogin"] = b.discordLogin; }
  for (const k of ["guildId", "roleId"]) if (b[k] !== undefined) { const v = str(b[k], 22); need(!v || /^\d{15,22}$/.test(v), "Discord server and role IDs are 15 to 22 digits."); set["recruitment." + k] = v; }
  if (b.roleName !== undefined) set["recruitment.roleName"] = str(b.roleName, 60);
  if (b.passMark !== undefined) { const n = Number(b.passMark); need(Number.isInteger(n) && n >= 0 && n <= 100, "Pass mark: 0 to 100 (%)."); set["recruitment.passMark"] = n; }
  if (b.autoInterview !== undefined) set["recruitment.autoInterview"] = !!b.autoInterview;
  await CFG.save(req, set, "recruitment");
  const after = recruitment(await A.settings());
  await A.audit(req, "recruitment.settings", { type: "settings", id: "recruitment", label: "Recruitment" }, before, after);
  res.json({ success: true, ...after });
}));
const loadApp = async (id) => { need(OID.test(String(id)), "No such application.", 404); const a = await Application.findById(id); need(a, "No such application.", 404); return a; };
router.get("/recruitment/:id", A.can("hr.applications"), wrap(async (req, res) => res.json({ success: true, application: appView(await loadApp(req.params.id), true) })));
router.post("/recruitment/:id/note", A.can("hr.applications"), wrap(async (req, res) => {
  const a = await loadApp(req.params.id), text = str((req.body || {}).text, 1000); need(text.length >= 2, "Write a note.");
  a.notes.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text }); await a.save();
  res.json({ success: true, application: appView(a, true) });
}));
router.post("/recruitment/:id/status", A.can("hr.applications"), wrap(async (req, res) => {
  const a = await loadApp(req.params.id), b = req.body || {};
  need(["New", "Reviewing", "Interview"].includes(a.status), "This application is already decided.", 409);
  need(["Reviewing", "Interview", "Rejected", "Withdrawn"].includes(b.status), "Pick a status.");
  const note = str(b.note, 600); if (b.status === "Rejected") need(note.length >= 3, "Give a reason (it's kept on the application).");
  const before = a.status; a.status = b.status;
  if (["Rejected", "Withdrawn"].includes(b.status)) { a.decidedBy = req.ems.user._id; a.decidedAt = new Date(); a.decisionNote = note; }
  if (note) a.notes.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text: `${b.status}: ${note}` });
  await a.save();
  await A.audit(req, "application.status", { type: "application", id: a._id, label: `${a.ref} ${a.fullName}` }, { status: before }, { status: a.status }, note);
  if (before !== a.status && ["Interview", "Rejected"].includes(a.status)) await AP().tellApplicant(a, a.status);
  res.json({ success: true, application: appView(a, true) });
}));
router.post("/recruitment/:id/accept", A.can("hr.applications"), A.can("personnel.create"), wrap(async (req, res) => {
  const a = await loadApp(req.params.id), b = req.body || {};
  need(["New", "Reviewing", "Interview"].includes(a.status), "This application is already decided.", 409);
  const username = str(b.username || a.username, 30).toLowerCase();
  need(/^[a-z0-9._-]{3,30}$/.test(username), "Pick a username for the account: 3–30 letters, numbers, dots, dashes or underscores.");
  need(!(await User.exists({ username })), `The username "${username}" is taken. Pick another.`, 409);
  const ranks = await Rank.find().sort({ order: 1 }).lean();
  const rank = b.rank ? ranks.find((r) => String(r._id) === String(b.rank)) : ranks[ranks.length - 1]; // the lowest rank (Trainee) by default
  need(rank, "Pick a rank.");
  need(req.ems.user.isDirector || (req.ems.rank && rank.order > req.ems.rank.order), "You can only give ranks below your own.", 403);
  const s = await A.settings(), auth = require("./auth"), people = require("./people");
  const u = await User.create({ username, fullName: a.fullName, emsId: await auth.newId(), rank: rank._id, division: rank.division, hospital: s.hospital.name, status: "Active", discordName: a.discordName, discordId: /^\d{15,22}$/.test(a.discordId) ? a.discordId : undefined });
  const link = await people.linkFor(req, u, "welcome");
  a.status = "Accepted"; a.member = u._id; a.decidedBy = req.ems.user._id; a.decidedAt = new Date(); a.decisionNote = str(b.note, 600);
  a.notes.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text: `Accepted as ${rank.name} (${u.emsId})` }); await a.save();
  await A.audit(req, "application.accept", { type: "application", id: a._id, label: `${a.ref} ${a.fullName}` }, { status: "open" }, { status: "Accepted", member: u.emsId, rank: rank.name });
  await A.audit(req, "member.create", { type: "user", id: u._id, label: u.fullName }, undefined, { emsId: u.emsId, username, rank: rank.name, from: a.ref });
  AP().tellApplicant(a, "Accepted");
  res.json({ success: true, application: appView(a, true), member: V.member(u, rank, true), link, message: `Accepted. ${a.fullName} is ${u.emsId}. Send them the welcome link on Discord: it works once, for 24 hours.` });
}));

/* ======================= leave (SOP §22) ======================= */
let lastSync = 0;
async function syncLeave(force) { // sets members On Leave while an approved leave runs, and back to Active after
  if (!force && Date.now() - lastSync < 60e3) return; lastSync = Date.now();
  const d = await today();
  for (const l of await Leave.find({ status: "Approved", applied: false, from: { $lte: d }, to: { $gte: d } })) {
    const r = await User.updateOne({ _id: l.user, status: "Active" }, { $set: { status: "On Leave", statusReason: `Leave ${l.from} to ${l.to}` } });
    l.applied = r.modifiedCount > 0; if (l.applied) await l.save();
  }
  for (const l of await Leave.find({ status: "Approved", to: { $lt: d } })) {
    if (l.applied) await User.updateOne({ _id: l.user, status: "On Leave" }, { $set: { status: "Active", statusReason: "" } });
    l.status = "Ended"; await l.save();
  }
}
router.use(["/leave", "/members"], (req, res, next) => { syncLeave().then(() => next(), next); });
const leaveView = (l) => ({ id: String(l._id), member: person(l.user), from: l.from, to: l.to, days: l.days, reason: l.reason, status: l.status, decidedBy: person(l.decidedBy), decidedAt: iso(l.decidedAt), decisionNote: l.decisionNote, createdAt: iso(l.createdAt), long: l.days > 14 });
const dayCount = (from, to) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5) + 1;
async function canApproveLong(req) { // "beyond two weeks require approval from the Assistant Director or higher"
  if (req.ems.user.isDirector) return true;
  const ad = await Rank.findOne({ name: "Assistant Director" }).lean();
  return !!(ad && req.ems.rank && req.ems.rank.order <= ad.order);
}
router.get("/leave", wrap(async (req, res) => {
  const staff = A.has(req, "hr.leave") || A.has(req, "personnel.view"), d = await today(), q = req.query;
  const mine = await Leave.find({ user: req.ems.user._id }).sort({ from: -1 }).limit(50).populate("user decidedBy", "fullName emsId callSign");
  const out = { success: true, today: d, mine: mine.map(leaveView), staff, canDecide: A.has(req, "hr.leave"), canApproveLong: await canApproveLong(req) };
  if (staff) {
    const f = q.status === "all" ? {} : q.status === "past" ? { status: { $in: ["Denied", "Cancelled", "Ended"] } } : { status: { $in: ["Pending", "Approved"] } };
    out.items = (await Leave.find(f).sort({ status: -1, from: 1 }).limit(300).populate("user decidedBy", "fullName emsId callSign")).map(leaveView);
    out.away = out.items.filter((l) => l.status === "Approved" && l.from <= d && l.to >= d).length;
  }
  res.json(out);
}));
router.post("/leave", wrap(async (req, res) => {
  const b = req.body || {}, d = await today(), u = req.ems.user;
  need(["Active", "Inactive", "On Leave"].includes(u.status), "Your account can't request leave.", 403);
  const from = str(b.from, 10), to = str(b.to, 10), reason = str(b.reason, 600);
  need(/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && !isNaN(Date.parse(from)) && !isNaN(Date.parse(to)), "Pick the first and last day.");
  need(from >= d, "Leave can't start in the past.");
  need(to >= from, "The last day can't be before the first.");
  const days = dayCount(from, to); need(days <= 90, "Leave can be at most 90 days. Talk to command about anything longer.");
  need(reason.length >= 3, "Give a short reason.");
  need(!(await Leave.exists({ user: u._id, status: { $in: ["Pending", "Approved"] }, from: { $lte: to }, to: { $gte: from } })), "You already have leave on some of those days.", 409);
  const l = await Leave.create({ user: u._id, from, to, days, reason });
  await A.audit(req, "leave.request", { type: "leave", id: l._id, label: `${u.fullName} ${from}–${to}` }, undefined, { days });
  await l.populate("user", "fullName emsId callSign");
  await N.safe(N.holders("hr.leave").then((ids) => N.notify(ids.filter((x) => String(x) !== String(u._id)), { kind: "leave", title: `Leave request: ${u.fullName}`, body: `${from} to ${to} (${days} day${days === 1 ? "" : "s"})`, link: "/ems/leave" })));
  res.status(201).json({ success: true, leave: leaveView(l), message: days > 14 ? "Requested. Leave over two weeks needs an Assistant Director or higher to approve (SOP §22)." : "Requested. Command will approve or deny it." });
}));
const loadLeave = async (id) => { need(OID.test(String(id)), "No such leave.", 404); const l = await Leave.findById(id).populate("user", "fullName emsId callSign rank isDirector status"); need(l, "No such leave.", 404); return l; };
router.post("/leave/:id/decide", A.can("hr.leave"), wrap(async (req, res) => {
  const l = await loadLeave(req.params.id), b = req.body || {};
  need(l.status === "Pending", "This leave is already decided.", 409);
  need(String(l.user._id) !== String(req.ems.user._id), "You can't approve your own leave.", 403);
  need(await A.outranks(req, l.user), "You can only decide leave for members below your rank.", 403);
  need(["approve", "deny"].includes(b.decision), "Approve or deny?");
  const note = str(b.note, 600);
  if (b.decision === "approve") need(l.days <= 14 || await canApproveLong(req), "Leave over two weeks needs an Assistant Director or higher (SOP §22).", 403);
  else need(note.length >= 3, "Give a reason.");
  l.status = b.decision === "approve" ? "Approved" : "Denied"; l.decidedBy = req.ems.user._id; l.decidedAt = new Date(); l.decisionNote = note;
  await l.save(); await syncLeave(true);
  await A.audit(req, "leave." + b.decision, { type: "leave", id: l._id, label: `${l.user.fullName} ${l.from}–${l.to}` }, { status: "Pending" }, { status: l.status }, note);
  await l.populate("decidedBy", "fullName emsId callSign");
  if (l.status === "Approved") DC.notifyKind("hr.leave", { title: `🏖️ ${l.user.fullName} is on leave`, body: `${l.from} to ${l.to}`, color: 0x64748b }, null, req).catch(() => {});
  await N.safe(N.notify(l.user._id, { kind: "leave", title: `Your leave was ${l.status.toLowerCase()}`, body: `${l.from} to ${l.to}` + (note ? ` · ${note}` : ""), link: "/ems/leave" }));
  res.json({ success: true, leave: leaveView(l) });
}));
router.post("/leave/:id/cancel", wrap(async (req, res) => {
  const l = await loadLeave(req.params.id), own = String(l.user._id) === String(req.ems.user._id);
  need(own || (A.has(req, "hr.leave") && await A.outranks(req, l.user)), "You can't cancel that leave.", 403);
  need(["Pending", "Approved"].includes(l.status), "This leave can't be cancelled now.", 409);
  const before = l.status; l.status = "Cancelled"; l.decisionNote = str((req.body || {}).note, 600) || (own ? "Cancelled by the member" : "Cancelled by command"); await l.save();
  if (l.applied) await User.updateOne({ _id: l.user._id, status: "On Leave" }, { $set: { status: "Active", statusReason: "" } });
  await A.audit(req, "leave.cancel", { type: "leave", id: l._id, label: `${l.user.fullName} ${l.from}–${l.to}` }, { status: before }, { status: "Cancelled" });
  res.json({ success: true, leave: leaveView(l) });
}));

/* ======================= promotions (§20, Appendix F) ======================= */
let SCORECARD = CFG.HR_DEFAULTS.scorecard; // set from the HR rules (Admin → Control centre → HR rules) on each request
const keyOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
async function checksFor(u) {
  const since = u.lastPromotedAt || u.joinedAt || u.createdAt, now = new Date(), from = new Date(now - 28 * 864e5);
  const strikes = await Discipline.find({ member: u._id, status: "Active", points: { $gt: 0 } }).lean();
  const active = strikes.filter((x) => !x.expiresAt || x.expiresAt > now).reduce((n, x) => n + x.points, 0);
  const sessions = await require("../../lib/ems/dutyEngine").intervals({ users: [u._id], from, to: now, now }); // the hours that count (game-verified once FiveM is required)
  const seconds = sessions.reduce((n, s) => n + T.overlap(+s.start, +(s.end || now), +from, +now), 0);
  const tr = await Training.findOne({ trainee: u._id }).sort({ updatedAt: -1 }).lean();
  return { daysInRank: Math.floor((now - new Date(since)) / 864e5), activeStrikes: active, hours28: Math.round(seconds / 360) / 10, training: tr ? tr.status : "", ftoCertified: !!u.ftoCertified };
}
const promoView = (p, ranks) => ({
  id: String(p._id), member: person(p.member), fromRank: V.rankView(ranks[String(p.fromRank)]), toRank: V.rankView(ranks[String(p.toRank)]), reason: p.reason, scorecard: p.scorecard, checks: p.checks,
  recommendedBy: p.recommendedByName, recommendedById: String(p.recommendedBy), status: p.status, decidedBy: person(p.decidedBy), decidedAt: iso(p.decidedAt), decisionNote: p.decisionNote, createdAt: iso(p.createdAt),
});
const rankMap = async () => Object.fromEntries((await Rank.find().lean()).map((r) => [String(r._id), r]));
// who looks ready for the next rank, from the rank's own rules (Ranks → promotion rules): days in rank, duty hours in
// the last 28 days, certificates held, no active strikes. A suggestion only: someone still recommends and approves.
router.get("/promotions/suggestions", wrap(async (req, res) => {
  need(A.has(req, "hr.promotions") || A.has(req, "hr.promotions.recommend"), "You don't have permission to see promotions.", 403);
  const ranks = await Rank.find().sort({ order: 1 }).lean(), byId = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  const my = req.ems.user.isDirector ? 0 : req.ems.rank ? req.ems.rank.order : 999;
  const ruled = ranks.filter((r) => r.promoteDays || r.promoteHours28 || (r.promoteCerts || []).length);
  const users = (await User.find({ archived: false, status: "Active", isDirector: { $ne: true }, rank: { $in: ruled.map((r) => r._id) } }).lean()).filter((u) => byId[String(u.rank)].order > my);
  const pending = new Set((await Promotion.find({ status: "Pending" }).select("member").lean()).map((p) => String(p.member)));
  const { Certificate } = require("../../models/ems/patients");
  const certs = await Certificate.find({ member: { $in: users.map((u) => u._id) }, citizen: { $ne: true }, revoked: false, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select("member title").lean();
  const held = {}; for (const c of certs) (held[String(c.member)] = held[String(c.member)] || new Set()).add(c.title.toLowerCase());
  const items = [];
  for (const u of users) {
    const r = byId[String(u.rank)], c = await checksFor(u);
    const up = ranks.filter((x) => x.order < r.order), next = up.filter((x) => x.division && x.division === r.division).pop() || up.pop() || null;
    if (!next) continue;
    const crit = [];
    if (r.promoteDays) crit.push({ label: "Days in rank", need: r.promoteDays, have: c.daysInRank, ok: c.daysInRank >= r.promoteDays });
    if (r.promoteHours28) crit.push({ label: "Duty hours, last 28 days", need: r.promoteHours28, have: c.hours28, ok: c.hours28 >= r.promoteHours28 });
    for (const t of r.promoteCerts || []) crit.push({ label: "Certificate: " + t, ok: !!(held[String(u._id)] && held[String(u._id)].has(t.toLowerCase())) });
    crit.push({ label: "No active strikes", ok: !c.activeStrikes, have: c.activeStrikes });
    items.push({ member: person(u), rank: V.rankView(r), next: V.rankView(next), ready: crit.every((x) => x.ok), met: crit.filter((x) => x.ok).length, of: crit.length, criteria: crit, pending: pending.has(String(u._id)) });
  }
  items.sort((a, b) => b.ready - a.ready || b.met / b.of - a.met / a.of);
  res.json({ success: true, items, rulesSet: ruled.length });
}));
router.get("/promotions", wrap(async (req, res) => {
  const staff = A.has(req, "hr.promotions"), rec = A.has(req, "hr.promotions.recommend"), q = req.query;
  need(staff || rec, "You don't have permission to see promotions.", 403);
  const f = q.status === "all" ? {} : q.status === "closed" ? { status: { $ne: "Pending" } } : { status: "Pending" };
  if (!staff) f.recommendedBy = req.ems.user._id;
  const list = await Promotion.find(f).sort({ createdAt: -1 }).limit(300).populate("member decidedBy", "fullName emsId callSign");
  const ranks = await rankMap();
  res.json({ success: true, items: list.map((p) => promoView(p, ranks)), canApprove: staff, scorecard: SCORECARD.map((label) => ({ key: keyOf(label), label })) });
}));
router.get("/promotions/check/:member", wrap(async (req, res) => {
  need(A.has(req, "hr.promotions") || A.has(req, "hr.promotions.recommend"), "You don't have permission to see that.", 403);
  need(OID.test(req.params.member), "No such member.", 404);
  const u = await User.findById(req.params.member).lean(); need(u, "No such member.", 404);
  const r = await Rank.findById(u.rank).lean();
  res.json({ success: true, checks: await checksFor(u), rank: V.rankView(r), minWeeklyHours: r ? r.minWeeklyHours : 0, requirements: r ? r.promotionRequirements || "" : "" });
}));
router.post("/promotions", A.can("hr.promotions.recommend"), wrap(async (req, res) => {
  const b = req.body || {};
  need(OID.test(String(b.member || "")), "Pick the member.");
  const u = await User.findById(b.member); need(u && !u.archived && u.status === "Active", "Only active members can be recommended.");
  need(await A.outranks(req, u), "You can only recommend members below your rank.", 403);
  need(OID.test(String(b.toRank || "")), "Pick the rank.");
  const [from, to] = await Promise.all([Rank.findById(u.rank).lean(), Rank.findById(b.toRank).lean()]);
  need(to && from && to.order < from.order, "Pick a rank above their current one.");
  need(req.ems.user.isDirector || (req.ems.rank && to.order >= req.ems.rank.order), "You can't recommend someone to a rank above your own.", 403);
  const reason = str(b.reason, 2000); need(reason.length >= 20, "Explain why (at least 20 characters): performance, evaluations, conduct.");
  const given = Array.isArray(b.scorecard) ? b.scorecard : [];
  const scorecard = SCORECARD.map((label) => { const g = given.find((x) => x && x.key === keyOf(label)); const n = g ? Number(g.score) : NaN; return { key: keyOf(label), label, score: Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined }; }).filter((x) => x.score);
  need(scorecard.length >= 4, "Score at least the four core categories (1–5).");
  const checks = await checksFor(u);
  let p;
  try { p = await Promotion.create({ member: u._id, fromRank: from._id, toRank: to._id, reason, scorecard, checks, recommendedBy: req.ems.user._id, recommendedByName: req.ems.user.fullName }); }
  catch (e) { if (e.code === 11000) throw new A.Nope(`${u.fullName} already has a promotion waiting for a decision.`, 409); throw e; }
  await A.audit(req, "promotion.recommend", { type: "user", id: u._id, label: u.fullName }, { rank: from.name }, { rank: to.name }, reason.slice(0, 200));
  await p.populate("member", "fullName emsId callSign");
  await N.safe(N.holders("hr.promotions").then((ids) => N.notify(ids.filter((x) => String(x) !== String(req.ems.user._id) && String(x) !== String(u._id)), { kind: "promotion", title: `Promotion to decide: ${u.fullName}`, body: `${from.name} → ${to.name}, recommended by ${req.ems.user.fullName}`, link: "/ems/promotions" })));
  res.status(201).json({ success: true, promotion: promoView(p, await rankMap()), warnings: checks.activeStrikes ? ["They have unresolved strikes, which SOP §20 says block promotion."] : [] });
}));
router.post("/promotions/:id/decide", A.can("hr.promotions"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such promotion.", 404);
  const p = await Promotion.findById(req.params.id); need(p, "No such promotion.", 404);
  need(p.status === "Pending", "This promotion is already decided.", 409);
  const b = req.body || {}, u = await User.findById(p.member), to = await Rank.findById(p.toRank).lean();
  need(u && to, "That member or rank no longer exists.", 409);
  need(String(u._id) !== String(req.ems.user._id), "You can't decide your own promotion.", 403);
  need(await A.outranks(req, u), "You can only decide for members below your rank.", 403);
  need(["approve", "deny"].includes(b.decision), "Approve or deny?");
  const note = str(b.note, 600);
  if (b.decision === "approve") {
    need(req.ems.user.isDirector || (req.ems.rank && req.ems.rank.order < to.order), "SOP §20: the sign-off comes from someone at least one rank above the position sought.", 403);
    need(String(u.rank) === String(p.fromRank), "Their rank changed since this was recommended. Deny it and recommend again.", 409);
    const checks = await checksFor(u); need(!checks.activeStrikes, "They have unresolved strikes (SOP §20: no unresolved strikes). Resolve those first.", 409);
    const before = V.member(u, null, true), oldRank = u.rank;
    u.rank = to._id; u.lastPromotedAt = new Date(); if (!u.division || u.division !== to.division) u.division = to.division; await u.save();
    const held = await Slot.find({ member: u._id, rank: { $ne: to._id } });
    for (const sl of held) { sl.member = null; await sl.save(); if (u.callSign === sl.callSign) { u.callSign = ""; await u.save(); } }
    await A.audit(req, "member.rank", { type: "user", id: u._id, label: u.fullName }, before, V.member(u, to, true), "Promotion approved" + (note ? ": " + note : ""));
    await require("../../lib/ems/ranks").afterRankChange(u, to._id, oldRank, req); // Discord role + game grade (if mapped)
  } else need(note.length >= 3, "Give a reason.");
  p.status = b.decision === "approve" ? "Approved" : "Denied"; p.decidedBy = req.ems.user._id; p.decidedAt = new Date(); p.decisionNote = note; await p.save();
  await A.audit(req, "promotion." + b.decision, { type: "user", id: u._id, label: u.fullName }, { status: "Pending" }, { status: p.status, rank: to.name }, note);
  await p.populate("member decidedBy", "fullName emsId callSign");
  if (p.status === "Approved") await N.safe(N.notify(u._id, { kind: "promotion", title: `Congratulations: you're now ${to.name}`, body: note, link: "/ems/profile" }));
  await N.safe(N.notify(p.recommendedBy, { kind: "promotion", title: `Your recommendation for ${u.fullName} was ${p.status.toLowerCase()}`, body: note, link: "/ems/promotions?status=closed" }));
  res.json({ success: true, promotion: promoView(p, await rankMap()), message: p.status === "Approved" ? `${u.fullName} is now ${to.name}.` : "Denied." });
}));
router.post("/promotions/:id/withdraw", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such promotion.", 404);
  const p = await Promotion.findById(req.params.id).populate("member", "fullName emsId callSign"); need(p, "No such promotion.", 404);
  need(String(p.recommendedBy) === String(req.ems.user._id) || A.has(req, "hr.promotions"), "Only the person who recommended it (or an approver) can withdraw it.", 403);
  need(p.status === "Pending", "Already decided.", 409);
  p.status = "Withdrawn"; p.decidedBy = req.ems.user._id; p.decidedAt = new Date(); await p.save();
  await A.audit(req, "promotion.withdraw", { type: "user", id: p.member._id, label: p.member.fullName });
  res.json({ success: true, promotion: promoView(p, await rankMap()) });
}));

/* ======================= discipline (§23, §24), private ======================= */
let APPEAL_DAYS = CFG.HR_DEFAULTS.appealDays;
const effective = (d) => (d.status === "Active" && d.expiresAt && d.expiresAt <= new Date() ? "Expired" : d.status);
const discView = (d, me) => ({
  id: String(d._id), member: person(d.member), kind: d.kind, points: d.points, reason: d.reason, incidentAt: iso(d.incidentAt), expiresAt: iso(d.expiresAt), issuedBy: d.issuedByName, createdAt: iso(d.createdAt),
  status: effective(d), appeal: d.appeal && d.appeal.status ? { text: d.appeal.text, at: iso(d.appeal.at), status: d.appeal.status, decidedBy: d.appeal.decidedByName || "", decidedAt: iso(d.appeal.decidedAt), note: d.appeal.note || "" } : null,
  canAppeal: !!me && String(d.member._id || d.member) === String(me) && effective(d) === "Active" && !(d.appeal && d.appeal.status) && Date.now() - d.createdAt < APPEAL_DAYS * 864e5,
});
const strikePoints = async (memberId) => (await Discipline.find({ member: memberId, status: "Active", points: { $gt: 0 } }).lean()).filter((d) => !d.expiresAt || d.expiresAt > new Date()).reduce((n, d) => n + d.points, 0);
let GUIDE = {};
router.get("/discipline/me", wrap(async (req, res) => {
  const list = await Discipline.find({ member: req.ems.user._id }).sort({ createdAt: -1 }).populate("member", "fullName emsId callSign");
  res.json({ success: true, items: list.map((d) => discView(d, req.ems.user._id)), points: await strikePoints(req.ems.user._id), appealDays: APPEAL_DAYS });
}));
router.get("/discipline", wrap(async (req, res) => {
  const full = A.has(req, "hr.discipline"), q = req.query;
  need(full || A.has(req, "hr.discipline.limited"), "You don't have permission to see discipline records.", 403);
  const f = {};
  if (!full) f.issuedBy = req.ems.user._id; // limited: only the warnings you gave
  if (q.member && OID.test(q.member)) f.member = q.member;
  if (q.appeals === "1") f["appeal.status"] = "Pending";
  const list = await Discipline.find(f).sort({ createdAt: -1 }).limit(300).populate("member", "fullName emsId callSign");
  const out = { success: true, items: list.map((d) => discView(d)), full, kinds: full ? KINDS : ["Verbal warning"] };
  if (f.member) out.points = await strikePoints(f.member);
  res.json(out);
}));
router.post("/discipline", wrap(async (req, res) => {
  const b = req.body || {}, full = A.has(req, "hr.discipline");
  need(full || A.has(req, "hr.discipline.limited"), "You don't have permission to issue discipline.", 403);
  need(KINDS.includes(b.kind), "Pick what this is.");
  need(full || b.kind === "Verbal warning", "You can only give verbal warnings. Report anything more serious up the chain of command (SOP §24).", 403);
  need(OID.test(String(b.member || "")), "Pick the member.");
  const u = await User.findById(b.member); need(u && !u.archived, "No such member.", 404);
  need(await A.outranks(req, u), "You can only discipline members below your rank.", 403);
  const reason = str(b.reason, 2000); need(reason.length >= 10, "Write what happened and why (at least 10 characters).");
  let points = b.kind === "Strike" ? 1 : 0;
  if (b.kind === "Strike" && b.points !== undefined) { const n = Number(b.points); need([1, 2, 3].includes(n), "Strike points: 1 to 3."); points = n; }
  const incidentAt = b.incidentAt ? new Date(b.incidentAt) : null; if (incidentAt) need(!isNaN(incidentAt) && incidentAt <= new Date(), "The incident date can't be in the future.");
  const expiresAt = b.expiresAt ? new Date(b.expiresAt) : null; if (expiresAt) need(!isNaN(expiresAt) && expiresAt > new Date(), "The expiry must be in the future.");
  const d = await Discipline.create({ member: u._id, kind: b.kind, points, reason, incidentAt, expiresAt, issuedBy: req.ems.user._id, issuedByName: req.ems.user.fullName });
  await A.audit(req, "discipline.issue", { type: "user", id: u._id, label: u.fullName }, undefined, { kind: d.kind, points }, "Private record");
  const total = await strikePoints(u._id);
  await d.populate("member", "fullName emsId callSign");
  DC.notifyKind("hr.discipline", { title: `⚠️ ${d.kind} issued to ${u.fullName}`, body: `${points ? points + " point(s) · " : ""}by ${req.ems.user.fullName}. Details are on EMS Command.`, color: 0xf59e0b, link: "/ems/members/" + u._id }, null, req).catch(() => {});
  await N.safe(N.notify(u._id, { kind: "discipline", title: `A ${d.kind.toLowerCase()} was added to your record`, body: `You can read it, and appeal within ${APPEAL_DAYS} days.`, link: "/ems/my-record" }));
  res.status(201).json({ success: true, record: discView(d), points: total, guidance: total ? GUIDE[Math.min(3, total)] + " Any suspension, demotion or removal is a separate decision: change their status or rank from their profile." : "" });
}));
const loadDisc = async (id) => { need(OID.test(String(id)), "No such record.", 404); const d = await Discipline.findById(id).populate("member", "fullName emsId callSign rank isDirector"); need(d, "No such record.", 404); return d; };
router.post("/discipline/:id/appeal", wrap(async (req, res) => {
  const d = await loadDisc(req.params.id), text = str((req.body || {}).text, 3000);
  need(String(d.member._id) === String(req.ems.user._id), "You can only appeal your own records.", 403);
  need(effective(d) === "Active", "Only active records can be appealed.", 409);
  need(!(d.appeal && d.appeal.status), "You've already appealed this. Appeal decisions are final (SOP §24).", 409);
  need(Date.now() - d.createdAt < APPEAL_DAYS * 864e5, `Appeals are made within ${APPEAL_DAYS} days.`, 409);
  need(text.length >= 20, "Write your appeal (at least 20 characters).");
  d.appeal = { text, at: new Date(), status: "Pending" }; await d.save();
  await A.audit(req, "discipline.appeal", { type: "user", id: d.member._id, label: d.member.fullName }, undefined, { kind: d.kind });
  await N.safe(N.holders("hr.discipline").then((ids) => N.notify(ids.filter((x) => String(x) !== String(d.member._id) && String(x) !== String(d.issuedBy)), { kind: "discipline", title: `Appeal to review: ${d.member.fullName}`, body: d.kind, link: "/ems/discipline?status=appeals" })));
  res.json({ success: true, record: discView(d, req.ems.user._id), message: "Appeal sent to command. It's reviewed by someone not involved in the decision where possible, and the result is final." });
}));
router.post("/discipline/:id/appeal/decide", A.can("hr.discipline"), wrap(async (req, res) => {
  const d = await loadDisc(req.params.id), b = req.body || {};
  need(d.appeal && d.appeal.status === "Pending", "There's no appeal waiting on this record.", 409);
  need(String(d.member._id) !== String(req.ems.user._id), "You can't decide your own appeal.", 403);
  need(String(d.issuedBy) !== String(req.ems.user._id) || req.ems.user.isDirector, "You issued this record, so someone else reviews the appeal (SOP §24).", 403);
  need(await A.outranks(req, d.member), "You can only decide for members below your rank.", 403);
  need(["uphold", "overturn"].includes(b.decision), "Uphold or overturn?");
  const note = str(b.note, 1000); need(note.length >= 3, "Explain the decision.");
  d.appeal.status = b.decision === "uphold" ? "Upheld" : "Overturned"; d.appeal.decidedBy = req.ems.user._id; d.appeal.decidedByName = req.ems.user.fullName; d.appeal.decidedAt = new Date(); d.appeal.note = note;
  if (b.decision === "overturn") d.status = "Overturned";
  d.markModified("appeal"); await d.save();
  await N.safe(N.notify(d.member._id, { kind: "discipline", title: `Your appeal was ${d.appeal.status.toLowerCase()}`, body: note, link: "/ems/my-record" }));
  await A.audit(req, "discipline.appeal-" + b.decision, { type: "user", id: d.member._id, label: d.member.fullName }, { appeal: "Pending" }, { appeal: d.appeal.status, status: d.status }, note);
  res.json({ success: true, record: discView(d) });
}));
router.post("/discipline/:id/status", A.can("hr.discipline"), wrap(async (req, res) => {
  const d = await loadDisc(req.params.id), b = req.body || {};
  need(await A.outranks(req, d.member), "You can only change records of members below your rank.", 403);
  need(["Expired", "Overturned"].includes(b.status), "Expire or overturn?");
  need(effective(d) === "Active", "Already closed.", 409);
  const note = str(b.note, 600); need(note.length >= 3, "Give a reason.");
  d.status = b.status; if (b.status === "Expired") d.expiresAt = new Date(); await d.save();
  await A.audit(req, "discipline.status", { type: "user", id: d.member._id, label: d.member.fullName }, { status: "Active" }, { status: d.status }, note);
  res.json({ success: true, record: discView(d) });
}));

/* ======================= HR summary for dashboards ======================= */
router.get("/hr/summary", wrap(async (req, res) => {
  const out = { success: true };
  if (A.has(req, "hr.applications")) out.applications = await Application.countDocuments({ status: "New" });
  if (A.has(req, "hr.leave")) out.leave = await Leave.countDocuments({ status: "Pending" });
  if (A.has(req, "hr.promotions")) out.promotions = await Promotion.countDocuments({ status: "Pending" });
  if (A.has(req, "hr.discipline")) out.appeals = await Discipline.countDocuments({ "appeal.status": "Pending" });
  res.json(out);
}));

module.exports = router;
module.exports.pub = pub;
module.exports.syncLeave = syncLeave;
