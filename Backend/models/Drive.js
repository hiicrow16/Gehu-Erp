const mongoose = require("mongoose");

// A placement or internship drive (routes/placement.js). Empty course/semester lists mean "everyone".
const driveSchema = new mongoose.Schema(
  {
    company: { type: String, required: true, trim: true, maxlength: 120 },
    role: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, enum: ["Full-time", "Internship"], default: "Full-time" },
    package: { type: String, trim: true, maxlength: 60, default: "" }, // as the company states it, like "₹4.5 LPA" or "₹20,000 a month"
    location: { type: String, trim: true, maxlength: 120, default: "" },
    description: { type: String, trim: true, maxlength: 4000, default: "" },
    courses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
    semesters: [{ type: Number, min: 1, max: 12 }],
    minAttendance: { type: Number, min: 0, max: 100, default: 0 },
    deadline: { type: Date, required: true }, // applications close at the end of this day (UTC)
    driveDate: { type: Date, default: null },
    closed: { type: Boolean, default: false }, // closed early by the office
    resultsOut: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
driveSchema.index({ deadline: -1 });

module.exports = mongoose.model("Drive", driveSchema);
