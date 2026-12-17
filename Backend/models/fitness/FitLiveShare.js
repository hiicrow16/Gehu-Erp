// A live-location link (Phase E). The person starts it themselves while recording; anyone with the link sees where
// they are until it ends: at the time they chose (at most 12 hours), when they stop it, or when they save or
// discard the recording. When it ends, the positions are wiped at once; the rest is deleted a day later.
const mongoose = require("mongoose");
const s = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  token: { type: String, required: true },               // the secret in the link (24 random bytes)
  sport: { type: String, default: "Run" },
  event: { type: mongoose.Schema.Types.ObjectId, ref: "FitEvent", default: null }, // also shown on this event's group map (Phase F), by choice
  expiresAt: { type: Date, required: true },
  endedAt: { type: Date, default: null },
  last: { type: new mongoose.Schema({ lat: Number, lng: Number, acc: Number, at: Date }, { _id: false }), default: null },
  trail: { type: [[Number]], default: [] },              // [lat, lng, seconds since it started], thinned out
  deleteAt: { type: Date, required: true },               // MongoDB removes the document after this
}, { timestamps: true });
s.index({ token: 1 }, { unique: true });
s.index({ owner: 1, endedAt: 1 });
s.index({ event: 1, endedAt: 1 });
s.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model("FitLiveShare", s);
