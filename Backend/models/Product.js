const mongoose = require("mongoose");

// A store product. Managed by the admin from the website (admin-store.html).
// Live stock quantity lives in the Stock collection (keyed by productId), not here.
const productSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true, unique: true, trim: true }, // stable slug, used in carts and orders
    name: { type: String, required: true, trim: true, maxlength: 80 },
    category: { type: String, required: true, trim: true, maxlength: 30 },
    price: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true, maxlength: 600, default: "" },
    icon: { type: String, trim: true, maxlength: 8, default: "" }, // emoji shown when there is no photo
    image: { type: String, default: "" }, // StoreImage id ("" = no photo)
    sizes: { type: [String], default: [] },
    colors: { type: [String], default: [] },
    active: { type: Boolean, default: true }, // false = hidden from the shop, can't be ordered
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Product", productSchema);
