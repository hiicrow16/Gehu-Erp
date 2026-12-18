// EMS personnel (master plan Phase 3): org chart, custom profile fields set by admins, awards and commendations,
// performance reviews, and temporary permissions that end by themselves.
const express = require("express");
const router = express.Router();
const { User, Rank } = require("../../models/ems/core");
const { Department } = require("../../models/ems/ops");
const { Award, Review } = require("../../models/ems/personnel");
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const P = require("../../lib/ems/permissions");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const self = (req, id) => String(req.ems.user._id) === String(id);
async function member(req, id, staffPerm) {
  need(OID.test(String(id)), "No such member.", 404);
  const u = await User.findById(id); need(u, "No such member.", 404);
  if (staffPerm) need(self(req, id) || A.has(req, staffPerm), "You don't have permission to see that.", 403);
  return u;
}

/* ---------- org chart ---------- */
router.get("/org/chart", A.can("personnel.view"), wrap(async (req, res) => {
  const [ranks, depts, users] = await Promise.all([Rank.find().sort({ order: 1 }).lean(), Department.find({ archived: { $ne: true } }).lean(), User.find({ archived: false, status: { $nin: ["Terminated", "Pending Approval"] } }).select("fullName callSign rank department status isDirector").lean()]);
  const person = (u) => (u ? { id: String(u._id), fullName: u.fullName, callSign: u.callSign || "", status: u.status } : null);
  const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));
  const node = (d) => ({ id: String(d._id), name: d.name, color: d.color, description: d.description, head: person(byId[String(d.head)]), supervisors: (d.supervisors || []).map((s) => person(byId[String(s)])).filter(Boolean),
    members: users.filter((u) => String(u.department) === String(d._id)).length, children: depts.filter((c) => String(c.parent) === String(d._id)).sort((a, b) => a.name.localeCompare(b.name)).map(node) });
  const tops = depts.filter((d) => !d.parent || !depts.some((x) => String(x._id) === String(d.parent))).sort((a, b) => a.name.localeCompare(b.name));
  const divisions = [...new Set(ranks.map((r) => r.division || "Other"))].map((dv) => ({ name: dv, ranks: ranks.filter((r) => (r.division || "Other") === dv).map((r) => ({ id: String(r._id), name: r.name, color: r.color, members: users.filter((u) => String(u.rank) === String(r._id)).map(person) })) }));
  res.json({ success: true, departments: tops.map(node), divisions, unassigned: users.filter((u) => !u.department).length });
}));

/* ---------- custom profile fields ---------- */
const TYPES = ["text", "longtext", "number", "date", "select", "checkbox"];
const fieldsOf = (s) => ((s.personnel && Array.isArray(s.personnel.fields)) ? s.personnel.fields : []);
router.get("/personnel/fields", wrap(async (req, res) => res.json({ success: true, fields: fieldsOf(await A.settings()), types: TYPES, canEdit: A.has(req, "sys.settings") })));
router.put("/personnel/fields", A.can("sys.settings"), wrap(async (req, res) => {
  const list = (req.body || {}).fields; need(Array.isArray(list) && list.length <= 30, "Up to 30 profile fields.");
  const seen = new Set(), out = list.map((f) => {
    const label = str(f.label, 60); need(label.length >= 2, "Every field needs a label.");
    const key = (str(f.key, 30) || label).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30); need(key && !seen.has(key), `Two fields would be called "${key}". Rename one.`); seen.add(key);
    const type = TYPES.includes(f.type) ? f.type : "text";
    const options = type === "select" ? [...new Set((Array.isArray(f.options) ? f.options : String(f.options || "").split(",")).map((x) => str(x, 40)).filter(Boolean))].slice(0, 30) : [];
    if (type === "select") need(options.length >= 2, `"${label}" needs at least two choices.`);
    return { key, label, type, options, required: !!f.required, visibility: f.visibility === "staff" ? "staff" : "all", selfEdit: !!f.selfEdit, help: str(f.help, 160) };
  });
  const version = await CFG.save(req, { "personnel.fields": out }, "personnel", str((req.body || {}).reason, 300));
  await A.audit(req, "settings.profileFields", { type: "settings", id: "personnel", label: "Profile fields" }, undefined, { fields: out.map((f) => f.label) });
  res.json({ success: true, fields: out, version });
}));
function cleanValue(f, v) {
  if (v === undefined || v === null || v === "") return null;
  if (f.type === "number") { const n = Number(v); need(Number.isFinite(n), `${f.label} must be a number.`); return n; }
  if (f.type === "date") { const d = new Date(v); need(!isNaN(d), `${f.label} must be a date.`); return d.toISOString().slice(0, 10); }
  if (f.type === "checkbox") return !!v && v !== "false";
  if (f.type === "select") { need(f.options.includes(String(v)), `${f.label}: pick one of the choices.`); return String(v); }
  return str(v, f.type === "longtext" ? 2000 : 200);
}
router.put("/members/:id/custom", wrap(async (req, res) => {
  const u = await member(req, req.params.id), fields = fieldsOf(await A.settings()), mine = self(req, u._id);
  const staff = A.has(req, "personnel.edit") && (mine || await A.outranks(req, u));
  need(staff || mine, "You can't change this member's details.", 403);
  const vals = (req.body || {}).values || {}, cur = { ...(u.custom || {}) }, changed = {};
  for (const f of fields) {
    if (!(f.key in vals)) continue;
    need(staff || (mine && f.selfEdit), `Only command staff can change ${f.label}.`, 403);
    const v = cleanValue(f, vals[f.key]);
    if (f.required) need(v !== null && v !== false, `${f.label} is required.`);
    changed[f.key] = [cur[f.key] === undefined ? null : cur[f.key], v]; cur[f.key] = v;
  }
  need(Object.keys(changed).length, "Nothing to change.");
  u.custom = cur; u.markModified("custom"); await u.save();
  await A.audit(req, "member.custom", { type: "user", id: u._id, label: u.fullName }, Object.fromEntries(Object.entries(changed).map(([k, x]) => [k, x[0]])), Object.fromEntries(Object.entries(changed).map(([k, x]) => [k, x[1]])));
  res.json({ success: true, custom: cur });
}));

