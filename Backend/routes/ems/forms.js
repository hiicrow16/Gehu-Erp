// EMS form builder, automation rules and personal notification settings (master plan Phase 12).
// Forms: command staff build them from fixed field types; members fill them in; reviewers approve or reject.
// Automation: only the triggers and actions in lib/ems/automation.js exist; nothing typed in a rule is run as code.
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { Schema } = mongoose;
const { User } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const P = require("../../lib/ems/permissions");
const AU = require("../../lib/ems/automation");
const { notify, holders, safe } = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;

const TYPES = ["text", "longtext", "number", "date", "select", "checkbox"];
const formSchema = new Schema({
  title: { type: String, required: true, maxlength: 100 }, about: { type: String, default: "", maxlength: 1000 },
  fields: [{ _id: false, key: String, label: String, type: { type: String }, required: Boolean, options: [String], help: String }],
  reviewPerm: { type: String, default: "forms.manage" }, // who sees and decides the answers
  open: { type: Boolean, default: true }, oncePerMember: { type: Boolean, default: false }, archived: { type: Boolean, default: false },
  createdByName: String,
}, { timestamps: true, collection: "emsForms" });
const Form = mongoose.models.EmsForm || mongoose.model("EmsForm", formSchema);
const subSchema = new Schema({
  form: { type: Schema.Types.ObjectId, ref: "EmsForm", index: true }, formTitle: String,
  member: { type: Schema.Types.ObjectId, ref: "EmsUser", index: true }, memberName: String,
  answers: Schema.Types.Mixed, status: { type: String, default: "Submitted", enum: ["Submitted", "Approved", "Rejected"] },
  decidedByName: String, decidedAt: Date, decisionNote: { type: String, default: "" },
}, { timestamps: true, collection: "emsFormSubmissions" });
const Sub = mongoose.models.EmsFormSubmission || mongoose.model("EmsFormSubmission", subSchema);
require("../../lib/ems/registry").add(Form, Sub, AU.Run);

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "field";
function cleanFields(list) {
  need(Array.isArray(list) && list.length, "Add at least one field."); need(list.length <= 40, "A form can have up to 40 fields.");
  const seen = new Set();
  return list.map((f) => {
    const label = str(f.label, 80); need(label, "Every field needs a label."); need(TYPES.includes(f.type), `"${label}": pick a field type.`);
    let key = slug(f.key || label); while (seen.has(key)) key += "_2"; seen.add(key);
    const options = f.type === "select" ? (Array.isArray(f.options) ? f.options : String(f.options || "").split(/\n|,/)).map((o) => str(o, 60)).filter(Boolean).slice(0, 30) : [];
    if (f.type === "select") need(options.length >= 2, `"${label}" needs at least two choices.`);
    return { key, label, type: f.type, required: !!f.required, options, help: str(f.help, 200) };
  });
}
function cleanAnswers(form, raw) {
  const out = {}; raw = raw && typeof raw === "object" ? raw : {};
  for (const f of form.fields) {
    let v = raw[f.key];
    if (f.type === "checkbox") v = !!v;
    else if (f.type === "number") v = v === "" || v === undefined || v === null ? null : Number(v);
    else if (f.type === "date") v = v ? new Date(v) : null;
    else v = v === undefined || v === null ? "" : str(v, f.type === "longtext" ? 4000 : 300);
    if (f.type === "number" && v !== null) need(Number.isFinite(v), `"${f.label}" needs a number.`);
    if (f.type === "date" && v) need(!isNaN(v), `"${f.label}" needs a date.`);
    if (f.type === "select" && v) need(f.options.includes(v), `"${f.label}": pick one of the choices.`);
    if (f.required) need(f.type === "checkbox" ? v === true : v !== null && v !== "", `"${f.label}" is required.`);
    out[f.key] = v;
  }
  return out;
}
const canReview = (req, form) => A.has(req, "forms.manage") || A.has(req, form.reviewPerm);
const formView = (f, extra = {}) => ({ id: String(f._id), title: f.title, about: f.about, fields: f.fields, reviewPerm: f.reviewPerm, open: f.open, oncePerMember: f.oncePerMember, archived: f.archived, updatedAt: f.updatedAt, ...extra });
const subView = (s) => ({ id: String(s._id), form: String(s.form), formTitle: s.formTitle, member: String(s.member), memberName: s.memberName, answers: s.answers, status: s.status, decidedByName: s.decidedByName || "", decidedAt: s.decidedAt, decisionNote: s.decisionNote, at: s.createdAt });

