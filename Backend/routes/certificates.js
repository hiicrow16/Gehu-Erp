// Certificates: students ask for one (bonafide, no objection, character, enrolment letter), the admin
// office approves or refuses it, the student prints the approved one, and anyone can check a printed
// copy on verify-cert.html with its code or QR. Mounted at /api/certificates.
//
// A printed copy says plainly that it needs the university office's seal and signature, and the public
// check shows only what is needed to match the paper: the name, the class and the last digits of the ID.

const express = require("express");
const crypto = require("crypto");
const router = express.Router();

const Certificate = require("../models/Certificate");
const Student = require("../models/Student");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const T = Certificate.TYPES, OID = /^[a-f0-9]{24}$/i, RULES = require("../lib/settings").live.certificates; // validDays, maxOpen (admin Settings)
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Certificates:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const id = (v) => { need(OID.test(String(v || "")), "That request doesn't exist.", 404); return String(v); };
const ALPHA = "ACDEFHJKLMNPQRTUVWXY3479"; // no 0/O, 1/I, 2/Z, 5/S, 6/G, 8/B look-alikes
const newCode = (type) => `${T[type].prefix}-${new Date().getFullYear()}-` + [...crypto.randomBytes(8)].map((b) => ALPHA[b % ALPHA.length]).join("");
const state = (c) => (c.status === "Approved" && c.validUntil && c.validUntil < new Date() ? "Expired" : c.status);
const out = (c, full) => ({
  _id: c._id, type: c.type, typeName: T[c.type].name, purpose: c.purpose, addressedTo: c.addressedTo, status: state(c), note: c.note,
  createdAt: c.createdAt, issuedAt: c.issuedAt, validUntil: c.validUntil, code: c.status === "Approved" || c.status === "Revoked" ? c.code : undefined,
  ...(full ? { snapshot: c.snapshot } : {}),
});
async function me(req) {
  const s = await Student.findOne({ user: req.user.id }).populate("course", "name").lean();
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  return s;
}

router.get("/types", protect, (req, res) => res.json({ success: true, types: Object.entries(T).map(([k, v]) => ({ key: k, name: v.name })) }));

/* ---------------- students ---------------- */
const askLimit = rateLimit({ windowMs: 24 * 3600 * 1000, max: 10, key: (req) => "cert:" + req.user.id, message: "You've asked for a lot of certificates today. Try again tomorrow." });

router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req);
  const list = await Certificate.find({ student: s._id }).sort({ createdAt: -1 }).limit(50);
  res.json({ success: true, items: list.map((c) => out(c)) });
}));

// POST /api/certificates { type, purpose, addressedTo }
router.post("/", protect, authorize("student"), askLimit, wrap(async (req, res) => {
  const s = await me(req), b = req.body || {};
  need(T[b.type], "Choose which certificate you need.");
  const purpose = text(b.purpose, 200);
  need(purpose.length >= 5, "Say what it's for, like “opening a bank account” or “passport application”.");
  need(s.course && s.semester, "Your course and semester aren't on record yet, so a certificate can't be made. Ask the admin office.", 409);
  need((await Certificate.countDocuments({ student: s._id, status: "Pending" })) < RULES.maxOpen, `You already have ${RULES.maxOpen} requests waiting. Wait for one to be decided.`, 409);
  need(!(await Certificate.exists({ student: s._id, type: b.type, purpose: new RegExp("^" + purpose.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i"), status: "Pending" })), "You've already asked for this one. It's waiting for the office.", 409);
  const c = await Certificate.create({ student: s._id, type: b.type, purpose, addressedTo: text(b.addressedTo, 200) });
  record(req, { action: "certificate-request", entity: "Certificate", entityId: c._id, summary: `${s.name} (${s.studentId}) asked for a ${T[c.type].name.toLowerCase()}: ${purpose}` });
  res.status(201).json({ success: true, message: "Sent to the admin office. You'll see the decision here.", item: out(c) });
}));

router.post("/:id/cancel", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req);
  const c = await Certificate.findOneAndUpdate({ _id: id(req.params.id), student: s._id, status: "Pending" }, { status: "Cancelled", decidedAt: new Date() }, { new: true });
  if (!c) { need(await Certificate.exists({ _id: req.params.id, student: s._id }), "That request doesn't exist.", 404); need(false, "Only a request that is still waiting can be cancelled.", 409); }
  res.json({ success: true, message: "Request cancelled.", item: out(c) });
}));

// GET /api/certificates/:id -> the full certificate, for printing (the student's own approved one, or any for admin)
router.get("/:id([a-fA-F0-9]{24})", protect, authorize("student", "admin"), wrap(async (req, res) => {
  const c = await Certificate.findById(req.params.id);
  need(c, "That certificate doesn't exist.", 404);
  if (req.user.role === "student") { const s = await me(req); need(String(c.student) === String(s._id), "That certificate doesn't exist.", 404); need(c.status === "Approved", "This certificate isn't approved.", 409); }
  res.json({ success: true, item: out(c, true) });
}));

/* ---------------- public check ---------------- */
const checkLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, key: (req) => "certv:" + req.ip, message: "Too many checks. Wait a few minutes." });
router.get("/verify/:code", checkLimit, wrap(async (req, res) => {
  const code = String(req.params.code || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 30);
  const c = /^[A-Z]{3}-\d{4}-[A-Z0-9]{8}$/.test(code) ? await Certificate.findOne({ code }) : null;
  res.set("Cache-Control", "no-store");
  if (!c) return res.json({ success: true, found: false, message: "No certificate has this code. Check it letter by letter, or the paper isn't from this portal." });
  const sn = c.snapshot || {}, st = state(c);
  res.json({
    success: true, found: true, valid: st === "Approved", status: st, code: c.code, typeName: T[c.type].name,
    name: sn.name, studentIdEnd: sn.studentId ? "…" + String(sn.studentId).slice(-3) : "", course: sn.course, semester: sn.semester,
    issuedAt: c.issuedAt, validUntil: c.validUntil, note: st === "Revoked" ? c.note : "",
  });
}));

