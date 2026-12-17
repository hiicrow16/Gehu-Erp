// Phase F: clubs, events with RSVPs, a group live map for an event, and activities done at an event.
// /api/fitness/clubs..., /api/fitness/events...  Everything here is for Hiicrow Fitness accounts only.
const crypto = require("crypto");
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitClub = require("../../models/fitness/FitClub");
const FitClubMember = require("../../models/fitness/FitClubMember");
const FitEvent = require("../../models/fitness/FitEvent");
const FitRsvp = require("../../models/fitness/FitRsvp");
const FitRoute = require("../../models/fitness/FitRoute");
const FitActivity = require("../../models/fitness/FitActivity");
const FitLiveShare = require("../../models/fitness/FitLiveShare");
const FitNotification = require("../../models/fitness/FitNotification");
const FitBlock = require("../../models/fitness/FitBlock");
const FitReport = require("../../models/fitness/FitReport");
const social = require("./social");
const activities = require("./activities");
const { card, CARD } = require("./shape");
const { need: signedIn, maybe } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");

const writeLimit = rateLimit({ windowMs: 60e3, max: 60, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const makeLimit = rateLimit({ windowMs: 24 * 3600e3, max: 5, message: "You've made a few clubs today. Try again tomorrow.", key: (req) => "u" + req.fit._id });
const eventLimit = rateLimit({ windowMs: 3600e3, max: 20, message: "That's a lot of events in an hour. Try again later.", key: (req) => "u" + req.fit._id });
const reportLimit = rateLimit({ windowMs: 3600e3, max: 20, message: "You've sent a lot of reports. Try again later.", key: (req) => "u" + req.fit._id });
const SPORTS = ["Any", ...FitUser.SPORTS];
const MAX_OWN = 10, MAX_JOIN = 100;
const H = 3600e3;
const rx = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const endOf = (e) => new Date(e.startAt.getTime() + e.durationMin * 60e3);
// the group map is open from an hour before the start until an hour after the end
const liveWindow = (e) => ({ from: new Date(e.startAt.getTime() - H), to: new Date(endOf(e).getTime() + H) });
const inWindow = (e, t = Date.now()) => { const w = liveWindow(e); return t >= w.from.getTime() && t <= w.to.getTime(); };

/* ---------------- helpers ---------------- */
async function clubOf(idOrSlug, viewer) {
  const k = str(idOrSlug, 80);
  const c = OID.test(k) ? await FitClub.findById(k) : await FitClub.findOne({ slug: k.toLowerCase() });
  need(c, "That club doesn't exist.", 404);
  const m = viewer ? await FitClubMember.findOne({ club: c._id, user: viewer._id }).lean() : null;
  // a removed club is gone for everyone but its owner, who sees why
  need(c.status === "active" || (m && m.role === "owner"), "That club doesn't exist.", 404);
  if (viewer && c.status === "active") { // the owner blocked you: the club is hidden from you
    need(!(await FitBlock.exists({ $or: [{ blocker: c.owner, blocked: viewer._id }, { blocker: viewer._id, blocked: c.owner }] })), "That club doesn't exist.", 404);
  }
  return { c, m, active: !!(m && m.status === "active"), admin: !!(m && m.status === "active" && (m.role === "owner" || m.role === "admin")) };
}
const canSeeInside = (c, x) => x.active || c.privacy === "open"; // members and events
function clubView(c, x) {
  return {
    id: String(c._id), slug: c.slug, name: c.name, description: c.description, sport: c.sport, city: c.city, privacy: c.privacy,
    memberCount: c.memberCount, createdAt: c.createdAt, status: c.status, removedReason: c.status === "removed" ? c.removedReason : undefined,
    me: x ? { role: x.m ? x.m.role : null, status: x.m ? x.m.status : null, admin: x.admin } : null,
  };
}
async function slugFor(name) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40) || "club";
  if (!(await FitClub.exists({ slug: base })) && !/^[a-f0-9]{24}$/.test(base)) return base;
  return base + "-" + crypto.randomBytes(3).toString("hex");
}
async function readClub(b, c) {
  const out = {};
  if (!c || b.name !== undefined) { const n = str(b.name, 60); need(n.length >= 3, "Give the club a name (at least 3 letters)."); out.name = n; }
  if (b.description !== undefined) out.description = str(b.description, 1000);
  if (b.sport !== undefined) { need(SPORTS.includes(b.sport), "Pick a sport."); out.sport = b.sport; }
  if (b.city !== undefined) out.city = str(b.city, 60);
  if (b.privacy !== undefined) { need(["open", "approval"].includes(b.privacy), "Pick who can join."); out.privacy = b.privacy; }
  return out;
}
// tell many people at once (club members), skipping the actor and anyone who blocked them
async function notifyMany(to, type, actor, extra) {
  const blockers = new Set((await FitBlock.find({ blocked: actor, blocker: { $in: to } }).select("blocker").lean()).map((x) => String(x.blocker)));
  const docs = to.filter((u) => String(u) !== String(actor) && !blockers.has(String(u))).map((u) => ({ to: u, type, actor, ...extra }));
  if (docs.length) await FitNotification.insertMany(docs, { ordered: false });
}
const recount = async (clubId) => FitClub.updateOne({ _id: clubId }, { $set: { memberCount: await FitClubMember.countDocuments({ club: clubId, status: "active" }) } });

