// Private experiences: visitors come in with a secret link, the admin makes the links and edits the words.
// Reached as hiicrow.site/special/api/* (Netlify passes it on), so the cookies belong to the site itself.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");
const User = require("../models/User");
const { EXPERIENCES, Link, Session, Visit, Content, Media, AdminSession, Log } = require("../models/Special");
const { SCHEMA, clean, problems, mediaIds, forVisitor } = require("../special/schema");
const { rateLimit } = require("../lib/rateLimit");

const router = express.Router();
const PROD = process.env.NODE_ENV === "production";
const SECRET_OK = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes
const ID = /^[a-f0-9]{24}$/;
const ADMIN_HOURS = 4;
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const EXPIRY = { "5m": 5 * MIN, "15m": 15 * MIN, "30m": 30 * MIN, "1h": HOUR, "3h": 3 * HOUR, "6h": 6 * HOUR, "12h": 12 * HOUR, "24h": DAY, "2d": 2 * DAY, "7d": 7 * DAY, "30d": 30 * DAY };
const MAX_AHEAD = 5 * 365 * DAY;

const secret = () => crypto.randomBytes(32).toString("base64url");
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const key = Buffer.from(crypto.hkdfSync("sha256", process.env.JWT_SECRET || secret(), "special-links", "token-copy", 32));
function seal(t) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv), b = Buffer.concat([c.update(t, "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64url"); }
function unseal(s) { try { const b = Buffer.from(s, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); } catch (e) { return null; } }

function cookie(req, name) { for (const p of String(req.headers.cookie || "").split(";")) { const i = p.indexOf("="); if (i > 0 && p.slice(0, i).trim() === name) return p.slice(i + 1).trim(); } return ""; }
const setCookie = (res, name, value, ms, strict) => res.cookie(name, value, { httpOnly: true, secure: PROD, sameSite: strict ? "strict" : "lax", path: "/special", maxAge: ms });
const fail = (res, code, reason, message) => res.status(code).json({ success: false, reason, message });

router.use((req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow, noarchive", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin", Vary: "Cookie" });
  // A changing request needs a header other websites cannot add
  if (req.method !== "GET" && req.method !== "HEAD" && req.get("X-Special") !== "1") return fail(res, 403, "blocked", "Request blocked");
  next();
});

async function load(k) { const c = await Content.findOne({ key: k }).lean(); return clean(k, c && c.data); }
const experienceOnly = (req, res, next) => (EXPERIENCES.includes(req.params.exp) ? next()
  : req.body && req.body.token ? fail(res, 404, "invalid", "This link is not right") : fail(res, 401, "invalid", "Open the link you were sent")); // the same answer as a real page with a bad link

// Why a link can't be used now, or null when it can
function closed(l, now = Date.now()) { return l.revokedAt ? "revoked" : l.expiresAt && l.expiresAt.getTime() <= now ? "expired" : null; }
const usedUp = (l) => l.maxVisits !== null && l.visits >= l.maxVisits;

/* ------------------------------------------------------------------ visitors */
function device(ua = "") { const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : "Other"; return os + (/WhatsApp|Instagram|FBAN|FBAV/.test(ua) ? ", in an app" : ""); }
const openLimit = rateLimit({ windowMs: MIN, max: 240, key: (req) => "open:" + req.ip });

