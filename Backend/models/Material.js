const mongoose = require("mongoose");

// Course material a teacher shares with a class: notes, slides, lab manuals, question banks or a link
// (routes/materials.js). Course and semester are copied from the subject so a class finds it quickly.
const fileSchema = new mongoose.Schema(
  { id: { type: mongoose.Schema.Types.ObjectId, required: true }, name: String, size: Number, type: String },
  { _id: false }
);

const materialSchema = new mongoose.Schema(
  {
    subject: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    semester: { type: Number, required: true, min: 1, max: 12 },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    unit: { type: String, trim: true, maxlength: 40, default: "" }, // like "Unit 2"; materials are grouped by it
    kind: { type: String, enum: ["Notes", "Slides", "Lab manual", "Question bank", "Reference", "Video link", "Other"], default: "Notes" },
    files: { type: [fileSchema], default: [] },
    link: { type: String, trim: true, maxlength: 500, default: "" }, // an https link instead of, or as well as, files
    pinned: { type: Boolean, default: false },
    downloads: { type: Number, default: 0 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    byName: { type: String, default: "" },
  },
  { timestamps: true }
);
materialSchema.index({ course: 1, semester: 1, subject: 1, createdAt: -1 });

module.exports = mongoose.model("Material", materialSchema);
