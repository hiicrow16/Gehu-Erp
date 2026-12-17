const mongoose = require("mongoose");

// A title in the library and how many copies it has (routes/library.js has every rule).
// "out" counts copies on loan and is only changed by issue/return/lost, atomically.
const bookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    authors: { type: String, trim: true, maxlength: 200, default: "" },
    isbn: { type: String, trim: true, maxlength: 20, default: "" }, // digits (and X) only, or empty
    publisher: { type: String, trim: true, maxlength: 120, default: "" },
    year: { type: Number, min: 1500, max: 2100 },
    category: { type: String, trim: true, maxlength: 60, default: "General" },
    shelf: { type: String, trim: true, maxlength: 40, default: "" }, // where it is kept, like "CS-3-B"
    copies: { type: Number, required: true, min: 0, max: 1000, validate: Number.isInteger },
    out: { type: Number, default: 0, min: 0 },
    price: { type: Number, min: 0, default: 0 }, // paise, used as the default charge for a lost copy
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
bookSchema.index({ title: "text", authors: "text", category: "text", isbn: "text" });
bookSchema.index({ isbn: 1 });
bookSchema.index({ category: 1, title: 1 });

module.exports = mongoose.model("Book", bookSchema);
