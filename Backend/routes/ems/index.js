// HIICROW EMS Command API, mounted at /api/ems/v1 (docs/ems.md). Reached from the site as hiicrow.site/ems/api/v1/*
// (Netlify passes it on), so the sign-in cookie belongs to hiicrow.site. Nothing here accepts a college or fitness
// token, and nothing in the college or fitness APIs accepts an EMS session.
const express = require("express");
const router = express.Router();
const A = require("../../lib/ems/auth");
const V = require("./views");
const { Audit } = require("../../models/ems/core");

router.use((req, res, next) => {
  res.set({ "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "same-origin", Vary: "Cookie" });
  next();
});
router.get("/health", (req, res) => res.json({ success: true, service: "ems", status: "ok" }));
router.get("/settings/public", A.wrap(async (req, res) => res.json({ success: true, hospital: V.publicSettings(await A.settings()) })));

router.use(require("../../lib/ems/config").guard); // a switched-off module refuses its API (data kept)
router.use("/", require("./hr").pub); // the public application form (no sign-in)
router.use("/", require("./applicants").pub); // Discord sign-in for applicants, applicant status links, citizen certificate requests
router.use("/", require("./files").pub); // logos are public; profile photos check the session themselves
router.use("/", require("./patients").pub); // the public certificate check
router.use("/", require("./website").pub); // the public website (no sign-in; fields picked one by one)
router.use("/", require("./twofactor")); // the code step of signing in, and my two-factor setup (checks sign-in itself)
router.use("/", require("./auth")); // login, setup, reset links: some routes are public, the rest check sign-in themselves
router.use(A.signedIn); // everything below needs an EMS session
router.use("/", require("./access"));
router.use("/", require("./org")); // before people: /members/export.csv
router.use("/", require("./applicants")); // interview slots, certificate requests (before hr: /recruitment/interviews)
router.use("/", require("./hr")); // before people: keeps leave status current when members are read
router.use("/", require("./people"));
router.use("/", require("./personnel")); // org chart, profile fields, awards, reviews, temporary access
router.use("/", require("./dispatch")); // emergency calls and units
router.use("/", require("./patients")); // patient records and certificates
router.use("/", require("./academy")); // courses, exams, certifications
router.use("/", require("./shifts")); // shift types, swaps, attendance
router.use("/", require("./inventory")); // stock and fleet maintenance
router.use("/", require("./insight")); // operations analytics
router.use("/", require("./forms")); // form builder, automation rules, my notification settings
router.use("/", require("./documents")); // document manager
router.use("/", require("./website")); // staff side of the public website, and its manager
router.use("/", require("./pay")); // weekly pay from duty hours
router.use("/", require("./pushapi")); // push notifications on my devices
router.use("/", require("./duty"));
router.use("/", require("./sop"));
router.use("/", require("./training"));
router.use("/", require("./calendar"));
router.use("/", require("./comms"));
router.use("/", require("./integrations"));
router.use("/", require("./fivem")); // FiveM monitor, game servers, character links, sync approvals
router.use("/", require("./files"));
router.use("/", require("./records"));
router.use("/", require("./control")); // control centre: modules, settings history, HR rules
router.use("/", require("./settings"));

// the audit log: read only, for those allowed to see it
router.get("/audit", A.can("sys.audit"), A.wrap(async (req, res) => {
  const q = req.query, f = {};
  if (q.action) f.action = new RegExp("^" + A.str(q.action, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (q.actor && A.OID.test(q.actor)) f.actor = q.actor;
  if (q.target && A.OID.test(q.target)) f.targetId = q.target;
  if (q.before) { const d = new Date(q.before); if (!isNaN(d)) f.at = { $lt: d }; }
  const list = await Audit.find(f).sort({ at: -1 }).limit(Math.min(200, Number(q.limit) || 50)).lean();
  res.json({ success: true, items: list.map(V.audit) });
}));

router.use((req, res) => res.status(404).json({ success: false, message: "No such EMS address." }));
module.exports = router;
