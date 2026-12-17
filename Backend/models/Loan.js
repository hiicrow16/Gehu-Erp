const mongoose = require("mongoose");

// One copy of a book lent to a student. A late return bills a "Fine" fee in the Fees module.
const loanSchema = new mongoose.Schema(
  {
    book: { type: mongoose.Schema.Types.ObjectId, ref: "Book", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date, required: true },
    returnedAt: { type: Date, default: null },
    renewals: { type: Number, default: 0 },
    lost: { type: Boolean, default: false },
    fineDays: { type: Number, default: 0 },
    fee: { type: mongoose.Schema.Types.ObjectId, ref: "Fee", default: null }, // the fine or lost-book charge
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
loanSchema.index({ student: 1, returnedAt: 1 });
loanSchema.index({ book: 1, returnedAt: 1 });
loanSchema.index({ returnedAt: 1, dueAt: 1 });

module.exports = mongoose.model("Loan", loanSchema);
