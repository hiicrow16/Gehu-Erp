// Grievances: students raise them, the admin office handles them, teachers answer the ones
// assigned to them. Mounted at /api/grievances. Every rule is checked here.
//
//   Open -> In Progress -> Resolved -> Closed
//   - A student can withdraw while Open, close a Resolved case with a rating, or reopen it
//     once within 7 days of it being resolved.
//   - Resolving needs a written resolution. Ragging or harassment cases start as Urgent.
//   - "Anonymous" hides the student's name from teachers. The admin office always sees it.
//   - Staff can write internal notes that the student never sees.

const express = require("express");
const crypto = require("crypto");
const router = express.Router();

const Grievance = require("../models/Grievance");
const Student = require("../models/Student");
const Faculty = require("../models/Faculty");
const User = require("../models/User");
const files = require("../lib/files");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i;
const MAX_FILES = 3, MAX_OPEN = 5, REOPEN_DAYS = 7, MAX_REOPEN = 1;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope || e instanceof files.FileError) return res.status(e.status || 400).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Grievances:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
const newCode = () => "GRV-" + crypto.randomBytes(5).toString("base64url").replace(/[-_]/g, "X").slice(0, 6).toUpperCase();
const reopenUntil = (g) => (g.resolvedAt ? new Date(g.resolvedAt.getTime() + REOPEN_DAYS * 864e5) : null);

async function displayName(req) {
  if (req.user.role === "student") { const s = await Student.findOne({ user: req.user.id }).select("name").lean(); return s ? s.name : "Student"; }
  if (req.user.role === "faculty") { const f = await Faculty.findOne({ user: req.user.id }).select("name").lean(); return f ? f.name : "Teacher"; }
  return "Admin office";
}

// Finds a grievance the caller may see: the student who raised it, the teacher it is assigned to, or an admin.
async function visible(req, gid) {
  need(OID.test(String(gid || "")), "That grievance doesn't exist.", 404);
  const g = await Grievance.findById(gid);
  const r = req.user.role;
  const ok = g && (r === "admin" || (r === "student" && String(g.user) === String(req.user.id)) || (r === "faculty" && g.assignedTo && String(g.assignedTo) === String(req.user.id)));
  need(ok, "That grievance doesn't exist.", 404); // same answer whether it exists or not
  return g;
}

// What each kind of reader is shown
async function out(g, req, full) {
  const r = req.user.role, staff = r !== "student", hide = r === "faculty" && g.anonymous;
  let who = null;
  if (staff) {
    const s = await Student.findById(g.student).populate("course", "name").select("name studentId course semester email phone").lean();
    who = hide ? { name: "Anonymous student" } : s ? { name: s.name, studentId: s.studentId, course: s.course && s.course.name, semester: s.semester, email: s.email, phone: s.phone } : { name: "Student record removed" };
  }
  let assignee = null;
  if (g.assignedTo) {
    const f = await Faculty.findOne({ user: g.assignedTo }).select("name department").lean();
    assignee = f ? { id: g.assignedTo, name: f.name, department: f.department } : { id: g.assignedTo, name: "Staff member" };
  }
  const until = reopenUntil(g), now = new Date(), mine = r === "student";
  const o = {
    _id: g._id, code: g.code, category: g.category, title: g.title, priority: g.priority, status: g.status,
    anonymous: g.anonymous, withdrawn: g.withdrawn, createdAt: g.createdAt, lastActivityAt: g.lastActivityAt,
    resolvedAt: g.resolvedAt, closedAt: g.closedAt, resolution: g.resolution, rating: g.rating, feedback: g.feedback,
    reopened: g.reopened, assignee, student: who,
    files: g.files.map((f) => ({ id: f.id, name: f.name, size: f.size, type: f.type })),
    messageCount: g.messages.filter((m) => staff || !m.internal).length,
    can: mine ? {
      reply: g.status === "Open" || g.status === "In Progress",
      withdraw: g.status === "Open",
      close: g.status === "Resolved",
      reopen: g.status === "Resolved" && g.reopened < MAX_REOPEN && until && now <= until,
      reopenUntil: g.status === "Resolved" && g.reopened < MAX_REOPEN ? until : null,
    } : { reply: g.status !== "Closed", manage: r === "admin", resolve: g.status === "Open" || g.status === "In Progress" },
  };
  if (full) {
    o.description = g.description;
    o.messages = g.messages.filter((m) => staff || !m.internal).map((m) => ({
      _id: m._id, role: m.role, internal: m.internal, at: m.at, text: m.text,
      name: m.role === "student" && hide ? "Student" : m.name,
      mine: m.by && String(m.by) === String(req.user.id),
      files: m.files.map((f) => ({ id: f.id, name: f.name, size: f.size, type: f.type })),
    }));
  }
  return o;
}

