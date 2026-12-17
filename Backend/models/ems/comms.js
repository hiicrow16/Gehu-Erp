// EMS Phase 5: announcements (scheduled, emergency), each member's notifications, and the log of every call to an
// outside service (Discord now, Google later). docs/ems.md
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const announcementSchema = new Schema({
  title: { type: String, trim: true, maxlength: 140, required: true },
  body: { type: String, trim: true, maxlength: 8000, required: true }, // plain text; pages escape it
  priority: { type: String, enum: ["normal", "important", "emergency"], default: "normal" },
  ranks: [{ type: ID, ref: "EmsRank" }], // empty = everyone
  department: { type: ID, ref: "EmsDepartment", default: null },
  publishAt: { type: Date, default: Date.now }, // in the future = scheduled
  expiresAt: { type: Date, default: null },
  pinned: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  notified: { type: Boolean, default: false }, // members were told (and Discord posted) once it went live
  discord: { messageId: { type: String, default: "" }, channel: { type: String, default: "" }, error: { type: String, default: "" } },
  createdBy: { type: ID, ref: "EmsUser" }, createdByName: String,
  editedBy: { type: ID, ref: "EmsUser", default: null }, editedAt: { type: Date, default: null },
}, { timestamps: true, collection: "emsAnnouncements" });
announcementSchema.index({ archived: 1, publishAt: -1 });
announcementSchema.index({ notified: 1, publishAt: 1 });
const Announcement = mongoose.models.EmsAnnouncement || mongoose.model("EmsAnnouncement", announcementSchema);

const readSchema = new Schema({ user: { type: ID, required: true }, ann: { type: ID, required: true }, at: { type: Date, default: Date.now } }, { collection: "emsAnnouncementReads" });
readSchema.index({ ann: 1, user: 1 }, { unique: true });
const AnnRead = mongoose.models.EmsAnnRead || mongoose.model("EmsAnnRead", readSchema);

const notificationSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  kind: { type: String, maxlength: 40, default: "info" }, // leave, promotion, discipline, training, sop, event, announcement, recruitment
  title: { type: String, maxlength: 160, required: true },
  body: { type: String, maxlength: 400, default: "" },
  link: { type: String, maxlength: 200, default: "" }, // a /ems/… path
  urgent: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
  at: { type: Date, default: Date.now },
}, { collection: "emsNotifications" });
notificationSchema.index({ user: 1, at: -1 });
notificationSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 86400 }); // kept 90 days
const Notification = mongoose.models.EmsNotification || mongoose.model("EmsNotification", notificationSchema);

const syncLogSchema = new Schema({
  service: { type: String, enum: ["discord", "google-sheets", "google-drive"], required: true },
  action: { type: String, maxlength: 60, required: true },
  ok: { type: Boolean, required: true },
  detail: { type: String, maxlength: 500, default: "" }, // never a token or secret
  by: { type: ID, ref: "EmsUser", default: null }, byName: { type: String, default: "" },
  at: { type: Date, default: Date.now },
}, { collection: "emsSyncLogs" });
syncLogSchema.index({ service: 1, at: -1 });
syncLogSchema.index({ at: 1 }, { expireAfterSeconds: 60 * 86400 });
const SyncLog = mongoose.models.EmsSyncLog || mongoose.model("EmsSyncLog", syncLogSchema);

module.exports = { Announcement, AnnRead, Notification, SyncLog };
