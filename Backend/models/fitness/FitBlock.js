const mongoose = require("mongoose");
const s = new mongoose.Schema(
  {
    blocker: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
    blocked: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  },
  { timestamps: true }
);
s.index({ blocker: 1, blocked: 1 }, { unique: true });
s.index({ blocked: 1 });
module.exports = mongoose.model("FitBlock", s);