/* ---------------- clubs ---------------- */
router.get("/clubs", maybe, wrap(async (req, res) => {
  const q = str(req.query.q, 40), sport = SPORTS.includes(req.query.sport) ? req.query.sport : null, city = str(req.query.city, 60);
  const f = { status: "active" };
  if (q) f.name = rx(q);
  if (sport && sport !== "Any") f.sport = { $in: [sport, "Any"] };
  if (city) f.city = rx(city);
  if (req.fit) { const bl = await social.blockedIds(req.fit._id); if (bl.length) f.owner = { $nin: bl }; }
  const rows = await FitClub.find(f).sort({ memberCount: -1, createdAt: -1 }).limit(50).lean();
  const mine = req.fit ? new Map((await FitClubMember.find({ user: req.fit._id, club: { $in: rows.map((r) => r._id) } }).lean()).map((m) => [String(m.club), m])) : new Map();
  res.json({ success: true, clubs: rows.map((c) => { const m = mine.get(String(c._id)); return clubView(c, { m, admin: !!(m && m.status === "active" && m.role !== "member") }); }) });
}));
router.get("/clubs/mine", signedIn, wrap(async (req, res) => {
  const ms = await FitClubMember.find({ user: req.fit._id }).lean();
  const cs = await FitClub.find({ _id: { $in: ms.map((m) => m.club) } }).lean();
  const M = new Map(ms.map((m) => [String(m.club), m]));
  const list = cs.filter((c) => c.status === "active" || M.get(String(c._id)).role === "owner").map((c) => { const m = M.get(String(c._id)); return clubView(c, { m, admin: m.status === "active" && m.role !== "member" }); });
  // my upcoming events, from the clubs I'm in
  const active = ms.filter((m) => m.status === "active").map((m) => m.club);
  const evs = await FitEvent.find({ club: { $in: active }, status: "scheduled", startAt: { $gte: new Date(Date.now() - 6 * H) } }).sort({ startAt: 1 }).limit(20).lean();
  const R = new Map((await FitRsvp.find({ user: req.fit._id, event: { $in: evs.map((e) => e._id) } }).lean()).map((r) => [String(r.event), r.answer]));
  const C = new Map(cs.map((c) => [String(c._id), c]));
  res.json({ success: true, clubs: list, events: evs.filter((e) => endOf(e) > new Date()).map((e) => eventCard(e, C.get(String(e.club)), R.get(String(e._id)))) });
}));
router.post("/clubs", signedIn, makeLimit, wrap(async (req, res) => {
  need(await FitClub.countDocuments({ owner: req.fit._id }) < MAX_OWN, `You can own up to ${MAX_OWN} clubs.`);
  const b = await readClub(req.body || {});
  const c = await FitClub.create({ ...b, slug: await slugFor(b.name), owner: req.fit._id, memberCount: 1 });
  await FitClubMember.create({ club: c._id, user: req.fit._id, role: "owner" });
  res.status(201).json({ success: true, club: clubView(c, { m: { role: "owner", status: "active" }, admin: true }), message: "Club made." });
}));
router.get("/clubs/:id", maybe, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit), c = x.c;
  const inside = canSeeInside(c, x);
  const out = { success: true, club: clubView(c, x), inside };
  out.owner = card(await FitUser.findById(c.owner).select(CARD).lean() || { _id: c.owner, username: "deleted" });
  if (inside) {
    const now = new Date(Date.now() - 6 * H);
    const [up, past] = await Promise.all([
      FitEvent.find({ club: c._id, status: { $in: ["scheduled", "cancelled"] }, startAt: { $gte: now } }).sort({ startAt: 1 }).limit(30).lean(),
      FitEvent.find({ club: c._id, status: "scheduled", startAt: { $lt: now } }).sort({ startAt: -1 }).limit(10).lean(),
    ]);
    const R = req.fit ? new Map((await FitRsvp.find({ user: req.fit._id, event: { $in: up.map((e) => e._id) } }).lean()).map((r) => [String(r.event), r.answer])) : new Map();
    out.upcoming = up.filter((e) => endOf(e) > new Date()).map((e) => eventCard(e, c, R.get(String(e._id))));
    out.past = [...up.filter((e) => endOf(e) <= new Date()), ...past].map((e) => eventCard(e, c));
  }
  if (x.admin) out.requests = await FitClubMember.countDocuments({ club: c._id, status: "pending" });
  res.json(out);
}));
router.put("/clubs/:id", signedIn, writeLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.admin && x.c.status === "active", "Only the club's admins can change it.", 403);
  Object.assign(x.c, await readClub(req.body || {}, x.c));
  await x.c.save();
  res.json({ success: true, club: clubView(x.c, x), message: "Saved." });
}));
router.delete("/clubs/:id", signedIn, writeLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.m && x.m.role === "owner", "Only the club's owner can delete it.", 403);
  await removeClub(x.c._id);
  res.json({ success: true, message: "Club deleted." });
}));
async function removeClub(id) {
  const evs = await FitEvent.find({ club: id }).select("_id").lean(), ids = evs.map((e) => e._id);
  await Promise.all([
    FitRsvp.deleteMany({ event: { $in: ids } }), FitActivity.updateMany({ event: { $in: ids } }, { $set: { event: null } }),
    FitLiveShare.updateMany({ event: { $in: ids } }, { $set: { event: null } }), FitEvent.deleteMany({ club: id }),
    FitClubMember.deleteMany({ club: id }), FitClub.deleteOne({ _id: id }),
  ]);
}
router.removeClub = removeClub;

