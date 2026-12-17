// /api/fitness/routes: plan a route on the map, keep it, share it, find public ones nearby, download it as GPX.
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitRoute = require("../../models/fitness/FitRoute");
const geo = require("../../lib/fitness/geo");
const { need: signedIn, maybe } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap, str, OID } = require("../../lib/fitness/util");
const { card, CARD } = require("./shape");
const social = require("./social");
const { canView } = require("./activities");
const multer = require("multer");
const importers = require("../../lib/fitness/importers");
const FitActivity = require("../../models/fitness/FitActivity");
const importLimit = rateLimit({ windowMs: 3600e3, max: 30, message: "That's a lot of route files in an hour. Try again later.", key: (req) => "u" + req.fit._id });
const upload = (req, res, next) => multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 } }).single("file")(req, res, (err) => {
  if (err) return res.status(400).json({ success: false, message: err.code === "LIMIT_FILE_SIZE" ? "Route files can be up to 10 MB." : "That upload didn't work. Try again." });
  next();
});
// fewer points with the same shape: Douglas-Peucker, distances in metres (flat-earth is fine at this scale)
function simplify(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const k = Math.cos((pts[0][0] * Math.PI) / 180) * 111195, xy = pts.map((p) => [p[1] * k, p[0] * 111195]);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let best = -1, at = -1;
    const [ax, ay] = xy[a], [bx, by] = xy[b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i]; let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); if (d > best) { best = d; at = i; }
    }
    if (best > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const writeLimit = rateLimit({ windowMs: 60e3, max: 30, message: "Slow down a little and try again.", key: (req) => "u" + req.fit._id });
const snapLimit = rateLimit({ windowMs: 60e3, max: 30, message: "Too many road lookups. Wait a minute.", key: (req) => "u" + req.fit._id });
const SPORTS = ["Run", "Walk", "Hike", "Ride"];
const num = (v) => typeof v === "number" && Number.isFinite(v);
const okPt = (p) => Array.isArray(p) && num(p[0]) && num(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
const r6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

/* ---------- following roads ----------
   FIT_ROUTER_URL is an OSRM server address with {profile} for foot or bike. When it isn't set, the free FOSSGIS
   server is used (light use only: at most 1 request a second from the whole site, which /snap keeps to, with
   attribution on the page). FIT_ROUTER_URL=off draws routes as straight lines only. */
const FOSSGIS = "https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/";
const routerUrl = () => { const v = (process.env.FIT_ROUTER_URL || "").trim(); return v.toLowerCase() === "off" ? "" : v || FOSSGIS; };
let lastSnap = 0;
router.get("/config", (req, res) => res.json({ success: true, snap: !!routerUrl() }));
router.post("/snap", signedIn, snapLimit, wrap(async (req, res) => {
  need(routerUrl(), "Following roads isn't set up on this site, so routes use straight lines.", 503);
  const b = req.body || {}, pts = Array.isArray(b.points) ? b.points : [];
  need(pts.length >= 2 && pts.length <= 25 && pts.every(okPt), "Add 2 to 25 points to follow roads.");
  const wait = lastSnap + 1100 - Date.now(); // the free server asks for at most one request a second, from the whole site
  lastSnap = Math.max(Date.now(), lastSnap + 1100);
  if (wait > 0) { need(wait < 8000, "The road finder is busy. Try again in a few seconds.", 429); await new Promise((r) => setTimeout(r, wait)); }
  const profile = b.sport === "Ride" ? "bike" : "foot";
  const url = routerUrl().replace("{profile}", profile) + pts.map((p) => `${p[1]},${p[0]}`).join(";") + "?overview=full&geometries=geojson";
  let j;
  try {
    const r = await fetch(url, { headers: { "User-Agent": "HiicrowFitness/1.0 (student project; hiicrow.site)" }, signal: AbortSignal.timeout(10e3) });
    j = r.ok ? await r.json() : null;
  } catch { j = null; }
  const g = j && j.code === "Ok" && j.routes && j.routes[0] && j.routes[0].geometry;
  need(g && Array.isArray(g.coordinates) && g.coordinates.length >= 2, "No road route was found between those points. Try moving them, or turn off \"Follow roads\".", 502);
  const path = g.coordinates.slice(0, 20000).filter((c) => Array.isArray(c) && num(c[0]) && num(c[1])).map((c) => r6([c[1], c[0]]));
  res.json({ success: true, path, distanceM: geo.lineLength(path) });
}));

function view(r, owner, mine, full) {
  return {
    id: String(r._id), owner: card(owner), mine, name: r.name, description: r.description, sport: r.sport, visibility: r.visibility,
    snapped: r.snapped, source: r.source || "planned", distanceM: r.distanceM, elevGainM: r.elevGainM, elevSource: r.elevSource, createdAt: r.createdAt,
    ...(full ? { waypoints: r.waypoints, path: r.path, elevProfile: r.elevProfile, bbox: r.bbox } : { start: [r.start.coordinates[1], r.start.coordinates[0]], preview: thin(r.path, 60) }),
  };
}
const thin = (p, n) => (p.length <= n ? p : Array.from({ length: n }, (_, i) => p[Math.round((i * (p.length - 1)) / (n - 1))]));

async function readBody(b, current) {
  const out = {};
  if (b.name !== undefined || !current) { const n = str(b.name, 80); need(n, "Give the route a name."); out.name = n; }
  if (b.description !== undefined) out.description = str(b.description, 1000);
  if (b.sport !== undefined || !current) { need(SPORTS.includes(b.sport), "Pick Run, Walk, Hike or Ride."); out.sport = b.sport; }
  if (b.visibility !== undefined) { need(["public", "private"].includes(b.visibility), "Pick who can see it."); out.visibility = b.visibility; }
  if (b.waypoints !== undefined || !current) {
    const w = Array.isArray(b.waypoints) ? b.waypoints : [];
    need(w.length >= 2 && w.length <= 200 && w.every(okPt), "A route needs 2 to 200 points. Tap the map to add them.");
    const snapped = b.snapped === true && Array.isArray(b.path);
    const path = snapped ? b.path : w;
    need(path.length >= 2 && path.length <= 20000 && path.every(okPt), "That route line couldn't be read. Try again.");
    out.waypoints = w.map(r6); out.path = path.map(r6); out.snapped = snapped;
    out.distanceM = geo.lineLength(out.path);
    need(out.distanceM >= 50, "That route is under 50 m. Add more points.");
    need(out.distanceM <= 1e6, "Routes can be at most 1,000 km.");
    const lats = out.path.map((p) => p[0]), lngs = out.path.map((p) => p[1]);
    out.bbox = [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)];
    out.start = { type: "Point", coordinates: [out.path[0][1], out.path[0][0]] };
    const e = await geo.elevation([out.path.map((p, i) => [p[0], p[1], i])]);
    Object.assign(out, { elevGainM: e.elevGainM, elevSource: e.elevSource, elevProfile: e.elevProfile });
  }
  return out;
}

router.post("/", signedIn, writeLimit, wrap(async (req, res) => {
  const me = await FitUser.findById(req.fit._id).select(CARD);
  need(me, "Please sign in to Hiicrow Fitness.", 401);
  need((await FitRoute.countDocuments({ owner: me._id })) < 500, "You have 500 routes. Delete some first.");
  const r = await FitRoute.create({ owner: me._id, ...(await readBody(req.body || {}, null)) });
  res.status(201).json({ success: true, route: view(r, me, true, true) });
}));

// a route from a GPX, TCX or FIT file (a planned route, a track from another app, or a watch file)
router.post("/import", signedIn, importLimit, upload, wrap(async (req, res) => {
  need(req.file, "Pick a GPX, TCX or FIT file.");
  const me = await FitUser.findById(req.fit._id).select(CARD);
  need((await FitRoute.countDocuments({ owner: me._id })) < 500, "You have 500 routes. Delete some first.");
  const f = await importers.readRoute(req.file.buffer);
  // drop repeated points and single wild jumps, then keep the shape with fewer points
  let pts = [];
  for (const p of f.points) { const q = pts[pts.length - 1]; if (!q || (geo.dist(q, p) >= 2)) pts.push(r6(p)); }
  pts = pts.filter((p, i) => i === 0 || i === pts.length - 1 || !(geo.dist(pts[i - 1], p) > 20000 && geo.dist(p, pts[i + 1]) > 20000));
  need(pts.length >= 2, "This file has no route in it (no positions).");
  let path = simplify(pts, 3); if (path.length > 20000) path = thin(path, 20000);
  let way = simplify(pts, 25); if (way.length > 200) way = thin(way, 200);
  if (way.length < 2) way = [path[0], path[path.length - 1]];
  const b = req.body || {}, fileSport = ["Run", "Walk", "Hike", "Ride"].includes(f.sport) ? f.sport : f.sport === "Trek" ? "Hike" : null;
  const name = str(b.name, 80) || str(f.name, 80) || str(String(req.file.originalname || "").replace(/\.(gpx|tcx|fit)(\.gz)?$/i, "").replace(/[_-]+/g, " "), 80) || "Imported route";
  const body = await readBody({ name, sport: SPORTS.includes(b.sport) ? b.sport : fileSport || "Run", visibility: b.visibility === "public" ? "public" : "private", description: b.description || "", waypoints: way, snapped: true, path }, null);
  const r = await FitRoute.create({ owner: me._id, ...body, source: "import" });
  res.status(201).json({ success: true, route: view(r, me, true, true), points: { file: f.points.length, kept: path.length }, message: `Route "${r.name}" added from the file.` });
}));

// popular routes: public routes ranked by how many different people did them (their public activities that followed it)
router.get("/popular", maybe, wrap(async (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng), km = Math.min(200, Math.max(1, Number(req.query.km) || 50));
  const near = okPt([lat, lng]), sport = SPORTS.includes(req.query.sport) ? req.query.sport : null;
  const used = await FitActivity.aggregate([
    { $match: { route: { $ne: null }, visibility: "public", archived: { $ne: true }, "quality.flagged": { $ne: true } } },
    { $group: { _id: "$route", people: { $addToSet: "$owner" }, n: { $sum: 1 }, last: { $max: "$startedAt" } } },
  ]);
  const ok = new Set((await FitUser.find({ _id: { $in: [...new Set(used.flatMap((u) => u.people.map(String)))] }, status: "active", isPrivate: { $ne: true } }).select("_id").lean()).map((u) => String(u._id)));
  const hide = new Set(req.fit ? (await social.blockedIds(req.fit._id)).map(String) : []);
  const stats = new Map(used.map((u) => { const p = u.people.map(String).filter((x) => ok.has(x) && !hide.has(x)); return [String(u._id), { people: p.length, last: u.last }]; }).filter(([, s]) => s.people > 0));
  const rows = await FitRoute.find({ _id: { $in: [...stats.keys()] }, visibility: "public", owner: { $nin: [...hide] }, ...(sport ? { sport } : {}) }).select("-waypoints -elevProfile").populate("owner", CARD).lean();
  const items = rows.filter((r) => r.owner && r.owner.status === "active" && !r.owner.isPrivate)
    .map((r) => ({ r, s: stats.get(String(r._id)), away: near ? geo.dist([lat, lng], [r.start.coordinates[1], r.start.coordinates[0]]) : null }))
    .filter((x) => !near || x.away <= km * 1000)
    .sort((a, b) => b.s.people - a.s.people || new Date(b.s.last) - new Date(a.s.last)).slice(0, 30)
    .map((x) => ({ ...view(x.r, x.r.owner, !!(req.fit && String(x.r.owner._id) === String(req.fit._id)), false), people: x.s.people, lastDone: x.s.last, awayM: x.away === null ? null : Math.round(x.away) }));
  res.json({ success: true, items });
}));