// POST open/:exp { token, key }: lets a browser in, or says why not
router.post("/open/:exp", openLimit, experienceOnly, async (req, res) => {
  const exp = req.params.exp, name = "sx_" + exp, body = req.body || {}, now = new Date();
  const had = cookie(req, name), s = SECRET_OK.test(had) ? await Session.findOne({ cookieHash: sha(had), experience: exp, active: true, expiresAt: { $gt: now } }) : null;
  const token = typeof body.token === "string" ? body.token : "";
  if (!token) { // a refresh: the address no longer shows the token
    if (!s) return fail(res, 401, "invalid", "Open the link you were sent");
    const l = await Link.findById(s.link), why = !l ? "revoked" : closed(l);
    return why ? fail(res, 410, why, "This link is no longer valid") : welcome(res, l, s);
  }
  if (!SECRET_OK.test(token)) return fail(res, 404, "invalid", "This link is not right");
  const link = await Link.findOne({ tokenHash: sha(token), experience: exp });
  if (!link) return fail(res, 404, "invalid", "This link is not right");
  const note = (result) => Visit.create({ link: link._id, experience: exp, result, device: device(req.get("user-agent")) }).catch(() => {});
  const why = closed(link); if (why) { await note(why); return fail(res, 410, why, "This link is no longer valid"); }
  if (s && s.link.equals(link._id)) return welcome(res, link, s); // same browser: not a new visit

  const browserKey = typeof body.key === "string" && SECRET_OK.test(body.key) ? body.key : secret(), keyHash = sha(browserKey), fresh = secret();
  const hours = (await load("settings")).links.sessionHours, until = new Date(Math.min(now.getTime() + hours * HOUR, link.expiresAt ? link.expiresAt.getTime() : Infinity));
  // the reply to an earlier try was lost: let the same browser continue
  const again = () => Session.findOneAndUpdate({ link: link._id, keyHash, active: true, expiresAt: { $gt: now } }, { cookieHash: sha(fresh) }, { returnDocument: "after" });
  let session = await again();
  if (!session) {
    await Session.deleteOne({ link: link._id, keyHash, $or: [{ expiresAt: { $lte: now } }, { active: false, createdAt: { $lt: new Date(now - 15e3) } }] });
    try { session = await Session.create({ link: link._id, experience: exp, cookieHash: sha(fresh), keyHash, expiresAt: until }); } catch (e) { if (e.code !== 11000) throw e; return fail(res, 409, "busy", "Still opening"); }
    // the one place a visit is counted: checks and adds in a single step, so two people cannot share the last visit
    const won = await Link.findOneAndUpdate({ _id: link._id, revokedAt: null, $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }, { $or: [{ maxVisits: null }, { $expr: { $lt: ["$visits", "$maxVisits"] } }] }] }, { $inc: { visits: 1 }, $set: { lastVisitAt: now } }, { returnDocument: "after" });
    if (!won) { await Session.deleteOne({ _id: session._id }); await note("used-up"); return fail(res, 410, "used-up", "This link has been used"); }
    session.active = true; await session.save(); await note("opened");
  }
  setCookie(res, name, fresh, session.expiresAt - now);
  return welcome(res, link, session);
});
function welcome(res, link, s) { const end = Math.min(s.expiresAt.getTime(), link.expiresAt ? link.expiresAt.getTime() : Infinity); res.json({ success: true, msLeft: end - Date.now(), run: sha("run" + s.link).slice(0, 16) }); }

// Everything below needs a browser that was let in (or the admin, previewing). The link is checked every time.
async function visitor(req, res, next) {
  const exp = req.params.exp;
  if (req.query.preview === "1") { const a = await adminOf(req); if (a) { req.preview = true; return next(); } return fail(res, 401, "invalid", "Sign in to preview"); }
  const c = cookie(req, "sx_" + exp), s = SECRET_OK.test(c) ? await Session.findOne({ cookieHash: sha(c), experience: exp, active: true, expiresAt: { $gt: new Date() } }).lean() : null;
  if (!s) return fail(res, 401, "invalid", "Open the link you were sent");
  const l = await Link.findById(s.link), why = !l ? "revoked" : closed(l);
  if (why) return fail(res, 410, why, "This link is no longer valid");
  next();
}
router.get("/x/:exp/alive", experienceOnly, visitor, (req, res) => res.json({ success: true }));
router.get("/x/:exp/content", experienceOnly, visitor, async (req, res) => {
  const [data, set] = await Promise.all([load(req.params.exp), load("settings")]);
  res.json({ success: true, content: forVisitor(req.params.exp, data, set.people) });
});

