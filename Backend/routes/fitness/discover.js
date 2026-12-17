// Phase G: the heatmap. /api/fitness/heat?s=all|Run|Ride|Walk&bbox=south,west,north,east
const express = require("express");
const router = express.Router();
const heat = require("../../lib/fitness/heat");
const { maybe } = require("../../lib/fitness/auth");
const { rateLimit } = require("../../lib/rateLimit");
const { need, wrap } = require("../../lib/fitness/util");

const limit = rateLimit({ windowMs: 60e3, max: 120, message: "Too many map requests. Wait a minute." });
const S = ["all", "Run", "Ride", "Walk"];
const info = (m) => ({ builtAt: m.builtAt || null, activities: m.activities || 0, people: m.people || 0, cellM: Math.round(heat.CELL * 111195) });

router.get("/heat", maybe, limit, wrap(async (req, res) => {
  const s = S.includes(req.query.s) ? req.query.s : "all";
  const b = String(req.query.bbox || "").split(",").map(Number);
  need(b.length === 4 && b.every(Number.isFinite) && b[0] < b[2] && b[1] < b[3] && Math.abs(b[0]) <= 90 && Math.abs(b[2]) <= 90, "Bad map area.");
  if ((b[2] - b[0]) * (b[3] - b[1]) > 1) return res.json({ success: true, tooBig: true, cells: [], info: info(await heat.meta()) }); // zoom in first
  const r = await heat.cells(s, ...b);
  res.set("Cache-Control", "no-cache"); // a rebuild shows at once
  res.json({ success: true, cells: r.cells, max: r.cells.reduce((m, c) => Math.max(m, c[2]), 0), info: info(r.info) });
}));
router.get("/heat/info", wrap(async (req, res) => res.json({ success: true, info: info(await heat.meta()) })));

heat.auto();
// a deleted account's lines leave the map within a minute, not at the next daily build
let soon = null;
require("./social").DELETE_HOOKS.push(async () => { clearTimeout(soon); soon = setTimeout(() => heat.build().catch((e) => console.warn("Heatmap build failed:", e.message)), 60e3); soon.unref(); });
module.exports = router;
