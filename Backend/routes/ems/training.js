// EMS Field Training Program (SOP §19; forms in §28). A trainee's file holds the FTP checklist, the written
// and practical evaluations, FTO evaluations and the final decision. An FTO must hold an FTO-eligible rank (at least
// Paramedic or Senior Doctor) and be FTO-certified. Passing never changes a rank by itself: promotions stay a
// separate decision by command.
const express = require("express");
const router = express.Router();
const multer = require("multer");
const { User, Rank, Setting } = require("../../models/ems/core");
const { Training, FTP_CHECKLIST, FTO_CRITERIA } = require("../../models/ems/knowledge");
const DC = require("../../lib/ems/discord");
const A = require("../../lib/ems/auth");
const V = require("./views");
const { readXlsx } = require("../../lib/ems/xlsx");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 4 } }).single("file");
const iso = (d) => (d ? new Date(d).toISOString() : null);
const ACTIVE = ["In Training", "Ready for Sign-off"];
const keyOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const staff = (req) => ["training.edit", "training.approve", "training.assignTrainees", "training.assignFto"].some((k) => A.has(req, k));

async function lists() {
  const s = await A.settings(), t = s.training || {};
  return { checklist: t.checklist && t.checklist.length ? t.checklist : FTP_CHECKLIST, criteria: t.criteria && t.criteria.length ? t.criteria : FTO_CRITERIA };
}
async function ftoProblem(u) {
  if (!u || u.archived || u.status !== "Active") return "That member isn't active.";
  const r = await Rank.findById(u.rank).lean();
  if (!r || !r.ftoEligible) return `An FTO must hold at least Paramedic or Senior Doctor rank (SOP §19). ${u.fullName} is ${r ? r.name : "unranked"}.`;
  if (!u.ftoCertified) return `${u.fullName} hasn't been FTO-certified yet.`;
  return "";
}
const person = (u) => (u && u.fullName ? { id: String(u._id), fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "" } : null);
function view(t, req) {
  const done = t.checklist.filter((c) => c.done).length;
  return {
    id: String(t._id), trainee: person(t.trainee), fto: person(t.fto), status: t.status, startedAt: iso(t.startedAt), updatedAt: iso(t.updatedAt),
    progress: { done, total: t.checklist.length, written: t.written.result || "", practical: t.practical.result || "", lastRecommendation: t.evaluations.length ? t.evaluations[t.evaluations.length - 1].recommendation : "" },
    checklist: t.checklist.map((c) => ({ key: c.key, label: c.label, done: c.done, byName: c.byName || "", at: iso(c.at), note: c.note || "" })),
    written: { result: t.written.result || "", score: t.written.score, byName: t.written.byName || "", at: iso(t.written.at), note: t.written.note || "" },
    practical: { result: t.practical.result || "", byName: t.practical.byName || "", at: iso(t.practical.at), note: t.practical.note || "" },
    evaluations: t.evaluations.map((e) => ({ id: String(e._id), ftoName: e.ftoName, at: iso(e.at), criteria: e.criteria, recommendation: e.recommendation, comments: e.comments })),
    history: t.history.slice(-50).reverse().map((h) => ({ at: iso(h.at), byName: h.byName, text: h.text })),
    decidedAt: iso(t.decidedAt), decisionNote: t.decisionNote,
  };
}
async function load(req, id, { write } = {}) {
  need(OID.test(String(id)), "No such training file.", 404);
  const t = await Training.findById(id).populate("trainee", "fullName emsId callSign").populate("fto", "fullName emsId callSign"); need(t, "No such training file.", 404);
  const me = String(req.ems.user._id), isFto = t.fto && String(t.fto._id) === me, isTrainee = String(t.trainee._id) === me;
  need(isTrainee || isFto || staff(req) || A.has(req, "training.fto"), "You don't have permission to see that.", 403);
  if (write) {
    need(!isTrainee, "You can't sign off your own training.", 403);
    need(ACTIVE.includes(t.status), "This training file is closed.", 409);
    need((isFto && A.has(req, "training.fto")) || A.has(req, "training.edit"), "Only the trainee's FTO (or training staff) can do that.", 403);
  }
  return t;
}
const log = (t, req, text) => t.history.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text });
function refresh(t) { // ready when everything in SOP §19 is done and the last FTO evaluation recommends sign-off
  if (!ACTIVE.includes(t.status)) return;
  const last = t.evaluations[t.evaluations.length - 1];
  t.status = t.checklist.every((c) => c.done) && t.written.result === "pass" && t.practical.result === "pass" && last && last.recommendation === "signoff" ? "Ready for Sign-off" : "In Training";
}
const save = async (t, req, res, extra) => { refresh(t); await t.save(); res.json({ success: true, file: view(t, req), ...extra }); };

