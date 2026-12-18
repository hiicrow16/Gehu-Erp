// EMS patient records (MDT) and certificates (master plan Phase 7).
// patients.view: search and open records (every opening is audited) · patients.edit: create, edit, add encounters
// certs.issue: issue and revoke certificates. Anyone can check a certificate code on the public verify page
// (routes in `pub`, mounted before sign-in): it shows only the name, title, dates and whether it's valid.
const express = require("express");
const router = express.Router();
const pub = express.Router();
const { User, next } = require("../../models/ems/core");
const { Patient, Encounter, Certificate } = require("../../models/ems/patients");
const A = require("../../lib/ems/auth");
const N = require("../../lib/ems/notify");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const pref = (n) => `PAT-${String(n).padStart(5, "0")}`;
const FLAGS = ["DNR", "Violent", "Frequent caller", "Infectious", "Pregnant", "Diabetic", "Allergy alert", "Language barrier"];
const BLOOD = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const pview = (p) => ({ id: String(p._id), ref: pref(p.number), name: p.name, citizenId: p.citizenId, dob: p.dob, sex: p.sex, phone: p.phone, bloodType: p.bloodType, allergies: p.allergies, conditions: p.conditions, medications: p.medications, emergencyContact: p.emergencyContact, flags: p.flags || [], notes: p.notes, archived: p.archived, createdByName: p.createdByName, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) });
function pfields(b) {
  const o = {};
  if (b.name !== undefined) { o.name = str(b.name, 80); need(o.name.length >= 2, "Give the patient's name."); }
  for (const [k, n] of [["citizenId", 40], ["sex", 20], ["phone", 30], ["allergies", 500], ["conditions", 1000], ["medications", 1000], ["emergencyContact", 120], ["notes", 2000]]) if (b[k] !== undefined) o[k] = str(b[k], n);
  if (b.dob !== undefined) { o.dob = str(b.dob, 10); need(!o.dob || /^\d{4}-\d{2}-\d{2}$/.test(o.dob), "Date of birth as YYYY-MM-DD."); }
  if (b.bloodType !== undefined) { need(BLOOD.includes(b.bloodType), "Pick a blood type."); o.bloodType = b.bloodType; }
  if (b.flags !== undefined) { const f = (Array.isArray(b.flags) ? b.flags : String(b.flags).split(",")).map((x) => String(x).trim()).filter(Boolean); need(f.every((x) => FLAGS.includes(x)), "Unknown flag."); o.flags = [...new Set(f)]; }
  return o;
}

