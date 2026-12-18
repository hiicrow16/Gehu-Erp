// EMS patient records (MDT) and certificates (master plan Phase 7). Role-play characters, not real people: the
// pages say so. Every opening of a patient record is written to the audit log.
const mongoose = require("mongoose");
const crypto = require("crypto");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const patientSchema = new Schema({
  number: { type: Number, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  citizenId: { type: String, trim: true, maxlength: 40, default: "" }, // the character's in-game ID
  dob: { type: String, default: "", maxlength: 10 }, // YYYY-MM-DD (in-character)
  sex: { type: String, default: "", maxlength: 20 },
  phone: { type: String, default: "", maxlength: 30 },
  bloodType: { type: String, default: "", maxlength: 4 },
  allergies: { type: String, default: "", maxlength: 500 },
  conditions: { type: String, default: "", maxlength: 1000 },
  medications: { type: String, default: "", maxlength: 1000 },
  emergencyContact: { type: String, default: "", maxlength: 120 },
  flags: [{ type: String, maxlength: 30 }], // "DNR", "Violent", "Frequent caller" …
  notes: { type: String, default: "", maxlength: 2000 },
  archived: { type: Boolean, default: false },
  createdBy: { type: ID, ref: "EmsUser" }, createdByName: String,
}, { timestamps: true, collection: "emsPatients" });
patientSchema.index({ name: "text", citizenId: "text" });
patientSchema.index({ citizenId: 1 });
const Patient = mongoose.models.EmsPatient || mongoose.model("EmsPatient", patientSchema);

const encounterSchema = new Schema({
  patient: { type: ID, ref: "EmsPatient", required: true, index: true },
  at: { type: Date, default: Date.now },
  kind: { type: String, enum: ["Treatment", "Transport", "Hospital visit", "Follow-up", "Note"], default: "Treatment" },
  summary: { type: String, required: true, maxlength: 2000 },
  call: { type: ID, ref: "EmsCall", default: null },
  report: { type: ID, ref: "EmsReport", default: null },
  by: { type: ID, ref: "EmsUser" }, byName: String,
}, { collection: "emsEncounters", versionKey: false });
const Encounter = mongoose.models.EmsEncounter || mongoose.model("EmsEncounter", encounterSchema);

// verification codes: 12 characters without look-alikes (no 0/O, 1/I/L), shown as XXXX-XXXX-XXXX
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => { const b = crypto.randomBytes(12); let s = ""; for (const x of b) s += ALPHA[x % ALPHA.length]; return s; };
const certSchema = new Schema({
  code: { type: String, required: true, unique: true, default: newCode },
  member: { type: ID, ref: "EmsUser", required: function () { return !this.citizen; }, index: true }, memberName: String, memberEmsId: String,
  citizen: { type: Boolean, default: false }, // issued to a citizen (not a member): a medical clearance or fitness certificate
  title: { type: String, required: true, trim: true, maxlength: 100 },
  kind: { type: String, enum: ["Course", "Certification", "Specialisation", "Award", "Medical", "Other"], default: "Certification" },
  details: { type: String, default: "", maxlength: 500 },
  issuedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: null },
  issuedBy: { type: ID, ref: "EmsUser", default: null }, issuedByName: { type: String, default: "EMS Command" },
  source: { type: new Schema({ type: { type: String }, id: String }, { _id: false }), default: null }, // e.g. { type: "course", id }
  revoked: { type: Boolean, default: false }, revokedAt: Date, revokedReason: String, revokedByName: String,
  expiryWarned: { type: Boolean, default: false },
}, { timestamps: true, collection: "emsCertificates" });
const Certificate = mongoose.models.EmsCertificate || mongoose.model("EmsCertificate", certSchema);

require("../../lib/ems/registry").add(Patient, Encounter, Certificate);
module.exports = { Patient, Encounter, Certificate, newCode };
