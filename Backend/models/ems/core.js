// HIICROW EMS Command, Phase 1 data (docs/ems.md). Every collection starts with "ems" and nothing here is shared with
// the college portal or Hiicrow Fitness. Collection names are set explicitly so they read as in the plan.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;
const STATUSES = ["Active", "Inactive", "On Leave", "Suspended", "Terminated", "Pending Approval"];
const CAN_SIGN_IN = ["Active", "Inactive", "On Leave"];

// running numbers (EMS ids, report ids …)
const Counter = mongoose.models.EmsCounter || mongoose.model("EmsCounter", new Schema({ _id: String, seq: { type: Number, default: 0 } }, { collection: "emsCounters", versionKey: false }));
async function next(name) { const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" }); return c.seq; }

const rankSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  short: { type: String, trim: true, maxlength: 10, default: "" },
  order: { type: Number, required: true }, // 1 = top of the hierarchy
  division: { type: String, trim: true, maxlength: 60, default: "" },
  callsignPrefix: { type: String, trim: true, maxlength: 10, default: "" },
  color: { type: String, match: /^#[0-9a-f]{6}$/i, default: "#3b82f6" },
  minWeeklyHours: { type: Number, min: 0, max: 168, default: 0 },
  // promotion suggestions (a member of this rank is flagged as ready for the next rank up; never promoted by itself)
  promoteDays: { type: Number, min: 0, max: 3650, default: 0 }, promoteHours28: { type: Number, min: 0, max: 700, default: 0 },
  promoteCerts: [{ type: String, trim: true, maxlength: 100 }], // certificate titles they must hold (valid, not expired)
  payRate: { type: Number, min: 0, max: 1e7, default: 0 }, // in-game pay per verified duty hour
  promotionRequirements: { type: String, maxlength: 2000, default: "" },
  trainingRequirements: { type: String, maxlength: 2000, default: "" },
  perms: [{ type: String }], // default permissions for members of this rank
  ftoEligible: { type: Boolean, default: false }, // SOP §34: an FTO holds at least Paramedic or Senior Doctor
}, { timestamps: true, collection: "emsRanks" });
rankSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
const Rank = mongoose.models.EmsRank || mongoose.model("EmsRank", rankSchema);

const roleSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, maxlength: 300, default: "" },
  perms: [{ type: String }],
  inherits: { type: ID, ref: "EmsRole", default: null }, // takes every permission of this role too
  template: { type: Boolean, default: false },
}, { timestamps: true, collection: "emsRoles" });
roleSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
const Role = mongoose.models.EmsRole || mongoose.model("EmsRole", roleSchema);

const userSchema = new Schema({
  emsId: { type: String, required: true, unique: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9._-]{3,30}$/ },
  passwordHash: { type: String, default: null, select: false }, // null until the member sets one from their link
  fullName: { type: String, required: true, trim: true, maxlength: 80 },
  avatar: { type: ID, default: null }, // GridFS file
  discordId: { type: String, match: /^\d{15,22}$/, default: undefined },
  discordName: { type: String, trim: true, maxlength: 40, default: "" },
  rank: { type: ID, ref: "EmsRank", required: true },
  division: { type: String, trim: true, maxlength: 60, default: "" },
  department: { type: ID, ref: "EmsDepartment", default: null },
  hospital: { type: String, trim: true, maxlength: 80, default: "" },
  callSign: { type: String, trim: true, maxlength: 16, default: "" },
  specialisations: [{ type: String, trim: true, maxlength: 40 }],
  joinedAt: { type: Date, default: Date.now },
  lastPromotedAt: { type: Date, default: null },
  status: { type: String, enum: STATUSES, default: "Active" },
  archived: { type: Boolean, default: false },
  isDirector: { type: Boolean, default: false },
  roles: [{ type: ID, ref: "EmsRole" }],
  grants: [{ type: String }],
  denies: [{ type: String }],
  tempGrants: [{ _id: false, perm: String, until: Date, by: { type: ID, ref: "EmsUser" }, byName: String, reason: String }], // end by themselves
  custom: { type: Schema.Types.Mixed, default: {} }, // values of the admin-defined profile fields
  unitStatus: { status: { type: String, default: "available" }, at: Date }, // what the member set while on duty (lib/ems/availability.js)
  muted: { type: [String], default: [] }, // notification kinds this member doesn't want in their bell (urgent ones still come)
  totp: { // two-factor sign-in (lib/ems/totp.js); secrets are encrypted and never sent to a page
    secret: { type: String, select: false }, pending: { type: String, select: false }, enabled: { type: Boolean, default: false }, enabledAt: Date,
    lastStep: { type: Number, default: null }, recovery: { type: [String], select: false }, ticketHash: { type: String, select: false, index: { sparse: true } }, ticketUntil: Date, ticketTries: { type: Number, default: 0 },
  },
  ftoCertified: { type: Boolean, default: false },
  fto: { type: ID, ref: "EmsUser", default: null }, // assigned FTO, for trainees
  failedLogins: { type: Number, default: 0, select: false },
  lockUntil: { type: Date, default: null, select: false },
  passwordChangedAt: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  statusReason: { type: String, maxlength: 300, default: "" },
}, { timestamps: true, collection: "emsUsers" });
userSchema.index({ discordId: 1 }, { unique: true, partialFilterExpression: { discordId: { $type: "string" } } });
userSchema.index({ rank: 1, status: 1 });
const User = mongoose.models.EmsUser || mongoose.model("EmsUser", userSchema);

const sessionSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  csrf: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  absoluteAt: { type: Date, required: true },
  lastSeenAt: { type: Date, default: Date.now },
  ip: { type: String, default: "" },
  ua: { type: String, default: "" },
}, { timestamps: true, collection: "emsSessions" });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const Session = mongoose.models.EmsSession || mongoose.model("EmsSession", sessionSchema);

const loginSchema = new Schema({
  user: { type: ID, ref: "EmsUser", default: null, index: true },
  username: { type: String, default: "" },
  ok: Boolean, reason: { type: String, default: "" }, // ok, wrong-password, locked, no-account, status, no-password
  ip: String, ua: String,
  at: { type: Date, default: Date.now },
}, { collection: "emsLoginEvents", versionKey: false });
loginSchema.index({ at: 1 }, { expireAfterSeconds: 365 * 86400 });
const LoginEvent = mongoose.models.EmsLoginEvent || mongoose.model("EmsLoginEvent", loginSchema);

const resetSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  tokenHash: { type: String, required: true, unique: true },
  purpose: { type: String, enum: ["welcome", "reset"], default: "reset" },
  createdBy: { type: ID, ref: "EmsUser", default: null },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true, collection: "emsResetTokens" });
resetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 7 * 86400 });
const ResetToken = mongoose.models.EmsResetToken || mongoose.model("EmsResetToken", resetSchema);

// the audit log can only be added to: every update or delete through Mongoose is refused
const auditSchema = new Schema({
  actor: { type: ID, ref: "EmsUser", default: null },
  actorName: { type: String, default: "" },
  actorRank: { type: String, default: "" },
  action: { type: String, required: true, index: true },
  targetType: { type: String, default: "" },
  targetId: { type: String, default: "" },
  targetLabel: { type: String, default: "" },
  before: { type: Schema.Types.Mixed, default: undefined },
  after: { type: Schema.Types.Mixed, default: undefined },
  note: { type: String, default: "" },
  ip: String, ua: String,
  at: { type: Date, default: Date.now, index: true },
}, { collection: "emsAuditLogs", versionKey: false });
auditSchema.index({ actor: 1, at: -1 });
auditSchema.index({ targetType: 1, targetId: 1, at: -1 });
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"])
  auditSchema.pre(op, function () { throw new Error("The EMS audit log can't be changed."); });
const Audit = mongoose.models.EmsAuditLog || mongoose.model("EmsAuditLog", auditSchema);

