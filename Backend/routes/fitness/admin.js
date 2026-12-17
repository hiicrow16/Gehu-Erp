// /api/fitness/admin: Hiicrow Fitness moderation, for the college portal's admin account only
// (admin-dashboard.html → Hiicrow Fitness). Fitness accounts can never use these routes.
const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../../middleware/auth");
const { record } = require("../../lib/audit");
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const FitRoute = require("../../models/fitness/FitRoute");
const FitReport = require("../../models/fitness/FitReport");
const FitFollow = require("../../models/fitness/FitFollow");
const FitNotification = require("../../models/fitness/FitNotification");
const FitComment = require("../../models/fitness/FitComment");
const FitKudos = require("../../models/fitness/FitKudos");
const FitClub = require("../../models/fitness/FitClub");
const FitEvent = require("../../models/fitness/FitEvent");
const geo = require("../../lib/fitness/geo");
const media = require("../../lib/fitness/media");
const purge = require("../../lib/fitness/purge");
const { forget } = require("../../lib/fitness/auth");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const { card } = require("./shape");

router.use(protect, authorize("admin"));
const DAY = 864e5, LIVE = { archived: { $ne: true } }; // merged/split originals are kept but not counted
const rx = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

// real numbers from the database, nothing estimated
router.get("/overview", wrap(async (req, res) => {
  const now = Date.now(), d7 = new Date(now - 7 * DAY), d30 = new Date(now - 30 * DAY);
  const [kudos, comments, photos] = await Promise.all([FitKudos.estimatedDocumentCount(), FitComment.estimatedDocumentCount(),
    FitActivity.aggregate([{ $group: { _id: null, n: { $sum: { $size: { $ifNull: ["$photos", []] } } } } }])]);
  const [byStatus, newUsers7, newUsers30, acts, acts7, actsBySport, routes, publicRoutes, openReports, follows, daily] = await Promise.all([
    FitUser.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    FitUser.countDocuments({ createdAt: { $gte: d7 } }), FitUser.countDocuments({ createdAt: { $gte: d30 } }),
    FitActivity.aggregate([{ $match: LIVE }, { $group: { _id: null, n: { $sum: 1 }, km: { $sum: "$distanceM" }, sec: { $sum: "$movingSec" } } }]),
    FitActivity.countDocuments({ ...LIVE, createdAt: { $gte: d7 } }),
    FitActivity.aggregate([{ $match: LIVE }, { $group: { _id: "$sport", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    FitRoute.countDocuments({}), FitRoute.countDocuments({ visibility: "public" }),
    FitReport.countDocuments({ status: "open" }), FitFollow.countDocuments({ status: "accepted" }),
    FitActivity.aggregate([{ $match: { ...LIVE, createdAt: { $gte: d30 } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Kolkata" } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  const st = Object.fromEntries(byStatus.map((x) => [x._id, x.n])), a = acts[0] || { n: 0, km: 0, sec: 0 };
  res.json({
    success: true,
    users: { total: (st.active || 0) + (st.suspended || 0) + (st.banned || 0), active: st.active || 0, suspended: st.suspended || 0, banned: st.banned || 0, new7: newUsers7, new30: newUsers30, linked: await FitUser.countDocuments({ linkedUser: { $ne: null } }) },
    activities: { total: a.n, last7: acts7, distanceKm: Math.round(a.km / 100) / 10, hours: Math.round(a.sec / 360) / 10, bySport: actsBySport.map((x) => ({ sport: x._id, n: x.n })), daily: daily.map((x) => ({ day: x._id, n: x.n })) },
    routes: { total: routes, public: publicRoutes }, clubs: await FitClub.countDocuments({ status: "active" }), heat: await require("../../lib/fitness/heat").meta(), events: await FitEvent.countDocuments({ status: "scheduled", startAt: { $gte: new Date() } }), openReports, follows, kudos, comments, photos: photos[0] ? photos[0].n : 0,
  });
}));

/* ---------- people ---------- */
router.get("/users", wrap(async (req, res) => {
  const q = str(req.query.q, 60), status = ["active", "suspended", "banned"].includes(req.query.status) ? req.query.status : null;
  const page = Math.max(0, Math.min(500, Number(req.query.page) || 0));
  const filter = { ...(status ? { status } : {}), ...(q ? { $or: [{ username: rx(q.replace(/^@/, "")) }, { name: rx(q) }, { email: rx(q) }] } : {}) };
  const [rows, total] = await Promise.all([
    FitUser.find(filter).sort({ createdAt: -1 }).skip(page * 50).limit(50).select("username name email emailVerified linkedUser status statusReason isPrivate createdAt lastLoginAt avatar city").lean(),
    FitUser.countDocuments(filter),
  ]);
  const ids = rows.map((u) => u._id);
  const [nAct, nRep] = await Promise.all([
    FitActivity.aggregate([{ $match: { owner: { $in: ids } } }, { $group: { _id: "$owner", n: { $sum: 1 } } }]),
    FitReport.aggregate([{ $match: { targetUser: { $in: ids }, status: "open" } }, { $group: { _id: "$targetUser", n: { $sum: 1 } } }]),
  ]);
  const A = new Map(nAct.map((x) => [String(x._id), x.n])), Rp = new Map(nRep.map((x) => [String(x._id), x.n]));
  res.json({
    success: true, total, page, more: (page + 1) * 50 < total,
    items: rows.map((u) => ({ id: String(u._id), username: u.username, name: u.name || "", email: u.email || "", emailVerified: !!u.emailVerified, portal: !!u.linkedUser, status: u.status, statusReason: u.statusReason || "", isPrivate: !!u.isPrivate, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null, activities: A.get(String(u._id)) || 0, openReports: Rp.get(String(u._id)) || 0 })),
  });
}));

router.put("/users/:id/status", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such account.", 404);
  const b = req.body || {}, status = b.status;
  need(["active", "suspended", "banned"].includes(status), "Pick active, suspended or banned.");
  const reason = str(b.reason, 300);
  need(status === "active" || reason, "Give a reason. The person sees it when they try to sign in.");
  const u = await FitUser.findById(req.params.id);
  need(u, "No such account.", 404);
  const was = u.status;
  u.status = status; u.statusReason = status === "active" ? "" : reason;
  if (status !== "active") u.tokenVersion = (u.tokenVersion || 0) + 1; // signs them out everywhere at once
  await u.save(); forget(u._id);
  record(req, { action: "fitness-user-" + status, entity: "FitUser", entityId: u._id, summary: `Hiicrow Fitness @${u.username}: ${was} → ${status}${reason ? ` (${reason})` : ""}` });
  res.json({ success: true, message: `@${u.username} is now ${status}.` });
}));

/* ---------- reports ---------- */
router.get("/reports", wrap(async (req, res) => {
  const status = ["open", "resolved", "dismissed"].includes(req.query.status) ? req.query.status : "open";
  const rows = await FitReport.find({ status }).sort({ createdAt: -1 }).limit(200).populate("reporter", "username name avatar city isPrivate status").populate("targetUser", "username name avatar city isPrivate status").lean();
  const theirs = await FitReport.aggregate([{ $match: { targetUser: { $in: rows.map((r) => r.targetUser && r.targetUser._id).filter(Boolean) } } }, { $group: { _id: "$targetUser", n: { $sum: 1 } } }]);
  const N = new Map(theirs.map((x) => [String(x._id), x.n]));
  const ids = (t) => rows.filter((r) => r.targetType === t).map((r) => r.targetId);
  const [cs, as, cls, evs] = await Promise.all([FitComment.find({ _id: { $in: ids("comment") } }).select("text activity").lean(), FitActivity.find({ _id: { $in: ids("activity") } }).select("title").lean(),
    FitClub.find({ _id: { $in: ids("club") } }).select("name slug status").lean(), FitEvent.find({ _id: { $in: ids("event") } }).select("title status").lean()]);
  const C = new Map(cs.map((c) => [String(c._id), c])), A = new Map(as.map((a) => [String(a._id), a]));
  const CL = new Map(cls.map((c) => [String(c._id), c])), EV = new Map(evs.map((e) => [String(e._id), e]));
  const what = (r) => {
    const id = String(r.targetId);
    if (r.targetType === "comment") { const c = C.get(id); return c ? { text: c.text, activity: String(c.activity) } : { gone: true }; }
    if (r.targetType === "activity") { const a = A.get(id); return a ? { title: a.title, activity: id } : { gone: true }; }
    if (r.targetType === "club") { const c = CL.get(id); return c ? { title: c.name, club: c.slug, status: c.status } : { gone: true }; }
    if (r.targetType === "event") { const e = EV.get(id); return e ? { title: e.title, event: id, status: e.status } : { gone: true }; }
    return null;
  };
  res.json({
    success: true,
    items: rows.map((r) => ({
      id: String(r._id), type: r.targetType, targetId: String(r.targetId), what: what(r), reason: r.reason, details: r.details || "", status: r.status, resolution: r.resolution || "", at: r.createdAt,
      reporter: r.reporter ? card(r.reporter) : null, target: r.targetUser ? { ...card(r.targetUser), status: r.targetUser.status, id: String(r.targetUser._id), reportsTotal: N.get(String(r.targetUser._id)) || 0 } : null,
    })),
  });
}));
router.put("/reports/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such report.", 404);
  const b = req.body || {};
  need(["resolved", "dismissed", "open"].includes(b.status), "Pick resolved, dismissed or open.");
  const r = await FitReport.findById(req.params.id);
  need(r, "No such report.", 404);
  r.status = b.status; r.resolution = str(b.resolution, 500); await r.save();
  record(req, { action: "fitness-report-" + b.status, entity: "FitReport", entityId: r._id, summary: `Hiicrow Fitness report (${r.reason}) ${b.status}${r.resolution ? `: ${r.resolution}` : ""}` });
  res.json({ success: true, message: "Report " + b.status + "." });
}));

/* ---------- activities and routes ---------- */
// "Check" lists activities whose numbers look impossible or near the limit for the sport, for a human to judge.
const SUS = Object.entries(geo.MAX_SPEED).map(([sport, max]) => ({ sport, $or: [{ avgSpeed: { $gte: max * 0.7 } }, { maxSpeed: { $gte: max * 0.95 } }] }));
const quality = require("../../lib/fitness/quality");
const actRow = (a) => ({ quality: a.quality && a.quality.issues && a.quality.issues.length ? { flagged: !!a.quality.flagged, cleared: !!a.quality.cleared, reasons: a.quality.issues.map((i) => quality.words(i, a.sport)) } : null, id: String(a._id), owner: a.owner ? { username: a.owner.username, status: a.owner.status } : null, sport: a.sport, title: a.title, source: a.source, visibility: a.visibility, startedAt: a.startedAt, distanceM: a.distanceM, movingSec: a.movingSec, avgSpeed: a.avgSpeed, maxSpeed: a.maxSpeed, gaps: a.gaps, limit: geo.MAX_SPEED[a.sport] || 40 });
router.get("/activities", wrap(async (req, res) => {
  const q = str(req.query.q, 40).toLowerCase().replace(/^@/, "");
  const filter = { ...LIVE, ...(req.query.check === "1" ? { $or: SUS } : req.query.check === "flagged" ? { "quality.flagged": true } : {}) };
  if (q) { const u = await FitUser.findOne({ username: q }).select("_id").lean(); filter.owner = u ? u._id : null; }
  const rows = await FitActivity.find(filter).sort({ createdAt: -1 }).limit(100).select("-track -elevProfile").populate("owner", "username status").lean();
  res.json({ success: true, items: rows.map(actRow) });
}));
router.get("/routes", wrap(async (req, res) => {
  const rows = await FitRoute.find(req.query.all === "1" ? {} : { visibility: "public" }).sort({ createdAt: -1 }).limit(100).select("name sport visibility distanceM createdAt owner").populate("owner", "username status").lean();
  res.json({ success: true, items: rows.map((r) => ({ id: String(r._id), name: r.name, sport: r.sport, visibility: r.visibility, distanceM: r.distanceM, createdAt: r.createdAt, owner: r.owner ? { username: r.owner.username, status: r.owner.status } : null })) });
}));
async function removeThing(req, res, Model, kind) {
  need(OID.test(req.params.id), `No such ${kind}.`, 404);
  const reason = str((req.body || {}).reason, 300);
  need(reason, "Give a reason. The owner is told why.");
  const x = await Model.findById(req.params.id).select("owner title name").lean();
  need(x, `No such ${kind}.`, 404);
  if (Model === FitActivity) await purge.activities({ _id: x._id }); else await Model.deleteOne({ _id: x._id });
  await FitNotification.create({ to: x.owner, type: "announcement", text: `The site admins removed your ${kind} "${x.title || x.name}". Reason: ${reason}`.slice(0, 300) });
  record(req, { action: `fitness-${kind}-removed`, entity: kind === "activity" ? "FitActivity" : "FitRoute", entityId: x._id, summary: `Hiicrow Fitness ${kind} "${x.title || x.name}" removed: ${reason}` });
  res.json({ success: true, message: `${kind[0].toUpperCase() + kind.slice(1)} removed and the owner told why.` });
}
router.delete("/activities/:id", wrap((req, res) => removeThing(req, res, FitActivity, "activity")));
// quality flags (Phase H): an admin can say a flagged activity is fine (or take that back)
router.put("/activities/:id/quality", wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such activity.", 404);
  const a = await FitActivity.findById(req.params.id);
  need(a, "No such activity.", 404);
  const fine = (req.body || {}).ok === true;
  a.quality = { ...(a.quality ? a.quality.toObject() : {}), cleared: fine }; a.markModified("quality");
  await a.save();
  record(req, { action: fine ? "fitness-activity-cleared" : "fitness-activity-flagged", entity: "FitActivity", entityId: a._id, summary: `Hiicrow Fitness activity "${a.title}" ${fine ? "marked as fine" : "flag put back"}` });
  res.json({ success: true, flagged: !!a.quality.flagged, message: fine ? "Marked as fine. It counts in records and the heatmap again." : "Flag put back." });
}));
// run the quality rules over every activity again (after changing the rules, or once after deploying them)
router.post("/quality/recheck", wrap(async (req, res) => {
  let n = 0, flagged = 0;
  for await (const a of FitActivity.find({}).select("sport distanceM movingSec avgSpeed maxSpeed quality prs").cursor()) {
    const was = !!(a.quality && a.quality.flagged);
    quality.apply(a);
    if (a.quality.flagged) flagged++;
    if (was !== a.quality.flagged || !a.quality.checkedAt) await FitActivity.updateOne({ _id: a._id }, { $set: { quality: a.quality, ...(a.quality.flagged ? { prs: [] } : {}) } });
    else await FitActivity.updateOne({ _id: a._id }, { $set: { quality: a.quality } });
    n++;
  }
  record(req, { action: "fitness-quality-recheck", entity: "FitActivity", summary: `Hiicrow Fitness quality rules re-run on ${n} activities, ${flagged} flagged` });
  res.json({ success: true, checked: n, flagged, message: `Checked ${n} activities; ${flagged} flagged.` });
}));
// one page that walks through everything that might need a look (Phase H)
router.get("/review", wrap(async (req, res) => {
  const now = new Date(), FitLiveShare = require("../../models/fitness/FitLiveShare");
  const [openReports, flagged, cleared, suspended, banned, clubs, clubsRemoved, evUp, evRemoved, liveNow, publicRoutes, imported, heat] = await Promise.all([
    FitReport.countDocuments({ status: "open" }), FitActivity.countDocuments({ ...LIVE, "quality.flagged": true }), FitActivity.countDocuments({ ...LIVE, "quality.cleared": true }),
    FitUser.countDocuments({ status: "suspended" }), FitUser.countDocuments({ status: "banned" }),
    FitClub.countDocuments({ status: "active" }), FitClub.countDocuments({ status: "removed" }),
    FitEvent.countDocuments({ status: "scheduled", startAt: { $gte: now } }), FitEvent.countDocuments({ status: "removed" }),
    FitLiveShare.countDocuments({ endedAt: null, expiresAt: { $gt: now } }), FitRoute.countDocuments({ visibility: "public" }), FitRoute.countDocuments({ source: "import" }),
    require("../../lib/fitness/heat").meta(),
  ]);
  const unchecked = await FitActivity.countDocuments({ ...LIVE, "quality.checkedAt": { $exists: false } });
  const stale = !heat.builtAt || Date.now() - new Date(heat.builtAt).getTime() > 36 * 3600e3;
  const items = [
    { key: "reports", label: "Open reports", n: openReports, todo: openReports > 0, tab: "reports" },
    { key: "flagged", label: "Activities flagged by the quality rules", n: flagged, todo: flagged > 0, tab: "activities", note: cleared ? cleared + " marked as fine by an admin" : "" },
    { key: "unchecked", label: "Activities not yet checked by the quality rules", n: unchecked, todo: unchecked > 0, action: "recheck" },
    { key: "people", label: "Suspended or banned accounts", n: suspended + banned, todo: false, tab: "users", note: `${suspended} suspended, ${banned} banned` },
    { key: "clubs", label: "Clubs", n: clubs, todo: false, tab: "clubs", note: clubsRemoved ? clubsRemoved + " removed" : "" },
    { key: "events", label: "Upcoming events", n: evUp, todo: false, tab: "clubs", note: evRemoved ? evRemoved + " removed" : "" },
    { key: "live", label: "Live location links running now", n: liveNow, todo: false, note: "Positions are never shown here." },
    { key: "routes", label: "Public routes", n: publicRoutes, todo: false, tab: "routes", note: imported ? imported + " routes imported from files (all accounts)" : "" },
    { key: "heat", label: "Heatmap", n: heat.activities || 0, todo: stale, action: "heat", note: heat.builtAt ? `built ${new Date(heat.builtAt).toISOString()} from ${heat.activities} activities` : "never built" },
  ];
  res.json({ success: true, items, todo: items.filter((i) => i.todo).length });
}));
router.delete("/routes/:id", wrap((req, res) => removeThing(req, res, FitRoute, "route")));

/* ---------- clubs and events (Phase F) ---------- */
router.get("/clubs", wrap(async (req, res) => {
  const q = str(req.query.q, 40), f = {};
  if (["active", "removed"].includes(req.query.status)) f.status = req.query.status;
  if (q) f.name = rx(q);
  const rows = await FitClub.find(f).sort({ createdAt: -1 }).limit(100).populate("owner", "username status").lean();
  const ev = new Map((await FitEvent.aggregate([{ $match: { club: { $in: rows.map((c) => c._id) } } }, { $group: { _id: "$club", n: { $sum: 1 } } }])).map((x) => [String(x._id), x.n]));
  res.json({ success: true, items: rows.map((c) => ({ id: String(c._id), name: c.name, slug: c.slug, privacy: c.privacy, sport: c.sport, city: c.city, memberCount: c.memberCount, events: ev.get(String(c._id)) || 0, status: c.status, removedReason: c.removedReason, createdAt: c.createdAt, owner: c.owner ? { username: c.owner.username, status: c.owner.status } : null })) });
}));
router.get("/events", wrap(async (req, res) => {
  const f = ["scheduled", "cancelled", "removed"].includes(req.query.status) ? { status: req.query.status } : {};
  const rows = await FitEvent.find(f).sort({ startAt: -1 }).limit(100).populate("club", "name slug").populate("createdBy", "username").lean();
  res.json({ success: true, items: rows.map((e) => ({ id: String(e._id), title: e.title, sport: e.sport, startAt: e.startAt, status: e.status, reason: e.reason, goingCount: e.goingCount, club: e.club ? { name: e.club.name, slug: e.club.slug } : null, by: e.createdBy ? e.createdBy.username : null })) });
}));
// remove (hide, with a reason the owner sees) or restore a club or event
async function setStatus(req, res, Model, kind) {
  need(OID.test(req.params.id), `No such ${kind}.`, 404);
  const b = req.body || {}, x = await Model.findById(req.params.id);
  need(x, `No such ${kind}.`, 404);
  const removing = b.status === "removed", back = kind === "club" ? "active" : "scheduled";
  need(removing || b.status === back, `Pick removed or ${back}.`);
  const reason = str(b.reason, 300);
  if (removing) need(reason, "Give a reason. The owner is told why.");
  const name = x.name || x.title, to = kind === "club" ? x.owner : x.createdBy;
  if (kind === "club") { x.status = b.status; x.removedReason = removing ? reason : ""; }
  else { need(x.status !== "cancelled" || removing, "A cancelled event stays cancelled."); x.status = b.status; x.reason = removing ? reason : ""; }
  await x.save();
  await FitNotification.create({ to, type: kind, ref: x._id, text: (removing ? `The site admins removed your ${kind} "${name}". Reason: ${reason}` : `The site admins restored your ${kind} "${name}".`).slice(0, 300) });
  record(req, { action: `fitness-${kind}-${removing ? "removed" : "restored"}`, entity: kind === "club" ? "FitClub" : "FitEvent", entityId: x._id, summary: `Hiicrow Fitness ${kind} "${name}" ${removing ? "removed: " + reason : "restored"}` });
  res.json({ success: true, message: removing ? `${kind[0].toUpperCase() + kind.slice(1)} removed and the owner told why.` : "Restored." });
}
// the heatmap (Phase G): rebuild now (it also rebuilds by itself once a day)
router.post("/heat/rebuild", wrap(async (req, res) => {
  const info = await require("../../lib/fitness/heat").build();
  record(req, { action: "fitness-heat-rebuilt", entity: "FitHeatCell", summary: `Hiicrow Fitness heatmap rebuilt from ${info.activities} public activities` });
  res.json({ success: true, info, message: `Heatmap rebuilt from ${info.activities} public ${info.activities === 1 ? "activity" : "activities"} by ${info.people} ${info.people === 1 ? "person" : "people"}.` });
}));
router.put("/clubs/:id/status", wrap((req, res) => setStatus(req, res, FitClub, "club")));
router.put("/events/:id/status", wrap((req, res) => setStatus(req, res, FitEvent, "event")));

/* ---------- comments and photos ---------- */
router.delete("/comments/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "That comment is gone.", 404);
  const reason = str((req.body || {}).reason, 300);
  need(reason, "Give a reason. The writer is told why.");
  const c = await FitComment.findById(req.params.id).lean();
  need(c, "That comment is gone.", 404);
  await FitComment.deleteOne({ _id: c._id });
  await FitActivity.updateOne({ _id: c.activity }, { $inc: { commentCount: -1 } });
  const t = await FitActivity.findById(c.activity).select("title").lean();
  if (t) await FitNotification.deleteOne({ to: c.owner, actor: c.author, type: "comment", ref: c.activity, text: require("./feed").commentNote(t.title, c.text) });
  await FitNotification.create({ to: c.author, type: "announcement", ref: c.activity, text: `The site admins removed your comment "${c.text.slice(0, 80)}". Reason: ${reason}`.slice(0, 300) });
  record(req, { action: "fitness-comment-removed", entity: "FitComment", entityId: c._id, summary: `Hiicrow Fitness comment removed: ${reason}`, details: { text: c.text } });
  res.json({ success: true, message: "Comment removed and the writer told why." });
}));
// newest activity photos, to look through
router.get("/photos", wrap(async (req, res) => {
  const rows = await FitActivity.aggregate([{ $match: { "photos.0": { $exists: true } } }, { $unwind: "$photos" }, { $sort: { "photos.at": -1 } }, { $limit: 60 },
    { $lookup: { from: "fitusers", localField: "owner", foreignField: "_id", as: "o" } }, { $project: { title: 1, visibility: 1, photo: "$photos", username: { $first: "$o.username" } } }]);
  res.json({ success: true, items: rows.map((r) => ({ id: String(r.photo.id), at: r.photo.at, activity: String(r._id), title: r.title, visibility: r.visibility, owner: r.username || "?" })) });
}));
router.get("/photos/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id) && await FitActivity.exists({ "photos.id": req.params.id }), "That photo is gone.", 404);
  await media.show(res, req.params.id, { cache: "private, no-store" });
}));
router.delete("/photos/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "That photo is gone.", 404);
  const reason = str((req.body || {}).reason, 300);
  need(reason, "Give a reason. The owner is told why.");
  const a = await FitActivity.findOne({ "photos.id": req.params.id }).select("owner title photos");
  need(a, "That photo is gone.", 404);
  await FitActivity.updateOne({ _id: a._id }, { $pull: { photos: { id: a.photos.find((p) => String(p.id) === req.params.id).id } } });
  await media.remove(req.params.id);
  await FitNotification.create({ to: a.owner, type: "announcement", ref: a._id, text: `The site admins removed a photo from "${a.title}". Reason: ${reason}`.slice(0, 300) });
  record(req, { action: "fitness-photo-removed", entity: "FitActivity", entityId: a._id, summary: `Hiicrow Fitness photo removed from "${a.title}": ${reason}` });
  res.json({ success: true, message: "Photo removed and the owner told why." });
}));

/* ---------- announcement to everyone ---------- */
router.post("/announcements", wrap(async (req, res) => {
  const text = str((req.body || {}).text, 300);
  need(text.length >= 5, "Write the announcement (5 to 300 characters).");
  const ids = await FitUser.find({ status: "active" }).select("_id").lean();
  for (let i = 0; i < ids.length; i += 1000) await FitNotification.insertMany(ids.slice(i, i + 1000).map((u) => ({ to: u._id, type: "announcement", text })), { ordered: false });
  record(req, { action: "fitness-announcement", entity: "FitNotification", summary: `Hiicrow Fitness announcement to ${ids.length} people: ${text}` });
  res.json({ success: true, message: `Sent to ${ids.length} ${ids.length === 1 ? "person" : "people"}.`, sent: ids.length });
}));

module.exports = router;
