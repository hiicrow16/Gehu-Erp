// EMS Command reports (the SOP v5.0 Appendix C–J forms) and the fleet / equipment register.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const ASSET_STATUSES = ["In Service", "Maintenance", "Out of Service", "Retired"];
const assetSchema = new Schema({
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20, match: /^[A-Z0-9][A-Z0-9 _-]{0,19}$/ }, // unit / asset ID, e.g. AMB-01
  kind: { type: String, enum: ["Vehicle", "Equipment"], required: true },
  type: { type: String, trim: true, maxlength: 40, default: "" }, // Ambulance, Air ambulance, Defibrillator …
  name: { type: String, trim: true, maxlength: 80, default: "" },
  plate: { type: String, trim: true, maxlength: 16, default: "" },
  department: { type: ID, ref: "EmsDepartment", default: null },
  assignedTo: { type: ID, ref: "EmsUser", default: null },
  status: { type: String, enum: ASSET_STATUSES, default: "In Service" },
  statusNote: { type: String, maxlength: 300, default: "" },
  notes: { type: String, maxlength: 1000, default: "" },
  lastInspection: { at: Date, ok: Boolean, report: { type: ID, ref: "EmsReport" }, byName: String },
  lastAudit: { at: Date, result: String, report: { type: ID, ref: "EmsReport" }, byName: String },
  history: [{ _id: false, at: { type: Date, default: Date.now }, byName: String, from: String, to: String, note: String }],
  createdBy: { type: ID, ref: "EmsUser" },
}, { timestamps: true, collection: "emsAssets" });
assetSchema.index({ code: 1 }, { unique: true });
assetSchema.index({ kind: 1, status: 1 });
const Asset = mongoose.models.EmsAsset || mongoose.model("EmsAsset", assetSchema);

const REPORT_STATUSES = ["Draft", "Submitted", "Returned", "Approved"];
const reportSchema = new Schema({
  ref: { type: String, required: true, unique: true }, // PCR-000012
  form: { type: String, required: true }, // key in lib/ems/forms.js
  title: { type: String, trim: true, maxlength: 140, default: "" },
  data: { type: Schema.Types.Mixed, default: {} },
  incidentAt: { type: Date, default: null },
  asset: { type: ID, ref: "EmsAsset", default: null },
  status: { type: String, enum: REPORT_STATUSES, default: "Draft" },
  author: { type: ID, ref: "EmsUser", required: true }, authorName: String,
  submittedAt: { type: Date, default: null },
  reviewedBy: { type: ID, ref: "EmsUser", default: null }, reviewedByName: String, reviewedAt: { type: Date, default: null }, reviewNote: { type: String, maxlength: 1000, default: "" },
  // after submission a report is never edited: corrections are dated, signed addenda (SOP §29, Appendix E)
  addenda: [{ _id: false, at: { type: Date, default: Date.now }, by: { type: ID, ref: "EmsUser" }, byName: String, text: { type: String, maxlength: 2000 } }],
}, { timestamps: true, collection: "emsReports", minimize: false });
reportSchema.index({ author: 1, createdAt: -1 });
reportSchema.index({ status: 1, form: 1, createdAt: -1 });
reportSchema.index({ asset: 1, createdAt: -1 });
const Report = mongoose.models.EmsReport || mongoose.model("EmsReport", reportSchema);

module.exports = { Asset, Report, ASSET_STATUSES, REPORT_STATUSES };
