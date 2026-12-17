// EMS SOP library: import a Word SOP into sections, edit drafts, publish (one live version at a time, older ones kept),
// acknowledgements, search. Procedures are never rewritten automatically: names of other organisations found in an
// imported text are listed for command staff to decide on ("Check the wording").
const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const multer = require("multer");
const { User } = require("../../models/ems/core");
const { Sop, SopAck } = require("../../models/ems/knowledge");
const DC = require("../../lib/ems/discord");
const A = require("../../lib/ems/auth");
const { readSop } = require("../../lib/ems/docx");
const N = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1, fields: 6 } }).single("file");
const iso = (d) => (d ? new Date(d).toISOString() : null);

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "section";
const hashOf = (s) => crypto.createHash("sha1").update(JSON.stringify([s.title, s.blocks])).digest("hex").slice(0, 16);
const catOf = (part) => /^PART\b/i.test(part) ? (part.split(/[—–-]\s*/).slice(1).join(" ").trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) || part) : "About the Department";
const textOf = (blocks) => blocks.map((b) => b.t === "table" ? b.rows.map((r) => r.join(" ")).join(" ") : (b.lead ? b.lead + " " : "") + (b.text || "")).join(" ");
const canDrafts = (req) => A.has(req, "sop.edit") || A.has(req, "sop.publish") || A.has(req, "sop.versions") || A.has(req, "sop.upload");

