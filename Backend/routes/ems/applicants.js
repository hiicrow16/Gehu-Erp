// Applicants and citizens without an account (docs/ems.md "Recruitment" and "Medical certificates"):
//  - Sign in with Discord on the apply form, so the Discord ID on an application is real. Needs, on the server only:
//      DISCORD_CLIENT_ID      the bot's application ID (Developer Portal → your application → OAuth2 → Client ID)
//      DISCORD_CLIENT_SECRET  that page's Client Secret (never shown or logged)
//    and the redirect https://<site>/ems/api/v1/apply/discord/callback added under OAuth2 → Redirects. Only the
//    "identify" scope is asked for. An optional required role is checked with the bot (it must be in that server).
//  - Each applicant gets a private status link: their status, and an interview slot to book once in Interview.
//  - Recruiters open interview slots; a booking puts the interview on the calendar.
//  - Citizens ask for a medical certificate (clearance, fitness); a doctor schedules and issues it, and anyone can
//    check it with the public certificate check.
//  - The bot messages the applicant/citizen on Discord when something changes (if it shares a server with them).
const express = require("express");
const crypto = require("crypto");
const pub = express.Router();
const router = express.Router();
const A = require("../../lib/ems/auth");
const { need, wrap, str, OID } = A;
const { User, next: counter } = require("../../models/ems/core");
const { Application, Interview, MedRequest, Event } = require("../../models/ems/hr");
const DC = require("../../lib/ems/discord");
const N = require("../../lib/ems/notify");
const captcha = require("../../lib/captcha");
const { rateLimit } = require("../../lib/rateLimit");
const iso = (d) => (d ? new Date(d).toISOString() : null);

const SITE = () => (process.env.EMS_SITE_URL || "https://hiicrow.site").replace(/\/$/, "");
const OAUTH = () => (process.env.DISCORD_OAUTH_BASE || "https://discord.com").replace(/\/$/, ""); // tests point this at a stand-in
const API = () => (process.env.DISCORD_API_BASE || "https://discord.com/api/v10").replace(/\/$/, "");
const clientId = () => String(process.env.DISCORD_CLIENT_ID || "").trim();
const clientSecret = () => String(process.env.DISCORD_CLIENT_SECRET || "").trim();
const configured = () => /^\d{15,22}$/.test(clientId()) && clientSecret().length >= 16;
const REDIRECT = () => SITE() + "/ems/api/v1/apply/discord/callback";
const PROD = process.env.NODE_ENV === "production";
const COOKIE = "phmc_ems_applicant", STATE = "phmc_ems_dcstate";
const KEY = () => crypto.createHash("sha256").update("ems-applicant:" + String(process.env.JWT_SECRET || "")).digest();
const sign = (obj) => { const p = Buffer.from(JSON.stringify(obj)).toString("base64url"); return p + "." + crypto.createHmac("sha256", KEY()).update(p).digest("base64url"); };
const unsign = (v) => {
  const [p, s] = String(v || "").split(".");
  if (!p || !s || !A.same(s, crypto.createHmac("sha256", KEY()).update(p).digest("base64url"))) return null;
  try { const o = JSON.parse(Buffer.from(p, "base64url").toString()); return o.exp > Date.now() ? o : null; } catch { return null; }
};
const cookie = (req, name) => { for (const x of String(req.headers.cookie || "").split(";")) { const i = x.indexOf("="); if (i > 0 && x.slice(0, i).trim() === name) return decodeURIComponent(x.slice(i + 1).trim()); } return ""; };
const setCookie = (res, name, val, maxAge) => res.append("Set-Cookie", `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${PROD ? "; Secure" : ""}`);

// the Discord account this browser signed in with on the apply form (1 hour), or null
const applicantOf = (req) => unsign(cookie(req, COOKIE));
// what the apply form needs to know
function discordInfo(s, req) {
  const r = s.recruitment || {}, me = applicantOf(req), mode = configured() ? r.discordLogin || "off" : "off";
  return { mode, available: configured(), role: r.roleId ? r.roleName || "the required role" : "", me: me ? { id: me.id, name: me.name, username: me.username, hasRole: me.hasRole } : null };
}
// throws unless this application may be sent; returns the verified Discord identity or null
function checkApplicant(s, req) {
  const info = discordInfo(s, req), me = applicantOf(req);
  if (info.mode === "required") need(me, "Sign in with Discord first (button at the top of the form).", 403);
  if (me && (s.recruitment || {}).roleId) need(me.hasRole, `You need the ${info.role} role on our Discord server before you can apply.`, 403);
  return info.mode === "off" ? null : me;
}

