// Phase E: GET /api/fitness/me/export — everything Hiicrow Fitness keeps about the signed-in person, as one zip of
// JSON and GPX files, plus their imported files and photos exactly as stored. Nobody else's private data is in it:
// other people appear only by username (who you follow, who follows you, whose activity you commented on).
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const FitRoute = require("../../models/fitness/FitRoute");
const FitFollow = require("../../models/fitness/FitFollow");
const FitBlock = require("../../models/fitness/FitBlock");
const FitComment = require("../../models/fitness/FitComment");
const FitKudos = require("../../models/fitness/FitKudos");
const FitReport = require("../../models/fitness/FitReport");
const FitNotification = require("../../models/fitness/FitNotification");
const FitGear = require("../../models/fitness/FitGear");
const FitGoal = require("../../models/fitness/FitGoal");
const FitTraining = require("../../models/fitness/FitTraining");
const FitClub = require("../../models/fitness/FitClub");
const FitClubMember = require("../../models/fitness/FitClubMember");
const FitEvent = require("../../models/fitness/FitEvent");
const FitRsvp = require("../../models/fitness/FitRsvp");
const geo = require("../../lib/fitness/geo");
const media = require("../../lib/fitness/media");
const { zip } = require("../../lib/fitness/zip");
const shape = require("./shape");
const { need: signedIn } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap } = require("../../lib/fitness/util");

const limit = rateLimit({ windowMs: 60 * 60e3, max: 5, message: "You've downloaded your data a few times this hour. Try again later.", key: (req) => "u" + req.fit._id });
const FILES_CAP = 200 * 1024 * 1024; // photos and imported files together; past this they are listed but left out
const json = (x) => JSON.stringify(x, null, 2);
const safe = (s) => String(s || "").replace(/[^\w.-]+/g, "_").slice(0, 80);
const day = (d) => new Date(d).toISOString().slice(0, 10);

