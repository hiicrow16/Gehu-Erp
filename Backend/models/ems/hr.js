// EMS Phase 4: recruitment applications, leave (SOP §20), promotions (§41, Appendix F), private discipline with
// appeals (§11, §37) and the calendar (meetings, training sessions). docs/ems.md
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;
const note = new Schema({ by: { type: ID, ref: "EmsUser" }, byName: String, at: { type: Date, default: Date.now }, text: { type: String, maxlength: 1000 } }, { _id: false });

// someone applying to join, from the public form. No account exists until command accepts the application.
const applicationSchema = new Schema({
  ref: { type: String, required: true, unique: true }, // APP-0001
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  username: { type: String, trim: true, lowercase: true, maxlength: 30, default: "" }, // the account name they'd like
  discordName: { type: String, trim: true, maxlength: 40, default: "" },
  discordId: { type: String, trim: true, maxlength: 22, default: "" },
  age: { type: Number, min: 0, max: 120, default: null },
  timezone: { type: String, trim: true, maxlength: 60, default: "" },
  availability: { type: String, trim: true, maxlength: 300, default: "" },
  experience: { type: String, trim: true, maxlength: 2000, default: "" },
  motivation: { type: String, trim: true, maxlength: 2000, default: "" },
  answers: { type: [Schema.Types.Mixed], default: [] }, // the application test: [{ section, type, question, answer, right?, rightAnswer? }] (lib/ems/apptest.js)
  score: { type: Schema.Types.Mixed, default: null }, // { right, total } for choice questions with a right answer
  status: { type: String, enum: ["New", "Reviewing", "Interview", "Accepted", "Rejected", "Withdrawn"], default: "New" },
  notes: [note], // private to recruiters
  reviewer: { type: ID, ref: "EmsUser", default: null },
  decidedBy: { type: ID, ref: "EmsUser", default: null }, decidedAt: { type: Date, default: null }, decisionNote: { type: String, maxlength: 600, default: "" },
  member: { type: ID, ref: "EmsUser", default: null }, // the account made on acceptance
  ipHash: { type: String, default: "" },
  statusKey: { type: String, default: "", select: false }, // the applicant's private status-page link (no account); never sent to staff
  discordVerified: { type: Boolean, default: false }, // discordId/discordName came from signing in with Discord
  told: [{ _id: false, at: Date, what: String, ok: Boolean, error: String }], // Discord messages sent to the applicant
}, { timestamps: true, collection: "emsApplications" });
applicationSchema.index({ status: 1, createdAt: -1 });
const Application = mongoose.models.EmsApplication || mongoose.model("EmsApplication", applicationSchema);

// leave of absence. Days are hospital-timezone dates ("2026-12-20"), both ends included.
const leaveSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  from: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  to: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  days: { type: Number, required: true },
  reason: { type: String, trim: true, maxlength: 600, required: true },
  status: { type: String, enum: ["Pending", "Approved", "Denied", "Cancelled", "Ended"], default: "Pending" },
  decidedBy: { type: ID, ref: "EmsUser", default: null }, decidedAt: { type: Date, default: null }, decisionNote: { type: String, maxlength: 600, default: "" },
  applied: { type: Boolean, default: false }, // the member's status was set to On Leave because of this leave
}, { timestamps: true, collection: "emsLeaves" });
leaveSchema.index({ user: 1, from: -1 });
leaveSchema.index({ status: 1, from: 1 });
const Leave = mongoose.models.EmsLeave || mongoose.model("EmsLeave", leaveSchema);

// a promotion recommendation. Only an approver changes the rank, never the system.
const promotionSchema = new Schema({
  member: { type: ID, ref: "EmsUser", required: true },
  fromRank: { type: ID, ref: "EmsRank", required: true }, toRank: { type: ID, ref: "EmsRank", required: true },
  reason: { type: String, trim: true, maxlength: 2000, required: true },
  scorecard: [{ _id: false, key: String, label: String, score: { type: Number, min: 1, max: 5 } }],
  checks: { type: Schema.Types.Mixed, default: {} }, // facts when recommended: days in rank, strikes, training, hours
  recommendedBy: { type: ID, ref: "EmsUser", required: true }, recommendedByName: String,
  status: { type: String, enum: ["Pending", "Approved", "Denied", "Withdrawn"], default: "Pending" },
  decidedBy: { type: ID, ref: "EmsUser", default: null }, decidedAt: { type: Date, default: null }, decisionNote: { type: String, maxlength: 600, default: "" },
}, { timestamps: true, collection: "emsPromotions" });
promotionSchema.index({ member: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });
const Promotion = mongoose.models.EmsPromotion || mongoose.model("EmsPromotion", promotionSchema);