// adds a line to the conversation (and touches lastActivityAt)
function say(g, req, name, body, extra = {}) {
  g.messages.push({ by: req.user.id, role: req.user.role, name, text: body, ...extra });
  g.lastActivityAt = new Date();
}
const system = (g, body) => { g.messages.push({ role: "system", name: "Portal", text: body }); g.lastActivityAt = new Date(); };

/* ---------------- students ---------------- */
// counts every try, rejected ones too; the 5-open limit is what really stops flooding
const raiseLimit = rateLimit({ windowMs: 24 * 60 * 60 * 1000, max: 20, key: (req) => "grv:" + req.user.id, message: "You've raised a lot of grievances today. Try again tomorrow, or visit the office." });
const replyLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 30, key: (req) => "grvr:" + req.user.id, message: "Too many messages. Wait a few minutes." });

// GET /api/grievances/options -> categories etc. for the form
router.get("/options", protect, (req, res) => {
  res.json({ success: true, categories: Grievance.CATEGORIES, statuses: Grievance.STATUSES, priorities: Grievance.PRIORITIES, maxFiles: MAX_FILES, maxOpen: MAX_OPEN, reopenDays: REOPEN_DAYS });
});

// GET /api/grievances/mine (student)
router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const list = await Grievance.find({ user: req.user.id }).sort({ lastActivityAt: -1 });
  res.json({ success: true, items: await Promise.all(list.map((g) => out(g, req, false))) });
}));

// POST /api/grievances (student, multipart: category, title, description, anonymous, files[])
router.post("/", protect, authorize("student"), raiseLimit, files.receive("files"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id });
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  const b = req.body || {}, category = String(b.category || ""), title = text(b.title, 150), description = text(b.description, 3000);
  need(Grievance.CATEGORIES.includes(category), "Choose a category.");
  need(title.length >= 5, "Give it a short title (at least 5 characters).");
  need(description.length >= 20, "Describe what happened (at least 20 characters), so the office can act on it.");
  need((req.files || []).length <= MAX_FILES, `Attach at most ${MAX_FILES} files.`);
  const open = await Grievance.countDocuments({ user: req.user.id, status: { $in: ["Open", "In Progress"] } });
  need(open < MAX_OPEN, `You already have ${open} open grievances. Wait for one to be answered, or withdraw one.`, 409);
  const saved = await files.store(req.files, { kind: "grievance", student: s._id });
  const g = new Grievance({ student: s._id, user: req.user.id, category, title, description, files: saved, anonymous: b.anonymous === "true" || b.anonymous === true, priority: category === "Ragging or harassment" ? "Urgent" : "Normal" });
  for (let i = 0; i < 5; i++) {
    g.code = newCode();
    try { await g.save(); break; } catch (e) { if (e.code !== 11000 || i === 4) { await files.remove(saved.map((f) => f.id)); throw e; } }
  }
  record(req, { action: "grievance-raise", entity: "Grievance", entityId: g._id, summary: `${s.name} (${s.studentId}) raised ${g.code}: ${category}` });
  res.status(201).json({ success: true, message: `Sent. Your grievance number is ${g.code}.`, item: await out(g, req, true) });
}));

// POST /api/grievances/:id/withdraw (student, only while Open)
router.post("/:id/withdraw", protect, authorize("student"), wrap(async (req, res) => {
  const g = await visible(req, req.params.id);
  need(g.status === "Open", "Only a grievance nobody has started on can be withdrawn.", 409);
  g.status = "Closed"; g.withdrawn = true; g.closedAt = new Date();
  system(g, "The student withdrew this grievance.");
  await g.save();
  record(req, { action: "grievance-withdraw", entity: "Grievance", entityId: g._id, summary: `${g.code} withdrawn` });
  res.json({ success: true, message: "Withdrawn.", item: await out(g, req, true) });
}));

// POST /api/grievances/:id/close (student) { rating 1-5, feedback }
router.post("/:id/close", protect, authorize("student"), wrap(async (req, res) => {
  const g = await visible(req, req.params.id);
  need(g.status === "Resolved", "Only a resolved grievance can be closed.", 409);
  const rating = Number(req.body.rating);
  need(Number.isInteger(rating) && rating >= 1 && rating <= 5, "Choose a rating from 1 to 5 stars.");
  g.status = "Closed"; g.closedAt = new Date(); g.rating = rating; g.feedback = text(req.body.feedback, 1000);
  system(g, `The student closed this grievance and rated the resolution ${rating} out of 5.`);
  await g.save();
  record(req, { action: "grievance-close", entity: "Grievance", entityId: g._id, summary: `${g.code} closed, rated ${rating}/5` });
  res.json({ success: true, message: "Closed. Thank you for the rating.", item: await out(g, req, true) });
}));

