// Who is in which club, and their role. "pending" is a join request to an approval club.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  club: { type: mongoose.Schema.Types.ObjectId, ref: "FitClub", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  role: { type: String, enum: ["owner", "admin", "member"], default: "member" },
  status: { type: String, enum: ["active", "pending"], default: "active" },
}, { timestamps: true });
s.index({ club: 1, user: 1 }, { unique: true });
s.index({ user: 1, status: 1 });
s.index({ club: 1, status: 1, role: 1 });
module.exports = mongoose.model("FitClubMember", s);