const DIR = path.join(__dirname, "..", "special"), files = new Map();
function code(names) { const k = names.join("+"); if (PROD && files.has(k)) return files.get(k); const t = names.map((n) => fs.readFileSync(path.join(DIR, n), "utf8")).join("\n"); files.set(k, t); return t; }
router.get("/x/:exp/app.js", experienceOnly, visitor, (req, res) => res.type("text/javascript").send(code(["engine.js", req.params.exp + ".js"])));
router.get("/x/:exp/app.css", experienceOnly, visitor, (req, res) => res.type("text/css").send(code(["engine.css", req.params.exp + ".css"])));
function sendMedia(req, res, m) {
  if (!m) return fail(res, 404, "unknown", "Not found");
  const b = Buffer.from(m.data.buffer || m.data), r = /^bytes=(\d+)-(\d*)$/.exec(req.get("range") || "");
  res.set({ "Content-Type": m.contentType, "Content-Disposition": "inline", "Accept-Ranges": "bytes", "Content-Security-Policy": "default-src 'none'" });
  if (!r) return res.send(b); // iPhones ask for music in pieces
  const a = +r[1], z = Math.min(r[2] ? +r[2] : b.length - 1, b.length - 1); if (a > z) return res.status(416).end();
  res.status(206).set("Content-Range", `bytes ${a}-${z}/${b.length}`).end(b.subarray(a, z + 1));
}
router.get("/x/:exp/media/:id", experienceOnly, visitor, async (req, res) => {
  if (!ID.test(req.params.id) || !mediaIds(req.params.exp, await load(req.params.exp)).has(req.params.id)) return fail(res, 404, "unknown", "Not found"); // only this experience's own
  sendMedia(req, res, await Media.findById(req.params.id).lean());
});

/* ------------------------------------------------------------------ admin */
const allowed = () => (process.env.SPECIAL_ADMINS || "").split(",").map((x) => x.trim()).filter(Boolean);
const mayManage = (u) => !!u && u.isActive !== false && u.role === "admin" && (!allowed().length || allowed().includes(u.username));
async function adminOf(req) {
  const c = cookie(req, "sx_admin"); if (!SECRET_OK.test(c)) return null;
  const s = await AdminSession.findOne({ cookieHash: sha(c), expiresAt: { $gt: new Date() } }).lean(); if (!s) return null;
  const u = await User.findById(s.user).select("username role isActive").lean(); return mayManage(u) ? { name: u.username, session: s } : null; // the role is read fresh each time
}
const log = (req, action, detail) => Log.create({ who: req.admin ? req.admin.name : "", action, detail, ip: req.ip }).catch((e) => console.error("Special log failed:", e.message));

const loginLimit = rateLimit({ windowMs: 15 * MIN, max: 10, message: "Too many tries. Wait 15 minutes.", key: (req) => "special:" + req.ip + ":" + String((req.body && req.body.username) || "").toLowerCase() });
const bcrypt = require("bcryptjs"), NOBODY = bcrypt.hashSync(secret(), 10);
router.post("/admin/login", loginLimit, async (req, res) => {
  const username = String((req.body && req.body.username) || "").trim(), password = String((req.body && req.body.password) || "");
  const u = username ? await User.findOne({ username, isActive: true }) : null;
  const right = u ? await u.comparePassword(password) : (await bcrypt.compare(password, NOBODY), false); // same time either way
  if (!right || !mayManage(u)) { req.admin = { name: username.slice(0, 60) }; await log(req, "sign-in refused", ""); return fail(res, 401, "login", "That username or password isn't right"); }
  const c = secret(); await AdminSession.create({ user: u._id, cookieHash: sha(c), expiresAt: new Date(Date.now() + ADMIN_HOURS * HOUR) });
  setCookie(res, "sx_admin", c, ADMIN_HOURS * HOUR, true); req.admin = { name: u.username }; await log(req, "signed in", ""); res.json({ success: true });
});

const admin = express.Router(); router.use("/admin", admin);
admin.use(async (req, res, next) => { req.admin = await adminOf(req); return req.admin ? next() : fail(res, 401, "login", "Sign in first"); });
admin.get("/app.js", (req, res) => res.type("text/javascript").send(code(["admin.js"])));
admin.get("/app.css", (req, res) => res.type("text/css").send(code(["admin.css"])));
admin.post("/logout", async (req, res) => { await AdminSession.deleteOne({ _id: req.admin.session._id }); res.clearCookie("sx_admin", { path: "/special" }); await log(req, "signed out", ""); res.json({ success: true }); });