// plain-text editing format: "## Sub-heading", "- list item", "**Lead** — text", "| a | b |" table rows
function toText(blocks) {
  const out = []; let prev = "";
  for (const b of blocks) {
    const lead = b.lead ? `**${b.lead}** — ` : "";
    const line = b.t === "h3" ? "## " + b.text : b.t === "li" ? "- " + lead + b.text : b.t === "table" ? b.rows.map((r) => "| " + r.map((c) => c.replace(/\|/g, "/").replace(/\n/g, " / ")).join(" | ") + " |").join("\n") : lead + b.text;
    if (out.length && !(b.t === "li" && prev === "li")) out.push("");
    out.push(line); prev = b.t;
  }
  return out.join("\n");
}
function fromText(text) {
  const blocks = [], lines = String(text || "").replace(/\r/g, "").split("\n");
  let table = null;
  const leadOf = (s) => { const m = /^\*\*(.{1,200}?)\*\*\s*[—–:-]?\s*([\s\S]*)$/.exec(s); return m ? { lead: m[1].trim(), text: m[2].trim() } : { text: s.trim() }; };
  for (const raw of lines) {
    const l = raw.trim();
    if (/^\|.*\|$/.test(l)) { const cells = l.slice(1, -1).split("|").map((c) => c.trim().slice(0, 2000)); if (!table) { table = { t: "table", rows: [] }; blocks.push(table); } if (table.rows.length < 200) table.rows.push(cells.slice(0, 12)); continue; }
    table = null;
    if (!l) continue;
    if (/^##\s+/.test(l)) blocks.push({ t: "h3", text: l.replace(/^##\s+/, "").slice(0, 200) });
    else if (/^[-•*]\s+/.test(l)) blocks.push({ t: "li", ...leadOf(l.replace(/^[-•*]\s+/, "")) });
    else blocks.push({ t: "p", ...leadOf(l) });
  }
  return blocks.slice(0, 2000).map((b) => (b.text !== undefined ? { ...b, text: b.text.slice(0, 8000) } : b));
}
const meta = (s, extra) => ({ id: String(s._id), version: s.version, title: s.title, status: s.status, effective: s.effective, changes: s.changes, requiresAck: s.requiresAck, sections: (s.sections || []).length, file: s.source && s.source.file || "", publishedAt: iso(s.publishedAt), createdAt: iso(s.createdAt), updatedAt: iso(s.updatedAt), ...extra });
async function toc(s) {
  const prev = s.status === "published" || s.status === "archived"
    ? await Sop.findOne({ status: { $in: ["published", "archived"] }, publishedAt: { $lt: s.publishedAt || new Date(0) } }).sort({ publishedAt: -1 }).select("sections.key sections.hash").lean()
    : s.source && s.source.basedOn ? await Sop.findById(s.source.basedOn).select("sections.key sections.hash").lean() : null;
  const old = prev ? Object.fromEntries(prev.sections.map((x) => [x.key, x.hash])) : null;
  return s.sections.map((x) => ({ key: x.key, number: x.number, title: x.title, part: x.part, category: x.category, changed: old ? (old[x.key] === undefined ? "new" : old[x.key] !== x.hash ? "changed" : "") : "" }));
}
async function load(req, id, { draftOnly } = {}) {
  need(OID.test(String(id)), "No such SOP version.", 404);
  const s = await Sop.findById(id); need(s, "No such SOP version.", 404);
  if (s.status !== "published") need(canDrafts(req), "No such SOP version.", 404);
  if (draftOnly) need(s.status === "draft", "Only drafts can be changed. Make a new draft from this version.", 409);
  return s;
}
const live = () => Sop.findOne({ status: "published" });

/* ---------- reading ---------- */
router.get("/sop", A.can("sop.view"), wrap(async (req, res) => {
  const s = await live().lean();
  const out = { success: true, sop: null, canEdit: canDrafts(req) };
  if (s) {
    const ack = await SopAck.findOne({ sop: s._id, user: req.ems.user._id }).lean();
    out.sop = meta(s); out.toc = await toc(s); out.ack = { needed: s.requiresAck && !ack, at: iso(ack && ack.at) };
  }
  if (out.canEdit) out.drafts = (await Sop.find({ status: "draft" }).select("-sections").sort({ updatedAt: -1 }).lean()).map((d) => meta(d));
  res.json(out);
}));
router.get("/sop/search", A.can("sop.view"), wrap(async (req, res) => {
  const q = str(req.query.q, 80); need(q.length >= 2, "Type at least 2 letters.");
  const s = await live().lean(); if (!s) return res.json({ success: true, items: [] });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6), items = [];
  for (const x of s.sections) {
    const body = textOf(x.blocks), hay = (x.title + " " + body).toLowerCase();
    if (!words.every((w) => hay.includes(w))) continue;
    const i = body.toLowerCase().indexOf(words[0]);
    items.push({ key: x.key, number: x.number, title: x.title, category: x.category, inTitle: x.title.toLowerCase().includes(words[0]), snippet: i < 0 ? body.slice(0, 160) : (i > 60 ? "…" : "") + body.slice(Math.max(0, i - 60), i + 120) + "…" });
  }
  items.sort((a, b) => b.inTitle - a.inTitle);
  res.json({ success: true, items: items.slice(0, 40) });
}));
router.get("/sop/versions", wrap(async (req, res) => {
  need(canDrafts(req), "You don't have permission to see SOP versions.", 403);
  const list = await Sop.find().select("-sections.blocks").sort({ createdAt: -1 }).lean();
  const acks = await SopAck.aggregate([{ $group: { _id: "$sop", n: { $sum: 1 } } }]), n = Object.fromEntries(acks.map((a) => [String(a._id), a.n]));
  res.json({ success: true, items: list.map((s) => meta(s, { acks: n[String(s._id)] || 0 })) });
}));
router.get("/sop/acks", wrap(async (req, res) => {
  need(A.has(req, "sop.publish") || A.has(req, "personnel.view"), "You don't have permission to see that.", 403);
  const s = await live().lean(); if (!s) return res.json({ success: true, sop: null, items: [] });
  const [users, acks] = await Promise.all([User.find({ archived: false, status: { $in: ["Active", "Inactive", "On Leave"] } }).select("fullName emsId callSign").sort({ fullName: 1 }).lean(), SopAck.find({ sop: s._id }).lean()]);
  const at = Object.fromEntries(acks.map((a) => [String(a.user), a.at]));
  res.json({ success: true, sop: meta(s), items: users.map((u) => ({ id: String(u._id), fullName: u.fullName, emsId: u.emsId, callSign: u.callSign || "", at: iso(at[String(u._id)]) })) });
}));
router.get("/sop/:id", wrap(async (req, res) => {
  need(A.has(req, "sop.view") || canDrafts(req), "You don't have permission to read the SOP.", 403);
  const s = await load(req, req.params.id);
  res.json({ success: true, sop: meta(s), toc: await toc(s) });
}));
router.get("/sop/:id/sections/:key", wrap(async (req, res) => {
  need(A.has(req, "sop.view") || canDrafts(req), "You don't have permission to read the SOP.", 403);
  const s = await load(req, req.params.id), i = s.sections.findIndex((x) => x.key === req.params.key);
  need(i >= 0, "No such section.", 404);
  const x = s.sections[i], near = (j) => (s.sections[j] ? { key: s.sections[j].key, number: s.sections[j].number, title: s.sections[j].title } : null);
  res.json({ success: true, sop: meta(s), section: { key: x.key, number: x.number, title: x.title, part: x.part, category: x.category, blocks: x.blocks, text: s.status === "draft" ? toText(x.blocks) : undefined }, prev: near(i - 1), next: near(i + 1) });
}));
router.post("/sop/ack", A.can("sop.view"), wrap(async (req, res) => {
  const s = await live().lean(); need(s, "There's no published SOP yet.", 404);
  need(!req.body || !req.body.sop || String(req.body.sop) === String(s._id), "A newer SOP version was published. Reload and read it first.", 409);
  await SopAck.updateOne({ sop: s._id, user: req.ems.user._id }, { $setOnInsert: { at: new Date() } }, { upsert: true });
  await A.audit(req, "sop.ack", { type: "sop", id: s._id, label: "SOP " + s.version });
  res.json({ success: true, message: `Thanks. You've confirmed you read SOP version ${s.version}.` });
}));

