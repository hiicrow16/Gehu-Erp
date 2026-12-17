// Someone following a training plan (Phase D). The plans themselves are fixed templates in lib/fitness/training.js.
// A session counts as done when a real activity of the right sport on that day reaches 80% of it, or when the
// person ticks it themselves (`ticked`).
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  plan: { type: String, required: true },        // template id
  start: { type: String, required: true },       // first Monday, "YYYY-MM-DD" (India time)
  status: { type: String, enum: ["active", "finished", "stopped"], default: "active" },
  ticked: { type: [String], default: [] },       // session keys "w-d" the person marked done
  endedAt: { type: Date, default: null },
}, { timestamps: true });
s.index({ owner: 1, status: 1 });
module.exports = mongoose.model("FitTraining", s);
