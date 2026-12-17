// Hiicrow Fitness API (docs/fitness.md), mounted at /api/fitness. Separate accounts from the college portal.
const express = require("express");
const router = express.Router();
router.use("/auth", require("./auth"));
router.use("/admin", require("./admin")); // college admin only
router.use("/", require("./analysis")); // charts, splits, zones (phase C)
router.use("/", require("./tools")); // import, duplicates, merge, split, undo (phase B); before /activities so its paths win
router.use("/activities", require("./activities"));
router.use("/routes", require("./plans"));
router.use("/", require("./feed")); // feed, kudos, comments, photos, stats, records (step 5)
router.use("/live", require("./live")); // live location links (phase E)
router.use("/", require("./export")); // GET /me/export (phase E)
router.use("/", require("./year")); // GET /me/year (phase H)
router.use("/", require("./training")); // gear, goals, training plans (phase D)
router.use("/", require("./discover")); // heatmap (phase G)
router.use("/", require("./clubs")); // clubs, events, group live map (phase F); before social so its /reports runs first
router.use("/", require("./social"));
module.exports = router;
