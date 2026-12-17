const mongoose = require("mongoose");

// A payment the accounts office received for one fee. Never deleted: a mistake is cancelled with a reason.
const METHODS = ["Cash", "UPI", "Card", "Bank transfer", "Cheque", "Demand draft"];

const paymentSchema = new mongoose.Schema(
  {
    fee: { type: mongoose.Schema.Types.ObjectId, ref: "Fee", required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    amount: { type: Number, required: true, min: 1, validate: Number.isInteger }, // paise
    method: { type: String, enum: METHODS, required: true },
    reference: { type: String, trim: true, maxlength: 80, default: "" }, // UPI/bank/cheque number
    paidAt: { type: Date, required: true },
    receiptNo: { type: String, required: true, unique: true },
    note: { type: String, maxlength: 300, default: "" },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    voided: { type: Boolean, default: false },
    voidReason: { type: String, maxlength: 300, default: "" },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    voidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
paymentSchema.index({ fee: 1 });
paymentSchema.index({ student: 1, paidAt: -1 });
paymentSchema.index({ paidAt: -1 });

paymentSchema.statics.METHODS = METHODS;
module.exports = mongoose.model("FeePayment", paymentSchema);
