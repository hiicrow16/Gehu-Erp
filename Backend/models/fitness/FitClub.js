// A club (Phase F): a group of people with events. "open" clubs let anyone join; "approval" clubs need an admin's OK.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  slug: { type: String, required: true },             // for the address: /fitness/club/<slug>
  description: { type: String, default: "", maxlength: 1000 },
  sport: { type: String, default: "Any" },            // one of FitUser.SPORTS, or "Any"
  city: { type: String, default: "", maxlength: 60 },
  privacy: { type: String, enum: ["open", "approval"], default: "open" },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  memberCount: { type: Number, default: 1 },
  status: { type: String, enum: ["active", "removed"], default: "active" }, // removed by the site admins
  removedReason: { type: String, default: "" },
}, { timestamps: true });
s.index({ slug: 1 }, { unique: true });
s.index({ status: 1, memberCount: -1 });
module.exports = mongoose.model("FitClub", s);
