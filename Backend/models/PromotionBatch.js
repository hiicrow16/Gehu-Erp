const mongoose = require("mongoose");

// One "move up a semester" run, kept so the last one can be undone.
const promotionBatchSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    from: { type: Number, required: true },
    to: { type: Number, required: true },
    students: [{ type: mongoose.Schema.Types.ObjectId, ref: "Student" }],
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    undoneAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("PromotionBatch", promotionBatchSchema);
