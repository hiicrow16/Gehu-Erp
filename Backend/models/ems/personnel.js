// EMS personnel extras (master plan Phase 3): awards and commendations, performance reviews.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const awardSchema = new Schema({
  member: { type: ID, ref: "EmsUser", required: true, index: true },
  kind: { type: String, enum: ["Award", "Commendation"], default: "Commendation" },
  title: { type: String, required: true, trim: true, maxlength: 80 },
  reason: { type: String, default: "", maxlength: 1000 },
  by: { type: ID, ref: "EmsUser" }, byName: String,
  at: { type: Date, default: Date.now },
}, { collection: "emsAwards", versionKey: false });
const Award = mongoose.models.EmsAward || mongoose.model("EmsAward", awardSchema);

const reviewSchema = new Schema({
  member: { type: ID, ref: "EmsUser", required: true, index: true },
  period: { type: String, required: true, trim: true, maxlength: 40 }, // "Dec 2026", "Q4 2026"
  scores: [{ _id: false, label: String, score: { type: Number, min: 1, max: 5 } }],
  overall: { type: Number, min: 1, max: 5 },
  strengths: { type: String, default: "", maxlength: 1500 },
  improve: { type: String, default: "", maxlength: 1500 },
  by: { type: ID, ref: "EmsUser" }, byName: String,
  acknowledgedAt: { type: Date, default: null },
  at: { type: Date, default: Date.now },
}, { collection: "emsReviews", versionKey: false });
const Review = mongoose.models.EmsReview || mongoose.model("EmsReview", reviewSchema);

require("../../lib/ems/registry").add(Award, Review);
module.exports = { Award, Review };
