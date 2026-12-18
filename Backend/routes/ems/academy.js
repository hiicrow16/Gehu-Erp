// EMS academy (master plan Phase 8). academy.view: take published courses · academy.manage: write courses, assign
// them, see results. Exams: the server draws the questions and shuffles the choices, keeps the answer key, marks the
// attempt, enforces the time limit, the attempt limit and the wait before a retake. A pass can issue a certificate.
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const { User, Rank } = require("../../models/ems/core");
const { Course, Enrolment } = require("../../models/ems/academy");
const { Certificate } = require("../../models/ems/patients");
const A = require("../../lib/ems/auth");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const me = (req) => req.ems.user;
const manage = (req) => A.has(req, "academy.manage");
const shuffle = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function loadCourse(id, req) {
  need(OID.test(String(id)), "No such course.", 404);
  const c = await Course.findById(id); need(c && (manage(req) || (c.published && !c.archived)), "No such course.", 404);
  return c;
}
const forMe = (c, user) => !c.ranks.length || c.ranks.some((r) => String(r) === String(user.rank));
function canStart(c, e, now = Date.now()) {
  if (e && e.passedAt) return { ok: false, why: "You've passed this course." };
  if (!c.questions.length) return { ok: false, why: "This course has no exam yet." };
  if (c.lessonsFirst && c.lessons.length && (!e || c.lessons.some((l) => !e.lessonsDone.some((x) => String(x) === String(l._id))))) return { ok: false, why: "Read every lesson first." };
  const done = e ? e.attempts.filter((a) => a.submittedAt) : [];
  if (c.maxAttempts && done.length >= c.maxAttempts) return { ok: false, why: `You've used all ${c.maxAttempts} attempts. Ask command staff to reset them.` };
  const last = done[done.length - 1];
  if (last && c.retakeHours && now - new Date(last.submittedAt) < c.retakeHours * 36e5) return { ok: false, why: `You can retake it ${new Date(new Date(last.submittedAt).getTime() + c.retakeHours * 36e5).toUTCString()}.`, at: new Date(new Date(last.submittedAt).getTime() + c.retakeHours * 36e5) };
  return { ok: true };
}
const open = (e) => e && e.attempts.find((a) => !a.submittedAt);
const summary = (c, e, user) => ({
  id: String(c._id), title: c.title, description: c.description, category: c.category, mandatory: c.mandatory && forMe(c, user), lessons: c.lessons.length, questions: c.questions.length,
  passPct: c.passPct, examSize: Math.min(c.examSize, c.questions.length), timeLimitMin: c.timeLimitMin, maxAttempts: c.maxAttempts,
  progress: e ? { lessonsDone: e.lessonsDone.length, attempts: e.attempts.filter((a) => a.submittedAt).length, best: Math.max(0, ...e.attempts.filter((a) => a.submittedAt).map((a) => a.pct || 0)), passedAt: iso(e.passedAt), dueAt: iso(e.dueAt), assignedByName: e.assignedByName || "" } : null,
});

