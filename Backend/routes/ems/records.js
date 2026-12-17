// EMS reports (SOP Appendix C–J forms, PDF), the vehicle and equipment register, and command analytics.
const express = require("express");
const router = express.Router();
const { User, Rank, Setting, next } = require("../../models/ems/core");
const { Department, Duty } = require("../../models/ems/ops");
const { Application, Leave, Promotion, Discipline } = require("../../models/ems/hr");
const { Training } = require("../../models/ems/knowledge");
const { Asset, Report, ASSET_STATUSES } = require("../../models/ems/records");
const A = require("../../lib/ems/auth");
const N = require("../../lib/ems/notify");
const T = require("../../lib/ems/time");
const { FORMS, clean, publicForms } = require("../../lib/ems/forms");
const { reportPdf } = require("../../lib/ems/pdf");
const { need, wrap, str, OID } = A;
const iso = (d) => (d ? new Date(d).toISOString() : null);
const tzOf = async () => ((await A.settings()).timezone || "Asia/Kolkata");
const cell = (v) => { const s = String(v === null || v === undefined ? "" : v); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
const csv = (rows) => "﻿" + rows.map((r) => r.map((v) => { const s = cell(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(",")).join("\r\n") + "\r\n";

/* ======================= assets ======================= */
const assetView = (a, extra) => ({
  id: String(a._id), code: a.code, kind: a.kind, type: a.type, name: a.name, plate: a.plate, status: a.status, statusNote: a.statusNote, notes: a.notes,
  department: a.department ? { id: String(a.department._id || a.department), name: a.department.name || "" } : null,
  assignedTo: a.assignedTo && a.assignedTo.fullName ? { id: String(a.assignedTo._id), fullName: a.assignedTo.fullName, emsId: a.assignedTo.emsId } : null,
  lastInspection: a.lastInspection && a.lastInspection.at ? { at: iso(a.lastInspection.at), ok: a.lastInspection.ok, byName: a.lastInspection.byName, report: String(a.lastInspection.report || "") } : null,
  lastAudit: a.lastAudit && a.lastAudit.at ? { at: iso(a.lastAudit.at), result: a.lastAudit.result, byName: a.lastAudit.byName, report: String(a.lastAudit.report || "") } : null,
  auditDue: a.status !== "Retired" && (!a.lastAudit || !a.lastAudit.at || Date.now() - a.lastAudit.at > 7 * 864e5), // SOP §16: at least weekly
  ...extra,
});
async function assetFields(b, partial) {
  const f = {};
  if (!partial || b.code !== undefined) { f.code = str(b.code, 20).toUpperCase(); need(/^[A-Z0-9][A-Z0-9 _-]{0,19}$/.test(f.code), "Give it an ID like AMB-01 (letters, numbers, - and _)."); }
  if (!partial || b.kind !== undefined) { need(["Vehicle", "Equipment"].includes(b.kind), "Vehicle or equipment?"); f.kind = b.kind; }
  for (const [k, n] of [["type", 40], ["name", 80], ["plate", 16], ["notes", 1000]]) if (b[k] !== undefined) f[k] = str(b[k], n);
  if (b.department !== undefined) { need(!b.department || (OID.test(String(b.department)) && (await Department.exists({ _id: b.department }))), "Pick a department."); f.department = b.department || null; }
  if (b.assignedTo !== undefined) { need(!b.assignedTo || (OID.test(String(b.assignedTo)) && (await User.exists({ _id: b.assignedTo, archived: false }))), "Pick a member."); f.assignedTo = b.assignedTo || null; }
  return f;
}
router.get("/assets", A.can("assets.view"), wrap(async (req, res) => {
  const q = req.query, f = {};
  if (["Vehicle", "Equipment"].includes(q.kind)) f.kind = q.kind;
  if (ASSET_STATUSES.includes(q.status)) f.status = q.status; else if (q.status !== "all") f.status = { $ne: "Retired" };
  const list = await Asset.find(f).sort({ kind: -1, code: 1 }).populate("department", "name").populate("assignedTo", "fullName emsId").lean();
  res.json({ success: true, items: list.map((a) => assetView(a)), canManage: A.has(req, "assets.manage"), statuses: ASSET_STATUSES });
}));
router.get("/assets/:id", A.can("assets.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such vehicle or equipment.", 404);
  const a = await Asset.findById(req.params.id).populate("department", "name").populate("assignedTo", "fullName emsId").lean(); need(a, "No such vehicle or equipment.", 404);
  const see = A.has(req, "reports.view") ? {} : { author: req.ems.user._id };
  const reps = await Report.find({ asset: a._id, status: { $ne: "Draft" }, ...see }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ success: true, asset: assetView(a, { history: (a.history || []).slice(-30).reverse().map((h) => ({ ...h, at: iso(h.at) })) }), reports: reps.map((r) => reportView(r)), canManage: A.has(req, "assets.manage") });
}));
router.post("/assets", A.can("assets.manage"), wrap(async (req, res) => {
  const f = await assetFields(req.body || {});
  need(!(await Asset.exists({ code: f.code })), `${f.code} is already in the register.`, 409);
  const a = await Asset.create({ ...f, createdBy: req.ems.user._id, history: [{ byName: req.ems.user.fullName, to: "In Service", note: "Added" }] });
  await A.audit(req, "asset.create", { type: "asset", id: a._id, label: a.code }, undefined, f);
  res.status(201).json({ success: true, asset: assetView(a) });
}));
router.put("/assets/:id", A.can("assets.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such vehicle or equipment.", 404);
  const a = await Asset.findById(req.params.id); need(a, "No such vehicle or equipment.", 404);
  const f = await assetFields(req.body || {}, true), before = assetView(a);
  if (f.code && f.code !== a.code) need(!(await Asset.exists({ code: f.code })), `${f.code} is already in the register.`, 409);
  Object.assign(a, f); await a.save();
  await A.audit(req, "asset.edit", { type: "asset", id: a._id, label: a.code }, before, assetView(a));
  res.json({ success: true, asset: assetView(a) });
}));
async function setStatus(a, to, note, byName, req) {
  if (a.status === to) return false;
  a.history.push({ byName, from: a.status, to, note }); a.status = to; a.statusNote = note || ""; await a.save();
  await A.audit(req, "asset.status", { type: "asset", id: a._id, label: a.code, ...(req && req.ems ? {} : { actorName: byName }) }, undefined, { status: to }, note);
  return true;
}
router.post("/assets/:id/status", A.can("assets.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such vehicle or equipment.", 404);
  const a = await Asset.findById(req.params.id); need(a, "No such vehicle or equipment.", 404);
  const b = req.body || {}; need(ASSET_STATUSES.includes(b.status), "Pick a status.");
  const note = str(b.note, 300); need(b.status === "In Service" || note.length >= 3, "Say why.");
  need(await setStatus(a, b.status, note, req.ems.user.fullName, req), "It already has that status.", 409);
  res.json({ success: true, asset: assetView(a) });
}));