function statusOf(l, now) {
  const why = closed(l, now); if (why) return why; if (usedUp(l)) return "expired";
  if (l.expiresAt) { const left = l.expiresAt - now, whole = l.expiresAt - l.createdAt; if (left <= Math.min(HOUR, whole / 4)) return "expiring"; }
  return "active";
}
function show(l, now = Date.now()) {
  return { id: l._id, experience: l.experience, note: l.note, createdAt: l.createdAt, expiresAt: l.expiresAt, msLeft: l.expiresAt ? Math.max(0, l.expiresAt - now) : null, status: statusOf(l, now), usedUp: usedUp(l),
    visits: l.visits, maxVisits: l.maxVisits, lastVisitAt: l.lastVisitAt || null, token: closed(l, now) ? null : unseal(l.tokenEnc) };
}
// the choices sent by the admin, or a sentence saying what is wrong. Times are worked out here, on the server's clock.
function read(b) {
  const out = { note: String(b.note || "").trim().slice(0, 80), durationMs: null, expiresAt: null, maxVisits: null }, now = Date.now();
  if (b.expiry === "never") { if (b.confirmNever !== true) return "Tick the box to confirm a link that never expires."; }
  else if (b.expiry === "date") { const t = Date.parse(b.date); if (!Number.isFinite(t) || t < now + MIN) return "Choose a time in the future."; if (t > now + MAX_AHEAD) return "That date is too far away."; out.expiresAt = new Date(t); }
  else { const ms = b.expiry === "custom" ? Number(b.minutes) * MIN : Object.hasOwn(EXPIRY, b.expiry) ? EXPIRY[b.expiry] : NaN; if (!Number.isFinite(ms) || ms < MIN || ms > MAX_AHEAD) return "Choose how long the link works."; out.durationMs = ms; out.expiresAt = new Date(now + ms); }
  if (b.maxVisits !== null && b.maxVisits !== undefined && b.maxVisits !== "") { const n = Number(b.maxVisits); if (!Number.isInteger(n) || n < 1 || n > 10000) return "Visits must be a whole number from 1 to 10,000."; out.maxVisits = n; }
  return out;
}
async function make(req, fields) { const t = secret(); return Link.create({ ...fields, tokenHash: sha(t), tokenEnc: seal(t), createdBy: req.admin.name }); }

const makeLimit = rateLimit({ windowMs: 10 * MIN, max: 60, key: (req) => "make:" + req.ip });
admin.get("/links", async (req, res) => { const l = await Link.find().sort({ createdAt: -1 }).limit(300); res.json({ success: true, now: Date.now(), links: l.map((x) => show(x)) }); });
admin.post("/links", makeLimit, async (req, res) => {
  const b = req.body || {}; if (!EXPERIENCES.includes(b.experience)) return fail(res, 400, "input", "Choose an experience.");
  const f = read(b); if (typeof f === "string") return fail(res, 400, "input", f);
  const bad = problems(b.experience, await load(b.experience)); if (bad.length) return fail(res, 400, "input", "Finish editing this experience first. " + bad[0]);
  const words = JSON.stringify(await load(b.experience)), who = (await load("settings")).people, none = Object.entries({ her: "her name", nick: "her nickname", me: "your name", mynick: "your nickname" }).filter(([k]) => words.includes(`{${k}}`) && !who[k].trim()).map(([, t]) => t);
  if (none.length) return fail(res, 400, "input", `Add ${none.join(" and ")} in Settings first. The messages use it.`);
  const l = await make(req, { experience: b.experience, ...f }); await log(req, "made a link", `${l.experience}, ${l.expiresAt ? "until " + l.expiresAt.toISOString() : "never expires"}, visits: ${l.maxVisits || "no limit"}`); res.json({ success: true, link: show(l) });
});
const oneLink = async (req, res, next) => { req.link = ID.test(req.params.id) ? await Link.findById(req.params.id) : null; return req.link ? next() : fail(res, 404, "unknown", "That link is gone"); };
async function revoke(l, replacedBy) { await Link.updateOne({ _id: l._id, revokedAt: null }, { revokedAt: new Date(), ...(replacedBy ? { replacedBy } : {}) }); await Session.deleteMany({ link: l._id }); }
admin.post("/links/:id/revoke", oneLink, async (req, res) => { await revoke(req.link); await log(req, "revoked a link", `${req.link.experience} ${req.link._id}`); res.json({ success: true }); });
admin.post("/links/:id/regenerate", makeLimit, oneLink, async (req, res) => {
  const o = req.link, now = Date.now(), never = !o.expiresAt, ms = o.durationMs || EXPIRY[(await load("settings")).links.defaultExpiry];
  const dated = !o.durationMs && o.expiresAt && o.expiresAt > now; // an exact date that is still ahead is kept
  const l = await make(req, { experience: o.experience, note: o.note, maxVisits: o.maxVisits, durationMs: never || dated ? null : ms, expiresAt: never ? null : dated ? o.expiresAt : new Date(now + ms) });
  await revoke(o, l._id); await log(req, "replaced a link", `${o.experience} ${o._id} with ${l._id}`); res.json({ success: true, link: show(l) });
});
admin.get("/links/:id/history", oneLink, async (req, res) => res.json({ success: true, visits: await Visit.find({ link: req.link._id }).sort({ at: -1 }).limit(100).select("-_id result device at").lean() }));
admin.get("/history", async (req, res) => {
  const [visits, log_] = await Promise.all([Visit.find().sort({ at: -1 }).limit(150).lean(), Log.find().sort({ at: -1 }).limit(150).select("-_id who action detail at").lean()]);
  const notes = new Map((await Link.find({ _id: { $in: visits.map((v) => v.link) } }).select("note").lean()).map((l) => [String(l._id), l.note]));
  res.json({ success: true, log: log_, visits: visits.map((v) => ({ experience: v.experience, note: notes.get(String(v.link)) || "", result: v.result, device: v.device, at: v.at })) });
});

