// Building the heatmap (Phase G) from real public activities only: visibility "public", not merged away, from active
// accounts that are not private, with the first and last 200 m trimmed when the owner hides them, and never from
// activities the quality rules flag (Phase H). Nothing is estimated or filled in.
const mongoose = require("mongoose");
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const FitHeatCell = require("../../models/fitness/FitHeatCell");
const geo = require("./geo");

const CELL = 0.0005;          // degrees: about 55 m north-south, about 48 m east-west here
const STEP = 20;              // metres between samples along a line, so no cell is skipped
const GROUP = { Run: "Run", Ride: "Ride", Walk: "Walk", Hike: "Walk", Trek: "Walk" };
const META = "fitheatmeta";   // one small document: { gen, builtAt, activities, people, cells, ms }
let building = null;

const meta = async () => (await mongoose.connection.db.collection(META).findOne({ _id: "heat" })) || { gen: 0, builtAt: null };

function cellsOf(segs) {
  const out = new Set();
  const add = (la, lo) => out.add(Math.floor(la / CELL) + ":" + Math.floor(lo / CELL));
  for (const s of segs) {
    for (let k = 0; k < s.length; k++) {
      const a = s[k];
      add(a[0], a[1]);
      if (k === 0) continue;
      const p = s[k - 1], d = geo.dist(p, a);
      if (d > 2000) continue; // a gap in the recording: don't draw a straight line across it
      const n = Math.ceil(d / STEP);
      for (let t = 1; t < n; t++) add(p[0] + ((a[0] - p[0]) * t) / n, p[1] + ((a[1] - p[1]) * t) / n);
    }
  }
  return out;
}

async function build() {
  if (building) return building;
  building = (async () => {
    const t0 = Date.now(), m = await meta(), gen = (m.gen || 0) + 1;
    const owners = await FitUser.find({ status: "active", isPrivate: { $ne: true } }).select("_id").lean();
    const grid = { all: new Map(), Run: new Map(), Ride: new Map(), Walk: new Map() };
    let acts = 0; const people = new Set();
    const cur = FitActivity.find({ visibility: "public", archived: { $ne: true }, track: { $ne: null }, owner: { $in: owners.map((o) => o._id) }, "quality.flagged": { $ne: true } })
      .select("owner sport track hideEnds").lean().cursor();
    for await (const a of cur) {
      const segs = a.hideEnds ? geo.trimEnds(a.track) : a.track;
      const cells = cellsOf(segs);
      if (!cells.size) continue;
      acts++; people.add(String(a.owner));
      for (const key of [ "all", GROUP[a.sport] ].filter(Boolean)) {
        const g = grid[key];
        for (const c of cells) { let x = g.get(c); if (!x) g.set(c, (x = { n: 0, u: new Set() })); x.n++; x.u.add(String(a.owner)); }
      }
    }
    let total = 0, batch = [];
    const flush = async () => { if (batch.length) { await FitHeatCell.insertMany(batch, { ordered: false }); total += batch.length; batch = []; } };
    for (const [s, g] of Object.entries(grid)) for (const [k, x] of g) {
      const [i, j] = k.split(":").map(Number);
      batch.push({ g: gen, s, i, j, n: x.n, u: x.u.size });
      if (batch.length >= 5000) await flush();
    }
    await flush();
    const info = { gen, builtAt: new Date(), activities: acts, people: people.size, cells: total, ms: Date.now() - t0 };
    await mongoose.connection.db.collection(META).updateOne({ _id: "heat" }, { $set: info }, { upsert: true });
    await FitHeatCell.deleteMany({ g: { $ne: gen } }); // the old build
    return info;
  })().finally(() => { building = null; });
  return building;
}

// cells inside a box, for one sport group
async function cells(s, south, west, north, east) {
  const m = await meta();
  if (!m.gen) return { info: m, cells: [] };
  const rows = await FitHeatCell.find({ g: m.gen, s, i: { $gte: Math.floor(south / CELL), $lte: Math.floor(north / CELL) }, j: { $gte: Math.floor(west / CELL), $lte: Math.floor(east / CELL) } })
    .sort({ n: -1 }).limit(25000).select("i j n u -_id").lean();
  return { info: m, cells: rows.map((c) => [Math.round((c.i + 0.5) * CELL * 1e6) / 1e6, Math.round((c.j + 0.5) * CELL * 1e6) / 1e6, c.n, c.u]) };
}

// rebuilt by itself when the last build is over a day old (checked every hour); FIT_HEAT_AUTO=off turns that off
function auto() {
  if (process.env.FIT_HEAT_AUTO === "off") return;
  const check = async () => { try { if (mongoose.connection.readyState !== 1) return; const m = await meta(); if (!m.builtAt || Date.now() - new Date(m.builtAt).getTime() > 24 * 3600e3) await build(); } catch (e) { console.warn("Heatmap build failed:", e.message); } };
  setTimeout(check, 5 * 60e3).unref(); setInterval(check, 3600e3).unref();
}

module.exports = { build, cells, meta, CELL, GROUP, cellsOf, auto };
