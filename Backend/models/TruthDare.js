// Truth or Dare (docs/truth-or-dare.md). Admins are the portal's normal admin accounts (models/User.js).
// What people say while playing is never sent to the server, so there is nothing private about it to store.
const mongoose = require("mongoose");
const { Schema } = mongoose;

// Every card belongs to one of these.
const LEVELS = ["easy", "medium", "hard", "extreme", "chill", "unhinged", "outdoor", "pregame", "cyber", "couples", "taboo", "nsfw"];
// What a room can play, and which cards that uses. two: exactly two players. agree: both must say yes first, and skips are free.
const own = (l, more) => ({ from: [l], ...more });
const VIBES = {
  easy: own("easy"), medium: own("medium"), hard: own("hard"), extreme: own("extreme", { two: true, agree: true }),
  chill: own("chill"), unhinged: own("unhinged"), outdoor: own("outdoor"), pregame: own("pregame"), cyber: own("cyber"),
  couples: { from: ["couples", "easy", "medium"], two: true, only: (c) => c.level === "couples" || (c.seats === "duo" && ["flirty", "romantic"].includes(c.category)) },
  spicy: { from: ["easy", "medium", "hard"], rises: true }, // starts Easy and gets hotter
  taboo: { from: ["taboo", "hard"] },
  nsfw: { from: ["nsfw", "hard"], two: true, agree: true, only: (c) => c.level === "nsfw" || c.seats === "duo" }, // for a call: words only
  custom: { from: [] }, // only the cards people in the room wrote
};
const CATEGORIES = ["flirty", "romantic", "confessions", "fantasy", "funny", "bold"];
const DAY = 24 * 3600;

const cardFields = {
  text: { type: String, required: true, maxlength: 240 },
  key: { type: String, required: true, unique: true }, // the text in plain lower case, so the same card can't be added twice
  level: { type: String, enum: LEVELS, required: true, index: true },
  category: { type: String, enum: CATEGORIES, required: true },
  on: { type: Boolean, default: true },
  seats: { type: String, enum: ["any", "duo", "group"], default: "any" }, // duo: exactly two players, group: three or more
};
const questionSchema = new Schema(cardFields, { timestamps: true });
const dareSchema = new Schema(cardFields, { timestamps: true });

// The live game is kept in memory and copied here after every change, so a restart loses nothing
const roomSchema = new Schema({
  code: { type: String, required: true, index: true },
  open: { type: Boolean, default: true, index: true },
  closedBy: String, // expired | admin | empty
  state: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true, minimize: false });
roomSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 7 * DAY });

const playerSchema = new Schema({
  room: { type: Schema.Types.ObjectId, index: true }, player: String, nick: String, avatar: Number,
  joinedAt: { type: Date, default: Date.now }, leftAt: Date,
}, { versionKey: false });
playerSchema.index({ joinedAt: 1 }, { expireAfterSeconds: 7 * DAY });

const sessionSchema = new Schema({
  room: Schema.Types.ObjectId, level: String, players: Number, startedAt: { type: Date, default: Date.now, index: true }, endedAt: Date,
  turns: { type: Number, default: 0 }, truths: { type: Number, default: 0 }, dares: { type: Number, default: 0 }, skips: { type: Number, default: 0 },
}, { versionKey: false });

// That someone ticked the 18+ box, when, and for which room. No name: this is a record of consent, not proof of age.
const consentSchema = new Schema({
  room: { type: Schema.Types.ObjectId, required: true, index: true }, player: { type: String, required: true },
  version: Number, at: { type: Date, default: Date.now },
}, { versionKey: false });
consentSchema.index({ at: 1 }, { expireAfterSeconds: 365 * DAY });

const packSchema = new Schema({
  code: { type: String, required: true, unique: true }, name: { type: String, required: true, maxlength: 40 },
  ownerHash: { type: String, required: true, index: true }, on: { type: Boolean, default: true },
  cards: [{ _id: false, id: String, kind: String, level: String, text: String }],
}, { timestamps: true });

const reportSchema = new Schema({
  text: String, kind: String, source: String, card: String, pack: String, reason: String, level: String,
  status: { type: String, default: "open", index: true }, at: { type: Date, default: Date.now },
}, { versionKey: false });

const settingsSchema = new Schema({ key: { type: String, unique: true }, data: { type: Schema.Types.Mixed, default: {} }, seeded: { type: Number, default: 0 } }, { minimize: false });

const m = (n, s) => mongoose.model(n, s);
module.exports = {
  LEVELS, VIBES, CATEGORIES,
  Question: m("TodQuestion", questionSchema), Dare: m("TodDare", dareSchema), Room: m("TodRoom", roomSchema), Player: m("TodPlayer", playerSchema),
  Session: m("TodSession", sessionSchema), Consent: m("TodConsent", consentSchema), Pack: m("TodPack", packSchema), Report: m("TodReport", reportSchema), Settings: m("TodSettings", settingsSchema),
};
