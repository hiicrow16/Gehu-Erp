// Phase C of Hiicrow Fitness: heart rate, power and cadence from imported files ("streams"), and the analysis of
// an activity: charts, per-km splits, time in zones and best power. Only what a file really recorded is used:
// values outside what a body or a bike can do are dropped, and a channel with too few values is left out.
const geo = require("./geo");

const MAX_ROWS = 10000;     // samples kept per activity
const HOLD = 10;            // a sample stands for at most this many seconds (longer = the sensor or the recording paused)
const FOOT = ["Run", "Walk", "Hike", "Trek"];
const RANGE = { hr: [25, 250], watts: [0, 2500], cad: [0, 250] };
const HR_ZONES = [0.6, 0.7, 0.8, 0.9];                 // of max heart rate: 5 zones
const POWER_ZONES = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]; // of FTP: 7 zones (the common Coggan levels)
const POWER_BESTS = [5, 60, 300, 1200, 3600];

const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };

// rows [ms, hr, watts, cad] from the file → { t, hr?, watts?, cad?, cadUnit } relative to the activity's start, or null
function build(rows, startMs, elapsedSec, sport) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const end = Math.max(0, elapsedSec || 0) + 1, seen = new Set(), keep = [];
  for (const r of rows.slice().sort((a, b) => a[0] - b[0])) {
    const t = Math.round((r[0] - startMs) / 100) / 10;
    if (!(t >= 0 && t <= end) || seen.has(t)) continue; // before the first GPS point, after the last, or repeated
    seen.add(t);
    keep.push([t, ...["hr", "watts", "cad"].map((k, i) => { const v = r[i + 1]; return v === null || v === undefined || !(v >= RANGE[k][0] && v <= RANGE[k][1]) ? null : v; })]);
  }
  if (!keep.length) return null;
  const out = { t: [] }, cols = { hr: 1, watts: 2, cad: 3 };
  let rows2 = keep;
  if (rows2.length > MAX_ROWS) { const k = Math.ceil(rows2.length / MAX_ROWS); rows2 = rows2.filter((r, i) => i % k === 0); }
  out.t = rows2.map((r) => r[0]);
  for (const [k, i] of Object.entries(cols)) {
    const vals = rows2.map((r) => r[i]), real = vals.filter((v) => v !== null);
    if (real.length < 10 || (k !== "hr" && !real.some((v) => v > 0))) continue; // too little to show, or a sensor sending only zeros
    let scale = 1;
    if (k === "cad" && FOOT.includes(sport)) { // watches store running cadence per foot; show steps per minute (both feet)
      const m = median(real.filter((v) => v > 0));
      if (m && m < (sport === "Run" ? 130 : 80)) scale = 2;
    }
    out[k] = vals.map((v) => (v === null ? null : Math.round(v * scale)));
  }
  if (!out.hr && !out.watts && !out.cad) return null;
  if (out.cad) out.cadUnit = FOOT.includes(sport) ? "spm" : "rpm";
  return out;
}

// how long each sample stands for (until the next one, at most HOLD seconds)
const spans = (t) => t.map((x, i) => (i < t.length - 1 ? Math.min(HOLD, t[i + 1] - x) : 1));

// averages and tops: { hr: {avg, max}, watts: {avg, max}, cad: {avg, max, unit} }
function summary(st) {
  if (!st) return null;
  const dt = spans(st.t), out = {};
  for (const k of ["hr", "watts", "cad"]) {
    if (!st[k]) continue;
    let sum = 0, time = 0, max = 0;
    st[k].forEach((v, i) => {
      if (v === null || (k === "cad" && v === 0)) return; // cadence averages leave out coasting and standing still
      sum += v * dt[i]; time += dt[i]; if (v > max) max = v;
    });
    if (time) out[k] = { avg: Math.round(sum / time), max: Math.round(max), ...(k === "cad" ? { unit: st.cadUnit } : {}) };
  }
  return Object.keys(out).length ? out : null;
}

// a part of the streams, from..to seconds, with times from `from`
function slice(st, from, to) {
  if (!st) return null;
  const idx = st.t.map((x, i) => i).filter((i) => st.t[i] >= from && st.t[i] <= to);
  if (idx.length < 10) return null;
  const out = { t: idx.map((i) => Math.round((st.t[i] - from) * 10) / 10) };
  for (const k of ["hr", "watts", "cad"]) if (st[k]) out[k] = idx.map((i) => st[k][i]);
  if (st.cadUnit) out.cadUnit = st.cadUnit;
  return out.hr || out.watts || out.cad ? out : null;
}

