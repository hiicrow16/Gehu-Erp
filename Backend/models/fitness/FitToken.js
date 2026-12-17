const mongoose = require("mongoose");
// One-time links sent by email (verify an address, reset a password). Only a hash is stored.
const s = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
    kind: { type: String, enum: ["verify", "reset"], required: true },
    hash: { type: String, required: true, unique: true },
    email: { type: String, default: "" },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
s.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
s.index({ user: 1, kind: 1 });
module.exports = mongoose.model("FitToken", s);
