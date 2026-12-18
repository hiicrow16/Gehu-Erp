// Live updates for the PUBLIC website, on their own Socket.IO path (/api/ems/v1/live-public; the site reaches it as
// /ems/api/v1/live-public). No sign-in, so it never carries data: it only says "status" or "content" changed, and
// pages fetch the filtered public API again. Long-polling only (Netlify passes it on), origin-checked, send-only.
// A timer works out the availability snapshot every few seconds and pings pages only when it actually changed;
// it also adds "an EMS unit has become available" lines to the activity feed (approved per the site settings).
const { Server } = require("socket.io");

let io = null, last = "", lastAvail = null, pending = new Set(), flushTimer = null;
function attach(server, { allowOrigin }) {
  io = new Server(server, {
    path: "/api/ems/v1/live-public", serveClient: false, transports: ["polling"], allowUpgrades: false, destroyUpgrade: false,
    maxHttpBufferSize: 1e3, pingInterval: 25e3, pingTimeout: 20e3,
    allowRequest: (req, cb) => cb(allowOrigin(req.headers.origin) ? null : "origin", allowOrigin(req.headers.origin)),
  });
  io.on("connection", (s) => { s.onAny(() => s.disconnect(true)); });
  const tick = async () => {
    try {
      const av = require("./availability"); av.clear();
      const snap = await av.snapshot(0), key = JSON.stringify([snap.live, snap.counts, snap.members, snap.activeCalls]);
      if (key !== last) { last = key; ping("status"); }
      if (lastAvail !== null && snap.counts.available > lastAvail) await require("../../routes/ems/website").autoActivity("unit", "An EMS unit has become available.");
      lastAvail = snap.counts.available;
    } catch (e) { /* the database may be waking up; try again next tick */ }
  };
  setInterval(tick, 10e3).unref();
  return io;
}
// several changes close together become one ping
function ping(kind) {
  pending.add(kind);
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = null; const kinds = [...pending]; pending = new Set(); if (io) io.emit("public", { kinds, at: new Date().toISOString() }); }, 1500);
}
module.exports = { attach, ping, get io() { return io; } };