/* ---------------- members ---------------- */
router.post("/clubs/:id/join", signedIn, writeLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.c.status === "active", "That club doesn't exist.", 404);
  if (x.m) return res.json({ success: true, status: x.m.status, message: x.m.status === "active" ? "You're already in this club." : "Your request is waiting for the club's admins." });
  need(await FitClubMember.countDocuments({ user: req.fit._id }) < MAX_JOIN, `You can be in up to ${MAX_JOIN} clubs.`);
  const status = x.c.privacy === "open" ? "active" : "pending";
  try { await FitClubMember.create({ club: x.c._id, user: req.fit._id, status }); } catch (e) { if (e.code !== 11000) throw e; }
  if (status === "active") await recount(x.c._id);
  else {
    const admins = (await FitClubMember.find({ club: x.c._id, status: "active", role: { $in: ["owner", "admin"] } }).select("user").lean()).map((m) => m.user);
    await notifyMany(admins, "club", req.fit._id, { ref: x.c._id, text: `asked to join ${x.c.name}`.slice(0, 300) });
  }
  res.status(201).json({ success: true, status, message: status === "active" ? `You joined ${x.c.name}.` : "Request sent. The club's admins will let you in." });
}));
router.post("/clubs/:id/leave", signedIn, writeLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.m, "You're not in this club.");
  need(x.m.role !== "owner", "You own this club. Make someone else the owner first, or delete the club.");
  await FitClubMember.deleteOne({ _id: x.m._id });
  await FitRsvp.deleteMany({ user: req.fit._id, event: { $in: (await FitEvent.find({ club: x.c._id, startAt: { $gte: new Date() } }).select("_id").lean()).map((e) => e._id) } });
  await recountEvents(x.c._id); await recount(x.c._id);
  res.json({ success: true, message: x.m.status === "pending" ? "Request withdrawn." : `You left ${x.c.name}.` });
}));
router.get("/clubs/:id/members", maybe, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(canSeeInside(x.c, x), "Join the club to see who's in it.", 403);
  const bl = req.fit ? new Set((await social.blockedIds(req.fit._id)).map(String)) : new Set();
  const ms = await FitClubMember.find({ club: x.c._id, status: x.admin && req.query.pending === "1" ? "pending" : "active" }).sort({ role: 1, createdAt: 1 }).limit(500).populate("user", CARD).lean();
  const order = { owner: 0, admin: 1, member: 2 };
  res.json({ success: true, members: ms.filter((m) => m.user && m.user.status === "active" && !bl.has(String(m.user._id))).sort((a, b) => order[a.role] - order[b.role]).map((m) => ({ id: String(m._id), role: m.role, status: m.status, since: m.createdAt, user: card(m.user) })) });
}));
// approve or decline a request, change a role, remove someone, hand over the club
router.post("/clubs/:id/members/:mid/:act", signedIn, writeLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.admin && x.c.status === "active", "Only the club's admins can do that.", 403);
  need(OID.test(req.params.mid), "That person isn't in this club.", 404);
  const t = await FitClubMember.findOne({ _id: req.params.mid, club: x.c._id });
  need(t, "That person isn't in this club.", 404);
  const act = req.params.act, owner = x.m.role === "owner";
  need(String(t.user) !== String(req.fit._id), "You can't do that to yourself.");
  if (act === "approve" || act === "decline") {
    need(t.status === "pending", "That request was already answered.");
    if (act === "decline") { await t.deleteOne(); return res.json({ success: true, message: "Request declined." }); }
    t.status = "active"; await t.save(); await recount(x.c._id);
    await social.notify(t.user, "club", req.fit._id, { ref: x.c._id, text: `let you into ${x.c.name}`.slice(0, 300) });
    return res.json({ success: true, message: "Let in." });
  }
  need(t.status === "active", "That person isn't in this club yet.");
  if (act === "remove") {
    need(t.role === "member" || owner, "Only the owner can remove an admin.", 403);
    need(t.role !== "owner", "The owner can't be removed.", 403);
    await t.deleteOne(); await recount(x.c._id);
    return res.json({ success: true, message: "Removed from the club." });
  }
  need(owner, "Only the owner can change roles.", 403);
  if (act === "admin" || act === "member") { t.role = act; await t.save(); return res.json({ success: true, message: act === "admin" ? "Now an admin." : "Now a member." }); }
  if (act === "owner") {
    t.role = "owner"; await t.save();
    await FitClubMember.updateOne({ _id: x.m._id }, { $set: { role: "admin" } });
    x.c.owner = t.user; await x.c.save();
    await social.notify(t.user, "club", req.fit._id, { ref: x.c._id, text: `made you the owner of ${x.c.name}`.slice(0, 300) });
    return res.json({ success: true, message: "They own the club now. You're an admin." });
  }
  need(false, "Unknown action.");
}));

