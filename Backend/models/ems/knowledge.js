// EMS Phase 3: the SOP library (versions with draft → published → archived, acknowledgements) and the Field
// Training Program (trainee files, FTO checklist, evaluations, exams, sign-off). docs/ems.md
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

// one block of SOP text. Only plain text is stored; pages escape it when they show it.
const blockSchema = new Schema({ t: { type: String, enum: ["p", "li", "h3", "table"], required: true }, text: { type: String, maxlength: 8000 }, lead: { type: String, maxlength: 200 }, rows: [[String]] }, { _id: false });
const sectionSchema = new Schema({
  key: { type: String, required: true }, // stable within a version ("s19", "about-the-department")
  number: { type: String, default: "", maxlength: 6 },
  title: { type: String, required: true, maxlength: 160 },
  part: { type: String, default: "", maxlength: 120 },
  category: { type: String, default: "", maxlength: 60 },
  blocks: [blockSchema],
  hash: { type: String, default: "" }, // to show what changed between versions
}, { _id: false });
const sopSchema = new Schema({
  version: { type: String, required: true, trim: true, maxlength: 20 }, // "5.0"
  title: { type: String, default: "Standard Operating Procedures", maxlength: 120 },
  status: { type: String, enum: ["draft", "published", "archived"], default: "draft" },
  effective: { type: String, default: "", maxlength: 60 },
  changes: { type: String, default: "", maxlength: 2000 }, // what's new, shown when members acknowledge
  requiresAck: { type: Boolean, default: true },
  sections: [sectionSchema],
  source: { file: String, importedAt: Date, basedOn: { type: ID, ref: "EmsSop", default: null } },
  createdBy: { type: ID, ref: "EmsUser" }, publishedBy: { type: ID, ref: "EmsUser", default: null }, publishedAt: { type: Date, default: null },
}, { timestamps: true, collection: "emsSops" });
sopSchema.index({ status: 1 }, { unique: true, partialFilterExpression: { status: "published" }, name: "one_published" });
const Sop = mongoose.models.EmsSop || mongoose.model("EmsSop", sopSchema);

const ackSchema = new Schema({ user: { type: ID, ref: "EmsUser", required: true }, sop: { type: ID, ref: "EmsSop", required: true }, at: { type: Date, default: Date.now } }, { collection: "emsSopAcks" });
ackSchema.index({ sop: 1, user: 1 }, { unique: true });
const SopAck = mongoose.models.EmsSopAck || mongoose.model("EmsSopAck", ackSchema);

// a trainee's file in the Field Training Program
const trainingSchema = new Schema({
  trainee: { type: ID, ref: "EmsUser", required: true },
  fto: { type: ID, ref: "EmsUser", default: null },
  status: { type: String, enum: ["In Training", "Ready for Sign-off", "Passed", "Not Passed", "Withdrawn"], default: "In Training" },
  checklist: [{ _id: false, key: String, label: String, done: { type: Boolean, default: false }, by: { type: ID, ref: "EmsUser", default: null }, byName: String, at: Date, note: { type: String, maxlength: 300 } }],
  written: { result: { type: String, enum: ["", "pass", "fail"], default: "" }, score: { type: Number, min: 0, max: 100, default: null }, by: { type: ID, ref: "EmsUser" }, byName: String, at: Date, note: String },
  practical: { result: { type: String, enum: ["", "pass", "fail"], default: "" }, by: { type: ID, ref: "EmsUser" }, byName: String, at: Date, note: String },
  evaluations: [{
    fto: { type: ID, ref: "EmsUser" }, ftoName: String, at: { type: Date, default: Date.now },
    criteria: [{ _id: false, key: String, label: String, meets: Boolean, note: { type: String, maxlength: 300 } }],
    recommendation: { type: String, enum: ["signoff", "continue", "review"] }, comments: { type: String, maxlength: 2000 },
  }],
  history: [{ _id: false, at: { type: Date, default: Date.now }, by: { type: ID, ref: "EmsUser" }, byName: String, text: { type: String, maxlength: 400 } }],
  decidedBy: { type: ID, ref: "EmsUser", default: null }, decidedAt: { type: Date, default: null }, decisionNote: { type: String, default: "", maxlength: 600 },
  startedAt: { type: Date, default: Date.now },
}, { timestamps: true, collection: "emsTrainings" });
trainingSchema.index({ trainee: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["In Training", "Ready for Sign-off"] } } });
trainingSchema.index({ fto: 1, status: 1 });
const Training = mongoose.models.EmsTraining || mongoose.model("EmsTraining", trainingSchema);

// what the FTP sheet and SOP Appendix B use (changeable in Training settings)
const FTP_CHECKLIST = ["UI / Orientation", "SOP", "Patient Assessment", "Medical Procedures", "Trauma / Injury", "CPR / AED", "Radio / Dispatch", "10-80 / Emergency Calls", "Hospital / MDT", "Incident Report", "Field Scenario"];
const FTO_CRITERIA = ["Scene safety awareness", "Patient assessment accuracy", "Treatment within scope of practice", "Radio communication", "Professionalism with patients", "Documentation quality"];
module.exports = { Sop, SopAck, Training, FTP_CHECKLIST, FTO_CRITERIA };
