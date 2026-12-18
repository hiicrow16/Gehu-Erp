// HIICROW EMS Command sign-in (docs/ems.md). Completely separate from the college portal and Hiicrow Fitness:
//  - an httpOnly cookie "phmc_ems_sid" holding a random session id; only its SHA-256 is stored (emsSessions), so
//    sessions can be listed, expired and revoked;
//  - every request that changes something must send the session's CSRF token in "X-EMS-CSRF";
//  - an Authorization header (a college or fitness token) is ignored here, and EMS cookies mean nothing elsewhere.
const crypto = require("crypto");
const { User, Session, Rank, Role, Audit, Setting, CAN_SIGN_IN } = require("../../models/ems/core");
const P = require("./permissions");

const COOKIE = "phmc_ems_sid";
const PROD = process.env.NODE_ENV === "production";
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const secret = (n = 32) => crypto.randomBytes(n).toString("base64url");
const SECRET_OK = /^[A-Za-z0-9_-]{40,60}$/;
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

class Nope extends Error { constructor(m, s = 400, extra) { super(m); this.status = s; this.extra = extra; } }
const need = (ok, m, s = 400, extra) => { if (!ok) throw new Nope(m, s, extra); };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => {
  if (e instanceof Nope || (e.status && e.status < 500)) return res.status(e.status || 400).json({ success: false, message: e.message, ...(e.extra || {}) });
  if (e && e.code === 11000) return res.status(409).json({ success: false, message: "That's already taken." });
  if (e && e.name === "ValidationError") return res.status(400).json({ success: false, message: Object.values(e.errors)[0].message });
  console.error("EMS:", e);
  res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
});
const str = (v, max = 200) => String(v == null ? "" : v).trim().slice(0, max);
const OID = /^[a-f0-9]{24}$/i;

function cookieOf(req) {
  for (const p of String(req.headers.cookie || "").split(";")) { const i = p.indexOf("="); if (i > 0 && p.slice(0, i).trim() === COOKIE) return p.slice(i + 1).trim(); }
  return "";
}
let cached = null, cachedAt = 0;
async function settings(fresh) {
  if (!fresh && cached && Date.now() - cachedAt < 10e3) return cached;
  cached = await Setting.findById("main").lean() || (await Setting.create({ _id: "main" })).toObject(); cachedAt = Date.now();
  return cached;
}
settings.clear = () => { cached = null; };

async function startSession(req, res, user) {
  const s = await settings(), token = secret(), now = Date.now();
  const sess = await Session.create({
    user: user._id, tokenHash: sha(token), csrf: secret(24),
    expiresAt: new Date(now + s.security.sessionHours * 3600e3), absoluteAt: new Date(now + s.security.maxSessionDays * 86400e3),
    ip: req.ip || "", ua: str(req.headers["user-agent"], 200),
  });
  res.cookie(COOKIE, token, { httpOnly: true, secure: PROD, sameSite: "strict", path: "/ems", maxAge: s.security.maxSessionDays * 86400e3 });
  return sess;
}
const clearCookie = (res) => res.clearCookie(COOKIE, { httpOnly: true, secure: PROD, sameSite: "strict", path: "/ems" });

// every permission a member has (rank defaults, roles with what they inherit, own grants minus own denials)
async function load(user) {
  const rank = await Rank.findById(user.rank).lean();
  const roles = [], seen = new Set();
  let queue = (user.roles || []).map(String);
  while (queue.length && seen.size < 50) {
    const ids = queue.filter((id) => !seen.has(id)); ids.forEach((id) => seen.add(id));
    if (!ids.length) break;
    const found = await Role.find({ _id: { $in: ids } }).lean();
    roles.push(...found);
    queue = found.map((r) => r.inherits && String(r.inherits)).filter(Boolean);
  }
  const now = Date.now(), temp = (user.tempGrants || []).filter((g) => g && g.until && new Date(g.until) > now).map((g) => g.perm);
  const u = temp.length ? { isDirector: user.isDirector, grants: [...(user.grants || []), ...temp], denies: user.denies } : user;
  return { rank, roles, perms: P.effective(u, rank, roles) };
}