// POST /api/grievances/:id/reopen (student) { reason }
router.post("/:id/reopen", protect, authorize("student"), wrap(async (req, res) => {
  const g = await visible(req, req.params.id), until = reopenUntil(g);
  need(g.status === "Resolved", "Only a resolved grievance can be reopened.", 409);
  need(g.reopened < MAX_REOPEN, "This grievance has been reopened once already. Raise a new one, or visit the office.", 409);
  need(until && new Date() <= until, `A grievance can be reopened only within ${REOPEN_DAYS} days of being resolved.`, 409);
  const reason = text(req.body.reason, 3000);
  need(reason.length >= 10, "Say why the problem isn't solved (at least 10 characters).");
  g.status = "In Progress"; g.reopened += 1; g.resolvedAt = null;
  say(g, req, await displayName(req), reason);
  system(g, "The student reopened this grievance.");
  await g.save();
  record(req, { action: "grievance-reopen", entity: "Grievance", entityId: g._id, summary: `${g.code} reopened` });
  res.json({ success: true, message: "Reopened. The office will look at it again.", item: await out(g, req, true) });
}));

/* ---------------- everyone who may see it ---------------- */

// GET /api/grievances/:id -> the full case with its conversation
router.get("/:id([a-fA-F0-9]{24})", protect, wrap(async (req, res) => {
  const g = await visible(req, req.params.id);
  res.json({ success: true, item: await out(g, req, true) });
}));

// POST /api/grievances/:id/messages (multipart: text, internal?, files[]) -> a reply
router.post("/:id/messages", protect, replyLimit, files.receive("files"), wrap(async (req, res) => {
  const g = await visible(req, req.params.id), r = req.user.role;
  need(g.status !== "Closed", "This grievance is closed.", 409);
  need(r !== "student" || g.status !== "Resolved", "This grievance is resolved. Reopen it if the problem isn't solved.", 409);
  const body = text(req.body.text, 3000);
  need(body.length >= 2, "Write a message.");
  need((req.files || []).length <= MAX_FILES, `Attach at most ${MAX_FILES} files.`);
  const internal = r !== "student" && String(req.body.internal) === "true";
  const saved = await files.store(req.files, { kind: "grievance", grievance: g._id });
  say(g, req, await displayName(req), body, { files: saved, internal });
  // a staff reply to a new case means someone is on it
  if (r !== "student" && !internal && g.status === "Open") { g.status = "In Progress"; system(g, "Status changed to In Progress."); }
  try { await g.save(); } catch (e) { await files.remove(saved.map((f) => f.id)); throw e; }
  res.status(201).json({ success: true, message: internal ? "Note saved (staff only)." : "Sent.", item: await out(g, req, true) });
}));

// GET /api/grievances/:id/files/:file -> a file from the case or from a message the caller may see
router.get("/:id/files/:file", protect, wrap(async (req, res) => {
  const g = await visible(req, req.params.id), fid = String(req.params.file);
  const pool = g.files.concat(...g.messages.filter((m) => req.user.role !== "student" || !m.internal).map((m) => m.files));
  const f = pool.find((x) => String(x.id) === fid);
  need(f, "That file isn't part of this grievance.", 404);
  await files.send(res, f.id, f.name);
}));

/* ---------------- staff ---------------- */

// GET /api/grievances?status=&category=&priority=&q= (admin: all; teacher: assigned to them)
router.get("/", protect, authorize("admin", "faculty"), wrap(async (req, res) => {
  const q = {};
  if (req.user.role === "faculty") q.assignedTo = req.user.id;
  if (Grievance.STATUSES.includes(req.query.status)) q.status = req.query.status;
  else if (req.query.status === "active") q.status = { $in: ["Open", "In Progress"] };
  if (Grievance.CATEGORIES.includes(req.query.category)) q.category = req.query.category;
  if (Grievance.PRIORITIES.includes(req.query.priority)) q.priority = req.query.priority;
  const term = text(req.query.q, 60);
  if (term) {
    const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const or = [{ code: rx }, { title: rx }];
    if (req.user.role === "admin") { const st = await Student.find({ $or: [{ name: rx }, { studentId: rx }] }).select("_id").lean(); if (st.length) or.push({ student: { $in: st.map((x) => x._id) } }); }
    q.$or = or;
  }
  const list = await Grievance.find(q).sort({ lastActivityAt: -1 }).limit(300);
  const rank = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
  const items = await Promise.all(list.map((g) => out(g, req, false)));
  // unfinished cases first, most urgent first, then the oldest waiting
  const live = (x) => (x.status === "Open" || x.status === "In Progress" ? 0 : 1);
  items.sort((a, b) => live(a) - live(b) || (live(a) === 0 ? rank[a.priority] - rank[b.priority] || new Date(a.lastActivityAt) - new Date(b.lastActivityAt) : new Date(b.lastActivityAt) - new Date(a.lastActivityAt)));
  res.json({ success: true, items });
}));