/* ---------------- events ---------------- */
function eventCard(e, c, mine) {
  return {
    id: String(e._id), title: e.title, sport: e.sport, startAt: e.startAt, endAt: endOf(e), durationMin: e.durationMin, status: e.status, reason: e.status !== "scheduled" ? e.reason : undefined,
    meet: e.meet || null, goingCount: e.goingCount, maybeCount: e.maybeCount, capacity: e.capacity, full: !!(e.capacity && e.goingCount >= e.capacity),
    club: c ? { id: String(c._id), slug: c.slug, name: c.name } : null, mine: mine || null,
  };
}
async function readEvent(b, e, owner) {
  const out = {};
  if (!e || b.title !== undefined) { const t = str(b.title, 80); need(t.length >= 3, "Give the event a title."); out.title = t; }
  if (b.description !== undefined) out.description = str(b.description, 1500);
  if (!e || b.sport !== undefined) { need(FitUser.SPORTS.includes(b.sport), "Pick a sport."); out.sport = b.sport; }
  if (!e || b.startAt !== undefined) {
    const t = new Date(typeof b.startAt === "number" ? b.startAt : String(b.startAt || ""));
    need(!isNaN(t), "When does it start?");
    need(t > new Date(Date.now() - 5 * 60e3), "The start time has already passed.");
    need(t < new Date(Date.now() + 366 * 864e5), "Events can be set up to a year ahead.");
    out.startAt = t;
  }
  if (b.durationMin !== undefined) { const d = Math.round(Number(b.durationMin)); need(d >= 15 && d <= 720, "It can last 15 minutes to 12 hours."); out.durationMin = d; }
  if (b.capacity !== undefined) { const n = Math.round(Number(b.capacity) || 0); need(n >= 0 && n <= 1000, "Places: 0 (no limit) to 1000."); out.capacity = n; }
  if (b.meet !== undefined) {
    if (!b.meet) out.meet = null;
    else {
      const lat = Number(b.meet.lat), lng = Number(b.meet.lng), label = str(b.meet.label, 120);
      const hasPt = Number.isFinite(lat) && Number.isFinite(lng);
      need(!hasPt || (Math.abs(lat) <= 90 && Math.abs(lng) <= 180), "Check the meeting point.");
      need(hasPt || label, "Say where to meet.");
      out.meet = { label, ...(hasPt ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : {}) };
    }
  }
  if (b.route !== undefined) {
    if (!b.route) out.route = null;
    else {
      need(OID.test(String(b.route)), "That route doesn't exist.");
      const r = await FitRoute.findById(b.route).select("owner visibility").lean();
      need(r && (r.visibility === "public" || String(r.owner) === String(owner)), "Pick one of your routes or a public one.");
      out.route = r._id;
    }
  }
  return out;
}
async function eventOf(id, viewer) {
  need(OID.test(String(id)), "That event doesn't exist.", 404);
  const e = await FitEvent.findById(id);
  need(e && e.status !== "removed", "That event doesn't exist.", 404);
  const x = await clubOf(e.club, viewer);
  need(x.c.status === "active", "That event doesn't exist.", 404);
  need(canSeeInside(x.c, x), "Join the club to see its events.", 403);
  const rsvp = viewer ? await FitRsvp.findOne({ event: e._id, user: viewer._id }).lean() : null;
  return { e, x, rsvp, canEdit: x.admin || (x.active && String(e.createdBy) === String(viewer && viewer._id)) };
}
async function recountEvent(id) {
  const [g, m] = await Promise.all([FitRsvp.countDocuments({ event: id, answer: "going" }), FitRsvp.countDocuments({ event: id, answer: "maybe" })]);
  await FitEvent.updateOne({ _id: id }, { $set: { goingCount: g, maybeCount: m } });
}
async function recountEvents(clubId) { for (const e of await FitEvent.find({ club: clubId }).select("_id").lean()) await recountEvent(e._id); }

