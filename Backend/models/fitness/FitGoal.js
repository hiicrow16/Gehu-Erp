// A training goal (Phase D): a target for every week, month or year. Progress is worked out from real activities
// each time; `lastHit` remembers the last period it was reached in, so the "goal reached" note is sent once.
const mongoose = require("mongoose");
const SPORTS = require("./FitUser").SPORTS;
const s = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  period: { type: String, enum: ["week", "month", "year"], required: true },
  metric: { type: String, enum: ["distance", "time", "count", "elevation"], required: true },
  sport: { type: String, enum: [...SPORTS, null], default: null }, // null: every sport
  target: { type: Number, required: true, min: 1 },                // metres, seconds, activities or metres climbed
  lastHit: { type: String, default: null },                        // e.g. "2026-12-14" (the period's first day)
}, { timestamps: true });
s.index({ owner: 1 });
module.exports = mongoose.model("FitGoal", s);
