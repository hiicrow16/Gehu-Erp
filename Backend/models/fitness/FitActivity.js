// One recorded (GPS) or hand-entered activity in Hiicrow Fitness. All totals are worked out on the server.
const mongoose = require("mongoose");
const SPORTS = require("./FitUser").SPORTS;
const fitActivitySchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "FitUser", required: true },
  clientId: { type: String, default: null },  // the phone's id for this recording, so a retried upload isn't saved twice
  sport: { type: String, enum: SPORTS, required: true },
  title: { type: String, required: true, maxlength: 80 },
  description: { type: String, default: "", maxlength: 1000 },
  visibility: { type: String, enum: ["public", "followers", "private"], default: "followers" },
  hideEnds: { type: Boolean, default: true },
  source: { type: String, enum: ["gps", "manual", "import"], required: true },
  original: { type: new mongoose.Schema({ id: mongoose.Schema.Types.ObjectId, name: String, format: String, size: Number, hash: String }, { _id: false }), default: undefined }, // the imported file, kept unchanged
  // merge and split never delete: the activities they came from are kept, hidden, so "Undo" can bring them back
  archived: { type: Boolean, default: false },
  replacedBy: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
  madeFrom: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
  madeBy: { type: String, enum: ["merge", "split"], default: undefined },
  startedAt: { type: Date, required: true },
  elapsedSec: { type: Number, default: 0 },
  movingSec: { type: Number, default: 0 },
  distanceM: { type: Number, default: 0 },
  elevGainM: { type: Number, default: null },
  elevLossM: { type: Number, default: null },
  elevSource: { type: String, default: null },   // "terrain", "gps", "manual" or null
  elevProfile: { type: mongoose.Schema.Types.Mixed, default: null }, // [[metres along, height]]
  avgSpeed: { type: Number, default: 0 },         // m/s over moving time
  maxSpeed: { type: Number, default: 0 },
  gaps: { type: Number, default: 0 },             // times the GPS stopped for over 2 minutes
  track: { type: mongoose.Schema.Types.Mixed, default: null }, // segments of [lat, lng, t, alt]
  bbox: [Number],
  route: { type: mongoose.Schema.Types.ObjectId, ref: "FitRoute", default: null },
  gear: { type: mongoose.Schema.Types.ObjectId, ref: "FitGear", default: null }, // shoes or bike used (Phase D)
  event: { type: mongoose.Schema.Types.ObjectId, ref: "FitEvent", default: null }, // a club event it was part of (Phase F)
  // quality rules (Phase H, lib/fitness/quality.js): numbers that don't fit the sport. Flagged ones are left out of
  // records, the heatmap and popular routes; "cleared" means a site admin looked and said it's fine.
  quality: { type: new mongoose.Schema({ flagged: Boolean, issues: [String], cleared: Boolean, checkedAt: Date }, { _id: false }), default: undefined },
  photos: [{ _id: false, id: mongoose.Schema.Types.ObjectId, at: Date }], // GridFS "fitmedia", at most 6
  kudosCount: { type: Number, default: 0 },
  commentCount: { type: Number, default: 0 },
  bests: { type: mongoose.Schema.Types.Mixed, default: undefined }, // GPS only: { "5000": seconds, ... } fastest stretch of each distance
  prs: [String],
  // heart rate, power and cadence from an imported file (Phase C): { t, hr, watts, cad, cadUnit }, null when the file had none.
  // Not loaded unless asked for (.select("+streams")): it can be large.
  streams: { type: mongoose.Schema.Types.Mixed, default: undefined, select: false },
  sensors: { type: mongoose.Schema.Types.Mixed, default: undefined }, // their averages and tops, for lists and the activity page                                                    // distances where this was a personal best when it was saved
}, { timestamps: true });
fitActivitySchema.index({ owner: 1, startedAt: -1 });
fitActivitySchema.index({ "photos.at": -1 });
fitActivitySchema.index({ owner: 1, "original.hash": 1 });
fitActivitySchema.index({ madeFrom: 1 });
fitActivitySchema.index({ gear: 1 }, { partialFilterExpression: { gear: { $type: "objectId" } } });
fitActivitySchema.index({ event: 1 }, { partialFilterExpression: { event: { $type: "objectId" } } });
fitActivitySchema.index({ owner: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });
fitActivitySchema.index({ "quality.flagged": 1 }, { partialFilterExpression: { "quality.flagged": true } });
fitActivitySchema.pre("save", function () {
  if (this.isNew || ["sport", "distanceM", "movingSec", "maxSpeed", "avgSpeed", "quality"].some((k) => this.isModified(k))) require("../../lib/fitness/quality").apply(this);
});
module.exports = mongoose.model("FitActivity", fitActivitySchema);
