const express = require("express");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const router = express.Router();

const Admission = require("../models/Admission");
const Student = require("../models/Student");
const { protect, authorize } = require("../middleware/auth");
const { uploadDocuments, UPLOAD_ROOT } = require("../middleware/upload");
const { rateLimit } = require("../lib/rateLimit");

const staff = [protect, authorize("admin", "faculty")];
const VALID_STATUSES = ["Submitted", "Under Review", "Documents Required", "Approved", "Rejected"];

// Public endpoints: stop one visitor from flooding the database/disk, or brute-forcing tracking IDs
const submitLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 8, message: "Too many applications from this connection. Please try again in an hour." });
const trackLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, message: "Too many lookups. Please wait a few minutes and try again." });

const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max);
const validId = (id) => mongoose.isValidObjectId(id);
const unlinkAll = (files) => (files || []).forEach((f) => fs.unlink(f.path, () => {}));

// multer 1.x decodes uploaded file names as Latin-1, so "Resume – final.pdf" arrives as "Resume â final.pdf".
// If re-reading those bytes as UTF-8 gives clean text, that was the real name.
function fixFilename(name) {
  const s = String(name == null ? "" : name);
  if (!/[\u0080-ÿ]/.test(s)) return s; // plain ASCII, nothing to fix
  const fixed = Buffer.from(s, "latin1").toString("utf8");
  return fixed.includes("�") ? s : fixed;
}

function genTrackingId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `GEHU-ADM-${stamp}${rand}`;
}

// The browser-supplied MIME type is just a claim. Check the file's real first bytes.
function sniffType(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(12);
    const n = fs.readSync(fd, buf, 0, 12, 0);
    if (n < 12) return null;
    if (buf.slice(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
    if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
    return null;
  } catch (e) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (e) { /* ignore */ }
  }
}

// POST /api/admissions - PUBLIC. Submit a new application, with optional document uploads.
router.post("/", submitLimiter, (req, res) => {
  uploadDocuments(req, res, async (uploadErr) => {
    if (uploadErr) {
      unlinkAll(req.files);
      return res.status(400).json({ success: false, message: uploadErr.message || "Could not upload documents" });
    }
    try {
      // String() everything: a JSON/multipart field must never reach Mongo as an object
      const name = str(req.body.name, 100);
      const email = str(req.body.email, 120).toLowerCase();
      const phone = str(req.body.phone, 20);
      const course = str(req.body.course, 100);
      const message = str(req.body.message, 1000) || undefined;
      const campusIn = str(req.body.campus, 20);
      const campus = ["Dehradun", "Bhimtal", "Haldwani"].includes(campusIn) ? campusIn : undefined;

      const bad = (msg) => {
        // Uploaded files for a rejected submission shouldn't linger on disk
        unlinkAll(req.files);
        return res.status(400).json({ success: false, message: msg });
      };

      if (!name || !email || !phone || !course) return bad("name, email, phone and course are required");
      if (!/^\S+@\S+\.\S+$/.test(email)) return bad("Enter a valid email address");
      if (phone.replace(/\D/g, "").length < 10) return bad("Enter a valid phone number");

      // Verify each upload really is a PDF/JPG/PNG/WEBP, and record the verified type
      const files = req.files || [];
      const documents = [];
      for (const f of files) {
        const realType = sniffType(f.path);
        if (!realType) return bad("Only genuine PDF, JPG, PNG or WEBP files are allowed");
        documents.push({
          originalName: str(fixFilename(f.originalname), 200) || "document",
          storedName: f.filename,
          mimeType: realType,
          size: f.size,
        });
      }

      // trackingId collisions are astronomically unlikely, but retry once just in case
      let application;
      for (let attempt = 0; attempt < 2 && !application; attempt++) {
        try {
          application = await Admission.create({ trackingId: genTrackingId(), name, email, phone, course, campus, message, documents });
        } catch (err) {
          if (err.code !== 11000 || attempt === 1) throw err;
        }
      }

      res.status(201).json({
        success: true,
        trackingId: application.trackingId,
        message: "Application submitted. Save your tracking ID to check its status later.",
      });
    } catch (err) {
      console.error("Create admission failed:", err);
      unlinkAll(req.files);
      res.status(500).json({ success: false, message: "Could not submit application" });
    }
  });
});

// GET /api/admissions/track?trackingId=&email= - PUBLIC. Both fields required so a
// tracking ID alone (easy to guess the format of) can't be used to pull up someone else's application.
router.get("/track", trackLimiter, async (req, res) => {
  try {
    const trackingId = str(req.query.trackingId, 60);
    const email = str(req.query.email, 120).toLowerCase();
    if (!trackingId || !email) {
      return res.status(400).json({ success: false, message: "Tracking ID and email are required" });
    }

    const app = await Admission.findOne({ trackingId, email });
    if (!app) {
      // Same message whether the ID doesn't exist or the email doesn't match - no enumeration
      return res.status(404).json({ success: false, message: "No application found for that tracking ID and email" });
    }

    res.json({
      success: true,
      application: {
        trackingId: app.trackingId,
        name: app.name,
        course: app.course,
        campus: app.campus,
        status: app.status,
        reviewNotes: app.status === "Documents Required" ? app.reviewNotes : undefined,
        submittedAt: app.createdAt,
        updatedAt: app.updatedAt,
        documentsReceived: (app.documents || []).length,
      },
    });
  } catch (err) {
    console.error("Track admission failed:", err);
    res.status(500).json({ success: false, message: "Could not look up application" });
  }
});