/* ---------- a member's extra profile: custom fields, awards, reviews, temporary access ---------- */
router.get("/members/:id/extra", wrap(async (req, res) => {
  const u = await member(req, req.params.id, "personnel.view"), mine = self(req, u._id), staff = A.has(req, "personnel.edit"), manage = staff && (mine || await A.outranks(req, u));
  const fields = fieldsOf(await A.settings()).filter((f) => f.visibility === "all" || staff || (A.has(req, "personnel.view") && !mine));
  const seeReviews = mine || A.has(req, "hr.reviews");
  const [awards, reviews] = await Promise.all([Award.find({ member: u._id }).sort({ at: -1 }).lean(), seeReviews ? Review.find({ member: u._id }).sort({ at: -1 }).lean() : []]);
  const now = Date.now();
  res.json({
    success: true,
    fields: fields.map((f) => ({ ...f, value: (u.custom || {})[f.key] ?? null, canEdit: manage || (mine && f.selfEdit) })),
    awards: awards.map((a) => ({ id: String(a._id), kind: a.kind, title: a.title, reason: a.reason, byName: a.byName, at: iso(a.at) })),
    reviews: seeReviews ? reviews.map((r) => ({ id: String(r._id), period: r.period, scores: r.scores, overall: r.overall, strengths: r.strengths, improve: r.improve, byName: r.byName, at: iso(r.at), acknowledgedAt: iso(r.acknowledgedAt) })) : null,
    tempGrants: A.has(req, "sys.admins") || mine ? (u.tempGrants || []).filter((g) => new Date(g.until) > now).map((g) => ({ perm: g.perm, label: P.LABEL[g.perm] || g.perm, until: iso(g.until), byName: g.byName, reason: g.reason })) : null,
    can: { award: A.has(req, "hr.awards") && !mine, review: A.has(req, "hr.reviews") && !mine, grant: A.has(req, "sys.admins") && !mine && !u.isDirector },
    scorecard: CFG.hrRules(await A.settings()).scorecard,
    twoFactor: A.has(req, "sys.admins") || mine ? !!(u.totp && u.totp.enabled) : undefined,
  });
}));

/* ---------- awards ---------- */
router.post("/members/:id/awards", A.can("hr.awards"), wrap(async (req, res) => {
  const u = await member(req, req.params.id); need(!self(req, u._id), "You can't give yourself an award.", 403);
  const b = req.body || {}, title = str(b.title, 80); need(title.length >= 3, "Give the award a title.");
  const a = await Award.create({ member: u._id, kind: b.kind === "Award" ? "Award" : "Commendation", title, reason: str(b.reason, 1000), by: req.ems.user._id, byName: req.ems.user.fullName });
  await A.audit(req, "member.award", { type: "user", id: u._id, label: u.fullName }, undefined, { kind: a.kind, title });
  await N.safe(N.notify(u._id, { kind: "award", title: `You received a ${a.kind.toLowerCase()}: ${title}`, body: a.reason, link: "/ems/roster/" + u._id }));
  res.status(201).json({ success: true, award: { id: String(a._id), kind: a.kind, title: a.title } });
}));
router.delete("/awards/:id", A.can("hr.awards"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such award.", 404);
  const a = await Award.findByIdAndDelete(req.params.id); need(a, "No such award.", 404);
  await A.audit(req, "member.award-remove", { type: "user", id: a.member, label: a.title }, { kind: a.kind, title: a.title });
  res.json({ success: true });
}));

