// A member's answer to an event.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: "FitEvent", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  answer: { type: String, enum: ["going", "maybe"], required: true },
}, { timestamps: true });
s.index({ event: 1, user: 1 }, { unique: true });
s.index({ user: 1 });
module.exports = mongoose.model("FitRsvp", s);