/* ---------- settings ---------- */
router.get("/training/settings", wrap(async (req, res) => res.json({ success: true, ...(await lists()) })));
router.put("/training/settings", A.can("training.edit"), wrap(async (req, res) => {
  const b = req.body || {}, set = {}, before = await lists();
  for (const k of ["checklist", "criteria"]) if (b[k] !== undefined) {
    const items = [...new Set((Array.isArray(b[k]) ? b[k] : []).map((x) => str(x, 80)).filter(Boolean))];
    need(items.length >= 2 && items.length <= 30, `${k === "checklist" ? "Checklist" : "Evaluation criteria"}: 2 to 30 items.`); set["training." + k] = items;
  }
  need(Object.keys(set).length, "Nothing to change.");
  await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear();
  await A.audit(req, "training.settings", { type: "settings", id: "training", label: "Training lists" }, before, await lists(), "New files use these; existing files keep theirs.");
  res.json({ success: true, ...(await lists()) });
}));

/* ---------- lists ---------- */
router.get("/training", wrap(async (req, res) => {
  const me = req.ems.user._id, q = req.query, f = {};
  if (q.status !== "all") f.status = q.status && ["Passed", "Not Passed", "Withdrawn"].includes(q.status) ? q.status : { $in: ACTIVE };
  if (!staff(req)) f.$or = [{ trainee: me }, ...(A.has(req, "training.fto") ? [{ fto: me }] : [])];
  const list = await Training.find(f).sort({ updatedAt: -1 }).limit(300).populate("trainee", "fullName emsId callSign").populate("fto", "fullName emsId callSign");
  res.json({ success: true, items: list.map((t) => { const v = view(t, req); delete v.history; delete v.evaluations; return v; }), staff: staff(req) });
}));
router.get("/training/ftos", wrap(async (req, res) => {
  need(staff(req) || A.has(req, "training.certify") || A.has(req, "training.fto"), "You don't have permission to see that.", 403);
  const ranks = await Rank.find({ ftoEligible: true }).lean(), ids = ranks.map((r) => r._id), byId = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  const users = await User.find({ rank: { $in: ids }, archived: false, status: "Active" }).select("fullName emsId callSign rank ftoCertified").lean();
  const load = await Training.aggregate([{ $match: { status: { $in: ACTIVE }, fto: { $ne: null } } }, { $group: { _id: "$fto", n: { $sum: 1 } } }]), n = Object.fromEntries(load.map((x) => [String(x._id), x.n]));
  users.sort((a, b) => (byId[a.rank].order - byId[b.rank].order) || a.fullName.localeCompare(b.fullName));
  res.json({ success: true, items: users.map((u) => ({ ...person(u), rank: V.rankView(byId[String(u.rank)]), certified: !!u.ftoCertified, trainees: n[String(u._id)] || 0 })) });
}));

