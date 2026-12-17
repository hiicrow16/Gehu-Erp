const express = require("express");
const router = express.Router();

const Notice = require("../models/Notice");
const { protect, authorize } = require("../middleware/auth");

const CATEGORIES = ["Circular", "News", "Event", "Holiday"];
// category and date from a request body; events and holidays need a date. Returns { error } or the fields.
function kind(b) {
  const category = CATEGORIES.includes(b.category) ? b.category : "Circular";
  let eventDate = null;
  if (b.eventDate) {
    eventDate = new Date(String(b.eventDate).slice(0, 10) + "T00:00:00Z");
    if (isNaN(eventDate)) return { error: "That date isn't valid." };
  }
  if ((category === "Event" || category === "Holiday") && !eventDate) return { error: `Choose the date of the ${category.toLowerCase()}.` };
  return { category, eventDate };
}

// GET /api/notices/public - NO login. Only notices an admin marked audience "public" (homepage ticker).
router.get("/public", async (req, res) => {
  try {
    const rows = await Notice.find({ audience: "public" }).sort({ createdAt: -1 }).limit(5).select("title content createdAt");
    res.setHeader("Cache-Control", "public, max-age=60");
    res.json({ success: true, notices: rows });
  } catch (e) {
    res.status(500).json({ success: false, message: "Could not load notices" });
  }
});

// GET /api/notices - returns notices relevant to the logged-in user's role
router.get("/", protect, async (req, res) => {
  const notices = await Notice.find({
    $or: [{ audience: "all" }, { audience: "public" }, { audience: req.user.role }],
  }).sort({ createdAt: -1 });
  res.json({ success: true, notices });
});

// GET /api/notices/mine  (admin, faculty) - notices the caller posted
router.get("/mine", protect, authorize("admin", "faculty"), async (req, res) => {
  const notices = await Notice.find({ postedBy: req.user.id }).sort({ createdAt: -1 });
  res.json({ success: true, notices });
});

// POST /api/notices  (admin, faculty)
router.post("/", protect, authorize("admin", "faculty"), async (req, res) => {
  const { title, content, audience } = req.body;
  if (!title || !content) return res.status(400).json({ success: false, message: "title and content are required" });

  if (req.user.role === "faculty" && audience === "public") return res.status(403).json({ success: false, message: "Only admin can post public notices" });

  const k = kind(req.body);
  if (k.error) return res.status(400).json({ success: false, message: k.error });
  const notice = await Notice.create({ title, content, audience, category: k.category, eventDate: k.eventDate, postedBy: req.user.id });
  res.status(201).json({ success: true, notice });
});

// PUT /api/notices/:id  (admin, faculty)
router.put("/:id", protect, authorize("admin", "faculty"), async (req, res) => {
  const { title, content, audience } = req.body;
  if (req.user.role === "faculty") {
    const own = await Notice.findOne({ _id: req.params.id, postedBy: req.user.id });
    if (!own || audience === "public") return res.status(403).json({ success: false, message: "You can only edit your own notices" });
  }
  const k = kind(req.body);
  if (k.error) return res.status(400).json({ success: false, message: k.error });
  const notice = await Notice.findByIdAndUpdate(req.params.id, { title, content, audience, category: k.category, eventDate: k.eventDate }, { returnDocument: "after", runValidators: true });
  if (!notice) return res.status(404).json({ success: false, message: "Notice not found" });
  res.json({ success: true, notice });
});

// DELETE /api/notices/:id  (admin, faculty)
router.delete("/:id", protect, authorize("admin", "faculty"), async (req, res) => {
  if (req.user.role === "faculty") {
    const own = await Notice.findOne({ _id: req.params.id, postedBy: req.user.id });
    if (!own) return res.status(403).json({ success: false, message: "You can only delete your own notices" });
  }
  const notice = await Notice.findByIdAndDelete(req.params.id);
  if (!notice) return res.status(404).json({ success: false, message: "Notice not found" });
  await require("../models/EventRegistration").deleteMany({ notice: notice._id });
  res.json({ success: true, message: "Notice deleted" });
});

module.exports = router;