router.get("/mine", signedIn, wrap(async (req, res) => {
  const me = await FitUser.findById(req.fit._id).select(CARD).lean();
  const list = await FitRoute.find({ owner: req.fit._id }).sort({ createdAt: -1 }).limit(200).select("-waypoints -elevProfile").lean();
  res.json({ success: true, items: list.map((r) => view(r, me, true, false)) });
}));

// public routes starting near a place
router.get("/explore", maybe, wrap(async (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng), km = Math.min(100, Math.max(1, Number(req.query.km) || 25));
  need(okPt([lat, lng]), "Where should we look? Move the map or allow your location.");
  const hide = req.fit ? await social.blockedIds(req.fit._id) : [];
  const rows = await FitRoute.find({ visibility: "public", owner: { $nin: hide }, start: { $near: { $geometry: { type: "Point", coordinates: [lng, lat] }, $maxDistance: km * 1000 } } })
    .limit(60).select("-waypoints -elevProfile").populate("owner", CARD).lean();
  // routes of private accounts only for their followers
  const priv = rows.filter((r) => r.owner && r.owner.isPrivate).map((r) => r.owner._id);
  const followed = new Set(req.fit && priv.length ? (await require("../../models/fitness/FitFollow").find({ follower: req.fit._id, followee: { $in: priv }, status: "accepted" }).select("followee").lean()).map((f) => String(f.followee)) : []);
  const items = rows.filter((r) => r.owner && r.owner.status === "active" && (!r.owner.isPrivate || followed.has(String(r.owner._id)) || (req.fit && String(r.owner._id) === String(req.fit._id))))
    .slice(0, 40).map((r) => view(r, r.owner, !!(req.fit && String(r.owner._id) === String(req.fit._id)), false));
  res.json({ success: true, items });
}));

