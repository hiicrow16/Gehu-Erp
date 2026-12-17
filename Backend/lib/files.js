// Files people upload to the portal (assignment briefs, student submissions), kept inside
// MongoDB with GridFS. Render's free disk is wiped on every restart, the database is not.
//
// Every file is checked twice: its extension must be on the list, and its first bytes must
// match that kind of file, so a renamed program can't pass as a PDF. Names on screen are the
// original ones; nothing about a file name is ever used as a path.

const crypto = require("crypto");
const mongoose = require("mongoose");
const multer = require("multer");

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB a file
const MAX_FILES = 5;

const PDF = (b) => b.slice(0, 5).toString("latin1") === "%PDF-";
const ZIP = (b) => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5 || b[2] === 7);
const OLE = (b) => b.slice(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
const JPG = (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const PNG = (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const TEXT = (b) => !b.slice(0, 4096).includes(0);

// extension -> [content type, check]
const KINDS = {
  pdf: ["application/pdf", PDF],
  doc: ["application/msword", OLE],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP],
  ppt: ["application/vnd.ms-powerpoint", OLE],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", ZIP],
  xls: ["application/vnd.ms-excel", OLE],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ZIP],
  zip: ["application/zip", ZIP],
  txt: ["text/plain; charset=utf-8", TEXT],
  jpg: ["image/jpeg", JPG],
  jpeg: ["image/jpeg", JPG],
  png: ["image/png", PNG],
};
const ALLOWED = Object.keys(KINDS);
const ALLOWED_TEXT = "PDF, Word, PowerPoint, Excel, ZIP, text, JPG or PNG";

class FileError extends Error {}

const ext = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1] || "";
// keep a readable original name for showing and downloading, without anything odd in it
const cleanName = (name) => String(name || "file").replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/\s+/g, " ").trim().slice(-120) || "file";

// multer keeps the upload in memory (at most 5 x 10 MB) until we've checked it
function receive(field) {
  const m = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: MAX_FILES, fields: 30, fieldSize: 20000 } }).array(field, MAX_FILES);
  return (req, res, next) => m(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === "LIMIT_FILE_SIZE" ? "Each file can be at most 10 MB."
      : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? `You can attach at most ${MAX_FILES} files.`
      : "The upload could not be read. Try again.";
    res.status(400).json({ success: false, message: msg });
  });
}

function check(file) {
  const e = ext(file.originalname), kind = KINDS[e];
  if (!kind) throw new FileError(`“${cleanName(file.originalname)}” isn't allowed. Use ${ALLOWED_TEXT}.`);
  if (!file.size) throw new FileError(`“${cleanName(file.originalname)}” is empty.`);
  if (!kind[1](file.buffer)) throw new FileError(`“${cleanName(file.originalname)}” doesn't look like a real .${e} file.`);
  return kind[0];
}

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "files" });

// Checks every file first, then stores them all. Returns [{ id, name, size, type }].
async function store(files, meta) {
  const list = files || [];
  const types = list.map(check);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i], name = cleanName(f.originalname);
    const id = await new Promise((resolve, reject) => {
      const up = bucket().openUploadStream(crypto.randomBytes(12).toString("hex"), { metadata: { ...meta, name, type: types[i] } });
      up.once("finish", () => resolve(up.id)).once("error", reject).end(f.buffer);
    });
    out.push({ id, name, size: f.size, type: types[i] });
  }
  return out;
}

async function remove(ids) {
  for (const id of ids || []) {
    try { await bucket().delete(new mongoose.Types.ObjectId(String(id))); } catch (e) { /* already gone */ }
  }
}

// Streams a stored file as a download. The caller has already checked who may have it.
async function send(res, id, name) {
  const oid = new mongoose.Types.ObjectId(String(id));
  const doc = await mongoose.connection.db.collection("files.files").findOne({ _id: oid });
  if (!doc) return res.status(404).json({ success: false, message: "That file is no longer available." });
  const n = cleanName(name || (doc.metadata && doc.metadata.name));
  res.set({
    "Content-Type": (doc.metadata && doc.metadata.type) || "application/octet-stream",
    "Content-Length": String(doc.length),
    "Content-Disposition": `attachment; filename="${n.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(n)}`,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox",
  });
  bucket().openDownloadStream(oid).on("error", () => res.destroy()).pipe(res);
}

module.exports = { receive, store, remove, send, FileError, ALLOWED, ALLOWED_TEXT, MAX_BYTES, MAX_FILES };
