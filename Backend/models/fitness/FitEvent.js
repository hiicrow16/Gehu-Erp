// A club event (Phase F): a run, ride or walk at a set time and place. Members answer going or maybe.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  club: { type: mongoose.Schema.Types.ObjectId, ref: "FitClub", required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, default: "", maxlength: 1500 },
  sport: { type: String, default: "Run" },
  startAt: { type: Date, required: true },
  durationMin: { type: Number, default: 90, min: 15, max: 720 },
  meet: { type: new mongoose.Schema({ lat: Number, lng: Number, label: String }, { _id: false }), default: null },
  route: { type: mongoose.Schema.Types.ObjectId, ref: "FitRoute", default: null },
  capacity: { type: Number, default: 0, min: 0, max: 1000 }, // 0: no limit
  goingCount: { type: Number, default: 0 },
  maybeCount: { type: Number, default: 0 },
  status: { type: String, enum: ["scheduled", "cancelled", "removed"], default: "scheduled" },
  reason: { type: String, default: "" },               // why it was cancelled or removed
}, { timestamps: true });
s.index({ club: 1, startAt: 1 });
s.index({ status: 1, startAt: 1 });
module.exports = mongoose.model("FitEvent", s);