/* ---------- patients ---------- */
router.get("/patients/meta", A.can("patients.view"), wrap(async (req, res) => res.json({ success: true, flags: FLAGS, bloodTypes: BLOOD.filter(Boolean), canEdit: A.has(req, "patients.edit") })));
router.get("/patients", A.can("patients.view"), wrap(async (req, res) => {
  const q = str(req.query.q, 60), f = { archived: req.query.archived === "1" };
  if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); const n = parseInt(q.replace(/\D/g, ""), 10); f.$or = [{ name: rx }, { citizenId: rx }, { phone: rx }, ...(Number.isFinite(n) && /^(pat-?)?\d+$/i.test(q) ? [{ number: n }] : [])]; }
  const items = await Patient.find(f).sort({ updatedAt: -1 }).limit(q ? 50 : 30).lean();
  res.json({ success: true, items: items.map((p) => ({ id: String(p._id), ref: pref(p.number), name: p.name, citizenId: p.citizenId, dob: p.dob, flags: p.flags || [], updatedAt: iso(p.updatedAt) })) });
}));
router.post("/patients", A.can("patients.edit"), wrap(async (req, res) => {
  const o = pfields(req.body || {}); need(o.name, "Give the patient's name.");
  if (o.citizenId) { const dup = await Patient.findOne({ citizenId: o.citizenId, archived: false }).lean(); need(!dup, `There's already a record for that citizen ID: ${dup ? pref(dup.number) + " " + dup.name : ""}.`, 409); }
  const p = await Patient.create({ ...o, number: await next("patient"), createdBy: req.ems.user._id, createdByName: req.ems.user.fullName });
  await A.audit(req, "patient.create", { type: "patient", id: p._id, label: pref(p.number) });
  res.status(201).json({ success: true, patient: pview(p) });
}));
router.get("/patients/:id", A.can("patients.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such patient.", 404);
  const p = await Patient.findById(req.params.id).lean(); need(p, "No such patient.", 404);
  const enc = await Encounter.find({ patient: p._id }).sort({ at: -1 }).limit(200).lean();
  const { Report } = require("../../models/ems/records"), { Call } = require("../../models/ems/dispatch");
  const [reps, calls] = await Promise.all([Report.find({ _id: { $in: enc.map((e) => e.report).filter(Boolean) } }).select("ref title status").lean(), Call.find({ _id: { $in: enc.map((e) => e.call).filter(Boolean) } }).select("number title").lean()]);
  const R = Object.fromEntries(reps.map((r) => [String(r._id), r])), C = Object.fromEntries(calls.map((c) => [String(c._id), c]));
  await A.audit(req, "patient.view", { type: "patient", id: p._id, label: pref(p.number) }); // who looked at which record
  res.json({
    success: true, patient: pview(p), canEdit: A.has(req, "patients.edit"),
    encounters: enc.map((e) => ({ id: String(e._id), at: iso(e.at), kind: e.kind, summary: e.summary, byName: e.byName, report: e.report && R[String(e.report)] ? { id: String(e.report), ref: R[String(e.report)].ref, title: R[String(e.report)].title } : null, call: e.call && C[String(e.call)] ? { id: String(e.call), ref: `CALL-${String(C[String(e.call)].number).padStart(4, "0")}`, title: C[String(e.call)].title } : null })),
  });
}));
router.put("/patients/:id", A.can("patients.edit"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such patient.", 404);
  const p = await Patient.findById(req.params.id); need(p, "No such patient.", 404);
  const o = pfields(req.body || {}), before = {}, after = {};
  if (req.body && req.body.archived !== undefined) o.archived = !!req.body.archived;
  for (const [k, v] of Object.entries(o)) if (JSON.stringify(p[k]) !== JSON.stringify(v)) { before[k] = p[k]; after[k] = v; p[k] = v; }
  need(Object.keys(after).length, "Nothing to change.");
  await p.save();
  await A.audit(req, "patient.edit", { type: "patient", id: p._id, label: pref(p.number) }, Object.fromEntries(Object.keys(before).map((k) => [k, k === "notes" ? "(text)" : before[k]])), Object.fromEntries(Object.keys(after).map((k) => [k, k === "notes" ? "(text)" : after[k]])));
  res.json({ success: true, patient: pview(p) });
}));
router.post("/patients/:id/encounters", A.can("patients.edit"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such patient.", 404);
  const p = await Patient.findById(req.params.id).lean(); need(p && !p.archived, "No such patient.", 404);
  const b = req.body || {}, summary = str(b.summary, 2000); need(summary.length >= 3, "Write what happened.");
  const kind = ["Treatment", "Transport", "Hospital visit", "Follow-up", "Note"].includes(b.kind) ? b.kind : "Treatment";
  let report = null, call = null;
  if (b.report) { const { Report } = require("../../models/ems/records"); const r = OID.test(String(b.report)) ? await Report.findById(b.report).select("author").lean() : await Report.findOne({ ref: String(b.report).toUpperCase() }).select("author").lean(); need(r, "No such report."); report = r._id; }
  if (b.call) { const { Call } = require("../../models/ems/dispatch"); const n = parseInt(String(b.call).replace(/\D/g, ""), 10); const c = OID.test(String(b.call)) ? await Call.findById(b.call).select("_id").lean() : await Call.findOne({ number: n }).select("_id").lean(); need(c, "No such call."); call = c._id; }
  let at = new Date(); if (b.at) { at = new Date(b.at); need(!isNaN(at) && at <= new Date(Date.now() + 6e4), "That time is in the future."); }
  const e = await Encounter.create({ patient: p._id, at, kind, summary, report, call, by: req.ems.user._id, byName: req.ems.user.fullName });
  await Patient.updateOne({ _id: p._id }, { $currentDate: { updatedAt: true } });
  await A.audit(req, "patient.encounter", { type: "patient", id: p._id, label: pref(p.number) }, undefined, { kind });
  res.status(201).json({ success: true, encounter: { id: String(e._id) } });
}));

/* ---------- certificates ---------- */
const fmtCode = (c) => c.match(/.{1,4}/g).join("-");
const state = (c) => (c.revoked ? "Revoked" : c.expiresAt && new Date(c.expiresAt) < new Date() ? "Expired" : "Valid");
const cview = (c) => ({ id: String(c._id), code: fmtCode(c.code), member: String(c.member), memberName: c.memberName, memberEmsId: c.memberEmsId, title: c.title, kind: c.kind, details: c.details, issuedAt: iso(c.issuedAt), expiresAt: iso(c.expiresAt), issuedByName: c.issuedByName, state: state(c), revokedReason: c.revoked ? c.revokedReason : "", source: c.source || null });