router.post("/clubs/:id/events", signedIn, eventLimit, wrap(async (req, res) => {
  const x = await clubOf(req.params.id, req.fit);
  need(x.admin && x.c.status === "active", "Only the club's admins can add events.", 403);
  const b = await readEvent(req.body || {}, null, req.fit._id);
  const e = await FitEvent.create({ ...b, club: x.c._id, createdBy: req.fit._id });
  await FitRsvp.create({ event: e._id, user: req.fit._id, answer: "going" }); await recountEvent(e._id);
  const members = (await FitClubMember.find({ club: x.c._id, status: "active" }).select("user").limit(2000).lean()).map((m) => m.user);
  const when = e.startAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  await notifyMany(members, "event", req.fit._id, { ref: e._id, text: `added an event in ${x.c.name}: ${e.title}, ${when}`.slice(0, 300) });
  res.status(201).json({ success: true, event: eventCard(await FitEvent.findById(e._id).lean(), x.c, "going"), message: "Event added. Members have been told." });
}));
router.get("/events/now", signedIn, wrap(async (req, res) => {
  // events I'm going to whose group map is open now: for the Record page
  const rs = await FitRsvp.find({ user: req.fit._id, answer: "going" }).select("event").lean();
  const evs = await FitEvent.find({ _id: { $in: rs.map((r) => r.event) }, status: "scheduled", startAt: { $gte: new Date(Date.now() - 13 * H), $lte: new Date(Date.now() + H) } }).lean();
  const ok = [];
  for (const e of evs) if (inWindow(e)) { const c = await FitClub.findById(e.club).lean(); if (c && c.status === "active") ok.push(eventCard(e, c, "going")); }
  res.json({ success: true, events: ok });
}));
// events I said I'm going to, around a time (for linking an activity afterwards)
router.get("/events/near", signedIn, wrap(async (req, res) => {
  const t = Date.parse(String(req.query.at || ""));
  need(!isNaN(t), "When?");
  const rs = await FitRsvp.find({ user: req.fit._id, answer: "going" }).select("event").lean();
  const evs = await FitEvent.find({ _id: { $in: rs.map((r) => r.event) }, status: "scheduled", startAt: { $gte: new Date(t - 16 * H), $lte: new Date(t + 3 * H) } }).lean();
  const near = evs.filter((e) => t >= e.startAt.getTime() - 3 * H && t <= endOf(e).getTime() + 3 * H);
  const C = new Map((await FitClub.find({ _id: { $in: near.map((e) => e.club) }, status: "active" }).lean()).map((c) => [String(c._id), c]));
  res.json({ success: true, events: near.filter((e) => C.has(String(e.club))).map((e) => eventCard(e, C.get(String(e.club)), "going")) });
}));
router.get("/events/:id", maybe, wrap(async (req, res) => {
  const { e, x, rsvp, canEdit } = await eventOf(req.params.id, req.fit);
  const route = e.route ? await FitRoute.findById(e.route).select("name distanceM path visibility owner").lean() : null;
  const who = await FitUser.findById(e.createdBy).select(CARD).lean();
  const w = liveWindow(e);
  res.json({
    success: true, event: { ...eventCard(e, x.c, rsvp && rsvp.answer), description: e.description, createdBy: who ? card(who) : null, createdAt: e.createdAt },
    route: route ? { id: String(route._id), name: route.name, distanceM: route.distanceM, path: route.path } : null,
    me: { member: x.active, admin: x.admin, canEdit, rsvp: rsvp ? rsvp.answer : null, signedIn: !!req.fit },
    live: { from: w.from, to: w.to, open: inWindow(e) && e.status === "scheduled" },
  });
}));
router.put("/events/:id", signedIn, writeLimit, wrap(async (req, res) => {
  const { e, canEdit } = await eventOf(req.params.id, req.fit);
  need(canEdit, "Only the club's admins can change this event.", 403);
  need(e.status === "scheduled", "This event was cancelled.");
  need(endOf(e) > new Date(), "This event is over.");
  Object.assign(e, await readEvent(req.body || {}, e, req.fit._id));
  await e.save();
  res.json({ success: true, message: "Saved." });
}));
router.post("/events/:id/cancel", signedIn, writeLimit, wrap(async (req, res) => {
  const { e, x, canEdit } = await eventOf(req.params.id, req.fit);
  need(canEdit, "Only the club's admins can cancel this event.", 403);
  need(e.status === "scheduled", "It's already cancelled.");
  e.status = "cancelled"; e.reason = str((req.body || {}).reason, 300); await e.save();
  const rs = (await FitRsvp.find({ event: e._id }).select("user").lean()).map((r) => r.user);
  await notifyMany(rs, "event", req.fit._id, { ref: e._id, text: `cancelled ${e.title} (${x.c.name})${e.reason ? ": " + e.reason : ""}`.slice(0, 300) });
  await FitLiveShare.updateMany({ event: e._id }, { $set: { event: null } }); // live links keep going for their owners, just not on this map
  res.json({ success: true, message: "Event cancelled. Everyone who answered has been told." });
}));
router.post("/events/:id/rsvp", signedIn, writeLimit, wrap(async (req, res) => {
  const { e, x, rsvp } = await eventOf(req.params.id, req.fit);
  need(x.active, "Join the club to answer.", 403);
  need(e.status === "scheduled", "This event was cancelled.");
  need(endOf(e) > new Date(), "This event is over.");
  const a = (req.body || {}).answer;
  need(["going", "maybe", null, "no"].includes(a), "Answer going, maybe or no.");
  if (a === "going" && (!rsvp || rsvp.answer !== "going")) need(!e.capacity || e.goingCount < e.capacity, "It's full. You can say maybe in case a place opens up.", 409);
  if (!a || a === "no") await FitRsvp.deleteOne({ event: e._id, user: req.fit._id });
  else await FitRsvp.updateOne({ event: e._id, user: req.fit._id }, { $set: { answer: a } }, { upsert: true });
  if (a !== "going") await FitLiveShare.updateMany({ owner: req.fit._id, event: e._id }, { $set: { event: null } });
  await recountEvent(e._id);
  const n = await FitEvent.findById(e._id).select("goingCount maybeCount").lean();
  res.json({ success: true, rsvp: a === "no" ? null : a, goingCount: n.goingCount, maybeCount: n.maybeCount, message: a === "going" ? "See you there!" : a === "maybe" ? "Marked as maybe." : "Answer removed." });
}));
router.get("/events/:id/people", maybe, wrap(async (req, res) => {
  const { e, x } = await eventOf(req.params.id, req.fit);
  need(x.active || x.c.privacy === "open", "Join the club to see who's going.", 403);
  const bl = req.fit ? new Set((await social.blockedIds(req.fit._id)).map(String)) : new Set();
  const rs = await FitRsvp.find({ event: e._id }).sort({ createdAt: 1 }).limit(1000).populate("user", CARD).lean();
  const live = rs.filter((r) => r.user && r.user.status === "active" && !bl.has(String(r.user._id)));
  res.json({ success: true, going: live.filter((r) => r.answer === "going").map((r) => card(r.user)), maybe: live.filter((r) => r.answer === "maybe").map((r) => card(r.user)) });
}));
// activities done at this event that the viewer may see
router.get("/events/:id/activities", maybe, wrap(async (req, res) => {
  const { e } = await eventOf(req.params.id, req.fit);
  const as = await FitActivity.find({ event: e._id, archived: { $ne: true } }).sort({ startedAt: 1 }).limit(200).select("-track -streams -elevProfile").lean();
  const owners = new Map((await FitUser.find({ _id: { $in: as.map((a) => a.owner) } }).select(CARD + " _id").lean()).map((u) => [String(u._id), u]));
  const out = [];
  for (const a of as) {
    const o = owners.get(String(a.owner));
    if (!(await activities.canView(req.fit, o, a.visibility))) continue;
    out.push({ id: String(a._id), title: a.title, sport: a.sport, startedAt: a.startedAt, distanceM: a.distanceM, movingSec: a.movingSec, elevGainM: a.elevGainM, owner: card(o), mine: !!(req.fit && String(req.fit._id) === String(a.owner)) });
  }
  res.json({ success: true, activities: out });
}));
// the group live map: only for people going, while it's open, showing those who chose to share with this event
router.get("/events/:id/live", signedIn, wrap(async (req, res) => {
  const { e, x, rsvp } = await eventOf(req.params.id, req.fit);
  need(x.active && ((rsvp && rsvp.answer === "going") || x.admin), "The group map is for people going to this event.", 403);
  res.set("Cache-Control", "no-store");
  if (!inWindow(e) || e.status !== "scheduled") return res.json({ success: true, open: false, people: [] });
  const shares = await FitLiveShare.find({ event: e._id, endedAt: null, expiresAt: { $gt: new Date() }, last: { $ne: null } }).lean();
  const bl = new Set((await social.blockedIds(req.fit._id)).map(String));
  const us = new Map((await FitUser.find({ _id: { $in: shares.map((s) => s.owner) }, status: "active" }).select(CARD).lean()).map((u) => [String(u._id), u]));
  const going = new Set((await FitRsvp.find({ event: e._id, answer: "going" }).select("user").lean()).map((r) => String(r.user)));
  res.json({
    success: true, open: true,
    people: shares.filter((s) => us.has(String(s.owner)) && !bl.has(String(s.owner)) && going.has(String(s.owner))).map((s) => ({
      user: card(us.get(String(s.owner))), me: String(s.owner) === String(req.fit._id),
      last: { lat: s.last.lat, lng: s.last.lng, acc: s.last.acc, at: s.last.at, ago: Math.round((Date.now() - new Date(s.last.at).getTime()) / 1000) },
      trail: s.trail.slice(-300).map((p) => [p[0], p[1]]),
    })),
  });
}));
// may this activity be linked to this event? (used by activities.js)
router.eventFor = async function eventFor(owner, asked, startedAt) {
  if (!asked) return null;
  need(OID.test(String(asked)), "That event doesn't exist.");
  const e = await FitEvent.findById(asked).lean();
  need(e && e.status === "scheduled", "That event doesn't exist.");
  need(await FitRsvp.exists({ event: e._id, user: owner, answer: "going" }), "Say you're going to the event first.");
  const t = new Date(startedAt).getTime();
  need(t >= e.startAt.getTime() - 3 * H && t <= endOf(e).getTime() + 3 * H, "This activity wasn't at the time of that event.");
  return e._id;
};
router.liveEventOk = async function liveEventOk(owner, id) {
  need(OID.test(String(id)), "That event doesn't exist.");
  const e = await FitEvent.findById(id).lean();
  need(e && e.status === "scheduled", "That event doesn't exist.");
  need(await FitRsvp.exists({ event: e._id, user: owner, answer: "going" }), "Say you're going to the event first.");
  need(inWindow(e), "The group map opens an hour before the event starts.");
  const c = await FitClub.findById(e.club).select("status").lean();
  need(c && c.status === "active", "That event doesn't exist.");
  return e._id;
};