/* ---------- start, assign ---------- */
router.post("/training", A.can("training.assignTrainees"), wrap(async (req, res) => {
  const b = req.body || {};
  need(OID.test(String(b.trainee || "")), "Pick the trainee.");
  const u = await User.findById(b.trainee); need(u && !u.archived, "No such member.", 404);
  need(u.status === "Active", "Only active members can start training.");
  need(await A.outranks(req, u), "You can only start training for members below your rank.", 403);
  need(!(await Training.exists({ trainee: u._id, status: { $in: ACTIVE } })), `${u.fullName} already has an open training file.`, 409);
  let fto = null;
  if (b.fto) {
    need(A.has(req, "training.assignFto"), "You don't have permission to assign FTOs.", 403);
    need(OID.test(String(b.fto)) && String(b.fto) !== String(u._id), "Pick another member as FTO.");
    fto = await User.findById(b.fto); const p = await ftoProblem(fto); need(!p, p);
  }
  const { checklist } = await lists();
  const t = new Training({ trainee: u._id, fto: fto ? fto._id : null, checklist: checklist.map((label) => ({ key: keyOf(label), label })) });
  log(t, req, "Training started" + (fto ? `, FTO ${fto.fullName}` : ""));
  try { await t.save(); } catch (e) { if (e.code === 11000) throw new A.Nope(`${u.fullName} already has an open training file.`, 409); throw e; }
  await A.audit(req, "training.start", { type: "user", id: u._id, label: u.fullName }, undefined, { fto: fto ? fto.fullName : null });
  await t.populate("trainee", "fullName emsId callSign"); await t.populate("fto", "fullName emsId callSign");
  DC.notifyKind("train.fto", { title: `🎓 Field training started: ${u.fullName}`, body: fto ? `FTO: ${fto.fullName}` : "An FTO will be assigned." }, null, req).catch(() => {});
  await N.safe(N.notify(u._id, { kind: "training", title: "Your field training has started", body: fto ? `Your FTO is ${fto.fullName}.` : "An FTO will be assigned.", link: "/ems/training/" + t._id }));
  if (fto) await N.safe(N.notify(fto._id, { kind: "training", title: `New trainee: ${u.fullName}`, link: "/ems/training/" + t._id }));
  res.status(201).json({ success: true, file: view(t, req) });
}));
router.put("/training/:id/fto", A.can("training.assignFto"), wrap(async (req, res) => {
  const t = await load(req, req.params.id), b = req.body || {};
  need(ACTIVE.includes(t.status), "This training file is closed.", 409);
  let fto = null;
  if (b.fto) { need(OID.test(String(b.fto)) && String(b.fto) !== String(t.trainee._id), "Pick another member as FTO."); fto = await User.findById(b.fto); const p = await ftoProblem(fto); need(!p, p); }
  const before = t.fto ? t.fto.fullName : null;
  t.fto = fto ? fto._id : null; log(t, req, fto ? `FTO: ${fto.fullName}` : "FTO removed");
  await t.save(); await t.populate("fto", "fullName emsId callSign");
  await A.audit(req, "training.fto", { type: "user", id: t.trainee._id, label: t.trainee.fullName }, { fto: before }, { fto: fto ? fto.fullName : null });
  if (fto) await N.safe(N.notify(fto._id, { kind: "training", title: `New trainee: ${t.trainee.fullName}`, link: "/ems/training/" + t._id }));
  await N.safe(N.notify(t.trainee._id, { kind: "training", title: fto ? `Your FTO is now ${fto.fullName}` : "Your FTO was removed", link: "/ems/training/" + t._id }));
  res.json({ success: true, file: view(t, req) });
}));

