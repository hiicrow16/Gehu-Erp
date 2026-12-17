// EMS live updates over Socket.IO on its own path (/api/ems/v1/live; the site reaches it as /ems/api/v1/live).
// Only HTTP long-polling is used: Netlify passes ordinary requests on to the backend but not WebSockets, and the
// EMS sign-in cookie belongs to the site, so this is the one way that works in production. Each connection must
// carry a valid EMS session cookie and come from an allowed origin. The server only sends; it accepts nothing
// from the page except the connection itself. On Render's free plan the backend sleeps after ~15 idle minutes:
// pages reconnect by themselves, and the notification list is always loaded from the API, so nothing is lost.
const { Server } = require("socket.io");
const { Session, User, CAN_SIGN_IN } = require("../../models/ems/core");
const A = require("./auth");

let io = null;
function attach(server, { allowOrigin }) {
  io = new Server(server, {
    path: "/api/ems/v1/live", serveClient: false, transports: ["polling"], allowUpgrades: false, destroyUpgrade: false,
    maxHttpBufferSize: 4e3, pingInterval: 20e3, pingTimeout: 20e3,
    allowRequest: (req, cb) => {
      if (!allowOrigin(req.headers.origin)) return cb("origin", false);
      const token = A.cookieOf(req);
      if (!A.SECRET_OK.test(token)) return cb("sign in", false);
      Session.findOne({ tokenHash: A.sha(token) }).lean().then(async (s) => {
        const now = Date.now();
        if (!s || s.expiresAt <= now || s.absoluteAt <= now) return cb("sign in", false);
        const u = await User.findById(s.user).select("archived status").lean();
        if (!u || u.archived || !CAN_SIGN_IN.includes(u.status)) return cb("sign in", false);
        req.emsUser = String(s.user); req.emsSession = String(s._id); cb(null, true);
      }, () => cb("error", false));
    },
  });
  io.on("connection", (s) => {
    const req = s.request; if (!req.emsUser) return s.disconnect(true);
    s.join("u:" + req.emsUser); s.join("all");
    s.data.session = req.emsSession;
    s.onAny(() => s.disconnect(true)); // nothing is accepted from pages
  });
  // a signed-out or expired session loses its live connection within a minute
  setInterval(async () => {
    for (const [, s] of io.of("/").sockets) {
      const ok = await Session.exists({ _id: s.data.session, expiresAt: { $gt: new Date() } }).catch(() => true);
      if (!ok) s.disconnect(true);
    }
  }, 60e3).unref();
  return io;
}
const toUsers = (ids, event, data) => { if (io) for (const id of new Set(ids.map(String))) io.to("u:" + id).emit(event, data); };
const toAll = (event, data) => { if (io) io.to("all").emit(event, data); };
module.exports = { attach, toUsers, toAll, get io() { return io; } };