/* ---------- learner ---------- */
router.get("/academy", A.can("academy.view"), wrap(async (req, res) => {
  const [courses, mine] = await Promise.all([Course.find({ published: true, archived: false }).sort({ category: 1, title: 1 }), Enrolment.find({ member: me(req)._id })]);
  const E = Object.fromEntries(mine.map((e) => [String(e.course), e]));
  const list = courses.filter((c) => forMe(c, me(req)) || E[String(c._id)]).map((c) => summary(c, E[String(c._id)], me(req)));
  const certs = await Certificate.find({ member: me(req)._id, revoked: false }).sort({ issuedAt: -1 }).lean();
  res.json({ success: true, courses: list, canManage: manage(req), certificates: certs.map((x) => ({ id: String(x._id), title: x.title, expiresAt: iso(x.expiresAt), expired: !!(x.expiresAt && x.expiresAt < new Date()) })) });
}));
router.get("/academy/courses/:id", A.can("academy.view"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req), e = await Enrolment.findOne({ course: c._id, member: me(req)._id });
  const att = open(e), st = att ? { ok: true, resume: true } : canStart(c, e);
  res.json({
    success: true, course: { ...summary(c, e, me(req)), lessons: c.lessons.map((l) => ({ id: String(l._id), title: l.title, body: l.body, minutes: l.minutes, done: !!(e && e.lessonsDone.some((x) => String(x) === String(l._id))) })), cert: c.cert },
    exam: st, history: e ? e.attempts.filter((a) => a.submittedAt).map((a) => ({ at: iso(a.submittedAt), pct: a.pct, passed: a.passed })) : [], canManage: manage(req),
  });
}));
router.post("/academy/courses/:id/lessons/:lid/done", A.can("academy.view"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req); need(c.lessons.id(req.params.lid), "No such lesson.", 404);
  await Enrolment.updateOne({ course: c._id, member: me(req)._id }, { $addToSet: { lessonsDone: c.lessons.id(req.params.lid)._id } }, { upsert: true });
  res.json({ success: true });
}));
router.post("/academy/courses/:id/exam", A.can("academy.view"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req);
  let e = await Enrolment.findOne({ course: c._id, member: me(req)._id }) || new Enrolment({ course: c._id, member: me(req)._id });
  let a = open(e);
  if (a && c.timeLimitMin && Date.now() - a.startedAt > c.timeLimitMin * 6e4 + 30e3) { await mark(c, e, a, a.answers || []); a = null; } // ran out of time while away: marked as it stands
  if (!a) {
    const st = canStart(c, e); need(st.ok, st.why, 409);
    const pick = shuffle(c.questions.length).slice(0, Math.min(c.examSize, c.questions.length)).map((i) => c.questions[i]);
    e.attempts.push({ startedAt: new Date(), questions: pick.map((q) => q._id), order: pick.map((q) => shuffle(q.options.length)), answers: [] });
    await e.save(); a = e.attempts[e.attempts.length - 1];
  }
  const qs = a.questions.map((id, i) => { const q = c.questions.id(id); return q ? { n: i, text: q.text, options: a.order[i].map((k) => q.options[k]) } : { n: i, text: "(question removed)", options: [] }; });
  res.json({ success: true, attempt: { id: String(a._id), startedAt: iso(a.startedAt), endsAt: c.timeLimitMin ? iso(new Date(a.startedAt.getTime() + c.timeLimitMin * 6e4)) : null, questions: qs } });
}));
async function mark(c, e, a, answers) {
  let score = 0;
  a.answers = a.questions.map((id, i) => { const v = Number(answers[i]); return Number.isInteger(v) && v >= 0 && v < (a.order[i] || []).length ? v : -1; });
  a.questions.forEach((id, i) => { const q = c.questions.id(id); if (q && a.answers[i] >= 0 && a.order[i][a.answers[i]] === q.answer) score++; });
  a.score = score; a.pct = a.questions.length ? Math.round((score / a.questions.length) * 100) : 0; a.passed = a.pct >= c.passPct; a.submittedAt = new Date();
  let cert = null;
  if (a.passed && !e.passedAt) {
    e.passedAt = a.submittedAt;
    require("../../lib/ems/automation").safeEmit("course.passed", { course: c.title, pct: a.pct }, e.member);
    if (c.cert && c.cert.issue) {
      const user = await User.findById(e.member);
      const r = await require("./patients").issue({ member: user, title: c.cert.title || c.title, kind: "Course", details: `Academy course passed with ${a.pct}%`, expiresAt: c.cert.validDays ? new Date(Date.now() + c.cert.validDays * 864e5) : null, source: { type: "course", id: String(c._id) } });
      e.certificate = r.cert._id; cert = r.cert;
    }
    await N.safe(require("../../lib/ems/discord").notifyKind("academy", { title: `Course passed: ${c.title}`, body: `${(await User.findById(e.member).select("fullName").lean() || {}).fullName || "A member"} passed with ${a.pct}%.`, link: "/ems/academy" }, {}));
  }
  await e.save();
  return cert;
}
router.post("/academy/attempts/:id/submit", A.can("academy.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such attempt.", 404);
  const e = await Enrolment.findOne({ member: me(req)._id, "attempts._id": req.params.id }); need(e, "No such attempt.", 404);
  const a = e.attempts.id(req.params.id); need(!a.submittedAt, "This attempt is already marked.", 409);
  const c = await Course.findById(e.course); need(c, "No such course.", 404);
  const late = c.timeLimitMin && Date.now() - a.startedAt > c.timeLimitMin * 6e4 + 30e3; // 30 s grace for a slow connection
  const answers = Array.isArray((req.body || {}).answers) ? req.body.answers : [];
  const cert = await mark(c, e, a, late ? [] : answers);
  const review = a.questions.map((id, i) => { const q = c.questions.id(id); if (!q) return null; const right = a.order[i].indexOf(q.answer); return { text: q.text, options: a.order[i].map((k) => q.options[k]), chose: a.answers[i], right, explain: q.explain }; }).filter(Boolean);
  res.json({ success: true, result: { score: a.score, total: a.questions.length, pct: a.pct, passed: a.passed, late: !!late, passPct: c.passPct, certificate: cert ? require("./patients").cview(cert) : null, review } });
}));