// used by the academy too: issue one certificate (no duplicate for the same source while one is valid)
async function issue({ member, title, kind = "Certification", details = "", expiresAt = null, by = null, source = null }) {
  if (source) { const old = await Certificate.findOne({ member: member._id, "source.type": source.type, "source.id": String(source.id), revoked: false, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }); if (old) return { cert: old, existing: true }; }
  const cert = await Certificate.create({ member: member._id, memberName: member.fullName, memberEmsId: member.emsId, title, kind, details, expiresAt, issuedBy: by ? by._id : null, issuedByName: by ? by.fullName : "EMS Command", source });
  await N.safe(N.notify(member._id, { kind: "certificate", title: `Certificate: ${title}`, body: expiresAt ? `Valid until ${new Date(expiresAt).toDateString()}.` : "", link: "/ems/certificates" }));
  return { cert, existing: false };
}

router.get("/certificates", wrap(async (req, res) => {
  const all = A.has(req, "certs.issue") || A.has(req, "personnel.view"), f = { citizen: { $ne: true } }; // citizens' medical certificates live under Medical certificates
  if (req.query.member && all) { need(OID.test(String(req.query.member)), "No such member."); f.member = req.query.member; }
  else if (!all || req.query.mine === "1") f.member = req.ems.user._id;
  const items = await Certificate.find(f).sort({ issuedAt: -1 }).limit(300).lean();
  res.json({ success: true, items: items.map(cview), canIssue: A.has(req, "certs.issue") });
}));
router.post("/certificates", A.can("certs.issue"), wrap(async (req, res) => {
  const b = req.body || {}; need(OID.test(String(b.member || "")), "Pick a member.");
  const u = await User.findOne({ _id: b.member, archived: false }); need(u, "No such member.", 404);
  need(String(u._id) !== String(req.ems.user._id), "Ask someone else to issue your certificate.", 403);
  const title = str(b.title, 100); need(title.length >= 3, "Give the certificate a title.");
  let expiresAt = null; if (b.expiresAt) { expiresAt = new Date(b.expiresAt); need(!isNaN(expiresAt) && expiresAt > new Date(), "The expiry date must be in the future."); }
  const kind = ["Course", "Certification", "Specialisation", "Award", "Other"].includes(b.kind) ? b.kind : "Certification";
  const { cert } = await issue({ member: u, title, kind, details: str(b.details, 500), expiresAt, by: req.ems.user });
  await A.audit(req, "certificate.issue", { type: "certificate", id: cert._id, label: `${u.fullName}: ${title}` }, undefined, { code: cert.code, expiresAt });
  res.status(201).json({ success: true, certificate: cview(cert) });
}));
router.post("/certificates/:id/revoke", A.can("certs.issue"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such certificate.", 404);
  const c = await Certificate.findById(req.params.id); need(c, "No such certificate.", 404); need(!c.revoked, "Already revoked.", 409);
  const reason = str((req.body || {}).reason, 200); need(reason.length >= 3, "Say why (it's shown on the verify page).");
  Object.assign(c, { revoked: true, revokedAt: new Date(), revokedReason: reason, revokedByName: req.ems.user.fullName }); await c.save();
  await A.audit(req, "certificate.revoke", { type: "certificate", id: c._id, label: `${c.memberName}: ${c.title}` }, undefined, undefined, reason);
  res.json({ success: true, certificate: cview(c) });
}));
router.get("/certificates/:id/pdf", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such certificate.", 404);
  const c = await Certificate.findById(req.params.id).lean(); need(c, "No such certificate.", 404);
  need(String(c.member) === String(req.ems.user._id) || A.has(req, "certs.issue") || A.has(req, "personnel.view"), "No such certificate.", 404);
  const s = await A.settings(), origin = process.env.EMS_PUBLIC_ORIGIN || "https://hiicrow.site";
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="certificate-${fmtCode(c.code)}.pdf"` });
  require("../../lib/ems/certPdf").certificatePdf({ cert: { ...c, code: fmtCode(c.code), state: state(c) }, hospital: s.hospital || {}, tz: s.timezone || "Asia/Kolkata", verifyUrl: `${origin}/ems/verify/${fmtCode(c.code)}` }).pipe(res);
}));

/* ---------- public verify ---------- */
pub.get("/verify/:code", rateLimit({ windowMs: 60e3, max: 30, key: (req) => "emsverify:" + req.ip, message: "Too many checks. Wait a minute." }), wrap(async (req, res) => {
  const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  need(code.length === 12, "A certificate code has 12 letters and numbers.", 400);
  const c = await Certificate.findOne({ code }).lean();
  if (!c) return res.status(404).json({ success: false, message: "No certificate has that code." });
  const s = await A.settings();
  res.json({ success: true, certificate: { code: fmtCode(c.code), name: c.memberName, title: c.title, kind: c.kind, issuedAt: iso(c.issuedAt), expiresAt: iso(c.expiresAt), state: state(c), revokedReason: c.revoked ? c.revokedReason : "", issuer: (s.hospital && s.hospital.name) || "EMS Command" } });
}));

module.exports = router;
module.exports.pub = pub;
module.exports.issue = issue;
module.exports.cview = cview;
