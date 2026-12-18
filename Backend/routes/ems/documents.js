// EMS document manager (master plan Phase 13): folders of files kept in MongoDB GridFS (bucket emsDocs, because
// Render's free disk is wiped on restart), with versions, who-can-see rules, and links to Google Docs / Sheets /
// Drive files. Google links are only links: nothing is synced from Google, and the page says so.
// Accepted files are checked by their first bytes: PDF, PNG, JPEG, WebP, Office files (docx/xlsx/pptx) and plain
// text / CSV. Only PDFs and pictures open in the browser (sandboxed); everything else downloads.
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const router = express.Router();
const { Schema } = mongoose;
const A = require("../../lib/ems/auth");
const P = require("../../lib/ems/permissions");
const { need, wrap, str, OID } = A;

const verSchema = new Schema({ file: Schema.Types.ObjectId, name: String, size: Number, type: String, note: String, byName: String, at: { type: Date, default: Date.now } }, { _id: true });
const docSchema = new Schema({
  title: { type: String, required: true, maxlength: 120 }, folder: { type: String, default: "General", maxlength: 60, index: true },
  about: { type: String, default: "", maxlength: 1000 }, kind: { type: String, enum: ["file", "link"], default: "file" },
  url: { type: String, default: "" }, // for links: a Google Docs / Sheets / Slides / Drive address
  versions: [verSchema], viewPerm: { type: String, default: "docs.view" }, pinned: { type: Boolean, default: false },
  archived: { type: Boolean, default: false }, createdByName: String, updatedByName: String,
}, { timestamps: true, collection: "emsDocuments" });
const Doc = mongoose.models.EmsDocument || mongoose.model("EmsDocument", docSchema);
require("../../lib/ems/registry").add(Doc);

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "emsDocs" });
const MAX = 10 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1 } }).single("file");
const take = (req, res) => new Promise((ok, no) => upload(req, res, (e) => (e ? no(new A.Nope(e.code === "LIMIT_FILE_SIZE" ? "That file is over 10 MB." : "Couldn't read that upload.", 400)) : ok())));
const OFFICE = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
function sniff(b, name) {
  const ext = (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || "";
  if (b.slice(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b.length > 8 && b[0] === 0x89 && b.slice(1, 4).toString("latin1") === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 && OFFICE[ext]) return OFFICE[ext];
  if ((ext === "txt" || ext === "csv") && !b.slice(0, 4096).includes(0)) return ext === "csv" ? "text/csv" : "text/plain";
  return null;
}
const INLINE = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);
const GOOGLE = /^https:\/\/(docs|drive|sheets)\.google\.com\/[^\s"'<>]{5,500}$/;

const canSee = (req, d) => A.has(req, "docs.manage") || (A.has(req, "docs.view") && A.has(req, d.viewPerm || "docs.view"));
const view = (d, req) => { const v = d.versions[d.versions.length - 1]; return { id: String(d._id), title: d.title, folder: d.folder, about: d.about, kind: d.kind, url: d.kind === "link" ? d.url : "", viewPerm: d.viewPerm, pinned: d.pinned, archived: d.archived, updatedAt: d.updatedAt, updatedByName: d.updatedByName || d.createdByName || "", current: v ? { id: String(v._id), name: v.name, size: v.size, type: v.type, inline: INLINE.has(v.type), at: v.at, byName: v.byName } : null, versions: req && A.has(req, "docs.manage") ? d.versions.map((x) => ({ id: String(x._id), name: x.name, size: x.size, note: x.note, byName: x.byName, at: x.at })).reverse() : undefined }; };

async function store(req, f) {
  const type = sniff(f.buffer, f.originalname); need(type, "Use a PDF, a picture (PNG, JPG, WebP), a Word / Excel / PowerPoint file (docx, xlsx, pptx), or a .txt / .csv file.");
  const id = new mongoose.Types.ObjectId(), name = str(f.originalname, 120).replace(/[\\/"\r\n]/g, "_") || "file";
  await new Promise((ok, no) => bucket().openUploadStreamWithId(id, name, { metadata: { contentType: type, by: req.ems.user._id } }).on("finish", ok).on("error", no).end(f.buffer));
  return { file: id, name, size: f.size, type, byName: req.ems.user.fullName };
}

router.get("/documents", A.can("docs.view"), wrap(async (req, res) => {
  const manage = A.has(req, "docs.manage");
  const list = (await Doc.find(manage && req.query.archived === "1" ? { archived: true } : { archived: false }).sort({ pinned: -1, folder: 1, title: 1 }).lean()).filter((d) => canSee(req, d));
  const q = String(req.query.q || "").toLowerCase().slice(0, 60);
  const items = list.filter((d) => !q || (d.title + " " + d.about + " " + d.folder).toLowerCase().includes(q)).map((d) => view(d));
  res.json({ success: true, canManage: manage, folders: [...new Set(list.map((d) => d.folder))].sort(), items, perms: manage ? P.ALL.map((p) => [p, P.LABEL[p] || p]) : undefined, maxMb: MAX / 1048576 });
}));
router.get("/documents/:id", A.can("docs.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such document.", 404);
  const d = await Doc.findById(req.params.id).lean(); need(d && canSee(req, d) && (!d.archived || A.has(req, "docs.manage")), "No such document.", 404);
  res.json({ success: true, document: view(d, req) });
}));
const meta = (b, d) => {
  if (b.title !== undefined || !d) { d.title = str(b.title, 120); need(d.title.length >= 2, "Give it a title."); }
  if (b.folder !== undefined) d.folder = str(b.folder, 60) || "General";
  if (b.about !== undefined) d.about = str(b.about, 1000);
  if (b.viewPerm !== undefined) { need(P.valid(b.viewPerm), "Unknown permission."); d.viewPerm = b.viewPerm; }
  for (const k of ["pinned", "archived"]) if (b[k] !== undefined) d[k] = b[k] === true || b[k] === "true" || b[k] === "on";
};
// upload a new file (multipart: file + title, folder, about, viewPerm)
router.post("/documents", A.can("docs.manage"), wrap(async (req, res) => {
  await take(req, res);
  const b = req.body || {}, d = new Doc({ createdByName: req.ems.user.fullName, title: "x" });
  meta({ title: b.title, folder: b.folder, about: b.about, viewPerm: b.viewPerm || "docs.view", pinned: b.pinned }, d);
  if (b.url) { const url = String(b.url).trim(); need(GOOGLE.test(url), "Only Google Docs, Sheets, Slides or Drive links (https://docs.google.com/…, https://drive.google.com/…)."); d.kind = "link"; d.url = url; }
  else { need(req.file, "Choose a file, or paste a Google link."); d.versions.push({ ...(await store(req, req.file)), note: "First version" }); }
  await d.save();
  await A.audit(req, "document.create", { type: "document", id: d._id, label: d.title }, null, { folder: d.folder, kind: d.kind, viewPerm: d.viewPerm });
  res.status(201).json({ success: true, document: view(d.toObject(), req) });
}));
router.post("/documents/:id/version", A.can("docs.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such document.", 404);
  await take(req, res);
  const d = await Doc.findById(req.params.id); need(d, "No such document.", 404); need(d.kind === "file", "Links have no file versions.", 409);
  need(req.file, "Choose a file."); need(d.versions.length < 50, "This document has 50 versions. Make a new document.", 409);
  d.versions.push({ ...(await store(req, req.file)), note: str((req.body || {}).note, 200) }); d.updatedByName = req.ems.user.fullName; await d.save();
  await A.audit(req, "document.version", { type: "document", id: d._id, label: d.title }, null, { version: d.versions.length });
  res.json({ success: true, document: view(d.toObject(), req) });
}));
router.put("/documents/:id", A.can("docs.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such document.", 404);
  const d = await Doc.findById(req.params.id); need(d, "No such document.", 404);
  const before = view(d.toObject()); const b = req.body || {}; meta(b, d);
  if (b.url !== undefined && d.kind === "link") { const url = String(b.url).trim(); need(GOOGLE.test(url), "Only Google Docs, Sheets, Slides or Drive links."); d.url = url; }
  d.updatedByName = req.ems.user.fullName; await d.save();
  await A.audit(req, "document.update", { type: "document", id: d._id, label: d.title }, before, view(d.toObject()));
  res.json({ success: true, document: view(d.toObject(), req) });
}));
// archived documents keep their files; only a Director can delete one for good, after archiving it
router.delete("/documents/:id", A.can("docs.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such document.", 404);
  need(req.ems.user.isDirector, "Only a Director can delete a document for good.", 403);
  const d = await Doc.findById(req.params.id); need(d, "No such document.", 404); need(d.archived, "Archive it first.", 409);
  await Doc.deleteOne({ _id: d._id }); for (const v of d.versions) await bucket().delete(v.file).catch(() => {});
  await A.audit(req, "document.delete", { type: "document", id: d._id, label: d.title }, view(d.toObject()), null);
  res.json({ success: true });
}));
// open or download a version (the current one when no version is given)
router.get("/documents/:id/file/:ver?", A.can("docs.view"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such document.", 404);
  const d = await Doc.findById(req.params.id).lean(); need(d && d.kind === "file" && canSee(req, d) && (!d.archived || A.has(req, "docs.manage")), "No such document.", 404);
  let v = d.versions[d.versions.length - 1];
  if (req.params.ver) { need(A.has(req, "docs.manage"), "No such version.", 404); v = d.versions.find((x) => String(x._id) === req.params.ver); }
  need(v, "No such version.", 404);
  const inline = INLINE.has(v.type) && req.query.download !== "1";
  res.set({ "Content-Type": v.type, "Content-Length": v.size, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox", "Cache-Control": "private, no-store", "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${v.name.replace(/[^\x20-\x7e]/g, "_")}"` });
  bucket().openDownloadStream(v.file).on("error", () => res.end()).pipe(res);
}));

module.exports = router;
module.exports.Doc = Doc;
