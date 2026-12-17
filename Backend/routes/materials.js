// Course materials: teachers share notes, slides, lab manuals, question banks and links with the classes
// they teach; students of that course and semester read and download them. Admin can manage all.
// Mounted at /api/materials. Files go to GridFS through lib/files.js (same checks as assignments).

const express = require("express");
const router = express.Router();
const Material = require("../models/Material");
const Subject = require("../models/Subject");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const files = require("../lib/files");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i, KINDS = Material.schema.path("kind").enumValues;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope || e instanceof files.FileError) return res.status(e.status || 400).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Materials:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const id = (v) => { need(OID.test(String(v || "")), "That material doesn't exist.", 404); return String(v); };
function link(v) {
  const s = text(v, 500);
  if (!s) return "";
  let u; try { u = new URL(s); } catch (e) { u = null; }
  need(u && (u.protocol === "https:" || u.protocol === "http:"), "The link must start with https://");
  return u.href;
}
const out = (m, sm) => ({
  _id: m._id, title: m.title, description: m.description, unit: m.unit, kind: m.kind, link: m.link, pinned: m.pinned, downloads: m.downloads,
  files: m.files.map((f) => ({ id: f.id, name: f.name, size: f.size })), byName: m.byName, createdAt: m.createdAt, updatedAt: m.updatedAt,
  subject: sm ? sm[m.subject] || { _id: m.subject, name: "Subject removed" } : m.subject,
});
async function subjectMap(ids) { const m = {}; (await Subject.find({ _id: { $in: ids } }).select("name code semester").lean()).forEach((s) => (m[s._id] = s)); return m; }
async function mySubjects(req) {
  if (req.user.role === "admin") return null;
  const f = await Faculty.findOne({ user: req.user.id }).select("subjects name").lean();
  return f ? f.subjects.map(String) : [];
}
async function staffMaterial(req, mid) {
  const m = await Material.findById(id(mid));
  need(m, "That material doesn't exist.", 404);
  const mine = await mySubjects(req);
  need(mine === null || mine.includes(String(m.subject)), "You don't teach this subject.", 403);
  return m;
}

/* ---------------- students ---------------- */
router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id }).lean();
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  if (!s.course || !s.semester) return res.json({ success: true, subjects: [], items: [] });
  const subjects = await Subject.find({ course: s.course, semester: s.semester }).sort({ name: 1 }).select("name code").lean();
  const list = await Material.find({ course: s.course, semester: s.semester }).sort({ pinned: -1, createdAt: -1 }).limit(500);
  const sm = {}; subjects.forEach((x) => (sm[x._id] = x));
  res.json({ success: true, subjects, items: list.filter((m) => sm[m.subject]).map((m) => out(m, sm)) });
}));

// GET /api/materials/:id/files/:fid -> download (students of the class, its teachers, admin)
const dlLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 200, key: (req) => "matdl:" + req.user.id, message: "Too many downloads. Wait a few minutes." });
router.get("/:id/files/:fid", protect, dlLimit, wrap(async (req, res) => {
  const m = await Material.findById(id(req.params.id));
  need(m, "That material doesn't exist.", 404);
  if (req.user.role === "student") {
    const s = await Student.findOne({ user: req.user.id }).select("course semester").lean();
    need(s && String(s.course) === String(m.course) && s.semester === m.semester, "That material doesn't exist.", 404);
  } else if (req.user.role === "faculty") {
    need((await mySubjects(req)).includes(String(m.subject)), "You don't teach this subject.", 403);
  } else need(req.user.role === "admin", "Not allowed.", 403);
  const f = m.files.find((x) => String(x.id) === String(req.params.fid));
  need(f, "That file isn't part of this material.", 404);
  if (req.user.role === "student") await Material.updateOne({ _id: m._id }, { $inc: { downloads: 1 } });
  await files.send(res, f.id, f.name);
}));

/* ---------------- teachers and admin ---------------- */
const staff = [protect, authorize("faculty", "admin")];
router.get("/options", ...staff, wrap(async (req, res) => {
  const mine = await mySubjects(req);
  const subjects = await Subject.find(mine === null ? {} : { _id: { $in: mine } }).populate("course", "name").sort({ name: 1 }).lean();
  res.json({ success: true, kinds: KINDS, limits: { files: files.MAX_FILES, mb: Math.round(files.MAX_BYTES / 1048576), allowed: files.ALLOWED_TEXT }, subjects: subjects.map((s) => ({ _id: s._id, name: s.name, code: s.code, semester: s.semester, course: s.course && s.course.name })) });
}));

