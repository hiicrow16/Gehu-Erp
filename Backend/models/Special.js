const mongoose = require("mongoose");
const { Schema } = mongoose;

// Private experiences (see docs/special/README.md). Everything personal is stored here, never in the code.
const EXPERIENCES = ["proposal", "birthday", "surprise", "memories"];

const linkSchema = new Schema({
  experience: { type: String, enum: EXPERIENCES, required: true },
  note: { type: String, default: "", maxlength: 80 },
  tokenHash: { type: String, required: true, unique: true }, // SHA-256: what a visitor's token is checked against
  tokenEnc: { type: String, required: true },                // AES-256-GCM: only so the admin can copy the link again
  durationMs: { type: Number, default: null },               // what was chosen; null = exact date or never
  expiresAt: { type: Date, default: null },                  // null = never (the admin has to choose that)
  maxVisits: { type: Number, default: null },                // null = no limit, 1 = single use
  visits: { type: Number, default: 0 },
  lastVisitAt: Date,
  revokedAt: { type: Date, default: null },
  replacedBy: { type: Schema.Types.ObjectId, default: null },
  createdBy: String,
}, { timestamps: true });

// A browser that has been let in. Refreshing uses this instead of another visit.
const sessionSchema = new Schema({
  link: { type: Schema.Types.ObjectId, required: true },
  experience: { type: String, required: true },
  cookieHash: { type: String, required: true, index: true },
  keyHash: { type: String, required: true }, // random value the browser made, so a lost reply can be retried
  active: { type: Boolean, default: false }, // true once the visit has been counted
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
sessionSchema.index({ link: 1, keyHash: 1 }, { unique: true });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Usage history: what happened and on what kind of device. No IP addresses.
const visitSchema = new Schema({
  link: { type: Schema.Types.ObjectId, required: true, index: true },
  experience: String,
  result: String, // opened | expired | revoked | used-up
  device: String,
  at: { type: Date, default: Date.now, index: true },
}, { versionKey: false });

const contentSchema = new Schema({
  key: { type: String, required: true, unique: true }, // an experience, or "settings"
  data: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, minimize: false });

const mediaSchema = new Schema({
  kind: { type: String, enum: ["photo", "music"], required: true },
  name: { type: String, maxlength: 120 },
  contentType: { type: String, required: true },
  size: Number,
  data: { type: Buffer, required: true },
}, { timestamps: true });

const adminSessionSchema = new Schema({
  user: { type: Schema.Types.ObjectId, required: true },
  cookieHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
adminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const logSchema = new Schema({
  who: String, action: String, detail: String, ip: String,
  at: { type: Date, default: Date.now, index: true },
}, { versionKey: false });

module.exports = {
  EXPERIENCES,
  Link: mongoose.model("SpecialLink", linkSchema),
  Session: mongoose.model("SpecialSession", sessionSchema),
  Visit: mongoose.model("SpecialVisit", visitSchema),
  Content: mongoose.model("SpecialContent", contentSchema),
  Media: mongoose.model("SpecialMedia", mediaSchema),
  AdminSession: mongoose.model("SpecialAdminSession", adminSessionSchema),
  Log: mongoose.model("SpecialLog", logSchema),
};
