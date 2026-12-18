// EMS Phase 2: departments, call-sign positions, duty sessions and shifts (docs/ems.md).
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

// a department / sub-unit (e.g. Find & Save Unit, Forensics). Divisions (Executive / Medical / Field) are rank-level.
const departmentSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  key: { type: String, required: true, unique: true }, // lower-case name, for uniqueness
  description: { type: String, default: "", maxlength: 400 },
  color: { type: String, default: "#38bdf8", match: /^#[0-9a-f]{6}$/i },
  head: { type: ID, ref: "EmsUser", default: null },
  parent: { type: ID, ref: "EmsDepartment", default: null }, // a sub-department sits under another
  supervisors: [{ type: ID, ref: "EmsUser" }],
  archived: { type: Boolean, default: false },
}, { timestamps: true, collection: "emsDepartments" });
const Department = mongoose.models.EmsDepartment || mongoose.model("EmsDepartment", departmentSchema);

// a numbered call-sign position on the roster (the roster sheet has 52: X-100 Director … EMT-245). A member holds at
// most one; an empty one is a vacancy.
const slotSchema = new Schema({
  callSign: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 16 },
  rank: { type: ID, ref: "EmsRank", required: true },
  section: { type: String, default: "", maxlength: 60 },
  order: { type: Number, default: 0 },
  member: { type: ID, ref: "EmsUser", default: null },
}, { timestamps: true, collection: "emsSlots" });
slotSchema.index({ member: 1 }, { unique: true, partialFilterExpression: { member: { $type: "objectId" } } });
const Slot = mongoose.models.EmsSlot || mongoose.model("EmsSlot", slotSchema);

// one stretch on duty. Only one open session per member (enforced by the index). Corrections keep the original
// times and who changed them; removed sessions stay, marked void, so hours can always be explained.
const dutySchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  start: { type: Date, required: true },
  end: { type: Date, default: null },
  open: { type: Boolean, default: true },
  source: { type: String, enum: ["clock", "added"], default: "clock" },
  via: { type: String, enum: ["web", "discord", "game", "added"], default: "web" }, // where PHMC duty was switched on
  autoClosed: { type: Boolean, default: false },
  endedBy: { type: ID, ref: "EmsUser", default: null }, // someone else clocked them out
  void: { type: Boolean, default: false },
  corrections: [{
    by: { type: ID, ref: "EmsUser" }, byName: String, at: { type: Date, default: Date.now }, reason: { type: String, maxlength: 300 },
    before: { start: Date, end: Date, void: Boolean }, after: { start: Date, end: Date, void: Boolean },
  }],
  note: { type: String, default: "", maxlength: 300 },
}, { timestamps: true, collection: "emsDutySessions" });
dutySchema.index({ user: 1 }, { unique: true, partialFilterExpression: { open: true } });
dutySchema.index({ user: 1, start: -1 });
dutySchema.index({ start: 1, end: 1 });
const Duty = mongoose.models.EmsDutySession || mongoose.model("EmsDutySession", dutySchema);

// a planned shift members can sign up for (or be put on)
const shiftSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 80 },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  capacity: { type: Number, default: 0, min: 0, max: 100 }, // 0 = no limit
  open: { type: Boolean, default: true }, // members may sign themselves up
  members: [{ type: ID, ref: "EmsUser" }],
  notes: { type: String, default: "", maxlength: 600 },
  type: { type: String, default: "standard", maxlength: 20 }, // a key from the shift types setting
  attendance: [{ _id: false, user: { type: ID, ref: "EmsUser" }, status: String, note: String, by: { type: ID, ref: "EmsUser" }, byName: String, at: Date }], // corrections only; the rest is worked out from duty
  createdBy: { type: ID, ref: "EmsUser" },
}, { timestamps: true, collection: "emsShifts" });
shiftSchema.index({ startsAt: 1 });
const Shift = mongoose.models.EmsShift || mongoose.model("EmsShift", shiftSchema);

module.exports = { Department, Slot, Duty, Shift };
