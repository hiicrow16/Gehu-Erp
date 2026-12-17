// Shoes, bikes and other kit in Hiicrow Fitness (Phase D). The distance on it is never stored: it's what the owner
// said was already on it (startM) plus the real activities that use it, added up when asked.
const mongoose = require("mongoose");
const SPORTS = require("./FitUser").SPORTS;
const s = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  kind: { type: String, enum: ["shoes", "bike", "other"], required: true },
  name: { type: String, required: true, maxlength: 60 },
  brand: { type: String, default: "", maxlength: 40 },
  model: { type: String, default: "", maxlength: 40 },
  defaultFor: { type: [{ type: String, enum: SPORTS }], default: [] }, // new activities of these sports get this gear
  startM: { type: Number, default: 0, min: 0, max: 1e8 },             // distance already on it when added
  alertM: { type: Number, default: null, min: 1000, max: 1e8 },       // remind me at this distance (e.g. shoes at 700 km)
  alerted: { type: Boolean, default: false },
  retired: { type: Boolean, default: false },
  notes: { type: String, default: "", maxlength: 300 },
}, { timestamps: true });
s.index({ owner: 1, retired: 1 });
module.exports = mongoose.model("FitGear", s);
