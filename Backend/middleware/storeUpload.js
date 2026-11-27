const multer = require("multer");

// Product photos / QR codes: kept in memory, validated, then saved to MongoDB.
const MAX_BYTES = 2.5 * 1024 * 1024;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Only JPG, PNG or WEBP images are allowed."));
    }
    cb(null, true);
  },
}).single("image");

// Check the real file signature - the browser-declared type can be faked.
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

// Express middleware: sets req.image = { data, contentType } or answers with a clear JSON error.
function uploadImage(req, res, next) {
  parser(req, res, (err) => {
    if (err) {
      const message = err.code === "LIMIT_FILE_SIZE" ? "That image is too large (max 2.5 MB)." : err.message || "Upload failed.";
      return res.status(400).json({ success: false, message });
    }
    if (!req.file) return res.status(400).json({ success: false, message: "Choose an image to upload." });
    const type = sniff(req.file.buffer);
    if (!type) return res.status(400).json({ success: false, message: "That file isn't a valid JPG, PNG or WEBP image." });
    req.image = { data: req.file.buffer, contentType: type };
    next();
  });
}

module.exports = { uploadImage };