// streams of several activities one after another; parts = [{ st, offset (seconds after the new start) }]
function join(parts) {
  const have = parts.filter((p) => p.st);
  if (!have.length) return null;
  const out = { t: [] }, keys = ["hr", "watts", "cad"].filter((k) => have.some((p) => p.st[k]));
  keys.forEach((k) => { out[k] = []; });
  for (const p of have) {
    p.st.t.forEach((x, i) => {
      out.t.push(Math.round((x + p.offset) * 10) / 10);
      keys.forEach((k) => out[k].push(p.st[k] ? p.st[k][i] : null));
    });
  }
  const unit = have.map((p) => p.st.cadUnit).find(Boolean);
  if (unit) out.cadUnit = unit;
  if (out.t.length > MAX_ROWS) { const k = Math.ceil(out.t.length / MAX_ROWS), f = (a) => a.filter((x, i) => i % k === 0); out.t = f(out.t); keys.forEach((x) => { out[x] = f(out[x]); }); }
  return out;
}

// average of one channel between two times, weighted by time
function avgOver(st, k, from, to) {
  if (!st || !st[k]) return null;
  const dt = spans(st.t);
  let sum = 0, time = 0;
  for (let i = 0; i < st.t.length; i++) {
    const x = st.t[i];
    if (x < from) continue;
    if (x >= to) break;
    const v = st[k][i];
    if (v === null || (k === "cad" && v === 0)) continue;
    sum += v * dt[i]; time += dt[i];
  }
  return time ? Math.round(sum / time) : null;
}

// distance along the track at each point: [[t, metres]] per segment; pauses between segments add nothing
function along(track) {
  const out = [];
  let d = 0;
  for (const s of track || []) {
    const seg = [];
    s.forEach((p, i) => { if (i) d += geo.dist(s[i - 1], p); seg.push([p[2], d]); });
    out.push(seg);
  }
  return out;
}
// time when the distance first reaches m (between points, straight-line in time)
function timeAt(segs, m) {
  for (const s of segs) for (let i = 1; i < s.length; i++) if (s[i][1] >= m) {
    const [t0, d0] = s[i - 1], [t1, d1] = s[i];
    return d1 > d0 ? t0 + ((m - d0) / (d1 - d0)) * (t1 - t0) : t1;
  }
  return null;
}
// height at a distance, from the saved elevation profile
function heightAt(profile, m) {
  if (!profile || profile.length < 2) return null;
  if (m <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) if (profile[i][0] >= m) {
    const [d0, h0] = profile[i - 1], [d1, h1] = profile[i];
    return d1 > d0 ? h0 + ((m - d0) / (d1 - d0)) * (h1 - h0) : h1;
  }
  return profile[profile.length - 1][1];
}
// moving seconds between two times, by the same rule as the activity's moving time
function movingBetween(track, sport, from, to) {
  const thr = geo.movingAt(sport);
  let sec = 0;
  for (const s of track || []) for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], lo = Math.max(a[2], from), hi = Math.min(b[2], to), dt = b[2] - a[2];
    if (hi <= lo || dt <= 0) continue;
    if (geo.dist(a, b) / dt >= thr) sec += hi - lo;
  }
  return sec;
}

// per-km splits (the last one is shorter); each with time, moving time, height change and the sensors' averages
function splits(a, st) {
  if (!a.track || !a.distanceM) return [];
  const segs = along(a.track), total = segs.length ? segs[segs.length - 1].slice(-1)[0][1] : 0, out = [];
  let prevT = a.track[0][0][2], prevD = 0;
  for (let k = 1; prevD < total - 1 && out.length < 500; k++) {
    const m = Math.min(k * 1000, total), t = m === total ? a.track[a.track.length - 1].slice(-1)[0][2] : timeAt(segs, m);
    if (t === null) break;
    const len = m - prevD;
    if (len < 50 && out.length) break; // a few metres left over isn't a split
    const mov = movingBetween(a.track, a.sport, prevT, t), h0 = heightAt(a.elevProfile, prevD), h1 = heightAt(a.elevProfile, m);
    out.push({
      n: k, distanceM: Math.round(len), elapsedSec: Math.round(t - prevT), movingSec: Math.round(mov),
      paceSecPerKm: mov && len ? Math.round((mov / len) * 1000) : null,
      elevM: h0 === null || h1 === null ? null : Math.round(h1 - h0),
      hr: avgOver(st, "hr", prevT, t), watts: avgOver(st, "watts", prevT, t), cad: avgOver(st, "cad", prevT, t),
    });
    prevT = t; prevD = m;
  }
  return out;
}

