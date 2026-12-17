// GET /api/status: public health of the portal for status.html. Only live measurements and
// totals, never anything about a person. The answer is kept for 10 seconds so a busy status
// page can't load the database.

const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { rateLimit } = require("../lib/rateLimit");

const startedAt = new Date(Date.now() - process.uptime() * 1000);
const STATES = ["disconnected", "connected", "connecting", "disconnecting"];
let cache = null, cachedAt = 0, pending = null;

const timed = async (fn, ms = 4000) => {
  const t = process.hrtime.bigint();
  const out = await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
  return { out, ms: Math.round(Number(process.hrtime.bigint() - t) / 1e6) };
};
const count = (name) => mongoose.connection.db.collection(name).estimatedDocumentCount().catch(() => null);

async function measure() {
  const state = STATES[mongoose.connection.readyState] || "unknown";
  const s = {
    checkedAt: new Date(), startedAt, uptimeSec: Math.floor(process.uptime()),
    services: { api: { up: true } },
  };
  if (state !== "connected") {
    s.services.database = { up: false, note: `Database is ${state}.` };
    s.services.storage = { up: false, note: "Needs the database." };
    return s;
  }
  try { const p = await timed(() => mongoose.connection.db.admin().ping()); s.services.database = { up: true, pingMs: p.ms }; }
  catch (e) { s.services.database = { up: false, note: "The database didn't answer." }; }
  try { const f = await timed(() => mongoose.connection.db.collection("files.files").findOne({}, { projection: { _id: 1 } })); s.services.storage = { up: true, pingMs: f.ms }; }
  catch (e) { s.services.storage = { up: false, note: "File storage didn't answer." }; }
  if (s.services.database.up) {
    const [students, faculty, courses, books] = await Promise.all(["students", "faculties", "courses", "books"].map(count));
    s.totals = { students, faculty, courses, books };
  }
  return s;
}

router.get("/", rateLimit({ windowMs: 60 * 1000, max: 60, key: (req) => "status:" + req.ip, message: "Too many status checks. Wait a minute." }), async (req, res) => {
  try {
    if (!cache || Date.now() - cachedAt > 10000) {
      pending = pending || measure().finally(() => { pending = null; });
      cache = await pending; cachedAt = Date.now();
    }
    res.set("Cache-Control", "no-store");
    res.json({ success: true, ...cache, uptimeSec: Math.floor(process.uptime()) });
  } catch (e) {
    console.error("Status:", e);
    res.status(500).json({ success: false, message: "Couldn't measure the status." });
  }
});

module.exports = router;
