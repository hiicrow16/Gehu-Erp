const mongoose = require("mongoose");

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    type: { type: String, enum: ["percent", "flat"], required: true },
    value: { type: Number, required: true, min: 1 },
    maxDiscount: { type: Number, min: 0, default: 0 }, // percent coupons only; 0 = no cap
    minSubtotal: { type: Number, min: 0, default: 0 },
    oncePerCustomer: { type: Boolean, default: false },
    maxUses: { type: Number, min: 0, default: 0 }, // 0 = unlimited
    expires: { type: String, default: "" }, // "YYYY-MM-DD" or ""
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Coupon", couponSchema);
