// EMS configuration engine. Every settings change made from the Admin Panel goes through save(): it writes the keys,
// records a numbered version (keys, before → after, who, why) in emsConfigVersions, clears the settings cache and tells
// open pages. restore() puts one version's "before" values back, but only for keys nobody has changed since, so a
// rollback never overwrites a newer, unrelated change. Secrets are never in settings, so never in history either.
const mongoose = require("mongoose");
const { Setting, next } = require("../../models/ems/core");
const A = require("./auth");
const { Schema } = mongoose;

const versionSchema = new Schema({
  version: { type: Number, required: true, unique: true },
  area: { type: String, required: true, index: true }, // branding, system, security, duty, discord, fivem, google, recruitment, training, hr, modules, …
  keys: [String],
  before: { type: Schema.Types.Mixed, default: {} },
  after: { type: Schema.Types.Mixed, default: {} },
  actor: { type: Schema.Types.ObjectId, ref: "EmsUser", default: null }, actorName: { type: String, default: "" },
  reason: { type: String, default: "", maxlength: 300 },
  restoredFrom: { type: Number, default: null },
  at: { type: Date, default: Date.now, index: true },
}, { collection: "emsConfigVersions", versionKey: false });
const ConfigVersion = mongoose.models.EmsConfigVersion || mongoose.model("EmsConfigVersion", versionSchema);
require("./registry").add(ConfigVersion);

// status fields written by checks and the system, not by an admin: kept out of history and never restored
const VOLATILE = /(^|\.)(lastCheck|sheetCheck|driveCheck|commandsAt|appId|requiredSince|lastExport|lastBackup|sheetsLastSync|driveLastSync)$/;
// who may change (and so restore) each area
const AREA_PERM = { website: "web.manage", branding: "sys.branding", system: "sys.settings", security: "sys.security", duty: "duty.config", discord: "int.discord", fivem: "int.fivem", google: "int.google",
  recruitment: "hr.applications", training: "training.edit", hr: "sys.settings", modules: "sys.modules", logos: "sys.branding", personnel: "sys.settings", phases: "sys.settings", dispatch: "dispatch.manage", academy: "academy.manage", inventory: "inventory.manage", automation: "automation.manage", notifications: "sys.settings" };
// switches that need a passing connection check first: a restore may switch them off, never on
const NEEDS_CHECK = { "discord.enabled": "Discord", "discord.gateway": "the Discord bot connection", "google.sheetsEnabled": "Google Sheets", "google.driveEnabled": "Google Drive", "fivem.requireFiveM": "Require FiveM connection" };

const get = (o, k) => k.split(".").reduce((x, p) => (x == null ? undefined : x[p]), o);
const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
const enc = (k) => k.replace(/\./g, "․"); // Mongo field names can't hold dots: "discord.servers" is stored as "discord․servers"
const dec = (k) => k.replace(/․/g, ".");

async function save(req, set, area, reason) {
  const before = (await Setting.findById("main").lean()) || {};
  await Setting.updateOne({ _id: "main" }, { $set: set }, { upsert: true });
  A.settings.clear();
  const after = (await Setting.findById("main").lean()) || {};
  const keys = Object.keys(set).filter((k) => !VOLATILE.test(k) && !same(get(before, k), get(after, k)));
  if (!keys.length) return null;
  const u = req && req.ems && req.ems.user;
  const v = await ConfigVersion.create({
    version: await next("configVersion"), area, keys,
    before: Object.fromEntries(keys.map((k) => [enc(k), plain(get(before, k))])), after: Object.fromEntries(keys.map((k) => [enc(k), plain(get(after, k))])),
    actor: u ? u._id : null, actorName: u ? u.fullName : "system", reason: String(reason || (req && req.body && req.body.reason) || "").slice(0, 300),
  });
  try { require("./live").toAll("config", { version: v.version, area, keys }); } catch {}
  require("./discord").notifyKind("admin.log", { title: `Settings changed: ${area} (v${v.version})`, body: `${keys.join(", ")}\nBy ${v.actorName}${v.reason ? ` - ${v.reason}` : ""}`, link: "/ems/admin/control/history/" + v.version }, {}, req).catch(() => {});
  return v.version;
}

