const mongoose = require("mongoose");

// A student's semester marks in one subject: internal assessment + end-semester exam.
// attempt 1 is the regular exam; 2, 3 ... are back-paper (re-)exams. When the exam office publishes a
// subject, the grade, points, credits and maximum marks are frozen here, so later changes to Settings or
// the subject don't change a result that is already out.
const semesterMarkSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
    semester: { type: Number, min: 1, max: 12 },
    attempt: { type: Number, min: 1, max: 10, default: 1 },
    internal: { type: Number, min: 0 },
    external: { type: Number, min: 0 },
    absent: { type: Boolean, default: false }, // absent from the end-semester exam
    published: { type: Boolean, default: false },
    publishedAt: Date,
    // frozen at publishing
    internalMax: Number, externalMax: Number, credits: Number,
    total: Number, percent: Number, grade: String, points: Number,
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
semesterMarkSchema.index({ student: 1, subject: 1, attempt: 1 }, { unique: true });
semesterMarkSchema.index({ subject: 1, attempt: 1 });

module.exports = mongoose.model("SemesterMark", semesterMarkSchema);
