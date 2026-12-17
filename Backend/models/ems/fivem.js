// EMS Command ↔ FiveM ↔ Discord: the records behind the three-way link (docs/ems-fivem.md).
//   FiveMServer      a game server allowed to report players. Its key is shown once; only a hash is kept.
//   IdentityLink     an EMS member ↔ a game character (citizen ID). One active link per character.
//   Connection       one stretch of a character being in the game, as the game server reported it.
//   Segment          one stretch of *eligible* duty: PHMC duty on + in the game + linked + EMS job (+ job duty if required).
//                    Hours come from these once the Director turns on "require FiveM"; nothing else can make one.
//   BridgeNonce      replay protection for signed game-server requests (kept 10 minutes).
//   BridgeCommand    work for the game server to pick up (notifications, an approved job-grade change).
//   SyncEvent        every cross-platform change (rank from Discord, rank to Discord, duty from anywhere), with its
//                    origin, so an echo is recognised and never applied twice; also holds pending approvals.
// All times are stored in UTC.
const mongoose = require("mongoose");
const { Schema } = mongoose;
const ID = Schema.Types.ObjectId;

const serverSchema = new Schema({
  key: { type: String, required: true, unique: true, match: /^[a-z0-9][a-z0-9-]{1,30}$/ }, // the server ID in config.lua
  name: { type: String, required: true, trim: true, maxlength: 60 },
  secretHash: { type: String, required: true, select: false }, // HMAC key = sha256(secret); the secret itself is never stored
  active: { type: Boolean, default: true },
  framework: { type: String, default: "" }, // as last reported: qbcore | qbox
  resourceVersion: { type: String, default: "" },
  health: { type: Schema.Types.Mixed, default: null },
  playerCount: { type: Number, default: 0 },
  lastHeartbeat: { type: Date, default: null },
  stale: { type: Boolean, default: true }, // true until the first heartbeat, and again when heartbeats stop
  staleSince: { type: Date, default: null },
  createdBy: { type: ID, ref: "EmsUser" },
}, { timestamps: true, collection: "emsFiveMServers" });
const FiveMServer = mongoose.models.EmsFiveMServer || mongoose.model("EmsFiveMServer", serverSchema);

const linkSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  citizenId: { type: String, required: true, trim: true, maxlength: 32 },
  licenseHash: { type: String, default: "" }, // sha256 of the Rockstar licence, so it can be matched but never shown
  charName: { type: String, default: "", maxlength: 80 },
  server: { type: String, default: "" }, // the server key it was verified on
  active: { type: Boolean, default: true },
  verifiedAt: { type: Date, default: null }, // set only when the game server confirmed the character
  linkedBy: { type: ID, ref: "EmsUser" }, linkedByName: String, how: { type: String, enum: ["code", "picked"], default: "picked" },
  unlinkedAt: Date, unlinkedBy: { type: ID, ref: "EmsUser" }, unlinkedByName: String, unlinkReason: { type: String, maxlength: 200 },
}, { timestamps: true, collection: "emsPlayerIdentityLinks" });
linkSchema.index({ citizenId: 1 }, { unique: true, partialFilterExpression: { active: true } });
linkSchema.index({ user: 1, active: 1 });
const IdentityLink = mongoose.models.EmsIdentityLink || mongoose.model("EmsIdentityLink", linkSchema);

// a one-time code command staff give a member to type in the game (/emslink CODE): proves the character is theirs
const codeSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  codeHash: { type: String, required: true, unique: true },
  by: { type: ID, ref: "EmsUser" }, byName: String,
  expiresAt: { type: Date, required: true },
}, { collection: "emsLinkCodes", versionKey: false });
codeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
codeSchema.index({ user: 1 });
const LinkCode = mongoose.models.EmsLinkCode || mongoose.model("EmsLinkCode", codeSchema);

const connSchema = new Schema({
  server: { type: String, required: true }, // server key
  source: { type: Number, required: true }, // the game's temporary player number (never used as identity)
  citizenId: { type: String, required: true },
  licenseHash: { type: String, default: "" },
  charName: { type: String, default: "" },
  user: { type: ID, ref: "EmsUser", default: null }, // the linked member, if any (checked on every report)
  framework: { type: String, default: "" },
  job: { type: String, default: "" }, grade: { type: Number, default: 0 }, gradeName: { type: String, default: "" }, jobDuty: { type: Boolean, default: false },
  open: { type: Boolean, default: true },
  connectedAt: { type: Date, required: true }, lastSeen: { type: Date, required: true },
  endedAt: { type: Date, default: null }, endReason: { type: String, default: "" },
}, { timestamps: true, collection: "emsFiveMConnections" });
connSchema.index({ server: 1, citizenId: 1 }, { unique: true, partialFilterExpression: { open: true } });
connSchema.index({ user: 1, open: 1 });
connSchema.index({ open: 1, server: 1 });
const Connection = mongoose.models.EmsFiveMConnection || mongoose.model("EmsFiveMConnection", connSchema);