/* ---------- manage ---------- */
function courseFields(b, c) {
  const o = {};
  if (b.title !== undefined) { o.title = str(b.title, 100); need(o.title.length >= 3, "Give the course a title."); }
  for (const [k, n] of [["description", 2000], ["category", 40]]) if (b[k] !== undefined) o[k] = str(b[k], n);
  for (const k of ["published", "mandatory", "lessonsFirst", "archived"]) if (b[k] !== undefined) o[k] = !!b[k];
  const num = (k, lo, hi) => { if (b[k] === undefined) return; const v = Number(b[k]); need(Number.isFinite(v) && v >= lo && v <= hi, `${k}: ${lo} to ${hi}.`); o[k] = Math.round(v); };
  num("examSize", 1, 100); num("passPct", 1, 100); num("timeLimitMin", 0, 240); num("maxAttempts", 0, 20); num("retakeHours", 0, 720);
  if (b.ranks !== undefined) { need(Array.isArray(b.ranks) && b.ranks.every((r) => OID.test(String(r))), "Pick ranks."); o.ranks = b.ranks; }
  if (b.cert !== undefined) { const x = b.cert || {}; const d = Number(x.validDays || 0); need(Number.isFinite(d) && d >= 0 && d <= 3650, "Certificate validity: 0 to 3650 days."); o.cert = { issue: !!x.issue, title: str(x.title, 100), validDays: Math.round(d) }; }
  if (b.lessons !== undefined) {
    need(Array.isArray(b.lessons) && b.lessons.length <= 60, "Up to 60 lessons.");
    o.lessons = b.lessons.map((l) => { const t = str(l.title, 120); need(t.length >= 2, "Every lesson needs a title."); const keep = l.id && OID.test(String(l.id)) && c && c.lessons.id(l.id); return { ...(keep ? { _id: l.id } : {}), title: t, body: String(l.body || "").slice(0, 20000), minutes: Math.max(0, Math.min(600, Number(l.minutes) || 0)) }; });
  }
  if (b.questions !== undefined) {
    need(Array.isArray(b.questions) && b.questions.length <= 300, "Up to 300 questions.");
    o.questions = b.questions.map((q, i) => {
      const text = str(q.text, 600); need(text.length >= 3, `Question ${i + 1} needs text.`);
      const opts = (Array.isArray(q.options) ? q.options : []).map((x) => str(x, 200)).filter(Boolean); need(opts.length >= 2 && opts.length <= 6, `Question ${i + 1}: 2 to 6 choices.`);
      const ans = Number(q.answer); need(Number.isInteger(ans) && ans >= 0 && ans < opts.length, `Question ${i + 1}: mark the right choice.`);
      const keep = q.id && OID.test(String(q.id)) && c && c.questions.id(q.id);
      return { ...(keep ? { _id: q.id } : {}), text, options: opts, answer: ans, explain: str(q.explain, 600) };
    });
  }
  return o;
}
router.get("/academy/manage", A.can("academy.manage"), wrap(async (req, res) => {
  const cs = await Course.find().sort({ archived: 1, title: 1 }).lean();
  const counts = await Enrolment.aggregate([{ $group: { _id: "$course", enrolled: { $sum: 1 }, passed: { $sum: { $cond: [{ $ifNull: ["$passedAt", false] }, 1, 0] } } } }]);
  const C = Object.fromEntries(counts.map((x) => [String(x._id), x]));
  res.json({ success: true, items: cs.map((c) => ({ id: String(c._id), title: c.title, category: c.category, published: c.published, archived: c.archived, mandatory: c.mandatory, lessons: c.lessons.length, questions: c.questions.length, enrolled: (C[String(c._id)] || {}).enrolled || 0, passed: (C[String(c._id)] || {}).passed || 0 })) });
}));
router.get("/academy/manage/:id", A.can("academy.manage"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req), ranks = await Rank.find().sort({ order: 1 }).select("name").lean();
  const en = await Enrolment.find({ course: c._id }).populate("member", "fullName callSign").lean();
  res.json({
    success: true, ranks: ranks.map((r) => ({ id: String(r._id), name: r.name })),
    course: { id: String(c._id), title: c.title, description: c.description, category: c.category, published: c.published, mandatory: c.mandatory, archived: c.archived, ranks: c.ranks.map(String), examSize: c.examSize, passPct: c.passPct, timeLimitMin: c.timeLimitMin, maxAttempts: c.maxAttempts, retakeHours: c.retakeHours, lessonsFirst: c.lessonsFirst, cert: c.cert,
      lessons: c.lessons.map((l) => ({ id: String(l._id), title: l.title, body: l.body, minutes: l.minutes })), questions: c.questions.map((q) => ({ id: String(q._id), text: q.text, options: q.options, answer: q.answer, explain: q.explain })) },
    results: en.filter((e) => e.member).map((e) => ({ member: { id: String(e.member._id), name: e.member.fullName, callSign: e.member.callSign || "" }, lessonsDone: e.lessonsDone.length, attempts: e.attempts.filter((a) => a.submittedAt).length, best: Math.max(0, ...e.attempts.filter((a) => a.submittedAt).map((a) => a.pct || 0)), passedAt: iso(e.passedAt), dueAt: iso(e.dueAt) })),
  });
}));
router.post("/academy/manage", A.can("academy.manage"), wrap(async (req, res) => {
  const o = courseFields(req.body || {}); need(o.title, "Give the course a title.");
  const c = await Course.create({ ...o, createdBy: me(req)._id, updatedByName: me(req).fullName });
  await A.audit(req, "academy.course-create", { type: "course", id: c._id, label: c.title });
  res.status(201).json({ success: true, course: { id: String(c._id) } });
}));
router.put("/academy/manage/:id", A.can("academy.manage"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req), o = courseFields(req.body || {}, c);
  need(Object.keys(o).length, "Nothing to change.");
  if (o.published && !c.published) need((o.lessons || c.lessons).length || (o.questions || c.questions).length, "Add lessons or exam questions before publishing.");
  if (o.questions) need(o.questions.length || !(o.published ?? c.published), "A published course needs its questions (or unpublish it first).");
  Object.assign(c, o); c.updatedByName = me(req).fullName; await c.save();
  await A.audit(req, "academy.course-edit", { type: "course", id: c._id, label: c.title }, undefined, { changed: Object.keys(o) });
  res.json({ success: true });
}));
router.post("/academy/manage/:id/assign", A.can("academy.manage"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req); need(c.published, "Publish the course first.", 409);
  const b = req.body || {}, ids = [...new Set((Array.isArray(b.members) ? b.members : []).map(String).filter((x) => OID.test(x)))].slice(0, 200);
  need(ids.length, "Pick members.");
  let dueAt = null; if (b.dueAt) { dueAt = new Date(b.dueAt); need(!isNaN(dueAt) && dueAt > new Date(), "The due date must be in the future."); }
  const users = await User.find({ _id: { $in: ids }, archived: false }).select("_id").lean(); need(users.length === ids.length, "One of those isn't a member.");
  for (const u of users) await Enrolment.updateOne({ course: c._id, member: u._id }, { $set: { assignedBy: me(req)._id, assignedByName: me(req).fullName, dueAt } }, { upsert: true });
  await N.safe(N.notify(users.map((u) => u._id), { kind: "academy", title: `Course assigned: ${c.title}`, body: dueAt ? `Due ${dueAt.toDateString()}.` : "", link: "/ems/academy/" + c._id }));
  await A.audit(req, "academy.assign", { type: "course", id: c._id, label: c.title }, undefined, { members: users.length, dueAt });
  res.json({ success: true, assigned: users.length });
}));
router.post("/academy/manage/:id/reset/:member", A.can("academy.manage"), wrap(async (req, res) => {
  const c = await loadCourse(req.params.id, req); need(OID.test(req.params.member), "No such member.", 404);
  const e = await Enrolment.findOne({ course: c._id, member: req.params.member }); need(e, "They haven't started this course.", 404);
  // a reset clears the attempts so the limit and the wait start again; the audit log keeps the old results.
  // A certificate already issued stays valid (revoke it separately if needed).
  const old = e.attempts.filter((a) => a.submittedAt).map((a) => ({ at: a.submittedAt, pct: a.pct, passed: a.passed }));
  e.set("attempts", []); e.passedAt = null; e.certificate = null; await e.save();
  await A.audit(req, "academy.reset", { type: "course", id: c._id, label: c.title }, { attempts: old }, { member: req.params.member });
  res.json({ success: true });
}));