pub.get("/apply/discord/start", wrap(async (req, res) => {
  if (!configured()) return res.redirect(302, "/ems/apply?dc=unavailable");
  const state = A.secret(18);
  setCookie(res, STATE, state, 600);
  const q = new URLSearchParams({ response_type: "code", client_id: clientId(), scope: "identify", redirect_uri: REDIRECT(), state, prompt: "none" });
  res.redirect(302, `${OAUTH()}/oauth2/authorize?${q}`);
}));
const post = async (url, form) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form), signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error("Discord said " + r.status); return j;
};
pub.get("/apply/discord/callback", rateLimit({ windowMs: 10 * 60e3, max: 30, message: "Too many tries. Wait a few minutes." }), async (req, res) => {
  const back = (x) => res.redirect(302, "/ems/apply?dc=" + x);
  try {
    setCookie(res, STATE, "", 0);
    const st = cookie(req, STATE);
    if (req.query.error) return back("cancelled");
    if (!configured() || !st || !A.same(st, String(req.query.state || "")) || !req.query.code) return back("failed");
    const tok = await post(API() + "/oauth2/token", { client_id: clientId(), client_secret: clientSecret(), grant_type: "authorization_code", code: String(req.query.code), redirect_uri: REDIRECT() });
    const r = await fetch(API() + "/users/@me", { headers: { Authorization: "Bearer " + tok.access_token }, signal: AbortSignal.timeout(8000) });
    const u = await r.json().catch(() => ({})); if (!r.ok || !/^\d{15,22}$/.test(String(u.id || ""))) return back("failed");
    const s = await A.settings(), R = s.recruitment || {};
    let hasRole = true;
    if (R.roleId && R.guildId) {
      try { const m = await DC.call("GET", `/guilds/${R.guildId}/members/${u.id}`); hasRole = (m.roles || []).includes(R.roleId); } catch (e) { hasRole = false; }
    }
    setCookie(res, COOKIE, sign({ id: String(u.id), username: str(u.username, 40), name: str(u.global_name || u.username, 60), hasRole, exp: Date.now() + 3600e3 }), 3600);
    back(hasRole ? "ok" : "norole");
  } catch (e) { console.error("EMS Discord sign-in:", e.message); back("failed"); }
});
pub.post("/apply/discord/signout", (req, res) => { setCookie(res, COOKIE, "", 0); res.json({ success: true }); });

