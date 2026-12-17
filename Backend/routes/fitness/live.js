// Phase E: live location sharing. /api/fitness/live (owner, signed in) and /api/fitness/live/view/:token (anyone with
// the link). Nothing is shared unless the person starts it, and it always stops by itself.
const crypto = require("crypto");
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitLiveShare = require("../../models/fitness/FitLiveShare");
const geo = require("../../lib/fitness/geo");
const mail = require("../../lib/fitness/mail");
const { need: signedIn } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");

const HOURS = [1, 2, 4, 8, 12];
const MAX_TRAIL = 3000;
const startLimit = rateLimit({ windowMs: 60 * 60e3, max: 10, message: "That's a lot of live links in an hour. Try again later.", key: (req) => "u" + req.fit._id });
const pingLimit = rateLimit({ windowMs: 60e3, max: 30, message: "Too many updates.", key: (req) => "u" + req.fit._id });
const mailLimit = rateLimit({ windowMs: 60 * 60e3, max: 3, message: "The link was sent a few times already. Share it another way.", key: (req) => "u" + req.fit._id });
const viewLimit = rateLimit({ windowMs: 10 * 60e3, max: 200, message: "Too many requests. Wait a minute." });
const live = (s) => s && !s.endedAt && s.expiresAt > new Date();
const mine = (s) => ({ id: String(s._id), path: "/fitness/live/" + s.token, sport: s.sport, event: s.event ? String(s.event) : null, expiresAt: s.expiresAt, startedAt: s.createdAt, last: s.last ? { at: s.last.at } : null });
// ending wipes the positions at once
async function end(filter) {
  await FitLiveShare.updateMany({ ...filter, endedAt: null }, { $set: { endedAt: new Date(), last: null, trail: [], deleteAt: new Date(Date.now() + 864e5) } });
}
router.end = end;

router.post("/", signedIn, startLimit, wrap(async (req, res) => {
  const b = req.body || {}, hours = Number(b.hours);
  need(HOURS.includes(hours), "Pick how long to share: 1, 2, 4, 8 or 12 hours.");
  await end({ owner: req.fit._id }); // one link at a time: starting again replaces the old one
  const expiresAt = new Date(Date.now() + hours * 3600e3);
  const event = b.event ? await require("./clubs").liveEventOk(req.fit._id, b.event) : null; // also on that event's group map, by choice
  const s = await FitLiveShare.create({ owner: req.fit._id, event, token: crypto.randomBytes(24).toString("base64url"), sport: FitUser.SPORTS.includes(b.sport) ? b.sport : "Run", expiresAt, deleteAt: new Date(expiresAt.getTime() + 864e5) });
  res.status(201).json({ success: true, share: mine(s), message: `Sharing your live location for ${hours} hour${hours > 1 ? "s" : ""}.` });
}));
router.get("/", signedIn, wrap(async (req, res) => {
  const s = await FitLiveShare.findOne({ owner: req.fit._id, endedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
  res.json({ success: true, share: s ? mine(s) : null });
}));
async function myLive(req) {
  need(OID.test(req.params.id), "That live link doesn't exist.", 404);
  const s = await FitLiveShare.findOne({ _id: req.params.id, owner: req.fit._id });
  need(s, "That live link doesn't exist.", 404);
  return s;
}
router.post("/:id/ping", signedIn, pingLimit, wrap(async (req, res) => {
  const s = await myLive(req);
  need(live(s), "This live link has ended.", 410);
  const b = req.body || {}, lat = Number(b.lat), lng = Number(b.lng), acc = Number(b.acc);
  need(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180, "Bad position.");
  if (!(acc >= 0 && acc <= 200)) return res.json({ success: true, kept: false, reason: "too rough" }); // a fix this rough would only mislead
  const now = Date.now(), p = [lat, lng];
  if (s.last) {
    const dt = (now - s.last.at.getTime()) / 1000, d = geo.dist([s.last.lat, s.last.lng], p);
    if (dt < 4) return res.json({ success: true, kept: false, reason: "too soon" });
    if (d / dt > 100) return res.json({ success: true, kept: false, reason: "jump" }); // faster than any of our sports: a bad fix
  }
  const t = Math.round((now - s.createdAt.getTime()) / 1000), prev = s.trail[s.trail.length - 1];
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  if (!prev || geo.dist(prev, p) >= 5 || t - prev[2] >= 60) {
    s.trail.push([r6(lat), r6(lng), t]);
    if (s.trail.length > MAX_TRAIL) s.trail = s.trail.filter((x, i) => i % 2 === 0 || i === s.trail.length - 1); // thin out the old part
  }
  s.last = { lat: r6(lat), lng: r6(lng), acc: Math.round(acc), at: new Date(now) };
  await s.save();
  res.json({ success: true, kept: true, expiresAt: s.expiresAt });
}));
router.post("/:id/end", signedIn, wrap(async (req, res) => {
  const s = await myLive(req);
  await end({ _id: s._id });
  res.json({ success: true, message: "Stopped sharing your location." });
}));
// email the link to my emergency contact (Brevo's free plan, if this site has it set up)
router.post("/:id/send", signedIn, mailLimit, wrap(async (req, res) => {
  const s = await myLive(req);
  need(live(s), "This live link has ended.", 410);
  const u = await FitUser.findById(req.fit._id).select("username name emergency");
  need(u.emergency && u.emergency.email, "Add your emergency contact's email in Settings → Safety first.");
  need(mail.ready(), "Email isn't set up on this site. Copy the link and send it yourself.", 503);
  const who = u.name || "@" + u.username, until = s.expiresAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });
  await mail.send(u.emergency.email, `${who} is sharing their live location with you`,
    `Hi ${u.emergency.name},\n\n${who} is out on a ${s.sport.toLowerCase()} and chose to share their live location with you until ${until} (India time).\n\nSee where they are: ${mail.site()}/fitness/live/${s.token}\n\nThe link stops working when they finish. If you're worried about their safety, call them, or the emergency number 112.\n\nHiicrow Fitness (a student-built site, not an official GEHU service)`);
  res.json({ success: true, message: `Sent to ${u.emergency.name}.` });
}));

// what someone with the link sees
router.get("/view/:token", viewLimit, wrap(async (req, res) => {
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" });
  const token = str(req.params.token, 64);
  const s = /^[\w-]{20,64}$/.test(token) ? await FitLiveShare.findOne({ token }) : null;
  need(s, "This link doesn't exist, or it ended over a day ago.", 404);
  const u = await FitUser.findById(s.owner).select("username name avatar status").lean();
  const who = u ? { name: u.name || "", username: u.username } : { name: "", username: "" };
  if (!live(s) || !u || u.status !== "active") return res.status(410).json({ success: false, ended: true, who, endedAt: s.endedAt || s.expiresAt, message: "Live sharing has ended." });
  res.json({
    success: true, who, sport: s.sport, startedAt: s.createdAt, expiresAt: s.expiresAt,
    last: s.last ? { lat: s.last.lat, lng: s.last.lng, acc: s.last.acc, at: s.last.at, ago: Math.round((Date.now() - s.last.at.getTime()) / 1000) } : null,
    trail: s.trail.map((p) => [p[0], p[1]]),
  });
}));

module.exports = router;