router.get("/me/export", signedIn, limit, wrap(async (req, res) => {
  const u = await FitUser.findById(req.fit._id);
  need(u, "Please sign in to Hiicrow Fitness.", 401);
  const uid = u._id, files = [], left = [];
  let bytes = 0;
  const addFile = async (name, id) => {
    try {
      const buf = await media.readRaw(id);
      if (bytes + buf.length > FILES_CAP) { left.push(name); return; }
      bytes += buf.length; files.push({ name, data: buf });
    } catch { left.push(name + " (couldn't be read)"); }
  };
  const names = async (ids) => new Map((await FitUser.find({ _id: { $in: ids } }).select("username").lean()).map((x) => [String(x._id), x.username]));

  // profile and settings
  files.push({ name: "profile.json", data: json({ ...shape.me(u), statusReason: undefined, exportedAt: new Date() }) });
  if (u.avatar) await addFile("photos/profile-picture.jpg", u.avatar);

  // activities: everything, with tracks and sensor data, and a GPX for each one with a map
  const acts = await FitActivity.find({ owner: uid }).select("+streams").sort({ startedAt: 1 }).lean();
  files.push({ name: "activities.json", data: json(acts.map((a) => ({ ...a, _id: String(a._id), owner: undefined, clientId: undefined }))) });
  for (const a of acts) {
    const base = day(a.startedAt) + "-" + String(a._id).slice(-6);
    if (a.track) files.push({ name: `activities/${base}.gpx`, data: geo.gpx({ name: a.title, segs: a.track, start: a.startedAt }) });
    if (a.original && a.original.id) await addFile(`imported-files/${base}-${safe(a.original.name)}`, a.original.id);
    for (const p of a.photos || []) await addFile(`photos/${base}-${String(p.id).slice(-6)}.jpg`, p.id);
  }

  // routes I planned
  const routes = await FitRoute.find({ owner: uid }).lean();
  files.push({ name: "routes.json", data: json(routes.map((r) => ({ ...r, _id: String(r._id), owner: undefined }))) });
  for (const r of routes) if (r.path && r.path.length > 1) files.push({ name: `routes/${safe(r.name)}-${String(r._id).slice(-6)}.gpx`, data: geo.gpx({ name: r.name, segs: [r.path], kind: "rte" }) });

  // people: only usernames
  const follows = await FitFollow.find({ $or: [{ follower: uid }, { followee: uid }] }).lean();
  const blocks = await FitBlock.find({ blocker: uid }).lean();
  const who = await names([...follows.map((f) => f.follower), ...follows.map((f) => f.followee), ...blocks.map((b) => b.blocked)]);
  const at = (id) => who.get(String(id)) || "(deleted account)";
  files.push({ name: "people.json", data: json({
    following: follows.filter((f) => String(f.follower) === String(uid)).map((f) => ({ username: at(f.followee), status: f.status, since: f.createdAt })),
    followers: follows.filter((f) => String(f.followee) === String(uid)).map((f) => ({ username: at(f.follower), status: f.status, since: f.createdAt })),
    blocked: blocks.map((b) => ({ username: at(b.blocked), since: b.createdAt })),
  }) });

  // what I wrote or gave on activities (mine and others')
  const comments = await FitComment.find({ author: uid }).sort({ createdAt: 1 }).lean();
  const kudos = await FitKudos.find({ from: uid }).sort({ createdAt: 1 }).lean();
  files.push({ name: "comments.json", data: json(comments.map((c) => ({ activity: String(c.activity), text: c.text, at: c.createdAt }))) });
  files.push({ name: "kudos-given.json", data: json(kudos.map((k) => ({ activity: String(k.activity), at: k.createdAt }))) });
  const reports = await FitReport.find({ reporter: uid }).lean();
  files.push({ name: "reports-you-made.json", data: json(reports.map((r) => ({ type: r.targetType, target: String(r.targetId), reason: r.reason, details: r.details, status: r.status, at: r.createdAt }))) });

  // gear, goals, training plans, notifications
  const strip = (list) => list.map((x) => ({ ...x, _id: String(x._id), owner: undefined }));
  files.push({ name: "gear.json", data: json(strip(await FitGear.find({ owner: uid }).lean())) });
  files.push({ name: "goals.json", data: json(strip(await FitGoal.find({ owner: uid }).lean())) });
  files.push({ name: "training-plans.json", data: json(strip(await FitTraining.find({ owner: uid }).lean())) });
  // clubs I'm in, events I made or answered (Phase F)
  const ms = await FitClubMember.find({ user: uid }).lean(), cl = new Map((await FitClub.find({ _id: { $in: ms.map((m) => m.club) } }).select("name slug").lean()).map((c) => [String(c._id), c]));
  files.push({ name: "clubs.json", data: json(ms.map((m) => ({ club: (cl.get(String(m.club)) || {}).name || "(deleted club)", role: m.role, status: m.status, since: m.createdAt }))) });
  const rsv = await FitRsvp.find({ user: uid }).lean(), evs = new Map((await FitEvent.find({ $or: [{ _id: { $in: rsv.map((r) => r.event) } }, { createdBy: uid }] }).lean()).map((e) => [String(e._id), e]));
  const ans = new Map(rsv.map((r) => [String(r.event), r.answer]));
  files.push({ name: "events.json", data: json([...evs.values()].map((e) => ({ title: e.title, sport: e.sport, startAt: e.startAt, status: e.status, youMadeIt: String(e.createdBy) === String(uid), yourAnswer: ans.get(String(e._id)) || null, description: String(e.createdBy) === String(uid) ? e.description : undefined }))) });

  const notes = await FitNotification.find({ to: uid }).sort({ createdAt: -1 }).lean();
  files.push({ name: "notifications.json", data: json(notes.map((n) => ({ type: n.type, text: n.text, read: n.read, at: n.createdAt }))) });

  files.unshift({ name: "README.txt", data: [
    `Your Hiicrow Fitness data, exported ${new Date().toISOString()} for @${u.username}.`,
    "Hiicrow Fitness is part of hiicrow.site, a student-built site. Not an official GEHU service.",
    "",
    "profile.json             your profile and settings (your password is never included)",
    "activities.json          every activity, with its GPS points ([lat, lng, seconds, height]) and heart rate, power and cadence",
    "activities/*.gpx         one GPX file per activity with a map, for other apps",
    "imported-files/          the GPX, TCX and FIT files you imported, exactly as uploaded",
    "photos/                  your profile picture and activity photos",
    "routes.json, routes/     the routes you planned",
    "people.json              who you follow, who follows you, who you blocked (usernames only)",
    "comments.json, kudos-given.json, reports-you-made.json",
    "gear.json, goals.json, training-plans.json, notifications.json",
    "clubs.json, events.json   clubs you're in and events you made or answered",
    ...(left.length ? ["", `Left out to keep the download under ${FILES_CAP / 1048576} MB (download them from each activity):`, ...left.map((x) => "  " + x)] : []),
    "",
  ].join("\r\n") });

  const out = zip(files);
  res.set({ "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="hiicrow-fitness-${u.username}-${day(Date.now())}.zip"`, "Cache-Control": "no-store", "Content-Length": out.length, "Access-Control-Expose-Headers": "Content-Disposition" }); // the page reads the file name across origins
  res.send(out);
}));

module.exports = router;