/* ---------------- reports ---------------- */
router.post("/reports", signedIn, reportLimit, wrap(async (req, res, next) => {
  const b = req.body || {};
  if (!["club", "event"].includes(b.type)) return next();
  need(["spam", "harassment", "inappropriate", "fake", "impersonation", "other"].includes(b.reason), "Pick a reason.");
  let id, owner;
  if (b.type === "club") { const x = await clubOf(b.id, req.fit); id = x.c._id; owner = x.c.owner; }
  else { const { e } = await eventOf(b.id, req.fit); id = e._id; owner = e.createdBy; }
  need(String(owner) !== String(req.fit._id), "You can't report your own.");
  const dup = await FitReport.exists({ reporter: req.fit._id, targetType: b.type, targetId: id, status: "open" });
  if (!dup) await FitReport.create({ reporter: req.fit._id, targetType: b.type, targetId: id, targetUser: owner, reason: b.reason, details: str(b.details, 1000) });
  res.status(201).json({ success: true, message: "Thanks. The site admins will look at it." });
}));

// When an account is deleted: leave every club; clubs it owns go to an admin, else the longest member, else are deleted.
router.purge = async function purge(uid) {
  const owned = await FitClub.find({ owner: uid }).select("_id").lean();
  for (const c of owned) {
    const next = await FitClubMember.findOne({ club: c._id, status: "active", user: { $ne: uid } }).sort({ role: 1, createdAt: 1 }).lean(); // "admin" sorts before "member"
    if (!next) { await removeClub(c._id); continue; }
    await FitClubMember.updateOne({ _id: next._id }, { $set: { role: "owner" } });
    await FitClub.updateOne({ _id: c._id }, { $set: { owner: next.user } });
    await FitNotification.create({ to: next.user, type: "club", ref: c._id, text: "The owner of your club deleted their account, so you own it now." });
  }
  const clubs = (await FitClubMember.find({ user: uid }).select("club").lean()).map((m) => m.club);
  const rs = (await FitRsvp.find({ user: uid }).select("event").lean()).map((r) => r.event);
  await FitClubMember.deleteMany({ user: uid }); await FitRsvp.deleteMany({ user: uid });
  for (const c of clubs) await recount(c);
  for (const e of rs) await recountEvent(e);
};

social.DELETE_HOOKS.push((uid) => router.purge(uid));
module.exports = router;
