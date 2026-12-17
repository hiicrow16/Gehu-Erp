const mongoose = require("mongoose");

// A student's application to a drive. One per student per drive.
const appSchema = new mongoose.Schema(
  {
    drive: { type: mongoose.Schema.Types.ObjectId, ref: "Drive", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    status: { type: String, enum: ["Applied", "Shortlisted", "Selected", "Not selected", "Withdrawn"], default: "Applied" },
    resume: { id: mongoose.Schema.Types.ObjectId, name: String, size: Number, type: { type: String } },
    note: { type: String, maxlength: 500, default: "" }, // the office's message to the student
    attendanceAtApply: { type: Number, default: null },
  },
  { timestamps: true }
);
appSchema.index({ drive: 1, student: 1 }, { unique: true });
appSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model("Application", appSchema);