/* ---------- drafts ---------- */
router.post("/sop/import", (req, res, next) => upload(req, res, (e) => (e ? res.status(400).json({ success: false, message: e.code === "LIMIT_FILE_SIZE" ? "The file is over 15 MB." : "Upload one file." }) : next())), A.can("sop.upload"), wrap(async (req, res) => {
  need(req.file, "Choose the SOP file (.docx).");
  need(/\.docx$/i.test(req.file.originalname || "") && req.file.buffer.slice(0, 2).toString() === "PK", "Upload the SOP as a Word .docx file.");
  let r; try { r = readSop(req.file.buffer); } catch { throw new A.Nope("That file couldn't be read as a Word document.", 400); }
  const numbered = r.sections.filter((x) => x.number).length;
  need(r.sections.length >= 2, "No headings found. Use Word's Heading 1 / Heading 2 styles for section titles.");
  const version = str((req.body || {}).version, 20) || r.front.version || (/v(\d+(?:\.\d+)?)/i.exec(req.file.originalname) || [])[1] || "";
  need(/^[0-9][0-9A-Za-z.\-]{0,19}$/.test(version), "Enter the version number (for example 5.0).");
  need(!(await Sop.exists({ version })), `There is already an SOP version ${version}. Use another number.`, 409);
  const used = new Set();
  const sections = r.sections.map((x) => {
    let key = x.number ? "s" + x.number : slug(x.title); while (used.has(key)) key += "-2"; used.add(key);
    const sec = { key, number: x.number, title: x.title, part: x.part, category: catOf(x.part), blocks: x.blocks };
    sec.hash = hashOf(sec); return sec;
  });
  const s = await Sop.create({ version, title: str((req.body || {}).title, 120) || "Standard Operating Procedures", effective: r.front.effective.slice(0, 60), sections, source: { file: str(req.file.originalname, 120), importedAt: new Date() }, createdBy: req.ems.user._id });
  await A.audit(req, "sop.import", { type: "sop", id: s._id, label: "SOP " + version }, undefined, { sections: sections.length, numbered, file: s.source.file });
  res.status(201).json({ success: true, sop: meta(s), numbered, wording: wording(s, await A.settings()) });
}));
router.post("/sop/:id/copy", A.can("sop.edit"), wrap(async (req, res) => {
  const from = await load(req, req.params.id), version = str((req.body || {}).version, 20);
  need(/^[0-9][0-9A-Za-z.\-]{0,19}$/.test(version), "Enter the new version number (for example 5.1).");
  need(!(await Sop.exists({ version })), `There is already an SOP version ${version}.`, 409);
  const s = await Sop.create({ version, title: from.title, effective: "", changes: "", requiresAck: from.requiresAck, sections: from.toObject().sections, source: { file: from.source && from.source.file, basedOn: from._id }, createdBy: req.ems.user._id });
  await A.audit(req, "sop.draft", { type: "sop", id: s._id, label: "SOP " + version }, undefined, { from: from.version });
  res.status(201).json({ success: true, sop: meta(s) });
}));
router.put("/sop/:id", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), b = req.body || {};
  if (b.version !== undefined) { const v = str(b.version, 20); need(/^[0-9][0-9A-Za-z.\-]{0,19}$/.test(v), "Version: like 5.1."); need(v === s.version || !(await Sop.exists({ version: v })), "That version number is taken.", 409); s.version = v; }
  if (b.title !== undefined) { s.title = str(b.title, 120); need(s.title.length >= 3, "Give it a title."); }
  if (b.effective !== undefined) s.effective = str(b.effective, 60);
  if (b.changes !== undefined) s.changes = str(b.changes, 2000);
  if (b.requiresAck !== undefined) s.requiresAck = !!b.requiresAck;
  await s.save();
  res.json({ success: true, sop: meta(s) });
}));
router.delete("/sop/:id", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true });
  await s.deleteOne();
  await A.audit(req, "sop.delete-draft", { type: "sop", id: s._id, label: "SOP " + s.version });
  res.json({ success: true });
}));
router.put("/sop/:id/sections/:key", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), b = req.body || {}, x = s.sections.find((y) => y.key === req.params.key);
  need(x, "No such section.", 404);
  const before = x.hash;
  if (b.title !== undefined) { x.title = str(b.title, 160); need(x.title.length >= 2, "Give the section a title."); }
  if (b.number !== undefined) { const n = str(b.number, 6); need(!n || /^\d{1,3}$/.test(n), "Section numbers are 1 to 3 digits."); x.number = n; }
  if (b.category !== undefined) x.category = str(b.category, 60);
  if (b.text !== undefined) { need(String(b.text).length <= 200000, "That section is too long."); x.blocks = fromText(b.text); }
  x.hash = hashOf(x); s.markModified("sections"); await s.save();
  if (before !== x.hash) await A.audit(req, "sop.edit", { type: "sop", id: s._id, label: `SOP ${s.version} · ${x.number ? x.number + ". " : ""}${x.title}` });
  res.json({ success: true, section: { key: x.key, number: x.number, title: x.title, category: x.category, blocks: x.blocks, text: toText(x.blocks) } });
}));
router.post("/sop/:id/sections", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), b = req.body || {};
  const title = str(b.title, 160); need(title.length >= 2, "Give the section a title.");
  const number = str(b.number, 6); need(!number || /^\d{1,3}$/.test(number), "Section numbers are 1 to 3 digits.");
  let key = number ? "s" + number : slug(title); while (s.sections.some((y) => y.key === key)) key += "-2";
  const after = s.sections.findIndex((y) => y.key === b.after);
  const sec = { key, number, title, part: after >= 0 ? s.sections[after].part : "", category: str(b.category, 60) || (after >= 0 ? s.sections[after].category : ""), blocks: fromText(b.text || "") };
  sec.hash = hashOf(sec);
  s.sections.splice(after >= 0 ? after + 1 : s.sections.length, 0, sec); await s.save();
  await A.audit(req, "sop.section-add", { type: "sop", id: s._id, label: `SOP ${s.version} · ${title}` });
  res.status(201).json({ success: true, key });
}));
router.delete("/sop/:id/sections/:key", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), i = s.sections.findIndex((y) => y.key === req.params.key);
  need(i >= 0, "No such section.", 404);
  const [x] = s.sections.splice(i, 1); await s.save();
  await A.audit(req, "sop.section-delete", { type: "sop", id: s._id, label: `SOP ${s.version} · ${x.title}` });
  res.json({ success: true });
}));