/* ---------- the file ---------- */
router.get("/training/:id", wrap(async (req, res) => { const t = await load(req, req.params.id); res.json({ success: true, file: view(t, req), criteria: (await lists()).criteria }); }));
router.post("/training/:id/checklist", wrap(async (req, res) => {
  const t = await load(req, req.params.id, { write: true }), b = req.body || {};
  const c = t.checklist.find((x) => x.key === b.key); need(c, "No such checklist item.", 404);
  c.done = b.done !== false; c.note = str(b.note, 300); c.by = req.ems.user._id; c.byName = req.ems.user.fullName; c.at = new Date();
  log(t, req, `${c.done ? "Ticked" : "Unticked"} "${c.label}"`);
  await save(t, req, res);
}));
router.post("/training/:id/exam", wrap(async (req, res) => {
  const t = await load(req, req.params.id, { write: true }), b = req.body || {};
  need(["written", "practical"].includes(b.kind), "Written or practical?");
  need(["pass", "fail", ""].includes(b.result), "Pass or fail?");
  const e = t[b.kind];
  if (b.kind === "written" && b.score !== undefined && b.score !== null && b.score !== "") { const n = Number(b.score); need(Number.isFinite(n) && n >= 0 && n <= 100, "Score: 0 to 100."); e.score = n; }
  e.result = b.result; e.note = str(b.note, 300); e.by = req.ems.user._id; e.byName = req.ems.user.fullName; e.at = new Date();
  log(t, req, `${b.kind === "written" ? "Written" : "Practical"} evaluation: ${b.result || "cleared"}${e.score != null && b.kind === "written" ? ` (${e.score}%)` : ""}`);
  t.markModified(b.kind);
  await save(t, req, res);
}));
router.post("/training/:id/evaluations", wrap(async (req, res) => {
  const t = await load(req, req.params.id), b = req.body || {}, me = req.ems.user;
  need(String(t.trainee._id) !== String(me._id), "You can't evaluate yourself.", 403);
  need(ACTIVE.includes(t.status), "This training file is closed.", 409);
  need(A.has(req, "training.fto") && me.ftoCertified, "Evaluations are written by FTO-certified members (SOP §19).", 403);
  const { criteria } = await lists(), given = Array.isArray(b.criteria) ? b.criteria : [];
  const rows = criteria.map((label) => { const g = given.find((x) => x && x.key === keyOf(label)) || {}; return { key: keyOf(label), label, meets: g.meets === true, note: str(g.note, 300) }; });
  need(given.length && rows.every((r) => given.some((x) => x && x.key === r.key && typeof x.meets === "boolean")), "Mark every criterion Yes or No.");
  need(["signoff", "continue", "review"].includes(b.recommendation), "Pick a recommendation.");
  if (b.recommendation === "signoff") need(rows.every((r) => r.meets), "Sign-off needs every criterion to meet the standard.");
  t.evaluations.push({ fto: me._id, ftoName: me.fullName, criteria: rows, recommendation: b.recommendation, comments: str(b.comments, 2000) });
  log(t, req, `FTO evaluation: ${{ signoff: "sign off to next rank", continue: "continue supervised training", review: "additional review needed" }[b.recommendation]}`);
  await A.audit(req, "training.evaluation", { type: "user", id: t.trainee._id, label: t.trainee.fullName }, undefined, { recommendation: b.recommendation, met: rows.filter((r) => r.meets).length + "/" + rows.length });
  await save(t, req, res);
}));
router.post("/training/:id/decide", A.can("training.approve"), wrap(async (req, res) => {
  const t = await load(req, req.params.id), b = req.body || {}, me = req.ems.user;
  need(ACTIVE.includes(t.status), "This training file is already closed.", 409);
  need(String(t.trainee._id) !== String(me._id), "You can't decide your own training.", 403);
  need(!t.fto || String(t.fto._id) !== String(me._id) || me.isDirector, "The trainee's own FTO can't give the final sign-off. Another approver must.", 403);
  const trainee = await User.findById(t.trainee._id); need(await A.outranks(req, trainee), "You can only decide for members below your rank.", 403);
  need(["pass", "fail", "withdraw"].includes(b.decision), "Pass, not passed or withdraw?");
  const note = str(b.note, 600);
  if (b.decision === "pass") { refresh(t); need(t.status === "Ready for Sign-off", "Not ready: every checklist item, a passed written and practical evaluation, and an FTO recommendation to sign off are needed first."); }
  else need(note.length >= 3, "Give a reason.");
  t.status = { pass: "Passed", fail: "Not Passed", withdraw: "Withdrawn" }[b.decision]; t.decidedBy = me._id; t.decidedAt = new Date(); t.decisionNote = note;
  log(t, req, `Decision: ${t.status}${note ? " (" + note + ")" : ""}`);
  await t.save();
  DC.notifyKind("train.fto", { title: `🎓 Field training ${t.status.toLowerCase()}: ${t.trainee.fullName}`, body: t.status === "Passed" ? "Congratulations!" : "", color: t.status === "Passed" ? 0x22c55e : 0x64748b }, null, req).catch(() => {});
  await N.safe(N.notify(t.trainee._id, { kind: "training", title: `Field training: ${t.status}`, body: note, link: "/ems/training/" + t._id }));
  await A.audit(req, "training.decide", { type: "user", id: t.trainee._id, label: t.trainee.fullName }, { status: "In Training" }, { status: t.status }, note);
  res.json({ success: true, file: view(t, req), message: t.status === "Passed" ? `${t.trainee.fullName} passed field training. Their rank isn't changed automatically: change it from their profile when command agrees.` : `Training marked ${t.status}.` });
}));

