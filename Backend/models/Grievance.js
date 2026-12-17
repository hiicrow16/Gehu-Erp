const mongoose = require("mongoose");

// A student's grievance and its conversation (routes/grievances.js has every rule).
//   Open -> In Progress -> Resolved -> Closed   (a student may reopen a resolved case once, within 7 days)
const fileSchema = new mongoose.Schema({ id: mongoose.Schema.Types.ObjectId, name: String, size: Number, type: String }, { _id: false });

const messageSchema = new mongoose.Schema(
  {
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    role: { type: String, enum: ["student", "faculty", "admin", "system"] },
    name: { type: String, maxlength: 120 },
    text: { type: String, maxlength: 3000 },
    files: [fileSchema],
    internal: { type: Boolean, default: false }, // a note between staff; the student never sees it
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const CATEGORIES = ["Academic", "Examination", "Attendance", "Faculty", "Fees", "Hostel", "Infrastructure", "Library", "Transport", "Ragging or harassment", "Other"];
const STATUSES = ["Open", "In Progress", "Resolved", "Closed"];
const PRIORITIES = ["Low", "Normal", "High", "Urgent"];

const grievanceSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    category: { type: String, enum: CATEGORIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    files: [fileSchema],
    anonymous: { type: Boolean, default: false }, // name hidden from teachers, never from the admin office
    priority: { type: String, enum: PRIORITIES, default: "Normal" },
    status: { type: String, enum: STATUSES, default: "Open" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    messages: [messageSchema],
    resolution: { type: String, maxlength: 3000, default: "" },
    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    reopened: { type: Number, default: 0 },
    withdrawn: { type: Boolean, default: false },
    rating: { type: Number, min: 1, max: 5, default: null },
    feedback: { type: String, maxlength: 1000, default: "" },
    lastActivityAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
grievanceSchema.index({ user: 1, createdAt: -1 });
grievanceSchema.index({ status: 1, lastActivityAt: -1 });
grievanceSchema.index({ assignedTo: 1, status: 1 });

grievanceSchema.statics.CATEGORIES = CATEGORIES;
grievanceSchema.statics.STATUSES = STATUSES;
grievanceSchema.statics.PRIORITIES = PRIORITIES;

module.exports = mongoose.model("Grievance", grievanceSchema);
