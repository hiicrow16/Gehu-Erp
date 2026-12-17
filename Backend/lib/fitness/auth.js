// Sign-in passes for Hiicrow Fitness. They are signed with a key of their own (FITNESS_JWT_SECRET, or one
// derived from JWT_SECRET), so the college portal's protect() rejects them, and college passes are rejected here.
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const FitUser = require("../../models/fitness/FitUser");

const AUD = "hiicrow-fitness";
const key = () => process.env.FITNESS_JWT_SECRET || crypto.createHmac("sha256", process.env.JWT_SECRET || "dev-only-secret").update("hiicrow-fitness-v1").digest("hex");
const issue = (u) => jwt.sign({ fid: String(u._id), v: u.tokenVersion || 0 }, key(), { audience: AUD, expiresIn: "30d" });

const cache = new Map(); // id -> { user, at }
const TTL = 20e3;
const forget = (id) => cache.delete(String(id));
async function load(id) {
  const hit = cache.get(String(id));
  if (hit && Date.now() - hit.at < TTL) return hit.user;
  const user = await FitUser.findById(id).select("username name status tokenVersion isPrivate linkedUser avatar settings").lean();
  if (cache.size > 5000) cache.clear();
  cache.set(String(id), { user, at: Date.now() });
  return user;
}

// who is asking: the FitUser, or null. Suspended and banned accounts count as signed out.
async function whoAmI(req) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return { user: null };
  let p;
  try { p = jwt.verify(h.slice(7), key(), { audience: AUD }); } catch { return { user: null, bad: true }; }
  const user = await load(p.fid);
  if (!user || (user.tokenVersion || 0) !== p.v) return { user: null, bad: true };
  if (user.status !== "active") return { user: null, blocked: user.status };
  return { user };
}
const need = (req, res, next) => whoAmI(req).then(({ user, blocked }) => {
  if (!user) return res.status(401).json({ success: false, message: blocked ? `This account is ${blocked}. Contact the site admins.` : "Please sign in to Hiicrow Fitness.", signin: true });
  req.fit = user; next();
}).catch(next);
const maybe = (req, res, next) => whoAmI(req).then(({ user }) => { req.fit = user; next(); }).catch(next);

module.exports = { issue, need, maybe, forget, key, AUD };
