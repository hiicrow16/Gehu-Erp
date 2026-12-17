// Admin: portal rules (lib/settings.js). Mounted at /api/settings.
const express = require("express");
const router = express.Router();
const settings = require("../lib/settings");
const { record } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");

router.get("/", protect, authorize("admin"), async (req, res) => {
  try { await settings.load(); res.json({ success: true, groups: settings.describe(await settings.PortalSetting.find().lean()) }); }
  catch (e) { console.error("Settings:", e); res.status(500).json({ success: false, message: "Server error. Try again." }); }
});

// PUT /api/settings/:group { values: { key: number | null } }
router.put("/:group", protect, authorize("admin"), async (req, res) => {
  try {
    const before = { ...(settings.live[req.params.group] || {}) };
    const r = await settings.save(req.params.group, (req.body || {}).values, req.user.id);
    if (r.error) return res.status(400).json({ success: false, message: r.error });
    const after = settings.live[req.params.group], diff = Object.keys(after).filter((k) => after[k] !== before[k]).map((k) => `${k} ${before[k]} → ${after[k]}`);
    record(req, { action: "settings-change", entity: "PortalSetting", summary: `${settings.DEFS[req.params.group].title}: ${diff.join(", ") || "no change"}` });
    res.json({ success: true, message: diff.length ? "Saved. The new rules apply straight away." : "Nothing changed.", groups: settings.describe(await settings.PortalSetting.find().lean()) });
  } catch (e) { console.error("Settings:", e); res.status(500).json({ success: false, message: "Server error. Try again." }); }
});

// Rules everyone signed in may read (only the ones pages need to explain themselves)
router.get("/public", protect, (req, res) => res.json({ success: true, attendance: { warnBelow: settings.live.attendance.warnBelow } }));

module.exports = router;
