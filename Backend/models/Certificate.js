const mongoose = require("mongoose");

// A certificate a student asked for (routes/certificates.js). The student's details are copied in
// when it is approved, so the certificate keeps saying what it said on the day it was issued.
const TYPES = {
  bonafide: { name: "Bonafide certificate", prefix: "BON" },
  noc: { name: "No objection certificate", prefix: "NOC" },
  character: { name: "Character certificate", prefix: "CHR" },
  enrolment: { name: "Enrolment letter", prefix: "ENR" },
};

const certSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    type: { type: String, enum: Object.keys(TYPES), required: true },
    purpose: { type: String, required: true, trim: true, maxlength: 200 },
    addressedTo: { type: String, trim: true, maxlength: 200, default: "" },
    status: { type: String, enum: ["Pending", "Approved", "Rejected", "Cancelled", "Revoked"], default: "Pending" },
    code: { type: String, unique: true, sparse: true }, // set on approval, e.g. BON-2026-7KQ4M9XT
    note: { type: String, maxlength: 500, default: "" }, // the office's reason or remark
    snapshot: {
      name: String, studentId: String, course: String, semester: Number, department: String, admissionYear: Number,
    },
    issuedAt: { type: Date, default: null },
    validUntil: { type: Date, default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
certSchema.index({ student: 1, createdAt: -1 });
certSchema.index({ status: 1, createdAt: 1 });
certSchema.statics.TYPES = TYPES;

module.exports = mongoose.model("Certificate", certSchema);