/* ---------- performance reviews ---------- */
router.post("/members/:id/reviews", A.can("hr.reviews"), wrap(async (req, res) => {
  const u = await member(req, req.params.id); need(!self(req, u._id), "You can't review yourself.", 403);
  need(await A.outranks(req, u), "You can only review members below your rank.", 403);
  const b = req.body || {}, period = str(b.period, 40); need(period.length >= 2, "Say which period this review covers.");
  const card = CFG.hrRules(await A.settings()).scorecard, given = Array.isArray(b.scores) ? b.scores : [];
  const scores = card.map((label) => { const g = given.find((x) => x && x.label === label); const n = g ? Number(g.score) : NaN; return Number.isInteger(n) && n >= 1 && n <= 5 ? { label, score: n } : null; }).filter(Boolean);
  need(scores.length, "Score at least one item (1 to 5).");
  const r = await Review.create({ member: u._id, period, scores, overall: Math.round(scores.reduce((s, x) => s + x.score, 0) / scores.length), strengths: str(b.strengths, 1500), improve: str(b.improve, 1500), by: req.ems.user._id, byName: req.ems.user.fullName });
  await A.audit(req, "member.review", { type: "user", id: u._id, label: u.fullName }, undefined, { period, overall: r.overall });
  await N.safe(N.notify(u._id, { kind: "review", title: `Performance review for ${period}`, body: "Read it on your profile and acknowledge it.", link: "/ems/roster/" + u._id }));
  res.status(201).json({ success: true, review: { id: String(r._id), overall: r.overall } });
}));
router.post("/reviews/:id/acknowledge", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such review.", 404);
  const r = await Review.findById(req.params.id); need(r && self(req, r.member), "No such review.", 404);
  if (!r.acknowledgedAt) { r.acknowledgedAt = new Date(); await r.save(); }
  res.json({ success: true, acknowledgedAt: iso(r.acknowledgedAt) });
}));

/* ---------- temporary permissions ---------- */
router.post("/members/:id/temp-grants", A.can("sys.admins"), wrap(async (req, res) => {
  const u = await member(req, req.params.id);
  need(!self(req, u._id), "You can't give yourself extra access. Ask someone above you.", 403);
  need(!u.isDirector, "A Director already has every permission.", 409);
  need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const b = req.body || {}, perm = String(b.perm || ""), days = Number(b.days);
  need(P.valid(perm), "Pick a permission.");
  need(A.has(req, perm), "You can only give permissions you hold yourself.", 403);
  need(Number.isFinite(days) && days >= 0.04 && days <= 30, "Temporary access lasts from 1 hour to 30 days.");
  const reason = str(b.reason, 200); need(reason.length >= 3, "Say why (it's shown on their profile and in the audit log).");
  const until = new Date(Date.now() + days * 864e5);
  u.tempGrants = (u.tempGrants || []).filter((g) => g.perm !== perm && new Date(g.until) > new Date()).concat([{ perm, until, by: req.ems.user._id, byName: req.ems.user.fullName, reason }]);
  await u.save();
  await A.audit(req, "member.temp-grant", { type: "user", id: u._id, label: u.fullName }, undefined, { perm, until }, reason);
  await N.safe(N.notify(u._id, { kind: "access", title: `Temporary access: ${P.LABEL[perm] || perm}`, body: `Until ${until.toUTCString()}. ${reason}`, link: "/ems/roster/" + u._id }));
  res.status(201).json({ success: true, until: iso(until) });
}));
router.delete("/members/:id/temp-grants/:perm", A.can("sys.admins"), wrap(async (req, res) => {
  const u = await member(req, req.params.id); need(await A.outranks(req, u), "You can only manage members below your rank.", 403);
  const before = (u.tempGrants || []).length;
  u.tempGrants = (u.tempGrants || []).filter((g) => g.perm !== req.params.perm);
  need(u.tempGrants.length < before, "They don't have that temporary access.", 404);
  await u.save();
  await A.audit(req, "member.temp-revoke", { type: "user", id: u._id, label: u.fullName }, { perm: req.params.perm });
  res.json({ success: true });
}));

module.exports = router;