const segSchema = new Schema({
  user: { type: ID, ref: "EmsUser", required: true },
  duty: { type: ID, ref: "EmsDutySession", default: null }, // the PHMC duty session it belongs to
  connection: { type: ID, ref: "EmsFiveMConnection", default: null },
  server: { type: String, default: "" }, citizenId: { type: String, default: "" }, discordId: { type: String, default: "" },
  activatedVia: { type: String, default: "" }, // where PHMC duty was switched on: web | discord | game
  framework: { type: String, default: "" }, job: { type: String, default: "" }, jobDuty: { type: Boolean, default: false },
  connectedAt: { type: Date, default: null },
  start: { type: Date, required: true }, end: { type: Date, default: null },
  seconds: { type: Number, default: 0 },
  open: { type: Boolean, default: true },
  endReason: { type: String, default: "" },
  void: { type: Boolean, default: false }, voidReason: { type: String, default: "" }, voidBy: { type: ID, ref: "EmsUser" },
}, { timestamps: true, collection: "emsDutySegments" });
segSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { open: true } }); // never two counting at once
segSchema.index({ user: 1, start: -1 });
segSchema.index({ start: 1, end: 1 });
const Segment = mongoose.models.EmsDutySegment || mongoose.model("EmsDutySegment", segSchema);

const heartSchema = new Schema({
  server: String, at: { type: Date, default: Date.now }, players: Number, staff: Number, framework: String, ok: Boolean, note: String,
}, { collection: "emsFiveMHeartbeats", versionKey: false });
heartSchema.index({ at: 1 }, { expireAfterSeconds: 3 * 86400 });
heartSchema.index({ server: 1, at: -1 });
const Heartbeat = mongoose.models.EmsFiveMHeartbeat || mongoose.model("EmsFiveMHeartbeat", heartSchema);

const nonceSchema = new Schema({ _id: String, at: { type: Date, default: Date.now } }, { collection: "emsBridgeNonces", versionKey: false });
nonceSchema.index({ at: 1 }, { expireAfterSeconds: 600 });
const BridgeNonce = mongoose.models.EmsBridgeNonce || mongoose.model("EmsBridgeNonce", nonceSchema);

const cmdSchema = new Schema({
  server: { type: String, default: "" }, // "" = any server that has the character
  citizenId: { type: String, required: true },
  type: { type: String, enum: ["notify", "setGrade"], required: true },
  data: { type: Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ["queued", "sent", "done", "failed"], default: "queued" },
  result: { type: String, default: "" },
  syncId: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now }, sentAt: Date, doneAt: Date,
}, { collection: "emsBridgeCommands", versionKey: false });
cmdSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 86400 });
cmdSchema.index({ status: 1, citizenId: 1 });
const BridgeCommand = mongoose.models.EmsBridgeCommand || mongoose.model("EmsBridgeCommand", cmdSchema);

const syncSchema = new Schema({
  _id: { type: String }, // event ID (uuid)
  syncId: { type: String, default: "" }, // shared by an event and the echo it causes
  kind: { type: String, required: true }, // rank | duty | link | grade
  source: { type: String, enum: ["web", "discord", "game", "system"], required: true },
  actor: { type: ID, ref: "EmsUser", default: null }, actorName: { type: String, default: "" }, actorDiscord: { type: String, default: "" },
  target: { type: ID, ref: "EmsUser", default: null }, targetName: { type: String, default: "" },
  before: { type: Schema.Types.Mixed, default: null }, after: { type: Schema.Types.Mixed, default: null },
  status: { type: String, enum: ["applied", "pending", "approved", "rejected", "echo", "failed", "ignored"], default: "applied" },
  detail: { type: String, default: "", maxlength: 500 },
  expect: { type: Schema.Types.Mixed, default: null }, // for website→Discord rank changes: the role set we expect to come back
  decidedBy: { type: ID, ref: "EmsUser" }, decidedByName: String, decidedAt: Date,
  at: { type: Date, default: Date.now },
}, { collection: "emsSyncEvents", versionKey: false });
syncSchema.index({ at: -1 });
syncSchema.index({ status: 1, at: -1 });
syncSchema.index({ target: 1, kind: 1, at: -1 });
const SyncEvent = mongoose.models.EmsSyncEvent || mongoose.model("EmsSyncEvent", syncSchema);

module.exports = { FiveMServer, IdentityLink, LinkCode, Connection, Segment, Heartbeat, BridgeNonce, BridgeCommand, SyncEvent };
