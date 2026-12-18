// PHMC public website: newsroom articles, bulletin notices, public enquiries, the city activity feed and the
// profile changes staff ask to show publicly. Public pages only ever see fields picked out in routes/ems/website.js.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const articleSchema = new Schema({
  slug: { type: String, required: true, unique: true, match: /^[a-z0-9-]{3,80}$/ },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  category: { type: String, default: "Department update", maxlength: 40 },
  summary: { type: String, default: "", maxlength: 300 },
  body: { type: String, default: "", maxlength: 20000 },
  cover: { type: ID, default: null }, // GridFS file (kind "web", public)
  // Draft → (Pending approval) → Published (shown once publishAt has passed) → Archived
  status: { type: String, enum: ["Draft", "Pending", "Published", "Archived"], default: "Draft", index: true },
  publishAt: { type: Date, default: null }, publishedByName: String,
  featured: { type: Boolean, default: false },
  author: { type: ID, ref: "EmsUser" }, authorName: String, updatedByName: String,
}, { timestamps: true, collection: "emsArticles" });
articleSchema.index({ status: 1, publishAt: -1 });
const Article = mongoose.models.EmsArticle || mongoose.model("EmsArticle", articleSchema);

const noticeSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  body: { type: String, default: "", maxlength: 4000 },
  category: { type: String, default: "Official notices", maxlength: 40 },
  image: { type: ID, default: null }, link: { type: String, default: "", maxlength: 300 },
  priority: { type: String, enum: ["Normal", "Important", "Urgent"], default: "Normal" },
  pinned: { type: Boolean, default: false }, featured: { type: Boolean, default: false },
  visibility: { type: String, enum: ["public", "staff"], default: "public" },
  status: { type: String, enum: ["Draft", "Published", "Archived"], default: "Draft", index: true },
  publishAt: { type: Date, default: null }, expiresAt: { type: Date, default: null },
  author: { type: ID, ref: "EmsUser" }, authorName: String, updatedByName: String,
}, { timestamps: true, collection: "emsNotices" });
const Notice = mongoose.models.EmsNotice || mongoose.model("EmsNotice", noticeSchema);

const enquirySchema = new Schema({
  kind: { type: String, enum: ["general", "recruitment", "correction"], default: "general" },
  name: { type: String, maxlength: 80 }, contact: { type: String, maxlength: 120, default: "" },
  message: { type: String, maxlength: 2000 }, about: { type: String, maxlength: 200, default: "" }, // what a correction is about
  status: { type: String, enum: ["New", "Handled", "Spam"], default: "New", index: true },
  ipHash: { type: String, select: false }, handledByName: String, handledAt: Date, note: { type: String, default: "", maxlength: 500 },
}, { timestamps: true, collection: "emsEnquiries" });
const Enquiry = mongoose.models.EmsEnquiry || mongoose.model("EmsEnquiry", enquirySchema);

// a line in the public "what's happening" feed. Automatic lines wait for approval unless their kind is auto-approved.
const activitySchema = new Schema({
  kind: { type: String, default: "update", maxlength: 30 }, text: { type: String, required: true, maxlength: 240 },
  link: { type: String, default: "", maxlength: 200 },
  status: { type: String, enum: ["Pending", "Approved", "Hidden"], default: "Pending", index: true },
  source: { type: String, enum: ["auto", "manual"], default: "manual" },
  at: { type: Date, default: Date.now }, byName: String,
}, { collection: "emsPublicActivity" });
activitySchema.index({ status: 1, at: -1 });
const Activity = mongoose.models.EmsPublicActivity || mongoose.model("EmsPublicActivity", activitySchema);

// what a member shows on the public team page; changes they ask for wait for web.manage
const profileSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true, unique: true },
  listed: { type: Boolean, default: false }, // approved for the public team page (when the site lists only approved members)
  hidden: { type: Boolean, default: false }, // a manager took them off the public team page
  featured: { type: Boolean, default: false }, hidePhoto: { type: Boolean, default: false },
  bio: { type: String, default: "", maxlength: 600 }, specialization: { type: String, default: "", maxlength: 80 },
  pending: { bio: String, specialization: String, at: Date, wantListed: Boolean }, // a request from the member
  approvedByName: String, approvedAt: Date,
}, { timestamps: true, collection: "emsPublicProfiles" });
const PublicProfile = mongoose.models.EmsPublicProfile || mongoose.model("EmsPublicProfile", profileSchema);

require("../../lib/ems/registry").add(Article, Notice, Enquiry, Activity, PublicProfile);
module.exports = { Article, Notice, Enquiry, Activity, PublicProfile };
