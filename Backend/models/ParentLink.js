const mongoose = require("mongoose");

// A read-only link a student makes for a parent or guardian. Only a SHA-256 hash of the secret is kept,
// so the link can't be read back from the database; the student sees it once when it is made.
const parentLinkSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    label: { type: String, trim: true, maxlength: 40 },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    views: { type: Number, default: 0 },
    lastSeenAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("ParentLink", parentLinkSchema);