// what "applied" means for a version: website changes apply at once (same process); game-server rules apply when each
// server next pulls its settings with a heartbeat, so that is only claimed once a heartbeat after the change has arrived
async function appliedStatus(v) {
  if (v.area !== "fivem") return { state: "applied", text: "Applied on the website" + (v.area === "discord" ? " and the bot" : "") };
  const { FiveMServer } = require("../../models/ems/fivem");
  const servers = await FiveMServer.find({ active: { $ne: false } }).select("name key lastHeartbeat").lean().catch(() => []);
  if (!servers.length) return { state: "applied", text: "Saved. No game server is registered yet." };
  const waiting = servers.filter((s) => !s.lastHeartbeat || new Date(s.lastHeartbeat) < new Date(v.at));
  return waiting.length ? { state: "waiting", text: `Waiting for ${waiting.map((s) => s.name || s.key).join(", ")} to pick it up (next heartbeat)` } : { state: "applied", text: "Picked up by every game server" };
}

const view = async (v, withValues) => ({
  version: v.version, area: v.area, keys: v.keys, actorName: v.actorName, reason: v.reason, restoredFrom: v.restoredFrom, at: v.at,
  ...(withValues ? { before: Object.fromEntries(Object.entries(v.before || {}).map(([k, x]) => [dec(k), x])), after: Object.fromEntries(Object.entries(v.after || {}).map(([k, x]) => [dec(k), x])) } : {}),
  applied: await appliedStatus(v),
});

async function restore(req, version, reason) {
  const v = await ConfigVersion.findOne({ version: Number(version) }).lean();
  if (!v) throw new A.Nope("No such settings version.", 404);
  const perm = AREA_PERM[v.area];
  if (perm && !A.has(req, perm)) throw new A.Nope("You don't have permission to change these settings.", 403);
  const cur = (await Setting.findById("main").lean()) || {};
  const changed = v.keys.filter((k) => !same(get(cur, k), v.after[enc(k)]));
  if (changed.length) throw new A.Nope(`Not restored: ${changed.join(", ")} changed again after version ${v.version}. Restore the later version first, or change it by hand.`, 409);
  const set = {};
  for (const k of v.keys) {
    const old = v.before[enc(k)];
    if (NEEDS_CHECK[k] && old === true) throw new A.Nope(`Not restored: that would switch ${NEEDS_CHECK[k]} back on, which needs a passing check. Switch it on from its own page.`, 409);
    set[k] = old;
  }
  const n = await save(req, set, v.area, reason || `Restored version ${v.version}`);
  await ConfigVersion.updateOne({ version: n }, { $set: { restoredFrom: v.version } });
  // apply side effects the normal pages would have run
  if (v.area === "discord") { try { require("./discordBot").tick(); } catch {} }
  if (v.area === "fivem") {
    const E = require("./dutyEngine"), { Duty } = require("../../models/ems/ops");
    for (const u of await Duty.distinct("user", { open: true })) await E.reconcile(String(u), "duty rules restored");
  }
  await A.audit(req, "settings.restore", { type: "settings", id: String(v.version), label: `Settings version ${v.version} (${v.area})` }, v.after, v.before, reason || "");
  return n;
}