// settings that are safe to keep in the database (never tokens or keys)
const settingSchema = new Schema({
  _id: { type: String, default: "main" },
  hospital: {
    name: { type: String, default: "Pillbox Hill Medical Centre", maxlength: 80 },
    short: { type: String, default: "PHMC", maxlength: 10 },
    department: { type: String, default: "Emergency Medical Services", maxlength: 80 },
    description: { type: String, default: "", maxlength: 600 },
    location: { type: String, default: "", maxlength: 120 },
    contact: { type: String, default: "", maxlength: 200 },
  },
  branding: {
    primary: { type: String, default: "#2563eb", match: /^#[0-9a-f]{6}$/i },
    secondary: { type: String, default: "#0f1b2d", match: /^#[0-9a-f]{6}$/i },
    accent: { type: String, default: "#38bdf8", match: /^#[0-9a-f]{6}$/i },
    hospitalLogo: { type: ID, default: null }, emsLogo: { type: ID, default: null }, loginLogo: { type: ID, default: null },
    favicon: { type: ID, default: null }, defaultAvatar: { type: ID, default: null },
  },
  timezone: { type: String, default: "Asia/Kolkata" },
  idPrefix: { type: String, default: "PHMC", match: /^[A-Z0-9]{2,8}$/ },
  security: {
    sessionHours: { type: Number, default: 12, min: 1, max: 72 },
    maxSessionDays: { type: Number, default: 7, min: 1, max: 30 },
    lockAfter: { type: Number, default: 5, min: 3, max: 20 },
    twoFactor: { type: String, enum: ["optional", "admins", "all"], default: "optional" }, // who must use two-factor sign-in
    lockMinutes: { type: Number, default: 15, min: 1, max: 1440 },
  },
  discord: { // Discord settings (the bot token itself is only ever an environment variable on the server)
    enabled: { type: Boolean, default: false }, guildId: { type: String, default: "" }, announceChannel: { type: String, default: "" }, emergencyChannel: { type: String, default: "" }, logChannel: { type: String, default: "" },
    mentionOnEmergency: { type: Boolean, default: false }, rankRoles: { type: Schema.Types.Mixed, default: {} }, lastCheck: { type: Schema.Types.Mixed, default: null },
    gateway: { type: Boolean, default: false }, // keep a live bot connection: slash commands and Discord → website rank sync
    rankFromDiscord: { type: Boolean, default: false }, // accept rank-role changes made in Discord (by authorised staff only)
    adminRoles: { type: [String], default: [] }, // if set, a Discord rank change also needs one of these roles on the person making it
    commands: { type: Boolean, default: true }, // slash commands answer (when the bot connection is on)
    commandsOff: { type: [String], default: [] }, // single slash commands switched off
    appId: { type: String, default: "" }, commandsAt: { type: Date, default: null },
    servers: { type: Schema.Types.Mixed, default: null }, // [{ id, name, guildId, rankRoles, adminRoles, channels: [{ channelId, kinds, departments, access }] }] (lib/ems/discord.js); null = the old single-server fields above
  },
  fivem: { // the FiveM bridge (each game server's key lives in emsFiveMServers, hashed)
    requireFiveM: { type: Boolean, default: false }, // off: hours come from PHMC duty as before. On: only verified in-game duty counts
    requiredSince: { type: Date, default: null }, // when it was turned on: earlier hours stay as they were recorded
    requireJobDuty: { type: Boolean, default: true }, // MODE A (on) / MODE B (off): framework job duty must be on as well
    emsJobs: { type: [String], default: ["ambulance"] },
    allowWebClock: { type: Boolean, default: true }, allowDiscordClock: { type: Boolean, default: true }, allowGameClock: { type: Boolean, default: true },
    heartbeatInterval: { type: Number, default: 30, min: 10, max: 300 }, staleTimeout: { type: Number, default: 90, min: 30, max: 900 },
    gradeSync: { type: Boolean, default: false }, // PHMC rank → framework job grade. Off unless the Director sets a map
    gradeMap: { type: Schema.Types.Mixed, default: {} }, // rankId → { job, grade }
    sync: { type: Boolean, default: true }, // accept reports from game servers at all
  },
  google: { // Google Sheets / Drive settings (the service account key itself is only ever an environment variable)
    spreadsheetId: { type: String, default: "" }, sheetsEnabled: { type: Boolean, default: false }, sheetsDaily: { type: Boolean, default: false }, sheetCheck: { type: Schema.Types.Mixed, default: null }, sheetsLastSync: { type: Schema.Types.Mixed, default: null },
    folderId: { type: String, default: "" }, driveEnabled: { type: Boolean, default: false }, driveWeekly: { type: Boolean, default: false }, driveCheck: { type: Schema.Types.Mixed, default: null }, driveLastSync: { type: Schema.Types.Mixed, default: null },
  },
  recruitment: { open: { type: Boolean, default: false }, intro: { type: String, default: "", maxlength: 1500 },
    discordLogin: { type: String, enum: ["off", "optional", "required"], default: "off" }, // sign in with Discord on the apply form (needs DISCORD_CLIENT_ID/SECRET)
    guildId: { type: String, default: "" }, roleId: { type: String, default: "" }, roleName: { type: String, default: "", maxlength: 60 }, // optional: applicants must hold this role (e.g. whitelisted)
    passMark: { type: Number, min: 0, max: 100, default: 0 }, // % of the scored test questions; 0 = no pass mark
    autoInterview: { type: Boolean, default: false } }, // a pass moves the application to Interview by itself
  training: {
    checklist: { type: [String], default: undefined }, // FTP checklist items (default: the 11 from the FTP sheet)
    criteria: { type: [String], default: undefined }, // FTO evaluation criteria (default: SOP Appendix B)
  },
  duty: {
    maxHours: { type: Number, default: 12, min: 2, max: 24 }, // a session left open longer is closed at this length
  },
  modules: { type: Schema.Types.Mixed, default: {} }, // { recruitment: false, … }: switched-off modules (lib/ems/config.js MODULES)
  hr: { type: Schema.Types.Mixed, default: {} },
  personnel: { type: Schema.Types.Mixed, default: {} }, // { fields: [{ key, label, type, options, required, visibility, selfEdit }] }
  publicSite: { type: Schema.Types.Mixed, default: null }, // the published public website (routes/ems/website.js)
  publicDraft: { type: Schema.Types.Mixed, default: null }, // the version being edited, shown only as a preview
  phases: { type: Schema.Types.Mixed, default: {} }, // settings of the master-plan modules (dispatch, academy, inventory, …) // HR rules: appealDays, strikeGuide, scorecard, specialisations (defaults in lib/ems/config.js)
  extra: { type: Schema.Types.Mixed, default: {} }, // later phases keep their own settings here
}, { timestamps: true, collection: "emsSettings", minimize: false });
const Setting = mongoose.models.EmsSetting || mongoose.model("EmsSetting", settingSchema);

module.exports = { Counter, next, Rank, Role, User, Session, LoginEvent, ResetToken, Audit, Setting, STATUSES, CAN_SIGN_IN };
