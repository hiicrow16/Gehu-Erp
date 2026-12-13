const mongoose = require("mongoose");

// One document (key "main") with facts shown on the public website that the admin can change.
const siteInfoSchema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    // "Important dates" on the homepage. date "" = to be announced
    admissionDates: {
      type: [{ _id: false, name: { type: String, required: true, trim: true, maxlength: 60 }, date: { type: String, default: "" } }],
      default: undefined,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SiteInfo", siteInfoSchema);
