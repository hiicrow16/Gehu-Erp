const mongoose = require("mongoose");

const noticeSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true },
    audience: {
      type: String,
      enum: ["all", "student", "faculty", "public"],
      default: "all",
    },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // what kind of item it is (the student dashboard groups them), and the day an event or holiday falls on
    category: { type: String, enum: ["Circular", "News", "Event", "Holiday"], default: "Circular" },
    eventDate: { type: Date, default: null },
    // sign-ups for an Event (routes/events.js); regCount is kept in step so the capacity can't be overrun
    regOpen: { type: Boolean, default: false },
    regCapacity: { type: Number, default: 0, min: 0 }, // 0 = no limit
    regCloses: { type: Date, default: null }, // sign-ups close at the end of this day (UTC); default: the day before the event
    regCount: { type: Number, default: 0, min: 0 },
    venue: { type: String, trim: true, maxlength: 120, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Notice", noticeSchema);
