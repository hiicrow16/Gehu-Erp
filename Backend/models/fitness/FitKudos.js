// One person's kudos on one activity (at most one each).
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  activity: { type: mongoose.Schema.Types.ObjectId, ref: "FitActivity", required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true }, // the activity's owner
  from: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
}, { timestamps: true });
s.index({ activity: 1, from: 1 }, { unique: true });
s.index({ from: 1 });
module.exports = mongoose.model("FitKudos", s);