/* ---------- FTO certification ---------- */
router.post("/training/certify/:id", A.can("training.certify"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id); need(u && !u.archived, "No such member.", 404);
  need(String(u._id) !== String(req.ems.user._id), "You can't certify yourself.", 403);
  need(await A.outranks(req, u), "You can only certify members below your rank.", 403);
  const on = (req.body || {}).certified !== false, note = str((req.body || {}).note, 300);
  if (on) { const r = await Rank.findById(u.rank).lean(); need(r && r.ftoEligible, `An FTO must hold at least Paramedic or Senior Doctor rank (SOP §19). ${u.fullName} is ${r ? r.name : "unranked"}.`); }
  else need(note.length >= 3, "Give a reason for removing the certification.");
  u.ftoCertified = on; await u.save();
  let moved = 0;
  if (!on) { const r = await Training.updateMany({ fto: u._id, status: { $in: ACTIVE } }, { $set: { fto: null }, $push: { history: { at: new Date(), by: req.ems.user._id, byName: req.ems.user.fullName, text: `FTO ${u.fullName} is no longer certified; a new FTO is needed` } } }); moved = r.modifiedCount; }
  await A.audit(req, on ? "training.certify" : "training.uncertify", { type: "user", id: u._id, label: u.fullName }, { ftoCertified: !on }, { ftoCertified: on }, note);
  res.json({ success: true, certified: on, trainingsNeedingFto: moved });
}));

