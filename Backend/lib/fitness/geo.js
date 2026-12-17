// GPS maths for Hiicrow Fitness. The server works out every number itself from the points; it never trusts
// totals sent by a browser. Points are [lat, lng, t, alt, acc]: t = seconds since the start, alt and acc in metres.
const EARTH = 6371008.8;
const RAD = Math.PI / 180;
function dist(a, b) {
  const dLat = (b[0] - a[0]) * RAD, dLng = (b[1] - a[1]) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
// faster than this (m/s) between two points is a GPS jump, not the person
const MAX_SPEED = { Run: 12, Walk: 4, Hike: 4, Trek: 4, Ride: 30, Swim: 4, Gym: 12, Other: 40 };
// slower than this counts as standing still (not "moving time")
const MOVING = { Ride: 1.0 };
const movingAt = (sport) => MOVING[sport] || 0.35;
const GAP = 120;        // seconds with no point: the phone stopped sending GPS, so the line is broken there
const BAD_ACC = 50;     // points less accurate than this are left out
const MAX_POINTS = 40000;

const num = (v) => typeof v === "number" && Number.isFinite(v);
const r6 = (v) => Math.round(v * 1e6) / 1e6;

// Clean the segments a browser sent. Returns { segs, gaps, dropped } or throws a message.
function clean(raw, sport) {
  if (!Array.isArray(raw) || !raw.length) throw new Error("No GPS points were recorded.");
  const max = MAX_SPEED[sport] || 40;
  const out = []; let gaps = 0, dropped = 0, total = 0, lastT = -1;
  for (const seg of raw.slice(0, 500)) {
    if (!Array.isArray(seg)) continue;
    let cur = [];
    for (const p of seg) {
      if (++total > MAX_POINTS) throw new Error(`A recording can have at most ${MAX_POINTS} points.`);
      if (!Array.isArray(p) || !num(p[0]) || !num(p[1]) || !num(p[2]) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180 || p[2] < 0) { dropped++; continue; }
      if (num(p[4]) && p[4] > BAD_ACC) { dropped++; continue; }
      if (p[2] <= lastT) { dropped++; continue; } // time must go forward
      const pt = [r6(p[0]), r6(p[1]), Math.round(p[2] * 10) / 10];
      if (num(p[3]) && Math.abs(p[3]) < 9000) pt.push(Math.round(p[3] * 10) / 10);
      const prev = cur[cur.length - 1];
      if (prev) {
        const dt = pt[2] - prev[2];
        if (dt > GAP) { if (cur.length > 1) out.push(cur); gaps++; cur = []; }
        else if (dist(prev, pt) / dt > max) { dropped++; continue; } // a jump: skip the point
      }
      cur.push(pt); lastT = pt[2];
    }
    if (cur.length > 1) out.push(cur);
  }
  if (!out.length) throw new Error("Not enough good GPS points were recorded to save this.");
  return { segs: out, gaps, dropped };
}

// Totals from clean segments.
function analyze(segs, sport) {
  let distanceM = 0, movingSec = 0, maxSpeed = 0;
  const thr = movingAt(sport), cap = MAX_SPEED[sport] || 40;
  let minLat = 90, minLng = 180, maxLat = -90, maxLng = -180;
  for (const s of segs) {
    const cum = [0];
    for (let i = 0; i < s.length; i++) {
      const p = s[i];
      if (p[0] < minLat) minLat = p[0]; if (p[0] > maxLat) maxLat = p[0];
      if (p[1] < minLng) minLng = p[1]; if (p[1] > maxLng) maxLng = p[1];
      if (!i) continue;
      const d = dist(s[i - 1], p), dt = p[2] - s[i - 1][2];
      distanceM += d; cum.push(cum[i - 1] + d);
      if (dt > 0 && d / dt >= thr) movingSec += dt;
    }
    // top speed over at least 10 seconds, so one jumpy point can't make a record
    for (let i = 0, j = 0; i < s.length; i++) {
      while (j < s.length - 1 && s[j][2] - s[i][2] < 10) j++;
      const dt = s[j][2] - s[i][2];
      if (dt >= 10) maxSpeed = Math.max(maxSpeed, Math.min(cap, (cum[j] - cum[i]) / dt));
    }
  }
  const first = segs[0][0], lastSeg = segs[segs.length - 1], last = lastSeg[lastSeg.length - 1];
  return {
    distanceM: Math.round(distanceM * 10) / 10, movingSec: Math.round(movingSec), elapsedSec: Math.round(last[2] - first[2]),
    maxSpeed: Math.round(maxSpeed * 100) / 100, avgSpeed: movingSec ? Math.round((distanceM / movingSec) * 100) / 100 : 0,
    bbox: [minLat, minLng, maxLat, maxLng], start: [first[0], first[1]], end: [last[0], last[1]],
  };
}

// Length of a plain line of [lat, lng] points.
const lineLength = (pts) => { let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]); return Math.round(d * 10) / 10; };

// Points evenly spread along the line, with the distance at each: for the elevation profile.
function sample(segs, n) {
  const all = []; let cum = 0;
  for (const s of segs) s.forEach((p, i) => { if (i) cum += dist(s[i - 1], p); all.push({ p, d: cum }); });
  if (all.length <= n) return all;
  const step = (all.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => all[Math.round(i * step)]);
}
function climb(elev, threshold) {
  let gain = 0, loss = 0, ref = elev[0];
  for (const e of elev) { if (e - ref >= threshold) { gain += e - ref; ref = e; } else if (ref - e >= threshold) { loss += ref - e; ref = e; } }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}
