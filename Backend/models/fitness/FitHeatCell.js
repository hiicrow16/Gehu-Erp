// The heatmap (Phase G): how many public activities (n) by how many people (u) passed through each small grid cell.
// Built in generations (g): a new build is written beside the old one, then switched to, so the map is never empty.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  g: { type: Number, required: true },  // build generation
  s: { type: String, required: true },  // "all", "Run", "Ride" or "Walk" (walks, hikes and treks)
  i: { type: Number, required: true },  // floor(lat / CELL)
  j: { type: Number, required: true },  // floor(lng / CELL)
  n: { type: Number, required: true },
  u: { type: Number, required: true },
}, { versionKey: false });
s.index({ g: 1, s: 1, i: 1, j: 1 });
module.exports = mongoose.model("FitHeatCell", s);
