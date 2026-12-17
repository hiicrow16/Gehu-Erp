const mongoose = require("mongoose");

// A student waiting for a book whose copies are all out. When a copy comes back the oldest
// waiting hold becomes Ready and that copy is kept for the student for a few days.
const holdSchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    status: { type: String, enum: ["Waiting", "Ready", "Collected", "Cancelled", "Expired"], default: "Waiting" },
    readyUntil: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
holdSchema.index({ book: 1, status: 1, createdAt: 1 });
holdSchema.index({ student: 1, status: 1 });

module.exports = mongoose.model("Hold", holdSchema);
