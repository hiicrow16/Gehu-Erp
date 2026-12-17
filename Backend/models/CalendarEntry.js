const mongoose = require("mongoose");

// One entry of the academic calendar: a holiday, an exam period, an event, or anything else with dates.
// Dates are whole days (stored as midnight UTC); endDate is the last day, inclusive. When noClasses is set,
// no attendance can be marked on those days and the dashboards show the day as off.
const calendarEntrySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    kind: { type: String, enum: ["Holiday", "Exam period", "Event", "Other"], default: "Holiday" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    noClasses: { type: Boolean, default: true },
    note: { type: String, trim: true, maxlength: 300 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
calendarEntrySchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model("CalendarEntry", calendarEntrySchema);
