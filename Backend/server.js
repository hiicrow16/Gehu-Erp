const { isProd, describeDatabase } = require("./config/env"); // loads .env.local (local only) then .env
const express = require("express");
require("./lib/asyncSafe"); // forward errors from async route handlers instead of crashing the server
const cors = require("cors");
const connectDB = require("./config/db");

const authRoutes = require("./routes/auth");
const studentRoutes = require("./routes/students");
const facultyRoutes = require("./routes/faculty");
const courseRoutes = require("./routes/courses");
const subjectRoutes = require("./routes/subjects");
const attendanceRoutes = require("./routes/attendance");
const noticeRoutes = require("./routes/notices");
const storeRoutes = require("./routes/store");
const cheatNoteRoutes = require("./routes/cheatnotes");
const supportRoutes = require("./routes/support");
const feedbackRoutes = require("./routes/feedback");
const academicsRoutes = require("./routes/academics");
const admissionRoutes = require("./routes/admissions");
const departmentRoutes = require("./routes/departments");
const termRoutes = require("./routes/terms");
const auditRoutes = require("./routes/audit");
const idCardRoutes = require("./routes/idcard");
const faceRoutes = require("./routes/face");
const pyqRoutes = require("./routes/pyq");
const leaveRoutes = require("./routes/leaves");
const setupRoutes = require("./routes/setup");
const siteRoutes = require("./routes/site");
const specialRoutes = require("./routes/special"); // private experiences (docs/special/README.md)
const todRoutes = require("./routes/truthOrDare"); // Truth or Dare admin (docs/truth-or-dare.md)
const assignmentRoutes = require("./routes/assignments"); // assignments with files (docs/assignments.md)
const grievanceRoutes = require("./routes/grievances"); // students' grievances (docs/grievances.md)
const feeRoutes = require("./routes/fees"); // fees billed and payments recorded by the office (docs/fees.md)
const libraryRoutes = require("./routes/library"); // catalogue, loans, holds; fines go to Fees (docs/library.md)
const truthOrDare = require("./lib/truthOrDare"); // Truth or Dare live games (Socket.IO)
const audited = require("./lib/auditConfig");
const attachGameServer = require("./lib/gameServer"); // Haldwani Drive online play (WebSocket)

// Without a real secret every token check fails (or, worse, tokens are signed with "undefined")
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error("JWT_SECRET is missing or too short (use at least 32 random characters). See .env.example.");
  process.exit(1);
}

// Log (don't die on) stray promise rejections that slip past the route handlers
process.on("unhandledRejection", (reason) => console.error("Unhandled rejection:", reason));

const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  next();
});
// Render sits behind a proxy; this makes req.ip the visitor's real IP (used by the review spam guard)
app.set("trust proxy", 1);

// CLIENT_URL can be a comma-separated list of allowed origins
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// While developing, any page served from your own machine / Wi-Fi (localhost, 127.0.0.1, 192.168.x.x)
// may call the API on whatever port it happens to use (Live Server 5500, serve 3000, ...).
// On the live server (NODE_ENV=production) ONLY the origins listed in CLIENT_URL are allowed.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;

function originAllowed(origin) {
  if (!origin) return true; // curl, server-to-server, same-origin
  if (!allowedOrigins.length) return true; // CLIENT_URL not set: allow all (as before)
  if (allowedOrigins.includes(origin)) return true;
  return !isProd && LOCAL_ORIGIN.test(origin);
}