// sign-in check for every EMS route (except the few public ones)
const signedIn = wrap(async (req, res, next) => {
  const token = cookieOf(req);
  const sess = SECRET_OK.test(token) ? await Session.findOne({ tokenHash: sha(token) }) : null;
  const now = Date.now();
  if (!sess || sess.expiresAt <= now || sess.absoluteAt <= now) { if (token) clearCookie(res); throw new Nope("Please sign in.", 401); }
  const user = await User.findById(sess.user);
  if (!user || user.archived || !CAN_SIGN_IN.includes(user.status)) { await Session.deleteOne({ _id: sess._id }); clearCookie(res); throw new Nope("This account can't use EMS Command right now.", 401); }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !same(req.get("x-ems-csrf") || "", sess.csrf)) throw new Nope("Your page is out of date. Reload it and try again.", 403);
  if (now - sess.lastSeenAt > 60e3) { // keep the session alive while it's used, up to its absolute limit
    const s = await settings();
    sess.lastSeenAt = new Date(now); sess.expiresAt = new Date(Math.min(now + s.security.sessionHours * 3600e3, sess.absoluteAt.getTime()));
    await Session.updateOne({ _id: sess._id }, { $set: { lastSeenAt: sess.lastSeenAt, expiresAt: sess.expiresAt } });
  }
  const { rank, roles, perms } = await load(user);
  if (!(user.totp && user.totp.enabled) && !/^\/(auth\/(me|logout|2fa)|settings\/public|notifications)/.test(req.path)) {
    const s = await settings();
    if (require("./totp").required(s, user, perms)) throw new Nope("Set up two-factor sign-in first: My profile → Password and sessions.", 403);
  }
  req.ems = { user, rank, roles, perms, session: sess };
  next();
});
const has = (req, ...keys) => keys.every((k) => req.ems && req.ems.perms.has(k));
const can = (...keys) => (req, res, next) => (has(req, ...keys) ? next() : res.status(403).json({ success: false, message: "You don't have permission to do that." }));
const director = (req, res, next) => (req.ems && req.ems.user.isDirector ? next() : res.status(403).json({ success: false, message: "Only the Director can do that." }));

// only members below you in the hierarchy can be managed by you (the Director manages everyone but other Directors' flag)
async function outranks(req, target) {
  if (req.ems.user.isDirector) return true;
  if (target.isDirector || String(target._id) === String(req.ems.user._id)) return false;
  const tr = await Rank.findById(target.rank).select("order").lean();
  return !!(tr && req.ems.rank && req.ems.rank.order < tr.order);
}

async function audit(req, action, target = {}, before, after, note) {
  const u = req.ems && req.ems.user;
  await Audit.create({
    actor: u ? u._id : target.actor || null, actorName: u ? `${u.fullName} (${u.emsId})` : target.actorName || "", actorRank: req.ems && req.ems.rank ? req.ems.rank.name : "",
    action, targetType: target.type || "", targetId: target.id ? String(target.id) : "", targetLabel: target.label || "",
    before, after, note: note || "", ip: req.ip || "", ua: str(req.headers["user-agent"], 200),
  });
}

// password rules: 10+ characters, a letter and a number, not the username
function passwordProblem(pw, username) {
  pw = String(pw || "");
  if (pw.length < 10) return "Use at least 10 characters.";
  if (pw.length > 128) return "That password is too long.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use at least one letter and one number.";
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) return "Don't put your username in your password.";
  return "";
}

module.exports = { COOKIE, sha, secret, same, Nope, need, wrap, str, OID, settings, startSession, clearCookie, load, signedIn, has, can, director, outranks, audit, passwordProblem, cookieOf, SECRET_OK };