// names in the text that may belong to another organisation (the SOP was written for another server)
function wording(s, settings) {
  const own = [settings.hospital.name, settings.hospital.short].map((x) => x.toLowerCase());
  const pats = [/\bMount Zonah\b/g, /\b(?:[A-Z][a-z]+ ){1,3}(?:Medical Cent(?:er|re)|Hospital)\b/g, /\bSan Andreas (?:[A-Z][a-z]+ ){0,3}(?:Department|Services?|Office)\b/g, /\b[A-Z](?:\.[A-Z]){2,5}\.?/g];
  const found = {};
  for (const x of s.sections) {
    const t = x.title + " " + textOf(x.blocks);
    for (const re of pats) for (const m of t.matchAll(re)) {
      const term = m[0].trim(); if (own.includes(term.toLowerCase()) || term.length < 4) continue;
      const f = found[term] || (found[term] = { term, count: 0, sections: [] }); f.count++;
      const label = x.number || x.title; if (!f.sections.includes(label)) f.sections.push(label);
    }
  }
  return Object.values(found).sort((a, b) => b.count - a.count).slice(0, 40);
}
router.get("/sop/:id/wording", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id);
  res.json({ success: true, items: wording(s, await A.settings()), hospital: (await A.settings()).hospital.name });
}));
router.post("/sop/:id/replace", A.can("sop.edit"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), b = req.body || {};
  const find = String(b.find || "").slice(0, 120), repl = String(b.replace || "").slice(0, 120);
  need(find.trim().length >= 3, "What should be replaced? (3 characters or more)");
  let n = 0;
  const rep = (t) => (typeof t === "string" ? t.split(find).length - 1 : 0);
  const swap = (t) => { const c = rep(t); n += c; return c ? t.split(find).join(repl) : t; };
  for (const x of s.sections) {
    x.title = swap(x.title);
    for (const bl of x.blocks) { if (bl.text) bl.text = swap(bl.text); if (bl.lead) bl.lead = swap(bl.lead); if (bl.rows) bl.rows = bl.rows.map((r) => r.map(swap)); }
    x.hash = hashOf(x);
  }
  need(n, `"${find}" isn't in this draft.`, 404);
  s.markModified("sections"); await s.save();
  await A.audit(req, "sop.replace", { type: "sop", id: s._id, label: "SOP " + s.version }, { text: find }, { text: repl }, `${n} places`);
  res.json({ success: true, count: n, message: `Replaced in ${n} place${n === 1 ? "" : "s"}.` });
}));
router.post("/sop/:id/publish", A.can("sop.publish"), wrap(async (req, res) => {
  const s = await load(req, req.params.id, { draftOnly: true }), b = req.body || {};
  need(s.sections.length, "This draft has no sections.");
  if (b.changes !== undefined) s.changes = str(b.changes, 2000);
  if (b.requiresAck !== undefined) s.requiresAck = !!b.requiresAck;
  const old = await live();
  if (old) { old.status = "archived"; await old.save(); }
  s.status = "published"; s.publishedAt = new Date(); s.publishedBy = req.ems.user._id;
  try { await s.save(); } catch (e) { if (old) { old.status = "published"; await old.save(); } throw e; }
  await A.audit(req, "sop.publish", { type: "sop", id: s._id, label: "SOP " + s.version }, old ? { live: old.version } : undefined, { live: s.version, requiresAck: s.requiresAck }, s.changes.slice(0, 300));
  DC.notifyKind("train.sop", { title: `📘 SOP ${s.version} is now in force`, body: (s.requiresAck ? "Read it and confirm on EMS Command. " : "") + (s.changes ? "What's new: " + s.changes.slice(0, 1500) : ""), link: "/ems/sop" }, null, req).catch(() => {});
  await N.safe(N.audience().then((ids) => N.notify(ids, { kind: "sop", title: `SOP ${s.version} is now in force`, body: s.requiresAck ? "Read it and confirm." + (s.changes ? " What's new: " + s.changes.slice(0, 200) : "") : s.changes.slice(0, 200), link: "/ems/sop" })));
  res.json({ success: true, sop: meta(s), message: `SOP ${s.version} is now the live version.` + (s.requiresAck ? " Members will be asked to confirm they've read it." : "") });
}));

module.exports = router;
module.exports.toText = toText;
module.exports.fromText = fromText;