/* ======================= reports ======================= */
const reportView = (r, form) => ({
  id: String(r._id), ref: r.ref, form: r.form, formTitle: (FORMS[r.form] || {}).title || r.form, title: r.title, status: r.status, incidentAt: iso(r.incidentAt),
  author: { id: String(r.author), name: r.authorName }, createdAt: iso(r.createdAt), submittedAt: iso(r.submittedAt), reviewedBy: r.reviewedByName || "", reviewedAt: iso(r.reviewedAt), reviewNote: r.reviewNote || "",
  asset: r.asset ? String(r.asset._id || r.asset) : null, assetCode: r.asset && r.asset.code ? r.asset.code : "",
  late: !!(FORMS[r.form] && FORMS[r.form].dueHours && r.incidentAt && (r.submittedAt || new Date()) - r.incidentAt > FORMS[r.form].dueHours * 3600e3),
  ...(form ? { data: r.data || {}, addenda: (r.addenda || []).map((a) => ({ at: iso(a.at), byName: a.byName, text: a.text })) } : {}),
});
const canSee = (req, r) => String(r.author) === String(req.ems.user._id) || (A.has(req, "reports.view") && r.status !== "Draft"); // drafts stay their writer's
async function loadReport(req, id) {
  need(OID.test(String(id)), "No such report.", 404);
  const r = await Report.findById(id).populate("asset", "code kind type name"); need(r && canSee(req, r), "No such report.", 404);
  return r;
}
router.get("/reports/forms", wrap(async (req, res) => res.json({ success: true, forms: publicForms().filter((f) => A.has(req, f.perm)) })));
router.get("/reports", wrap(async (req, res) => {
  const q = req.query, all = A.has(req, "reports.view"), f = {};
  if (q.scope === "review") { need(A.has(req, "reports.approve"), "You don't have permission to review reports.", 403); f.status = "Submitted"; f.author = { $ne: req.ems.user._id }; }
  else if (!all || q.scope !== "all") f.author = req.ems.user._id;
  else f.status = { $ne: "Draft" }; // other people's drafts stay theirs
  if (FORMS[q.form]) f.form = q.form;
  if (["Draft", "Submitted", "Returned", "Approved"].includes(q.status) && q.scope !== "review") f.status = q.status;
  if (q.q) { const rx = new RegExp(str(q.q, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); f.$or = [{ ref: rx }, { title: rx }, { authorName: rx }]; }
  const list = await Report.find(f).sort({ createdAt: -1 }).limit(Math.min(200, Number(q.limit) || 100)).populate("asset", "code").lean();
  res.json({ success: true, items: list.map((r) => reportView(r)), can: { all, approve: A.has(req, "reports.approve"), export: A.has(req, "reports.export") } });
}));
router.get("/reports/export.csv", A.can("reports.export"), wrap(async (req, res) => {
  const q = req.query, form = FORMS[q.form]; need(form, "Pick a form to export.");
  const tz = await tzOf(), f = { form: form.key, status: { $in: ["Submitted", "Approved"] } };
  const from = q.from ? T.fromKey(String(q.from), tz) : null, to = q.to ? T.addDays(T.fromKey(String(q.to), tz), 1, tz) : null;
  if (from || to) f.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const list = await Report.find(f).sort({ createdAt: 1 }).limit(5000).populate("asset", "code").lean();
  const local = (d) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: tz }) : "");
  const rows = [["Reference", "Status", "Written by", "Incident time", "Submitted", "Reviewed by", ...form.fields.map((x) => x.label), "Addenda"]];
  for (const r of list) rows.push([r.ref, r.status, r.authorName, local(r.incidentAt), local(r.submittedAt), r.reviewedByName || "", ...form.fields.map((x) => { const v = (r.data || {})[x.key]; return x.type === "check" ? (v ? "yes" : "no") : x.type === "asset" ? (r.asset && r.asset.code) || "" : v; }), (r.addenda || []).map((a) => `${local(a.at)} ${a.byName}: ${a.text}`).join(" | ")]);
  await A.audit(req, "reports.export", { type: "report", id: form.key, label: form.title }, undefined, { rows: list.length });
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${form.short.toLowerCase()}-reports.csv"` }).send(csv(rows));
}));
router.get("/reports/:id", wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id), mine = String(r.author) === String(req.ems.user._id);
  res.json({ success: true, report: reportView(r, true), can: { edit: mine && ["Draft", "Returned"].includes(r.status), review: r.status === "Submitted" && A.has(req, "reports.approve") && (!mine || req.ems.user.isDirector), addendum: r.status !== "Draft" && (mine || A.has(req, "reports.approve")), delete: mine && r.status === "Draft" } });
}));
async function checkAsset(form, assetId) {
  if (!assetId) return null;
  const f = form.fields.find((x) => x.type === "asset"), a = await Asset.findById(assetId);
  need(a && a.status !== "Retired" && (f.kind === "any" || a.kind === f.kind), `${f.label}: pick one from the list.`);
  return a;
}
function incident(form, b) {
  if (!form.when) return null;
  if (!b.incidentAt) return null;
  const d = new Date(b.incidentAt); need(!isNaN(d) && d < Date.now() + 10 * 60e3 && d > Date.now() - 366 * 864e5, "The incident time isn't right.");
  return d;
}
router.post("/reports", wrap(async (req, res) => {
  const b = req.body || {}, form = FORMS[b.form]; need(form, "Pick a form.");
  need(A.has(req, form.perm || "reports.create"), "You don't have permission to file that report.", 403);
  const { data, assetId, problems } = clean(form, b.data); need(!problems.length, problems.join(" "));
  await checkAsset(form, assetId);
  if (b.submit) { // check everything first, so a failed submit never leaves a stray draft behind
    const late = clean(form, data, { submit: true }).problems;
    if (form.when && !b.incidentAt) late.push("When did it happen?");
    need(!late.length, late.join(" "));
  }
  const r = await Report.create({ ref: `${form.short}-${String(await next("report-" + form.key)).padStart(5, "0")}`, form: form.key, title: str(b.title, 140), data, asset: assetId, incidentAt: incident(form, b), author: req.ems.user._id, authorName: req.ems.user.fullName });
  await A.audit(req, "report.create", { type: "report", id: r._id, label: r.ref });
  if (b.submit) return submit(req, res, r);
  res.status(201).json({ success: true, report: reportView(r, true), message: "Saved as a draft." });
}));
router.put("/reports/:id", wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id), form = FORMS[r.form], b = req.body || {};
  need(String(r.author) === String(req.ems.user._id), "Only the person who wrote it can change it.", 403);
  need(["Draft", "Returned"].includes(r.status), "A submitted report can't be changed. Add an addendum instead.", 409);
  if (b.data !== undefined) { const { data, assetId, problems } = clean(form, b.data); need(!problems.length, problems.join(" ")); await checkAsset(form, assetId); r.data = data; r.asset = assetId; r.markModified("data"); }
  if (b.title !== undefined) r.title = str(b.title, 140);
  if (b.incidentAt !== undefined) r.incidentAt = incident(form, b);
  await r.save();
  if (b.submit) return submit(req, res, r);
  res.json({ success: true, report: reportView(r, true), message: "Saved." });
}));
async function submit(req, res, r) {
  const form = FORMS[r.form], { problems } = clean(form, r.data, { submit: true });
  if (form.when && !r.incidentAt) problems.push("When did it happen?");
  need(!problems.length, "Saved, but not submitted yet: " + problems.join(" "));
  r.status = "Submitted"; r.submittedAt = new Date(); await r.save();
  await A.audit(req, "report.submit", { type: "report", id: r._id, label: r.ref });
  await effects(r, form, req);
  await N.safe(N.holders("reports.approve").then((ids) => N.notify(ids.filter((x) => String(x) !== String(r.author)), { kind: "report", title: `Report to review: ${r.ref}`, body: `${form.title} by ${r.authorName}`, link: "/ems/reports/" + r._id })));
  await r.populate("asset", "code kind type name");
  res.status(201).json({ success: true, report: reportView(r, true), message: "Submitted." });
}
// what a submitted report changes elsewhere
async function effects(r, form, req) {
  const by = req.ems.user.fullName;
  if (form.key === "inspection" && r.asset) {
    const ok = form.fields.filter((f) => f.type === "check").every((f) => r.data[f.key]);
    await Asset.updateOne({ _id: r.asset._id || r.asset }, { $set: { lastInspection: { at: r.incidentAt || new Date(), ok, report: r._id, byName: by } } });
    if (!ok) { const a = await Asset.findById(r.asset._id || r.asset); await N.safe(N.holders("assets.manage").then((ids) => N.notify(ids, { kind: "asset", title: `Inspection found issues: ${a.code}`, body: String(r.data.issues || "").slice(0, 160), link: "/ems/fleet/" + a._id }))); }
  }
  if (form.key === "audit" && r.asset) {
    const a = await Asset.findById(r.asset._id || r.asset);
    a.lastAudit = { at: r.incidentAt || new Date(), result: r.data.result, report: r._id, byName: by };
    if (r.data.result !== "Pass" && a.status === "In Service") await setStatus(a, "Out of Service", `${r.ref}: ${String(r.data.issues || r.data.result).slice(0, 250)}`, by, req);
    else await a.save();
    if (r.data.result !== "Pass") await N.safe(N.holders("assets.manage").then((ids) => N.notify(ids, { kind: "asset", title: `${a.code} failed its audit: out of service`, body: String(r.data.issues || "").slice(0, 160), link: "/ems/fleet/" + a._id, urgent: false })));
  }
  if (form.key === "bedstatus" && ["Red", "Diversion"].includes(r.data.status)) {
    await N.safe(N.audience().then((ids) => N.notify(ids.filter((x) => String(x) !== String(r.author)), { kind: "report", title: `${r.data.facility}: ${r.data.status === "Diversion" ? "ON DIVERSION" : "status Red"}`, body: String(r.data.redirect || r.data.reason || "").slice(0, 160), link: "/ems/reports/" + r._id, urgent: r.data.status === "Diversion" })));
  }
}
router.post("/reports/:id/review", A.can("reports.approve"), wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id), b = req.body || {};
  need(r.status === "Submitted", "Only submitted reports are reviewed.", 409);
  need(String(r.author) !== String(req.ems.user._id) || req.ems.user.isDirector, "Someone else has to review your report.", 403);
  need(["approve", "return"].includes(b.decision), "Approve or return?");
  const note = str(b.note, 1000); need(b.decision === "approve" || note.length >= 5, "Say what needs fixing.");
  Object.assign(r, { status: b.decision === "approve" ? "Approved" : "Returned", reviewedBy: req.ems.user._id, reviewedByName: req.ems.user.fullName, reviewedAt: new Date(), reviewNote: note });
  await r.save();
  await A.audit(req, "report." + b.decision, { type: "report", id: r._id, label: r.ref }, undefined, undefined, note);
  await N.safe(N.notify(r.author, { kind: "report", title: `${r.ref} was ${r.status.toLowerCase()}`, body: note, link: "/ems/reports/" + r._id }));
  res.json({ success: true, report: reportView(r, true) });
}));
router.post("/reports/:id/addenda", wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id), mine = String(r.author) === String(req.ems.user._id);
  need(r.status !== "Draft", "A draft can just be edited.", 409);
  need(mine || A.has(req, "reports.approve"), "Only the writer or a reviewer can add an addendum.", 403);
  const text = String((req.body || {}).text || "").replace(/\r/g, "").trim().slice(0, 2000); need(text.length >= 5, "Write the addendum.");
  r.addenda.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text }); await r.save();
  await A.audit(req, "report.addendum", { type: "report", id: r._id, label: r.ref });
  if (!mine) await N.safe(N.notify(r.author, { kind: "report", title: `Addendum on ${r.ref}`, body: `${req.ems.user.fullName}: ${text.slice(0, 120)}`, link: "/ems/reports/" + r._id }));
  res.json({ success: true, report: reportView(r, true) });
}));
router.delete("/reports/:id", wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id);
  need(String(r.author) === String(req.ems.user._id) && r.status === "Draft", "Only your own drafts can be deleted.", 403);
  await r.deleteOne();
  await A.audit(req, "report.delete-draft", { type: "report", id: r._id, label: r.ref });
  res.json({ success: true });
}));
router.get("/reports/:id/pdf", wrap(async (req, res) => {
  const r = await loadReport(req, req.params.id), s = await A.settings();
  need(r.status !== "Draft" || String(r.author) === String(req.ems.user._id), "No such report.", 404);
  const a = r.asset && r.asset.code ? `${r.asset.code}${r.asset.name ? " · " + r.asset.name : ""}${r.asset.type ? " (" + r.asset.type + ")" : ""}` : "";
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `${req.query.download ? "attachment" : "inline"}; filename="${r.ref}.pdf"` });
  reportPdf({ report: r, form: FORMS[r.form], hospital: s.hospital || {}, tz: s.timezone || "Asia/Kolkata", assetLabel: a }).pipe(res);
}));