/* ---------- telling applicants and citizens on Discord ---------- */
async function dm(discordId, content) {
  if (!/^\d{15,22}$/.test(String(discordId || ""))) return { ok: false, error: "No Discord ID." };
  try {
    const ch = await DC.call("POST", "/users/@me/channels", { recipient_id: String(discordId) });
    await DC.call("POST", `/channels/${ch.id}/messages`, { content: String(content).slice(0, 1900), allowed_mentions: { parse: [] } });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}
// a message to the applicant (never throws); recorded on the application so recruiters see whether it arrived
async function tellApplicant(a, what) {
  try {
    const app = await Application.findById(a._id).select("+statusKey"); if (!app || !app.discordId) return null;
    const s = await A.settings(), short = (s.hospital && s.hospital.short) || "EMS";
    const link = app.statusKey ? `${SITE()}/ems/apply/status/${app.statusKey}` : "";
    const text = {
      received: `Hello ${app.fullName}, ${short} received your application ${app.ref}. Follow it here: ${link}`,
      Interview: `Good news, ${app.fullName}: your ${short} application ${app.ref} moved to the interview stage. Pick an interview time here: ${link}`,
      Rejected: `Hello ${app.fullName}, your ${short} application ${app.ref} was not accepted this time.${app.decisionNote ? " Reason: " + app.decisionNote : ""} Thank you for applying.`,
      Accepted: `Welcome to ${short}, ${app.fullName}! Your application ${app.ref} was accepted. Command will send you your sign-in link.`,
      booked: `Your ${short} interview is booked. Details and changes: ${link}`,
      cancelled: `Your ${short} interview slot was cancelled by command. Pick a new time here: ${link}`,
    }[what];
    if (!text) return null;
    const r = await dm(app.discordId, text);
    await Application.updateOne({ _id: app._id }, { $push: { told: { $each: [{ at: new Date(), what, ok: r.ok, error: r.error || "" }], $slice: -20 } } });
    return r;
  } catch (e) { return { ok: false, error: e.message }; }
}

/* ---------- the applicant's status page ---------- */
const byKey = async (key) => {
  need(/^[A-Za-z0-9_-]{20,60}$/.test(String(key || "")), "This link isn't valid.", 404);
  const a = await Application.findOne({ statusKey: key }); need(a, "This link isn't valid.", 404); return a;
};
const slotView = (x) => ({ id: String(x._id), startsAt: iso(x.startsAt), minutes: x.minutes, location: x.location, interviewer: x.interviewerName });
pub.get("/apply/status/:key", rateLimit({ windowMs: 60e3, max: 30, message: "Too many checks. Wait a minute." }), wrap(async (req, res) => {
  const a = await byKey(req.params.key), now = new Date();
  const mine = await Interview.findOne({ application: a._id, startsAt: { $gt: new Date(now - 3 * 3600e3) } }).lean();
  const open = a.status === "Interview" && !mine ? await Interview.find({ application: null, startsAt: { $gt: new Date(+now + 3600e3) } }).sort({ startsAt: 1 }).limit(40).lean() : [];
  const s = await A.settings();
  res.json({ success: true, hospital: require("./views").publicSettings(s), application: { ref: a.ref, fullName: a.fullName, status: a.status, createdAt: iso(a.createdAt), decisionNote: a.status === "Rejected" ? a.decisionNote : "", score: a.score },
    interview: mine ? slotView(mine) : null, slots: open.map(slotView), timezone: s.timezone || "Asia/Kolkata" });
}));
async function bookSlot(a, slotId, byName) {
  need(a.status === "Interview", "Interviews can only be booked once your application is in the interview stage.", 409);
  need(OID.test(String(slotId || "")), "Pick a time.");
  need(!(await Interview.exists({ application: a._id, startsAt: { $gt: new Date() } })), "You already have an interview booked. Cancel it first to pick another time.", 409);
  const x = await Interview.findOneAndUpdate({ _id: slotId, application: null, startsAt: { $gt: new Date(Date.now() + 3600e3) } }, { $set: { application: a._id, bookedAt: new Date() } }, { returnDocument: "after" });
  need(x, "That time was just taken or has passed. Pick another.", 409);
  const ev = await Event.create({ title: `Interview: ${a.fullName} (${a.ref})`, kind: "Interview", startsAt: x.startsAt, endsAt: new Date(+x.startsAt + x.minutes * 60e3), location: x.location, description: `Applicant interview, booked by ${byName}. Application: /ems/recruitment/${a._id}`, createdBy: x.interviewer });
  x.event = ev._id; await x.save();
  a.notes.push({ by: null, byName: "EMS Command", text: `Interview booked for ${x.startsAt.toISOString().slice(0, 16).replace("T", " ")} UTC with ${x.interviewerName} (by ${byName})` }); await a.save();
  await N.safe(N.notify([x.interviewer], { kind: "recruitment", title: `Interview booked: ${a.fullName}`, body: `${a.ref} · ${x.location || ""}`, link: "/ems/recruitment/" + a._id }));
  return x;
}
async function freeSlot(x) {
  if (x.event) await Event.deleteOne({ _id: x.event });
  x.application = null; x.bookedAt = null; x.event = null; await x.save();
}
pub.post("/apply/status/:key/book", rateLimit({ windowMs: 60e3, max: 10, message: "Too many tries. Wait a minute." }), wrap(async (req, res) => {
  const a = await byKey(req.params.key), x = await bookSlot(a, (req.body || {}).slot, "the applicant");
  tellApplicant(a, "booked");
  res.json({ success: true, interview: slotView(x) });
}));
pub.post("/apply/status/:key/cancel", rateLimit({ windowMs: 60e3, max: 10, message: "Too many tries. Wait a minute." }), wrap(async (req, res) => {
  const a = await byKey(req.params.key);
  const x = await Interview.findOne({ application: a._id, startsAt: { $gt: new Date() } }); need(x, "You have no interview booked.", 404);
  need(+x.startsAt - Date.now() > 3600e3, "Your interview starts within the hour. Contact command on Discord instead.", 409);
  await N.safe(N.notify([x.interviewer], { kind: "recruitment", title: `Interview cancelled by ${a.fullName}`, body: a.ref, link: "/ems/recruitment/" + a._id }));
  a.notes.push({ by: null, byName: "EMS Command", text: "The applicant cancelled their interview slot" }); await a.save();
  await freeSlot(x);
  res.json({ success: true });
}));

/* ---------- staff: interview slots ---------- */
router.get("/recruitment/interviews", A.can("hr.applications"), wrap(async (req, res) => {
  const list = await Interview.find({ startsAt: { $gt: new Date(Date.now() - 864e5) } }).sort({ startsAt: 1 }).limit(200).populate("application", "ref fullName").lean();
  res.json({ success: true, items: list.map((x) => ({ ...slotView(x), interviewerId: String(x.interviewer), application: x.application ? { id: String(x.application._id), ref: x.application.ref, fullName: x.application.fullName } : null })) });
}));
router.post("/recruitment/interviews", A.can("hr.applications"), wrap(async (req, res) => {
  const b = req.body || {}, start = new Date(b.startsAt), minutes = Number(b.minutes || 30), count = Number(b.count || 1);
  need(!isNaN(start) && start > new Date(), "Pick a time in the future.");
  need(Number.isInteger(minutes) && minutes >= 10 && minutes <= 180, "Length: 10 to 180 minutes.");
  need(Number.isInteger(count) && count >= 1 && count <= 12, "Slots: 1 to 12 in a row.");
  const docs = Array.from({ length: count }, (_, i) => ({ startsAt: new Date(+start + i * minutes * 60e3), minutes, location: str(b.location, 120), interviewer: req.ems.user._id, interviewerName: req.ems.user.fullName }));
  await Interview.insertMany(docs);
  await A.audit(req, "interview.slots", { type: "interview", id: "", label: `${count} slot${count > 1 ? "s" : ""} from ${start.toISOString()}` });
  res.status(201).json({ success: true, created: count });
}));
router.delete("/recruitment/interviews/:id", A.can("hr.applications"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such slot.", 404);
  const x = await Interview.findById(req.params.id); need(x, "No such slot.", 404);
  if (x.application) {
    const a = await Application.findById(x.application);
    await freeSlot(x);
    if (a) { a.notes.push({ by: req.ems.user._id, byName: req.ems.user.fullName, text: "Cancelled the booked interview slot" }); await a.save(); tellApplicant(a, "cancelled"); }
  }
  await Interview.deleteOne({ _id: x._id });
  await A.audit(req, "interview.delete", { type: "interview", id: x._id, label: x.startsAt.toISOString() });
  res.json({ success: true });
}));
router.post("/recruitment/:id/book", A.can("hr.applications"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such application.", 404);
  const a = await Application.findById(req.params.id); need(a, "No such application.", 404);
  const x = await bookSlot(a, (req.body || {}).slot, req.ems.user.fullName);
  tellApplicant(a, "booked");
  res.json({ success: true, interview: slotView(x) });
}));
router.get("/recruitment/:id/interview", A.can("hr.applications"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such application.", 404);
  const x = await Interview.findOne({ application: req.params.id, startsAt: { $gt: new Date(Date.now() - 3 * 3600e3) } }).lean();
  const a = await Application.findById(req.params.id).select("told discordVerified").lean();
  res.json({ success: true, interview: x ? slotView(x) : null, told: (a && a.told || []).slice().reverse(), discordVerified: !!(a && a.discordVerified), dmReady: !!process.env.DISCORD_BOT_TOKEN });
}));