/* ---------- certificates that run out ---------- */
async function checkExpiry() {
  const soon = new Date(Date.now() + 14 * 864e5);
  const due = await Certificate.find({ citizen: { $ne: true }, revoked: false, expiryWarned: false, expiresAt: { $ne: null, $lte: soon } }).lean();
  for (const c of due) {
    const gone = c.expiresAt < new Date();
    await N.safe(N.notify(c.member, { kind: "certificate", title: gone ? `Certificate expired: ${c.title}` : `Certificate expires soon: ${c.title}`, body: `Valid until ${c.expiresAt.toDateString()}. Retake the course or ask command staff.`, link: "/ems/certificates" }));
    await Certificate.updateOne({ _id: c._id }, { $set: { expiryWarned: true } });
    require("../../lib/ems/automation").safeEmit("cert.expiring", { title: c.title, member: c.memberName || "", days: Math.max(0, Math.ceil((c.expiresAt - Date.now()) / 864e5)) }, c.member);
  }
  if (due.length) await N.safe(require("../../lib/ems/discord").notifyKind("academy", { title: `${due.length} certificate${due.length === 1 ? "" : "s"} expiring within 14 days`, body: due.slice(0, 15).map((c) => `${c.memberName}: ${c.title} (${c.expiresAt.toDateString()})`).join("\n"), link: "/ems/certificates" }, {}));
  return due.length;
}
router.post("/academy/check-expiry", A.can("academy.manage"), wrap(async (req, res) => res.json({ success: true, warned: await checkExpiry() })));
let timer = null;
const start = () => { if (!timer) { timer = setInterval(() => checkExpiry().catch((e) => console.error("EMS certificate check:", e.message)), 6 * 36e5); timer.unref && timer.unref(); } };

module.exports = router;
module.exports.checkExpiry = checkExpiry;
module.exports.start = start;
