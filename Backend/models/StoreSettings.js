const mongoose = require("mongoose");

// One document (key "main") holding store-wide settings.
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    notice: { type: String, trim: true, maxlength: 200, default: "" }, // banner shown on the store page
    upiId: { type: String, trim: true, maxlength: 60, default: "" },
    upiQr: { type: String, default: "" }, // StoreImage id
    studentDiscount: {
      enabled: { type: Boolean, default: true },
      percent: { type: Number, min: 0, max: 100, default: 5 },
      maxDiscount: { type: Number, min: 0, default: 500 },
    },
    // one-time "copy the built-in catalog into the database" markers
    productsSeeded: { type: Boolean, default: false },
    couponsSeeded: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("StoreSettings", settingsSchema);
