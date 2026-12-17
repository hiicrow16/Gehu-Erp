// A planned route (drawn on the map) in Hiicrow Fitness.
const mongoose = require("mongoose");
const fitRouteSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  name: { type: String, required: true, maxlength: 80 },
  description: { type: String, default: "", maxlength: 1000 },
  sport: { type: String, enum: ["Run", "Walk", "Hike", "Ride"], default: "Run" },
  visibility: { type: String, enum: ["public", "private"], default: "private" },
  waypoints: { type: [[Number]], default: [] }, // the points the person clicked
  path: { type: [[Number]], default: [] },      // the line: the same points, or following roads
  snapped: { type: Boolean, default: false },
  source: { type: String, enum: ["planned", "import"], default: "planned" }, // drawn here, or from a GPX/TCX/FIT file (Phase G)
  distanceM: { type: Number, default: 0 },
  elevGainM: { type: Number, default: null },
  elevSource: { type: String, default: null },
  elevProfile: { type: mongoose.Schema.Types.Mixed, default: null },
  bbox: [Number],
  start: { type: { type: String, enum: ["Point"], default: "Point" }, coordinates: [Number] }, // [lng, lat], for "near me"
}, { timestamps: true });
fitRouteSchema.index({ owner: 1, createdAt: -1 });
fitRouteSchema.index({ start: "2dsphere" });
module.exports = mongoose.model("FitRoute", fitRouteSchema);
