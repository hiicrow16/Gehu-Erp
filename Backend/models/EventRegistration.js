const mongoose = require("mongoose");

// A student's sign-up for an Event notice (routes/events.js). One per student per event.
const regSchema = new mongoose.Schema(
  {
    notice: { type: mongoose.Schema.Types.ObjectId, ref: "Notice", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    status: { type: String, enum: ["Registered", "Cancelled"], default: "Registered" },
    attended: { type: Boolean, default: false },
  },
  { timestamps: true }
);
regSchema.index({ notice: 1, student: 1 }, { unique: true });
regSchema.index({ student: 1, createdAt: -1 });

module.exports = mongoose.model("EventRegistration", regSchema);