app.use(
  cors({
    origin: (origin, cb) => cb(null, originAllowed(origin)), // not allowed: browser blocks it, no server error
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use("/api/ems/v1/bridge", require("./routes/ems/bridge")); // FiveM game servers: signed requests, so the raw body is kept (docs/ems-fivem.md)
app.use("/api/fitness/activities", express.json({ limit: "4mb" })); // a long GPS recording (see docs/fitness.md)
app.use(express.json({ limit: "1mb" })); // face enrolment sends a small resized photo
// A broken JSON body should be a 400, not a generic 500
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Invalid JSON in request body" });
  if (err && err.type === "entity.too.large") return res.status(413).json({ success: false, message: "Request body too large" });
  next(err);
});

app.get("/", (req, res) =>
  res.json({ success: true, message: "GEHU ERP API. See /api/health for a status check." })
);
app.get("/api/health", (req, res) => res.json({ success: true, status: "ok" }));
app.use("/api/status", require("./routes/status")); // public health for status.html

app.use("/api/auth", authRoutes);
app.use("/api/students", audited.students, studentRoutes);
app.use("/api/faculty", audited.faculty, facultyRoutes);
app.use("/api/courses", audited.courses, courseRoutes);
app.use("/api/subjects", audited.subjects, subjectRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/notices", audited.notices, noticeRoutes);
app.use("/api/store", audited.store, storeRoutes);
app.use("/api/cheatnotes", cheatNoteRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/academics", audited.academics, academicsRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/grievances", grievanceRoutes);
app.use("/api/fees", feeRoutes);
app.use("/api/library", libraryRoutes);
app.use("/api/certificates", require("./routes/certificates"));
app.use("/api/parent", require("./routes/parent"));
app.use("/api/grades", require("./routes/grades"));
app.use("/api/calendar", require("./routes/calendar"));
app.use("/api/placement", require("./routes/placement"));
app.use("/api/materials", require("./routes/materials"));
app.use("/api/events", require("./routes/events"));
app.use("/api/student-import", require("./routes/studentImport"));
app.use("/api/fitness", require("./routes/fitness")); // Hiicrow Fitness, its own accounts (docs/fitness.md)
app.use("/api/ems/v1", require("./routes/ems")); // HIICROW EMS Command: its own accounts, cookie sessions and data (docs/ems.md)
app.use("/api/assistant", require("./routes/assistant")); // the robot helper on every page (docs/assistant.md)
app.use("/api/settings", require("./routes/settings")); // admin: portal rules (lib/settings.js) // admin: add students from CSV // sign-ups for Event notices // course materials (notes, slides, links) // drives, eligibility, applications, results // requests, approval, public check (docs/certificates.md)
app.use("/api/admissions", audited.admissions, admissionRoutes);
app.use("/api/departments", audited.departments, departmentRoutes);
app.use("/api/terms", audited.terms, termRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/idcard", idCardRoutes);
app.use("/api/face", faceRoutes);
app.use("/api/pyq", pyqRoutes);
app.use("/api/leaves", leaveRoutes);
app.use("/api/setup", setupRoutes);
app.use("/api/site", siteRoutes);
app.use("/api/special", specialRoutes);
app.use("/api/tod/admin", todRoutes);

// 404 handler for unknown API routes
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Central error handler - never leaks stack traces to the client
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  // A malformed id in the URL (e.g. /api/admissions/abc) is the caller's mistake, not a server fault
  if (err && err.name === "CastError") return res.status(400).json({ success: false, message: "Invalid id or value" });
  if (err && err.name === "ValidationError") return res.status(400).json({ success: false, message: err.message });
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

const PORT = process.env.PORT || 5000;

connectDB().then(async () => {
  await require("./lib/settings").load().catch((e) => console.error("Settings not loaded, using defaults:", e.message));
  const server = app.listen(PORT, () => {
    const db = describeDatabase();
    console.log(`GEHU Backend running on port ${PORT}`);
    console.log(`  Mode:     ${isProd ? "PRODUCTION (live)" : "development (local)"}`);
    console.log(`  Database: ${db.host}${db.isLocalDb ? " (local)" : " (remote)"}`);
    if (!isProd) {
      console.log(`  Open:     http://localhost:${PORT}/api/health`);
      if (!db.isLocalDb) {
        console.warn("  WARNING:  this LOCAL server is connected to a REMOTE database. Anything you add, edit or delete");
        console.warn("            while testing changes that database. To test safely, set MONGODB_URI in Backend/.env.local");
        console.warn("            to a local MongoDB (mongodb://127.0.0.1:27017/gehu_erp_local). See .env.local.example.");
      }
    }
  });
  attachGameServer(server, { allowOrigin: originAllowed, trustProxy: isProd });
  truthOrDare.attach(server, { allowOrigin: originAllowed, trustProxy: isProd });
  require("./lib/ems/live").attach(server, { allowOrigin: originAllowed }); // EMS live updates (long-polling, docs/ems.md)
  require("./lib/ems/publicLive").attach(server, { allowOrigin: originAllowed }); // public website pings (no data, no sign-in)
  require("./lib/ems/dutyEngine").start(); // EMS: pauses duty hours on game servers that stopped reporting
  require("./lib/ems/discordBot").start(); // EMS: the Discord bot connection, only if switched on and a token is set
  require("./routes/ems/academy").start();
  // Render's free plan sleeps after 15 quiet minutes, so the first visit then waits ~50 s. While the server runs on
  // Render (RENDER_EXTERNAL_URL is set by Render itself), it calls its own public health check every 13 minutes so it
  // stays awake. One always-on free service fits Render's 750 free hours a month. KEEP_AWAKE=off turns this off.
  if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_AWAKE !== "off") {
    const ping = () => fetch(process.env.RENDER_EXTERNAL_URL.replace(/\/$/, "") + "/api/health", { signal: AbortSignal.timeout(15000) }).catch(() => {});
    setInterval(ping, 13 * 60e3).unref();
  }
  require("./routes/ems/website").start(); // archive expired notices, announce scheduled news // EMS: reminders for certificates that run out
  require("./lib/ems/permRollout").rollout().then((p) => p.length && console.log("EMS: new permissions given to their default ranks:", p.join(", "))).catch((e) => console.error("EMS permission rollout:", e.message));
});
