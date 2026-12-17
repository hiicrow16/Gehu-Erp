const mongoose = require("mongoose");

const fileSchema = new mongoose.Schema(
  { id: { type: mongoose.Schema.Types.ObjectId, required: true }, name: String, size: Number, type: String },
  { _id: false }
);

const STATUSES = ["Submitted", "Under Review", "Evaluated", "Resubmission Required"];

// One student's work for one assignment. Records made before file uploads existed
// have no files and no status: they mean "marked as done" and count as Submitted.
const submissionSchema = new mongoose.Schema(
  {
    assignment: { type: mongoose.Schema.Types.ObjectId, ref: "Assignment", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    files: { type: [fileSchema], default: [] },
    comment: { type: String, trim: true, maxlength: 1000 },
    submittedAt: { type: Date },
    late: { type: Boolean, default: false },
    status: { type: String, enum: STATUSES, default: "Submitted" },
    marks: { type: Number, min: 0 },
    feedback: { type: String, trim: true, maxlength: 2000 }, // only this student and staff see it
    evaluatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    evaluatedAt: { type: Date },
    // earlier hand-ins that were replaced (the old files are deleted, the names are kept)
    history: [{ _id: false, at: Date, files: [String], comment: String, late: Boolean }],
  },
  { timestamps: true }
);

submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ student: 1 });

submissionSchema.statics.STATUSES = STATUSES;
module.exports = mongoose.model("Submission", submissionSchema);