/* ---------- modules: switched off = its pages hidden and its API refused; its data is kept ---------- */
const MODULES = [
  { key: "recruitment", label: "Recruitment", about: "Public application form, application review and interviews.", api: /^\/recruitment\b|^\/apply\b/, pages: ["/ems/recruitment"] },
  { key: "leave", label: "Leave of absence", about: "Leave requests and approvals.", api: /^\/leave\b/, pages: ["/ems/leave"] },
  { key: "promotions", label: "Promotions", about: "Promotion recommendations, checks and decisions.", api: /^\/promotions\b/, pages: ["/ems/promotions"] },
  { key: "discipline", label: "Discipline", about: "Warnings, strikes, appeals. Turning it off hides records; it never deletes them.", api: /^\/discipline\b/, pages: ["/ems/discipline"] },
  { key: "training", label: "Field training (FTP/FTO)", about: "Trainee files, checklist, exams, FTO evaluations and sign-off.", api: /^\/training\b/, pages: ["/ems/training"] },
  { key: "calendar", label: "Calendar & events", about: "Meetings, trainings and events with RSVP.", api: /^\/calendar\b|^\/events\b/, pages: ["/ems/calendar"] },
  { key: "shifts", label: "Shifts", about: "Planned shifts members can join.", api: /^\/shifts\b/, pages: ["/ems/shifts"] },
  { key: "reports", label: "Reports", about: "PCR, MCI, inspection and other report forms with PDF.", api: /^\/reports\b/, pages: ["/ems/reports"] },
  { key: "fleet", label: "Fleet & equipment", about: "Vehicles and equipment register.", api: /^\/assets\b/, pages: ["/ems/fleet"] },
  { key: "analytics", label: "Analytics", about: "Charts of duty, calls, training, HR and the roster.", api: /^\/analytics\b/, pages: ["/ems/analytics"], needs: ["reports"] },
  { key: "dispatch", label: "Dispatch", about: "Emergency calls from the website or the game server, units and call timelines.", api: /^\/dispatch\b/, pages: ["/ems/dispatch"] },
  { key: "academy", label: "Academy", about: "Courses, lessons, question banks, exams and certifications with expiry.", api: /^\/academy\b/, pages: ["/ems/academy"] },
  { key: "patients", label: "Patient records", about: "Patient records (MDT) with encounters linked to reports and calls.", api: /^\/patients\b|^\/medical-request/, pages: ["/ems/patients", "/ems/medical-requests", "/ems/medical"] },
  { key: "inventory", label: "Inventory", about: "Medical stock with low-stock alerts, and fleet maintenance.", api: /^\/inventory\b/, pages: ["/ems/inventory"], needs: ["fleet"] },
  { key: "forms", label: "Forms", about: "Forms built by command staff, with approval.", api: /^\/forms\b/, pages: ["/ems/forms"] },
  { key: "automation", label: "Automation", about: "Rules that notify or assign courses when something happens.", api: /^\/automation\b/, pages: ["/ems/admin/automation"] },
  { key: "documents", label: "Documents", about: "Files and Google links in folders, with versions.", api: /^\/documents\b/, pages: ["/ems/documents"] },
  { key: "website", label: "Public website", about: "The public PHMC website: front page, medical team, city status, newsroom, bulletin board.", api: /^\/(public|web)\//, pages: ["/ems/team", "/ems/city", "/ems/news", "/ems/bulletin", "/ems/join", "/ems/admin/website"] },
];
const modState = (s) => Object.fromEntries(MODULES.map((m) => [m.key, !(s.modules && s.modules[m.key] === false)]));
// Express middleware (mounted before the EMS routers): refuses a switched-off module's API
async function guard(req, res, next) {
  const m = MODULES.find((x) => x.api.test(req.path));
  if (!m || (req.method === "GET" && req.path === "/apply")) return next(); // the public form itself says when applications are closed
  try {
    const s = await A.settings();
    if (modState(s)[m.key]) return next();
    res.status(403).json({ success: false, module: m.key, message: `${m.label} is switched off. A Director can switch it on in Admin → Control centre → Modules.` });
  } catch (e) { next(e); }
}

/* ---------- HR rules (were fixed in code; the defaults are the old values) ---------- */
const HR_DEFAULTS = {
  appealDays: 14,
  strikeGuide: { 1: "1 strike — suspension of current position.", 2: "2 strikes — suspension or demotion.", 3: "3 strikes — removal from the department." },
  strikeSection: "§23",
  scorecard: ["Clinical competence within current scope of practice", "Radio and CAD discipline", "Documentation quality (PCR standards)", "Professionalism with patients and colleagues", "Leadership: running a scene and assigning roles (supervisory ranks)"],
  specialisations: ["FTP", "Food Safety", "MODD", "Forensic", "Surgeon", "Therapist", "Find & Save: Ground", "Find & Save: Water", "Find & Save: Bike", "Find & Save: Air", "CID"],
};
const hrRules = (s) => {
  const h = (s && s.hr) || {};
  return {
    appealDays: Number.isInteger(h.appealDays) ? h.appealDays : HR_DEFAULTS.appealDays,
    strikeGuide: { ...HR_DEFAULTS.strikeGuide, ...(h.strikeGuide || {}) },
    strikeSection: h.strikeSection || HR_DEFAULTS.strikeSection,
    scorecard: Array.isArray(h.scorecard) && h.scorecard.length ? h.scorecard : HR_DEFAULTS.scorecard,
    specialisations: Array.isArray(h.specialisations) && h.specialisations.length ? h.specialisations : HR_DEFAULTS.specialisations,
  };
};

module.exports = { save, restore, view, ConfigVersion, AREA_PERM, MODULES, modState, guard, hrRules, HR_DEFAULTS, VOLATILE };
