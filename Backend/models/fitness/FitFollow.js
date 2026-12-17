const mongoose = require("mongoose");
// follower -> followee. "pending" while a private account hasn't accepted yet.
const s = new mongoose.Schema(
  {
    follower: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
    followee: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
    status: { type: String, enum: ["accepted", "pending"], required: true },
  },
  { timestamps: true }
);
s.index({ follower: 1, followee: 1 }, { unique: true });
s.index({ followee: 1, status: 1 });
module.exports = mongoose.model("FitFollow", s);
