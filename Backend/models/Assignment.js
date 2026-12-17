const mongoose = require("mongoose");

const fileSchema = new mongoose.Schema(
  { id: { type: mongoose.Schema.Types.ObjectId, required: true }, name: String, size: Number, type: String },
  { _id: false }
);

const assignmentSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 5000 },
    // The deadline. Older assignments only stored a date (midnight UTC); they close at the end of that day, see deadline().
    dueDate: { type: Date, required: true },
    maxMarks: { type: Number, min: 1, max: 1000, default: 10 },
    allowLate: { type: Boolean, default: false }, // may students still hand in after the deadline (marked late)?
    allowResubmit: { type: Boolean, default: true }, // may students replace their work before the deadline?
    files: { type: [fileSchema], default: [] }, // brief, question paper, reference material
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
assignmentSchema.index({ course: 1, semester: 1, dueDate: 1 });
assignmentSchema.index({ subject: 1 });

// When the assignment really closes
assignmentSchema.statics.deadline = function (a) {
  const d = new Date(a.dueDate);
  // date-only (old form): end of that day in India
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0) return new Date(d.getTime() + (24 * 60 - 330) * 60e3 - 1000);
  return d;
};

module.exports = mongoose.model("Assignment", assignmentSchema);
