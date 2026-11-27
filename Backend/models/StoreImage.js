const mongoose = require("mongoose");

// Product photos and the UPI QR code are kept in the database (not on disk) because
// hosts like Render wipe the filesystem on every deploy. Served publicly by
// GET /api/store/images/:id. Each upload gets a new id, so browsers can cache forever.
const storeImageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
    kind: { type: String, enum: ["product", "qr"], default: "product" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("StoreImage", storeImageSchema);
