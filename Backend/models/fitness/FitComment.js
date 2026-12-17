// A comment on an activity. The activity's owner and the writer can delete it; the admin can remove it.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  activity: { type: mongoose.Schema.Types.ObjectId, ref: "FitActivity", required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true }, // the activity's owner
  author: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  text: { type: String, required: true, trim: true, maxlength: 500 },
}, { timestamps: true });
s.index({ activity: 1, createdAt: 1 });
s.index({ author: 1 });
s.index({ createdAt: -1 });
module.exports = mongoose.model("FitComment", s);
