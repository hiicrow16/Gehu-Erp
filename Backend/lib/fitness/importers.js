// Reading activity files from watches and other apps: GPX, TCX and FIT (also .gz). Only what the file really
// contains is used. Positions and times become a normal track, which then goes through the same checks as a
// phone recording (geo.clean). A file with no positions (treadmill, pool) gives its own totals, or is refused.
const zlib = require("zlib");
const FitParser = require("fit-file-parser").default;

const MAX_UNZIPPED = 60 * 1024 * 1024;
const MIN_TIME = Date.UTC(2000, 0, 1);
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// the sport names files use, to ours
function sportOf(s) {
  s = String(s || "").toLowerCase();
  if (!s) return null;
  if (/swim/.test(s)) return "Swim";
  if (/hik/.test(s)) return "Hike";
  if (/walk/.test(s)) return "Walk";
  if (/run|jog/.test(s)) return "Run";
  if (/cycl|bik|ride|ebike/.test(s)) return "Ride";
  if (/train|strength|fitness|gym|cardio|yoga/.test(s)) return "Gym";
  return null;
}
const ent = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&").trim();
const tag = (xml, name) => { const m = new RegExp("<(?:\\w+:)?" + name + "\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?" + name + ">", "i").exec(xml); return m ? ent(m[1]) : null; };
const attr = (s, name) => { const m = new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i").exec(s); return m ? m[1] : null; };
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
// heart rate, power and cadence as the file has them: [ms, hr, watts, cad], only rows with at least one of them
const sens = (out, t, hr, w, cad) => { if (!isNaN(t) && t !== null && (hr !== null || w !== null || cad !== null)) out.push([t, hr, w, cad]); };
const ext = (body, names) => { for (const n of names) { const v = num(tag(body, n)); if (v !== null) return v; } return null; };

function gpx(xml) {
  const trk = /<(?:\w+:)?trk\b[\s\S]*?<\/(?:\w+:)?trk>/gi;
  const segs = [], sensors = [];
  let name = null, type = null, m;
  while ((m = trk.exec(xml))) {
    const t = m[0];
    name = name || tag(t.replace(/<(?:\w+:)?trkseg[\s\S]*/i, ""), "name");
    type = type || tag(t.replace(/<(?:\w+:)?trkseg[\s\S]*/i, ""), "type");
    const segRe = /<(?:\w+:)?trkseg\b[\s\S]*?<\/(?:\w+:)?trkseg>/gi;
    let s;
    while ((s = segRe.exec(t))) {
      const pts = [], ptRe = /<(?:\w+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?trkpt>)/gi;
      let p;
      while ((p = ptRe.exec(s[0]))) {
        const lat = num(attr(p[1], "lat")), lng = num(attr(p[1], "lon")), body = p[2] || "", time = Date.parse(tag(body, "time") || "");
        if (lat === null || lng === null) continue;
        pts.push([lat, lng, isNaN(time) ? null : time, num(tag(body, "ele"))]);
        const x = tag(body, "extensions");
        if (x) sens(sensors, time, ext(x, ["hr", "heartrate"]), ext(x, ["power", "PowerInWatts", "watts"]), ext(x, ["cad", "cadence"]));
      }
      if (pts.length) segs.push(pts);
    }
  }
  if (!segs.length) {
    if (/<(?:\w+:)?rtept\b/i.test(xml)) throw bad("This GPX file is a planned route (no recorded times), not an activity. Plan routes in Routes instead.");
    throw bad("No track points were found in this GPX file.");
  }
  if (segs.some((s) => s.some((p) => p[2] === null))) throw bad("This GPX file has no times on its points, so it's a route, not a recorded activity.");
  return { format: "gpx", name: name || tag(xml.replace(/<(?:\w+:)?trk\b[\s\S]*/i, ""), "name"), sport: sportOf(type), segs, sensors };
}

function tcx(xml) {
  const act = /<(?:\w+:)?Activity\b([^>]*)>/i.exec(xml);
  const sport = sportOf(act && attr(act[1], "Sport"));
  const segs = [], sensors = [], trackRe = /<(?:\w+:)?Track\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Track>/gi;
  let t, dist = 0, secs = 0, any = false;
  while ((t = trackRe.exec(xml))) {
    const pts = [], tpRe = /<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi;
    let p;
    while ((p = tpRe.exec(t[1]))) {
      any = true;
      const lat = num(tag(p[1], "LatitudeDegrees")), lng = num(tag(p[1], "LongitudeDegrees")), time = Date.parse(tag(p[1], "Time") || "");
      const hrb = /<(?:\w+:)?HeartRateBpm\b[^>]*>([\s\S]*?)<\/(?:\w+:)?HeartRateBpm>/i.exec(p[1]), x = tag(p[1], "Extensions") || "";
      sens(sensors, time, hrb ? num(tag(hrb[1], "Value")) : null, ext(x, ["Watts"]), num(tag(p[1], "Cadence")) ?? ext(x, ["RunCadence"]));
      if (lat === null || lng === null || isNaN(time)) continue;
      pts.push([lat, lng, time, num(tag(p[1], "AltitudeMeters"))]);
    }
    if (pts.length) segs.push(pts);
  }
  // totals from the laps, for files without positions (treadmill)
  const lapRe = /<(?:\w+:)?Lap\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?Lap>/gi;
  let l, start = null;
  while ((l = lapRe.exec(xml))) {
    start = start || Date.parse(attr(l[1], "StartTime") || "");
    const body = l[2].replace(/<(?:\w+:)?Track\b[\s\S]*?<\/(?:\w+:)?Track>/gi, "");
    dist += num(tag(body, "DistanceMeters")) || 0; secs += num(tag(body, "TotalTimeSeconds")) || 0;
  }
  if (!segs.length && !any && !secs) throw bad("No activity was found in this TCX file.");
  return { format: "tcx", name: tag(xml.replace(/<(?:\w+:)?Lap\b[\s\S]*/i, ""), "Notes"), sport, segs, sensors, totals: segs.length ? null : { startedAt: start, distanceM: dist, elapsedSec: secs } };
}

async function fit(buf) {
  let d;
  try { d = await new FitParser({ force: false, mode: "list", speedUnit: "m/s", lengthUnit: "m" }).parseAsync(buf); }
  catch (e) { throw bad("This FIT file couldn't be read (" + String(e && e.message || e).slice(0, 80) + ")."); }
  const recs = d.records || [], ses = (d.sessions || [])[0] || {};
  const pts = [], sensors = [];
  for (const r of recs) {
    const t = r.timestamp instanceof Date ? r.timestamp.getTime() : NaN;
    const cad = num(r.cadence);
    sens(sensors, t, num(r.heart_rate), num(r.power), cad === null ? null : cad + (num(r.fractional_cadence) || 0));
    if (num(r.position_lat) === null || num(r.position_long) === null || isNaN(t)) continue;
    pts.push([r.position_lat, r.position_long, t, num(r.enhanced_altitude ?? r.altitude)]);
  }
  const start = ses.start_time instanceof Date ? ses.start_time.getTime() : recs[0] && recs[0].timestamp instanceof Date ? recs[0].timestamp.getTime() : null;
  if (!pts.length && !ses.total_timer_time) throw bad("This FIT file has no recorded activity in it.");
  return {
    format: "fit", name: null, sport: sportOf(ses.sport) || sportOf(ses.sub_sport), segs: pts.length ? [pts] : [], sensors,
    totals: pts.length ? null : { startedAt: start, distanceM: num(ses.total_distance) || 0, elapsedSec: num(ses.total_elapsed_time) || num(ses.total_timer_time) || 0, movingSec: num(ses.total_timer_time) },
  };
}

// buffer → { format, name, sport, segs: [[[lat, lng, ms, alt]]], sensors: [[ms, hr, watts, cad]], totals }
async function read(raw) {
  let buf = raw;
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try { buf = zlib.gunzipSync(buf, { maxOutputLength: MAX_UNZIPPED }); } catch { throw bad("This .gz file couldn't be unpacked."); }
  }
  let out;
  if (buf.length > 12 && buf.slice(8, 12).toString("latin1") === ".FIT") out = await fit(buf);
  else {
    const xml = buf.toString("utf8", 0, Math.min(buf.length, MAX_UNZIPPED));
    if (/<(?:\w+:)?gpx\b/i.test(xml.slice(0, 4000))) out = gpx(xml);
    else if (/<(?:\w+:)?TrainingCenterDatabase\b/i.test(xml.slice(0, 4000))) out = tcx(xml);
    else throw bad("Use a GPX, TCX or FIT file (it may be .gz).");
  }
  for (const s of out.segs) for (const p of s) if (p[2] < MIN_TIME) throw bad("The times in this file are before the year 2000. Check the file.");
  return { ...out, unzipped: buf };
}
// A planned route from a file (Phase G): only the line matters, times are not needed. GPX tracks, GPX routes
// (rtept) or waypoints in order, TCX courses or activities, FIT files. buffer → { format, name, sport, points: [[lat, lng]] }
async function readRoute(raw) {
  let buf = raw;
  if (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    try { buf = zlib.gunzipSync(buf, { maxOutputLength: MAX_UNZIPPED }); } catch { throw bad("This .gz file couldn't be unpacked."); }
  }
  const okPt = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && !(la === 0 && lo === 0);
  if (buf.length > 12 && buf.slice(8, 12).toString("latin1") === ".FIT") {
    let parsed;
    try { parsed = await new FitParser({ force: false, mode: "list", speedUnit: "m/s", lengthUnit: "m" }).parseAsync(buf); } catch { throw bad("This FIT file couldn't be read."); }
    const pts = (parsed.records || []).map((r) => [Number(r.position_lat), Number(r.position_long)]).filter((p) => okPt(p[0], p[1]));
    const ses = (parsed.sessions || [])[0] || {};
    return { format: "fit", name: null, sport: sportOf(ses.sport), points: pts };
  }
  const xml = buf.toString("utf8", 0, Math.min(buf.length, MAX_UNZIPPED));
  const attr = (a, k) => { const m = new RegExp("\\b" + k + "\\s*=\\s*[\"']([^\"']+)").exec(a); return m ? Number(m[1]) : NaN; };
  const tagOf = (x, t) => { const m = new RegExp("<(?:\\w+:)?" + t + "\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?" + t + ">", "i").exec(x); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : ""; };
  if (/<(?:\w+:)?gpx\b/i.test(xml.slice(0, 4000))) {
    // tracks first, then routes, then waypoints
    for (const t of ["trkpt", "rtept", "wpt"]) {
      const re = new RegExp("<(?:\\w+:)?" + t + "\\b([^>]*?)(?:/>|>)", "gi"), pts = [];
      let m; while ((m = re.exec(xml))) { const la = attr(m[1], "lat"), lo = attr(m[1], "lon"); if (okPt(la, lo)) pts.push([la, lo]); }
      if (pts.length >= 2) {
        const head = xml.split(new RegExp("<(?:\\w+:)?" + t + "\\b", "i"))[0];
        const blk = t === "trkpt" ? head.slice(head.search(/<(?:\w+:)?trk\b/i)) : t === "rtept" ? head.slice(head.search(/<(?:\w+:)?rte\b/i)) : head;
        return { format: "gpx", name: tagOf(blk, "name") || tagOf(xml.replace(/<(?:\w+:)?(?:trk|rte|wpt)\b[\s\S]*/i, ""), "name"), sport: sportOf(tagOf(blk, "type")), points: pts };
      }
    }
    return { format: "gpx", name: "", sport: null, points: [] };
  }
  if (/<(?:\w+:)?TrainingCenterDatabase\b/i.test(xml.slice(0, 4000))) {
    const re = /<(?:\w+:)?Position\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Position>/gi, pts = [];
    let m; while ((m = re.exec(xml))) { const la = Number(tagOf(m[1], "LatitudeDegrees")), lo = Number(tagOf(m[1], "LongitudeDegrees")); if (okPt(la, lo)) pts.push([la, lo]); }
    const sp = /<(?:\w+:)?Activity\b[^>]*Sport\s*=\s*["']([^"']+)/i.exec(xml);
    return { format: "tcx", name: tagOf(xml.replace(/<(?:\w+:)?Track\b[\s\S]*/i, ""), "Name") || "", sport: sportOf(sp && sp[1]), points: pts };
  }
  throw bad("Use a GPX, TCX or FIT file (it may be .gz).");
}
module.exports = { read, readRoute, sportOf };
