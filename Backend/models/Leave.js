const mongoose = require("mongoose");

// A student's request to be away from classes for one or more days.
// Faculty or admin approve / reject it; the student can withdraw it while it is still pending.
const leaveSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    type: { type: String, enum: ["Medical", "Personal", "Family", "Event / Competition", "Other"], default: "Personal" },
    fromDate: { type: Date, required: true },
    toDate: { type: Date, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending", index: true },
    reviewNote: { type: String, trim: true, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
  },
  { timestamps: true }
);

leaveSchema.virtual("days").get(function () {
  if (!this.fromDate || !this.toDate) return 0;
  return Math.round((this.toDate - this.fromDate) / 86400000) + 1;
});
leaveSchema.set("toJSON", { virtuals: true });

module.exports = mongoose.model("Leave", leaveSchema);