// GET /api/grievances/stats (admin)
router.get("/stats", protect, authorize("admin"), wrap(async (req, res) => {
  const all = await Grievance.find({}).select("status category priority createdAt resolvedAt closedAt rating withdrawn").lean();
  const by = (k) => all.reduce((m, g) => ((m[g[k]] = (m[g[k]] || 0) + 1), m), {});
  const done = all.filter((g) => g.resolvedAt || (g.closedAt && !g.withdrawn));
  const days = done.map((g) => ((g.resolvedAt || g.closedAt) - g.createdAt) / 864e5);
  const rated = all.filter((g) => g.rating);
  res.json({
    success: true, total: all.length, byStatus: by("status"), byCategory: by("category"),
    urgentOpen: all.filter((g) => g.priority === "Urgent" && (g.status === "Open" || g.status === "In Progress")).length,
    avgDays: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
    avgRating: rated.length ? Math.round((rated.reduce((a, g) => a + g.rating, 0) / rated.length) * 10) / 10 : null, rated: rated.length,
  });
}));

// GET /api/grievances/assignees (admin) -> teachers a case can be given to
router.get("/assignees", protect, authorize("admin"), wrap(async (req, res) => {
  const fac = await Faculty.find({}).select("name facultyId department user").sort({ name: 1 }).lean();
  const active = new Set((await User.find({ _id: { $in: fac.map((f) => f.user) }, isActive: true }).select("_id").lean()).map((u) => String(u._id)));
  res.json({ success: true, items: fac.filter((f) => active.has(String(f.user))).map((f) => ({ user: f.user, name: f.name, facultyId: f.facultyId, department: f.department })) });
}));

// PATCH /api/grievances/:id  admin: { status, priority, assignedTo (user id or ""), resolution }
//                            teacher (assigned): { status: "In Progress" | "Resolved", resolution }
router.patch("/:id", protect, authorize("admin", "faculty"), wrap(async (req, res) => {
  const g = await visible(req, req.params.id), b = req.body || {}, admin = req.user.role === "admin", changes = [];
  need(g.status !== "Closed", "This grievance is closed.", 409);
  if (b.priority !== undefined && b.priority !== g.priority) {
    need(admin, "Only the admin office can change the priority.", 403);
    need(Grievance.PRIORITIES.includes(b.priority), "Choose a valid priority.");
    changes.push(`Priority changed to ${b.priority}.`); g.priority = b.priority;
  }
  if (b.assignedTo !== undefined && String(b.assignedTo || "") !== String(g.assignedTo || "")) {
    need(admin, "Only the admin office can assign a grievance.", 403);
    if (b.assignedTo) {
      need(OID.test(String(b.assignedTo)), "Choose a teacher from the list.");
      const f = await Faculty.findOne({ user: b.assignedTo }).select("name").lean(), u = await User.findOne({ _id: b.assignedTo, isActive: true, role: "faculty" }).lean();
      need(f && u, "Choose a teacher from the list.");
      g.assignedTo = b.assignedTo; changes.push(`Assigned to ${f.name}.`);
    } else { g.assignedTo = null; changes.push("No longer assigned to a teacher."); }
  }
  if (b.status !== undefined && b.status !== g.status) {
    const allowed = admin ? ["Open", "In Progress", "Resolved"] : ["In Progress", "Resolved"];
    need(allowed.includes(b.status), admin ? "Closing is up to the student, after it's resolved." : "You can mark it In Progress or Resolved.", 403);
    if (b.status === "Resolved") {
      const resolution = text(b.resolution, 3000);
      need(resolution.length >= 10, "Write what was done to resolve it (at least 10 characters). The student will see it.");
      g.resolution = resolution; g.resolvedAt = new Date();
      say(g, req, await displayName(req), "Resolution: " + resolution);
    } else if (g.status === "Resolved") g.resolvedAt = null;
    changes.push(`Status changed to ${b.status}.`); g.status = b.status;
  }
  need(changes.length, "Nothing to change.");
  changes.forEach((c) => system(g, c));
  await g.save();
  record(req, { action: "grievance-update", entity: "Grievance", entityId: g._id, summary: `${g.code}: ${changes.join(" ")}` });
  res.json({ success: true, message: "Saved.", item: await out(g, req, true) });
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