/* ---------- forms ---------- */
router.get("/forms", wrap(async (req, res) => {
  const manage = A.has(req, "forms.manage");
  const list = await Form.find(manage && req.query.all === "1" ? {} : { archived: false, ...(manage ? {} : { open: true }) }).sort({ title: 1 }).lean();
  const mine = await Sub.aggregate([{ $match: { member: req.ems.user._id } }, { $group: { _id: "$form", n: { $sum: 1 } } }]);
  const m = Object.fromEntries(mine.map((x) => [String(x._id), x.n]));
  const waiting = await Sub.aggregate([{ $match: { status: "Submitted" } }, { $group: { _id: "$form", n: { $sum: 1 } } }]);
  const w = Object.fromEntries(waiting.map((x) => [String(x._id), x.n]));
  res.json({ success: true, canManage: manage, types: TYPES, items: list.map((f) => formView(f, { mine: m[String(f._id)] || 0, waiting: canReview(req, f) ? w[String(f._id)] || 0 : undefined, canReview: canReview(req, f) })) });
}));
router.get("/forms/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such form.", 404);
  const f = await Form.findById(req.params.id).lean(); need(f && (!f.archived || A.has(req, "forms.manage")), "No such form.", 404);
  res.json({ success: true, form: formView(f, { canReview: canReview(req, f), done: f.oncePerMember ? !!(await Sub.exists({ form: f._id, member: req.ems.user._id })) : false }) });
}));
const formBody = (b, old) => {
  const o = {};
  if (b.title !== undefined || !old) { o.title = str(b.title, 100); need(o.title.length >= 3, "Give the form a title."); }
  if (b.about !== undefined) o.about = str(b.about, 1000);
  if (b.fields !== undefined || !old) o.fields = cleanFields(b.fields);
  if (b.reviewPerm !== undefined) { need(P.valid(b.reviewPerm), "Unknown permission."); o.reviewPerm = b.reviewPerm; }
  for (const k of ["open", "oncePerMember", "archived"]) if (b[k] !== undefined) o[k] = !!b[k];
  return o;
};
router.post("/forms", A.can("forms.manage"), wrap(async (req, res) => {
  const f = await Form.create({ ...formBody(req.body || {}), createdByName: req.ems.user.fullName });
  await A.audit(req, "form.create", { type: "form", id: f._id, label: f.title }, null, { fields: f.fields.length });
  res.status(201).json({ success: true, form: formView(f) });
}));
router.put("/forms/:id", A.can("forms.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such form.", 404);
  const f = await Form.findById(req.params.id); need(f, "No such form.", 404);
  const before = formView(f.toObject()); Object.assign(f, formBody(req.body || {}, f)); await f.save();
  await A.audit(req, "form.update", { type: "form", id: f._id, label: f.title }, before, formView(f.toObject()));
  res.json({ success: true, form: formView(f) });
}));
router.post("/forms/:id/submit", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such form.", 404);
  const f = await Form.findById(req.params.id).lean(); need(f && !f.archived, "No such form.", 404); need(f.open, "This form is closed.", 409);
  if (f.oncePerMember) need(!(await Sub.exists({ form: f._id, member: req.ems.user._id })), "You've already filled in this form.", 409);
  const answers = cleanAnswers(f, (req.body || {}).answers);
  const s = await Sub.create({ form: f._id, formTitle: f.title, member: req.ems.user._id, memberName: req.ems.user.fullName, answers });
  const reviewers = (await holders(f.reviewPerm)).filter((id) => String(id) !== String(req.ems.user._id));
  safe(notify(reviewers, { kind: "form", title: `New ${f.title}`, body: req.ems.user.fullName, link: "/ems/forms/answers/" + s._id }));
  AU.safeEmit("form.submitted", { form: f.title, member: req.ems.user.fullName }, req.ems.user._id);
  res.status(201).json({ success: true, submission: subView(s) });
}));
router.get("/forms/:id/answers", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such form.", 404);
  const f = await Form.findById(req.params.id).lean(); need(f, "No such form.", 404);
  const q = canReview(req, f) ? { form: f._id } : { form: f._id, member: req.ems.user._id };
  if (["Submitted", "Approved", "Rejected"].includes(req.query.status)) q.status = req.query.status;
  const list = await Sub.find(q).sort({ createdAt: -1 }).limit(300).lean();
  res.json({ success: true, form: formView(f), canReview: canReview(req, f), items: list.map(subView) });
}));
router.get("/forms/answers/mine", wrap(async (req, res) => {
  res.json({ success: true, items: (await Sub.find({ member: req.ems.user._id }).sort({ createdAt: -1 }).limit(100).lean()).map(subView) });
}));
router.get("/forms/answers/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const s = await Sub.findById(req.params.id).lean(); need(s, "Not found.", 404);
  const f = await Form.findById(s.form).lean();
  need(String(s.member) === String(req.ems.user._id) || (f && canReview(req, f)), "Not found.", 404);
  res.json({ success: true, submission: subView(s), form: f ? formView(f) : null, canReview: !!(f && canReview(req, f)) && String(s.member) !== String(req.ems.user._id) });
}));
router.post("/forms/answers/:id/:act(approve|reject)", wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const s = await Sub.findById(req.params.id); need(s, "Not found.", 404);
  const f = await Form.findById(s.form).lean(); need(f && canReview(req, f), "You can't decide these.", 403);
  need(String(s.member) !== String(req.ems.user._id), "Someone else decides your own form.", 403);
  need(s.status === "Submitted", "This one is already decided.", 409);
  const note = str((req.body || {}).note, 500); if (req.params.act === "reject") need(note.length >= 3, "Say why it's rejected.");
  Object.assign(s, { status: req.params.act === "approve" ? "Approved" : "Rejected", decidedByName: req.ems.user.fullName, decidedAt: new Date(), decisionNote: note }); await s.save();
  await A.audit(req, "form." + req.params.act, { type: "formSubmission", id: s._id, label: `${f.title}: ${s.memberName}` }, null, null, note);
  safe(notify(s.member, { kind: "form", title: `${f.title}: ${s.status.toLowerCase()}`, body: note, link: "/ems/forms/answers/" + s._id }));
  res.json({ success: true, submission: subView(s) });
}));

