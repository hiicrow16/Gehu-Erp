const mongoose = require("mongoose");

// "Forgot password" and "Forgot Campus ID" requests from the sign-in page (routes/auth.js).
// There is no e-mail service, so the office checks each request and replies in person or by phone.
// The requester gets a code to check the status; they never learn whether the details matched an account.
const authHelpSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["password", "id"], required: true },
    code: { type: String, required: true, unique: true },
    campusId: { type: String, trim: true, maxlength: 60 },
    name: { type: String, trim: true, maxlength: 100 },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 20 },
    role: { type: String, enum: ["student", "faculty", "admin", ""], default: "" },
    message: { type: String, trim: true, maxlength: 500 },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // best match, shown only to admins
    status: { type: String, enum: ["Open", "Done", "Refused"], default: "Open" },
    note: { type: String, trim: true, maxlength: 500, default: "" }, // the office's reply, the requester sees it
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date, default: null },
    ip: { type: String, default: "" },
  },
  { timestamps: true }
);
authHelpSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("AuthHelp", authHelpSchema);