// chart samples: about 500 time steps with speed (from the GPS track) and the sensors' averages
function series(a, st) {
  const elapsed = a.elapsedSec || (st ? st.t[st.t.length - 1] : 0);
  if (!elapsed || (!a.track && !st)) return null;
  const w = Math.max(5, elapsed / 500), n = Math.ceil(elapsed / w) + 1;
  const bins = Array.from({ length: n }, (x, i) => ({ t: Math.round(i * w), d: null, dist: 0, time: 0, hr: [0, 0], watts: [0, 0], cad: [0, 0] }));
  if (a.track) {
    let d = 0;
    for (const s of a.track) for (let i = 1; i < s.length; i++) {
      const p = s[i - 1], q = s[i], dd = geo.dist(p, q), dt = q[2] - p[2];
      d += dd;
      const b = bins[Math.min(n - 1, Math.floor(q[2] / w))];
      if (b) { b.d = Math.round(d); if (dt > 0 && dt <= HOLD * 3) { b.dist += dd; b.time += dt; } }
    }
  }
  if (st) {
    const dt = spans(st.t);
    st.t.forEach((x, i) => {
      const b = bins[Math.min(n - 1, Math.floor(x / w))];
      for (const k of ["hr", "watts", "cad"]) {
        const v = st[k] && st[k][i];
        if (v === null || v === undefined || (k === "cad" && v === 0)) continue;
        b[k][0] += v * dt[i]; b[k][1] += dt[i];
      }
    });
  }
  // speed smoothed over about 5 steps, because single GPS points jitter; steps with too little GPS are gaps
  const raw = bins.map((b) => (b.time >= w * 0.3 ? b.dist / b.time : null));
  const cap = geo.MAX_SPEED[a.sport] || 40;
  const speed = raw.map((v, i) => {
    if (v === null) return null;
    const near = raw.slice(Math.max(0, i - 2), i + 3).filter((x) => x !== null);
    return Math.round(Math.min(cap, near.reduce((s, x) => s + x, 0) / near.length) * 100) / 100;
  });
  let lastD = 0;
  const out = { t: bins.map((b) => b.t), d: bins.map((b) => { if (b.d !== null) lastD = b.d; return a.track ? lastD : null; }) };
  if (a.track) out.speed = speed;
  for (const k of ["hr", "watts", "cad"]) if (st && st[k]) out[k] = bins.map((b) => (b[k][1] ? Math.round(b[k][0] / b[k][1]) : null));
  if (!a.track) delete out.d;
  return out;
}

// seconds in each zone; edges are fractions of the top value (max HR or FTP)
function zones(st, k, top, edges) {
  if (!st || !st[k] || !top) return null;
  const dt = spans(st.t), sec = new Array(edges.length + 1).fill(0);
  st[k].forEach((v, i) => {
    if (v === null) return;
    let z = 0;
    while (z < edges.length && v >= edges[z] * top) z++;
    sec[z] += dt[i];
  });
  const total = sec.reduce((s, x) => s + x, 0);
  if (!total) return null;
  return sec.map((s, i) => ({ zone: i + 1, from: i ? Math.round(edges[i - 1] * top) : 0, to: i < edges.length ? Math.round(edges[i] * top) : null, sec: Math.round(s) }));
}

// best average power over 5 s, 1 min, 5 min, 20 min, 1 h; a window can't run across a pause in the data
function powerBests(st) {
  if (!st || !st.watts) return null;
  const runs = [];
  let cur = [];
  for (let i = 0; i < st.t.length; i++) {
    const v = st.watts[i];
    if (i && st.t[i] - st.t[i - 1] > HOLD) { runs.push(cur); cur = []; }
    if (v === null) continue;
    // one value per second, holding the last value until the next sample
    const until = i < st.t.length - 1 && st.t[i + 1] - st.t[i] <= HOLD ? Math.floor(st.t[i + 1]) : Math.floor(st.t[i]) + 1;
    for (let s = Math.floor(st.t[i]); s < until; s++) cur.push(v);
  }
  runs.push(cur);
  const out = {};
  for (const w of POWER_BESTS) {
    let best = null;
    for (const r of runs) {
      if (r.length < w) continue;
      let sum = 0;
      for (let i = 0; i < r.length; i++) { sum += r[i]; if (i >= w) sum -= r[i - w]; if (i >= w - 1 && (best === null || sum / w > best)) best = sum / w; }
    }
    if (best !== null) out[w] = Math.round(best);
  }
  return Object.keys(out).length ? out : null;
}

// a person's max heart rate: what they set, else the common 220 − age estimate (marked as an estimate)
function maxHrOf(u) {
  if (u && u.maxHr) return { value: u.maxHr, estimated: false };
  if (u && u.birthYear) return { value: 220 - (new Date().getFullYear() - u.birthYear), estimated: true };
  return null;
}

module.exports = { build, summary, slice, join, splits, series, zones, powerBests, maxHrOf, HR_ZONES, POWER_ZONES, POWER_BESTS, avgOver };