// GET /api/admissions?status=&course=&q=  (admin, faculty)
router.get("/", ...staff, async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = str(req.query.status, 40);
    if (req.query.course) filter.course = str(req.query.course, 100);
    if (req.query.campus) filter.campus = str(req.query.campus, 20);
    if (req.query.q) {
      const q = str(req.query.q, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: new RegExp(q, "i") },
        { email: new RegExp(q, "i") },
        { phone: new RegExp(q, "i") },
        { trackingId: new RegExp(q, "i") },
      ];
    }
    const applications = await Admission.find(filter).sort({ createdAt: -1 }).limit(1000);
    res.json({ success: true, applications });
  } catch (err) {
    console.error("List admissions failed:", err);
    res.status(500).json({ success: false, message: "Could not load applications" });
  }
});

// GET /api/admissions/:id  (admin, faculty)
router.get("/:id", ...staff, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ success: false, message: "Application not found" });
  const app = await Admission.findById(req.params.id);
  if (!app) return res.status(404).json({ success: false, message: "Application not found" });
  res.json({ success: true, application: app });
});

// PATCH /api/admissions/:id  (admin, faculty) - update status and/or review notes
router.patch("/:id", ...staff, async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ success: false, message: "Application not found" });
    const { status, reviewNotes } = req.body || {};
    const update = { reviewedBy: req.user.id };
    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Invalid status" });
      update.status = status;
    }
    if (reviewNotes !== undefined) update.reviewNotes = str(reviewNotes, 1000);
    if (req.body.student !== undefined) { // "Create student account" in the admin panel links the two records
      if (req.user.role !== "admin") return res.status(403).json({ success: false, message: "Only an admin can link a student account" });
      if (!validId(req.body.student) || !(await Student.exists({ _id: req.body.student }))) return res.status(400).json({ success: false, message: "Student not found" });
      update.student = req.body.student;
    }

    const app = await Admission.findByIdAndUpdate(req.params.id, update, { returnDocument: "after", runValidators: true });
    if (!app) return res.status(404).json({ success: false, message: "Application not found" });
    res.json({ success: true, application: app });
  } catch (err) {
    console.error("Update admission failed:", err);
    res.status(500).json({ success: false, message: "Could not update application" });
  }
});

// GET /api/admissions/:id/documents/:docId  (admin, faculty) - stream one uploaded file securely
router.get("/:id/documents/:docId", ...staff, async (req, res) => {
  if (!validId(req.params.id) || !validId(req.params.docId)) {
    return res.status(404).json({ success: false, message: "Document not found" });
  }
  const app = await Admission.findById(req.params.id);
  if (!app) return res.status(404).json({ success: false, message: "Application not found" });
  const doc = app.documents.id(req.params.docId);
  if (!doc) return res.status(404).json({ success: false, message: "Document not found" });

  // path.basename + a separator check keeps this strictly inside the uploads folder
  const filePath = path.join(UPLOAD_ROOT, path.basename(doc.storedName));
  const stat = filePath.startsWith(UPLOAD_ROOT + path.sep) ? await fs.promises.stat(filePath).catch(() => null) : null;
  if (!stat || !stat.isFile()) {
    console.error(`Admission document missing on disk: ${filePath}`);
    return res.status(404).json({
      success: false,
      message: "This file is not on the server (it may have been uploaded to a different server or deleted)",
    });
  }

  // The original name is user-supplied: keep it out of the raw header (quotes, newlines or
  // non-ASCII characters in it would make Node throw and could inject headers).
  const shownName = fixFilename(doc.originalName) || "document";
  const asciiName = shownName.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "document";
  res.status(200);
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("Content-Length", stat.size);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(shownName)}`);

  // Streamed directly (no res.sendFile) so a failure is logged and answered, never silent
  const stream = fs.createReadStream(filePath);
  stream.on("error", (err) => {
    console.error("Admission document read failed:", err);
    if (!res.headersSent) res.status(500).json({ success: false, message: "Could not read the file" });
    else res.destroy();
  });
  stream.pipe(res);
});

// DELETE /api/admissions/:id  (admin) - also removes its uploaded files from disk
router.delete("/:id", protect, authorize("admin"), async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ success: false, message: "Application not found" });
  const app = await Admission.findByIdAndDelete(req.params.id);
  if (!app) return res.status(404).json({ success: false, message: "Application not found" });
  app.documents.forEach((d) => fs.unlink(path.join(UPLOAD_ROOT, path.basename(d.storedName)), () => {}));
  res.json({ success: true, message: "Application deleted" });
});

module.exports = router;