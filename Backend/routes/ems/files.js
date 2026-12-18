// EMS logos and profile photos, kept in MongoDB GridFS (bucket emsFiles) because Render's free disk is wiped on
// every restart. Only PNG, JPEG and WebP are accepted, checked by their first bytes (never SVG: it can carry
// scripts). Logos are public (the sign-in page shows them); profile photos need an EMS session.
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const { User, Setting } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const { need, wrap, OID } = A;

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "emsFiles" });
const SLOTS = { hospitalLogo: "Hospital logo", emsLogo: "EMS logo", loginLogo: "Sign-in page logo", favicon: "Browser tab icon", defaultAvatar: "Default profile photo" };
const sniff = (b) => (b.length > 12 && b[0] === 0x89 && b.slice(1, 4).toString("latin1") === "PNG" ? "image/png" : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? "image/jpeg" : b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP" ? "image/webp" : null);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } }).single("file");
const take = (req, res) => new Promise((ok, no) => upload(req, res, (e) => (e ? no(new A.Nope(e.code === "LIMIT_FILE_SIZE" ? "That picture is over 2 MB. Make it smaller and try again." : "Couldn't read that upload.", 400)) : ok())));
async function store(req, max, meta) {
  await take(req, req.res);
  const f = req.file; need(f, "Choose a picture.");
  need(f.size <= max, `That picture is over ${Math.round(max / 1024)} KB.`);
  const type = sniff(f.buffer); need(type, "Use a PNG, JPG or WebP picture.");
  const id = new mongoose.Types.ObjectId();
  await new Promise((ok, no) => bucket().openUploadStreamWithId(id, meta.kind + "-" + id, { metadata: { ...meta, contentType: type, by: req.ems.user._id } }).on("finish", ok).on("error", no).end(f.buffer));
  return id;
}
const drop = (id) => (id ? bucket().delete(new mongoose.Types.ObjectId(String(id))).catch(() => {}) : null);

/* ---------- reading (mounted before sign-in; checks it itself) ---------- */
const pub = express.Router();
pub.get("/files/:id", wrap(async (req, res, next) => {
  need(OID.test(req.params.id), "No such file.", 404);
  const [f] = await bucket().find({ _id: new mongoose.Types.ObjectId(req.params.id) }).limit(1).toArray();
  need(f && f.metadata, "No such file.", 404);
  const send = () => {
    res.set({ "Content-Type": f.metadata.contentType, "Content-Length": f.length, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Cache-Control": f.metadata.kind === "logo" ? "public, max-age=86400, immutable" : "private, max-age=3600" });
    res.removeHeader("Vary");
    bucket().openDownloadStream(f._id).on("error", () => res.end()).pipe(res);
  };
  if (f.metadata.kind === "logo" || f.metadata.kind === "web") return send(); // logos and public website pictures
  A.signedIn(req, res, (e) => (e ? next(e) : send()));
}));

/* ---------- uploads (signed in) ---------- */
const router = express.Router();
router.post("/settings/logos/:slot", A.can("sys.branding"), wrap(async (req, res) => {
  const slot = req.params.slot; need(SLOTS[slot], "No such logo.", 404);
  const id = await store(req, slot === "favicon" ? 256 * 1024 : 1024 * 1024, { kind: "logo", slot });
  const s = await Setting.findById("main"), old = s.branding[slot];
  await Setting.updateOne({ _id: "main" }, { $set: { ["branding." + slot]: id } }); A.settings.clear();
  await drop(old);
  await A.audit(req, "settings.logo", { type: "settings", id: slot, label: SLOTS[slot] }, undefined, { file: String(id) });
  res.json({ success: true, slot, id: String(id) });
}));
router.delete("/settings/logos/:slot", A.can("sys.branding"), wrap(async (req, res) => {
  const slot = req.params.slot; need(SLOTS[slot], "No such logo.", 404);
  const s = await Setting.findById("main"), old = s.branding[slot]; need(old, "There's no picture there.", 404);
  await Setting.updateOne({ _id: "main" }, { $set: { ["branding." + slot]: null } }); A.settings.clear();
  await drop(old);
  await A.audit(req, "settings.logo-remove", { type: "settings", id: slot, label: SLOTS[slot] });
  res.json({ success: true });
}));
async function avatarTarget(req) {
  const id = req.params.id === "me" ? String(req.ems.user._id) : req.params.id;
  need(OID.test(id), "No such member.", 404);
  const u = await User.findById(id); need(u && !u.archived, "No such member.", 404);
  if (String(u._id) !== String(req.ems.user._id)) need(A.has(req, "personnel.edit") && (await A.outranks(req, u)), "You can only change your own photo.", 403);
  return u;
}
router.post("/members/:id/avatar", wrap(async (req, res) => {
  const u = await avatarTarget(req), id = await store(req, 1024 * 1024, { kind: "avatar", user: u._id });
  const old = u.avatar; u.avatar = id; await u.save(); await drop(old);
  await A.audit(req, "member.avatar", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true, avatar: String(id) });
}));
router.delete("/members/:id/avatar", wrap(async (req, res) => {
  const u = await avatarTarget(req); need(u.avatar, "There's no photo to remove.", 404);
  const old = u.avatar; u.avatar = null; await u.save(); await drop(old);
  await A.audit(req, "member.avatar-remove", { type: "user", id: u._id, label: u.fullName });
  res.json({ success: true });
}));

module.exports = router;
module.exports.pub = pub;
module.exports.SLOTS = SLOTS;
module.exports.store = store;