/* ======================= citizens: medical certificates ======================= */
const MED_KINDS = ["Medical clearance", "Fitness certificate", "Psychological evaluation", "Driving fitness", "Other"];
const medView = (m) => ({ id: String(m._id), ref: m.ref, name: m.name, discordName: m.discordName, phone: m.phone, kind: m.kind, purpose: m.purpose, status: m.status, appointment: m.appointment, handledBy: m.handledByName || "", note: m.note, certCode: m.certCode, createdAt: iso(m.createdAt) });
pub.get("/medical-request", wrap(async (req, res) => {
  const s = await A.settings();
  res.json({ success: true, kinds: MED_KINDS, open: !(s.modules && s.modules.patients === false), captcha: captcha.make(), hospital: require("./views").publicSettings(s) });
}));
pub.post("/medical-request", rateLimit({ windowMs: 60 * 60e3, max: 6, message: "Too many requests from here. Try again in an hour." }), wrap(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.status(201).json({ success: true, ref: "MED-0000" });
  need(captcha.check(b.captchaToken, b.captcha), "The letters in the picture didn't match. Try the new picture.");
  const f = { name: str(b.name, 80), discordName: str(b.discordName, 40), phone: str(b.phone, 30), kind: str(b.kind, 60), purpose: str(b.purpose, 600) };
  need(f.name.length >= 3, "Enter your character's full name (it is printed on the certificate).");
  need(MED_KINDS.includes(f.kind), "Pick the kind of certificate.");
  need(f.discordName.length >= 2 || f.phone.length >= 3, "Give a Discord username or an in-city phone number so a doctor can reach you.");
  need(f.purpose.length >= 5, "Say what the certificate is for (job, licence, police application, ...).");
  need(!(await MedRequest.exists({ name: f.name, kind: f.kind, status: { $in: ["New", "Scheduled"] } })), "There's already an open request for this name and certificate.", 409);
  const key = A.secret(24), ref = "MED-" + String(await counter("emsMed")).padStart(4, "0");
  const m = await MedRequest.create({ ...f, ref, statusKey: key, ipHash: A.sha(String(req.ip || "")).slice(0, 16) });
  await A.audit(req, "medreq.new", { type: "medreq", id: m._id, label: `${ref} ${m.name}`, actorName: "Public form" });
  await N.safe(N.holders("med.requests").then((ids) => N.notify(ids, { kind: "patients", title: `Certificate request ${ref}`, body: `${m.kind} for ${m.name}`, link: "/ems/medical-requests" })));
  res.status(201).json({ success: true, ref, statusUrl: "/ems/medical/status/" + key, message: `Request ${ref} received. A doctor will contact you to arrange an examination. Keep this page's link to follow it.` });
}));
pub.get("/medical-request/status/:key", rateLimit({ windowMs: 60e3, max: 30, message: "Too many checks. Wait a minute." }), wrap(async (req, res) => {
  need(/^[A-Za-z0-9_-]{20,60}$/.test(String(req.params.key || "")), "This link isn't valid.", 404);
  const m = await MedRequest.findOne({ statusKey: req.params.key }).lean(); need(m, "This link isn't valid.", 404);
  res.json({ success: true, request: { ref: m.ref, name: m.name, kind: m.kind, status: m.status, appointment: m.appointment, note: m.status === "Declined" ? m.note : "", certCode: m.certCode, createdAt: iso(m.createdAt) } });
}));
router.get("/medical-requests", A.can("med.requests"), wrap(async (req, res) => {
  const st = req.query.status, f = st === "closed" ? { status: { $in: ["Issued", "Declined", "Cancelled"] } } : st === "all" ? {} : { status: { $in: ["New", "Scheduled"] } };
  const list = await MedRequest.find(f).sort({ createdAt: -1 }).limit(300).lean();
  res.json({ success: true, items: list.map(medView), kinds: MED_KINDS, canIssue: A.has(req, "certs.issue") || A.has(req, "med.requests") });
}));
router.post("/medical-requests/:id", A.can("med.requests"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such request.", 404);
  const m = await MedRequest.findById(req.params.id); need(m, "No such request.", 404);
  need(["New", "Scheduled"].includes(m.status), "This request is already closed.", 409);
  const b = req.body || {}, act = b.action, before = m.status;
  m.handledBy = req.ems.user._id; m.handledByName = req.ems.user.fullName;
  if (act === "schedule") { m.appointment = str(b.appointment, 200); need(m.appointment.length >= 3, "Write when and where the examination is."); m.status = "Scheduled"; }
  else if (act === "decline") { m.note = str(b.note, 600); need(m.note.length >= 3, "Give the reason (the citizen sees it)."); m.status = "Declined"; }
  else if (act === "issue") {
    const { Certificate } = require("../../models/ems/patients");
    const days = Number(b.validDays || 0); need(Number.isInteger(days) && days >= 0 && days <= 730, "Valid for: 0 (no end) to 730 days.");
    const result = str(b.result, 500); need(result.length >= 3, "Write the result of the examination (printed on the certificate).");
    const c = await Certificate.create({ citizen: true, memberName: m.name, title: m.kind, kind: "Medical", details: result, expiresAt: days ? new Date(Date.now() + days * 864e5) : null, issuedBy: req.ems.user._id, issuedByName: req.ems.user.fullName, source: { type: "medreq", id: String(m._id) } });
    m.certificate = c._id; m.certCode = require("./patients").cview(c.toObject()).code; m.status = "Issued"; m.note = result;
  } else need(false, "Pick an action.");
  await m.save();
  await A.audit(req, "medreq." + act, { type: "medreq", id: m._id, label: `${m.ref} ${m.name}` }, { status: before }, { status: m.status, cert: m.certCode || undefined });
  res.json({ success: true, request: medView(m) });
}));

module.exports = router;
module.exports.pub = pub;
module.exports.applicantOf = applicantOf;
module.exports.discordInfo = discordInfo;
module.exports.checkApplicant = checkApplicant;
module.exports.tellApplicant = tellApplicant;
module.exports.configured = configured;
module.exports.MED_KINDS = MED_KINDS;