// discipline is private: the member, those with hr.discipline and the Director see it
const KINDS = ["Verbal warning", "Written warning", "Strike", "Suspension", "Demotion", "Removal"];
const disciplineSchema = new Schema({
  member: { type: ID, ref: "EmsUser", required: true },
  kind: { type: String, enum: KINDS, required: true },
  points: { type: Number, default: 0, min: 0, max: 3 }, // strike points (§11)
  reason: { type: String, trim: true, maxlength: 2000, required: true },
  incidentAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  issuedBy: { type: ID, ref: "EmsUser", required: true }, issuedByName: String,
  status: { type: String, enum: ["Active", "Expired", "Overturned"], default: "Active" },
  appeal: {
    text: { type: String, maxlength: 3000 }, at: Date,
    status: { type: String, enum: ["", "Pending", "Upheld", "Overturned"], default: "" },
    decidedBy: { type: ID, ref: "EmsUser" }, decidedByName: String, decidedAt: Date, note: { type: String, maxlength: 1000 },
  },
}, { timestamps: true, collection: "emsDiscipline" });
disciplineSchema.index({ member: 1, createdAt: -1 });
const Discipline = mongoose.models.EmsDiscipline || mongoose.model("EmsDiscipline", disciplineSchema);

// calendar: meetings, training sessions, events
const eventSchema = new Schema({
  title: { type: String, trim: true, maxlength: 120, required: true },
  kind: { type: String, enum: ["Meeting", "Training", "Event", "Interview", "Other"], default: "Meeting" },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  location: { type: String, trim: true, maxlength: 120, default: "" },
  description: { type: String, trim: true, maxlength: 3000, default: "" },
  ranks: [{ type: ID, ref: "EmsRank" }], // empty = everyone
  department: { type: ID, ref: "EmsDepartment", default: null },
  required: { type: Boolean, default: false },
  rsvps: [{ _id: false, user: { type: ID, ref: "EmsUser" }, answer: { type: String, enum: ["yes", "no", "maybe"] }, at: Date }],
  attended: [{ type: ID, ref: "EmsUser" }],
  cancelled: { type: Boolean, default: false },
  createdBy: { type: ID, ref: "EmsUser" },
}, { timestamps: true, collection: "emsEvents" });
eventSchema.index({ startsAt: 1 });
const Event = mongoose.models.EmsEvent || mongoose.model("EmsEvent", eventSchema);

// interview slots: recruiters open times, applicants in Interview book one from their status page
const interviewSchema = new Schema({
  startsAt: { type: Date, required: true }, minutes: { type: Number, min: 10, max: 180, default: 30 },
  location: { type: String, trim: true, maxlength: 120, default: "" },
  interviewer: { type: ID, ref: "EmsUser", required: true }, interviewerName: String,
  application: { type: ID, ref: "EmsApplication", default: null }, bookedAt: { type: Date, default: null },
  event: { type: ID, ref: "EmsEvent", default: null },
}, { timestamps: true, collection: "emsInterviews" });
interviewSchema.index({ startsAt: 1 });
const Interview = mongoose.models.EmsInterview || mongoose.model("EmsInterview", interviewSchema);

// citizens asking for a medical certificate (clearance, fitness, ...) from the public website
const medRequestSchema = new Schema({
  ref: { type: String, required: true, unique: true }, // MED-0001
  name: { type: String, required: true, trim: true, maxlength: 80 }, // character name, printed on the certificate
  discordName: { type: String, trim: true, maxlength: 40, default: "" }, phone: { type: String, trim: true, maxlength: 30, default: "" },
  kind: { type: String, required: true, maxlength: 60 }, purpose: { type: String, trim: true, maxlength: 600, default: "" },
  status: { type: String, enum: ["New", "Scheduled", "Issued", "Declined", "Cancelled"], default: "New" },
  appointment: { type: String, trim: true, maxlength: 200, default: "" }, // when/where, written by staff
  handledBy: { type: ID, ref: "EmsUser", default: null }, handledByName: String, note: { type: String, maxlength: 600, default: "" },
  certificate: { type: ID, ref: "EmsCertificate", default: null }, certCode: { type: String, default: "" },
  statusKey: { type: String, default: "", select: false }, ipHash: { type: String, default: "" },
}, { timestamps: true, collection: "emsMedRequests" });
medRequestSchema.index({ status: 1, createdAt: -1 });
const MedRequest = mongoose.models.EmsMedRequest || mongoose.model("EmsMedRequest", medRequestSchema);

// weekly pay from verified duty hours x rank rate; a draft until approved; nothing pays out by itself
const payRunSchema = new Schema({
  weekStart: { type: String, required: true, unique: true }, // YYYY-MM-DD (local week start)
  lines: [{ _id: false, user: { type: ID, ref: "EmsUser" }, name: String, emsId: String, rank: String, citizenIds: [String], hours: Number, rate: Number, amount: Number, adjust: { type: Number, default: 0 }, note: String }],
  total: { type: Number, default: 0 },
  status: { type: String, enum: ["Draft", "Approved", "Paid"], default: "Draft" },
  createdByName: String, approvedBy: { type: ID, ref: "EmsUser", default: null }, approvedByName: String, approvedAt: Date, paidByName: String, paidAt: Date,
}, { timestamps: true, collection: "emsPayRuns" });
const PayRun = mongoose.models.EmsPayRun || mongoose.model("EmsPayRun", payRunSchema);

require("../../lib/ems/registry").add(Interview, MedRequest, PayRun);
module.exports = { Application, Leave, Promotion, Discipline, Event, Interview, MedRequest, PayRun, KINDS };