/* ---------- import the FTP tracker sheet ---------- */
const TICK = /^(☑|✔|✓|x|yes|y|true|1|done)$/i;
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
router.post("/training/import/preview", (req, res, next) => upload(req, res, (e) => (e ? res.status(400).json({ success: false, message: "Upload one file up to 5 MB." }) : next())), A.can("training.assignTrainees"), wrap(async (req, res) => {
  need(req.file, "Choose the FTP sheet (.xlsx).");
  let sheets; try { sheets = readXlsx(req.file.buffer); } catch { throw new A.Nope("That file couldn't be read as an Excel (.xlsx) file.", 400); }
  const rows = (sheets.find((s) => /training|ftp/i.test(s.name)) || sheets[0] || { rows: [] }).rows;
  const hi = rows.findIndex((r) => r && r.some((c) => norm(c) === "name") && r.some((c) => /fto|trainer/i.test(c)));
  need(hi >= 0, "No header row found. The sheet needs Name … FTO / Trainer columns like the FTP Training Tracker.");
  const head = rows[hi].map((c) => String(c || "").trim()), col = (re) => head.findIndex((h) => re.test(h));
  const cName = col(/^name$/i), cRank = col(/^rank$/i), cFto = col(/fto|trainer/i), cStatus = col(/status/i);
  const { checklist } = await lists(), items = checklist.map((label) => ({ label, col: head.findIndex((h) => norm(h) === norm(label)) }));
  const missing = items.filter((i) => i.col < 0).map((i) => i.label);
  const users = await User.find({ archived: false }).select("fullName status rank ftoCertified").lean();
  const find = (n) => users.filter((u) => norm(u.fullName) === norm(n));
  const people = [], warnings = missing.length ? [{ row: hi + 1, text: `These checklist items aren't columns in the sheet, so they start unticked: ${missing.join(", ")}.` }] : [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [], name = String(r[cName] || "").trim(), n = i + 1;
    if (!name) continue;
    if (/\bKEY\b|LEGEND|^notes?\b/i.test(name)) break; // the status key under the table
    if (!/[A-Za-z]{2}/.test(name)) continue;
    if (/^trainee name$/i.test(name)) { warnings.push({ row: n, text: `"${name}" is the sheet's example row, so it was skipped.` }); continue; }
    const match = find(name), ftoName = String(r[cFto] || "").trim(), fm = ftoName && !/^fto name$/i.test(ftoName) ? find(ftoName) : [];
    const ticks = items.filter((it) => it.col >= 0 && TICK.test(String(r[it.col] || "").trim())).map((it) => it.label);
    const p = { row: n, name, rankText: String(r[cRank] || "").trim(), ticks, ftoName, statusText: String(r[cStatus] || "").trim(), trainee: match.length === 1 ? { id: String(match[0]._id), fullName: match[0].fullName } : null, fto: null, ok: true };
    if (match.length !== 1) { p.ok = false; warnings.push({ row: n, text: match.length ? `More than one member is called "${name}". Start their training by hand.` : `No member called "${name}". Add them to the roster first, then import again.` }); }
    else if (await Training.exists({ trainee: match[0]._id, status: { $in: ACTIVE } })) { p.ok = false; warnings.push({ row: n, text: `${name} already has an open training file.` }); }
    if (fm.length === 1) { const prob = await ftoProblem(await User.findById(fm[0]._id)); if (prob) warnings.push({ row: n, text: `FTO for ${name}: ${prob} They'll start without an FTO.` }); else p.fto = { id: String(fm[0]._id), fullName: fm[0].fullName }; }
    else if (ftoName && !/^fto name$/i.test(ftoName)) warnings.push({ row: n, text: `No single member called "${ftoName}" (FTO for ${name}). They'll start without an FTO.` });
    if (/pass|complete/i.test(p.statusText)) warnings.push({ row: n, text: `${name} is marked "${p.statusText}" in the sheet. They're imported as in training with their ticks; an approver signs them off here.` });
    people.push(p);
  }
  res.json({ success: true, file: str(req.file.originalname, 120), people, warnings, checklist });
}));
router.post("/training/import/commit", A.can("training.assignTrainees"), wrap(async (req, res) => {
  const list = Array.isArray((req.body || {}).people) ? req.body.people.slice(0, 200) : [], out = { created: [], failed: [] }, { checklist } = await lists();
  for (const p of list) {
    try {
      need(p.trainee && OID.test(String(p.trainee.id)), "No member matched.");
      const u = await User.findById(p.trainee.id); need(u && !u.archived && u.status === "Active", "Not an active member.");
      need(await A.outranks(req, u), "At or above your rank.");
      need(!(await Training.exists({ trainee: u._id, status: { $in: ACTIVE } })), "Already has an open training file.");
      let fto = null;
      if (p.fto && OID.test(String(p.fto.id)) && A.has(req, "training.assignFto")) { const f = await User.findById(p.fto.id); if (!(await ftoProblem(f))) fto = f; }
      const ticks = new Set((Array.isArray(p.ticks) ? p.ticks : []).map(String));
      const t = new Training({ trainee: u._id, fto: fto ? fto._id : null, checklist: checklist.map((label) => ({ key: keyOf(label), label, done: ticks.has(label), byName: ticks.has(label) ? "FTP sheet" : undefined, at: ticks.has(label) ? new Date() : undefined, note: ticks.has(label) ? "Imported from the FTP sheet" : "" })) });
      log(t, req, `Imported from ${str(req.body.file, 80) || "the FTP sheet"}: ${ticks.size} of ${checklist.length} ticked` + (fto ? `, FTO ${fto.fullName}` : ""));
      await t.save();
      await A.audit(req, "training.import", { type: "user", id: u._id, label: u.fullName }, undefined, { ticked: ticks.size, fto: fto ? fto.fullName : null });
      out.created.push({ row: p.row, name: u.fullName, id: String(t._id) });
    } catch (e) { out.failed.push({ row: p.row, name: str(p.name, 80), reason: e.status ? e.message : "Couldn't save." }); }
  }
  res.json({ success: true, ...out });
}));

module.exports = router;
