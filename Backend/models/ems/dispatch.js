// EMS dispatch (master plan Phase 6): emergency calls from the website or from a registered FiveM server,
// the units attached to them, and a timeline of everything that happened.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const STATUSES = ["Pending", "Assigned", "Closed", "Cancelled"];
const UNIT = ["Assigned", "En route", "On scene", "Transporting", "At hospital", "Cleared"];

const callSchema = new Schema({
  number: { type: Number, required: true, unique: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  type: { type: String, default: "Medical", maxlength: 40 },
  priority: { type: Number, min: 1, max: 4, default: 2 }, // 1 = life-threatening
  location: { type: String, default: "", maxlength: 160 },
  postal: { type: String, default: "", maxlength: 12 },
  coords: { type: { _id: false, x: Number, y: Number, z: Number }, default: null },
  details: { type: String, default: "", maxlength: 2000 },
  caller: { type: String, default: "", maxlength: 80 },
  source: { type: String, enum: ["web", "fivem"], default: "web" },
  server: { type: String, default: "" }, // FiveM server key
  externalId: { type: String, default: "" }, // the game's own id, so a retried request doesn't make two calls
  status: { type: String, enum: STATUSES, default: "Pending", index: true },
  units: [{ _id: false, user: { type: ID, ref: "EmsUser" }, name: String, callSign: String, status: { type: String, enum: UNIT, default: "Assigned" }, at: Date }],
  timeline: [{ _id: false, at: { type: Date, default: Date.now }, by: { type: ID, ref: "EmsUser", default: null }, byName: String, text: String }],
  outcome: { type: String, default: "", maxlength: 500 },
  createdBy: { type: ID, ref: "EmsUser", default: null },
  closedAt: { type: Date, default: null },
}, { timestamps: true, collection: "emsCalls" });
callSchema.index({ server: 1, externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $gt: "" } } });
const Call = mongoose.models.EmsCall || mongoose.model("EmsCall", callSchema);

require("../../lib/ems/registry").add(Call);
module.exports = { Call, STATUSES, UNIT };
