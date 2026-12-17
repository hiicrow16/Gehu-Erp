const mongoose = require("mongoose");

// Rules the admin office can change from the admin panel (lib/settings.js). One document per group.
const schema = new mongoose.Schema(
  {
    group: { type: String, required: true, unique: true },
    values: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("PortalSetting", schema);
