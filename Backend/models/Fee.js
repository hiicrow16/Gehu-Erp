const mongoose = require("mongoose");

// One amount a student owes (routes/fees.js has every rule). Money is kept in whole paise.
// What is still due = amount - waived - (payments that weren't cancelled).
const CATEGORIES = ["Tuition", "Examination", "Hostel", "Transport", "Library", "Fine", "Other"];

const feeSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 1, max: 1e10, validate: Number.isInteger }, // paise
    paid: { type: Number, default: 0, min: 0 }, // paise, kept in step with FeePayment
    waived: { type: Number, default: 0, min: 0 }, // paise
    waiveReason: { type: String, maxlength: 300, default: "" },
    dueDate: { type: Date, required: true },
    semester: { type: Number, min: 1, max: 12 },
    note: { type: String, maxlength: 500, default: "" },
    batch: { type: String, default: "" }, // fees billed together share this id
    cancelled: { type: Boolean, default: false },
    cancelReason: { type: String, maxlength: 300, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
feeSchema.index({ student: 1, dueDate: 1 });
feeSchema.index({ batch: 1 });

feeSchema.statics.CATEGORIES = CATEGORIES;
feeSchema.methods.due = function () { return this.cancelled ? 0 : Math.max(0, this.amount - this.waived - this.paid); };
feeSchema.methods.state = function (now = new Date()) {
  if (this.cancelled) return "Cancelled";
  const due = this.due();
  if (due === 0) return this.paid === 0 && this.waived > 0 ? "Waived" : "Paid";
  if (now > new Date(this.dueDate.getTime() + 864e5 - 1)) return "Overdue"; // due all of the due day
  return this.paid > 0 ? "Partly paid" : "Unpaid";
};

module.exports = mongoose.model("Fee", feeSchema);