/* ---------- automation ---------- */
const ruleView = (r) => ({ id: String(r._id), name: r.name, enabled: r.enabled, trigger: r.trigger, conditions: r.conditions, actions: r.actions, runs: r.runs, lastRun: r.lastRun, lastError: r.lastError, updatedByName: r.updatedByName || r.createdByName || "" });
router.get("/automation", A.can("automation.manage"), wrap(async (req, res) => {
  const { Course } = require("../../models/ems/academy");
  const [rules, courses] = await Promise.all([AU.Rule.find().sort({ name: 1 }).lean(), Course.find({ archived: false, published: true }).select("title").lean()]);
  res.json({ success: true, items: rules.map(ruleView), triggers: AU.TRIGGERS, ops: AU.OPS, actions: AU.ACTIONS, perms: P.ALL.map((p) => [p, P.LABEL[p] || p]), discordKinds: require("../../lib/ems/discord").KINDS.map((k) => [k[0], k[1]]), courses: courses.map((c) => [String(c._id), c.title]) });
}));
router.post("/automation", A.can("automation.manage"), wrap(async (req, res) => {
  const r = await AU.Rule.create({ ...AU.clean(req.body || {}, need, str), createdByName: req.ems.user.fullName });
  await A.audit(req, "automation.create", { type: "automation", id: r._id, label: r.name }, null, ruleView(r));
  res.status(201).json({ success: true, rule: ruleView(r) });
}));
router.put("/automation/:id", A.can("automation.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such rule.", 404);
  const r = await AU.Rule.findById(req.params.id); need(r, "No such rule.", 404);
  const before = ruleView(r); Object.assign(r, AU.clean({ ...before, ...(req.body || {}) }, need, str), { updatedByName: req.ems.user.fullName }); await r.save();
  await A.audit(req, "automation.update", { type: "automation", id: r._id, label: r.name }, before, ruleView(r));
  res.json({ success: true, rule: ruleView(r) });
}));
router.delete("/automation/:id", A.can("automation.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such rule.", 404);
  const r = await AU.Rule.findByIdAndDelete(req.params.id); need(r, "No such rule.", 404);
  await A.audit(req, "automation.delete", { type: "automation", id: r._id, label: r.name }, ruleView(r), null);
  res.json({ success: true });
}));
router.get("/automation/runs", A.can("automation.manage"), wrap(async (req, res) => {
  res.json({ success: true, items: (await AU.Run.find().sort({ at: -1 }).limit(100).lean()).map((x) => ({ rule: String(x.rule), ruleName: x.ruleName, trigger: x.trigger, at: x.at, ok: x.ok, done: x.done, error: x.error })) });
}));

/* ---------- my notification settings ---------- */
const KINDS = [["dispatch", "Dispatch calls"], ["shift", "Shifts and swaps"], ["training", "Training"], ["academy", "Academy courses"], ["certificate", "Certificates"], ["report", "Reports"], ["leave", "Leave"], ["promotion", "Promotions"], ["event", "Calendar events"], ["announcement", "Announcements"], ["inventory", "Stock alerts"], ["asset", "Fleet"], ["form", "Forms"], ["automation", "Automation rules"], ["award", "Awards"], ["review", "Reviews"], ["recruitment", "Applications"]];
router.get("/notifications/settings", wrap(async (req, res) => {
  const u = await User.findById(req.ems.user._id).select("muted").lean();
  res.json({ success: true, kinds: KINDS, muted: (u && u.muted) || [] });
}));
router.put("/notifications/settings", wrap(async (req, res) => {
  const ok = new Set(KINDS.map((k) => k[0])), muted = [...new Set((Array.isArray((req.body || {}).muted) ? req.body.muted : []).filter((k) => ok.has(k)))];
  await User.updateOne({ _id: req.ems.user._id }, { $set: { muted } });
  res.json({ success: true, muted });
}));

module.exports = router;
module.exports.Form = Form; module.exports.Sub = Sub;
