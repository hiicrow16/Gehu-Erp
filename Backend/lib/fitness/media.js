// Pictures for Hiicrow Fitness (profile pictures and activity photos), kept in MongoDB GridFS
// ("fitmedia"), because Render's free disk is wiped on restart. The browser shrinks pictures before upload.
const crypto = require("crypto");
const mongoose = require("mongoose");
const multer = require("multer");

const MAX = 3 * 1024 * 1024;
const KINDS = [
  ["image/jpeg", (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ["image/webp", (b) => b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP"],
];
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "fitmedia" });

function one(field) {
  const m = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX, files: 1, fields: 10 } }).single(field);
  return (req, res, next) => m(req, res, (err) => {
    if (!err) return next();
    res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "The picture can be at most 3 MB." : "The picture could not be read. Try again." });
  });
}
const typeOf = (buf) => (KINDS.find(([, ok]) => buf && buf.length > 12 && ok(buf)) || [])[0] || null;

// Remove hidden details a photo can carry, above all the GPS position where it was taken (EXIF), from JPEG and PNG.
function strip(buf, type) {
  if (type === "image/jpeg") {
    const keep = [buf.slice(0, 2)]; let i = 2;
    while (i + 4 <= buf.length && buf[i] === 0xff) {
      const m = buf[i + 1];
      if (m === 0xda) { keep.push(buf.slice(i)); return Buffer.concat(keep); } // picture data from here on
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { keep.push(buf.slice(i, i + 2)); i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (len < 2 || i + 2 + len > buf.length) break;
      if (!((m >= 0xe1 && m <= 0xef) || m === 0xfe)) keep.push(buf.slice(i, i + 2 + len)); // drop APP1-APP15 (EXIF, XMP, IPTC) and comments
      i += 2 + len;
    }
    return null; // not a JPEG we can read safely
  }
  if (type === "image/png") {
    const keep = [buf.slice(0, 8)]; let i = 8;
    while (i + 12 <= buf.length) {
      const len = buf.readUInt32BE(i), kind = buf.slice(i + 4, i + 8).toString("latin1"), end = i + 12 + len;
      if (end > buf.length) return null;
      if (!["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(kind)) keep.push(buf.slice(i, end));
      i = end;
      if (kind === "IEND") return Buffer.concat(keep);
    }
    return null;
  }
  return buf;
}

async function store(file, meta, o = {}) {
  let type = typeOf(file && file.buffer);
  if (o.only && !o.only.includes(type)) type = null;
  if (!type) { const e = new Error(o.only ? "Use a JPG or PNG photo." : "Use a JPG, PNG or WebP picture."); e.status = 400; throw e; }
  if (o.strip) {
    const b = strip(file.buffer, type);
    if (!b) { const e = new Error("That photo couldn't be read. Try another one."); e.status = 400; throw e; }
    file = { buffer: b };
  }
  return new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(crypto.randomBytes(12).toString("hex"), { metadata: { ...meta, type } });
    up.once("finish", () => resolve(up.id)).once("error", reject).end(file.buffer);
  });
}
// an imported activity file, kept exactly as it was uploaded
async function storeRaw(buffer, meta) {
  return new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(crypto.randomBytes(12).toString("hex"), { metadata: meta });
    up.once("finish", () => resolve(up.id)).once("error", reject).end(buffer);
  });
}
// sends a stored file as a download
async function download(res, id, name) {
  let oid; try { oid = new mongoose.Types.ObjectId(String(id)); } catch { return res.status(404).end(); }
  const doc = await mongoose.connection.db.collection("fitmedia.files").findOne({ _id: oid });
  if (!doc) return res.status(404).json({ success: false, message: "That file is gone." });
  res.set({ "Content-Type": "application/octet-stream", "Content-Length": String(doc.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `attachment; filename="${String(name || "activity").replace(/[^\w.\-]+/g, "_").slice(0, 100)}"` });
  bucket().openDownloadStream(oid).on("error", () => res.destroy()).pipe(res);
}
// the whole kept file, for reading an imported activity file again (at most 60 MB)
async function readRaw(id) {
  const parts = []; let n = 0;
  for await (const c of bucket().openDownloadStream(new mongoose.Types.ObjectId(String(id)))) { n += c.length; if (n > 60 * 1024 * 1024) throw new Error("too big"); parts.push(c); }
  return Buffer.concat(parts);
}
async function remove(id) { if (id) try { await bucket().delete(new mongoose.Types.ObjectId(String(id))); } catch { /* gone */ } }

// shows a picture inline; the caller decides who may see it
async function show(res, id, { cache = "private, max-age=3600" } = {}) {
  let oid; try { oid = new mongoose.Types.ObjectId(String(id)); } catch { return res.status(404).end(); }
  const doc = await mongoose.connection.db.collection("fitmedia.files").findOne({ _id: oid });
  if (!doc) return res.status(404).json({ success: false, message: "That picture is gone." });
  res.set({ "Content-Type": doc.metadata.type, "Content-Length": String(doc.length), "Cache-Control": cache, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "cross-origin" });
  bucket().openDownloadStream(oid).on("error", () => res.destroy()).pipe(res);
}
module.exports = { one, store, storeRaw, readRaw, download, remove, show, typeOf, strip };
