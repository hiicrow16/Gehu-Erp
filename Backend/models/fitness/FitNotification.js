const mongoose = require("mongoose");
const TYPES = ["follow", "follow_request", "follow_accepted", "like", "comment", "challenge", "record", "activity", "announcement", "gear", "goal", "club", "event"];
const s = new mongoose.Schema(
  {
    to: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
    type: { type: String, enum: TYPES, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", default: null },
    ref: { type: mongoose.Schema.Types.ObjectId, default: null }, // the activity, challenge, ... it is about
    text: { type: String, maxlength: 300, default: "" },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);
s.index({ to: 1, createdAt: -1 });
s.index({ to: 1, read: 1 });
s.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 }); // kept for 6 months
s.statics.TYPES = TYPES;
module.exports = mongoose.model("FitNotification", s);