admin.get("/content", async (req, res) => { const out = {}; for (const k of Object.keys(SCHEMA)) out[k] = await load(k); res.json({ success: true, schema: SCHEMA, content: out }); });
admin.put("/content/:key", async (req, res) => {
  const k = req.params.key; if (!Object.hasOwn(SCHEMA, k)) return fail(res, 404, "unknown", "Not found");
  const data = clean(k, req.body && req.body.data), bad = problems(k, data); if (bad.length) return res.status(400).json({ success: false, reason: "input", message: bad[0], problems: bad });
  await Content.findOneAndUpdate({ key: k }, { data }, { upsert: true }); await log(req, "saved", k); res.json({ success: true, data });
});
admin.delete("/content/:key", async (req, res) => { const k = req.params.key; if (!Object.hasOwn(SCHEMA, k)) return fail(res, 404, "unknown", "Not found"); await Content.deleteOne({ key: k }); await log(req, "went back to the starter words", k); res.json({ success: true, data: clean(k) }); });

const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }).single("file");
// the file's real kind, from its first bytes
function kindOf(b) {
  const a = (i, n) => b.toString("latin1", i, i + n); if (!b || b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["photo", "image/jpeg"]; if (b[0] === 0x89 && a(1, 3) === "PNG") return ["photo", "image/png"]; if (a(0, 4) === "RIFF" && a(8, 4) === "WEBP") return ["photo", "image/webp"];
  if (a(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return ["music", "audio/mpeg"]; if (a(4, 4) === "ftyp" && /M4A|mp4|isom/.test(a(8, 4))) return ["music", "audio/mp4"]; if (a(0, 4) === "OggS") return ["music", "audio/ogg"];
  return null;
}
admin.get("/media", async (req, res) => res.json({ success: true, media: await Media.find().sort({ createdAt: -1 }).select("kind name size createdAt").lean() }));
admin.post("/media", makeLimit, (req, res, next) => parser(req, res, (e) => (e ? fail(res, 400, "input", e.code === "LIMIT_FILE_SIZE" ? "That file is over 10 MB." : "The upload didn't work.") : next())), async (req, res) => {
  const f = req.file, k = f && kindOf(f.buffer); if (!k) return fail(res, 400, "input", "Use a JPG, PNG or WEBP photo, or an MP3, M4A or OGG song.");
  const m = await Media.create({ kind: k[0], contentType: k[1], name: String(req.body.name || f.originalname || "").slice(0, 120), size: f.size, data: f.buffer }); await log(req, "uploaded", `${k[0]} ${m.name}`); res.json({ success: true, media: { _id: m._id, kind: m.kind, name: m.name, size: m.size } });
});
admin.get("/media/:id", async (req, res) => sendMedia(req, res, ID.test(req.params.id) ? await Media.findById(req.params.id).lean() : null));
admin.delete("/media/:id", async (req, res) => {
  const id = req.params.id; if (!ID.test(id)) return fail(res, 404, "unknown", "Not found");
  for (const k of EXPERIENCES) { const d = await load(k); for (const s of SCHEMA[k]) if (s.activity) d[s.k].on = true; if (mediaIds(k, d).has(id)) return fail(res, 409, "input", `This is still used in ${k}. Take it out there first.`); }
  await Media.deleteOne({ _id: id }); await log(req, "deleted a file", id); res.json({ success: true });
});

module.exports = router;