/* ---------------- admin ---------------- */
const admin = [protect, authorize("admin")];

router.get("/", ...admin, wrap(async (req, res) => {
  const q = {};
  if (["Pending", "Approved", "Rejected", "Cancelled", "Revoked"].includes(req.query.status)) q.status = req.query.status;
  const term = text(req.query.q, 60);
  if (term) {
    const r = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    q.$or = [{ code: r }, { purpose: r }, { student: { $in: (await Student.find({ $or: [{ name: r }, { studentId: r }] }).select("_id").lean()).map((x) => x._id) } }];
  }
  const list = await Certificate.find(q).sort(q.status === "Pending" ? { createdAt: 1 } : { createdAt: -1 }).limit(300);
  const sm = {};
  (await Student.find({ _id: { $in: list.map((c) => c.student) } }).populate("course", "name").select("name studentId course semester").lean()).forEach((s) => (sm[s._id] = { name: s.name, studentId: s.studentId, course: s.course && s.course.name, semester: s.semester }));
  res.json({ success: true, validDays: RULES.validDays, pending: await Certificate.countDocuments({ status: "Pending" }), items: list.map((c) => ({ ...out(c), student: sm[c.student] || { name: "Student record removed" } })) });
}));

// POST /api/certificates/:id/approve { validDays, note }
router.post("/:id/approve", ...admin, wrap(async (req, res) => {
  const c0 = await Certificate.findById(id(req.params.id));
  need(c0, "That request doesn't exist.", 404);
  need(c0.status === "Pending", "Only a waiting request can be approved.", 409);
  const s = await Student.findById(c0.student).populate("course", "name").lean();
  need(s && s.course && s.semester, "The student's course and semester aren't on record, so the certificate can't be made.", 409);
  const days = req.body.validDays === undefined || req.body.validDays === "" ? RULES.validDays : Number(req.body.validDays);
  need(Number.isInteger(days) && days >= 7 && days <= 730, "Valid for 7 to 730 days.");
  const now = new Date(), snapshot = { name: s.name, studentId: s.studentId, course: s.course.name, semester: s.semester, department: s.department, admissionYear: s.admissionYear };
  let c = null;
  for (let i = 0; i < 5 && !c; i++) {
    try { c = await Certificate.findOneAndUpdate({ _id: c0._id, status: "Pending" }, { status: "Approved", code: newCode(c0.type), snapshot, issuedAt: now, validUntil: new Date(now.getTime() + days * 864e5), note: text(req.body.note, 500), decidedBy: req.user.id, decidedAt: now }, { new: true }); if (!c) need(false, "Someone else decided this request just now.", 409); }
    catch (e) { if (e.code !== 11000) throw e; }
  }
  record(req, { action: "certificate-approve", entity: "Certificate", entityId: c._id, summary: `Approved ${T[c.type].name.toLowerCase()} ${c.code} for ${s.name} (${s.studentId})` });
  res.json({ success: true, message: `Approved. Certificate ${c.code}.`, item: out(c, true) });
}));

async function close(req, res, from, to, verb) {
  const note = text((req.body || {}).note, 500);
  need(note.length >= 3, to === "Revoked" ? "Say why it's revoked. Anyone checking the code will see this." : "Say why, so the student knows what to do.");
  const c = await Certificate.findOneAndUpdate({ _id: id(req.params.id), status: from }, { status: to, note, decidedBy: req.user.id, decidedAt: new Date() }, { new: true });
  if (!c) { need(await Certificate.exists({ _id: req.params.id }), "That request doesn't exist.", 404); need(false, `Only ${from === "Pending" ? "a waiting request" : "an approved certificate"} can be ${verb}.`, 409); }
  record(req, { action: "certificate-" + to.toLowerCase(), entity: "Certificate", entityId: c._id, summary: `${to} ${T[c.type].name.toLowerCase()}${c.code ? " " + c.code : ""}: ${note}` });
  res.json({ success: true, message: to === "Revoked" ? "Revoked. Checking its code now says so." : "Refused.", item: out(c) });
}
router.post("/:id/reject", ...admin, wrap((req, res) => close(req, res, "Pending", "Rejected", "refused")));
router.post("/:id/revoke", ...admin, wrap((req, res) => close(req, res, "Approved", "Revoked", "revoked")));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