router.get("/", ...staff, wrap(async (req, res) => {
  const mine = await mySubjects(req), q = mine === null ? {} : { subject: { $in: mine } };
  if (OID.test(String(req.query.subject || ""))) { need(mine === null || mine.includes(String(req.query.subject)), "You don't teach this subject.", 403); q.subject = req.query.subject; }
  const list = await Material.find(q).sort({ pinned: -1, createdAt: -1 }).limit(500);
  const sm = await subjectMap([...new Set(list.map((m) => String(m.subject)))]);
  res.json({ success: true, items: list.map((m) => out(m, sm)) });
}));

const upLimit = rateLimit({ windowMs: 3600 * 1000, max: 60, key: (req) => "matup:" + req.user.id, message: "Too many uploads this hour. Wait a while." });
async function fields(req, b) {
  const o = { title: text(b.title, 150), description: text(b.description, 2000), unit: text(b.unit, 40), kind: KINDS.includes(b.kind) ? b.kind : "Notes", link: link(b.link), pinned: b.pinned === true || b.pinned === "true" };
  need(o.title.length >= 3, "Give it a title, like “Unit 2 notes: normalisation”.");
  return o;
}
router.post("/", ...staff, upLimit, files.receive("files"), wrap(async (req, res) => {
  const b = req.body || {};
  need(OID.test(String(b.subject || "")), "Choose the subject.");
  const mine = await mySubjects(req);
  need(mine === null || mine.includes(String(b.subject)), "You don't teach this subject.", 403);
  const sub = await Subject.findById(b.subject).lean();
  need(sub, "That subject doesn't exist.", 404);
  const o = await fields(req, b);
  need((req.files || []).length || o.link, "Attach a file or add a link.");
  const saved = await files.store(req.files || [], { kind: "material", subject: sub._id });
  const who = req.user.role === "admin" ? "Admin office" : ((await Faculty.findOne({ user: req.user.id }).select("name").lean()) || {}).name || "Teacher";
  try {
    const m = await Material.create({ ...o, subject: sub._id, course: sub.course, semester: sub.semester, files: saved, by: req.user.id, byName: who });
    record(req, { action: "material-add", entity: "Material", entityId: m._id, summary: `Shared “${m.title}” in ${sub.name}` });
    res.status(201).json({ success: true, message: "Shared with the class.", item: out(m) });
  } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
}));

// PUT /api/materials/:id  (multipart: fields, new files, and removeFiles = ids to drop)
router.put("/:id", ...staff, upLimit, files.receive("files"), wrap(async (req, res) => {
  const m = await staffMaterial(req, req.params.id), b = req.body || {};
  const o = await fields(req, b);
  const drop = [].concat(b.removeFiles || []).map(String);
  const keep = m.files.filter((f) => !drop.includes(String(f.id)));
  need(keep.length + (req.files || []).length <= files.MAX_FILES, `At most ${files.MAX_FILES} files.`);
  need(keep.length + (req.files || []).length || o.link, "Keep a file or a link, or remove the material instead.");
  const saved = await files.store(req.files || [], { kind: "material", subject: m.subject });
  const gone = m.files.filter((f) => drop.includes(String(f.id))).map((f) => f.id);
  Object.assign(m, o, { files: keep.concat(saved) });
  try { await m.save(); } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
  await files.remove(gone);
  record(req, { action: "material-edit", entity: "Material", entityId: m._id, summary: `Edited “${m.title}”` });
  res.json({ success: true, message: "Saved.", item: out(m) });
}));

router.delete("/:id", ...staff, wrap(async (req, res) => {
  const m = await staffMaterial(req, req.params.id);
  await m.deleteOne();
  await files.remove(m.files.map((f) => f.id));
  record(req, { action: "material-delete", entity: "Material", entityId: m._id, summary: `Removed “${m.title}”` });
  res.json({ success: true, message: "Removed." });
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
