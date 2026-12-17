// A Hiicrow Fitness account. Separate from the college portal's User accounts (docs/fitness.md):
// fitness sign-in passes are signed with their own key, so they can never open college pages.
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const SPORTS = ["Run", "Walk", "Ride", "Hike", "Trek", "Swim", "Gym", "Other"];

const fitUserSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9_.]{3,30}$/ },
    email: { type: String, lowercase: true, trim: true, maxlength: 254 },
    emailVerified: { type: Boolean, default: false },
    password: { type: String, default: null }, // bcrypt hash; null for accounts that sign in with a GEHU portal account
    linkedUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }, // the GEHU portal account, if linked
    name: { type: String, trim: true, maxlength: 60, default: "" },
    bio: { type: String, trim: true, maxlength: 300, default: "" },
    avatar: { type: mongoose.Schema.Types.ObjectId, default: null }, // GridFS file in "fitmedia"
    city: { type: String, trim: true, maxlength: 60, default: "" },
    // optional fitness details, never shown to others
    birthYear: { type: Number, min: 1900, max: 2100, default: null },
    heightCm: { type: Number, min: 50, max: 260, default: null },
    weightKg: { type: Number, min: 20, max: 400, default: null },
    primarySport: { type: String, enum: SPORTS, default: "Run" },
    maxHr: { type: Number, min: 100, max: 230, default: null }, // for heart-rate zones; else estimated from birth year
    ftp: { type: Number, min: 30, max: 700, default: null },     // functional threshold power (watts), for power zones
    // someone to call or send a live-location link to (Phase E); only ever shown to the account's owner
    emergency: { type: new mongoose.Schema({ name: String, phone: String, relation: String, email: String }, { _id: false }), default: undefined },
    isPrivate: { type: Boolean, default: false }, // private: people must ask to follow, and only followers see activities
    settings: {
      defaultVisibility: { type: String, enum: ["public", "followers", "private"], default: "followers" },
      hideEnds: { type: Boolean, default: true }, // hide the first and last 200 m of shared routes
      showStats: { type: Boolean, default: true }, // totals and records on the profile
      shareSensors: { type: Boolean, default: false }, // heart rate, power and cadence shown to people who can see the activity
    },
    status: { type: String, enum: ["active", "suspended", "banned"], default: "active" },
    statusReason: { type: String, maxlength: 300, default: "" },
    tokenVersion: { type: Number, default: 0 }, // bumped on password change: older sign-ins stop working
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);
fitUserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
fitUserSchema.index({ linkedUser: 1 }, { unique: true, partialFilterExpression: { linkedUser: { $type: "objectId" } } });
fitUserSchema.index({ name: 1 });

fitUserSchema.pre("save", async function () {
  if (this.isModified("password") && this.password) this.password = await bcrypt.hash(this.password, 10);
});
fitUserSchema.methods.checkPassword = function (p) { return this.password ? bcrypt.compare(String(p), this.password) : Promise.resolve(false); };
fitUserSchema.statics.SPORTS = SPORTS;

module.exports = mongoose.model("FitUser", fitUserSchema);