/* ======================= analytics ======================= */
const analyst = (req) => A.has(req, "duty.view") || A.has(req, "reports.view") || A.has(req, "hr.promotions");
async function analytics(weeks) {
  const tz = await tzOf(), now = new Date(), start = T.addDays(T.startOfWeek(now, tz), -7 * (weeks - 1), tz);
  const bounds = Array.from({ length: weeks }, (_, i) => T.addDays(start, 7 * i, tz)).concat([T.addDays(start, 7 * weeks, tz)]);
  const [duty, reports, leaves, members, ranks, apps, promos, disc, trainings, assets] = await Promise.all([
    require("../../lib/ems/dutyEngine").intervals({ from: start, to: now, now }), // the hours that count
    Report.find({ status: { $in: ["Submitted", "Approved"] }, submittedAt: { $gte: start } }).select("form submittedAt").lean(),
    Leave.find({ status: { $in: ["Approved", "Ended"] }, to: { $gte: T.dayKey(start, tz) } }).select("from to").lean(),
    User.find({ archived: false }).select("rank status").lean(), Rank.find().sort({ order: 1 }).lean(),
    Application.find({ createdAt: { $gte: start } }).select("status createdAt").lean(),
    Promotion.find({ status: "Approved", decidedAt: { $gte: start } }).select("decidedAt").lean(),
    Discipline.find({ createdAt: { $gte: start } }).select("kind createdAt").lean(),
    Training.find({ status: "Passed", updatedAt: { $gte: start } }).select("updatedAt").lean(),
    Asset.find({ status: { $ne: "Retired" } }).select("status kind lastAudit").lean(),
  ]);
  const inWeek = (d, i) => d >= bounds[i] && d < bounds[i + 1];
  const series = bounds.slice(0, -1).map((b, i) => {
    const e = bounds[i + 1], mine = duty.filter((d) => d.start < e && (d.end || now) > b);
    const hrs = mine.reduce((s, d) => s + Math.max(0, Math.min(+(d.end || now), +e, +now) - Math.max(+d.start, +b)), 0) / 3600e3;
    const days = leaves.reduce((s, l) => { let n = 0; for (let k = 0; k < 7; k++) { const key = T.dayKey(T.addDays(b, k, tz), tz); if (key >= l.from && key <= l.to) n++; } return s + n; }, 0);
    return { week: T.dayKey(b, tz), dutyHours: +hrs.toFixed(1), activeMembers: new Set(mine.map((d) => String(d.user))).size, reports: reports.filter((r) => inWeek(r.submittedAt, i)).length, pcrs: reports.filter((r) => r.form === "pcr" && inWeek(r.submittedAt, i)).length, leaveDays: days, applications: apps.filter((a) => inWeek(a.createdAt, i)).length, promotions: promos.filter((p) => inWeek(p.decidedAt, i)).length, discipline: disc.filter((d) => inWeek(d.createdAt, i)).length, trainingPassed: trainings.filter((t) => inWeek(t.updatedAt, i)).length, partial: e > now };
  });
  const count = (arr, k) => arr.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
  const live = members.filter((m) => m.status !== "Terminated" && m.status !== "Pending Approval");
  return {
    tz, weeks: series,
    roster: { total: live.length, byStatus: count(live, "status"), byRank: ranks.map((r) => ({ name: r.name, color: r.color, count: live.filter((m) => String(m.rank) === String(r._id)).length })).filter((r) => r.count) },
    reportsByForm: Object.values(FORMS).map((f) => ({ form: f.key, title: f.title, count: reports.filter((r) => r.form === f.key).length })),
    applications: count(apps, "status"), discipline: count(disc, "kind"),
    fleet: { byStatus: count(assets, "status"), auditDue: assets.filter((a) => !a.lastAudit || !a.lastAudit.at || now - a.lastAudit.at > 7 * 864e5).length, total: assets.length },
  };
}
router.get("/analytics", wrap(async (req, res) => {
  need(analyst(req), "You don't have permission to see analytics.", 403);
  const weeks = Math.min(26, Math.max(4, Number(req.query.weeks) || 12));
  res.json({ success: true, ...(await analytics(weeks)), canExport: A.has(req, "reports.export") || A.has(req, "duty.export") });
}));
router.get("/analytics/export.csv", wrap(async (req, res) => {
  need(analyst(req) && (A.has(req, "reports.export") || A.has(req, "duty.export")), "You don't have permission to export analytics.", 403);
  const weeks = Math.min(26, Math.max(4, Number(req.query.weeks) || 12)), a = await analytics(weeks);
  const rows = [["Week starting (" + a.tz + ")", "Duty hours", "Members on duty", "Reports submitted", "PCRs", "Leave days", "Applications", "Promotions", "Discipline records", "Training passed", "Week not over"]];
  for (const w of a.weeks) rows.push([w.week, w.dutyHours, w.activeMembers, w.reports, w.pcrs, w.leaveDays, w.applications, w.promotions, w.discipline, w.trainingPassed, w.partial ? "yes" : ""]);
  await A.audit(req, "analytics.export", { type: "analytics", id: "weekly", label: `${weeks} weeks` });
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ems-analytics-${a.weeks[0].week}.csv"` }).send(csv(rows));
}));

module.exports = router;