// Height from Open-Meteo's free terrain data (needs no key; for non-commercial use, under 10,000 calls a day).
// Falls back to the phone's own GPS height (rougher), or to none. Never throws.
async function elevation(segs) {
  const pts = sample(segs, 300);
  const url = process.env.FIT_ELEVATION_URL || "https://api.open-meteo.com/v1/elevation";
  if (process.env.FIT_ELEVATION !== "off") {
    try {
      const got = [];
      for (let i = 0; i < pts.length; i += 100) {
        const part = pts.slice(i, i + 100);
        const q = `?latitude=${part.map((x) => x.p[0]).join(",")}&longitude=${part.map((x) => x.p[1]).join(",")}`;
        const r = await fetch(url + q, { signal: AbortSignal.timeout(6000) });
        const j = r.ok ? await r.json() : null;
        if (!j || !Array.isArray(j.elevation) || j.elevation.length !== part.length || !j.elevation.every(num)) throw new Error("bad");
        got.push(...j.elevation);
      }
      const c = climb(got, 1);
      return { elevGainM: c.gain, elevLossM: c.loss, elevSource: "terrain", elevProfile: pts.map((x, i) => [Math.round(x.d), Math.round(got[i])]) };
    } catch { /* try the phone's heights */ }
  }
  const withAlt = pts.filter((x) => num(x.p[3]));
  if (withAlt.length >= 10 && withAlt.length >= pts.length * 0.6) {
    const sm = withAlt.map((x, i, a) => { const w = a.slice(Math.max(0, i - 2), i + 3); return w.reduce((s, y) => s + y.p[3], 0) / w.length; });
    const c = climb(sm, 4);
    return { elevGainM: c.gain, elevLossM: c.loss, elevSource: "gps", elevProfile: withAlt.map((x, i) => [Math.round(x.d), Math.round(sm[i])]) };
  }
  return { elevGainM: null, elevLossM: null, elevSource: null, elevProfile: null };
}

// Personal-best distances for each sport (metres). Only GPS recordings count.
const BEST_DIST = {
  Run: [400, 1000, 1609, 5000, 10000, 21097, 42195],
  Walk: [1000, 5000, 10000, 21097], Hike: [1000, 5000, 10000, 21097], Trek: [1000, 5000, 10000, 21097],
  Ride: [5000, 10000, 20000, 40000, 100000], Swim: [400, 1000, 1500],
};
// Fastest time over each distance, from any stretch inside one segment (never across a pause or a GPS gap).
function bests(segs, sport) {
  const out = {};
  for (const D of BEST_DIST[sport] || []) {
    let best = Infinity;
    for (const s of segs || []) {
      const cum = [0];
      for (let k = 1; k < s.length; k++) cum.push(cum[k - 1] + dist(s[k - 1], s[k]));
      if (cum[cum.length - 1] < D) continue;
      let i = 0;
      for (let j = 1; j < s.length; j++) {
        if (cum[j] < D) continue;
        while (i + 1 < j && cum[j] - cum[i + 1] >= D) i++;
        const seg = cum[i + 1] - cum[i], f = seg > 0 ? (cum[j] - cum[i] - D) / seg : 0; // start part-way between points i and i+1
        const t = s[j][2] - (s[i][2] + f * (s[i + 1][2] - s[i][2]));
        if (t > 0 && t < best) best = t;
      }
    }
    if (best < Infinity) out[D] = Math.round(best);
  }
  return out;
}

// What other people see: the first and last `m` metres left off, so nobody learns where you live.
// Returns null when the whole thing is too short to show safely.
function trimEnds(segs, m = 200) {
  const total = segs.reduce((t, s) => t + lineLength(s), 0);
  if (total < 2 * m + 100) return null;
  const out = []; let cum = 0;
  for (const s of segs) {
    const keep = [];
    s.forEach((p, i) => { if (i) cum += dist(s[i - 1], p); if (cum >= m && cum <= total - m) keep.push([p[0], p[1]]); });
    if (keep.length > 1) out.push(keep);
  }
  return out.length ? out : null;
}

// GPX file text (for Garmin, Komoot, other apps)
const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
function gpx({ name, segs, start, kind = "trk" }) {
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Hiicrow Fitness" xmlns="http://www.topografix.com/GPX/1/1">\n`;
  const time = (p) => (start && p[2] != null ? `<time>${new Date(start.getTime() + p[2] * 1000).toISOString()}</time>` : "");
  const ele = (p) => (p[3] != null ? `<ele>${p[3]}</ele>` : "");
  if (kind === "rte") return head + `<rte><name>${xml(name)}</name>\n` + segs[0].map((p) => `<rtept lat="${p[0]}" lon="${p[1]}"/>`).join("\n") + "\n</rte>\n</gpx>\n";
  return head + `<trk><name>${xml(name)}</name>\n` + segs.map((s) => "<trkseg>\n" + s.map((p) => `<trkpt lat="${p[0]}" lon="${p[1]}">${ele(p)}${time(p)}</trkpt>`).join("\n") + "\n</trkseg>").join("\n") + "\n</trk>\n</gpx>\n";
}

module.exports = { movingAt, bests, BEST_DIST, dist, clean, analyze, lineLength, elevation, trimEnds, gpx, MAX_SPEED, GAP, BAD_ACC, MAX_POINTS };
