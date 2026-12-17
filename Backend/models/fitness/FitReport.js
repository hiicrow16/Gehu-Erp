const mongoose = require("mongoose");
// Something a member reported, for the admin (admin dashboard → Hiicrow Fitness → Reports).
const s = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", default: null }, // null once the reporter deletes their account
    targetType: { type: String, enum: ["user", "activity", "comment", "route", "club", "event"], required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
    targetUser: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", default: null },
    reason: { type: String, enum: ["spam", "harassment", "inappropriate", "fake", "impersonation", "other"], required: true },
    details: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: ["open", "resolved", "dismissed"], default: "open" },
    resolution: { type: String, maxlength: 500, default: "" },
  },
  { timestamps: true }
);
s.index({ status: 1, createdAt: -1 });
s.index({ reporter: 1, targetType: 1, targetId: 1, status: 1 });
module.exports = mongoose.model("FitReport", s);
