const express = require("express");
const router = express.Router();
const SiteInfo = require("../models/SiteInfo");
const { protect, authorize } = require("../middleware/auth");
const { record } = require("../lib/audit");

// The steps shown until the admin changes them. No date = "To be announced".
const DEFAULT_DATES = ["Applications open", "Last date to apply", "Document verification", "Counselling / merit list", "Session begins"].map((name) => ({ name, date: "" }));

// a real calendar day written as YYYY-MM-DD
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s)) && new Date(s).toISOString().slice(0, 10) === s;

async function dates() {
  const s = await SiteInfo.findOne({ key: "main" }).lean();
  return s && s.admissionDates ? s.admissionDates : DEFAULT_DATES;
}

// GET /api/site/dates - public: the admission dates on the homepage
router.get("/dates", async (req, res) => {
  try {
    res.json({ success: true, dates: await dates() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Could not load the dates." });
  }
});

// PUT /api/site/dates (admin) - body: { dates: [{ name, date }] }, in the order they should appear
router.put("/dates", protect, authorize("admin"), async (req, res) => {
  try {
    if (!Array.isArray(req.body.dates) || req.body.dates.length > 12) return res.status(400).json({ success: false, message: "Send up to 12 dates." });
    const list = req.body.dates.map((d) => ({ name: String((d && d.name) || "").trim(), date: String((d && d.date) || "").trim() })).filter((d) => d.name || d.date);
    for (const d of list) {
      if (!d.name) return res.status(400).json({ success: false, message: "Every date needs a name." });
      if (d.name.length > 60) return res.status(400).json({ success: false, message: "Keep each name under 60 characters." });
      if (d.date && !isDay(d.date)) return res.status(400).json({ success: false, message: `"${d.name}" doesn't have a valid date.` });
    }
    await SiteInfo.updateOne({ key: "main" }, { $set: { admissionDates: list } }, { upsert: true });
    await record(req, { action: "update", entity: "Website", summary: "Changed the admission dates on the homepage" });
    res.json({ success: true, dates: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Could not save the dates." });
  }
});

module.exports = router;