async function load(req, id) {
  need(OID.test(String(id)), "That route doesn't exist.", 404);
  const r = await FitRoute.findById(id);
  need(r, "That route doesn't exist.", 404);
  const owner = await FitUser.findById(r.owner).select(CARD + " _id").lean();
  const mine = !!(req.fit && String(req.fit._id) === String(r.owner));
  need(await canView(req.fit, owner, r.visibility), "That route doesn't exist, or you can't see it.", 404);
  return { r, owner, mine };
}
router.get("/:id", maybe, wrap(async (req, res) => { const { r, owner, mine } = await load(req, req.params.id); res.json({ success: true, route: view(r, owner, mine, true) }); }));
router.get("/:id/gpx", maybe, wrap(async (req, res) => {
  const { r } = await load(req, req.params.id);
  res.set({ "Content-Type": "application/gpx+xml; charset=utf-8", "Content-Disposition": `attachment; filename="hiicrow-route-${String(r._id).slice(-6)}.gpx"` });
  res.send(geo.gpx({ name: r.name, segs: [r.path], kind: "rte" }));
}));
router.put("/:id", signedIn, writeLimit, wrap(async (req, res) => {
  const { r, owner, mine } = await load(req, req.params.id);
  need(mine, "That route doesn't exist, or you can't see it.", 404);
  Object.assign(r, await readBody(req.body || {}, r)); await r.save();
  res.json({ success: true, route: view(r, owner, true, true), message: "Saved." });
}));
router.delete("/:id", signedIn, writeLimit, wrap(async (req, res) => {
  const { r, mine } = await load(req, req.params.id);
  need(mine, "That route doesn't exist, or you can't see it.", 404);
  await r.deleteOne();
  res.json({ success: true, message: "Route deleted." });
}));

social.DELETE_HOOKS.push((uid) => FitRoute.deleteMany({ owner: uid }));
module.exports = router;
